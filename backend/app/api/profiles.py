"""Emergency Medical ID & ICE Contacts Profile Router (Auth / Owner Scoped)."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, require_roles
from app.db.database import get_db
from app.db.models import MedicalProfile
from app.schemas.contracts import MedicalProfileIn, MedicalProfileOut

router = APIRouter(prefix="/api/profiles", tags=["profiles"])


@router.post("", response_model=MedicalProfileOut, status_code=status.HTTP_200_OK)
def upsert_medical_profile(
    payload: MedicalProfileIn,
    _user: AuthUser = Depends(require_roles("ambulance_108", "hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> MedicalProfileOut:
    """Create or update a Medical ID (server-side persistence restricted to authorized staff/admin;
    citizens store their Medical ID locally on-device until citizen OTP auth ships)."""
    now = datetime.now(timezone.utc)
    if payload.id and payload.id.strip():
        prof_id = payload.id.strip()
        existing = db.get(MedicalProfile, prof_id)
    else:
        prof_id = f"prof-{uuid.uuid4().hex[:12]}"
        existing = None

    flags_json = json.dumps(payload.surgical_red_flags)
    contacts_json = json.dumps([c.model_dump(mode="json") for c in payload.contacts])

    if existing is None:
        prof = MedicalProfile(
            id=prof_id,
            full_name=payload.full_name,
            age=payload.age,
            phone=payload.phone,
            blood_group=payload.blood_group.value,
            abha_id=payload.abha_id,
            surgical_red_flags_json=flags_json,
            allergies=payload.allergies,
            medications=payload.medications,
            medical_notes=payload.medical_notes,
            contacts_json=contacts_json,
            auto_alert_contacts=payload.auto_alert_contacts,
            created_at=now,
            updated_at=now,
        )
        db.add(prof)
    else:
        existing.full_name = payload.full_name
        existing.age = payload.age
        existing.phone = payload.phone
        existing.blood_group = payload.blood_group.value
        existing.abha_id = payload.abha_id
        existing.surgical_red_flags_json = flags_json
        existing.allergies = payload.allergies
        existing.medications = payload.medications
        existing.medical_notes = payload.medical_notes
        existing.contacts_json = contacts_json
        existing.auto_alert_contacts = payload.auto_alert_contacts
        existing.updated_at = now
        prof = existing

    db.commit()
    db.refresh(prof)
    return prof.to_schema()


@router.get("/{profile_id}", response_model=MedicalProfileOut)
def get_medical_profile(
    profile_id: str,
    _user: AuthUser = Depends(require_roles("ambulance_108", "hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> MedicalProfileOut:
    """Read a persisted Medical ID (strictly restricted to authenticated staff/admin)."""
    prof = db.get(MedicalProfile, profile_id)
    if prof is None:
        raise HTTPException(status_code=404, detail=f"Medical profile '{profile_id}' not found")
    return prof.to_schema()
