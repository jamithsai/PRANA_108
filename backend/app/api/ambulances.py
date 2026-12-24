"""108 Ambulances & Live Route Progression Router."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, require_roles
from app.db.database import get_db
from app.db.models import Ambulance, Incident
from app.schemas.contracts import AmbulanceLocationStepRequest, AmbulanceOut, WSEventType
from app.services.green_corridor import (
    GreenCorridorOverrideRequest,
    GreenCorridorPlanOut,
    build_green_corridor_plan,
    set_green_corridor_override,
)
from app.services.routing import advance_ambulance_step
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/ambulances", tags=["ambulances"])


@router.get("", response_model=list[AmbulanceOut])
def list_ambulances(
    corridor: Optional[str] = Query(default=None),
    _user: AuthUser = Depends(require_roles("ambulance_108", "hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> list[AmbulanceOut]:
    query = db.query(Ambulance)
    if corridor:
        query = query.filter(Ambulance.corridor == corridor)
    rows = query.order_by(Ambulance.callsign.asc()).all()
    return [a.to_schema() for a in rows]


@router.get("/green-corridor/{incident_id}", response_model=GreenCorridorPlanOut)
def get_green_corridor_plan(
    incident_id: str,
    _user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> GreenCorridorPlanOut:
    """Return predictive traffic-signal preemption plan strictly for 108 crew & admin."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    amb = db.get(Ambulance, inc.assigned_ambulance_id) if inc.assigned_ambulance_id else None
    return build_green_corridor_plan(inc, amb)


@router.post("/green-corridor/{incident_id}/override", response_model=GreenCorridorPlanOut)
def toggle_green_corridor_override(
    incident_id: str,
    payload: GreenCorridorOverrideRequest,
    _user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> GreenCorridorPlanOut:
    """Activate or release simulated Green Wave signal lock strictly for 108 crew & admin."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    set_green_corridor_override(incident_id, payload.enabled)
    amb = db.get(Ambulance, inc.assigned_ambulance_id) if inc.assigned_ambulance_id else None
    return build_green_corridor_plan(inc, amb)


@router.post("/{ambulance_id}/step", response_model=AmbulanceOut)
async def step_ambulance(
    ambulance_id: str,
    request: Request,
    payload: Optional[AmbulanceLocationStepRequest] = Body(default=None),
    user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> AmbulanceOut:
    amb = db.get(Ambulance, ambulance_id)
    if amb is None:
        raise HTTPException(status_code=404, detail=f"Ambulance '{ambulance_id}' not found")
    if user.role == "ambulance_108" and user.unit_id and user.unit_id != ambulance_id:
        raise HTTPException(
            status_code=403,
            detail=f"Unit '{user.unit_id}' may only advance its own assigned ambulance.",
        )

    req = payload or AmbulanceLocationStepRequest()
    amb_out = advance_ambulance_step(
        db=db,
        amb=amb,
        explicit_lat=req.lat,
        explicit_lng=req.lng,
        advance_step_pct=req.advance_step_pct,
    )

    req_id = getattr(request.state, "request_id", None)
    await ws_manager.broadcast_event(
        WSEventType.AMBULANCE_LOCATION, amb_out, request_id=req_id
    )
    return amb_out
