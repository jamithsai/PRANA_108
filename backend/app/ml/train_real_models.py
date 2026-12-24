"""Train & honestly evaluate PRANA-108 crash detection models on REAL public datasets.

Zero synthetic training rows. Uses strict group-level splits to prevent leakage:
- Audio (`audio_rf_v2.joblib`):
    * Titung/car-crash-audio-cc (CC-BY-3.0, 46 WAVs) — split by YouTube video ID
    * ESC-50 selected categories (480 WAVs) — official fold 1-4 train / fold 5 test
- IMU (`imu_rf_v2.joblib`):
    * SisFall (4,505 raw 200 Hz ADXL345+ITG3200 recordings, 38 subjects) — resampled
      to 50 Hz, split strictly by SUBJECT_ID (SA18-23 + SE12-15 held out!)
    * UAH-DriveSet D1-D6_merged.csv (6 real drivers, ~1 Hz) — evaluated separately
      as real highway driving false-alarm check (D5 & D6 held out).

Run:
    python -m app.ml.train_real_models
"""

from __future__ import annotations

import csv
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import soundfile as sf
from scipy.signal import resample_poly
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.ml.crash_audio import extract_audio_features_from_signal
from app.ml.crash_imu import extract_imu_features_from_window
from app.ml.portable_rf import export_sklearn_pipeline_to_json

BACKEND_DIR = Path(__file__).resolve().parents[2]
ML_DATA_DIR = BACKEND_DIR / "ml_data"
ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
REPORT_PATH = Path(__file__).resolve().parent / "data" / "real_eval_report.json"

ADXL345_G_PER_LSB = 32.0 / 8192.0       # +/-16g, 13-bit
ITG3200_DPS_PER_LSB = 4000.0 / 65536.0  # +/-2000 deg/s, 16-bit

AUDIO_LABELS = ["crash", "ambulance", "scream", "road_noise"]
IMU_LABELS = ["CRASH", "POTHOLE_BUMP", "HARSH_BRAKE", "NORMAL"]

ESC50_TO_CLASS = {
    "glass_breaking": "crash",
    "siren": "ambulance",
    "crying_baby": "scream",
    "engine": "road_noise",
    "rain": "road_noise",
    "thunderstorm": "road_noise",
    "wind": "road_noise",
    "train": "road_noise",
    "pouring_water": "road_noise",
    "fireworks": "road_noise",
    "door_wood_knock": "road_noise",
    "car_horn": "road_noise",
}

# Honest activity-to-class mapping for 50 Hz SisFall recordings
SISFALL_TEST_SUBJECTS = {"SA18", "SA19", "SA20", "SA21", "SA22", "SA23", "SE12", "SE13", "SE14", "SE15"}
SISFALL_HARD_SHOCK_CODES = {"D08", "D10", "D11", "D13", "D18", "D19"}  # rapid sit/collapse/stumble/jump
SISFALL_DYNAMIC_CODES = {"D03", "D04", "D06"}  # jogging / quick stairs


def _to_mono_16k(samples: np.ndarray, sr: int) -> tuple[np.ndarray, int]:
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    samples = samples.astype(np.float64)
    if sr == 16000:
        return samples, 16000
    from math import gcd
    g = gcd(sr, 16000)
    up, down = 16000 // g, sr // g
    res = resample_poly(samples, up, down)
    return res, 16000


