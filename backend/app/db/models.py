"""SQLAlchemy 2.0 ORM models for Hospitals, Incidents, Ambulances, and Medical Profiles."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base
from app.schemas.contracts import (
    AVPUState,
    AmbulanceOut,
    AmbulanceStatus,
    BloodGroup,
    ContactAlertOut,
    EmergencyContactOut,
    FacilityType,
    GeoJSONLineString,
    HospitalOut,
    IncidentOut,
    IncidentStatus,
    MedicalProfileOut,
    Severity,
)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_tz(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _safe_blood_group(value: Optional[str]) -> BloodGroup:
    if not value:
        return BloodGroup.UNKNOWN
    try:
        return BloodGroup(value)
    except ValueError:
        return BloodGroup.UNKNOWN


class Hospital(Base):
    __tablename__ = "hospitals"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    corridor: Mapped[str] = mapped_column(String(32), nullable=False, default="odisha-nh16", index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    facility_type: Mapped[str] = mapped_column(String(40), nullable=False)
    corridor_zone: Mapped[str] = mapped_column(String(80), nullable=False)
    address: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False, default="108")
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    trauma_level: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    has_ct: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_blood_bank: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_neuro: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    icu_beds_free: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ot_ready: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pm_rahat_empanelled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gjay_empanelled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)

    def to_schema(self) -> HospitalOut:
        return HospitalOut(
            corridor=self.corridor or "odisha-nh16",
            id=self.id,
            name=self.name,
            facility_type=FacilityType(self.facility_type),
            corridor_zone=self.corridor_zone,
            address=self.address,
            phone=self.phone,
            lat=self.lat,
            lng=self.lng,
            trauma_level=self.trauma_level,  # type: ignore[arg-type]
            has_ct=self.has_ct,
            has_blood_bank=self.has_blood_bank,
            has_neuro=self.has_neuro,
            icu_beds_free=self.icu_beds_free,
            ot_ready=self.ot_ready,
            pm_rahat_empanelled=self.pm_rahat_empanelled,
            gjay_empanelled=self.gjay_empanelled,
            updated_at=_ensure_tz(self.updated_at) or _utc_now(),
        )


class MedicalProfile(Base):
    __tablename__ = "medical_profiles"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    age: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    blood_group: Mapped[str] = mapped_column(String(16), nullable=False, default=BloodGroup.UNKNOWN.value)
    abha_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    surgical_red_flags_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    allergies: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    medications: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    medical_notes: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    contacts_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    auto_alert_contacts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)

    def to_schema(self) -> MedicalProfileOut:
        flags = json.loads(self.surgical_red_flags_json) if self.surgical_red_flags_json else []
        raw_contacts = json.loads(self.contacts_json) if self.contacts_json else []
        contacts = [EmergencyContactOut.model_validate(c) for c in raw_contacts]
        return MedicalProfileOut(
            id=self.id,
            full_name=self.full_name,
            age=self.age,
            phone=self.phone,
            blood_group=_safe_blood_group(self.blood_group),
            abha_id=self.abha_id,
            surgical_red_flags=flags,
            allergies=self.allergies,
            medications=self.medications,
            medical_notes=self.medical_notes,
            contacts=contacts,
            auto_alert_contacts=self.auto_alert_contacts,
            created_at=_ensure_tz(self.created_at) or _utc_now(),
            updated_at=_ensure_tz(self.updated_at) or _utc_now(),
        )


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    corridor: Mapped[str] = mapped_column(String(32), nullable=False, default="odisha-nh16", index=True)
    tracking_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default=Severity.CRITICAL.value)
    mechanism: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default=IncidentStatus.ACTIVE.value)
    triage_state: Mapped[str] = mapped_column(String(120), nullable=False, default="INITIAL")

    matched_hospital_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True
    )
    nearest_hospital_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True
    )
    referral_trap_avoided: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    offline_packet_b64: Mapped[str] = mapped_column(String(200), nullable=False)

    crash_probability: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    imu_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    audio_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    pothole_rejected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    failure_flags_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")

    assigned_ambulance_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    matched_hospital_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    nearest_hospital_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    recommended_eta_minutes: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    nearest_eta_minutes: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    referral_trap_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recommended_route_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    nearest_route_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    avpu: Mapped[str] = mapped_column(String(4), nullable=False, default=AVPUState.V.value)
    airway_ok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    heavy_bleeding: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    helmet_on: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    lang: Mapped[str] = mapped_column(String(8), nullable=False, default="en")

    # v3 medical, multi-victim & ICE contact fields
    victim_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    vehicle_type: Mapped[str] = mapped_column(String(40), nullable=False, default="TWO_WHEELER")
    blood_group: Mapped[str] = mapped_column(String(16), nullable=False, default=BloodGroup.UNKNOWN.value)
    pre_op_red_flags_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    abha_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    medical_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    contact_alerts_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)
    cancel_deadline_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    def to_schema(self) -> IncidentOut:
        flags = json.loads(self.failure_flags_json) if self.failure_flags_json else []
        pre_op_flags = json.loads(self.pre_op_red_flags_json) if self.pre_op_red_flags_json else []
        raw_alerts = json.loads(self.contact_alerts_json) if self.contact_alerts_json else []
        contact_alerts = [ContactAlertOut.model_validate(a) for a in raw_alerts]
        rec_route = (
            GeoJSONLineString.model_validate_json(self.recommended_route_json)
            if self.recommended_route_json
            else None
        )
        near_route = (
            GeoJSONLineString.model_validate_json(self.nearest_route_json)
            if self.nearest_route_json
            else None
        )
        return IncidentOut(
            corridor=self.corridor or "odisha-nh16",
            id=self.id,
            tracking_token=self.tracking_token,
            lat=self.lat,
            lng=self.lng,
            severity=Severity(self.severity),
            mechanism=self.mechanism,
            status=IncidentStatus(self.status),
            triage_state=self.triage_state,
            matched_hospital_id=self.matched_hospital_id,
            nearest_hospital_id=self.nearest_hospital_id,
            referral_trap_avoided=self.referral_trap_avoided,
            offline_packet_b64=self.offline_packet_b64,
            crash_probability=self.crash_probability,
            imu_score=self.imu_score,
            audio_score=self.audio_score,
            pothole_rejected=self.pothole_rejected,
            failure_flags=flags,
            assigned_ambulance_id=self.assigned_ambulance_id,
            matched_hospital_name=self.matched_hospital_name,
            nearest_hospital_name=self.nearest_hospital_name,
            recommended_eta_minutes=self.recommended_eta_minutes,
            nearest_eta_minutes=self.nearest_eta_minutes,
            referral_trap_reason=self.referral_trap_reason,
            recommended_route_geojson=rec_route,
            nearest_route_geojson=near_route,
            avpu=AVPUState(self.avpu),
            airway_ok=self.airway_ok,
            heavy_bleeding=self.heavy_bleeding,
            helmet_on=self.helmet_on,
            victim_count=self.victim_count,
            vehicle_type=self.vehicle_type,
            blood_group=_safe_blood_group(self.blood_group),
            pre_op_red_flags=pre_op_flags,
            abha_id=self.abha_id,
            medical_summary=self.medical_summary,
            contact_alerts_sent=contact_alerts,
            created_at=_ensure_tz(self.created_at) or _utc_now(),
            updated_at=_ensure_tz(self.updated_at) or _utc_now(),
            cancel_deadline_at=_ensure_tz(self.cancel_deadline_at),
        )


class Ambulance(Base):
    __tablename__ = "ambulances"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    corridor: Mapped[str] = mapped_column(String(32), nullable=False, default="odisha-nh16", index=True)
    callsign: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    vehicle_type: Mapped[str] = mapped_column(String(16), nullable=False, default="ALS")
    base_station: Mapped[str] = mapped_column(String(120), nullable=False)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default=AmbulanceStatus.AVAILABLE.value)
    assigned_incident_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    target_hospital_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    route_geojson_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    eta_minutes: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    progress_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)

    def to_schema(self) -> AmbulanceOut:
        route = (
            GeoJSONLineString.model_validate_json(self.route_geojson_json)
            if self.route_geojson_json
            else None
        )
        return AmbulanceOut(
            corridor=self.corridor or "odisha-nh16",
            id=self.id,
            callsign=self.callsign,
            vehicle_type=self.vehicle_type,  # type: ignore[arg-type]
            base_station=self.base_station,
            lat=self.lat,
            lng=self.lng,
            status=AmbulanceStatus(self.status),
            assigned_incident_id=self.assigned_incident_id,
            target_hospital_id=self.target_hospital_id,
            route_geojson=route,
            eta_minutes=self.eta_minutes,
            progress_pct=self.progress_pct,
            updated_at=_ensure_tz(self.updated_at) or _utc_now(),
        )


# Explicit aliases matching v3 naming conventions
IncidentModel = Incident
MedicalProfileModel = MedicalProfile
HospitalModel = Hospital
AmbulanceModel = Ambulance


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(160), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)  # ambulance_108 | hospital_er | admin
    hospital_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True
    )
    unit_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("ambulances.id", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_now)


UserModel = User
