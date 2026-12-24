"""Download real, ungated public audio & IMU datasets into backend/ml_data/.

Sources (all publicly accessible without login or gated access):
1. Titung/car-crash-audio-cc (CC-BY-3.0, 46 real crash audio WAV clips + metadata.csv)
2. karolpiczak/ESC-50 (CC BY-NC 3.0, selected road/ambient/hard-negative WAV clips via meta/esc50.csv)
3. geraldowibowo/Driver_Behavior (UAH-DriveSet merged D1..D6 driving CSV logs, 6 drivers)
4. Trupal7/Sisfall_Dataset (SisFall 200 Hz raw ADXL345/ITG3200 falls & daily activities, 38 subjects)

Run:
    python -m app.ml.fetch_datasets
"""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ML_DATA_DIR = Path(__file__).resolve().parents[2] / "ml_data"

ESC50_TARGET_CATEGORIES = {
    "siren",          # -> ambulance
    "car_horn",       # -> road_noise / traffic horn
    "engine",         # -> road_noise
    "rain",           # -> road_noise (heavy rain masking!)
    "thunderstorm",   # -> road_noise (heavy rain/boom hard neg)
    "wind",           # -> road_noise (highway wind)
    "train",          # -> road_noise (rumble)
    "pouring_water",  # -> road_noise (wet road spray)
    "fireworks",      # -> road_noise (loud impulse hard neg!)
    "door_wood_knock",# -> road_noise (thump hard neg!)
    "glass_breaking", # -> crash-like transient (kept separate / labeled!)
    "crying_baby",    # -> scream (vocal distress proxy — disclosed honestly!)
}

UAH_DRIVERS = [f"D{i}_merged.csv" for i in range(1, 7)]


def _download(url: str, dest: Path, timeout: int = 60) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest.stat().st_size
    req = urllib.request.Request(url, headers={"User-Agent": "PRANA-108-ML-Trainer/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        tmp = dest.with_suffix(dest.suffix + ".part")
        with tmp.open("wb") as f:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                f.write(chunk)
        tmp.replace(dest)
    return dest.stat().st_size


def fetch_titung_crash_audio() -> None:
    out_dir = ML_DATA_DIR / "titung_crash_audio"
    out_dir.mkdir(parents=True, exist_ok=True)
    api_url = "https://huggingface.co/api/datasets/Titung/car-crash-audio-cc"
    meta = json.loads(urllib.request.urlopen(api_url, timeout=30).read().decode("utf-8"))
    files = [s["rfilename"] for s in meta.get("siblings", []) if s["rfilename"].endswith((".wav", ".csv"))]
    base = "https://huggingface.co/datasets/Titung/car-crash-audio-cc/resolve/main/"
    print(f"[Titung] Downloading {len(files)} files...")
    ok = 0
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(_download, base + rf, out_dir / rf, 60): rf for rf in files}
        for fut in as_completed(futs):
            rf = futs[fut]
            try:
                fut.result()
                ok += 1
            except Exception as exc:
                print(f"  [Titung WARN] {rf}: {exc}", file=sys.stderr)
    print(f"[Titung] Ready: {ok}/{len(files)} files in {out_dir}")


def fetch_esc50_subset() -> None:
    out_dir = ML_DATA_DIR / "esc50"
    meta_path = out_dir / "esc50.csv"
    base = "https://raw.githubusercontent.com/karolpiczak/ESC-50/master/"
    _download(base + "meta/esc50.csv", meta_path, timeout=30)
    rows = []
    with meta_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["category"] in ESC50_TARGET_CATEGORIES:
                rows.append(row)
    print(f"[ESC-50] Downloading {len(rows)} WAVs across {len(ESC50_TARGET_CATEGORIES)} categories...")
    ok = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {
            ex.submit(_download, base + "audio/" + r["filename"], out_dir / "audio" / r["filename"], 45): r["filename"]
            for r in rows
        }
        for fut in as_completed(futs):
            fn = futs[fut]
            try:
                fut.result()
                ok += 1
            except Exception as exc:
                print(f"  [ESC-50 WARN] {fn}: {exc}", file=sys.stderr)
    print(f"[ESC-50] Ready: {ok}/{len(rows)} WAVs in {out_dir / 'audio'}")


def fetch_uah_merged() -> None:
    out_dir = ML_DATA_DIR / "uah_driveset_merged"
    base = "https://raw.githubusercontent.com/geraldowibowo/Driver_Behavior/HEAD/"
    print(f"[UAH] Downloading {len(UAH_DRIVERS)} driver CSV logs...")
    for fn in UAH_DRIVERS:
        sz = _download(base + fn, out_dir / fn, timeout=60)
        print(f"  [UAH] {fn}: {sz // 1024} KB")


def fetch_sisfall() -> None:
    out_dir = ML_DATA_DIR / "sisfall"
    zip_path = out_dir / "SisFall_dataset.zip"
    extract_marker = out_dir / ".extracted"
    url = "https://huggingface.co/datasets/Trupal7/Sisfall_Dataset/resolve/main/SisFall_dataset.zip"
    if not extract_marker.exists():
        print("[SisFall] Downloading SisFall_dataset.zip (~222 MB)...")
        sz = _download(url, zip_path, timeout=300)
        print(f"[SisFall] Downloaded {sz / 1024 / 1024:.1f} MB. Extracting .txt recordings...")
        count = 0
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.namelist():
                if member.lower().endswith(".txt") and not member.startswith("__MACOSX"):
                    zf.extract(member, out_dir)
                    count += 1
        extract_marker.write_text(f"{count}\n", encoding="utf-8")
        zip_path.unlink(missing_ok=True)
        print(f"[SisFall] Extracted {count} raw 200 Hz IMU recordings (removed zip to save disk).")
    else:
        print(f"[SisFall] Already extracted ({extract_marker.read_text().strip()} files).")


def main() -> None:
    ML_DATA_DIR.mkdir(parents=True, exist_ok=True)
    fetch_titung_crash_audio()
    fetch_esc50_subset()
    fetch_uah_merged()
    fetch_sisfall()
    print("[DONE] All real public datasets downloaded to", ML_DATA_DIR)


if __name__ == "__main__":
    main()
