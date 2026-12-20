# PRANA-108 API & WebSocket Contracts

> Single source of truth for REST endpoints, Pydantic v2 schemas (`backend/app/schemas/contracts.py`), and WebSocket events (`/ws`).

Base URL (local dev): `http://localhost:8000`  
WebSocket URL (local dev): `ws://localhost:8000/ws`  
All error responses follow the structured envelope:
```json
{
  "error": {
    "code": "VALIDATION_ERROR | NOT_FOUND | BAD_PACKET | RATE_LIMITED | INTERNAL_ERROR",
    "message": "Human-readable description",
    "request_id": "uuid-from-X-Request-ID-header",
    "details": null
  }
}
```
Every response includes the `X-Request-ID` header.

---

## 1. Health

### `GET /api/health`
Response (`HealthOut`, 200):
```json
{
  "status": "ok",
  "service": "prana-108-api",
  "version": "0.1.0",
  "database_ok": true,
  "hospitals_seeded": 10,
  "ambulances_seeded": 4,
  "active_ws_clients": 2,
  "timestamp": "2027-01-15T10:00:00Z"
}
```

---

## 2. Emergency Medical ID & ICE Contacts (v3)

### `POST /api/profiles`
Creates or updates a Rider/User Medical Profile (`MedicalProfileIn`) -> returns `MedicalProfileOut` (200/201).
Fields:
- `id`: optional string (auto-generated `prof-...` if omitted)
- `full_name`, `age` (optional), `phone` (optional)
- `blood_group`: `O+ | O- | A+ | A- | B+ | B- | AB+ | AB- | UNKNOWN`
- `abha_id`: optional 14-digit ABHA Health ID
- `surgical_red_flags`: `string[]` (canonical flags: `BLOOD_CLOT_DISORDER`, `ON_BLOOD_THINNERS`, `DRUG_ALLERGY`, `DIABETES`, `CARDIAC_IMPLANT`, `PREGNANT`)
- `allergies`, `medications`, `medical_notes`: strings
- `contacts`: `EmergencyContactIn[]` (`name`, `relation`, `phone`)
- `auto_alert_contacts`: boolean (default `true`)

### `GET /api/profiles/{profile_id}`
Returns `MedicalProfileOut` (or HTTP 404).

### `POST /api/incidents/{incident_id}/notify-contacts`
Request (`NotifyContactsRequest`):
```json
{
  "contacts": [
    { "name": "Ananya Patnaik", "relation": "Spouse", "phone": "+91-9437001122" }
  ],
  "profile_id": "prof-optional",
  "channel": "SMS_GATEWAY",
  "blood_group": "O-",
  "pre_op_red_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
  "abha_id": "91-1234-5678-9012"
}
```
Response (`NotifyContactsResponse`): `{ "incident_id": "...", "alerts_sent": [ContactAlertOut], "incident": IncidentOut }` and broadcasts `contacts.alerted` on `/ws`.

### `POST /api/incidents/safety-check-missed`
Request (`SafetyCheckMissedRequest`):
```json
{
  "lat": 20.2038,
  "lng": 85.7292,
  "profile_id": "prof-optional",
  "medical_profile": { "...": "optional MedicalProfileIn" },
  "victim_count": 1,
  "vehicle_type": "TWO_WHEELER",
  "lang": "en",
  "notes": "Highway Ride Safety Check timer expired without check-in"
}
```
Creates an urgent missed-ride-check incident, routes to the matched trauma hospital, dispatches ICE contact alerts, and broadcasts `incident.created`, `dispatch.assigned`, and `contacts.alerted` on `/ws`.

---

## 3. Telemetry & Multi-Modal Crash vs. Pothole Verification

### `POST /api/incidents/telemetry`
Accepts IMU samples and/or pre-extracted kinematics (`IMUKinematicsFeatures`) plus optional acoustic features (`AudioFeaturesInput`), optional `medical_profile` (`MedicalProfileIn`), `victim_count` (default `1`), and `vehicle_type` (default `"TWO_WHEELER"`).

