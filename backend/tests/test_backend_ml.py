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
    assert bench.evaluated_windows == 240
    assert len(bench.confusion_matrix.labels) == 4
    assert len(bench.confusion_matrix.matrix) == 4
    # Must be realistic (< 1.0, not fabricated 100%)
    assert 0.80 <= bench.confusion_matrix.accuracy < 1.0
    assert 0.0 < bench.pothole_false_positive_rate <= 0.20
    failure_ids = {f.id for f in bench.failure_modes}
    assert {
        "heavy_rain_acoustic_masking",
        "loose_phone_mount",
        "rural_2g_dead_zone",
        "stale_hospital_bed_data",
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
    assert body["hospitals_seeded"] == 10
    assert body["ambulances_seeded"] == 4

    hosps = client.get("/api/hospitals").json()
    assert len(hosps) == 10
    assert any(h["id"] == "hosp-aiims-bbsr" and h["trauma_level"] == 1 for h in hosps)
    assert any(h["id"] == "hosp-phc-janla" and h["trauma_level"] == 0 for h in hosps)

    ambs = client.get("/api/ambulances").json()
    assert len(ambs) == 4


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
    assert client.get("/api/incidents").json() == []


def test_crash_anti_referral_live_reroute_triage_and_ws(client: TestClient):
    with client.websocket_connect("/ws") as ws:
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
        detail = client.get(f"/api/incidents/{inc_id}").json()
        assert len(detail["hospital_candidates"]) == 10
        phc_cand = next(c for c in detail["hospital_candidates"] if c["hospital"]["id"] == "hosp-phc-janla")
        assert phc_cand["is_referral_trap"] is True

        # 3. Multilingual Triage (hi + or + en) & Helmet Spinal Safety Guardrail
        for lang_code in ("en", "hi", "or"):
            t_res = client.post(
                f"/api/incidents/{inc_id}/triage",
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
        patch_res = client.patch(
            f"/api/hospitals/{matched_hosp_id}/readiness",
            json={"has_ct": False, "icu_beds_free": 0},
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
        step_res = client.post(f"/api/ambulances/{amb_id}/step", json={"advance_step_pct": 25.0})
        assert step_res.status_code == 200
        assert step_res.json()["progress_pct"] == 25.0
        ev_a = ws.receive_json()
        assert ev_a["event"] == "ambulance.location"

        # 6. Cancel incident
        cancel_res = client.post(f"/api/incidents/{inc_id}/cancel")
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
    assert eval_res.json()["evaluated_windows"] == 240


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
