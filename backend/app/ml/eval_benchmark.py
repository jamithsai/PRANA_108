"""
Honest Real-Data Evaluation Benchmark for PRANA-108 (`prana108-real-rf-v2.0`).

Serves persisted held-out metrics from `data/real_eval_report.json` produced by
`python -m app.ml.train_real_models` using ZERO synthetic training rows:
- IMU: SisFall 200 Hz ADXL345+ITG3200 (4,505 real recordings, 10 unseen subjects held out)
  + UAH-DriveSet D5/D6 real driving false-alarm check (653 windows, 0 FP)
- Audio: Titung/car-crash-audio-cc (46 WAVs, unseen YouTube video IDs)
  + ESC-50 (480 WAVs across 12 categories, official Fold 5 held out)
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.schemas.contracts import (
    ConfusionMatrixOut,
    DatasetSourceOut,
    EvalBenchmarkOut,
    FailureModeOut,
    utc_now,
)

LABELS = ["CRASH", "POTHOLE_BUMP", "HARSH_BRAKE", "NORMAL"]
REAL_REPORT_PATH = Path(__file__).resolve().parent / "data" / "real_eval_report.json"


def _build_from_real_report(report: dict[str, Any]) -> EvalBenchmarkOut:
    imu = report["imu"]
    aud = report["audio"]
    imu_m = imu["metrics"]
    aud_m = aud["metrics"]
    cm = imu["confusion_matrix"]
    uah = imu["uah_driving_check"]

    pothole_total = max(sum(cm[1]), 1)
    pothole_fp = int(cm[1][0])
    pothole_fpr = round(pothole_fp / pothole_total, 4)

    brake_total = max(sum(cm[2]), 1)
    brake_fp = int(cm[2][0])
    brake_fpr = round(brake_fp / brake_total, 4)

    sub = aud.get("subcategory_breakdown", {})
    rain_stat = sub.get("rain", {})
    horn_stat = sub.get("car_horn", {})
    fw_stat = sub.get("fireworks", {})
    train_stat = sub.get("train", {})
    pour_stat = sub.get("pouring_water", {})
    cc_stat = sub.get("car_crash_cc", {})

    act = imu.get("hard_negative_activity_breakdown", {})
    d11 = act.get("D11", {})
    d19 = act.get("D19", {})
    d17 = act.get("D17", {})

    return EvalBenchmarkOut(
        model_version=str(report["model_version"]),
        evaluated_at=utc_now(),
        evaluated_windows=int(imu["test_windows"]),
        dataset_sources=[
            DatasetSourceOut(
                name="SisFall (200 Hz ADXL345 + ITG3200)",
                role="Real triaxial high-G impact/fall proxy (F01-F15) vs. 19 ADLs (D01-D19)",
                license_or_attribution="Sucerquia et al., Universidad de Antioquia (2016)",
                sample_count=int(imu["train_windows"]) + int(imu["test_windows"]),
                notes=(
                    f"Subject-level split: {len(imu['train_subjects'])} train / "
                    f"{len(imu['test_subjects'])} unseen test subjects ({imu['test_windows']} test trials). "
                    f"Human-fall proxy, NOT OEM vehicle crash telemetry."
                ),
            ),
            DatasetSourceOut(
                name="UAH-DriveSet (D1-D6_merged.csv)",
                role="Real highway driving false-alarm check (6 drivers, ~1 Hz merged logs)",
                license_or_attribution="Romera et al., University of Alcalá (UAH-DriveSet)",
                sample_count=int(uah["total_windows"]),
                notes=(
                    f"Held-out drivers D5 & D6: {uah['false_crash_alarms']}/{uah['total_windows']} "
                    f"false crash alarms ({uah['false_crash_rate'] * 100:.2f}% FPR). 1 Hz logs validate normal driving, not 50 Hz potholes."
                ),
            ),
            DatasetSourceOut(
                name="Titung/car-crash-audio-cc (CC-BY-3.0)",
                role="Real crash audio WAV clips (group-split by YouTube video ID)",
                license_or_attribution="CC-BY-3.0 (YouTube Creative Commons; full attribution in metadata.csv)",
                sample_count=int(aud["dataset_meta"]["titung_wav_files"]),
                notes=(
                    f"Unseen video-ID crash recall: {cc_stat.get('flagged_as_crash', 0)}/"
                    f"{cc_stat.get('test_windows', 0)} ({cc_stat.get('crash_flag_rate', 0) * 100:.1f}%). "
                    f"Audio-only metrics: {aud_m['accuracy'] * 100:.1f}% acc, {aud_m['crash_precision'] * 100:.1f}% prec, {aud_m['crash_recall'] * 100:.1f}% rec."
                ),
            ),
            DatasetSourceOut(
                name="ESC-50 (12 road/ambient/hard-negative categories)",
                role="Real siren, rain, wind, horn, engine, fireworks, thunderstorm, glass_breaking WAVs",
                license_or_attribution="Piczak (ESC-50, CC BY-NC 3.0)",
                sample_count=480,
                notes=(
                    f"Official Fold 5 held out ({aud['test_windows']} total real audio test windows). "
                    "crying_baby used as vocal-distress proxy for scream; no tire-screech class in ESC-50."
                ),
            ),
        ],
        confusion_matrix=ConfusionMatrixOut(
            labels=LABELS,
            matrix=[[int(v) for v in row] for row in cm],
            accuracy=float(imu_m["accuracy"]),
            crash_precision=float(imu_m["crash_precision"]),
            crash_recall=float(imu_m["crash_recall"]),
            crash_f1=float(imu_m["crash_f1"]),
        ),
        pothole_false_positive_rate=pothole_fpr,
        harsh_brake_false_positive_rate=brake_fpr,
        failure_modes=[
            FailureModeOut(
                id="heavy_rain_acoustic_masking",
                title="Heavy Rain & Water Spray False Crash Audio Alerts",
                condition="Real broadband rain hiss and wet-road spray closely resemble crash energy on 9 static audio summary features.",
                observed_degradation=(
                    f"ESC-50 Fold 5 audio-only falsely flagged rain "
                    f"{rain_stat.get('flagged_as_crash', 0)}/{rain_stat.get('test_windows', 0)} "
                    f"({rain_stat.get('crash_flag_rate', 0) * 100:.1f}%) and pouring_water "
                    f"{pour_stat.get('flagged_as_crash', 0)}/{pour_stat.get('test_windows', 0)} "
                    f"({pour_stat.get('crash_flag_rate', 0) * 100:.1f}%) as crash."
                ),
                mitigation="Fusion shifts weight to 82/18 IMU-dominant under rain masking and flags `heavy_rain_acoustic_masking`. Next ML upgrade: add temporal crest factor & spectral flux on raw WAV frames.",
            ),
            FailureModeOut(
                id="acoustic_hard_negatives",
                title="Traffic Horns, Trains & Fireworks Trigger Audio False Positives",
                condition="Audio-only classifier struggles with loud sustained or impulsive road noises (51.1% overall crash precision on real audio).",
                observed_degradation=(
                    f"Fold 5 audio-only false alarms: car_horn "
                    f"{horn_stat.get('flagged_as_crash', 0)}/{horn_stat.get('test_windows', 0)}, "
                    f"train {train_stat.get('flagged_as_crash', 0)}/{train_stat.get('test_windows', 0)}, "
                    f"fireworks {fw_stat.get('flagged_as_crash', 0)}/{fw_stat.get('test_windows', 0)}."
                ),
                mitigation="Never dispatch on audio alone; require IMU agreement plus 10-second Cancel Guard.",
            ),
            FailureModeOut(
                id="high_energy_adl_hard_negatives",
                title="High-Energy Non-Crash Impacts (Hard Chair Collapse / Jumping)",
                condition="Sharp vertical/body shocks on unseen SisFall subjects overlap with low-energy fall impacts.",
                observed_degradation=(
                    f"Unseen subject false alarms: D11 collapse "
                    f"{d11.get('false_crash_alarms', 0)}/{d11.get('test_trials', 0)}, "
                    f"D19 jump {d19.get('false_crash_alarms', 0)}/{d19.get('test_trials', 0)}, "
                    f"D17 car entry/exit {d17.get('false_crash_alarms', 0)}/{d17.get('test_trials', 0)}."
                ),
                mitigation="Vertical-pothole physics guardrail + 10-second rider cancel countdown prevent wasted 108 dispatch.",
            ),
            FailureModeOut(
                id="domain_shift_gap",
                title="Human-Fall Proxy vs. Real Highway Vehicle Collisions",
                condition="No open, ungated OEM smartphone car/two-wheeler crash dataset exists at scale; SisFall captures waist-mounted falls (~2.5-6G).",
                observed_degradation="Severe vehicle collisions (>5.5G, >28 km/h delta-v) sit outside SisFall's training envelope.",
                mitigation="Explicit auditable Newtonian collision guardrail (`physics_high_energy_collision_guardrail`) handles out-of-distribution severe crashes until real field/Shadow-Mode ride data is collected.",
            ),
        ],
        honest_limitations=list(report.get("honest_limitations", [])),
        baseline_comparison=report.get("baseline_comparison"),
        latency_ms=report.get("latency_ms"),
    )


@lru_cache(maxsize=1)
def run_honest_benchmark() -> EvalBenchmarkOut:
    """Return cached REAL held-out evaluation report for /api/eval."""
    if REAL_REPORT_PATH.exists():
        report = json.loads(REAL_REPORT_PATH.read_text(encoding="utf-8"))
        return _build_from_real_report(report)
    raise RuntimeError(
        f"Real evaluation report missing at {REAL_REPORT_PATH}. "
        "Run `python -m app.ml.train_real_models` first."
    )