Request (`TelemetryIngestRequest`):
```json
{
  "lat": 20.1755,
  "lng": 85.6425,
  "speed_kmh": 68.0,
  "imu_features": {
    "peak_g": 8.4,
    "jerk_max": 145.0,
    "delta_v": 42.0,
    "post_impact_stillness": 0.91,
    "pitch_roll_delta": 74.0,
    "vertical_impulse_ratio": 0.28,
    "duration_ms": 210.0
  },
  "audio_features": {
    "rms_energy": 0.82,
    "peak_db": -3.5,
    "zero_crossing_rate": 0.34,
    "spectral_centroid_hz": 3100.0,
    "high_freq_burst_ratio": 0.58,
    "low_freq_thud_ratio": 0.22,
    "ambient_rain_noise": false
  },
  "device_mount_loose": false,
  "network_dead_zone": false,
  "mechanism_hint": "TWO_WHEELER_COLLISION",
  "lang": "en",
  "auto_create_incident": true,
  "victim_count": 1,
  "vehicle_type": "TWO_WHEELER",
  "medical_profile": null
}
```

Response (`CrashAssessmentResponse`, 200):
```json
{
  "classification": "CRASH",
  "crash_probability": 0.93,
  "imu_score": 0.91,
  "audio_score": 0.88,
  "pothole_rejected": false,
  "audio_dominant_class": "crash",
  "kinematics": { "...": "IMUKinematicsFeatures" },
  "failure_flags": [],
  "explanation": "Sustained multi-axis deceleration with post-impact stillness and high-frequency acoustic shatter.",
  "incident": { "...": "IncidentOut or null if pothole/rejected" }
}
```
If `classification == "POTHOLE_BUMP"` (or `HARSH_BRAKE` / `NORMAL`), `pothole_rejected` is `true` for potholes and `incident` is `null` (no false crash created).
When `incident` is created, backend broadcasts `incident.created`, `dispatch.assigned`, and (if `medical_profile.auto_alert_contacts` with contacts) `contacts.alerted` on `/ws`.

---

## 4. Incidents & Anti-Referral Dispatch

### `GET /api/incidents`
Returns `IncidentOut[]` ordered newest first. Optional query param `?include_cancelled=false`.
`IncidentOut` includes v3 medical & multi-victim fields:
- `victim_count` (`int`, default `1`)
- `vehicle_type` (`string`, default `"TWO_WHEELER"`)
- `blood_group` (`O+|O-|A+|A-|B+|B-|AB+|AB-|UNKNOWN`)
- `pre_op_red_flags` (`string[]`)
- `abha_id` (`string | null`)
- `medical_summary` (`string | null`)
- `contact_alerts_sent` (`ContactAlertOut[]`)

### `POST /api/incidents`
Creates an incident directly (`IncidentCreate`) -> returns `IncidentOut` (201) + broadcasts `incident.created` and `dispatch.assigned`.

### `POST /api/incidents/reset-demo`
Optional query param `?seed_samples=true`. Resets hospitals, ambulances, and incidents for deterministic demo playback.

### `GET /api/incidents/{incident_id}`
Returns `IncidentDetailOut` containing `IncidentOut` fields plus:
- `hospital_candidates: HospitalMatchCandidate[]` (includes both `is_referral_trap: true` nearest clinics and recommended trauma centers with `suitability_score`, `eta_minutes`, `missing_capabilities`)
- `assigned_ambulance: AmbulanceOut | null`
- `triage_guidance: TriageGuidanceOut | null`

### `POST /api/incidents/{incident_id}/cancel`
Cancels an incident during the false-alarm countdown -> returns `IncidentOut` with `status: "CANCELLED"` and broadcasts `incident.cancelled`.

