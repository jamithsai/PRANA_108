"""Security & Role-Based Access Control (RBAC) tests for PRANA-108."""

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
    db_file = tmp_path / "test_rbac.db"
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


def _login(client: TestClient, email: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_blocked_from_protected_mutations(client: TestClient):
    # Hospital ER toggle requires hospital_er or admin
    r1 = client.patch("/api/hospitals/hosp-aiims-bbsr/readiness", json={"has_ct": False})
    assert r1.status_code == 401

    # Ambulance step requires ambulance_108 or admin
    r2 = client.post("/api/ambulances/amb-108-bbsr-01/step", json={"advance_step_pct": 20})
    assert r2.status_code == 401

    # Reset demo requires ambulance_108 or admin
    r3 = client.post("/api/incidents/reset-demo")
    assert r3.status_code == 401


def test_role_isolation_ambulance_vs_hospital_er(client: TestClient):
    amb_headers = _login(client, "dispatch@prana108.in", "Prana108!Amb")
    aiims_headers = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    admin_headers = _login(client, "admin@prana108.in", "Prana108!Admin")

    # Ambulance cannot mutate hospital ER readiness
    assert (
        client.patch(
            "/api/hospitals/hosp-aiims-bbsr/readiness",
            json={"has_ct": False},
            headers=amb_headers,
        ).status_code
        == 403
    )

    # AIIMS ER can update AIIMS but CANNOT update SCB Cuttack
    assert (
        client.patch(
            "/api/hospitals/hosp-aiims-bbsr/readiness",
            json={"icu_beds_free": 4},
            headers=aiims_headers,
        ).status_code
        == 200
    )
    assert (
        client.patch(
            "/api/hospitals/hosp-scb-cuttack/readiness",
            json={"icu_beds_free": 0},
            headers=aiims_headers,
        ).status_code
        == 403
    )

    # Hospital ER cannot step an ambulance or reset demo
    assert (
        client.post(
            "/api/ambulances/amb-108-bbsr-01/step",
            json={"advance_step_pct": 20},
            headers=aiims_headers,
        ).status_code
        == 403
    )
    assert client.post("/api/incidents/reset-demo", headers=aiims_headers).status_code == 403

    # Admin can manage both
    assert (
        client.patch(
            "/api/hospitals/hosp-scb-cuttack/readiness",
            json={"icu_beds_free": 9},
            headers=admin_headers,
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/ambulances/amb-108-bbsr-01/step",
            json={"advance_step_pct": 20},
            headers=admin_headers,
        ).status_code
        == 200
    )


def test_self_registration_rejects_admin_and_supports_scoping(client: TestClient):
    # Attempting to self-register as admin must be rejected
    bad = client.post(
        "/api/auth/register",
        json={
            "email": "hacker@example.com",
            "password": "StrongPassword1!",
            "full_name": "Evil User",
            "role": "admin",
        },
    )
    assert bad.status_code in (403, 422)

    # Hospital ER registration requires valid hospital_id
    ok = client.post(
        "/api/auth/register",
        json={
            "email": "nurse.apollo@example.com",
            "password": "StrongPassword1!",
            "full_name": "Apollo ER Nurse",
            "role": "hospital_er",
            "hospital_id": "hosp-apollo-bbsr",
        },
    )
    assert ok.status_code == 201, ok.text
    headers = {"Authorization": f"Bearer {ok.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=headers).json()["hospital_id"] == "hosp-apollo-bbsr"


def test_public_incident_tracking_redacts_pii(client: TestClient):
    create_res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "abha_id": "91-1111-2222-3333",
            "medical_summary": "Confidential patient history",
            "pre_op_red_flags": ["ON_BLOOD_THINNERS"],
        },
    )
    assert create_res.status_code == 201, create_res.text
    inc_id = create_res.json()["id"]

    # Unauthenticated list & detail stay readable for public tracking, with PII stripped
    pub_list = client.get("/api/incidents").json()
    item = next(x for x in pub_list if x["id"] == inc_id)
    assert item["abha_id"] is None
    assert item["medical_summary"] is None
    assert item["pre_op_red_flags"] == []

    # Authenticated Hospital ER receives full clinical MIST fields
    er_headers = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    er_list = client.get("/api/incidents", headers=er_headers).json()
    er_item = next(x for x in er_list if x["id"] == inc_id)
    assert er_item["abha_id"] == "91-1111-2222-3333"
    assert er_item["medical_summary"] == "Confidential patient history"
    assert er_item["pre_op_red_flags"] == ["ON_BLOOD_THINNERS"]
