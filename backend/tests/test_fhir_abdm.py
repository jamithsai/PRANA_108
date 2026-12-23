"""Phase 3 tests: HL7 FHIR R4 / ABDM MIST bundle export & strict hospital_er scoping."""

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
    db_file = tmp_path / "test_fhir.db"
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


def test_fhir_bundle_export_rbac_and_structure(client: TestClient):
    create_res = client.post(
        "/api/incidents",
        json={
            "lat": 20.2038,
            "lng": 85.7292,
            "severity": "CRITICAL",
            "mechanism": "TWO_WHEELER_COLLISION",
            "avpu": "P",
            "airway_ok": True,
            "heavy_bleeding": True,
            "helmet_on": True,
            "blood_group": "O-",
            "abha_id": "91-5555-6666-7777",
            "pre_op_red_flags": ["ON_BLOOD_THINNERS", "DRUG_ALLERGY"],
        },
    )
    assert create_res.status_code == 201, create_res.text
    inc = create_res.json()
    inc_id = inc["id"]
    matched_hosp_id = inc["matched_hospital_id"]
    assert matched_hosp_id is not None

    # Public unauthenticated -> 401
    assert client.get(f"/api/incidents/{inc_id}/fhir-bundle").status_code == 401

    # Ambulance 108 -> 403
    amb_hdrs = _login(client, "dispatch@prana108.in", "Prana108!Amb")
    assert (
        client.get(f"/api/incidents/{inc_id}/fhir-bundle", headers=amb_hdrs).status_code
        == 403
    )

    # Wrong hospital ER -> 403
    aiims_hdrs = _login(client, "er.aiims@prana108.in", "Prana108!Aiims")
    scb_hdrs = _login(client, "er.scb@prana108.in", "Prana108!Scb")
    wrong_hdrs = scb_hdrs if matched_hosp_id == "hosp-aiims-bbsr" else aiims_hdrs
    assert (
        client.get(f"/api/incidents/{inc_id}/fhir-bundle", headers=wrong_hdrs).status_code
        == 403
    )

    # Admin (and matched hospital if AIIMS/SCB) -> 200 valid FHIR R4 Bundle
    admin_hdrs = _login(client, "admin@prana108.in", "Prana108!Admin")
    ok_res = client.get(f"/api/incidents/{inc_id}/fhir-bundle", headers=admin_hdrs)
    assert ok_res.status_code == 200, ok_res.text
    assert ok_res.headers["content-type"].startswith("application/fhir+json")
    bundle = ok_res.json()
    assert bundle["resourceType"] == "Bundle"
    assert bundle["type"] == "document"

    resource_types = {e["resource"]["resourceType"] for e in bundle["entry"]}
    assert {
        "Composition",
        "Patient",
        "Encounter",
        "Organization",
        "Location",
        "Observation",
        "Flag",
    }.issubset(resource_types)

    pat = next(e["resource"] for e in bundle["entry"] if e["resource"]["resourceType"] == "Patient")
    assert any(i.get("value") == "91-5555-6666-7777" for i in pat["identifier"])
    flags = [e["resource"]["code"]["text"] for e in bundle["entry"] if e["resource"]["resourceType"] == "Flag"]
    assert any("Blood Thinners" in f for f in flags)

    # Also verify exact matched hospital_er account succeeds when routed to AIIMS or SCB
    if matched_hosp_id in ("hosp-aiims-bbsr", "hosp-scb-cuttack"):
        matched_hdrs = aiims_hdrs if matched_hosp_id == "hosp-aiims-bbsr" else scb_hdrs
        hosp_res = client.get(
            f"/api/incidents/{inc_id}/fhir-bundle", headers=matched_hdrs
        )
        assert hosp_res.status_code == 200