### `POST /api/incidents/{incident_id}/dispatch`
1-click dispatch or manual hospital/ambulance re-evaluation -> returns `DispatchAssignmentOut` and broadcasts `dispatch.assigned`.

---

## 5. Hospitals & Live ER Readiness

### `GET /api/hospitals`
Returns `HospitalOut[]` along the NH-16 Khordha–Bhubaneswar–Cuttack corridor.

### `GET /api/hospitals/{hospital_id}`
Returns `HospitalOut`.

### `PATCH /api/hospitals/{hospital_id}/readiness`
Request (`HospitalReadinessUpdate`, any subset of fields):
```json
{
  "has_ct": false,
  "has_blood_bank": true,
  "has_neuro": true,
  "icu_beds_free": 0,
  "ot_ready": true,
  "pm_rahat_empanelled": true,
  "gjay_empanelled": true
}
```
Response (`HospitalReadinessResponse`, 200):
```json
{
  "hospital": { "...": "HospitalOut" },
  "rerouted_dispatches": [ { "...": "DispatchAssignmentOut" } ]
}
```

---

## 6. 108 Ambulances & Live Route Progression

### `GET /api/ambulances`
Returns `AmbulanceOut[]`.

### `POST /api/ambulances/{ambulance_id}/step`
Request (`AmbulanceLocationStepRequest`, optional body `{ "advance_step_pct": 20.0 }`):
Advances the ambulance along its assigned `route_geojson`, updates `eta_minutes` and `progress_pct`, returns `AmbulanceOut`, and broadcasts `ambulance.location` on `/ws`.

---

## 7. Bystander DR-ABC / AVPU Triage, Rah-Veer Shield, PM-RAHAT & e-DAR

### `POST /api/incidents/{incident_id}/triage`
Request (`TriageUpdateRequest`):
```json
{
  "avpu": "P",
  "airway_ok": true,
  "heavy_bleeding": true,
  "helmet_on": true,
  "lang": "hi"
}
```
Response (`TriageGuidanceOut`, 200):
- `computed_severity`: `"CRITICAL" | "URGENT" | "MODERATE"`
- `triage_state`: e.g. `"AVPU:P|BLEEDING|HELMET_SPINAL_LOCK"`
- `steps`: ordered localized (`en` | `hi` | `or`) stabilization steps
- `summary_voice_text`: single string suitable for Web Speech API `speechSynthesis`
- `rah_veer_shield`: Section 134A Motor Vehicles Act + MoRTH Rah-Veer ₹25,000 Good Samaritan protection
- `pm_rahat_eligible`: PM-RAHAT ₹1,50,000 cashless golden-hour stabilization eligibility
- `edar_stub`: structured MoRTH e-DAR + MIST Pre-Arrival ER handoff card (including `abha_id`, `blood_group`, `pre_op_red_flags`, `pre_auth_status`)

Broadcasts `triage.updated` on `/ws`.

### `GET /api/incidents/{incident_id}/triage?lang=en`
Returns current `TriageGuidanceOut` in the requested language (`en` | `hi` | `or`).

---

## 8. Offline <160-Byte SMS/QR SOS Packet (v1 29B & v2 31B with Medical Flag)

