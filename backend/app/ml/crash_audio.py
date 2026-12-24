"""
Acoustic Crash Detector & Multi-Modal (IMU + Audio) Crash Fusion.

Extracts spectral centroid, RMS energy, peak dBFS, zero-crossing rate (ZCR),
high-frequency burst ratio (>2.5 kHz), low-frequency thud ratio (<300 Hz),
and compact MFCC-style log-mel band energies from uploaded WAV audio OR
structured feature vectors (`AudioFeaturesInput`).

Aligned to Titung/vehicle-audio-dataset classes:
- crash (broadband metallic crunch + glass/metal impulse transient)
- tire (narrow-band high-frequency tire screech)
- scream (harmonic vocal distress band)
- ambulance (modulated siren sweep)
- road_noise (low-frequency rumble / suspension pothole thump / heavy rain)
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Iterable, Literal, Sequence
import base64
import io
import logging
import math
import wave
import numpy as np
from scipy.fft import rfft, rfftfreq, dct
from sklearn.ensemble import RandomForestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.ml.crash_imu import IMUClassificationResult
from app.ml.portable_rf import PortableStandardScalerRF

logger = logging.getLogger(__name__)
REAL_AUDIO_PORTABLE_ARTIFACT = Path(__file__).resolve().parent / "artifacts" / "audio_rf_v2.json"

AudioClass = Literal["crash", "tire", "scream", "ambulance", "road_noise"]

AUDIO_FEATURE_NAMES = [
    "rms_energy",
    "peak_db",
    "zero_crossing_rate",
    "spectral_centroid_hz",
    "high_freq_burst_ratio",
    "low_freq_thud_ratio",
    "mfcc_1",
    "mfcc_2",
    "mfcc_3",
]


@dataclass(frozen=True)
class AudioFeatures:
    rms_energy: float
    peak_db: float
    zero_crossing_rate: float
    spectral_centroid_hz: float
    high_freq_burst_ratio: float
    low_freq_thud_ratio: float
    mfcc_1: float = -6.0
    mfcc_2: float = 1.5
    mfcc_3: float = 0.0
    ambient_rain_noise: bool = False

    def to_vector(self) -> list[float]:
        return [
            float(self.rms_energy),
            float(self.peak_db),
            float(self.zero_crossing_rate),
            float(self.spectral_centroid_hz),
            float(self.high_freq_burst_ratio),
            float(self.low_freq_thud_ratio),
            float(self.mfcc_1),
            float(self.mfcc_2),
            float(self.mfcc_3),
        ]

    def to_dict(self) -> dict[str, float | bool]:
        return asdict(self)


@dataclass(frozen=True)
class AudioClassificationResult:
    predicted_class: AudioClass
    crash_audio_probability: float
    class_probabilities: dict[str, float]
    features: AudioFeatures
    failure_flags: list[str]


@dataclass(frozen=True)
class MultimodalCrashAssessment:
    crash_probability: float
    imu_score: float
    audio_score: float
    is_crash: bool
    pothole_rejected: bool
    classification: str  # CRASH | POTHOLE_BUMP | HARSH_BRAKE | NORMAL
    audio_dominant_class: str
    imu_result: IMUClassificationResult
    audio_result: AudioClassificationResult | None
    failure_flags: list[str]
    explanation: str


MAX_WAV_BYTES = 500_000
MAX_WAV_SECONDS = 10


def extract_audio_features_from_wav_bytes(
    wav_bytes: bytes,
    ambient_rain_noise: bool = False,
) -> AudioFeatures:
    """Decode PCM WAV bytes (bounded size/duration) and extract spectral, ZCR, and compact MFCC features."""
    if len(wav_bytes) > MAX_WAV_BYTES:
        raise ValueError(f"WAV payload exceeds maximum allowed size ({MAX_WAV_BYTES} bytes)")
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sample_rate = wf.getframerate()
        n_frames = wf.getnframes()
        if sample_rate <= 0 or n_frames > sample_rate * MAX_WAV_SECONDS:
            raise ValueError(f"WAV duration exceeds maximum allowed window ({MAX_WAV_SECONDS}s)")
        raw = wf.readframes(n_frames)

    if sampwidth == 1:
        samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
    elif sampwidth == 2:
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    elif sampwidth == 4:
        samples = np.frombuffer(raw, dtype=np.int32).astype(np.float64) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {sampwidth} bytes")

    if n_channels > 1:
        samples = samples.reshape(-1, n_channels).mean(axis=1)

    return extract_audio_features_from_signal(
        samples,
        sample_rate=sample_rate,
        ambient_rain_noise=ambient_rain_noise,
    )


def extract_audio_features_from_wav_base64(
    wav_b64: str,
    ambient_rain_noise: bool = False,
) -> AudioFeatures:
    raw = base64.b64decode(wav_b64)
    return extract_audio_features_from_wav_bytes(raw, ambient_rain_noise=ambient_rain_noise)


def extract_audio_features_from_signal(
    samples: Sequence[float] | np.ndarray,
    sample_rate: int = 16000,
    ambient_rain_noise: bool = False,
) -> AudioFeatures:
    """Extract acoustic features from a normalized mono signal [-1.0, 1.0]."""
    sig = np.asarray(samples, dtype=np.float64)
    if len(sig) < 64:
        raise ValueError("Audio window must contain at least 64 samples")

    rms = float(np.clip(np.sqrt(np.mean(sig**2)), 0.0, 1.0))
    peak = float(np.max(np.abs(sig)))
    peak_db = float(np.clip(20.0 * math.log10(max(peak, 1e-6)), -120.0, 0.0))

    signs = np.signbit(sig)
    zcr = float(np.mean(signs[1:] != signs[:-1]))

    windowed = sig * np.hanning(len(sig))
    spectrum = np.abs(rfft(windowed)) + 1e-12
    freqs = rfftfreq(len(sig), d=1.0 / max(sample_rate, 1))

    power = spectrum**2
    total_power = float(np.sum(power)) + 1e-12
    centroid = float(np.sum(freqs * power) / total_power)

    high_mask = freqs >= 2500.0
    high_ratio = float(np.sum(power[high_mask]) / total_power) if np.any(high_mask) else 0.0

    low_mask = freqs <= 300.0
    low_ratio = float(np.sum(power[low_mask]) / total_power) if np.any(low_mask) else 0.0

    # Compact 8-band log-energy -> DCT for MFCC 1..3
    edges = np.linspace(80.0, min(sample_rate / 2.0, 7500.0), 9)
    band_energies = []
    for i in range(8):
        mask = (freqs >= edges[i]) & (freqs < edges[i + 1])
        e = float(np.mean(power[mask])) if np.any(mask) else 1e-12
        band_energies.append(np.log(e + 1e-10))
    cepstral = dct(np.asarray(band_energies, dtype=np.float64), type=2, norm="ortho")

    return AudioFeatures(
        rms_energy=round(rms, 4),
        peak_db=round(peak_db, 2),
        zero_crossing_rate=round(zcr, 4),
        spectral_centroid_hz=round(centroid, 1),
        high_freq_burst_ratio=round(high_ratio, 4),
        low_freq_thud_ratio=round(low_ratio, 4),
        mfcc_1=round(float(cepstral[0]), 3),
        mfcc_2=round(float(cepstral[1]), 3),
        mfcc_3=round(float(cepstral[2]), 3),
        ambient_rain_noise=ambient_rain_noise,
    )


def infer_default_mfcc(
    rms_energy: float,
    high_freq_burst_ratio: float,
    low_freq_thud_ratio: float,
) -> tuple[float, float, float]:
    """Approximate real DCT MFCC 1..3 scale when caller submits summary stats without WAV."""
    # Calibrated to extract_audio_features_from_signal() medians across Titung & ESC-50
    m1 = 1.5 + 10.5 * rms_energy + 2.0 * high_freq_burst_ratio - 2.2 * low_freq_thud_ratio
    m2 = 6.2 - 8.5 * high_freq_burst_ratio + 3.2 * low_freq_thud_ratio
    m3 = 0.8 - 2.0 * high_freq_burst_ratio + 1.8 * low_freq_thud_ratio
    return (round(m1, 3), round(m2, 3), round(m3, 3))


def generate_titung_inspired_audio_data(
    seed: int = 42,
    samples_per_class: int = 120,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Generate deterministic acoustic feature slices aligned to Titung/vehicle-audio-dataset
    classes: crash, tire, scream, ambulance, road_noise.
    Includes heavy-rain ambient masking overlap so evaluation reflects real limitations.
    """
    rng = np.random.default_rng(seed)
    X_rows: list[list[float]] = []
    y_rows: list[str] = []

    for _ in range(samples_per_class):
        # 1. crash: high RMS, high peak_db (-8 to 0 dBFS), broadband + high-freq glass/metal shatter
        rain_masked = rng.random() < 0.14
        X_rows.append([
            float(np.clip(rng.normal(0.72 if not rain_masked else 0.42, 0.14), 0.25, 0.99)),
            float(np.clip(rng.normal(-3.5 if not rain_masked else -10.5, 2.5), -18.0, -0.2)),
            float(np.clip(rng.normal(0.30, 0.07), 0.12, 0.54)),
            float(np.clip(rng.normal(2950.0 if not rain_masked else 2100.0, 500.0), 1150.0, 4900.0)),
            float(np.clip(rng.normal(0.54 if not rain_masked else 0.36, 0.11), 0.20, 0.88)),
            float(np.clip(rng.normal(0.24, 0.08), 0.06, 0.48)),
            float(rng.normal(-4.2, 2.0)),
            float(rng.normal(1.8, 1.3)),
            float(rng.normal(-0.6, 1.0)),
        ])
        y_rows.append("crash")

        # 2. tire: tonal screech -> very high centroid + high_freq_burst_ratio, moderate RMS
        X_rows.append([
            float(np.clip(rng.normal(0.45, 0.12), 0.15, 0.80)),
            float(np.clip(rng.normal(-8.5, 3.2), -22.0, -1.5)),
            float(np.clip(rng.normal(0.36, 0.07), 0.16, 0.60)),
            float(np.clip(rng.normal(3400.0, 450.0), 1900.0, 5400.0)),
            float(np.clip(rng.normal(0.68, 0.11), 0.35, 0.94)),
            float(np.clip(rng.normal(0.08, 0.05), 0.01, 0.24)),
            float(rng.normal(-7.0, 1.8)),
            float(rng.normal(-2.2, 1.3)),
            float(rng.normal(1.6, 1.1)),
        ])
        y_rows.append("tire")

        # 3. scream: harmonic vocal distress -> mid centroid (1400-2300 Hz), lower ZCR
        X_rows.append([
            float(np.clip(rng.normal(0.42, 0.12), 0.14, 0.78)),
            float(np.clip(rng.normal(-9.5, 3.5), -24.0, -2.0)),
            float(np.clip(rng.normal(0.18, 0.05), 0.06, 0.34)),
            float(np.clip(rng.normal(1750.0, 340.0), 850.0, 2800.0)),
            float(np.clip(rng.normal(0.26, 0.09), 0.06, 0.55)),
            float(np.clip(rng.normal(0.14, 0.06), 0.02, 0.32)),
            float(rng.normal(-6.2, 1.9)),
            float(rng.normal(0.9, 1.4)),
            float(rng.normal(-2.0, 1.0)),
        ])
        y_rows.append("scream")

        # 4. ambulance: siren sweep -> narrow-band 900-1700 Hz
        X_rows.append([
            float(np.clip(rng.normal(0.40, 0.10), 0.15, 0.72)),
            float(np.clip(rng.normal(-10.0, 3.0), -22.0, -3.0)),
            float(np.clip(rng.normal(0.14, 0.04), 0.05, 0.28)),
            float(np.clip(rng.normal(1280.0, 220.0), 650.0, 2000.0)),
            float(np.clip(rng.normal(0.14, 0.06), 0.02, 0.35)),
            float(np.clip(rng.normal(0.16, 0.06), 0.03, 0.36)),
            float(rng.normal(-8.0, 1.6)),
            float(rng.normal(3.2, 1.1)),
            float(rng.normal(1.1, 0.9)),
        ])
        y_rows.append("ambulance")

        # 5. road_noise: low-freq engine rumble / pothole thump OR heavy rain broadband hiss
        heavy_rain = rng.random() < 0.20
        X_rows.append([
            float(np.clip(rng.normal(0.16 if not heavy_rain else 0.38, 0.08), 0.02, 0.62)),
            float(np.clip(rng.normal(-24.0 if not heavy_rain else -12.5, 5.0), -45.0, -5.0)),
            float(np.clip(rng.normal(0.08 if not heavy_rain else 0.25, 0.05), 0.02, 0.45)),
            float(np.clip(rng.normal(420.0 if not heavy_rain else 1850.0, 260.0), 120.0, 2900.0)),
            float(np.clip(rng.normal(0.10 if not heavy_rain else 0.34, 0.07), 0.01, 0.58)),
            float(np.clip(rng.normal(0.68 if not heavy_rain else 0.38, 0.12), 0.18, 0.92)),
            float(rng.normal(-11.5 if not heavy_rain else -7.5, 2.2)),
            float(rng.normal(3.8, 1.5)),
            float(rng.normal(0.6, 1.1)),
        ])
        y_rows.append("road_noise")

    return np.asarray(X_rows, dtype=np.float64), np.asarray(y_rows)