def _active_audio_windows(sig: np.ndarray, sr: int, win_sec: float = 2.0, max_windows: int = 2) -> list[np.ndarray]:
    win_len = int(sr * win_sec)
    if len(sig) <= win_len:
        return [sig] if len(sig) >= 64 else []
    hop = win_len // 2
    candidates = []
    for start in range(0, len(sig) - win_len + 1, hop):
        seg = sig[start:start + win_len]
        rms = float(np.sqrt(np.mean(seg ** 2)))
        candidates.append((rms, start, seg))
    candidates.sort(key=lambda t: t[0], reverse=True)
    picked: list[tuple[int, np.ndarray]] = []
    for rms, start, seg in candidates:
        if rms < 0.01:
            continue
        if all(abs(start - ps) >= win_len // 2 for ps, _ in picked):
            picked.append((start, seg))
        if len(picked) >= max_windows:
            break
    return [seg for _, seg in picked] or [candidates[0][2]]


def build_audio_dataset() -> tuple[list[dict[str, Any]], dict[str, Any]]:
    records: list[dict[str, Any]] = []

    # 1. Titung/car-crash-audio-cc (CC-BY-3.0) — group split by YouTube video ID
    titung_dir = ML_DATA_DIR / "titung_crash_audio" / "clips"
    titung_wavs = sorted(titung_dir.glob("*.wav"))
    video_ids = sorted({w.stem.rsplit("_", 1)[0] for w in titung_wavs})
    # Deterministic ~25% holdout of completely unseen YouTube video IDs
    rng = np.random.default_rng(42)
    shuffled_vids = list(video_ids)
    rng.shuffle(shuffled_vids)
    n_test_vids = max(1, round(len(shuffled_vids) * 0.25))
    test_video_ids = set(shuffled_vids[:n_test_vids])

    for wav_path in titung_wavs:
        vid = wav_path.stem.rsplit("_", 1)[0]
        split = "test" if vid in test_video_ids else "train"
        sig, sr = sf.read(wav_path, dtype="float64")
        sig, sr = _to_mono_16k(sig, sr)
        for idx, seg in enumerate(_active_audio_windows(sig, sr, win_sec=2.0, max_windows=2)):
            feats = extract_audio_features_from_signal(seg, sample_rate=sr, ambient_rain_noise=False)
            records.append({
                "x": feats.to_vector(),
                "y": "crash",
                "source": "titung_crash",
                "subcat": "car_crash_cc",
                "group": f"yt:{vid}",
                "split": split,
                "file": wav_path.name,
                "win": idx,
            })

    # 2. ESC-50 (official fold 5 held out for test)
    esc_dir = ML_DATA_DIR / "esc50"
    esc_csv = esc_dir / "esc50.csv"
    with esc_csv.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            cat = row["category"]
            if cat not in ESC50_TO_CLASS:
                continue
            wav_path = esc_dir / "audio" / row["filename"]
            if not wav_path.exists():
                continue
            fold = int(row["fold"])
            split = "test" if fold == 5 else "train"
            sig, sr = sf.read(wav_path, dtype="float64")
            sig, sr = _to_mono_16k(sig, sr)
            # Peak-centered 2.5s window matching crash detection horizon
            segs = _active_audio_windows(sig, sr, win_sec=2.5, max_windows=1)
            is_rain = cat in ("rain", "thunderstorm", "pouring_water")
            for seg in segs:
                feats = extract_audio_features_from_signal(seg, sample_rate=sr, ambient_rain_noise=is_rain)
                records.append({
                    "x": feats.to_vector(),
                    "y": ESC50_TO_CLASS[cat],
                    "source": "esc50",
                    "subcat": cat,
                    "group": f"esc50_fold:{fold}",
                    "split": split,
                    "file": wav_path.name,
                    "win": 0,
                })

    meta = {
        "titung_wav_files": len(titung_wavs),
        "titung_unique_videos": len(video_ids),
        "titung_test_videos": sorted(test_video_ids),
        "esc50_test_fold": 5,
    }
    return records, meta


def train_and_eval_audio() -> tuple[Pipeline, dict[str, Any]]:
    records, meta = build_audio_dataset()
    train = [r for r in records if r["split"] == "train"]
    test = [r for r in records if r["split"] == "test"]

    X_train = np.asarray([r["x"] for r in train], dtype=np.float64)
    y_train = np.asarray([r["y"] for r in train])
    X_test = np.asarray([r["x"] for r in test], dtype=np.float64)
    y_test = np.asarray([r["y"] for r in test])

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        (
            "clf",
            RandomForestClassifier(
                n_estimators=220,
                max_depth=12,
                min_samples_leaf=2,
                class_weight="balanced",
                random_state=42,
                n_jobs=-1,
            ),
        ),
    ])
    pipe.fit(X_train, y_train)
    preds = pipe.predict(X_test)
    probs = pipe.predict_proba(X_test)
    classes = list(pipe.named_steps["clf"].classes_)
    crash_idx = classes.index("crash")

    cm = confusion_matrix(y_test, preds, labels=AUDIO_LABELS)
    acc = float(accuracy_score(y_test, preds))
    macro_f1 = float(f1_score(y_test, preds, labels=AUDIO_LABELS, average="macro", zero_division=0))

    y_bin_true = (y_test == "crash").astype(int)
    y_bin_pred = (preds == "crash").astype(int)
    c_prec = float(precision_score(y_bin_true, y_bin_pred, zero_division=0))
    c_rec = float(recall_score(y_bin_true, y_bin_pred, zero_division=0))
    c_f1 = float(f1_score(y_bin_true, y_bin_pred, zero_division=0))

    # Per-subcategory breakdown (crucial for honest hard-negative & Titung-only reporting!)
    subcat_stats: dict[str, dict[str, Any]] = {}
    by_sub = defaultdict(list)
    for r, p, prob_row in zip(test, preds, probs):
        by_sub[r["subcat"]].append((r["y"], str(p), float(prob_row[crash_idx])))
    for sub, items in sorted(by_sub.items()):
        n = len(items)
        pred_crash = sum(1 for _, p, _ in items if p == "crash")
        correct = sum(1 for yt, yp, _ in items if yt == yp)
        subcat_stats[sub] = {
            "true_class": items[0][0],
            "test_windows": n,
            "accuracy": round(correct / n, 4),
            "flagged_as_crash": pred_crash,
            "crash_flag_rate": round(pred_crash / n, 4),
            "mean_crash_prob": round(float(np.mean([pr for _, _, pr in items])), 4),
        }

    report = {
        "model_file": "audio_rf_v2.joblib",
        "labels": AUDIO_LABELS,
        "train_windows": len(train),
        "test_windows": len(test),
        "train_class_counts": dict(Counter(y_train)),
        "test_class_counts": dict(Counter(y_test)),
        "split_strategy": "Group split: unseen YouTube video IDs (Titung) + official ESC-50 Fold 5",
        "metrics": {
            "accuracy": round(acc, 4),
            "macro_f1": round(macro_f1, 4),
            "crash_precision": round(c_prec, 4),
            "crash_recall": round(c_rec, 4),
            "crash_f1": round(c_f1, 4),
        },
        "confusion_matrix": [[int(v) for v in row] for row in cm],
        "subcategory_breakdown": subcat_stats,
        "dataset_meta": meta,
    }
    return pipe, report


