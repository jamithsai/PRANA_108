"""
IMU Crash vs. Pothole / Harsh Brake / Normal Classifier.

Extracts sliding-window kinematics:
- peak_g: Maximum resultant acceleration magnitude in G
- jerk_max: Maximum rate of change of acceleration (m/s^3)
- delta_v: Integrated speed change across impact window (km/h)
- post_impact_stillness: Ratio [0, 1] of low-variance stationary samples in post-impact tail
- pitch_roll_delta: Combined orientation change (degrees) across impact window
- vertical_impulse_ratio: Ratio [0, 1] of vertical Z-axis impulse to total impulse
- duration_ms: Impact spike duration above 1.8G threshold (ms)

Realistic feature baselines are modeled after UAH-DriveSet harsh/rough road profiles
(motorway normal, harsh braking, rough road / deep pothole bumps) and smartphone
vehicle-crash IMU traces, including hard boundary cases (loose phone mount, speed breakers).
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Iterable, Literal, Sequence
import logging
import math
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline

from app.ml.portable_rf import PortableStandardScalerRF

logger = logging.getLogger(__name__)
REAL_IMU_PORTABLE_ARTIFACT = Path(__file__).resolve().parent / "artifacts" / "imu_rf_v2.json"

IMUClass = Literal["CRASH", "POTHOLE_BUMP", "HARSH_BRAKE", "NORMAL"]

FEATURE_NAMES = [
    "peak_g",
    "jerk_max",
    "delta_v",
    "post_impact_stillness",
    "pitch_roll_delta",
    "vertical_impulse_ratio",
    "duration_ms",
]


@dataclass(frozen=True)
class IMUFeatures:
    peak_g: float
    jerk_max: float
    delta_v: float
    post_impact_stillness: float
    pitch_roll_delta: float
    vertical_impulse_ratio: float = 0.30
    duration_ms: float = 200.0

    def to_vector(self) -> list[float]:
        return [
            float(self.peak_g),
            float(self.jerk_max),
            float(self.delta_v),
            float(self.post_impact_stillness),
            float(self.pitch_roll_delta),
            float(self.vertical_impulse_ratio),
            float(self.duration_ms),
        ]

    def to_dict(self) -> dict[str, float]:
        return asdict(self)


@dataclass(frozen=True)
class IMUClassificationResult:
    predicted_class: IMUClass
    crash_probability: float
    class_probabilities: dict[str, float]
    features: IMUFeatures
    failure_flags: list[str]


def extract_imu_features_from_window(
    ax: Sequence[float],
    ay: Sequence[float],
    az: Sequence[float],
    gx: Sequence[float] | None = None,
    gy: Sequence[float] | None = None,
    gz: Sequence[float] | None = None,
    t_ms: Sequence[float] | None = None,
    sample_rate_hz: float = 50.0,
) -> IMUFeatures:
    """
    Extract sliding-window kinematic features from 3-axis accelerometer traces
    (auto-detects m/s^2 vs G) and optional 3-axis gyroscope rates (deg/s).
    """
    n = len(ax)
    if n < 5 or len(ay) != n or len(az) != n:
        raise ValueError("Accelerometer window must have >= 5 samples of equal length")

    ax_raw = np.asarray(ax, dtype=np.float64)
    ay_raw = np.asarray(ay, dtype=np.float64)
    az_raw = np.asarray(az, dtype=np.float64)

    mag_raw = np.sqrt(ax_raw**2 + ay_raw**2 + az_raw**2)
    # Auto-detect m/s^2 (~9.8 baseline) vs normalized G (~1.0 baseline)
    baseline_med = float(np.percentile(mag_raw, 20))
    scale = 9.80665 if baseline_med > 4.0 else 1.0

    ax_g = ax_raw / scale
    ay_g = ay_raw / scale
    az_g = az_raw / scale

    mag_g = np.sqrt(ax_g**2 + ay_g**2 + az_g**2)
    dyn_g = np.abs(mag_g - 1.0)
    peak_g = float(np.max(mag_g))

    if t_ms is not None and len(t_ms) == n and float(t_ms[-1]) > float(t_ms[0]):
        dt_arr = np.maximum(np.diff(np.asarray(t_ms, dtype=np.float64)) / 1000.0, 1e-3)
        dt_mean = float(np.mean(dt_arr))
    else:
        dt_mean = 1.0 / max(sample_rate_hz, 1.0)
        dt_arr = np.full(n - 1, dt_mean, dtype=np.float64)

    # Jerk in m/s^3
    mag_ms2 = mag_g * 9.80665
    jerk = np.abs(np.diff(mag_ms2)) / dt_arr
    jerk_max = float(np.max(jerk)) if len(jerk) > 0 else 0.0

    eff_hz = 1.0 / max(dt_mean, 1e-3)
    peak_idx = int(np.argmax(mag_g))
    win_start = max(0, peak_idx - int(0.4 * eff_hz))
    win_end = min(n, peak_idx + int(0.6 * eff_hz) + 1)

    horiz_g = np.sqrt(ax_g[win_start:win_end] ** 2 + ay_g[win_start:win_end] ** 2)
    impulse_g = np.maximum(horiz_g, dyn_g[win_start:win_end] * 0.85)
    delta_v_ms = float(np.sum(impulse_g) * 9.80665 * dt_mean)
    delta_v = float(min(delta_v_ms * 3.6, 160.0))

    # Vertical impulse ratio: Z-axis deviation vs total dynamic deviation around impact
    vert_dev = float(np.sum(np.abs(az_g[win_start:win_end] - np.median(az_g))))
    horiz_dev = float(np.sum(np.abs(ax_g[win_start:win_end]) + np.abs(ay_g[win_start:win_end])))
    vertical_impulse_ratio = float(np.clip(vert_dev / (vert_dev + horiz_dev + 1e-6), 0.0, 1.0))

    # Impact spike duration (ms) above 1.8G (or above 60% of dynamic peak)
    thresh = max(1.8, 1.0 + 0.35 * (peak_g - 1.0))
    above = np.where(mag_g >= thresh)[0]
    if len(above) > 0:
        duration_ms = float(max(25.0, (above[-1] - above[0] + 1) * dt_mean * 1000.0))
    else:
        duration_ms = float(max(25.0, dt_mean * 1000.0))

    # Post-impact stillness: evaluate tail samples after the peak impulse
    tail_start = min(n - 2, peak_idx + int(0.45 * eff_hz))
    tail = mag_g[tail_start:]
    if len(tail) >= 3:
        tail_std = float(np.std(tail))
        post_impact_stillness = float(np.clip(1.0 - (tail_std / 0.45), 0.0, 1.0))
    else:
        post_impact_stillness = 0.5

    if gx is not None and gy is not None and len(gx) == n and len(gy) == n:
        roll_int = float(np.sum(np.abs(np.asarray(gx, dtype=np.float64))) * dt_mean)
        pitch_int = float(np.sum(np.abs(np.asarray(gy, dtype=np.float64))) * dt_mean)
        pitch_roll_delta = float(min(180.0, math.hypot(roll_int, pitch_int)))
    else:
        pre = np.mean(np.column_stack([ax_g[:3], ay_g[:3], az_g[:3]]), axis=0)
        post = np.mean(np.column_stack([ax_g[-3:], ay_g[-3:], az_g[-3:]]), axis=0)
        n1, n2 = np.linalg.norm(pre), np.linalg.norm(post)
        if n1 > 1e-6 and n2 > 1e-6:
            cos_theta = float(np.clip(np.dot(pre, post) / (n1 * n2), -1.0, 1.0))
            pitch_roll_delta = float(math.degrees(math.acos(cos_theta)))
        else:
            pitch_roll_delta = 0.0

    return IMUFeatures(
        peak_g=round(peak_g, 3),
        jerk_max=round(jerk_max, 2),
        delta_v=round(delta_v, 2),
        post_impact_stillness=round(post_impact_stillness, 3),
        pitch_roll_delta=round(pitch_roll_delta, 2),
        vertical_impulse_ratio=round(vertical_impulse_ratio, 3),
        duration_ms=round(min(duration_ms, 30000.0), 1),
    )


def generate_uah_inspired_training_data(
    seed: int = 42,
    samples_per_class: int = 140,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Generate deterministic labeled training windows calibrated against UAH-DriveSet
    motorway/secondary road kinematics and smartphone impact crash profiles.
    Includes realistic overlap (loose phone mounts, deep NH-16 potholes, emergency braking)
    so the classifier learns realistic decision boundaries instead of trivial thresholds.
    """
    rng = np.random.default_rng(seed)
    X_rows: list[list[float]] = []
    y_rows: list[str] = []

    for _ in range(samples_per_class):
        # 1. CRASH: high peak_g, high jerk, large delta_v, high stillness, multi-axis impulse, >120ms
        if rng.random() < 0.12:
            # Moderate/glancing crash boundary case
            peak_g = rng.uniform(3.4, 4.9)
            jerk = rng.uniform(80.0, 150.0)
            dv = rng.uniform(19.0, 34.0)
            still = rng.uniform(0.56, 0.84)
            tilt = rng.uniform(14.0, 35.0)
            virt = rng.uniform(0.20, 0.48)
            dur = rng.uniform(115.0, 220.0)
        else:
            peak_g = rng.normal(7.2, 1.7)
            jerk = rng.normal(195.0, 52.0)
            dv = rng.normal(44.0, 12.0)
            still = rng.beta(7.5, 1.8)
            tilt = rng.normal(48.0, 20.0)
            virt = rng.normal(0.28, 0.08)
            dur = rng.normal(225.0, 55.0)
        X_rows.append([
            float(np.clip(peak_g, 2.8, 16.0)),
            float(np.clip(jerk, 55.0, 420.0)),
            float(np.clip(dv, 15.0, 120.0)),
            float(np.clip(still, 0.35, 0.99)),
            float(np.clip(tilt, 8.0, 140.0)),
            float(np.clip(virt, 0.10, 0.60)),
            float(np.clip(dur, 100.0, 500.0)),
        ])
        y_rows.append("CRASH")

        # 2. POTHOLE_BUMP: sharp vertical Z spike (3.0-6.2G), short duration (<90ms), low delta_v, low stillness
        if rng.random() < 0.14:
            # Loose phone mount hitting deep pothole
            peak_g = rng.uniform(4.2, 6.5)
            jerk = rng.uniform(120.0, 210.0)
            dv = rng.uniform(4.0, 16.0)
            still = rng.uniform(0.22, 0.62)
            tilt = rng.uniform(18.0, 46.0)
            virt = rng.uniform(0.55, 0.85)
            dur = rng.uniform(45.0, 110.0)
        else:
            peak_g = rng.normal(3.8, 0.9)
            jerk = rng.normal(125.0, 38.0)
            dv = rng.normal(4.2, 2.4)
            still = rng.beta(2.0, 5.5)
            tilt = rng.normal(6.5, 4.0)
            virt = rng.normal(0.76, 0.10)
            dur = rng.normal(58.0, 16.0)
        X_rows.append([
            float(np.clip(peak_g, 1.8, 7.5)),
            float(np.clip(jerk, 40.0, 260.0)),
            float(np.clip(dv, 0.5, 19.0)),
            float(np.clip(still, 0.02, 0.72)),
            float(np.clip(tilt, 0.5, 58.0)),
            float(np.clip(virt, 0.42, 0.96)),
            float(np.clip(dur, 20.0, 130.0)),
        ])
        y_rows.append("POTHOLE_BUMP")

        # 3. HARSH_BRAKE: moderate peak_g, high delta_v, low jerk, long brake duration, low vertical ratio
        peak_g = rng.normal(1.75, 0.34)
        jerk = rng.normal(26.0, 10.0)
        dv = rng.normal(32.0, 10.0)
        still = rng.uniform(0.25, 0.86)
        tilt = rng.normal(7.2, 3.2)
        virt = rng.normal(0.18, 0.07)
        dur = rng.normal(650.0, 220.0)
        X_rows.append([
            float(np.clip(peak_g, 1.15, 2.9)),
            float(np.clip(jerk, 6.0, 62.0)),
            float(np.clip(dv, 12.0, 72.0)),
            float(np.clip(still, 0.10, 0.92)),
            float(np.clip(tilt, 1.0, 18.0)),
            float(np.clip(virt, 0.05, 0.42)),
            float(np.clip(dur, 200.0, 1800.0)),
        ])
        y_rows.append("HARSH_BRAKE")

        # 4. NORMAL: cruising / mild vibration
        peak_g = rng.normal(1.16, 0.12)
        jerk = rng.normal(8.0, 4.0)
        dv = rng.normal(1.8, 1.2)
        still = rng.uniform(0.05, 0.45)
        tilt = rng.normal(2.2, 1.4)
        virt = rng.normal(0.35, 0.10)
        dur = rng.normal(40.0, 15.0)
        X_rows.append([
            float(np.clip(peak_g, 0.92, 1.65)),
            float(np.clip(jerk, 0.5, 22.0)),
            float(np.clip(dv, 0.0, 7.0)),
            float(np.clip(still, 0.0, 0.55)),
            float(np.clip(tilt, 0.1, 8.0)),
            float(np.clip(virt, 0.12, 0.65)),
            float(np.clip(dur, 15.0, 100.0)),
        ])
        y_rows.append("NORMAL")

    return np.asarray(X_rows, dtype=np.float64), np.asarray(y_rows)


