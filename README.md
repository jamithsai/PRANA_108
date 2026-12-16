# PRANA-108 — Golden Hour Emergency Care & Anti-Referral Dispatch Platform

**Road Safety Hackathon 2027 · Theme 3: Emergency Care**  
*Pilot Corridor: NH-16 Khordha – Bhubaneswar – Cuttack (Odisha, India)*

PRANA-108 is a synchronized bystander-to-108-to-Trauma-ER platform designed to cut India's post-crash "Golden Hour" fatality gap by solving four real-world bottlenecks:
1. **Pothole vs. Crash False Alarms:** Multi-modal IMU kinematics + acoustic spectral verification rejects speed-breakers/potholes before locking 108 dispatch (with a 10-second bystander false-alarm cancel countdown).
2. **Deadly Inter-Hospital "Referral Traps":** Instead of routing severe trauma blindly to the geographically nearest PHC/CHC lacking CT, blood bank, or neurosurgery, PRANA-108 matches injury severity against live hospital readiness and OSRM road travel time—and dynamically re-routes active dispatches if an ER toggles off CT/ICU capacity.
3. **Bystander Panic & Legal Fear:** Provides high-contrast **English / Hindi / Odia** DR-ABC & AVPU stabilization guidance (with spinal/helmet safety locks and Web Speech voice readout) alongside **Section 134A Motor Vehicles Act (Rah-Veer ₹25,000 Good Samaritan Shield)** and **PM-RAHAT ₹1,50,000 Cashless Golden-Hour Stabilization** eligibility.
4. **Rural 2G/No-Network Dead Zones:** Encodes incident GPS, mechanism, AVPU, bleeding, airway, helmet risk, and peak G-force into a **<160-byte CRC-16-CCITT verified SMS/QR SOS packet** (`P108:...`, ~29 ASCII bytes).

---

## Architecture

```
+-----------------------------------------------------------------------+
|  /responder (Mobile PWA)        /dispatch (108 Ops)   /hospital (ER)  |
|  IMU + Audio + DR-ABC/AVPU      MapLibre NH-16 Map    Live CT/ICU/OT  |
|  10s Cancel + <160B Offline SOS Anti-Referral Matrix  MIST + e-DAR    |
+------------------+-----------------------+-------------------+--------+
                   | REST + WebSocket (/ws)                    |
                   v                                           v
+-----------------------------------------------------------------------+
|  FastAPI Backend (backend/app/main.py)                                |
|  ├── Middleware: CORS, X-Request-ID, Rate Limiter, JSON Error Handler |
|  ├── ML Engine: IMU Classifier (crash_imu.py) + Audio (crash_audio.py)|
|  ├── Clinical Routing: Severity x Readiness x OSRM / NH-16 Fallback   |
|  ├── Bystander Triage: EN/HI/OR DR-ABC + Rah-Veer + PM-RAHAT + e-DAR  |
|  ├── Offline SOS: <160B Binary Bit-Packer + CRC-16-CCITT              |
|  └── SQLite + SQLAlchemy 2.0 (10 NH-16 Hospitals + 4 108 Ambulances)  |
+-----------------------------------------------------------------------+
```

### Seeded NH-16 Khordha – Bhubaneswar – Cuttack Corridor
- **Level-1 Trauma Centers:** AIIMS Bhubaneswar (Patrapada, NH-16), SCB Medical College & Hospital (Cuttack)
- **Tertiary / District Facilities:** Apollo Hospitals Bhubaneswar, Kalinga Hospital, Capital Hospital Unit-6, DHH Khordha
- **Peripheral Clinics (Anti-Referral Contrast):** PHC Janla / Tomando, CHC Jatni, CHC Tangi, PHC Pahala / Phulnakhara
- **108 Ambulances:** `OD-108-BBSR-01` (AIIMS Bay), `OD-108-KHD-02` (Pitapalli-Khordha), `OD-108-BBSR-03` (Rasulgarh), `OD-108-CTC-04` (Phulnakhara)
- Includes an optional OpenStreetMap Overpass API fetcher (`fetch_overpass_nh16_facilities`) backed by a local cached JSON fallback so offline demos always work.

---

## Setup & Run Commands

### 1. Backend (Python 3.13+ / FastAPI)
```powershell
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
API docs: `http://localhost:8000/docs`  
Contracts specification: [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md)

### 2. Frontend (Next.js App Router + TypeScript + Tailwind)
```powershell
cd frontend
npm install
npm run dev
```
App routes:
- `http://localhost:3000/` — Mission Control Launcher
- `http://localhost:3000/responder` — Bystander Edge Sensor & Triage PWA
- `http://localhost:3000/dispatch` — 108 Command Center & Anti-Referral Map
- `http://localhost:3000/hospital` — Trauma ER Readiness & MIST Pre-Arrival Bay
- `http://localhost:3000/eval` — Honest Accuracy & Failure Lab

### 3. Tests
```powershell
cd backend
python -m pytest -v
```
```powershell
cd frontend
npx tsc --noEmit
npm run build
```

---

## Honest Limitations & Known Failure Modes

PRANA-108 intentionally exposes an **Honest Accuracy & Failure Lab** (`/api/eval` and `/eval`) rather than claiming synthetic 100% accuracy:
1. **Heavy Rain & Wind Acoustic Masking:** Strong monsoon wind or heavy rain noise (>75 dB broadband) reduces audio crash confidence and increases reliance on IMU kinematics.
2. **Loose / Unmounted Phone in Pocket or Bag:** Unsecured phones experience secondary clatter spikes that mimic multi-axis impacts unless dampened by velocity/post-impact stillness checks.
3. **Rural 2G / Cellular Dead Zones:** Live telemetry upload and WebSocket dispatch degrade in dark spots along highway stretches, requiring fallback to the `<160`-byte SMS/QR `OfflineSOSPacket`.
4. **Stale Hospital Bed / Equipment Telemetry:** Anti-referral accuracy depends on ER charge nurses updating CT/ICU/blood-bank toggles promptly; stale hospital state can cause suboptimal routing until refreshed.
5. **Pre-Hospital Prototype Disclaimer:** Sensor classifiers are benchmarked on held-out feature windows modeled from public driving/audio corpora—not yet clinically validated on prospective NH-16 trauma field trials.

---

## Credits & Open Data / Policy References

- **IMU Driving & Rough-Road Kinematics:** UAH-DriveSet (Romera et al., University of Alcalá)
- **Vehicle & Crash Acoustic Classes:** `Titung/vehicle-audio-dataset` (crash, tire screech, scream, ambulance siren, road noise)
- **First-Aid & Bystander Triage Guidance:** `FirstAidQA`, `Baddoub/First-Aid-Dataset`, and `NLie2/TRIAGE` (DR-ABC / AVPU clinical protocols)
- **Geospatial & Routing Infrastructure:** OpenStreetMap & Overpass API (ODbL), OSRM (Open Source Routing Machine), MapLibre GL JS
- **Indian Road Safety & Legal/Policy Frameworks:**
  - MoRTH **e-DAR** (Electronic Detailed Accident Report)
  - **PM-RAHAT** (Cashless Golden-Hour Stabilization up to ₹1,50,000)
  - **Motor Vehicles Act Section 134A & MoRTH Rah-Veer Scheme** (Good Samaritan legal protection & ₹25,000 award)
  - **Gopabandhu Jan Arogya Yojana (GJAY)** Odisha empanelment
