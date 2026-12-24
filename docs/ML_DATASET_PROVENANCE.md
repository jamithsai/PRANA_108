# PRANA-108 ML Dataset Provenance & Proof Document

**Model Version:** `prana108-real-rf-v2.0`
**Generated:** 2026-12-24
**Synthetic Training Rows Used:** `0`
**Raw Download Folder (gitignored):** `backend/ml_data/` (~953.41 MB total on disk)
**Reproducibility Scripts:**
- Downloader: `backend/app/ml/fetch_datasets.py`
- Trainer & Evaluator: `backend/app/ml/train_real_models.py`
- Evaluation Report: `backend/app/ml/data/real_eval_report.json`

This document records the **exact public websites, repositories, licenses, file counts, split rules, and limitations** for every dataset used to train and evaluate PRANA-108's crash-detection models. Every source is publicly accessible without login or bypassing any access control.

> **Important Honesty Note:** While these are **100% real public datasets**, none of them are proprietary Indian highway OEM black-box crash logs or clinically validated prospective trial recordings. Specific domain-shift caveats are documented under each dataset below.

---

## Summary Table

| # | Dataset | Host Website | Direct Source URL | License | Local Files / Size | What It Trains / Tests |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **SisFall** (Fall & Movement Dataset) | Hugging Face *(mirror of Universidad de Antioquia)* | `https://huggingface.co/datasets/Trupal7/Sisfall_Dataset` | Academic research (Sucerquia et al., 2016) | `4,507` files (`4,505` recordings + Readme + marker) · `716.13 MB` | **IMU Model** (`imu_rf_v2.joblib`) — 50 Hz high-G impact proxy vs. 19 daily activities |
| **2** | **UAH-DriveSet** (`D1–D6_merged.csv`) | GitHub *(mirror of Univ. of Alcalá dataset)* | `https://github.com/geraldowibowo/Driver_Behavior` | Research dataset (Romera et al.) | `6` CSV files · `8.94 MB` | **Real Driving False-Alarm Check** (`D5` & `D6` held out, `653` windows) |
| **3** | **Titung/car-crash-audio-cc** | Hugging Face | `https://huggingface.co/datasets/Titung/car-crash-audio-cc` | `CC-BY-3.0` *(attribution required)* | `47` files (`46` `.wav` + `metadata.csv`) · `26.36 MB` | **Audio Model** (`audio_rf_v2.joblib`) — `crash` sound class |
| **4** | **ESC-50** (12 selected categories) | GitHub | `https://github.com/karolpiczak/ESC-50` | `CC BY-NC 3.0` *(non-commercial)* | `481` files (`480` `.wav` + `esc50.csv`) · `201.98 MB` | **Audio Model** (`audio_rf_v2.joblib`) — `ambulance`, `scream` proxy, `glass_breaking`, and hard-negative `road_noise` |

---

## Detailed Provenance & Purpose (Plain English + Technical Details)

### 1. SisFall — Triaxial Accelerometer & Gyroscope Recordings
- **Where it came from:** Hosted on Hugging Face at `https://huggingface.co/datasets/Trupal7/Sisfall_Dataset` (direct archive downloaded: `.../resolve/main/SisFall_dataset.zip`, ~221.6 MB; zip removed after extraction to save disk). Original creators: **A. Sucerquia, J.D. López, and J.F. Vargas-Bonilla**, SISTEMIC, Universidad de Antioquia (February 2016, v1.0).
- **Local path:** `backend/ml_data/sisfall/SisFall_dataset/` (`4,505` `.txt` recordings + `Readme.txt`).
- **Sensor & technical specs:**
  - Sampling rate: **200 Hz** (anti-aliased downsampled to **50 Hz** via `scipy.signal.resample_poly(..., 1, 4)` to match smartphone IMU rates).
  - Accelerometer (`ADXL345`): ±16 g, 13-bit → `accel_g = (32.0 / 8192.0) * raw`.
  - Gyroscope (`ITG3200`): ±2000 °/s, 16-bit → `gyro_dps = (4000.0 / 65536.0) * raw`.
  - 38 real human subjects (`SA01–SA23` ages 19–30, `SE01–SE15` ages 60–75).
