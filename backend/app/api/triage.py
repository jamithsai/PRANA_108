"""Bystander DR-ABC / AVPU Triage, Legal Shield & e-DAR Router."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import Hospital, Incident
from app.schemas.contracts import (
    AVPUState,
    LanguageCode,
    TriageGuidanceOut,
    TriageUpdateRequest,
    WSEventType,
)
from app.services.triage import build_triage_guidance
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/incidents", tags=["triage"])


@router.post("/{incident_id}/triage", response_model=TriageGuidanceOut)
async def update_incident_triage(
    incident_id: str,
    payload: TriageUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TriageGuidanceOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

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
