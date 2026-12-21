"""108 Ambulances & Live Route Progression Router."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, require_roles
from app.db.database import get_db
from app.db.models import Ambulance
from app.schemas.contracts import AmbulanceLocationStepRequest, AmbulanceOut, WSEventType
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


@router.post("/{ambulance_id}/step", response_model=AmbulanceOut)
async def step_ambulance(
    ambulance_id: str,
    request: Request,
    payload: Optional[AmbulanceLocationStepRequest] = Body(default=None),
    _user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> AmbulanceOut:
    amb = db.get(Ambulance, ambulance_id)
    if amb is None:
        raise HTTPException(status_code=404, detail=f"Ambulance '{ambulance_id}' not found")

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
