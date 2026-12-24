"""Unit tests for DB models, NH-16 seed, offline SOS packet, middleware, and WS manager."""

from __future__ import annotations

import json
from pathlib import Path
from typing import List

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.db.database import init_db, reset_database_engine, session_scope
from app.db.models import Ambulance, Hospital, Incident, MedicalProfile
from app.db.seed import fetch_overpass_nh16_facilities, seed_database
from app.middleware.cors import setup_cors
from app.middleware.error_handler import register_exception_handlers
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.request_id import RequestIDMiddleware
from app.schemas.contracts import (
    AVPUState,
    BloodGroup,
    IncidentMechanism,
    OfflineSOSPacket,
    Severity,
    WSEventType,
)
from app.services.offline_packet import (
    OfflinePacketError,
    decode_offline_packet,
    encode_offline_packet,
)
from app.ws.manager import ConnectionManager


@pytest.fixture()
def temp_db(tmp_path: Path):
    db_file = tmp_path / "test_prana108.db"
    reset_database_engine(f"sqlite:///{db_file.as_posix()}")
    init_db()
    with session_scope() as db:
        yield db
    reset_database_engine(f"sqlite:///{(tmp_path / 'cleanup.db').as_posix()}")


# ---------------------------------------------------------------------------
# 1. Database & NH-16 Geospatial Seed Tests
# ---------------------------------------------------------------------------


def test_seed_database_idempotent_and_realistic(temp_db):
    summary1 = seed_database(temp_db)
    assert summary1["hospitals_added"] == 20
    assert summary1["ambulances_added"] == 8
    assert summary1["total_hospitals"] == 20
    assert summary1["total_ambulances"] == 8

    # Idempotent re-run
    summary2 = seed_database(temp_db)
    assert summary2["hospitals_added"] == 0
    assert summary2["ambulances_added"] == 0

    aiims = temp_db.get(Hospital, "hosp-aiims-bbsr")
    assert aiims is not None
    assert aiims.trauma_level == 1
    assert aiims.has_ct and aiims.has_blood_bank and aiims.has_neuro
    assert aiims.pm_rahat_empanelled and aiims.gjay_empanelled
    aiims_schema = aiims.to_schema()
    assert aiims_schema.icu_beds_free >= 1

    # Peripheral PHC must lack CT/blood/neuro for anti-referral demo
    phc_janla = temp_db.get(Hospital, "hosp-phc-janla")
    assert phc_janla is not None
    assert phc_janla.trauma_level == 0
    assert not phc_janla.has_ct
    assert not phc_janla.has_blood_bank
    assert not phc_janla.has_neuro

    ambulances = temp_db.query(Ambulance).all()
    assert len(ambulances) == 8
    assert all(
        a.to_schema().callsign.startswith(("OD-108-", "TS-108-")) for a in ambulances
    )


def test_incident_orm_to_schema_roundtrip(temp_db):
    seed_database(temp_db)
    pkt = encode_offline_packet(
        OfflineSOSPacket(
            lat=20.2035,
            lng=85.7290,
            severity=Severity.CRITICAL,
            mechanism=IncidentMechanism.TWO_WHEELER_COLLISION,
            avpu=AVPUState.P,
            airway_ok=True,
            heavy_bleeding=True,
            helmet_on=True,
            peak_g=8.5,
        )
    )
    inc = Incident(
        id="inc-test-001",
        lat=20.2035,
        lng=85.7290,
        severity=Severity.CRITICAL.value,
        mechanism=IncidentMechanism.TWO_WHEELER_COLLISION.value,
        status="DISPATCHED",
        triage_state="AVPU:P|BLEEDING",
        matched_hospital_id="hosp-aiims-bbsr",
        nearest_hospital_id="hosp-phc-janla",
        referral_trap_avoided=True,
        offline_packet_b64=pkt.packet_b64,
        crash_probability=0.94,
        imu_score=0.91,
        audio_score=0.89,
        pothole_rejected=False,
        failure_flags_json=json.dumps(["loose_mount"]),
    )
    temp_db.add(inc)
    temp_db.commit()

    fetched = temp_db.get(Incident, "inc-test-001")
    assert fetched is not None
    schema = fetched.to_schema()
    assert schema.referral_trap_avoided is True
    assert schema.failure_flags == ["loose_mount"]
    assert schema.matched_hospital_id == "hosp-aiims-bbsr"
    assert schema.nearest_hospital_id == "hosp-phc-janla"
    assert schema.victim_count == 1
    assert schema.vehicle_type == "TWO_WHEELER"
    assert schema.blood_group == BloodGroup.UNKNOWN


