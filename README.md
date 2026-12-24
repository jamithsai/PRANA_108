# PRANA-108 — Golden Hour Emergency Care & Anti-Referral Dispatch Platform

> **Road Safety Innovation Challenge & Hackathon 2027** · PanIIT Odisha Summit 2027  
> **Theme 3:** *Emergency Care that Saves Crash Victims*  
> **Pilot Corridors:** Dual-Corridor Deployment — **Odisha NH-16** (Khordha – Bhubaneswar – Cuttack) + **Hyderabad NH-65 / NH-44 / ORR**  
> **Demo Data Disclaimer:** Seeded corridor fleets, hospital capacities, and live traffic signal waves are **DEMO / SIMULATED** sandbox data for evaluation — not connected to live state EMS/ATC feeds.

[![Frontend Live](https://img.shields.io/badge/Frontend-prana--108.vercel.app-447A68)](https://prana-108.vercel.app)
[![Backend Live](https://img.shields.io/badge/Backend-prana--108--backend.onrender.com-3B6E82)](https://prana-108-backend.onrender.com/api/health)
[![ML Model](https://img.shields.io/badge/ML-prana108--real--rf--v2.0-3B6E82)](#6-results-tests-metrics--honest-limitations)

---

## 1. Theme and Problem

**Selected Theme:** **Theme 3 — Emergency Care that Saves Crash Victims.**

In 2024, India's road crash severity climbed to **36.3 deaths per 100 accidents** (up from 21.6 in 2005). Rural roads accounted for **70.8%** of road fatalities, National Highways carried **36.6%** of deaths on ~31% of accidents, and two-wheeler riders (**46.2%**) plus pedestrians (**20.6%**) made up more than two-thirds of lives lost.

**The Exact Problem:** After a highway crash in India, golden-hour survival breaks down at four points:
1. **False alarms & missed silent crashes** from pothole/speed-breaker spikes vs. real impacts.
2. **Deadly inter-hospital "referral traps"** where ambulances rush severe trauma victims to the nearest PHC/CHC lacking CT, blood bank, or trauma OT—wasting 30–60 critical minutes on secondary transfers.
3. **Bystander panic, legal fear & unknown medical history** (blood thinners, clotting issues, rare blood group, ABHA ID) delaying both roadside aid and emergency surgery.
4. **Rural 2G/no-network dead zones** where live crash telemetry cannot reach dispatch.

---

## 2. Solution Overview

**PRANA-108** is a synchronized **Bystander → 108 Command → Trauma ER** platform that closes India's Golden Hour gap end-to-end.

**Who uses it:**
- **Riders & Bystanders (`/responder`, `/demo`, `/auto-check-in`):** Mobile-ready PWA with **EN / HI / OR / TE (Telugu)** DR-ABC/AVPU first-aid guidance and voice readout, **Medical ID onboarding** (allergies, clotting flags, rare blood type, emergency contacts, ABHA ID), **auto-opening Crash Victim Medical QR**, **multi-victim quick count**, **3-stage Highway Ride Safety Check**, **Section 134A / Rah-Veer (₹25,000)** & **PM-RAHAT (₹1,50,000)** legal shields, and **31-byte offline SMS/QR SOS** (*channel limits: SMS needs cellular signal · QR needs a scanner · BLE/LoRa needs a gateway*). Simulation triggers live separately on public `/demo`.
- **108 Dispatch Operators (`/dispatch`):** Role-scoped (**public** sees only their single `tracking_token` ambulance; **108 crew / admin** get full fleet). Interactive **Leaflet + OpenStreetMap** dual-corridor map, clinical **Anti-Referral Routing**, **Green Corridor signal preemption** (simulated), canonical **incident lifecycle timeline** (`Acknowledge → En Route → Arrived → Handover → Closed`), and live rerouting on hospital capacity drops or ER declines.
- **Trauma ER Charge Nurses (`/hospital`):** Role-scoped to authorized facility staff (`hospital_er` / `admin`). Live CT / Blood Bank / Neuro / Trauma OT / ICU readiness toggles, **Accept Trauma Bay / Decline & Auto-Reroute** controls with canonical lifecycle timeline, **individual MIST Pre-Arrival Trauma Cards** with live countdown ETA, surgical red-flag banners, and HL7 FHIR R4 / ABDM JSON export.
- **Evaluators & Engineers (`/eval`):** Transparent **30-Second Model Card** + **Honest Accuracy & Failure Lab** pulling live metrics from `GET /api/eval` (baseline `peak_g >= 3.5G` comparison, CPU latency, confusion matrix, dataset sources, and limitations).

---

## 3. How It Works (Architecture & Key Components)

```text
+-----------------------------------------------------------------------------+
|  Frontend: Next.js 16 (App Router, TypeScript, Tailwind) — Vercel           |
|  /           Mission Control + 3D Exploded Pipeline                         |
|  /responder  Field PWA (EN/HI/OR DR-ABC, Medical ID, Auto-QR, Safety Check) |
|  /dispatch   108 Command (Leaflet OSM Map, Anti-Referral Matrix, Rerouting) |
|  /hospital   Trauma ER (Live CT/ICU/OT Toggles, Individual MIST + e-DAR)    |
|  /eval       Honest Accuracy & Failure Lab (Confusion Matrix + 4 Limits)    |
+-------------------------------------+---------------------------------------+
                                      | REST + WebSocket (/ws)
                                      v
+-----------------------------------------------------------------------------+
|  Backend: FastAPI + SQLAlchemy 2.0 (Dual-Mode PostgreSQL/PostGIS & SQLite) + Redis |
|  ├── Middleware: CORS, RBAC Auth (JWT), X-Request-ID, Rate Limiter, Error Handler  |
|  ├── ML Engine: Pure-NumPy Portable JSON Forests (prana108-real-rf-v2.0)           |
|  ├── Anti-Referral Routing (routing.py): Severity × Readiness × Travel Time      |
|  ├── Canonical Lifecycle + Hospital Accept/Decline Auto-Reroute (state_store.py) |
|  ├── Triage & Legal Shield (triage.py): EN/HI/OR/TE + §134A + PM-RAHAT + FHIR R4 |
|  ├── 3-Stage Safety Check: +30m/+30m Family SOS; 108 only if GPS ≤150m           |
|  └── Offline SOS (offline_packet.py): 31-char v2 / 29-char v1 + CRC-16           |
+-----------------------------------------------------------------------------+
|  Companion Mobile App (mobile/): Expo SDK 58 (TypeScript, v1 parity ready)  |
+-----------------------------------------------------------------------------+
```

### Signature Technical Features
- **3-Stage Highway Ride Safety Check:** Prevents false ambulance dispatches. Missing the initial check-in alerts **family/ICE contacts only**; two follow-up reminders (+30 min, +30 min) resend live GPS; **108 + Highway Response Team** are dispatched **only** at Stage 3 if the GPS stayed within **150 m** across checks.
- **v2 1-Byte Medical Flag Offline SOS:** Packs GPS, crash mechanism, AVPU, bleeding, airway, helmet risk, peak G-force, **and 1 byte of critical medical flags** (blood thinner, clotting disorder, diabetes, rare blood group, etc.) into **31 ASCII characters** (`P108:...`) verified by **CRC-16-CCITT** (backward-compatible with v1 `29`-char packets).
- **Zero-WebGL2 Compatibility:** Uses **Leaflet** (DOM/SVG OpenStreetMap tiles) and pure CSS `preserve-3d` so it runs smoothly even on older laptops/browsers without GPU acceleration.

### Seeded Dual-Corridor Assets (`DEMO / SIMULATED`)
- **20 Hospitals (10 per corridor):**
  - **Odisha NH-16 (10):** AIIMS Bhubaneswar (L1), SCB Medical College Cuttack (L1), Apollo BBSR, Kalinga Hospital, Capital Hospital Unit-6, DHH Khordha, **plus 4 trap PHCs/CHCs** (PHC Janla/Tomando, CHC Jatni, CHC Tangi, PHC Pahala/Phulnakhara).
  - **Hyderabad NH-65 / NH-44 / ORR (10):** Trauma centers & referral hospitals + trap PHCs/CHCs across the Hyderabad corridor (`-hyd` IDs).
- **8 Seeded 108 Ambulances (4 per corridor):** `OD-108-BBSR-01`, `OD-108-KHD-02`, `OD-108-BBSR-03`, `OD-108-CTC-04`, plus 4 Hyderabad `TS-108-*` units.

---

## 4. Setup and Run

### Live Demo (No Local Setup Needed)
- **Web App:** [https://prana-108.vercel.app](https://prana-108.vercel.app)
- **Backend API & Docs:** [https://prana-108-backend.onrender.com/docs](https://prana-108-backend.onrender.com/docs)
- *(Note: Render Free tier sleeps when idle; ping `/api/health` ~30–50s before live judging.)*

### Local Setup — Backend (Python 3.11+ / FastAPI)
```powershell
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Local Setup — Frontend (Node.js 20+ / Next.js 16)
```powershell
cd frontend
npm install
# Optional: point to local backend (defaults to http://localhost:8000)
# $env:NEXT_PUBLIC_API_BASE_URL="http://localhost:8000"
npm run dev
```
Open `http://localhost:3000` (routes: `/`, `/responder`, `/dispatch`, `/hospital`, `/eval`).

### Run Automated Tests
```powershell
# Backend (30 tests)
cd backend
python -m pytest -v

# Frontend typecheck & production build
cd frontend
npx tsc --noEmit
npm run build

# Mobile offline SOS parity test
cd mobile
node --test tests/offlineSos.mjs
```

---

## 5. Data or Components

No paid hardware or proprietary APIs are required. Everything runs on open-source software, public datasets, and free-tier hosting:

| Component / Dataset | Source / Credit | Cost |
|---|---|---|
| IMU fall/impact & ADL kinematics (4,505 raw 200 Hz recordings, 38 subjects) | **SisFall** (Sucerquia et al., Univ. of Antioquia) | Free / Research |
| Driving false-positive check (1 Hz merged logs, D5/D6 held out) | **UAH-DriveSet** (Romera et al., Univ. of Alcalá) | Free / Open |
| Crash & glass-break audio (46 CC-BY-3.0 WAVs, 38 videos) | **`Titung/car-crash-audio-cc`** (Hugging Face) | CC-BY-3.0 |
| Environmental/noise audio (480 WAVs, Fold 5 held out) | **ESC-50** (Piczak, 2015) — *note: CC BY-NC 3.0; swap before commercial use* | Non-Commercial |
| First-aid & triage protocols | **`FirstAidQA`**, **`Baddoub/First-Aid-Dataset`**, **`NLie2/TRIAGE`** | Free / Open |
| Road maps, facilities & routing | **OpenStreetMap / Overpass API (ODbL)**, **OSRM**, **Leaflet** | Free / Open |
| Policy & legal shields | **MoRTH e-DAR**, **PM-RAHAT (₹1.5L)**, **MV Act §134A & Rah-Veer (₹25k)**, **GJAY Odisha**, **Aarogyasri (TS)** | Public Policy |
| Hosting (PoC) | **Vercel** (Frontend Hobby) + **Render** (Backend Free) | ₹0 / mo (pilot) |

*Full SHA-256 dataset and artifact provenance: [`docs/ML_DATASET_PROVENANCE.md`](docs/ML_DATASET_PROVENANCE.md).*

---

## 6. Results (Tests, Metrics & Honest Limitations)

### Held-Out Benchmark (`GET /api/eval` — `prana108-real-rf-v2.0`, 0 Synthetic Training Rows)
Evaluated strictly on **unseen subjects** (`1,160` SisFall test trials across 10 held-out subjects `SA18–SA23` & `SE12–SE15`), deployed via pure-NumPy portable JSON forests (`backend/app/ml/portable_rf.py`):

| Metric | Simple Rule (`peak_g ≥ 3.5G`) | PRANA-108 RF v2.0 |
|---|---|---|
| **Overall Accuracy (4-class)** | 83.2% *(binary)* | **88.2%** (`0.8819`) |
| **Crash Precision** | 76.3% | **96.0%** (`0.9596`) |
| **Crash Recall (Catch Rate)** | 81.9% | **95.5%** (`0.9554`) |
| **Crash F1 Score** | 79.0% | **95.8%** (`0.9575`) |
| **False Crash Alarms (on 1,160 trials)** | 114 | **18 (-84.2%)** |
| **Pothole / Impact-ADL False-Alarm Rate** | — | **5.4%** (`0.0542`) |
| **Normal Driving Check (UAH-DriveSet `D5`/`D6`, 1 Hz)** | — | **0 / 653 false alarms (`0.0%`)** |

**Audio Model (`Titung/car-crash-audio-cc` + `ESC-50` Fold 5, `115` unseen test windows):** `73.0%` accuracy, `71.0%` macro F1, `85.2%` crash recall, `51.1%` crash precision (rain/horn/train/fireworks FPs disclosed in `/eval`).

**CPU Inference Latency (200 runs, pure-NumPy `PortableStandardScalerRF`):** IMU median **`0.88 ms`** (P95 **`1.44 ms`**); Audio median **`0.64 ms`** (P95 **`1.46 ms`**).

### Honest Limitations & Production Notes
- **Pre-clinical datasets:** SisFall captures simulated human falls/ADLs (not OEM vehicle black-box crash telemetry); UAH-DriveSet merged CSVs are **1 Hz** summaries (not 50 Hz pothole spikes). Keep the 10-second Cancel Guard enabled and run Shadow Mode before prospective NH-16/NH-65 trials.
- **Offline channel constraints:** SMS requires cellular signal; QR requires a nearby scanner; BLE/LoRa mesh requires a reachable gateway.
- **Licensing before monetization:** `ESC-50` is **CC BY-NC 3.0** — replace with a commercial-safe dataset prior to commercial launch.
- **Demo data:** Seeded hospitals, ambulances, and Green Wave traffic signals are **DEMO / SIMULATED** sandbox fixtures.

### Automated Verification
- **Backend (`pytest`):** Full RBAC, dual-corridor, FHIR R4, Green Corridor, Prod A infra, real ML v2.0, and canonical lifecycle accept/decline auto-reroute suites passing locally.
- **Frontend (`tsc --noEmit` + `npm run lint` + `npm run build`):** Verified cleanly locally across all routes (`/`, `/demo`, `/responder`, `/auto-check-in`, `/dispatch`, `/hospital`, `/eval`, `/login`).
- **Mobile (`offlineSos.mjs`):** **`2/2 passed`** (Python ↔ JS CRC-16-CCITT parity).
- **Version-independent ML Serving:** Pure-NumPy JSON forest artifacts (`imu_rf_v2.json`, `audio_rf_v2.json`, `max_abs_diff < 1e-9` vs. scikit-learn) eliminate Python/scikit-learn unpickle crashes on Render.

---

## 7. Demo and Pitch Links

- **Live Web App (Deployed PoC):** [https://prana-108.vercel.app](https://prana-108.vercel.app)
- **Live Backend API:** [https://prana-108-backend.onrender.com](https://prana-108-backend.onrender.com)
- **GitHub Repository:** [https://github.com/jamithsai/PRANA_108](https://github.com/jamithsai/PRANA_108)
- **Google Drive Submission Folder (PoC ZIP + Demo Video + Pitch Deck + Idea PDF):** [https://drive.google.com/drive/folders/1Fak-ZuDPLAJQQ4Sp2Z5l_IH0-eCjZbNO](https://drive.google.com/drive/folders/1Fak-ZuDPLAJQQ4Sp2Z5l_IH0-eCjZbNO)
- **Demo Video (`PRANA-108_Demo_Video.mp4`, 1m 58.3s):** Available in the [Google Drive submission folder](https://drive.google.com/drive/folders/1Fak-ZuDPLAJQQ4Sp2Z5l_IH0-eCjZbNO)
- **Pitch Deck (`PRANA-108_Pitch_Deck.pdf` & `.pptx`, 10 slides):** Available in the [Google Drive submission folder](https://drive.google.com/drive/folders/1Fak-ZuDPLAJQQ4Sp2Z5l_IH0-eCjZbNO)
- **Idea Submission (`PRANA-108_Idea_Submission.pdf`, Card 01):** Available in the [Google Drive submission folder](https://drive.google.com/drive/folders/1Fak-ZuDPLAJQQ4Sp2Z5l_IH0-eCjZbNO)

---

## 8. Team

| Member | Role | Responsibility |
|---|---|---|
| **Jamith Sai** | Project Lead, Backend & ML | Product vision, NH-16 pilot design, deployment (Vercel/Render), FastAPI REST/WebSocket hub, IMU+Audio fusion, anti-referral routing, 3-stage safety check & 31B offline SOS |
| **K. Jacob** | Database & Middleware | SQLAlchemy schema, NH-16 hospital & ambulance seed data, Overpass cache, CORS/rate-limit/error-handling middleware |
| **MV Akshaya** | Frontend & Mobile | Next.js 16 Kinetic Cartography UI, Leaflet OSM dispatch map, `/responder` PWA, `/hospital` MIST cards, Expo SDK 58 companion (CRC-16 parity) |
| **P. Vedasri** | Research & Data | Theme 3 problem research, crash & trauma dataset sourcing, road safety evidence, policy frameworks (§134A, PM-RAHAT, e-DAR) & submission documentation |

*Built with open-source tooling and AI-assisted multi-agent engineering; all datasets, models, libraries, and policy frameworks are credited above.*
