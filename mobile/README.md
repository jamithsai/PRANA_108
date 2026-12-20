# PRANA-108 Mobile App (Android & iOS — Expo React Native)

Field emergency responder & crash-guard mobile app for **PRANA-108** (NH-16 Khordha–Bhubaneswar–Cuttack Trauma Corridor), styled in the **Kinetic Cartography** palette (`#C9D1CE` sage-sand, `#F2F0EA` smoked parchment, `#1B2321` ink, `#C96452` terracotta alert, `#447A68` deep sage, `#3B6E82` storm teal).

## Features

1. **Crash Guard (`src/screens/GuardScreen.tsx`)**
   - Live `Accelerometer` & `Gyroscope` telemetry via `expo-sensors` + `expo-location` GPS lock (with graceful simulator/web fallback).
   - 10-second false-alarm countdown modal (`src/components/CountdownOverlay.tsx`) with `expo-haptics` pulse and `expo-speech` spoken warning + `>=64px` **"FALSE ALARM — CANCEL SOS"** button.
   - 1-click Demo Triggers: **Simulate Highway Crash (8.4G)**, **Test Pothole Filter (Ignored)**, **Simulate Rural Dead-Zone**.
   - Editable **Command Server URL** (defaults to `http://10.0.2.2:8000` on native / `http://localhost:8000` on web, with quick preset chips and a live `/api/health` connection tester).
2. **Bystander Triage (`src/screens/TriageScreen.tsx`)**
   - `EN | हिन्दी | ଓଡ଼ିଆ` language switcher.
   - Prominent **Section 134A Good Samaritan (₹25,000 Rah-Veer)** & **PM-RAHAT (₹1.5L Cashless)** legal protection card.
   - Large `>=56px` touch targets for AVPU, Airway/Breathing, Heavy Bleeding, and Helmet/Spinal Lock calling `POST /api/incidents/{id}/triage` + **"Read Instructions Aloud"** via `expo-speech`.
3. **Offline Dead-Zone SMS & QR (`src/screens/OfflineSosScreen.tsx`)**
   - Generates the exact **29-byte (`<160B`) `P108:<base64url>`** packet with **CRC-16-CCITT** checksum matching `backend/app/services/offline_packet.py` byte-for-byte.
   - **"Send Emergency SMS (No Internet)"** via `expo-sms`, Clipboard copy, Gateway decode test, and a pure `react-native-svg` scannable QR code (`src/components/QrCodeSvg.tsx`).
4. **Live 108 Dispatch Status (`src/screens/StatusScreen.tsx`)**
   - Polls `GET /api/incidents/{id}` and shows **Matched Trauma Hospital**, **Bypassed Closest Clinic (Referral Trap Avoided)**, **Assigned 108 Ambulance & ETA**, and plain-English status updates.

---

## Quick Start (Expo Go on Android & iOS)

1. Start the FastAPI backend from the repo root (bound to `0.0.0.0:8000` so phones on Wi-Fi can reach it):
   ```powershell
   cd backend
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. Install dependencies & start Expo in `mobile/`:
   ```powershell
   cd mobile
   npm install
   npx expo start
   ```
3. Scan the terminal QR code with **Expo Go** on Android or iOS Camera.
4. On the **Guard** tab, enter your PC's Wi-Fi LAN IP (e.g. `http://192.168.1.42:8000`) — or keep `http://10.0.2.2:8000` on the Android Emulator — tap **Test Connection**, and trigger a crash to light up `/dispatch` and `/hospital` live!

## Building a Standalone Android APK (EAS Build)

```powershell
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

## Verification Checks

```powershell
npm run typecheck      # npx tsc --noEmit
npm run test:offline   # node --test tests/offlineSos.mjs
npx expo export --platform web
```
