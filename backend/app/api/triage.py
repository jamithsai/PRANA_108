"""Bystander DR-ABC / AVPU Triage, Legal Shield & e-DAR Router."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, get_optional_user, require_roles
from app.db.database import get_db
from app.db.models import Ambulance, Hospital, Incident
from app.schemas.contracts import (
    AVPUState,
    LanguageCode,
    TriageGuidanceOut,
    TriageUpdateRequest,
    WSEventType,
)
from app.services.fhir import build_fhir_mist_bundle
from app.services.triage import build_triage_guidance
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/incidents", tags=["triage"])


@router.post("/{incident_id}/triage", response_model=TriageGuidanceOut)
async def update_incident_triage(
    incident_id: str,
    payload: TriageUpdateRequest,
    request: Request,
    tracking_token: Optional[str] = Query(default=None),
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> TriageGuidanceOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    editing_scene_meta = (
        payload.victim_count is not None or payload.vehicle_type is not None
    )
    if editing_scene_meta:
        is_staff = user is not None and user.role in ("ambulance_108", "admin")
        is_owner = bool(
            tracking_token
            and inc.tracking_token
            and secrets.compare_digest(tracking_token, inc.tracking_token)
        )
        if not is_staff and not is_owner:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sign in as 108/Admin staff or provide the incident tracking_token to update victim_count or vehicle_type.",
            )
        if payload.victim_count is not None:
            inc.victim_count = payload.victim_count
        if payload.vehicle_type is not None:
            cleaned_vehicle = payload.vehicle_type.strip().upper()
            if cleaned_vehicle:
                inc.vehicle_type = cleaned_vehicle

    matched_hosp = db.get(Hospital, inc.matched_hospital_id) if inc.matched_hospital_id else None
    guidance = build_triage_guidance(
        incident=inc,
        avpu=payload.avpu,
        airway_ok=payload.airway_ok,
        heavy_bleeding=payload.heavy_bleeding,
        helmet_on=payload.helmet_on,
        lang=payload.lang,
        hospital=matched_hosp,
    )

    inc.avpu = payload.avpu.value
    inc.airway_ok = payload.airway_ok
    inc.heavy_bleeding = payload.heavy_bleeding
    inc.helmet_on = payload.helmet_on
    inc.lang = payload.lang.value
    inc.severity = guidance.computed_severity.value
    inc.triage_state = guidance.triage_state
    inc.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(inc)

    req_id = getattr(request.state, "request_id", None)
    await ws_manager.broadcast_event(
        WSEventType.TRIAGE_UPDATED, guidance, request_id=req_id
    )
    return guidance


@router.get("/{incident_id}/triage", response_model=TriageGuidanceOut)
def get_incident_triage(
    incident_id: str,
    lang: LanguageCode = Query(default=LanguageCode.EN),
    db: Session = Depends(get_db),
) -> TriageGuidanceOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    matched_hosp = db.get(Hospital, inc.matched_hospital_id) if inc.matched_hospital_id else None
    return build_triage_guidance(
        incident=inc,
        avpu=AVPUState(inc.avpu),
        airway_ok=inc.airway_ok,
        heavy_bleeding=inc.heavy_bleeding,
        helmet_on=inc.helmet_on,
        lang=lang,
        hospital=matched_hosp,
    )


@router.get("/{incident_id}/fhir-bundle")
def get_incident_fhir_bundle(
    incident_id: str,
    lang: LanguageCode = Query(default=LanguageCode.EN),
    user: AuthUser = Depends(require_roles("hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> JSONResponse:
    """Export HL7 FHIR R4 / ABDM MIST pre-arrival document bundle (hospital_er own-hospital or admin only)."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    if user.role == "hospital_er" and inc.matched_hospital_id != user.hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Hospital ER account '{user.hospital_id}' may only export FHIR bundles "
                f"for incidents routed to its own facility."
            ),
        )

    matched_hosp = db.get(Hospital, inc.matched_hospital_id) if inc.matched_hospital_id else None
    amb = db.get(Ambulance, inc.assigned_ambulance_id) if inc.assigned_ambulance_id else None
    guidance = build_triage_guidance(
        incident=inc,
        avpu=AVPUState(inc.avpu),
        airway_ok=inc.airway_ok,
        heavy_bleeding=inc.heavy_bleeding,
        helmet_on=inc.helmet_on,
        lang=lang,
        hospital=matched_hosp,
    )
    bundle = build_fhir_mist_bundle(
        incident=inc,
        hospital=matched_hosp,
        ambulance=amb,
        triage_guidance=guidance,
    )
    return JSONResponse(
        content=bundle,
        media_type="application/fhir+json",
        headers={
            "Content-Disposition": f'inline; filename="prana108-fhir-{inc.id}.json"'
        },
    )
