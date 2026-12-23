"""Phase 5 tests: Offline BLE / LoRa IN865 mesh relay simulation & CRC-16 rejection."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.database import init_db, reset_database_engine, session_scope
from app.db.seed import seed_database
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_mesh.db"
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


def test_mesh_relay_hybrid_ble_lora_and_airtime_scaling(client: TestClient):
    res_sf9 = client.post(
        "/api/offline-sos/mesh-relay",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "blood_group": "O-",
            "medical_flags": ["ON_BLOOD_THINNERS"],
            "mode": "HYBRID_BLE_LORA",
            "lora_sf": 9,
        },
    )
    assert res_sf9.status_code == 200, res_sf9.text
    sf9 = res_sf9.json()
    assert sf9["crc_valid"] is True
    assert sf9["zero_pii_verified"] is True
    assert sf9["fits_single_ble_adv"] is True
    assert sf9["total_frame_bytes"] == 27
    assert sf9["lora_frequency_mhz"] == 865.4025
    assert sf9["decoded_summary"]["blood_group"] == "O-"
    assert "ON_BLOOD_THINNERS" in sf9["decoded_summary"]["medical_flags"]
    assert sf9["hops"][-1]["status"] == "DELIVERED"

    # Compare SF7 < SF9 < SF12 airtime math
    sf7 = client.post(
        "/api/offline-sos/mesh-relay",
        json={"mode": "LORA_IN865", "lora_sf": 7},
    ).json()
    sf12 = client.post(
        "/api/offline-sos/mesh-relay",
        json={"mode": "LORA_IN865", "lora_sf": 12},
    ).json()
    assert sf7["lora_airtime_ms"] < sf9["lora_airtime_ms"] < sf12["lora_airtime_ms"]


def test_mesh_relay_one_bit_corruption_rejected_by_crc16(client: TestClient):
    res = client.post(
        "/api/offline-sos/mesh-relay",
        json={
            "mode": "BLE_ONLY",
            "corrupt_one_bit": True,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["corrupted_bit_flipped"] is True
    assert data["crc_valid"] is False
    assert data["decoded_summary"] is None
    assert "CRC-16 mismatch" in (data["dropped_reason"] or "")
    assert data["hops"][-1]["status"] == "DROPPED_CRC"
    assert data["hops"][-1]["crc_valid"] is False