def _load_sisfall_file(path: Path) -> tuple[np.ndarray, np.ndarray]:
    rows = []
    with path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            clean = line.strip().rstrip(";")
            if not clean:
                continue
            parts = clean.split(",")
            if len(parts) < 6:
                continue
            try:
                rows.append([float(parts[i]) for i in range(6)])
            except ValueError:
                continue
    if len(rows) < 40:
        return np.empty((0, 3)), np.empty((0, 3))
    arr = np.asarray(rows, dtype=np.float64)
    acc_g = arr[:, 0:3] * ADXL345_G_PER_LSB
    gyro_dps = arr[:, 3:6] * ITG3200_DPS_PER_LSB
    return acc_g, gyro_dps


def _sisfall_label(code: str) -> str:
    if code.startswith("F"):
        return "CRASH"  # High-G fall/impact proxy (honestly disclosed!)
    if code in SISFALL_HARD_SHOCK_CODES:
        return "POTHOLE_BUMP"  # Sharp non-crash shock/stumble/jump proxy
    if code in SISFALL_DYNAMIC_CODES:
        return "HARSH_BRAKE"  # Dynamic vigorous motion proxy
    return "NORMAL"


def train_and_eval_imu() -> tuple[Pipeline, dict[str, Any]]:
    sisfall_root = ML_DATA_DIR / "sisfall"
    txt_files = sorted(p for p in sisfall_root.rglob("*.txt") if "readme" not in p.name.lower())
    print(f"[IMU] Extracting 50 Hz features from {len(txt_files)} real SisFall recordings...")

    train_X, train_y = [], []
    test_X, test_y, test_codes = [], [], []
    train_subjects, test_subjects = set(), set()

    for p in txt_files:
        parts = p.stem.split("_")
        if len(parts) < 3:
            continue
        code, subj = parts[0], parts[1]
        acc_g, gyro_dps = _load_sisfall_file(p)
        if len(acc_g) < 100:
            continue

        # Anti-aliased downsample 200 Hz -> 50 Hz
        acc_50 = resample_poly(acc_g, 1, 4, axis=0)
        gyro_50 = resample_poly(gyro_dps, 1, 4, axis=0)
        if len(acc_50) < 15:
            continue

        # Peak-centered 3.5s window (175 samples @ 50 Hz) capturing pre-impact, spike & stillness tail
        mag = np.sqrt(np.sum(acc_50 ** 2, axis=1))
        peak_i = int(np.argmax(mag))
        half_before = 60  # 1.2s
        half_after = 115  # 2.3s
        s0 = max(0, peak_i - half_before)
        s1 = min(len(acc_50), peak_i + half_after)
        if s1 - s0 < 12:
            continue

        feats = extract_imu_features_from_window(
            ax=acc_50[s0:s1, 0],
            ay=acc_50[s0:s1, 1],
            az=acc_50[s0:s1, 2],
            gx=gyro_50[s0:s1, 0],
            gy=gyro_50[s0:s1, 1],
            gz=gyro_50[s0:s1, 2],
            sample_rate_hz=50.0,
        )
        lbl = _sisfall_label(code)
        if subj in SISFALL_TEST_SUBJECTS:
            test_X.append(feats.to_vector())
            test_y.append(lbl)
            test_codes.append(code)
            test_subjects.add(subj)
        else:
            train_X.append(feats.to_vector())
            train_y.append(lbl)
            train_subjects.add(subj)

    X_train = np.asarray(train_X, dtype=np.float64)
    y_train = np.asarray(train_y)
    X_test = np.asarray(test_X, dtype=np.float64)
    y_test = np.asarray(test_y)

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        (
            "clf",
            RandomForestClassifier(
                n_estimators=220,
                max_depth=12,
                min_samples_leaf=2,
                class_weight="balanced",
                random_state=42,
                n_jobs=-1,
            ),
        ),
    ])
    pipe.fit(X_train, y_train)
    preds = pipe.predict(X_test)
    probs = pipe.predict_proba(X_test)
    classes = list(pipe.named_steps["clf"].classes_)
    crash_idx = classes.index("CRASH")

    cm = confusion_matrix(y_test, preds, labels=IMU_LABELS)
    acc = float(accuracy_score(y_test, preds))
    macro_f1 = float(f1_score(y_test, preds, labels=IMU_LABELS, average="macro", zero_division=0))

    y_bin_true = (y_test == "CRASH").astype(int)
    y_bin_pred = (preds == "CRASH").astype(int)
    c_prec = float(precision_score(y_bin_true, y_bin_pred, zero_division=0))
    c_rec = float(recall_score(y_bin_true, y_bin_pred, zero_division=0))
    c_f1 = float(f1_score(y_bin_true, y_bin_pred, zero_division=0))

    # Per-activity false-positive breakdown on hard ADLs
    by_code = defaultdict(list)
    for code, yt, yp, prow in zip(test_codes, y_test, preds, probs):
        by_code[code].append((str(yt), str(yp), float(prow[crash_idx])))
    hard_neg_codes = {}
    for code in sorted(by_code):
        if code.startswith("F"):
            continue
        items = by_code[code]
        n = len(items)
        fp_crash = sum(1 for _, yp, _ in items if yp == "CRASH")
        if fp_crash > 0 or code in SISFALL_HARD_SHOCK_CODES or code in SISFALL_DYNAMIC_CODES:
            hard_neg_codes[code] = {
                "mapped_class": items[0][0],
                "test_trials": n,
                "false_crash_alarms": fp_crash,
                "false_crash_rate": round(fp_crash / n, 4),
            }

    # Separate real highway driving check on UAH-DriveSet D5 & D6 (1 Hz merged logs)
    uah_check = _eval_uah_driving_false_alarms(pipe)

    report = {
        "model_file": "imu_rf_v2.joblib",
        "labels": IMU_LABELS,
        "train_windows": len(train_X),
        "test_windows": len(test_X),
        "train_class_counts": dict(Counter(y_train)),
        "test_class_counts": dict(Counter(y_test)),
        "split_strategy": "Strict subject-level split (unseen subjects SA18-SA23 & SE12-SE15)",
        "train_subjects": sorted(train_subjects),
        "test_subjects": sorted(test_subjects),
        "metrics": {
            "accuracy": round(acc, 4),
            "macro_f1": round(macro_f1, 4),
            "crash_precision": round(c_prec, 4),
            "crash_recall": round(c_rec, 4),
            "crash_f1": round(c_f1, 4),
        },
        "confusion_matrix": [[int(v) for v in row] for row in cm],
        "hard_negative_activity_breakdown": hard_neg_codes,
        "uah_driving_check": uah_check,
    }
    return pipe, report


