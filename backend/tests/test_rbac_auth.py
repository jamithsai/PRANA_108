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


def test_public_incident_tracking_privacy_and_redaction(client: TestClient):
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
    inc = create_res.json()
    inc_id = inc["id"]
    tracking_token = inc["tracking_token"]
    assert tracking_token and tracking_token.startswith("trk-")

    # Unauthenticated callers CANNOT list fleet, list all incidents, read incident without token, or cancel without token
    assert client.get("/api/incidents").status_code == 401
    assert client.get("/api/ambulances").status_code == 401
    assert client.get(f"/api/incidents/{inc_id}").status_code == 401
    assert client.get(f"/api/incidents/{inc_id}?tracking_token=trk-wrong").status_code == 401
    assert client.post(f"/api/incidents/{inc_id}/cancel").status_code == 401
    assert client.get("/api/incidents/track/trk-does-not-exist").status_code == 404

    # Public capability token returns ONLY this 1 incident (PII redacted), its 1 ambulance, and its 1 hospital
    track_res = client.get(f"/api/incidents/track/{tracking_token}")
    assert track_res.status_code == 200, track_res.text
    track_body = track_res.json()
    assert track_body["incident"]["id"] == inc_id
    assert track_body["incident"]["abha_id"] is None
    assert track_body["incident"]["medical_summary"] is None
    assert track_body["incident"]["pre_op_red_flags"] == []
    assert track_body["incident"]["contact_alerts_sent"] == []
    assert track_body["assigned_ambulance"] is not None
    assert track_body["assigned_ambulance"]["id"] == inc["assigned_ambulance_id"]
    assert track_body["destination_hospital"] is not None
    assert track_body["destination_hospital"]["id"] == inc["matched_hospital_id"]

    # Owner detail with valid tracking_token also works and stays PII-redacted
    detail_pub = client.get(f"/api/incidents/{inc_id}?tracking_token={tracking_token}")
    assert detail_pub.status_code == 200
    assert detail_pub.json()["abha_id"] is None

    # Authenticated Hospital ER receives full clinical MIST fields
    er_headers = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    er_list = client.get("/api/incidents", headers=er_headers).json()
    er_item = next(x for x in er_list if x["id"] == inc_id)
    assert er_item["abha_id"] == "91-1111-2222-3333"
    assert er_item["medical_summary"] == "Confidential patient history"
    assert er_item["pre_op_red_flags"] == ["ON_BLOOD_THINNERS"]

    # Owner can cancel ONLY with their matching tracking_token
    cancel_bad = client.post(f"/api/incidents/{inc_id}/cancel?tracking_token=trk-wrong")
    assert cancel_bad.status_code == 401
    cancel_ok = client.post(f"/api/incidents/{inc_id}/cancel?tracking_token={tracking_token}")
    assert cancel_ok.status_code == 200
    assert cancel_ok.json()["status"] == "CANCELLED"


def test_post_creation_victim_count_and_vehicle_type_authorization(client: TestClient):
    create_res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "victim_count": 1,
            "vehicle_type": "TWO_WHEELER",
        },
    )
    assert create_res.status_code == 201, create_res.text
    inc = create_res.json()
    inc_id = inc["id"]
    tracking_token = inc["tracking_token"]

    edit_payload = {
        "avpu": "P",
        "airway_ok": True,
        "heavy_bleeding": True,
        "helmet_on": True,
        "lang": "en",
        "victim_count": 3,
        "vehicle_type": "CAR",
    }

    # Unauthenticated and wrong token must be rejected
    assert client.post(f"/api/incidents/{inc_id}/triage", json=edit_payload).status_code == 401
    assert (
        client.post(
            f"/api/incidents/{inc_id}/triage?tracking_token=trk-wrong",
            json=edit_payload,
        ).status_code
        == 401
    )

    # Hospital ER without owner token cannot mutate victim_count / vehicle_type
    er_headers = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    assert (
        client.post(
            f"/api/incidents/{inc_id}/triage",
            json=edit_payload,
            headers=er_headers,
        ).status_code
        == 401
    )

    # Owner with valid tracking_token succeeds and persists changes
    owner_ok = client.post(
        f"/api/incidents/{inc_id}/triage?tracking_token={tracking_token}",
        json=edit_payload,
    )
    assert owner_ok.status_code == 200, owner_ok.text
    tracked = client.get(f"/api/incidents/track/{tracking_token}").json()["incident"]
    assert tracked["victim_count"] == 3
    assert tracked["vehicle_type"] == "CAR"

    # Authorized 108 crew can also update victim_count / vehicle_type
    amb_headers = _login(client, "dispatch@prana108.in", "Prana108!Amb")
    amb_ok = client.post(
        f"/api/incidents/{inc_id}/triage",
        json={**edit_payload, "victim_count": 2, "vehicle_type": "HEAVY_VEHICLE"},
        headers=amb_headers,
    )
    assert amb_ok.status_code == 200, amb_ok.text
    tracked2 = client.get(f"/api/incidents/track/{tracking_token}").json()["incident"]
    assert tracked2["victim_count"] == 2
    assert tracked2["vehicle_type"] == "HEAVY_VEHICLE"
