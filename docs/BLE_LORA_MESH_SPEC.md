# PRANA-108 Offline BLE / LoRa Mesh Relay Specification (`v2.0`)

Status: **Pilot Protocol Spec & Simulated RF Verifier** (Indian rural highway dead-zones — zero 2G/4G/SIM dependency).

---

## 1. Purpose
On stretches of Indian National Highways (e.g., Odisha NH-16, Hyderabad NH-65/ORR) with **0 cellular bars**, an impacted phone cannot send HTTPS telemetry or standard SMS. PRANA-108 encodes critical crash state into a **19-byte binary payload** (`31` ASCII chars base64url with `P108:` prefix) and relays it opportunistically across two license-free RF layers until a gateway with connectivity forwards it to 108 EMS.

## 2. Radio Frequency & Regulatory Profile (India)
| Layer | Band / Spec | Max Range (Highway LOS) | TX Power / Duty | Hardware Role |
| :--- | :--- | :--- | :--- | :--- |
| **BLE 5.0 Adv Hop** | `2.4 GHz` ISM (Non-connectable adv) | `80–150 m` | `0 to +8 dBm` | Victim phone → passing vehicle phone |
| **LoRa `IN865` Hop** | `865.0–867.0 MHz` (WPC India license-free) | `3–10 km` (`SF9`–`SF12`) | `≤ +14 dBm` (typical) | Solar km-post pole → 108 highway gateway |
| **Backhaul** | Existing LTE / fiber / sat at town tower | — | — | Gateway → `POST /api/offline-sos/decode` |

## 3. Over-the-Air Frame Layout (`27 Bytes` Total — Fits in 1 BLE Advertising PDU!)
A single BLE legacy advertising payload allows up to `31 B`. Our entire mesh frame (header + payload + CRC-16) fits in **`27 B`**.

| Offset | Field | Size | Description |
| :--- | :--- | :--- | :--- |
| `0–1` | `msg_id` | `2 B` | Truncated SHA-256 hash (`SHA256(body)[:2]`) for broadcast-storm dedupe |
| `2` | `ttl` | `1 B` | Remaining hop budget (origin `5`, decremented each relay, drop at `0`) |
| `3` | `hop_count` | `1 B` | Number of hops traversed (`0` at victim phone) |
| `4` | `rssi_hint` | `1 B` | Signed int8 last-hop signal strength (dBm) |
| `5` | `mesh_flags` | `1 B` | Bitfield: `0x01 URGENT`, `0x02 MULTI_VICTIM`, `0x04 NEEDS_108`, `0x08 ACK` |
| `6–7` | `header_rsv` | `2 B` | Reserved for sequence / regional corridor code |
| `8–24` | `p108_v2_body` | `17 B` | Bit-packed version/severity/mechanism/AVPU/airway/bleeding/helmet + micro-deg GPS + `peak_g` + epoch-min + **1-byte medical flag** (4-bit blood group + 4-bit surgical red-flags) |
| `25–26` | `crc16` | `2 B` | **CRC-16/CCITT-FALSE** (`poly 0x1021`, `init 0xFFFF`) over bytes `8–24` |

## 4. LoRa Time-on-Air (Semtech SX1262, `BW = 125 kHz`, `CR = 4/5`, `preamble = 8`)
For `PL = 27 B`:
- **SF7 (short-range urban/dense)**: fastest airtime (~66 ms), lower link margin.
- **SF9 (recommended highway default)**: balanced ~226 ms airtime, strong ~6 km range.
- **SF12 (deep rural/forest corridor)**: longest airtime (~1.65 s), maximum rural sensitivity (`-137 dBm`).

## 5. Broadcast-Storm Prevention, Integrity & Privacy
- **Deduplication:** Every relay caches `msg_id` for `60 min` and drops repeats immediately.
- **CRC-16 Rejection:** Any single-bit RF flip invalidates `CRC-16/CCITT-FALSE`; corrupted frames are **dropped silently** and never trigger false 108 dispatches.
- **Zero PII on Open RF:** Names, phone numbers, home addresses, and ABHA IDs are **never** transmitted in the 27-byte mesh frame. Only triage vitals, rounded GPS, blood group code, and surgical risk bits are broadcast.
- **Replay Window:** Gateways reject packets whose `timestamp_epoch_min` deviates beyond a configurable freshness window.

## 6. Pilot Deployment Ownership
- **Mobile App:** Opportunistic background BLE scan/relay opt-in on Android/iOS (future `mobile/` Prebuild native module).
- **Highway Poles:** Low-cost solar ESP32 + SX1262 nodes (~₹1,500–₹2,500 per pole) along high-fatality NH-16 / NH-65 blackspots.
- **Note:** The `/demo` simulator models RF link budgets and runs real binary encoding + CRC-16 verification; live RF transmission requires hardware firmware.
