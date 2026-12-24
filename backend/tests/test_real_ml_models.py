"""Verification tests for real-data ML artifacts, leak-free splits & honest /api/eval."""

from __future__ import annotations

import json
from pathlib import Path

from app.ml.crash_audio import AcousticCrashDetector
from app.ml.crash_imu import IMUCrashClassifier, IMUFeatures
from app.ml.eval_benchmark import REAL_REPORT_PATH, run_honest_benchmark


def test_real_joblib_artifacts_load():
    imu = IMUCrashClassifier()
    aud = AcousticCrashDetector()
    assert imu.model_source == "real:sisfall_uah_v2"
    assert aud.model_source == "real:titung_esc50_v2"
    assert "CRASH" in imu.classes_
    assert "crash" in aud.classes_


def test_real_eval_report_is_leak_free_and_honest():
    assert REAL_REPORT_PATH.exists()
    report = json.loads(REAL_REPORT_PATH.read_text(encoding="utf-8"))
    assert report["model_version"] == "prana108-real-rf-v2.0"
    assert report["synthetic_training_rows_used"] == 0

    # Strict subject-level isolation for SisFall IMU
    train_s = set(report["imu"]["train_subjects"])
    test_s = set(report["imu"]["test_subjects"])
    assert len(test_s) == 10
    assert train_s.isdisjoint(test_s), "Subject leakage detected!"
    assert report["imu"]["test_windows"] == 1160

    # Honest non-fabricated audio & UAH driving checks
    assert 0.50 <= report["audio"]["metrics"]["accuracy"] <= 0.98
    assert report["imu"]["uah_driving_check"]["total_windows"] >= 500
    assert report["imu"]["uah_driving_check"]["false_crash_alarms"] == 0

    run_honest_benchmark.cache_clear()
    out = run_honest_benchmark()
    assert out.model_version == "prana108-real-rf-v2.0"
    assert out.evaluated_windows == 1160
    assert len(out.failure_modes) >= 4
    assert len(out.honest_limitations) >= 4


def test_physics_guardrails_for_ood_vehicle_crash_and_pothole():
    imu = IMUCrashClassifier()
    severe = IMUFeatures(
        peak_g=8.4,
        jerk_max=240.0,
        delta_v=52.0,
        post_impact_stillness=0.88,
        pitch_roll_delta=55.0,
        vertical_impulse_ratio=0.28,
        duration_ms=260.0,
    )
    res = imu.predict_features(severe)
    assert res.predicted_class == "CRASH"
    assert res.crash_probability >= 0.80

    pothole = IMUFeatures(
        peak_g=4.5,
        jerk_max=160.0,
        delta_v=6.0,
        post_impact_stillness=0.25,
        pitch_roll_delta=10.0,
        vertical_impulse_ratio=0.78,
        duration_ms=55.0,
    )
    pres = imu.predict_features(pothole)
    assert pres.predicted_class == "POTHOLE_BUMP"
    assert pres.crash_probability <= 0.25
