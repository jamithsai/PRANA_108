"""Phase 4 tests: Predictive Green Corridor Signal Preemption & strict ambulance_108/admin RBAC."""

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
    db_file = tmp_path / "test_green_corridor.db"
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


def test_green_corridor_rbac_and_wave_progression(client: TestClient):
    create_res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "HIGHWAY_HIGH_SPEED",
        },
    )
    assert create_res.status_code == 201, create_res.text
    inc = create_res.json()
    inc_id = inc["id"]
    amb_id = inc["assigned_ambulance_id"]

    # Public unauthenticated -> 401
    assert client.get(f"/api/ambulances/green-corridor/{inc_id}").status_code == 401
    assert (
        client.post(
            f"/api/ambulances/green-corridor/{inc_id}/override",
            json={"enabled": True},
        ).status_code
        == 401
    )

    # Hospital ER -> 403 (strictly ambulance_108 + admin only!)
    er_hdrs = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    assert (
        client.get(f"/api/ambulances/green-corridor/{inc_id}", headers=er_hdrs).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/ambulances/green-corridor/{inc_id}/override",
            json={"enabled": True},
            headers=er_hdrs,
        ).status_code
        == 403
    )

    # Ambulance 108 -> 200 OK with corridor signals
    amb_hdrs = _login(client, "dispatch@prana108.in", "Prana108!Amb")
    plan_res = client.get(f"/api/ambulances/green-corridor/{inc_id}", headers=amb_hdrs)
    assert plan_res.status_code == 200, plan_res.text
    plan = plan_res.json()
    assert plan["incident_id"] == inc_id
    assert plan["corridor"] == "odisha-nh16"
    assert plan["total_signals"] >= 1
    assert plan["wave_active"] is True
    assert plan["simulated_wave"] is True
    assert plan["green_locked_count"] >= 1
    assert plan["estimated_time_saved_sec"] > 0

    # Manual Green Wave override toggle -> 200 OK
    on_res = client.post(
        f"/api/ambulances/green-corridor/{inc_id}/override",
        json={"enabled": True},
        headers=amb_hdrs,
    )
    assert on_res.status_code == 200, on_res.text
    assert on_res.json()["manual_override"] is True

    # Release override -> 200 OK
    off_res = client.post(
        f"/api/ambulances/green-corridor/{inc_id}/override",
        json={"enabled": False},
        headers=amb_hdrs,
    )
    assert off_res.status_code == 200, off_res.text
    assert off_res.json()["manual_override"] is False

    # Advance ambulance and verify cleared / progress updates cleanly
    if amb_id:
        step_res = client.post(
            f"/api/ambulances/{amb_id}/step",
            json={"advance_step_pct": 60},
            headers=amb_hdrs,
        )
        assert step_res.status_code == 200, step_res.text
        after = client.get(f"/api/ambulances/green-corridor/{inc_id}", headers=amb_hdrs).json()
        assert after["ambulance_progress_pct"] >= 60.0

    # Admin -> 200 OK on Hyderabad corridor incident too
    hyd_res = client.post(
        "/api/incidents",
        json={
            "lat": 17.3282,
            "lng": 78.6041,
            "severity": "URGENT",
            "mechanism": "TWO_WHEELER_COLLISION",
        },
    )
    assert hyd_res.status_code == 201, hyd_res.text
    hyd_id = hyd_res.json()["id"]
    admin_hdrs = _login(client, "admin@prana108.in", "Prana108!Admin")
    hyd_plan = client.get(f"/api/ambulances/green-corridor/{hyd_id}", headers=admin_hdrs)
    assert hyd_plan.status_code == 200, hyd_plan.text
    data = hyd_plan.json()
    assert data["corridor"] == "hyderabad-nh65"
    assert "HTP" in data["control_desk"] or "Hyderabad" in data["control_desk"] or "Rachakonda" in data["control_desk"]
    assert data["total_signals"] >= 1