- **What it is used for (plain English):** Teaches the IMU model to tell the difference between a **sudden, violent impact** (`F01–F15` falls → mapped to `CRASH`) and **everyday sharp jolts that are NOT crashes** — like stumbling (`D18`), jumping (`D19`), collapsing hard into a chair (`D11`), brisk stairs (`D06`), jogging (`D03–D04`), or getting into/out of a car (`D17`).
- **Leak-free split:** Strict **subject-level split**. `28` subjects trained the model (`3,345` recordings), and **`10` completely unseen subjects** (`SA18–SA23`, `SE12–SE15`, **`1,160` recordings**) were held out solely for testing.
- **Measured held-out results:** `88.19%` overall accuracy, `84.42%` macro F1, `95.96%` crash precision, `95.54%` crash recall, `95.75%` crash F1.
  - Honest non-crash false alarms found: `D11` chair collapse `6/50` (`12.0%`), `D19` jumping `3/30` (`10.0%`), `D06` brisk stairs `2/29` (`6.9%`), `D10` rapid low-chair sit `3/50` (`6.0%`), `D05` slow stairs `2/50` (`4.0%`), `D18` stumble `1/30` (`3.3%`), `D17` car entry/exit `1/54` (`1.85%`).
- **Known limitation:** These are waist-mounted human fall simulations (~2.5–6G), **not** real motorcycle or car collision telemetry. Severe vehicle crashes (`>5.5G`, `>28 km/h Δv`) sit outside SisFall's training envelope and are handled by an explicit Newtonian physics guardrail (`physics_high_energy_collision_guardrail`).

---

### 2. UAH-DriveSet (`D1–D6_merged.csv`) — Real Highway Driving Logs
- **Where it came from:** GitHub repository `https://github.com/geraldowibowo/Driver_Behavior` (mirror of merged CSV logs from **UAH-DriveSet**, Romera et al., University of Alcalá, `http://www.robesafe.uah.es/personal/eduardo.romera/uah-driveset/`).
  - Direct files: `D1_merged.csv` through `D6_merged.csv` (`8.94 MB` total).
- **Local path:** `backend/ml_data/uah_driveset_merged/`.
- **Technical specs:** 6 real drivers logging smartphone GPS speed, Roll/Pitch/Yaw, and gravity-removed triaxial acceleration (`Acceleration in X/Y/Z (Gs)`) at ~**1 Hz** (`dt median = 1.0 s`).
- **What it is used for (plain English):** Sanity-checks whether our trained IMU model **accidentally screams "CRASH!" while someone is simply driving on a normal highway**.
- **Leak-free split & result:** Evaluated strictly on held-out drivers **`D5_merged.csv` (`352` windows)** and **`D6_merged.csv` (`301` windows)** (`653` 15-second windows total, restoring `+1.0G` vertical gravity baseline).
  - **Result:** **`0 / 653` false crash alarms (`0.00%` FPR)**.
- **Known limitation:** Because these merged logs are **1 Hz** summaries (one row per second), they test normal driving false alarms well, **not** high-frequency 50 Hz Indian pothole spikes.

---

### 3. Titung/car-crash-audio-cc — Car Crash Sound Clips
- **Where it came from:** Hugging Face at `https://huggingface.co/datasets/Titung/car-crash-audio-cc` (license: **`CC-BY-3.0`** — Creative Commons Attribution).
  - Note: We intentionally did **not** use `Titung/vehicle-audio-dataset` because it is access-gated (`gated: auto`). We used this ungated public dataset instead.
- **Local path:** `backend/ml_data/titung_crash_audio/` (`46` mono 16 kHz PCM_16 `.wav` clips + `metadata.csv`).
- **Attribution proof:** Per-clip source YouTube video title, channel name, `video_id`, `source_url`, and license are stored verbatim in `backend/ml_data/titung_crash_audio/metadata.csv` (across **38 unique YouTube videos**).
  - Sample entries from `metadata.csv`:
    - `clips/lkDPfocjqxE_00.wav` — *Car Crash Sound Effect | Realistic Impact Audio* — Stock Media (`youtube.com/watch?v=lkDPfocjqxE`)
    - `clips/4DWGYoblWbI_00.wav` — *Car Crash Sound Effect No.2* — mithu magicals (`youtube.com/watch?v=4DWGYoblWbI`)
    - `clips/Js_KPDvQ6M4_00.wav` — *Car Crash Accident Compilation - Sound Effect [HD]* — DJ Sound Effects Live (`youtube.com/watch?v=Js_KPDvQ6M4`)
    - `clips/ESdiL9GSEAo_00.wav` — *Car Crash Sound FX | Vehicle Impact Collision Audio* — Free Sounds Library (`youtube.com/watch?v=ESdiL9GSEAo`)