def test_v3_medical_profile_and_incident_v3_columns(temp_db):
    seed_database(temp_db)
    seeded_prof = temp_db.get(MedicalProfile, "prof-demo-nh16")
    assert seeded_prof is not None
    prof_schema = seeded_prof.to_schema()
    assert prof_schema.blood_group == BloodGroup.O_NEG
    assert "ON_BLOOD_THINNERS" in prof_schema.surgical_red_flags
    assert len(prof_schema.contacts) == 2

    inc = Incident(
        id="inc-v3-med",
        lat=20.2035,
        lng=85.7290,
        severity=Severity.CRITICAL.value,
        mechanism=IncidentMechanism.TWO_WHEELER_COLLISION.value,
        status="DISPATCHED",
        triage_state="AVPU:P",
        offline_packet_b64="P108:TEST",
        victim_count=2,
        vehicle_type="CAR",
        blood_group=BloodGroup.AB_NEG.value,
        pre_op_red_flags_json=json.dumps(["BLOOD_CLOT_DISORDER", "DRUG_ALLERGY"]),
        abha_id="91-0000-1111-2222",
        medical_summary="Blood AB-, Clotting disorder",
        contact_alerts_json=json.dumps(
            [
                {
                    "contact_name": "Ananya Mohanty",
                    "relation": "Spouse",
                    "phone": "+91-9437010802",
                    "channel": "SMS_GATEWAY",
                    "status": "ALERTED",
                    "message_preview": "SOS crash alert",
                }
            ]
        ),
    )
    temp_db.add(inc)
    temp_db.commit()
    s = temp_db.get(Incident, "inc-v3-med").to_schema()
    assert s.victim_count == 2
    assert s.vehicle_type == "CAR"
    assert s.blood_group == BloodGroup.AB_NEG
    assert s.pre_op_red_flags == ["BLOOD_CLOT_DISORDER", "DRUG_ALLERGY"]
    assert s.abha_id == "91-0000-1111-2222"
    assert len(s.contact_alerts_sent) == 1
    assert s.contact_alerts_sent[0].status == "ALERTED"


