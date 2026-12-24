"""Tests for Dual-Corridor (Odisha NH-16 + Hyderabad NH-65/NH-44/ORR) & Telugu (te) triage."""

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
    db_file = tmp_path / "test_dual_corridor.db"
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


def test_corridor_filtering_and_hyderabad_anti_referral(client: TestClient):
    od_hosps = client.get("/api/hospitals?corridor=odisha-nh16").json()
    hyd_hosps = client.get("/api/hospitals?corridor=hyderabad-nh65").json()
    assert len(od_hosps) == 10
    assert len(hyd_hosps) == 10
    assert all(h["corridor"] == "hyderabad-nh65" for h in hyd_hosps)

    admin_res = client.post(
        "/api/auth/login",
        json={"email": "admin@prana108.in", "password": "Prana108!Admin"},
    )
    assert admin_res.status_code == 200
    admin_hdrs = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
    od_ambs = client.get("/api/ambulances?corridor=odisha-nh16", headers=admin_hdrs).json()
    hyd_ambs = client.get("/api/ambulances?corridor=hyderabad-nh65", headers=admin_hdrs).json()
    assert len(od_ambs) == 4
    assert len(hyd_ambs) == 4
    assert all(a["callsign"].startswith("TS-108-") for a in hyd_ambs)

    # Crash right next to PHC Hayathnagar (NH-65 East, Hyderabad) -> must bypass PHC and stay in Hyderabad!
    res = client.post(
        "/api/incidents",
        json={
            "lat": 17.3290,
            "lng": 78.6025,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "lang": "te",
        },
    )
    assert res.status_code == 201, res.text
    inc = res.json()
    assert inc["corridor"] == "hyderabad-nh65"
    assert inc["nearest_hospital_id"] == "hosp-phc-hayathnagar"
    assert inc["matched_hospital_id"] != "hosp-phc-hayathnagar"
    assert inc["matched_hospital_id"].endswith("-hyd")
    assert inc["referral_trap_avoided"] is True
    assert inc["assigned_ambulance_id"].startswith("amb-ts108-")

    # Telugu (te) triage guidance & EDAR-TS ref id (owner tracking_token)
    t_res = client.post(
        f"/api/incidents/{inc['id']}/triage?tracking_token={inc['tracking_token']}",
        json={
            "avpu": "P",
            "airway_ok": True,
            "heavy_bleeding": True,
            "helmet_on": True,
            "lang": "te",
        },
    )
    assert t_res.status_code == 200, t_res.text
    t_data = t_res.json()
    assert t_data["lang"] == "te"
    assert t_data["edar_stub"]["edar_ref_id"].startswith("EDAR-TS-")
    assert "హెల్మెట్" in t_data["steps"][1]["title"]
    assert "సెక్షన్ 134A" in t_data["rah_veer_shield"]["law_reference"]
    assert "PM-RAHAT" in t_data["pm_rahat_eligible"]["scheme_name"]


def test_hyderabad_rbac_isolation(client: TestClient):
    nims = client.post(
        "/api/auth/login",
        json={"email": "er.nims@prana108.in", "password": "Prana108!Nims"},
    )
    assert nims.status_code == 200
    hdrs = {"Authorization": f"Bearer {nims.json()['access_token']}"}
    # NIMS can edit NIMS, NOT Yashoda or AIIMS
    assert (
        client.patch(
            "/api/hospitals/hosp-nims-hyd/readiness",
            json={"icu_beds_free": 7},
            headers=hdrs,
        ).status_code
        == 200
    )
    assert (
        client.patch(
            "/api/hospitals/hosp-yashoda-hyd/readiness",
            json={"icu_beds_free": 0},
            headers=hdrs,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/hospitals/hosp-aiims-bbsr/readiness",
            json={"icu_beds_free": 0},
            headers=hdrs,
        ).status_code
        == 403
    )