- **What it is used for (plain English):** Teaches the audio model what **metallic crash impacts and crunch sounds** look like in frequency/energy space (RMS, peak dBFS, zero-crossing rate, spectral centroid, `>2.5 kHz` burst ratio, `<300 Hz` thud ratio, and 8-band DCT MFCC 1–3).
- **Leak-free split:** **Group-split by YouTube `video_id`** (`10` completely unseen video IDs held out for testing — `19` peak-centered 2.0s test windows — so clips from the same video never appear in both train and test).
- **Measured held-out result (audio only):** **`15 / 19` (`78.95%`)** unseen crash windows correctly flagged as `crash`.
- **Known limitation:** These are YouTube Creative Commons crash audio/SFX clips, **not** noisy in-cabin smartphone recordings from Indian highways.

---

### 4. ESC-50 (Selected 12 Categories) — Real Environmental & Hard-Negative Audio
- **Where it came from:** GitHub at `https://github.com/karolpiczak/ESC-50` (`https://raw.githubusercontent.com/karolpiczak/ESC-50/master/meta/esc50.csv` and `.../audio/<filename>`). Author: **Karol J. Piczak** (license: **`CC BY-NC 3.0`** — *note: commercial release requires replacing or relicensing this dataset!*).
- **Local path:** `backend/ml_data/esc50/` (`480` 5-second, 44.1 kHz mono `.wav` clips — `40` clips per category across 12 categories, resampled to 16 kHz mono).
- **Exact category mapping & plain-English purpose:**
  - `siren` (40) → **`ambulance`** (teaches model not to confuse an approaching siren with a crash)
  - `glass_breaking` (40) → **`crash`** (real shattering-glass impact transient)
  - `crying_baby` (40) → **`scream`** *(disclosed proxy for human vocal distress)*
  - `engine`, `rain`, `thunderstorm`, `wind`, `train`, `pouring_water`, `fireworks`, `door_wood_knock`, `car_horn` (9 × 40 = 360) → **`road_noise`** *(real hard negatives: heavy monsoon rain, highway wind, loud horns, fireworks booms, engine rumble, knocking thuds)*
- **Leak-free split:** Official ESC-50 cross-validation **`fold 5` held out for testing** (`folds 1–4` train, `115` total real audio test windows across Titung + ESC-50).
- **Measured held-out results (audio only):** `73.04%` overall accuracy, `71.02%` macro F1, `85.19%` crash recall, **`51.11%` crash precision**.
  - Honest per-category false alarms on Fold 5: `rain` **`5/8 (62.5%)`**, `car_horn` **`4/8 (50%)`**, `train` **`4/8 (50%)`**, `fireworks` **`3/8 (37.5%)`**, `pouring_water` **`3/8 (37.5%)`**, `thunderstorm` `1/8`, `engine` `1/8`, `crying_baby` `1/8`, `wind` `0/8`, `door_wood_knock` `0/8`, `siren` `0/8`, `glass_breaking` `8/8 (100%)` TP.
- **Commercial licensing flag:** ESC-50 is **`CC BY-NC 3.0`** (non-commercial). Before commercial/public App Store monetization of PRANA-108, replace ESC-50 with a commercially licensed audio corpus (e.g., AudioSet/FSD50K subsets filtered to CC0/CC-BY) or your own recorded road audio.

---

## Saved Model Artifacts & SHA-256 Proofs

| File | Size | SHA-256 |
| :--- | :--- | :--- |
| `backend/app/ml/artifacts/audio_rf_v2.joblib` | `440,803 bytes` (`~430 KB`) | `647fd66bc8eed0fcc4b4ecdf1daf50ff957731230abbc4a8aa61f7fa6dc1f345` |
| `backend/app/ml/artifacts/imu_rf_v2.joblib` | `1,927,429 bytes` (`~1.88 MB`) | `4e4668b6d3262d962209957acc3850b195a79a672ecad0a7e21c95fe07233ece` |
| `backend/app/ml/data/real_eval_report.json` | `9,577 bytes` | `793e31692b84cd10f46e80e0830445c6bbf2338505375275b05ed1b8791007a2` |

---

## How Anyone Can Reproduce This Proof From Scratch

```powershell
cd backend
python -m app.ml.fetch_datasets      # Downloads all 4 real datasets into backend/ml_data/
python -m app.ml.train_real_models   # Trains .joblib weights & regenerates real_eval_report.json
python -m pytest tests/test_real_ml_models.py tests/test_backend_ml.py -q
```