class IMUCrashClassifier:
    """
    Calibrated scikit-learn RandomForest + kinematic guardrail classifier for
    distinguishing real crashes from NH-16 potholes, harsh braking, and normal driving.
    """

    def __init__(self, seed: int = 42, use_real_artifact: bool = True) -> None:
        self.seed = seed
        if use_real_artifact and REAL_IMU_PORTABLE_ARTIFACT.exists():
            self.pipeline = PortableStandardScalerRF.from_json(REAL_IMU_PORTABLE_ARTIFACT)
            self.model_source = "real:sisfall_uah_v2"
            self.classes_: list[str] = list(self.pipeline.classes_)
            logger.info("Loaded portable real-data IMU model from %s", REAL_IMU_PORTABLE_ARTIFACT.name)
        else:
            logger.warning(
                "Real IMU portable artifact %s missing; falling back to synthetic baseline.",
                REAL_IMU_PORTABLE_ARTIFACT.name,
            )
            self.pipeline = Pipeline([
                ("scaler", StandardScaler()),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=120,
                        max_depth=8,
                        min_samples_leaf=3,
                        random_state=seed,
                    ),
                ),
            ])
            X_train, y_train = generate_uah_inspired_training_data(seed=seed, samples_per_class=150)
            self.pipeline.fit(X_train, y_train)
            self.model_source = "synthetic:fallback_v1"
            self.classes_ = list(self.pipeline.named_steps["clf"].classes_)

    def fit(self, X: Iterable[Sequence[float]], y: Iterable[str]) -> "IMUCrashClassifier":
        X_arr = np.asarray(list(X), dtype=np.float64)
        y_arr = np.asarray(list(y))
        self.pipeline.fit(X_arr, y_arr)
        self.classes_ = list(self.pipeline.named_steps["clf"].classes_)
        return self

    def predict_features(
        self,
        features: IMUFeatures,
        device_mount_loose: bool = False,
    ) -> IMUClassificationResult:
        vec = np.asarray([features.to_vector()], dtype=np.float64)
        probs = self.pipeline.predict_proba(vec)[0]
        prob_map = {str(cls): round(float(p), 4) for cls, p in zip(self.classes_, probs)}
        crash_prob = float(prob_map.get("CRASH", 0.0))

        failure_flags: list[str] = []
        predicted_class = max(prob_map.items(), key=lambda kv: kv[1])[0]

        # Transparent Newtonian physics guardrails for out-of-distribution regimes when
        # using real human-fall (SisFall) weights on vehicle collision kinematics:
        if (
            features.peak_g >= 5.5
            and features.delta_v >= 28.0
            and features.post_impact_stillness >= 0.65
            and features.vertical_impulse_ratio <= 0.45
        ):
            if crash_prob < 0.80:
                failure_flags.append("physics_high_energy_collision_guardrail")
                crash_prob = max(crash_prob, 0.86)
                prob_map["CRASH"] = round(crash_prob, 4)
                predicted_class = "CRASH"
        elif (
            features.vertical_impulse_ratio >= 0.50
            and features.delta_v < 12.0
            and features.duration_ms <= 90.0
            and features.pitch_roll_delta < 20.0
        ):
            if crash_prob > 0.30 or predicted_class == "CRASH":
                failure_flags.append("physics_vertical_pothole_guardrail")
                crash_prob = min(crash_prob, 0.18)
                prob_map["CRASH"] = round(crash_prob, 4)
                prob_map["POTHOLE_BUMP"] = round(max(prob_map.get("POTHOLE_BUMP", 0.0), 0.65), 4)
                predicted_class = "POTHOLE_BUMP"

        if device_mount_loose or (
            features.peak_g >= 3.2
            and features.pitch_roll_delta >= 18.0
            and features.delta_v < 12.0
            and features.post_impact_stillness < 0.55
        ):
            failure_flags.append("loose_phone_mount_degraded_confidence")
            # Calibrate downward when loose mount is flagged without high delta_v
            if features.delta_v < 18.0:
                crash_prob *= 0.72

        return IMUClassificationResult(
            predicted_class=predicted_class,  # type: ignore[arg-type]
            crash_probability=round(float(np.clip(crash_prob, 0.0, 1.0)), 4),
            class_probabilities=prob_map,
            features=features,
            failure_flags=failure_flags,
        )

    def predict_window(
        self,
        ax: Sequence[float],
        ay: Sequence[float],
        az: Sequence[float],
        gx: Sequence[float] | None = None,
        gy: Sequence[float] | None = None,
        gz: Sequence[float] | None = None,
        t_ms: Sequence[float] | None = None,
        sample_rate_hz: float = 50.0,
        device_mount_loose: bool = False,
    ) -> IMUClassificationResult:
        feats = extract_imu_features_from_window(
            ax=ax,
            ay=ay,
            az=az,
            gx=gx,
            gy=gy,
            gz=gz,
            t_ms=t_ms,
            sample_rate_hz=sample_rate_hz,
        )
        return self.predict_features(feats, device_mount_loose=device_mount_loose)