class AcousticCrashDetector:
    """
    Classifier for vehicle crash acoustics aligned to Titung/vehicle-audio-dataset classes.
    """

    def __init__(self, seed: int = 42, use_real_artifact: bool = True) -> None:
        self.seed = seed
        if use_real_artifact and REAL_AUDIO_PORTABLE_ARTIFACT.exists():
            self.pipeline = PortableStandardScalerRF.from_json(REAL_AUDIO_PORTABLE_ARTIFACT)
            self.model_source = "real:titung_esc50_v2"
            self.classes_: list[str] = list(self.pipeline.classes_)
            logger.info("Loaded portable real-data Audio model from %s", REAL_AUDIO_PORTABLE_ARTIFACT.name)
        else:
            logger.warning(
                "Real Audio portable artifact %s missing; falling back to synthetic baseline.",
                REAL_AUDIO_PORTABLE_ARTIFACT.name,
            )
            self.pipeline = Pipeline([
                ("scaler", StandardScaler()),
                (
                    "clf",
                    RandomForestClassifier(
                        n_estimators=100,
                        max_depth=8,
                        min_samples_leaf=3,
                        random_state=seed,
                    ),
                ),
            ])
            X_train, y_train = generate_titung_inspired_audio_data(seed=seed, samples_per_class=130)
            self.pipeline.fit(X_train, y_train)
            self.model_source = "synthetic:fallback_v1"
            self.classes_ = list(self.pipeline.named_steps["clf"].classes_)

    def fit(self, X: Iterable[Sequence[float]], y: Iterable[str]) -> "AcousticCrashDetector":
        X_arr = np.asarray(list(X), dtype=np.float64)
        y_arr = np.asarray(list(y))
        self.pipeline.fit(X_arr, y_arr)
        self.classes_ = list(self.pipeline.named_steps["clf"].classes_)
        return self

    def predict_features(self, features: AudioFeatures) -> AudioClassificationResult:
        vec = np.asarray([features.to_vector()], dtype=np.float64)
        probs = self.pipeline.predict_proba(vec)[0]
        prob_map = {str(cls): round(float(p), 4) for cls, p in zip(self.classes_, probs)}
        crash_audio_prob = float(
            prob_map.get("crash", 0.0)
            + 0.28 * prob_map.get("tire", 0.0)
            + 0.35 * prob_map.get("scream", 0.0)
        )
        crash_audio_prob = float(np.clip(crash_audio_prob, 0.0, 1.0))

        failure_flags: list[str] = []
        if features.ambient_rain_noise or (
            features.rms_energy >= 0.30
            and features.high_freq_burst_ratio >= 0.30
            and features.peak_db < -9.0
        ):
            failure_flags.append("heavy_rain_acoustic_masking")

        predicted_class = max(prob_map.items(), key=lambda kv: kv[1])[0]
        return AudioClassificationResult(
            predicted_class=predicted_class,  # type: ignore[arg-type]
            crash_audio_probability=round(crash_audio_prob, 4),
            class_probabilities=prob_map,
            features=features,
            failure_flags=failure_flags,
        )

    def predict_wav_bytes(
        self,
        wav_bytes: bytes,
        ambient_rain_noise: bool = False,
    ) -> AudioClassificationResult:
        feats = extract_audio_features_from_wav_bytes(
            wav_bytes, ambient_rain_noise=ambient_rain_noise
        )
        return self.predict_features(feats)


