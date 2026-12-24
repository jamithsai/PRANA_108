"""Tests for canonical incident lifecycle timeline, hospital accept/decline auto-reroute, and eval Model Card metrics."""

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
    db_file = tmp_path / "test_lifecycle_fallback.db"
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
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_crash_incident(client: TestClient) -> dict:
    res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "HIGHWAY_HIGH_SPEED",
            "avpu": "P",
            "airway_ok": True,
            "heavy_bleeding": True,
            "helmet_on": True,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_lifecycle_auth_and_tracking_token_isolation(client: TestClient):
    inc = _create_crash_incident(client)
    inc_id = inc["id"]
    token = inc["tracking_token"]
    assert token

    # Unauthenticated without tracking_token -> 401
    r_unauth = client.get(f"/api/incidents/{inc_id}/lifecycle")
    assert r_unauth.status_code == 401

    # Public owner with valid tracking_token -> 200
    r_owner = client.get(f"/api/incidents/{inc_id}/lifecycle", params={"tracking_token": token})
    assert r_owner.status_code == 200, r_owner.text
    body = r_owner.json()
    assert body["incident_id"] == inc_id
    assert body["hospital_ack_status"] == "PENDING"
    assert any(ev["stage"] == "REPORTED" for ev in body["events"])

    # Admin -> 200
    admin_hdr = _login(client, "admin@prana108.in", "Prana108!Admin")
    assert client.get(f"/api/incidents/{inc_id}/lifecycle", headers=admin_hdr).status_code == 200

    # Cross-hospital ER account -> 403 if matched hospital is not AIIMS
    aiims_hdr = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    r_er = client.get(f"/api/incidents/{inc_id}/lifecycle", headers=aiims_hdr)
    if inc["matched_hospital_id"] == "hosp-aiims-bbsr":
        assert r_er.status_code == 200
    else:
        assert r_er.status_code == 403


def test_hospital_accept_and_decline_auto_reroute(client: TestClient):
    inc = _create_crash_incident(client)
    inc_id = inc["id"]
    original_hosp_id = inc["matched_hospital_id"]
    assert original_hosp_id is not None

    amb_hdr = _login(client, "dispatch@prana108.in", "Prana108!Amb")
    admin_hdr = _login(client, "admin@prana108.in", "Prana108!Admin")

    # 108 crew cannot accept/decline on behalf of hospital ER -> 403
    assert (
        client.post(
            f"/api/incidents/{inc_id}/hospital-response",
            headers=amb_hdr,
            json={"decision": "ACCEPT"},
        ).status_code
        == 403
    )

    # First test ACCEPT
    r_acc = client.post(
        f"/api/incidents/{inc_id}/hospital-response",
        headers=admin_hdr,
        json={"decision": "ACCEPT", "reason": "Trauma Bay 2 cleared"},
    )
    assert r_acc.status_code == 200, r_acc.text
    lc_acc = r_acc.json()
    assert lc_acc["hospital_ack_status"] == "ACCEPTED"
    assert any(ev["stage"] == "HOSPITAL_ACCEPTED" for ev in lc_acc["events"])

    # Duplicate ACCEPT by the same hospital must be rejected with 409 Conflict
    r_dup = client.post(
        f"/api/incidents/{inc_id}/hospital-response",
        headers=admin_hdr,
        json={"decision": "ACCEPT", "reason": "Duplicate click"},
    )
    assert r_dup.status_code == 409, r_dup.text

    # Now test DECLINE -> skips original hospital & auto-reroutes!
    r_dec = client.post(
        f"/api/incidents/{inc_id}/hospital-response",
        headers=admin_hdr,
        json={"decision": "DECLINE", "reason": "CT scanner down"},
    )
    assert r_dec.status_code == 200, r_dec.text
    lc_dec = r_dec.json()
    assert lc_dec["hospital_ack_status"] == "DECLINED_REROUTED"
    assert original_hosp_id in lc_dec["declined_hospital_ids"]
    assert lc_dec["matched_hospital_id"] is not None
    assert lc_dec["matched_hospital_id"] != original_hosp_id
    assert any(ev["stage"] == "HOSPITAL_DECLINED" for ev in lc_dec["events"])
    assert any(ev["stage"] == "REROUTED" for ev in lc_dec["events"])


def test_lifecycle_stage_transitions(client: TestClient):
    inc = _create_crash_incident(client)
    inc_id = inc["id"]
    admin_hdr = _login(client, "admin@prana108.in", "Prana108!Admin")
    amb_hdr = _login(client, "dispatch@prana108.in", "Prana108!Amb")

    for stage in ["ACKNOWLEDGED", "EN_ROUTE_TO_HOSPITAL", "ARRIVED", "HANDOVER", "CLOSED"]:
        r = client.post(
            f"/api/incidents/{inc_id}/lifecycle-stage",
            headers=admin_hdr,
            json={"stage": stage, "note": f"Transition to {stage}"},
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["current_status"] == stage
        assert any(ev["stage"] == stage for ev in data["events"])

    # Ambulance account without matching unit still allowed if user.unit_id is None, else 403
    me = client.get("/api/auth/me", headers=amb_hdr).json()
    r_amb = client.post(
        f"/api/incidents/{inc_id}/lifecycle-stage",
        headers=amb_hdr,
        json={"stage": "ACKNOWLEDGED"},
    )
    if me.get("unit_id") and me["unit_id"] != inc["assigned_ambulance_id"]:
        assert r_amb.status_code == 403
    else:
        assert r_amb.status_code == 200


def test_eval_includes_baseline_and_latency(client: TestClient):
    res = client.get("/api/eval")
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["model_version"] == "prana108-real-rf-v2.0"
    assert data["evaluated_windows"] == 1160

    baseline = data.get("baseline_comparison")
    assert baseline is not None
    assert baseline["evaluated_trials"] == 1160
    assert baseline["false_alarms"] == 114
    assert baseline["crash_f1"] < data["confusion_matrix"]["crash_f1"]

    latency = data.get("latency_ms")
    assert latency is not None
    assert 0 < latency["imu_median_ms"] < 50
    assert 0 < latency["audio_median_ms"] < 50
