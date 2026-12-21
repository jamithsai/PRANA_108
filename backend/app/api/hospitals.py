"""Hospitals & Live ER Readiness Router."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, require_roles
from app.db.database import get_db
from app.db.models import Hospital
from app.schemas.contracts import (
    HospitalOut,
    HospitalReadinessResponse,
    HospitalReadinessUpdate,
    WSEventType,
)
from app.services.routing import reroute_incidents_for_hospital
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/hospitals", tags=["hospitals"])


def _req_id(request: Request) -> Optional[str]:
    return getattr(request.state, "request_id", None)


@router.get("", response_model=list[HospitalOut])
def list_hospitals(
    corridor: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> list[HospitalOut]:
    query = db.query(Hospital)
    if corridor:
        query = query.filter(Hospital.corridor == corridor)
    rows = query.order_by(Hospital.trauma_level.desc(), Hospital.name.asc()).all()
    # Order Level 1 -> Level 2 -> Level 3 -> PHC/CHC (0)
    rows_sorted = sorted(rows, key=lambda h: (h.trauma_level if h.trauma_level > 0 else 99, h.name))
    return [h.to_schema() for h in rows_sorted]


@router.get("/{hospital_id}", response_model=HospitalOut)
def get_hospital(hospital_id: str, db: Session = Depends(get_db)) -> HospitalOut:
    hosp = db.get(Hospital, hospital_id)
    if hosp is None:
        raise HTTPException(status_code=404, detail=f"Hospital '{hospital_id}' not found")
    return hosp.to_schema()


@router.patch("/{hospital_id}/readiness", response_model=HospitalReadinessResponse)
async def update_hospital_readiness(
    hospital_id: str,
    payload: HospitalReadinessUpdate,
    request: Request,
    user: AuthUser = Depends(require_roles("hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> HospitalReadinessResponse:
    if user.role == "hospital_er" and user.hospital_id != hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Hospital ER account is scoped to '{user.hospital_id}' and cannot "
                f"modify '{hospital_id}'."
            ),
        )
    hosp = db.get(Hospital, hospital_id)
    if hosp is None:
        raise HTTPException(status_code=404, detail=f"Hospital '{hospital_id}' not found")

    updates = payload.model_dump(exclude_unset=True)
    for field, val in updates.items():
        setattr(hosp, field, val)
    hosp.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(hosp)

    hosp_out = hosp.to_schema()
    req_id = _req_id(request)
    await ws_manager.broadcast_event(
        WSEventType.HOSPITAL_CAPACITY_CHANGED, hosp_out, request_id=req_id
    )

    rerouted = reroute_incidents_for_hospital(db, hosp)
    for dispatch_out in rerouted:
        await ws_manager.broadcast_event(
            WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
        )

    return HospitalReadinessResponse(hospital=hosp_out, rerouted_dispatches=rerouted)