def fuse_multimodal_crash(
    imu_result: IMUClassificationResult,
    audio_result: AudioClassificationResult | None = None,
    crash_threshold: float = 0.58,
    network_dead_zone: bool = False,
) -> MultimodalCrashAssessment:
    """
    Fuse IMU kinematic classification and Acoustic crash classification into
    calibrated crash_probability, pothole_rejected flag, and transparent failure flags.
    """
    failure_flags = list(imu_result.failure_flags)
    imu_prob = imu_result.crash_probability

    if audio_result is not None:
        failure_flags.extend(audio_result.failure_flags)
        audio_prob = audio_result.crash_audio_probability
        audio_dominant_class = audio_result.predicted_class

        # Under heavy rain acoustic masking, trust IMU more (0.82 / 0.18)
        if "heavy_rain_acoustic_masking" in audio_result.failure_flags:
            fused_prob = 0.82 * imu_prob + 0.18 * audio_prob
        else:
            fused_prob = 0.68 * imu_prob + 0.32 * audio_prob

        # Strong pothole anti-false-positive guardrail:
        feats = imu_result.features
        if (
            (imu_result.predicted_class == "POTHOLE_BUMP" or feats.vertical_impulse_ratio >= 0.58)
            and feats.delta_v < 15.0
            and feats.post_impact_stillness < 0.65
            and audio_result.predicted_class == "road_noise"
        ):
            fused_prob = min(fused_prob, 0.22)
    else:
        failure_flags.append("audio_unavailable_imu_only")
        audio_prob = 0.0
        audio_dominant_class = "unknown"
        fused_prob = imu_prob

    if network_dead_zone:
        failure_flags.append("rural_2g_dead_zone_offline_sms_required")

    # Deduplicate flags preserving order
    seen: set[str] = set()
    unique_flags: list[str] = []
    for f in failure_flags:
        if f not in seen:
            seen.add(f)
            unique_flags.append(f)

    fused_prob = round(float(np.clip(fused_prob, 0.0, 1.0)), 4)
    is_crash = fused_prob >= crash_threshold

    if is_crash:
        classification = "CRASH"
        pothole_rejected = False
        explanation = (
            f"Confirmed crash signature (p={fused_prob:.2f}): peak {imu_result.features.peak_g:.1f}G, "
            f"delta-v {imu_result.features.delta_v:.1f} km/h, post-impact stillness {imu_result.features.post_impact_stillness:.2f}, "
            f"audio={audio_dominant_class}."
        )
    elif imu_result.predicted_class == "POTHOLE_BUMP" or (
        imu_result.features.vertical_impulse_ratio >= 0.58 and imu_result.features.delta_v < 15.0
    ):
        classification = "POTHOLE_BUMP"
        pothole_rejected = True
        explanation = (
            f"Pothole/rough-road spike rejected (p={fused_prob:.2f}): {imu_result.features.peak_g:.1f}G vertical impulse "
            f"(ratio={imu_result.features.vertical_impulse_ratio:.2f}, duration={imu_result.features.duration_ms:.0f}ms) "
            f"without sustained delta-v ({imu_result.features.delta_v:.1f} km/h) or post-impact stillness."
        )
    else:
        classification = imu_result.predicted_class
        pothole_rejected = False
        explanation = (
            f"Non-crash driving event classified as {classification} (p={fused_prob:.2f})."
        )

    return MultimodalCrashAssessment(
        crash_probability=fused_prob,
        imu_score=round(imu_prob, 4),
        audio_score=round(audio_prob, 4),
        is_crash=is_crash,
        pothole_rejected=pothole_rejected,
        classification=classification,
        audio_dominant_class=audio_dominant_class,
        imu_result=imu_result,
        audio_result=audio_result,
        failure_flags=unique_flags,
        explanation=explanation,
    )
