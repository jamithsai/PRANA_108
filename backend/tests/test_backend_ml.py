"""Comprehensive tests for PRANA-108 ML, Clinical Routing, Triage, REST API & WebSocket."""

from __future__ import annotations

import base64
import io
import math
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.database import init_db, reset_database_engine, session_scope
from app.db.seed import seed_database
from app.main import create_app
from app.ml.crash_audio import (
    AcousticCrashDetector,
    AudioFeatures,
    extract_audio_features_from_wav_bytes,
    fuse_multimodal_crash,
)
from app.ml.crash_imu import IMUCrashClassifier, IMUFeatures, extract_imu_features_from_window
from app.ml.eval_benchmark import run_honest_benchmark


def _admin_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@prana108.in", "password": "Prana108!Admin"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _make_pcm_wav_bytes(samples: np.ndarray, sample_rate: int = 16000) -> bytes:
    pcm = np.clip(samples * 32767.0, -32767, 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_prana_backend_ml.db"
    monkeypatch.setenv("PRANA_DB_URL", f"sqlite:///{db_file.as_posix()}")
    get_settings.cache_clear()
    reset_database_engine(f"sqlite:///{db_file.as_posix()}")
    init_db()
    with session_scope() as db:
        seed_database(db, force=True)

    app = create_app()
    with TestClient(app) as tc:
        yield tc

    get_settings.cache_clear()


# ---------------------------------------------------------------------------
# 1. ML IMU & Acoustic & Honest Eval Tests
# ---------------------------------------------------------------------------


def test_imu_window_extraction_and_pothole_vs_crash():
    clf = IMUCrashClassifier(seed=42)

    # Simulated 50Hz crash window in m/s^2 (2.0s = 100 samples): sharp 8G multi-axis impact + stillness + tilt
    n = 100
    ax = np.zeros(n)
    ay = np.zeros(n)
    az = np.full(n, 9.81)
    # Impact around sample 35..48
    ax[35:47] = -58.0
    ay[36:46] = 32.0
    az[35:47] = 28.0
    # Vehicle tipped onto side post-impact (gravity shifts to ay)
    ax[50:] = 1.5
    ay[50:] = 9.4
    az[50:] = 2.0

    crash_res = clf.predict_window(ax, ay, az, sample_rate_hz=50.0)
    assert crash_res.predicted_class == "CRASH"
    assert crash_res.crash_probability >= 0.70
    assert crash_res.features.peak_g >= 5.0

    # Simulated 50Hz deep pothole in G: sharp Z spike (~4.2G) for 2 samples (40ms), keeps rolling
    rng = np.random.default_rng(7)
    pax = rng.normal(0.0, 0.12, n)
    pay = rng.normal(0.0, 0.12, n)
    paz = np.ones(n) + rng.normal(0.0, 0.20, n)
    paz[35] = 4.2
    paz[36] = 2.9
    pothole_res = clf.predict_window(pax, pay, paz, sample_rate_hz=50.0)
    assert pothole_res.predicted_class == "POTHOLE_BUMP"
    assert pothole_res.crash_probability < 0.40


def test_wav_feature_extraction_and_multimodal_fusion():
    detector = AcousticCrashDetector(seed=42)

    # Generate broadband high-energy metallic crunch WAV (crash)
    rng = np.random.default_rng(101)
    t = np.linspace(0, 0.4, 6400, endpoint=False)
    crash_sig = 0.75 * rng.normal(0, 1, len(t)) * np.exp(-3.0 * t) + 0.25 * np.sin(2 * math.pi * 3100 * t)
    crash_sig = np.clip(crash_sig, -0.98, 0.98)
    wav_bytes = _make_pcm_wav_bytes(crash_sig)

    feats = extract_audio_features_from_wav_bytes(wav_bytes)
    assert feats.rms_energy > 0.15
    assert feats.spectral_centroid_hz > 1200.0
    aud_res = detector.predict_wav_bytes(wav_bytes)
    assert aud_res.crash_audio_probability >= 0.20

    # Test heavy rain acoustic masking flag + loose mount fusion
    imu_clf = IMUCrashClassifier(seed=42)
    pothole_imu = imu_clf.predict_features(
        IMUFeatures(
            peak_g=4.6,
            jerk_max=150.0,
            delta_v=6.0,
            post_impact_stillness=0.25,
            pitch_roll_delta=22.0,
            vertical_impulse_ratio=0.78,
            duration_ms=55.0,
        ),
        device_mount_loose=True,
    )
    rain_road_aud = detector.predict_features(
        AudioFeatures(
            rms_energy=0.34,
            peak_db=-12.0,
            zero_crossing_rate=0.22,
            spectral_centroid_hz=900.0,
            high_freq_burst_ratio=0.31,
            low_freq_thud_ratio=0.58,
            ambient_rain_noise=True,
        )
    )
    fused = fuse_multimodal_crash(pothole_imu, rain_road_aud)
    assert fused.pothole_rejected is True
    assert fused.is_crash is False
    assert "loose_phone_mount_degraded_confidence" in fused.failure_flags
    assert "heavy_rain_acoustic_masking" in fused.failure_flags


def test_honest_eval_benchmark_metrics():
    bench = run_honest_benchmark()
    assert bench.evaluated_windows == 1160
    assert bench.model_version == "prana108-real-rf-v2.0"
    assert len(bench.confusion_matrix.labels) == 4
    assert len(bench.confusion_matrix.matrix) == 4
    # Must be realistic (< 1.0, not fabricated 100%)
    assert 0.80 <= bench.confusion_matrix.accuracy < 1.0
    assert 0.0 < bench.pothole_false_positive_rate <= 0.20
    failure_ids = {f.id for f in bench.failure_modes}
    assert {
        "heavy_rain_acoustic_masking",
        "acoustic_hard_negatives",
        "high_energy_adl_hard_negatives",
        "domain_shift_gap",
    }.issubset(failure_ids)


# ---------------------------------------------------------------------------
# 2. REST API, Anti-Referral, Live Rerouting, Triage & WebSocket Tests
# ---------------------------------------------------------------------------


def test_health_and_seeded_resources(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database_ok"] is True
    assert body["hospitals_seeded"] == 20
    assert body["ambulances_seeded"] == 8

    hosps = client.get("/api/hospitals").json()
    assert len(hosps) == 20
    assert any(h["id"] == "hosp-aiims-bbsr" and h["trauma_level"] == 1 for h in hosps)
    assert any(h["id"] == "hosp-phc-janla" and h["trauma_level"] == 0 for h in hosps)
    assert any(h["id"] == "hosp-nims-hyd" and h["trauma_level"] == 1 for h in hosps)
    assert any(h["id"] == "hosp-phc-hayathnagar" and h["trauma_level"] == 0 for h in hosps)

    ambs = client.get("/api/ambulances", headers=_admin_headers(client)).json()
    assert len(ambs) == 8


def test_pothole_rejected_no_incident_created(client: TestClient):
    payload = {
        "lat": 20.2035,
        "lng": 85.7290,
        "speed_kmh": 54.0,
        "imu_features": {
            "peak_g": 4.3,
            "jerk_max": 135.0,
            "delta_v": 4.2,
            "post_impact_stillness": 0.18,
            "pitch_roll_delta": 6.0,
            "vertical_impulse_ratio": 0.80,
            "duration_ms": 52.0,
        },
        "audio_features": {
            "rms_energy": 0.18,
            "peak_db": -22.0,
            "zero_crossing_rate": 0.08,
            "spectral_centroid_hz": 410.0,
            "high_freq_burst_ratio": 0.10,
            "low_freq_thud_ratio": 0.72,
            "ambient_rain_noise": False,
        },
        "auto_create_incident": True,
    }
    res = client.post("/api/incidents/telemetry", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["classification"] == "POTHOLE_BUMP"
    assert data["pothole_rejected"] is True
    assert data["incident"] is None
    assert client.get("/api/incidents", headers=_admin_headers(client)).json() == []


def test_crash_anti_referral_live_reroute_triage_and_ws(client: TestClient):
    admin_hdrs = _admin_headers(client)
    admin_token = admin_hdrs["Authorization"].split(" ", 1)[1]
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": admin_token})
        assert ws.receive_json()["event"] == "auth.ok"
        # 1. Crash right next to PHC Janla (20.2035, 85.7290) -> must bypass PHC Janla
        crash_payload = {
            "lat": 20.2038,
            "lng": 85.7292,
            "speed_kmh": 72.0,
            "imu_features": {
                "peak_g": 8.6,
                "jerk_max": 210.0,
                "delta_v": 46.0,
                "post_impact_stillness": 0.92,
                "pitch_roll_delta": 72.0,
                "vertical_impulse_ratio": 0.25,
                "duration_ms": 230.0,
            },
            "audio_features": {
                "rms_energy": 0.82,
                "peak_db": -3.2,
                "zero_crossing_rate": 0.31,
                "spectral_centroid_hz": 3050.0,
                "high_freq_burst_ratio": 0.58,
                "low_freq_thud_ratio": 0.20,
                "ambient_rain_noise": False,
            },
            "mechanism_hint": "TWO_WHEELER_COLLISION",
            "lang": "en",
            "auto_create_incident": True,
        }
        res = client.post("/api/incidents/telemetry", json=crash_payload)
        assert res.status_code == 200
        body = res.json()
        assert body["classification"] == "CRASH"
        assert body["pothole_rejected"] is False
        inc = body["incident"]
        assert inc is not None
        assert inc["nearest_hospital_id"] == "hosp-phc-janla"
        assert inc["matched_hospital_id"] != "hosp-phc-janla"
        assert inc["referral_trap_avoided"] is True
        assert inc["recommended_route_geojson"] is not None
        assert inc["nearest_route_geojson"] is not None
        assert inc["offline_packet_b64"].startswith("P108:")
        assert len(inc["offline_packet_b64"]) < 160

        ev1 = ws.receive_json()
        ev2 = ws.receive_json()
        assert {ev1["event"], ev2["event"]} == {"incident.created", "dispatch.assigned"}

        inc_id = inc["id"]
        matched_hosp_id = inc["matched_hospital_id"]
        amb_id = inc["assigned_ambulance_id"]
        assert amb_id is not None

        # 2. Check IncidentDetailOut candidate matrix
        admin_hdrs = _admin_headers(client)
        detail = client.get(f"/api/incidents/{inc_id}", headers=admin_hdrs).json()
        assert len(detail["hospital_candidates"]) == 10
        phc_cand = next(c for c in detail["hospital_candidates"] if c["hospital"]["id"] == "hosp-phc-janla")
        assert phc_cand["is_referral_trap"] is True

        # 3. Multilingual Triage (hi + or + en) & Helmet Spinal Safety Guardrail
        for lang_code in ("en", "hi", "or"):
            t_res = client.post(
                f"/api/incidents/{inc_id}/triage?tracking_token={inc['tracking_token']}",
                json={
                    "avpu": "P",
                    "airway_ok": True,
                    "heavy_bleeding": True,
                    "helmet_on": True,
                    "lang": lang_code,
                },
            )
            assert t_res.status_code == 200
            t_data = t_res.json()
            assert t_data["computed_severity"] == "CRITICAL"
            assert t_data["rah_veer_shield"]["reward_inr"] == 25000
            assert t_data["pm_rahat_eligible"]["cashless_cap_inr"] == 150000
            assert t_data["edar_stub"]["incident_id"] == inc_id
            assert len(t_data["steps"]) == 4
            if lang_code == "en":
                helmet_step = t_data["steps"][1]
                assert "Do NOT" in helmet_step["title"] or "Do NOT" in helmet_step["critical_warning"]

            ev_t = ws.receive_json()
            assert ev_t["event"] == "triage.updated"

        # 4. Live Hospital Readiness Toggle -> triggers live rerouting!
        headers = _admin_headers(client)
        patch_res = client.patch(
            f"/api/hospitals/{matched_hosp_id}/readiness",
            json={"has_ct": False, "icu_beds_free": 0},
            headers=headers,
        )
        assert patch_res.status_code == 200
        p_data = patch_res.json()
        assert len(p_data["rerouted_dispatches"]) == 1
        new_hosp_id = p_data["rerouted_dispatches"][0]["matched_hospital"]["id"]
        assert new_hosp_id != matched_hosp_id
        assert p_data["rerouted_dispatches"][0]["rerouted"] is True

        ev_h = ws.receive_json()
        ev_r = ws.receive_json()
        assert ev_h["event"] == "hospital.capacity_changed"
        assert ev_r["event"] == "dispatch.assigned"
        assert ev_r["data"]["rerouted"] is True

        # 5. Step ambulance along route
        step_res = client.post(
            f"/api/ambulances/{amb_id}/step",
            json={"advance_step_pct": 25.0},
            headers=headers,
        )
        assert step_res.status_code == 200
        assert step_res.json()["progress_pct"] == 25.0
        ev_a = ws.receive_json()
        assert ev_a["event"] == "ambulance.location"

        # 6. Cancel incident using owner tracking_token
        cancel_res = client.post(
            f"/api/incidents/{inc_id}/cancel?tracking_token={inc['tracking_token']}"
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["status"] == "CANCELLED"
        ev_c = ws.receive_json()
        assert ev_c["event"] == "incident.cancelled"


def test_offline_sos_encode_decode_and_eval_endpoint(client: TestClient):
    enc_res = client.post(
        "/api/offline-sos/encode",
        json={
            "version": 1,
            "lat": 20.1755,
            "lng": 85.6425,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "avpu": "P",
            "airway_ok": True,
            "heavy_bleeding": True,
            "helmet_on": True,
            "peak_g": 8.4,
        },
    )
    assert enc_res.status_code == 200
    enc_data = enc_res.json()
    assert enc_data["byte_length"] < 160
    token = enc_data["packet_b64"]

    dec_res = client.post(
        "/api/offline-sos/decode",
        json={"packet_b64": token, "create_incident": True},
    )
    assert dec_res.status_code == 200
    dec_data = dec_res.json()
    assert dec_data["valid_checksum"] is True
    assert dec_data["incident"] is not None

    # Corrupt checksum -> HTTP 400 BAD_PACKET
    bad_token = token[:-2] + ("AA" if token[-2:] != "AA" else "BB")
    bad_res = client.post(
        "/api/offline-sos/decode",
        json={"packet_b64": bad_token, "create_incident": False},
    )
    assert bad_res.status_code == 400
    assert bad_res.json()["error"]["code"] == "BAD_PACKET"

    # Eval endpoint
    eval_res = client.get("/api/eval")
    assert eval_res.status_code == 200
    assert eval_res.json()["evaluated_windows"] == 1160


def test_wav_base64_via_telemetry_endpoint(client: TestClient):
    rng = np.random.default_rng(77)
    t = np.linspace(0, 0.3, 4800, endpoint=False)
    sig = 0.7 * rng.normal(0, 1, len(t)) + 0.25 * np.sin(2 * math.pi * 2900 * t)
    wav_b64 = base64.b64encode(_make_pcm_wav_bytes(np.clip(sig, -0.95, 0.95))).decode("ascii")

    res = client.post(
        "/api/incidents/telemetry",
        json={
            "lat": 20.2200,
            "lng": 85.7500,
            "speed_kmh": 65.0,
            "imu_features": {
                "peak_g": 7.5,
                "jerk_max": 180.0,
                "delta_v": 40.0,
                "post_impact_stillness": 0.90,
                "pitch_roll_delta": 55.0,
                "vertical_impulse_ratio": 0.30,
                "duration_ms": 210.0,
            },
            "audio_features": {
                "wav_base64": wav_b64,
                "ambient_rain_noise": False,
            },
            "auto_create_incident": False,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["classification"] == "CRASH"
    assert data["incident"] is None


def test_eval_cache_warmed_on_startup_and_fast(client: TestClient):
    import time

    before = run_honest_benchmark.cache_info()
    # Lifespan already invoked run_honest_benchmark() at least once
    assert before.currsize == 1

    t0 = time.perf_counter()
    res = client.get("/api/eval")
    elapsed = time.perf_counter() - t0
    assert res.status_code == 200
    assert res.json()["evaluated_windows"] == 1160
    assert elapsed < 0.25
    after = run_honest_benchmark.cache_info()
    assert after.hits > before.hits


def test_ambulance_fallback_reassignment_when_all_busy(client: TestClient):
    # Create 6 incidents (more than the 4 seeded ambulances)
    created_ids = []
    coords = [
        (20.2038, 85.7292),
        (20.1815, 85.6490),
        (20.2518, 85.7745),
        (20.3385, 85.8812),
        (20.1550, 85.5980),
        (20.3630, 85.8750),
    ]
    for idx, (lat, lng) in enumerate(coords):
        res = client.post(
            "/api/incidents",
            json={
                "lat": lat,
                "lng": lng,
                "severity": "CRITICAL" if idx % 2 == 0 else "URGENT",
                "mechanism": "TWO_WHEELER_COLLISION",
            },
        )
        assert res.status_code == 201
        inc = res.json()
        # Even the 5th and 6th incidents MUST receive an assigned ambulance
        assert inc["assigned_ambulance_id"] is not None
        assert inc["status"] == "DISPATCHED"
        created_ids.append(inc["id"])

    # Re-dispatching the earliest incident (whose ambulance was reassigned) reassigns a unit cleanly
    disp = client.post(
        f"/api/incidents/{created_ids[0]}/dispatch",
        headers=_admin_headers(client),
    )
    assert disp.status_code == 200
    d_body = disp.json()
    assert d_body["ambulance"] is not None
    assert d_body["ambulance"]["assigned_incident_id"] == created_ids[0]
    assert d_body["ambulance"]["progress_pct"] == 0.0
    assert d_body["ambulance"]["status"] == "DISPATCHED"


def test_reset_demo_clears_and_seeds_varied_incidents(client: TestClient):
    # Create a test incident and degrade AIIMS readiness
    client.post(
        "/api/incidents",
        json={"lat": 20.2038, "lng": 85.7292, "severity": "CRITICAL", "mechanism": "ROLLOVER"},
    )
    headers = _admin_headers(client)
    client.patch(
        "/api/hospitals/hosp-aiims-bbsr/readiness",
        json={"has_ct": False, "icu_beds_free": 0},
        headers=headers,
    )

    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": headers["Authorization"].split(" ", 1)[1]})
        assert ws.receive_json()["event"] == "auth.ok"
        reset_res = client.post("/api/incidents/reset-demo", headers=headers)
        assert reset_res.status_code == 200
        body = reset_res.json()
        assert body["status"] == "reset"
        assert body["incidents_cleared"] >= 1
        assert body["hospitals_reset"] == 20
        assert body["ambulances_reset"] == 8
        assert len(body["seeded_incidents"]) == 2

        inc1, inc2 = body["seeded_incidents"]
        assert inc1["lat"] != inc2["lat"]
        assert inc1["nearest_hospital_id"] != inc2["nearest_hospital_id"]
        assert inc1["assigned_ambulance_id"] is not None
        assert inc2["assigned_ambulance_id"] is not None

        # Verify AIIMS CT & ICU were restored
        aiims = client.get("/api/hospitals/hosp-aiims-bbsr").json()
        assert aiims["has_ct"] is True
        assert aiims["icu_beds_free"] > 0

        # WS received reset broadcasts
        first_ev = ws.receive_json()
        assert first_ev["event"] in ("hospital.capacity_changed", "incident.created", "dispatch.assigned")

    # Also verify ?seed_samples=false clears cleanly to zero incidents and 4 AVAILABLE ambulances
    blank_res = client.post("/api/incidents/reset-demo?seed_samples=false", headers=headers)
    assert blank_res.status_code == 200
    assert blank_res.json()["seeded_incidents"] == []
    assert client.get("/api/incidents", headers=_admin_headers(client)).json() == []
    ambs = client.get("/api/ambulances", headers=headers).json()
    assert all(a["status"] == "AVAILABLE" for a in ambs)


# ---------------------------------------------------------------------------
# 3. v3 Medical ID, Blood-Bank Routing, ICE Alerts, Safety Check & v2 SOS
# ---------------------------------------------------------------------------


def test_profiles_upsert_and_fetch(client: TestClient):
    # Unauthenticated reads/writes must be rejected (F-05)
    assert client.get("/api/profiles/prof-demo-nh16").status_code == 401
    assert client.post("/api/profiles", json={"full_name": "Anon"}).status_code == 401

    hdrs = _admin_headers(client)
    res = client.post(
        "/api/profiles",
        headers=hdrs,
        json={
            "full_name": "Subham Mohanty",
            "age": 29,
            "phone": "+91-9437000001",
            "blood_group": "O-",
            "abha_id": "91-1234-5678-9012",
            "surgical_red_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
            "allergies": "Penicillin",
            "medications": "Warfarin 5mg",
            "medical_notes": "Prior knee surgery",
            "contacts": [
                {"name": "Ananya Mohanty", "relation": "Spouse", "phone": "+91-9437001122"}
            ],
            "auto_alert_contacts": True,
        },
    )
    assert res.status_code == 200
    prof = res.json()
    prof_id = prof["id"]
    assert prof_id.startswith("prof-")
    assert prof["blood_group"] == "O-"
    assert prof["abha_id"] == "91-1234-5678-9012"
    assert len(prof["contacts"]) == 1

    fetched = client.get(f"/api/profiles/{prof_id}", headers=hdrs)
    assert fetched.status_code == 200
    assert fetched.json()["full_name"] == "Subham Mohanty"

    # Update existing profile
    upd = client.post(
        "/api/profiles",
        headers=hdrs,
        json={
            "id": prof_id,
            "full_name": "Subham Mohanty",
            "blood_group": "AB-",
            "surgical_red_flags": ["BLOOD_CLOT_DISORDER"],
            "contacts": [],
        },
    )
    assert upd.status_code == 200
    assert upd.json()["blood_group"] == "AB-"

    assert client.get("/api/profiles/prof-nonexistent", headers=hdrs).status_code == 404


def test_blood_bank_and_multi_victim_routing_escalation(client: TestClient):
    # Toggle off blood bank on AIIMS to verify blood-bank escalation skips AIIMS even if closest
    client.patch(
        "/api/hospitals/hosp-aiims-bbsr/readiness",
        json={"has_blood_bank": False},
        headers=_admin_headers(client),
    )

    res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2310,
            "lng": 85.7750,
            "severity": "MODERATE",
            "mechanism": "UNKNOWN",
            "victim_count": 2,
            "vehicle_type": "CAR",
            "blood_group": "O-",
            "pre_op_red_flags": ["ON_BLOOD_THINNERS"],
        },
    )
    assert res.status_code == 201
    inc = res.json()
    assert inc["victim_count"] == 2
    assert inc["blood_group"] == "O-"
    # Must bypass AIIMS (blood bank offline!) and route to a Blood-Bank + OT ready hospital (e.g., Apollo)
    assert inc["matched_hospital_id"] != "hosp-aiims-bbsr"
    assert "MULTI-VICTIM (2nd 108 Unit Recommended)" in (inc["referral_trap_reason"] or "")

    detail = client.get(f"/api/incidents/{inc['id']}", headers=_admin_headers(client)).json()
    aiims_cand = next(c for c in detail["hospital_candidates"] if c["hospital"]["id"] == "hosp-aiims-bbsr")
    assert aiims_cand["is_referral_trap"] is True
    assert "Blood Bank" in aiims_cand["missing_capabilities"]


def test_telemetry_auto_alerts_ice_contacts_and_abha_edar_prefill(client: TestClient):
    admin_hdrs = _admin_headers(client)
    admin_token = admin_hdrs["Authorization"].split(" ", 1)[1]
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": admin_token})
        assert ws.receive_json()["event"] == "auth.ok"
        res = client.post(
            "/api/incidents/telemetry",
            json={
                "lat": 20.2038,
                "lng": 85.7292,
                "speed_kmh": 70.0,
                "imu_features": {
                    "peak_g": 8.5,
                    "jerk_max": 205.0,
                    "delta_v": 45.0,
                    "post_impact_stillness": 0.91,
                    "pitch_roll_delta": 70.0,
                    "vertical_impulse_ratio": 0.25,
                    "duration_ms": 225.0,
                },
                "audio_features": {
                    "rms_energy": 0.80,
                    "peak_db": -3.5,
                    "zero_crossing_rate": 0.31,
                    "spectral_centroid_hz": 3000.0,
                    "high_freq_burst_ratio": 0.56,
                    "low_freq_thud_ratio": 0.22,
                    "ambient_rain_noise": False,
                },
                "victim_count": 2,
                "vehicle_type": "TWO_WHEELER",
                "medical_profile": {
                    "full_name": "Rohan Das",
                    "age": 34,
                    "blood_group": "O-",
                    "abha_id": "91-4455-6677-8899",
                    "surgical_red_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
                    "allergies": "Penicillin",
                    "medications": "Clopidogrel",
                    "contacts": [
                        {"name": "Meera Das", "relation": "Mother", "phone": "+91-9437112233"}
                    ],
                    "auto_alert_contacts": True,
                },
                "auto_create_incident": True,
            },
        )
        assert res.status_code == 200
        inc = res.json()["incident"]
        assert inc is not None
        assert inc["blood_group"] == "O-"
        assert inc["abha_id"] == "91-4455-6677-8899"
        assert inc["victim_count"] == 2
        assert len(inc["contact_alerts_sent"]) == 1
        assert inc["contact_alerts_sent"][0]["status"] == "ALERTED"

        events = [ws.receive_json()["event"] for _ in range(3)]
        assert set(events) == {"incident.created", "dispatch.assigned", "contacts.alerted"}

        # Verify unauthenticated triage read & notify-contacts are blocked (F-06 / F-07)
        assert client.get(f"/api/incidents/{inc['id']}/triage").status_code == 401
        assert (
            client.post(
                f"/api/incidents/{inc['id']}/notify-contacts",
                json={"contacts": [{"name": "Eve", "relation": "Other", "phone": "+91-9000000000"}]},
            ).status_code
            == 401
        )

        # Verify ABHA pre-fill & PRE-OP RED FLAG in triage e-DAR MIST handoff (staff auth)
        triage = client.get(f"/api/incidents/{inc['id']}/triage", headers=admin_hdrs).json()
        edar = triage["edar_stub"]
        assert edar["abha_id"] == "91-4455-6677-8899"
        assert edar["blood_group"] == "O-"
        assert edar["pre_auth_status"] == "PRE_FILLED_ABHA_PM_RAHAT"
        assert "PRE-OP RED FLAG" in edar["mist_i"]
        assert "PRE-OP RED FLAG" in edar["mist_s"]

        # Manual notify-contacts endpoint with owner tracking_token
        notify_res = client.post(
            f"/api/incidents/{inc['id']}/notify-contacts?tracking_token={inc['tracking_token']}",
            json={
                "contacts": [{"name": "Amit Das", "relation": "Brother", "phone": "+91-9437998877"}],
                "channel": "NATIVE_SMS",
            },
        )
        assert notify_res.status_code == 200
        assert len(notify_res.json()["alerts_sent"]) == 1
        assert len(notify_res.json()["incident"]["contact_alerts_sent"]) == 2
        ev_c = ws.receive_json()
        assert ev_c["event"] == "contacts.alerted"


def test_safety_check_missed_triggers_incident_and_ice_alert(client: TestClient):
    hdrs = _admin_headers(client)
    prof = client.post(
        "/api/profiles",
        headers=hdrs,
        json={
            "full_name": "Priya Sahoo",
            "blood_group": "B-",
            "surgical_red_flags": ["DIABETES"],
            "contacts": [
                {"name": "Bikash Sahoo", "relation": "Father", "phone": "+91-9861001122"}
            ],
            "auto_alert_contacts": True,
        },
    ).json()

    token = hdrs["Authorization"].split(" ", 1)[1]
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "auth", "token": token})
        assert ws.receive_json()["event"] == "auth.ok"
        res = client.post(
            "/api/incidents/safety-check-missed",
            json={
                "lat": 20.1815,
                "lng": 85.6490,
                "profile_id": prof["id"],
                "victim_count": 1,
                "vehicle_type": "TWO_WHEELER",
            },
        )
        assert res.status_code == 201
        inc = res.json()
        assert inc["severity"] == "URGENT"
        assert inc["triage_state"] == "SAFETY_CHECK_MISSED"
        assert inc["blood_group"] == "B-"
        assert len(inc["contact_alerts_sent"]) == 1

        events = [ws.receive_json()["event"] for _ in range(3)]
        assert set(events) == {"incident.created", "dispatch.assigned", "contacts.alerted"}


def test_offline_sos_v2_one_byte_medical_flags_endpoint(client: TestClient):
    enc = client.post(
        "/api/offline-sos/encode",
        json={
            "version": 2,
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "avpu": "P",
            "airway_ok": True,
            "heavy_bleeding": True,
            "helmet_on": True,
            "peak_g": 8.2,
            "blood_group": "O-",
            "medical_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
            "multi_victim": True,
        },
    )
    assert enc.status_code == 200
    enc_body = enc.json()
    assert enc_body["byte_length"] < 160
    assert enc_body["byte_length"] == 31

    dec = client.post(
        "/api/offline-sos/decode",
        json={"packet_b64": enc_body["packet_b64"], "create_incident": True},
    )
    assert dec.status_code == 200
    dec_body = dec.json()
    assert dec_body["valid_checksum"] is True
    assert dec_body["blood_group"] == "O-"
    assert set(dec_body["medical_flags"]) == {"ON_BLOOD_THINNERS", "DRUG_ALLERGY"}
    assert dec_body["multi_victim"] is True
    assert dec_body["incident"]["blood_group"] == "O-"
    assert dec_body["incident"]["victim_count"] == 2


def test_safety_check_3_stage_stationary_and_moved(client: TestClient):
    profile = {
        "full_name": "Aarav Mohanty",
        "blood_group": "O-",
        "surgical_red_flags": ["ON_BLOOD_THINNERS"],
        "contacts": [{"name": "Ananya Patnaik", "relation": "Family", "phone": "+91-9437001122"}],
    }
    base_pt = {"lat": 20.2038, "lng": 85.7292}

    # Stage 1: Initial miss -> Family SOS only, NO 108 dispatched
    r1 = client.post(
        "/api/incidents/safety-check-step",
        json={"stage": 1, "lat": base_pt["lat"], "lng": base_pt["lng"], "previous_gps": [], "medical_profile": profile},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["status"] == "FAMILY_SOS_SENT"
    assert d1["dispatch_triggered"] is False
    assert d1["next_reminder_minutes"] == 30
    assert d1["incident"] is None
    assert len(d1["family_alerts_sent"]) == 1

    # Stage 2: Reminder #1 miss (+30m) -> Family SOS #2 only, still NO 108
    r2 = client.post(
        "/api/incidents/safety-check-step",
        json={"stage": 2, "lat": base_pt["lat"], "lng": base_pt["lng"], "previous_gps": [base_pt], "medical_profile": profile},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["status"] == "REMINDER_1_FAMILY_SOS_SENT"
    assert d2["dispatch_triggered"] is False
    assert d2["gps_stationary"] is True
    assert d2["next_reminder_minutes"] == 30

    # Stage 3 (moved > 150m): HOLD 108 dispatch!
    r3_moved = client.post(
        "/api/incidents/safety-check-step",
        json={
            "stage": 3,
            "lat": 20.2150,
            "lng": 85.7292,
            "previous_gps": [base_pt, base_pt],
            "on_highway": True,
            "medical_profile": profile,
        },
    )
    assert r3_moved.status_code == 200
    dm = r3_moved.json()
    assert dm["status"] == "HELD_GPS_MOVED"
    assert dm["dispatch_triggered"] is False
    assert dm["gps_stationary"] is False
    assert dm["incident"] is None

    # Stage 3 (stationary <= 150m): DISPATCH 108 + Highway Response Team!
    r3_stat = client.post(
        "/api/incidents/safety-check-step",
        json={
            "stage": 3,
            "lat": base_pt["lat"],
            "lng": base_pt["lng"],
            "previous_gps": [base_pt, base_pt],
            "on_highway": True,
            "medical_profile": profile,
        },
    )
    assert r3_stat.status_code == 200
    ds = r3_stat.json()
    assert ds["status"] == "DISPATCHED_STATIONARY_GPS"
    assert ds["dispatch_triggered"] is True
    assert ds["highway_team_alerted"] is True
    assert ds["gps_stationary"] is True
    assert ds["incident"] is not None
    assert "highway_response_team_alerted" in ds["incident"]["failure_flags"]



