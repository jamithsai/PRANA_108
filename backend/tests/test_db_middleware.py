"""Unit tests for DB models, NH-16 seed, offline SOS packet, middleware, and WS manager."""

from __future__ import annotations

import json
from pathlib import Path
from typing import List

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.db.database import init_db, reset_database_engine, session_scope
from app.db.models import Ambulance, Hospital, Incident
from app.db.seed import fetch_overpass_nh16_facilities, seed_database
from app.middleware.cors import setup_cors
from app.middleware.error_handler import register_exception_handlers
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.request_id import RequestIDMiddleware
from app.schemas.contracts import (
    AVPUState,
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
    assert summary1["hospitals_added"] == 10
    assert summary1["ambulances_added"] == 4
    assert summary1["total_hospitals"] == 10
    assert summary1["total_ambulances"] == 4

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
    assert len(ambulances) == 4
    assert all(a.to_schema().callsign.startswith("OD-108-") for a in ambulances)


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
        OfflineSOSPacket(lat=20.23, lng=85.77, severity=Severity.CRITICAL)
    )
    # Flip last character of token to corrupt CRC/body
    last_char = encoded.packet_b64[-1]
    replacement = "A" if last_char != "A" else "B"
    tampered = encoded.packet_b64[:-1] + replacement

    with pytest.raises(OfflinePacketError):
        decode_offline_packet(tampered)

    for bad in ["BAD:1234", "P108:", "P108:!!!", "P108:AQID"]:
        with pytest.raises(OfflinePacketError):
            decode_offline_packet(bad)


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
    mgr = ConnectionManager()
    healthy = _FakeWebSocket()
    broken = _FakeWebSocket(fail_on_send=True)

    await mgr.connect(healthy)  # type: ignore[arg-type]
    await mgr.connect(broken)  # type: ignore[arg-type]
    assert mgr.active_count == 2

    sent = await mgr.broadcast_event(
        WSEventType.INCIDENT_CREATED,
        {"id": "inc-1", "referral_trap_avoided": True},
        request_id="req-ws-1",
    )
    assert sent == 1
    assert mgr.active_count == 1
    payload = json.loads(healthy.messages[0])
    assert payload["event"] == "incident.created"
    assert payload["request_id"] == "req-ws-1"
    assert payload["data"]["id"] == "inc-1"

    await mgr.disconnect(healthy)  # type: ignore[arg-type]
    assert mgr.active_count == 0