def _eval_uah_driving_false_alarms(pipe: Pipeline) -> dict[str, Any]:
    """Run held-out real UAH-DriveSet drivers D5 & D6 (1 Hz merged) as a driving FP sanity check."""
    uah_dir = ML_DATA_DIR / "uah_driveset_merged"
    total_windows = 0
    false_crashes = 0
    per_driver = {}
    for fn in ("D5_merged.csv", "D6_merged.csv"):
        fp_path = uah_dir / fn
        if not fp_path.exists():
            continue
        df = pd.read_csv(fp_path)
        ax = df["Acceleration in X (Gs)"].fillna(0.0).to_numpy(dtype=np.float64)
        ay = df["Acceleration in Y (Gs)"].fillna(0.0).to_numpy(dtype=np.float64)
        # D*_merged.csv stores linear/gravity-removed Z (~0.0G baseline); restore +1.0G vertical gravity
        az = df["Acceleration in Z (Gs)"].fillna(0.0).to_numpy(dtype=np.float64) + 1.0
        t_s = df["Timestamp (seconds)"].fillna(0.0).to_numpy(dtype=np.float64)

        w_count = 0
        w_fp = 0
        win = 15  # ~15s driving windows at 1 Hz
        for i in range(0, len(ax) - win, win):
            feats = extract_imu_features_from_window(
                ax=ax[i:i + win],
                ay=ay[i:i + win],
                az=az[i:i + win],
                t_ms=(t_s[i:i + win] * 1000.0).tolist(),
                sample_rate_hz=1.0,
            )
            pred = pipe.predict(np.asarray([feats.to_vector()], dtype=np.float64))[0]
            w_count += 1
            if str(pred) == "CRASH":
                w_fp += 1
        per_driver[fn] = {"windows": w_count, "false_crash_alarms": w_fp}
        total_windows += w_count
        false_crashes += w_fp

    return {
        "drivers_tested": ["D5_merged.csv", "D6_merged.csv"],
        "sampling_rate_note": "1 Hz merged driving logs (lower resolution than 50 Hz smartphone crash windows)",
        "total_windows": total_windows,
        "false_crash_alarms": false_crashes,
        "false_crash_rate": round(false_crashes / max(total_windows, 1), 4),
        "per_driver": per_driver,
    }


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)

    print("[1/2] Training & evaluating REAL Audio model...")
    audio_pipe, audio_report = train_and_eval_audio()
    audio_out = ARTIFACTS_DIR / "audio_rf_v2.joblib"
    joblib.dump(audio_pipe, audio_out, compress=3)
    audio_json = ARTIFACTS_DIR / "audio_rf_v2.json"
    export_sklearn_pipeline_to_json(audio_pipe, "real:titung_esc50_v2", audio_json)
    print(f"  Saved {audio_out} ({audio_out.stat().st_size // 1024} KB) + {audio_json.name} ({audio_json.stat().st_size // 1024} KB)")
    print(f"  Audio metrics (unseen videos + ESC-50 fold 5): {audio_report['metrics']}")

    print("[2/2] Training & evaluating REAL IMU model...")
    imu_pipe, imu_report = train_and_eval_imu()
    imu_out = ARTIFACTS_DIR / "imu_rf_v2.joblib"
    joblib.dump(imu_pipe, imu_out, compress=3)
    imu_json = ARTIFACTS_DIR / "imu_rf_v2.json"
    export_sklearn_pipeline_to_json(imu_pipe, "real:sisfall_uah_v2", imu_json)
    print(f"  Saved {imu_out} ({imu_out.stat().st_size // 1024} KB) + {imu_json.name} ({imu_json.stat().st_size // 1024} KB)")
    print(f"  IMU metrics (unseen SisFall subjects): {imu_report['metrics']}")
    print(f"  UAH D5/D6 driving FP check: {imu_report['uah_driving_check']['false_crash_alarms']}/{imu_report['uah_driving_check']['total_windows']}")

    full_report = {
        "model_version": "prana108-real-rf-v2.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "synthetic_training_rows_used": 0,
        "audio": audio_report,
        "imu": imu_report,
        "honest_limitations": [
            "Titung/car-crash-audio-cc (46 WAVs, CC-BY-3.0) contains YouTube Creative Commons crash audio/SFX clips rather than in-cabin Indian highway smartphone crash recordings.",
            "ESC-50 crying_baby is used as a vocal-distress proxy for scream; ESC-50 does not contain a tire-screech class (the real audio model predicts 4 classes: crash, ambulance, scream, road_noise).",
            "SisFall (4,505 raw 200 Hz recordings, 38 subjects) captures simulated human falls/impacts (F01-F15) and ADLs (D01-D19), NOT real car or motorcycle OEM black-box crash telemetry.",
            "UAH-DriveSet D1-D6_merged.csv logs are 1 Hz merged summaries (~1s interval), so they validate false alarms during real driving rather than high-frequency pothole spikes.",
            "Models are NOT clinically validated on prospective Indian road/NH-16/NH-65 crash trials. Keep the 10-second Cancel Guard enabled and validate in Shadow Mode before live 108 auto-dispatch.",
        ],
    }
    REPORT_PATH.write_text(json.dumps(full_report, indent=2), encoding="utf-8")
    print(f"[DONE] Wrote real evaluation report to {REPORT_PATH}")


if __name__ == "__main__":
    main()