def test_v3_sqlite_migration_adds_missing_columns(tmp_path: Path):
    import sqlite3

    legacy_db = tmp_path / "legacy_v1.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        """
        CREATE TABLE incidents (
            id VARCHAR(64) PRIMARY KEY,
            lat FLOAT NOT NULL,
            lng FLOAT NOT NULL,
            severity VARCHAR(20) NOT NULL,
            mechanism VARCHAR(60) NOT NULL,
            status VARCHAR(40) NOT NULL,
            triage_state VARCHAR(120) NOT NULL,
            matched_hospital_id VARCHAR(64),
            nearest_hospital_id VARCHAR(64),
            referral_trap_avoided BOOLEAN NOT NULL DEFAULT 0,
            offline_packet_b64 VARCHAR(200) NOT NULL,
            crash_probability FLOAT NOT NULL DEFAULT 0.0,
            imu_score FLOAT NOT NULL DEFAULT 0.0,
            audio_score FLOAT NOT NULL DEFAULT 0.0,
            pothole_rejected BOOLEAN NOT NULL DEFAULT 0,
            failure_flags_json TEXT NOT NULL DEFAULT '[]',
            assigned_ambulance_id VARCHAR(64),
            matched_hospital_name VARCHAR(200),
            nearest_hospital_name VARCHAR(200),
            recommended_eta_minutes FLOAT,
            nearest_eta_minutes FLOAT,
            referral_trap_reason TEXT,
            recommended_route_json TEXT,
            nearest_route_json TEXT,
            avpu VARCHAR(4) NOT NULL DEFAULT 'V',
            airway_ok BOOLEAN NOT NULL DEFAULT 1,
            heavy_bleeding BOOLEAN NOT NULL DEFAULT 0,
            helmet_on BOOLEAN NOT NULL DEFAULT 1,
            lang VARCHAR(8) NOT NULL DEFAULT 'en',
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            cancel_deadline_at DATETIME
        )
        """
    )
    conn.execute(
        """
        INSERT INTO incidents (id, lat, lng, severity, mechanism, status, triage_state, offline_packet_b64, created_at, updated_at)
        VALUES ('inc-legacy-1', 20.20, 85.72, 'CRITICAL', 'ROLLOVER', 'DISPATCHED', 'INITIAL', 'P108:LEGACY', '2026-12-15T00:00:00', '2026-12-15T00:00:00')
        """
    )
    conn.commit()
    conn.close()

    reset_database_engine(f"sqlite:///{legacy_db.as_posix()}")
    init_db()
    with session_scope() as db:
        migrated = db.get(Incident, "inc-legacy-1")
        assert migrated is not None
        s = migrated.to_schema()
        assert s.victim_count == 1
        assert s.blood_group == BloodGroup.UNKNOWN
        assert s.contact_alerts_sent == []
    reset_database_engine(f"sqlite:///{(tmp_path / 'cleanup_mig.db').as_posix()}")


def test_overpass_offline_cache_fallback():
    data = fetch_overpass_nh16_facilities(use_live=False)
    assert "facilities" in data
    assert len(data["facilities"]) >= 10
    names = [f["name"] for f in data["facilities"]]
    assert any("AIIMS" in n for n in names)


# ---------------------------------------------------------------------------
# 2. Offline <160-byte SOS Packet Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "lat,lng,severity,mech,avpu,airway,bleeding,helmet,peak_g",
    [
        (20.203512, 85.729044, Severity.CRITICAL, IncidentMechanism.TWO_WHEELER_COLLISION, AVPUState.U, False, True, True, 9.85),
        (20.471600, 85.887800, Severity.URGENT, IncidentMechanism.HIGHWAY_HIGH_SPEED, AVPUState.V, True, False, False, 6.20),
        (-33.868820, 151.209290, Severity.MODERATE, IncidentMechanism.PEDESTRIAN_STRIKE, AVPUState.A, True, False, False, 3.10),
    ],
)
def test_offline_packet_encode_decode_under_160_bytes(
    lat, lng, severity, mech, avpu, airway, bleeding, helmet, peak_g
):
    pkt = OfflineSOSPacket(
        lat=lat,
        lng=lng,
        severity=severity,
        mechanism=mech,
        avpu=avpu,
        airway_ok=airway,
        heavy_bleeding=bleeding,
        helmet_on=helmet,
        peak_g=peak_g,
        timestamp_epoch_min=555555,
    )
    encoded = encode_offline_packet(pkt)
    assert encoded.byte_length < 160
    assert len(encoded.packet_b64.encode("ascii")) == encoded.byte_length
    assert encoded.packet_b64.startswith("P108:")

    decoded, crc_hex, length = decode_offline_packet(encoded.packet_b64)
    assert length == encoded.byte_length
    assert crc_hex == encoded.crc16_hex
    assert abs(decoded.lat - lat) < 1e-5
    assert abs(decoded.lng - lng) < 1e-5
    assert decoded.severity == severity
    assert decoded.mechanism == mech
    assert decoded.avpu == avpu
    assert decoded.airway_ok is airway
    assert decoded.heavy_bleeding is bleeding
    assert decoded.helmet_on is helmet
    assert abs(decoded.peak_g - peak_g) < 0.02
    assert decoded.timestamp_epoch_min == 555555


def test_offline_packet_detects_tampering_and_malformed_inputs():
    encoded = encode_offline_packet(
        OfflineSOSPacket(
            lat=20.23,
            lng=85.77,
            severity=Severity.CRITICAL,
            timestamp_epoch_min=555555,
        )
    )
    # Flip a character inside the body (idx 10) and inside the CRC (idx -2)
    for idx in (10, len(encoded.packet_b64) - 2):
        orig = encoded.packet_b64[idx]
        replacement = "A" if orig != "A" else "B"
        tampered = encoded.packet_b64[:idx] + replacement + encoded.packet_b64[idx + 1 :]
        with pytest.raises(OfflinePacketError):
            decode_offline_packet(tampered)

    for bad in ["BAD:1234", "P108:", "P108:!!!", "P108:AQID"]:
        with pytest.raises(OfflinePacketError):
            decode_offline_packet(bad)


def test_offline_packet_v2_medical_flags_and_v1_backward_compat():
    # v2 packet with 1-byte blood group + surgical/multi-victim flags
    v2_pkt = OfflineSOSPacket(
        version=2,
        lat=20.203512,
        lng=85.729044,
        severity=Severity.CRITICAL,
        mechanism=IncidentMechanism.TWO_WHEELER_COLLISION,
        avpu=AVPUState.P,
        airway_ok=True,
        heavy_bleeding=True,
        helmet_on=True,
        peak_g=8.4,
        timestamp_epoch_min=555555,
        blood_group=BloodGroup.O_NEG,
        medical_flags=["BLOOD_CLOT_DISORDER", "DRUG_ALLERGY", "DIABETES"],
        multi_victim=True,
    )
    enc_v2 = encode_offline_packet(v2_pkt)
    assert enc_v2.byte_length == 31
    assert enc_v2.byte_length < 160
    dec_v2, crc_v2, len_v2 = decode_offline_packet(enc_v2.packet_b64)
    assert len_v2 == 31
    assert crc_v2 == enc_v2.crc16_hex
    assert dec_v2.version == 2
    assert dec_v2.blood_group == BloodGroup.O_NEG
    assert dec_v2.multi_victim is True
    assert set(dec_v2.medical_flags) == {"ON_BLOOD_THINNERS", "DRUG_ALLERGY", "CARDIAC_OR_PREOP_RISK"}

    # v1 packet (29B) backward compatibility (incl. mobile parity fixture)
    v1_pkt = OfflineSOSPacket(
        version=1,
        lat=20.1755,
        lng=85.6425,
        severity=Severity.CRITICAL,
        mechanism=IncidentMechanism.TWO_WHEELER_COLLISION,
        avpu=AVPUState.P,
        airway_ok=True,
        heavy_bleeding=True,
        helmet_on=True,
        peak_g=8.4,
        timestamp_epoch_min=1066596,
    )
    enc_v1 = encode_offline_packet(v1_pkt)
    assert enc_v1.byte_length == 29
    dec_v1, _, len_v1 = decode_offline_packet(enc_v1.packet_b64)
    assert len_v1 == 29
    assert dec_v1.version == 1
    assert dec_v1.blood_group == BloodGroup.UNKNOWN
    assert dec_v1.medical_flags == []
    assert dec_v1.multi_victim is False


# ---------------------------------------------------------------------------
# 3. Middleware & Error Handling Tests
# ---------------------------------------------------------------------------


def _build_middleware_test_app(rate_limit: int = 3) -> FastAPI:
    app = FastAPI()
    register_exception_handlers(app)
    app.add_middleware(RateLimitMiddleware, requests_per_minute=rate_limit)
    app.add_middleware(RequestIDMiddleware)
    setup_cors(app, ["http://localhost:3000"])

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/ping")
    def ping():
        return {"pong": True}

    @app.get("/api/not-found")
    def not_found():
        raise HTTPException(status_code=404, detail="Incident missing")

    @app.get("/api/bad-packet")
    def bad_packet():
        raise OfflinePacketError("CRC mismatch")

    @app.get("/api/boom")
    def boom():
        raise RuntimeError("secret stack info should not leak")

    return app


def test_request_id_cors_and_structured_errors():
    app = _build_middleware_test_app(rate_limit=20)
    client = TestClient(app, raise_server_exceptions=False)

    # Propagates custom X-Request-ID and CORS header
    res = client.get(
        "/api/ping",
        headers={"X-Request-ID": "req-custom-123", "Origin": "http://localhost:3000"},
    )
    assert res.status_code == 200
    assert res.headers["X-Request-ID"] == "req-custom-123"
    assert res.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"

    # Structured 404
    res_404 = client.get("/api/not-found")
    assert res_404.status_code == 404
    body_404 = res_404.json()
    assert body_404["error"]["code"] == "NOT_FOUND"
    assert body_404["error"]["request_id"] == res_404.headers["X-Request-ID"]

    # Structured 400 BAD_PACKET
    res_pkt = client.get("/api/bad-packet")
    assert res_pkt.status_code == 400
    assert res_pkt.json()["error"]["code"] == "BAD_PACKET"

    # Structured 500 without leaking internal exception message
    res_500 = client.get("/api/boom")
    assert res_500.status_code == 500
    body_500 = res_500.json()
    assert body_500["error"]["code"] == "INTERNAL_ERROR"
    assert "secret stack info" not in json.dumps(body_500)


def test_rate_limiter_blocks_excess_and_exempts_health():
    app = _build_middleware_test_app(rate_limit=2)
    client = TestClient(app)

    assert client.get("/api/ping").status_code == 200
    assert client.get("/api/ping").status_code == 200
    res_429 = client.get("/api/ping")
    assert res_429.status_code == 429
    assert res_429.json()["error"]["code"] == "RATE_LIMITED"
    assert "Retry-After" in res_429.headers

    # Health remains exempt even when rate limited
    for _ in range(5):
        assert client.get("/api/health").status_code == 200


# ---------------------------------------------------------------------------
# 4. WebSocket ConnectionManager Tests
# ---------------------------------------------------------------------------


class _FakeWebSocket:
    def __init__(self, fail_on_send: bool = False):
        self.accepted = False
        self.fail_on_send = fail_on_send
        self.messages: List[str] = []

    async def accept(self):
        self.accepted = True

    async def send_text(self, text: str):
        if self.fail_on_send:
            raise ConnectionError("socket closed")
        self.messages.append(text)


@pytest.mark.asyncio
async def test_ws_manager_broadcasts_and_prunes_dead_clients():
    from app.core.auth import AuthUser

    mgr = ConnectionManager()
    healthy = _FakeWebSocket()
    broken = _FakeWebSocket(fail_on_send=True)
    anon = _FakeWebSocket()

    admin_user = AuthUser(
        id="usr-test-admin",
        email="admin@prana108.in",
        full_name="Test Admin",
        role="admin",
    )
    await mgr.connect(healthy, user=admin_user)  # type: ignore[arg-type]
    await mgr.connect(broken, user=admin_user)  # type: ignore[arg-type]
    await mgr.connect(anon)  # type: ignore[arg-type]
    assert mgr.active_count == 3

    sent = await mgr.broadcast_event(
        WSEventType.INCIDENT_CREATED,
        {"id": "inc-1", "referral_trap_avoided": True, "tracking_token": "trk-secret"},
        request_id="req-ws-1",
    )
    assert sent == 1
    assert mgr.active_count == 2
    assert anon.messages == []
    payload = json.loads(healthy.messages[0])
    assert payload["event"] == "incident.created"
    assert payload["request_id"] == "req-ws-1"
    assert payload["data"]["id"] == "inc-1"
    assert payload["data"]["tracking_token"] is None

    await mgr.disconnect(healthy)  # type: ignore[arg-type]
    await mgr.disconnect(anon)  # type: ignore[arg-type]
    assert mgr.active_count == 0