### `POST /api/offline-sos/encode`
Request (`OfflineSOSPacket`):
```json
{
  "version": 2,
  "lat": 20.1755,
  "lng": 85.6425,
  "severity": "CRITICAL",
  "mechanism": "TWO_WHEELER_COLLISION",
  "avpu": "P",
  "airway_ok": true,
  "heavy_bleeding": true,
  "helmet_on": true,
  "peak_g": 8.4,
  "blood_group": "O-",
  "medical_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
  "multi_victim": true
}
```
Response (`OfflineSOSEncodeResponse`):
```json
{
  "packet_b64": "P108:...",
  "byte_length": 31,
  "crc16_hex": "A4F1",
  "payload": { "...": "OfflineSOSPacket" }
}
```
Binary wire layout (v2 = **19 bytes** before base64url + `P108:` prefix = **31 ASCII bytes**, strictly `< 160` bytes; backward-compatible with v1 **18 bytes / 29 ASCII bytes**):
- `0..1` (2B `uint16`): header (`version:4`, `severity:2`, `mechanism:3`, `avpu:2`, `airway_ok:1`, `heavy_bleeding:1`, `helmet_on:1`, reserved:2)
- `2..5` (4B `int32`): microdegrees `round(lat * 1e6)`
- `6..9` (4B `int32`): microdegrees `round(lng * 1e6)`
- `10..11` (2B `uint16`): `round(peak_g * 100)`
- `12..15` (4B `uint32`): `timestamp_epoch_min` (minutes since `2025-01-01T00:00Z`)
- `16` (1B `uint8`, **v2 only**): 1-byte Medical & Multi-Victim Bitfield:
  - Bits `7..4` (Blood Group `0..8`): `0=UNKNOWN`, `1=O+`, `2=O-`, `3=A+`, `4=A-`, `5=B+`, `6=B-`, `7=AB+`, `8=AB-`
  - Bit `3` (`0x08`): `multi_victim` (2+ victims)
  - Bit `2` (`0x04`): `ON_BLOOD_THINNERS` (covers `ON_BLOOD_THINNERS` / `BLOOD_CLOT_DISORDER`)
  - Bit `1` (`0x02`): `DRUG_ALLERGY` (covers `DRUG_ALLERGY` / anesthesia allergy)
  - Bit `0` (`0x01`): `CARDIAC_OR_PREOP_RISK` (covers `CARDIAC_IMPLANT` / `DIABETES` / `PREGNANT`)
- `17..18` (2B `uint16`; `16..17` in v1): CRC-16-CCITT-FALSE over all preceding bytes

### `POST /api/offline-sos/decode`
Request (`OfflineSOSDecodeRequest`): `{ "packet_b64": "P108:...", "create_incident": true }`  
Response (`OfflineSOSDecodeResponse`):
```json
{
  "valid_checksum": true,
  "byte_length": 31,
  "crc16_hex": "A4F1",
  "payload": { "...": "OfflineSOSPacket" },
  "blood_group": "O-",
  "medical_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
  "multi_victim": true,
  "incident": { "...": "IncidentOut or null" }
}
```
On invalid checksum returns HTTP 400 (`BAD_PACKET`). Broadcasts `offline_sos.decoded` (plus `incident.created` & `dispatch.assigned` if created) on `/ws`.

---

## 9. Honest Accuracy & Failure Lab

### `GET /api/eval`
Response (`EvalBenchmarkOut`).

---

## 10. WebSocket Protocol (`/ws`)

Connect via `ws://localhost:8000/ws`. Server broadcasts JSON envelopes (`WSEventEnvelope`):
```json
{
  "event": "<event_name>",
  "timestamp": "2027-01-15T10:00:00Z",
  "request_id": "optional-uuid",
  "data": { ... }
}
```

| Event | Trigger | `data` Shape |
|---|---|---|
| `incident.created` | Crash verified, safety check missed, or manual incident | `IncidentOut` |
| `triage.updated` | Bystander submits DR-ABC/AVPU answers | `TriageGuidanceOut` |
| `dispatch.assigned` | Initial dispatch or live hospital reroute | `DispatchAssignmentOut` |
| `hospital.capacity_changed` | ER toggles CT/Blood/Neuro/ICU/OT | `HospitalOut` |
| `ambulance.location` | Ambulance advances along route | `AmbulanceOut` |
| `offline_sos.decoded` | Offline `<160B` SOS packet decoded at gateway | `OfflineSOSDecodeResponse` |
| `incident.cancelled` | False-alarm countdown cancelled | `IncidentOut` |
| `contacts.alerted` | Auto-alert on crash/missed safety check or manual ICE notify | `NotifyContactsResponse` |
