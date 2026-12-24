"""Incidents & Telemetry Crash Verification Router."""

from __future__ import annotations

import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Optional, Sequence

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.auth import AuthUser, get_optional_user, require_roles
from app.core.config import get_settings
from app.core.state_store import state_store
from app.db.database import get_db
from app.db.models import Ambulance, Hospital, Incident, MedicalProfile
from app.db.seed import seed_database
from app.ml.crash_audio import (
    AcousticCrashDetector,
    AudioFeatures,
    extract_audio_features_from_wav_base64,
    fuse_multimodal_crash,
    infer_default_mfcc,
)
from app.ml.crash_imu import (
    IMUCrashClassifier,
    IMUFeatures,
    extract_imu_features_from_window,
)
from app.schemas.contracts import (
    AVPUState,
    AudioFeaturesInput,
    BloodGroup,
    ContactAlertOut,
    CrashAssessmentResponse,
    CrashClassification,
    DispatchAssignmentOut,
    EmergencyContactIn,
    EmergencyContactOut,
    HospitalResponseRequest,
    IMUKinematicsFeatures,
    IncidentCreate,
    IncidentDetailOut,
    IncidentLifecycleOut,
    IncidentOut,
    IncidentStatus,
    LanguageCode,
    LifecycleEventOut,
    LifecycleStageRequest,
    MedicalProfileIn,
    MedicalProfileOut,
    NotifyContactsRequest,
    NotifyContactsResponse,
    OfflineSOSPacket,
    PublicIncidentTrackOut,
    SafetyCheckMissedRequest,
    SafetyCheckStepRequest,
    SafetyCheckStepResponse,
    Severity,
    TelemetryIngestRequest,
    WSEventType,
)
from app.services.offline_packet import encode_offline_packet
from app.services.routing import assign_ambulance_and_route, detect_corridor, rank_hospitals_for_incident
from app.services.triage import build_triage_guidance
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/incidents", tags=["incidents"])


@lru_cache(maxsize=1)
def get_imu_classifier() -> IMUCrashClassifier:
    return IMUCrashClassifier(seed=42)


@lru_cache(maxsize=1)
def get_audio_detector() -> AcousticCrashDetector:
    return AcousticCrashDetector(seed=42)


def _req_id(request: Request) -> Optional[str]:
    return getattr(request.state, "request_id", None)


def _audio_input_to_features(audio_in: AudioFeaturesInput) -> AudioFeatures:
    if audio_in.wav_base64:
        return extract_audio_features_from_wav_base64(
            audio_in.wav_base64,
            ambient_rain_noise=audio_in.ambient_rain_noise,
        )
    if audio_in.mfcc_summary and len(audio_in.mfcc_summary) >= 3:
        m1, m2, m3 = (
            float(audio_in.mfcc_summary[0]),
            float(audio_in.mfcc_summary[1]),
            float(audio_in.mfcc_summary[2]),
        )
    else:
        m1, m2, m3 = infer_default_mfcc(
            audio_in.rms_energy,
            audio_in.high_freq_burst_ratio,
            audio_in.low_freq_thud_ratio,
        )
    return AudioFeatures(
        rms_energy=audio_in.rms_energy,
        peak_db=audio_in.peak_db,
        zero_crossing_rate=audio_in.zero_crossing_rate,
        spectral_centroid_hz=audio_in.spectral_centroid_hz,
        high_freq_burst_ratio=audio_in.high_freq_burst_ratio,
        low_freq_thud_ratio=audio_in.low_freq_thud_ratio,
        mfcc_1=m1,
        mfcc_2=m2,
        mfcc_3=m3,
        ambient_rain_noise=audio_in.ambient_rain_noise,
    )


def _summarize_medical_profile(
    profile: Optional[MedicalProfileIn | MedicalProfileOut],
    explicit_summary: Optional[str] = None,
) -> Optional[str]:
    parts: list[str] = []
    if explicit_summary and explicit_summary.strip():
        parts.append(explicit_summary.strip())
    if profile is not None:
        if profile.full_name:
            age_txt = f", {profile.age}y" if profile.age is not None else ""
            parts.append(f"Patient: {profile.full_name}{age_txt}")
        if profile.allergies.strip():
            parts.append(f"Allergies: {profile.allergies.strip()}")
        if profile.medications.strip():
            parts.append(f"Meds: {profile.medications.strip()}")
        if profile.medical_notes.strip():
            parts.append(f"Notes: {profile.medical_notes.strip()}")
    return " | ".join(parts) if parts else None


def _build_contact_alerts(
    incident: Incident,
    contacts: Sequence[EmergencyContactIn | EmergencyContactOut],
    channel: str = "SMS_GATEWAY",
) -> list[ContactAlertOut]:
    now = datetime.now(timezone.utc)
    hosp_name = incident.matched_hospital_name or "Matched Trauma Hospital"
    maps_url = f"https://maps.google.com/?q={incident.lat:.5f},{incident.lng:.5f}"
    alerts: list[ContactAlertOut] = []
    for c in contacts:
        preview = (
            f"PRANA-108 SOS ALERT ({c.relation}): {incident.severity} incident at {maps_url}. "
            f"108 ambulance routing to {hosp_name} (Ref {incident.id})."
        )
        alerts.append(
            ContactAlertOut(
                contact_name=c.name,
                relation=c.relation,
                phone=c.phone,
                channel=channel,  # type: ignore[arg-type]
                status="ALERTED",
                message_preview=preview,
                sent_at=now,
            )
        )
    return alerts


def create_and_dispatch_incident(
    db: Session,
    *,
    lat: float,
    lng: float,
    severity: Severity,
    mechanism: str,
    crash_probability: float,
    imu_score: float,
    audio_score: float,
    pothole_rejected: bool,
    failure_flags: list[str],
    avpu: AVPUState,
    airway_ok: bool,
    heavy_bleeding: bool,
    helmet_on: bool,
    lang: LanguageCode,
    peak_g: float = 6.5,
    victim_count: int = 1,
    vehicle_type: str = "TWO_WHEELER",
    blood_group: BloodGroup = BloodGroup.UNKNOWN,
    pre_op_red_flags: Optional[list[str]] = None,
    abha_id: Optional[str] = None,
    medical_summary: Optional[str] = None,
    medical_profile: Optional[MedicalProfileIn | MedicalProfileOut] = None,
    triage_state_override: Optional[str] = None,
) -> tuple[Incident, DispatchAssignmentOut]:
    """Persist a new incident with its <160B v2 offline SOS packet and run anti-referral routing."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    inc_id = f"inc-{uuid.uuid4().hex[:10]}"
    tracking_token = f"trk-{secrets.token_urlsafe(12)}"

    from app.schemas.contracts import IncidentMechanism

    try:
        mech_enum = IncidentMechanism(mechanism)
    except ValueError:
        mech_enum = IncidentMechanism.UNKNOWN

    eff_bg = blood_group
    eff_flags = list(pre_op_red_flags or [])
    eff_abha = abha_id
    if medical_profile is not None:
        if eff_bg == BloodGroup.UNKNOWN:
            eff_bg = medical_profile.blood_group
        for flag in medical_profile.surgical_red_flags:
            if flag not in eff_flags:
                eff_flags.append(flag)
        if not eff_abha and medical_profile.abha_id:
            eff_abha = medical_profile.abha_id

    eff_summary = _summarize_medical_profile(medical_profile, explicit_summary=medical_summary)

    packet_res = encode_offline_packet(
        OfflineSOSPacket(
            version=2,
            lat=lat,
            lng=lng,
            severity=severity,
            mechanism=mech_enum,
            avpu=avpu,
            airway_ok=airway_ok,
            heavy_bleeding=heavy_bleeding,
            helmet_on=helmet_on,
            peak_g=peak_g,
            blood_group=eff_bg,
            medical_flags=eff_flags,
            multi_victim=(victim_count >= 2),
        )
    )

    incident = Incident(
        id=inc_id,
        corridor=detect_corridor(lat, lng),
        tracking_token=tracking_token,
        lat=lat,
        lng=lng,
        severity=severity.value,
        mechanism=mech_enum.value,
        status=IncidentStatus.ACTIVE.value,
        triage_state=triage_state_override or f"AVPU:{avpu.value}",
        offline_packet_b64=packet_res.packet_b64,
        crash_probability=crash_probability,
        imu_score=imu_score,
        audio_score=audio_score,
        pothole_rejected=pothole_rejected,
        failure_flags_json=json.dumps(failure_flags),
        avpu=avpu.value,
        airway_ok=airway_ok,
        heavy_bleeding=heavy_bleeding,
        helmet_on=helmet_on,
        lang=lang.value,
        victim_count=victim_count,
        vehicle_type=vehicle_type,
        blood_group=eff_bg.value,
        pre_op_red_flags_json=json.dumps(eff_flags),
        abha_id=eff_abha,
        medical_summary=eff_summary,
        contact_alerts_json="[]",
        created_at=now,
        updated_at=now,
        cancel_deadline_at=now + timedelta(seconds=settings.cancel_countdown_seconds),
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)

    dispatch_out = assign_ambulance_and_route(db, incident, use_live_osrm=False, rerouted=False)
    db.refresh(incident)

    if (
        medical_profile is not None
        and medical_profile.auto_alert_contacts
        and medical_profile.contacts
    ):
        alerts = _build_contact_alerts(incident, medical_profile.contacts)
        incident.contact_alerts_json = json.dumps([a.model_dump(mode="json") for a in alerts])
        incident.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(incident)

    return incident, dispatch_out


@router.post("/telemetry", response_model=CrashAssessmentResponse)
async def ingest_telemetry(
    payload: TelemetryIngestRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> CrashAssessmentResponse:
    """Verify multi-modal IMU + Audio telemetry; reject potholes and dispatch real crashes."""
    if payload.imu_features is not None:
        kf = payload.imu_features
        imu_feats = IMUFeatures(
            peak_g=kf.peak_g,
            jerk_max=kf.jerk_max,
            delta_v=kf.delta_v,
            post_impact_stillness=kf.post_impact_stillness,
            pitch_roll_delta=kf.pitch_roll_delta,
            vertical_impulse_ratio=kf.vertical_impulse_ratio,
            duration_ms=kf.duration_ms,
        )
    elif payload.imu_samples and len(payload.imu_samples) >= 5:
        imu_feats = extract_imu_features_from_window(
            ax=[s.ax for s in payload.imu_samples],
            ay=[s.ay for s in payload.imu_samples],
            az=[s.az for s in payload.imu_samples],
            gx=[s.gx for s in payload.imu_samples],
            gy=[s.gy for s in payload.imu_samples],
            gz=[s.gz for s in payload.imu_samples],
            t_ms=[s.t_ms for s in payload.imu_samples],
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either imu_features or at least 5 imu_samples.",
        )

    imu_clf = get_imu_classifier()
    imu_res = imu_clf.predict_features(
        imu_feats, device_mount_loose=payload.device_mount_loose
    )

    audio_res = None
    if payload.audio_features is not None:
        aud_feats = _audio_input_to_features(payload.audio_features)
        audio_res = get_audio_detector().predict_features(aud_feats)

    assessment = fuse_multimodal_crash(
        imu_result=imu_res,
        audio_result=audio_res,
        network_dead_zone=payload.network_dead_zone,
    )

    kinematics_out = IMUKinematicsFeatures(
        peak_g=min(50.0, imu_feats.peak_g),
        jerk_max=imu_feats.jerk_max,
        delta_v=imu_feats.delta_v,
        post_impact_stillness=imu_feats.post_impact_stillness,
        pitch_roll_delta=min(180.0, imu_feats.pitch_roll_delta),
        vertical_impulse_ratio=imu_feats.vertical_impulse_ratio,
        duration_ms=max(10.0, min(30000.0, imu_feats.duration_ms)),
    )

    created_inc_out: Optional[IncidentOut] = None
    if assessment.is_crash and payload.auto_create_incident:
        if assessment.crash_probability >= 0.80 or imu_feats.peak_g >= 6.0:
            sev = Severity.CRITICAL
        elif assessment.crash_probability >= 0.65:
            sev = Severity.URGENT
        else:
            sev = Severity.MODERATE

        inc, dispatch_out = create_and_dispatch_incident(
            db,
            lat=payload.lat,
            lng=payload.lng,
            severity=sev,
            mechanism=payload.mechanism_hint.value,
            crash_probability=assessment.crash_probability,
            imu_score=assessment.imu_score,
            audio_score=assessment.audio_score,
            pothole_rejected=False,
            failure_flags=assessment.failure_flags,
            avpu=AVPUState.V,
            airway_ok=True,
            heavy_bleeding=False,
            helmet_on=True,
            lang=payload.lang,
            peak_g=min(50.0, imu_feats.peak_g),
            victim_count=payload.victim_count,
            vehicle_type=payload.vehicle_type,
            medical_profile=payload.medical_profile,
        )
        created_inc_out = inc.to_schema()
        req_id = _req_id(request)
        await ws_manager.broadcast_event(
            WSEventType.INCIDENT_CREATED, created_inc_out, request_id=req_id
        )
        await ws_manager.broadcast_event(
            WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
        )
        if created_inc_out.contact_alerts_sent:
            await ws_manager.broadcast_event(
                WSEventType.CONTACTS_ALERTED,
                NotifyContactsResponse(
                    incident_id=created_inc_out.id,
                    alerts_sent=created_inc_out.contact_alerts_sent,
                    incident=created_inc_out,
                ),
                request_id=req_id,
            )

    return CrashAssessmentResponse(
        classification=CrashClassification(assessment.classification),
        crash_probability=assessment.crash_probability,
        imu_score=assessment.imu_score,
        audio_score=assessment.audio_score,
        pothole_rejected=assessment.pothole_rejected,
        audio_dominant_class=assessment.audio_dominant_class,  # type: ignore[arg-type]
        kinematics=kinematics_out,
        failure_flags=assessment.failure_flags,
        explanation=assessment.explanation,
        incident=created_inc_out,
    )


def _safe_token_eq(a: Optional[str], b: Optional[str]) -> bool:
    if not a or not b:
        return False
    return secrets.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def _redact_incident_pii(inc_out: IncidentOut) -> IncidentOut:
    """Strip private medical, ICE contact & reversible packet fields for unauthenticated responses."""
    return inc_out.model_copy(
        update={
            "abha_id": None,
            "medical_summary": None,
            "contact_alerts_sent": [],
            "pre_op_red_flags": [],
            "blood_group": BloodGroup.UNKNOWN,
            "offline_packet_b64": "",
        }
    )


@router.get("", response_model=list[IncidentOut])
def list_incidents(
    include_cancelled: bool = Query(default=False),
    corridor: Optional[str] = Query(default=None),
    user: AuthUser = Depends(require_roles("ambulance_108", "hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> list[IncidentOut]:
    """List incidents strictly scoped to role (hospital_er sees ONLY its matched facility)."""
    query = db.query(Incident)
    if not include_cancelled:
        query = query.filter(Incident.status != IncidentStatus.CANCELLED.value)
    if corridor:
        query = query.filter(Incident.corridor == corridor)
    if user.role == "hospital_er" and user.hospital_id:
        query = query.filter(Incident.matched_hospital_id == user.hospital_id)
    rows = query.order_by(Incident.created_at.desc()).all()
    return [row.to_schema().model_copy(update={"tracking_token": None}) for row in rows]


@router.get("/track/{tracking_token}", response_model=PublicIncidentTrackOut)
def track_single_incident(
    tracking_token: str,
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> PublicIncidentTrackOut:
    """Public capability-token tracker: returns ONLY the caller's incident, assigned 108, and destination hospital."""
    tok = tracking_token.strip()
    if not tok:
        raise HTTPException(status_code=404, detail="Tracking code not found.")
    inc = db.query(Incident).filter(Incident.tracking_token == tok).first()
    if inc is None:
        raise HTTPException(status_code=404, detail="Tracking code not found.")

    inc_out = inc.to_schema()
    if user is None:
        inc_out = _redact_incident_pii(inc_out)

    amb = db.get(Ambulance, inc.assigned_ambulance_id) if inc.assigned_ambulance_id else None
    hosp = db.get(Hospital, inc.matched_hospital_id) if inc.matched_hospital_id else None

    return PublicIncidentTrackOut(
        incident=inc_out,
        assigned_ambulance=amb.to_schema() if amb is not None else None,
        destination_hospital=hosp.to_schema() if hosp is not None else None,
    )


@router.post("", response_model=IncidentOut, status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> IncidentOut:
    inc, dispatch_out = create_and_dispatch_incident(
        db,
        lat=payload.lat,
        lng=payload.lng,
        severity=payload.severity,
        mechanism=payload.mechanism.value,
        crash_probability=payload.crash_probability,
        imu_score=payload.imu_score,
        audio_score=payload.audio_score,
        pothole_rejected=payload.pothole_rejected,
        failure_flags=payload.failure_flags,
        avpu=payload.avpu,
        airway_ok=payload.airway_ok,
        heavy_bleeding=payload.heavy_bleeding,
        helmet_on=payload.helmet_on,
        lang=payload.lang,
        victim_count=payload.victim_count,
        vehicle_type=payload.vehicle_type,
        blood_group=payload.blood_group,
        pre_op_red_flags=payload.pre_op_red_flags,
        abha_id=payload.abha_id,
        medical_summary=payload.medical_summary,
        medical_profile=payload.medical_profile,
    )
    inc_out = inc.to_schema()
    req_id = _req_id(request)
    await ws_manager.broadcast_event(WSEventType.INCIDENT_CREATED, inc_out, request_id=req_id)
    await ws_manager.broadcast_event(WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id)
    if inc_out.contact_alerts_sent:
        await ws_manager.broadcast_event(
            WSEventType.CONTACTS_ALERTED,
            NotifyContactsResponse(
                incident_id=inc_out.id,
                alerts_sent=inc_out.contact_alerts_sent,
                incident=inc_out,
            ),
            request_id=req_id,
        )
    return inc_out


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    import math

    r = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _build_family_only_alerts(
    profile: Optional[MedicalProfileIn | MedicalProfileOut],
    *,
    stage: int,
    lat: float,
    lng: float,
    note_suffix: str,
) -> list[ContactAlertOut]:
    now = datetime.now(timezone.utc)
    contacts = list(profile.contacts) if profile and profile.contacts else [
        EmergencyContactIn(name="Family Contact (ICE)", relation="Family", phone="+91-9437001122")
    ]
    rider_name = profile.full_name if profile and profile.full_name else "Rider"
    blood = profile.blood_group.value if profile else "UNKNOWN"
    msg = (
        f"PRANA-108 SAFETY CHECK #{stage}/3 — {rider_name} (Blood: {blood}) "
        f"missed check-in at https://maps.google.com/?q={lat:.5f},{lng:.5f}. {note_suffix}"
    )
    return [
        ContactAlertOut(
            contact_name=c.name,
            relation=c.relation,
            phone=c.phone,
            channel="SMS_GATEWAY",
            status="ALERTED",
            message_preview=msg,
            sent_at=now,
        )
        for c in contacts[:3]
    ]


@router.post("/safety-check-step", response_model=SafetyCheckStepResponse)
async def safety_check_step(
    payload: SafetyCheckStepRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> SafetyCheckStepResponse:
    """
    3-stage Highway Ride Safety Check escalation:
    - Stage 1 (Initial miss): Family SOS only (NO 108 yet). Next reminder in +30 min.
    - Stage 2 (Reminder #1 miss, +30 min): Re-send GPS to family (NO 108 yet). Next reminder in +30 min.
    - Stage 3 (Reminder #2 miss, +30 min):
        * If GPS is still within `gps_moved_threshold_m` (150m) of prior check-ins ->
          Dispatch 108 Ambulance (+ Highway Response Team alert if `on_highway`).
        * If GPS has moved -> Hold 108 dispatch and send updated moving GPS to family.
    """
    resolved_profile: Optional[MedicalProfileIn | MedicalProfileOut] = payload.medical_profile
    if resolved_profile is None and payload.profile_id:
        prof_row = db.get(MedicalProfile, payload.profile_id)
        if prof_row is not None:
            resolved_profile = prof_row.to_schema()

    all_points = [(p.lat, p.lng) for p in payload.previous_gps] + [(payload.lat, payload.lng)]
    max_moved_m = 0.0
    for i in range(len(all_points)):
        for j in range(i + 1, len(all_points)):
            dist = _haversine_meters(
                all_points[i][0], all_points[i][1], all_points[j][0], all_points[j][1]
            )
            if dist > max_moved_m:
                max_moved_m = dist
    max_moved_m = round(max_moved_m, 1)
    is_stationary = max_moved_m <= payload.gps_moved_threshold_m
    req_id = _req_id(request)

    if payload.stage == 1:
        alerts = _build_family_only_alerts(
            resolved_profile,
            stage=1,
            lat=payload.lat,
            lng=payload.lng,
            note_suffix="No 108 dispatched yet. Follow-up reminder #1 scheduled in 30 min.",
        )
        await ws_manager.broadcast_event(
            WSEventType.CONTACTS_ALERTED,
            NotifyContactsResponse(incident_id="safety-check-stage-1", alerts_sent=alerts, incident=None),
            request_id=req_id,
        )
        return SafetyCheckStepResponse(
            status="FAMILY_SOS_SENT",
            stage=1,
            max_stages=3,
            family_alerts_sent=alerts,
            dispatch_triggered=False,
            highway_team_alerted=False,
            gps_stationary=True,
            max_distance_moved_m=0.0,
            next_reminder_minutes=30,
            message="Initial check-in missed. SOS #1 sent to family/emergency contacts only (no 108 dispatched yet). Reminder #1 in 30 min.",
            incident=None,
        )

    if payload.stage == 2:
        move_note = (
            "Same GPS location as initial check-in."
            if is_stationary
            else f"GPS moved ~{int(max_moved_m)} m since initial check-in."
        )
        alerts = _build_family_only_alerts(
            resolved_profile,
            stage=2,
            lat=payload.lat,
            lng=payload.lng,
            note_suffix=f"{move_note} Still holding 108. Final reminder #2 scheduled in 30 min.",
        )
        await ws_manager.broadcast_event(
            WSEventType.CONTACTS_ALERTED,
            NotifyContactsResponse(incident_id="safety-check-stage-2", alerts_sent=alerts, incident=None),
            request_id=req_id,
        )
        return SafetyCheckStepResponse(
            status="REMINDER_1_FAMILY_SOS_SENT",
            stage=2,
            max_stages=3,
            family_alerts_sent=alerts,
            dispatch_triggered=False,
            highway_team_alerted=False,
            gps_stationary=is_stationary,
            max_distance_moved_m=max_moved_m,
            next_reminder_minutes=30,
            message=f"Reminder #1 missed (+30 min). GPS re-sent to family. {move_note} Still holding 108 until final reminder #2 (+30 min).",
            incident=None,
        )

    # Stage 3: Final check — dispatch 108 / Highway Response Team ONLY if GPS stayed stationary
    if is_stationary:
        team_note = " + Highway Response Team alerted" if payload.on_highway else ""
        flags = ["safety_check_3_missed", "stationary_gps_confirmed"]
        if payload.on_highway:
            flags.append("highway_response_team_alerted")

        inc, dispatch_out = create_and_dispatch_incident(
            db,
            lat=payload.lat,
            lng=payload.lng,
            severity=Severity.URGENT,
            mechanism="UNKNOWN",
            crash_probability=0.82,
            imu_score=0.0,
            audio_score=0.0,
            pothole_rejected=False,
            failure_flags=flags,
            avpu=AVPUState.V,
            airway_ok=True,
            heavy_bleeding=False,
            helmet_on=True,
            lang=payload.lang,
            peak_g=1.0,
            victim_count=payload.victim_count,
            vehicle_type=payload.vehicle_type,
            medical_summary=(
                f"3 missed Highway Safety Check-ins over 60+ min; GPS remained stationary "
                f"(moved {int(max_moved_m)} m){team_note}."
            ),
            medical_profile=resolved_profile,
            triage_state_override="SAFETY_CHECK_STATIONARY_DISPATCH",
        )
        inc_out = inc.to_schema()
        await ws_manager.broadcast_event(WSEventType.INCIDENT_CREATED, inc_out, request_id=req_id)
        await ws_manager.broadcast_event(WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id)
        if inc_out.contact_alerts_sent:
            await ws_manager.broadcast_event(
                WSEventType.CONTACTS_ALERTED,
                NotifyContactsResponse(
                    incident_id=inc_out.id,
                    alerts_sent=inc_out.contact_alerts_sent,
                    incident=inc_out,
                ),
                request_id=req_id,
            )
        return SafetyCheckStepResponse(
            status="DISPATCHED_STATIONARY_GPS",
            stage=3,
            max_stages=3,
            family_alerts_sent=inc_out.contact_alerts_sent,
            dispatch_triggered=True,
            highway_team_alerted=payload.on_highway,
            gps_stationary=True,
            max_distance_moved_m=max_moved_m,
            next_reminder_minutes=None,
            message=(
                f"All 3 check-ins missed & GPS remained at the same spot (moved {int(max_moved_m)} m). "
                f"Dispatched 108 ambulance{team_note} & notified family!"
            ),
            incident=inc_out,
        )

    # GPS moved — hold 108 dispatch to avoid false alarm!
    alerts = _build_family_only_alerts(
        resolved_profile,
        stage=3,
        lat=payload.lat,
        lng=payload.lng,
        note_suffix=(
            f"GPS moved ~{int(max_moved_m)} m since initial check-in — holding 108 ambulance "
            "to avoid false alarm. Please call the rider directly."
        ),
    )
    await ws_manager.broadcast_event(
        WSEventType.CONTACTS_ALERTED,
        NotifyContactsResponse(incident_id="safety-check-stage-3-moved", alerts_sent=alerts, incident=None),
        request_id=req_id,
    )
    return SafetyCheckStepResponse(
        status="HELD_GPS_MOVED",
        stage=3,
        max_stages=3,
        family_alerts_sent=alerts,
        dispatch_triggered=False,
        highway_team_alerted=False,
        gps_stationary=False,
        max_distance_moved_m=max_moved_m,
        next_reminder_minutes=None,
        message=(
            f"Reminder #2 missed, BUT GPS moved ~{int(max_moved_m)} m from earlier check-ins. "
            "Holding 108 dispatch to prevent a false alarm — updated moving GPS sent to family."
        ),
        incident=None,
    )


@router.post("/safety-check-missed", response_model=IncidentOut, status_code=status.HTTP_201_CREATED)
async def safety_check_missed(
    payload: SafetyCheckMissedRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> IncidentOut:
    """Trigger an urgent missed-ride-check incident and ICE contact alert from last-known GPS."""
    resolved_profile: Optional[MedicalProfileIn | MedicalProfileOut] = payload.medical_profile
    if resolved_profile is None and payload.profile_id:
        prof_row = db.get(MedicalProfile, payload.profile_id)
        if prof_row is not None:
            resolved_profile = prof_row.to_schema()

    inc, dispatch_out = create_and_dispatch_incident(
        db,
        lat=payload.lat,
        lng=payload.lng,
        severity=Severity.URGENT,
        mechanism="UNKNOWN",
        crash_probability=0.75,
        imu_score=0.0,
        audio_score=0.0,
        pothole_rejected=False,
        failure_flags=["safety_check_timer_expired"],
        avpu=AVPUState.V,
        airway_ok=True,
        heavy_bleeding=False,
        helmet_on=True,
        lang=payload.lang,
        peak_g=1.0,
        victim_count=payload.victim_count,
        vehicle_type=payload.vehicle_type,
        medical_summary=payload.notes,
        medical_profile=resolved_profile,
        triage_state_override="SAFETY_CHECK_MISSED",
    )
    inc_out = inc.to_schema()
    req_id = _req_id(request)
    await ws_manager.broadcast_event(WSEventType.INCIDENT_CREATED, inc_out, request_id=req_id)
    await ws_manager.broadcast_event(WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id)
    if inc_out.contact_alerts_sent:
        await ws_manager.broadcast_event(
            WSEventType.CONTACTS_ALERTED,
            NotifyContactsResponse(
                incident_id=inc_out.id,
                alerts_sent=inc_out.contact_alerts_sent,
                incident=inc_out,
            ),
            request_id=req_id,
        )
    return inc_out


@router.post("/reset-demo")
async def reset_demo_state(
    request: Request,
    seed_samples: bool = Query(default=True),
    corridor: str = Query(default="odisha-nh16"),
    user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Clear accumulated test incidents, reset hospitals & 108 units (disabled in strict prod)."""
    settings = get_settings()
    if settings.environment.strip().lower() == "production" and not settings.enable_demo_accounts:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo reset endpoint is disabled in production.",
        )
    if user.role != "admin" and settings.environment.strip().lower() == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only network admins may reset corridor state in production.",
        )
    cleared = db.query(Incident).delete()
    db.commit()
    seed_stats = seed_database(db, force=True)

    seeded_incidents: list[IncidentOut] = []
    req_id = _req_id(request)

    for hosp in db.query(Hospital).all():
        await ws_manager.broadcast_event(
            WSEventType.HOSPITAL_CAPACITY_CHANGED, hosp.to_schema(), request_id=req_id
        )

    if seed_samples:
        if corridor == "hyderabad-nh65":
            sample_specs = [
                {
                    "lat": 17.3290,
                    "lng": 78.6025,
                    "severity": Severity.CRITICAL,
                    "mechanism": "TWO_WHEELER_COLLISION",
                    "crash_probability": 0.94,
                    "imu_score": 0.92,
                    "audio_score": 0.89,
                    "avpu": AVPUState.P,
                    "airway_ok": True,
                    "heavy_bleeding": True,
                    "helmet_on": True,
                    "peak_g": 8.6,
                },
                {
                    "lat": 17.5260,
                    "lng": 78.2685,
                    "severity": Severity.URGENT,
                    "mechanism": "HIGHWAY_HIGH_SPEED",
                    "crash_probability": 0.87,
                    "imu_score": 0.86,
                    "audio_score": 0.81,
                    "avpu": AVPUState.V,
                    "airway_ok": True,
                    "heavy_bleeding": False,
                    "helmet_on": True,
                    "peak_g": 6.4,
                },
            ]
        else:
            sample_specs = [
                {
                    "lat": 20.2038,
                    "lng": 85.7292,
                    "severity": Severity.CRITICAL,
                    "mechanism": "TWO_WHEELER_COLLISION",
                    "crash_probability": 0.94,
                    "imu_score": 0.92,
                    "audio_score": 0.89,
                    "avpu": AVPUState.P,
                    "airway_ok": True,
                    "heavy_bleeding": True,
                    "helmet_on": True,
                    "peak_g": 8.6,
                },
                {
                    "lat": 20.3630,
                    "lng": 85.8750,
                    "severity": Severity.URGENT,
                    "mechanism": "HIGHWAY_HIGH_SPEED",
                    "crash_probability": 0.87,
                    "imu_score": 0.86,
                    "audio_score": 0.81,
                    "avpu": AVPUState.V,
                    "airway_ok": True,
                    "heavy_bleeding": False,
                    "helmet_on": True,
                    "peak_g": 6.4,
                },
            ]
        for spec in sample_specs:
            inc, dispatch_out = create_and_dispatch_incident(
                db,
                lat=spec["lat"],
                lng=spec["lng"],
                severity=spec["severity"],
                mechanism=spec["mechanism"],
                crash_probability=spec["crash_probability"],
                imu_score=spec["imu_score"],
                audio_score=spec["audio_score"],
                pothole_rejected=False,
                failure_flags=[],
                avpu=spec["avpu"],
                airway_ok=spec["airway_ok"],
                heavy_bleeding=spec["heavy_bleeding"],
                helmet_on=spec["helmet_on"],
                lang=LanguageCode.EN,
                peak_g=spec["peak_g"],
            )
            inc_out = inc.to_schema()
            seeded_incidents.append(inc_out)
            await ws_manager.broadcast_event(
                WSEventType.INCIDENT_CREATED, inc_out, request_id=req_id
            )
            await ws_manager.broadcast_event(
                WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
            )

    return {
        "status": "reset",
        "incidents_cleared": int(cleared),
        "hospitals_reset": seed_stats["total_hospitals"],
        "ambulances_reset": seed_stats["total_ambulances"],
        "seeded_incidents": [inc.model_dump(mode="json") for inc in seeded_incidents],
    }


@router.get("/{incident_id}", response_model=IncidentDetailOut)
def get_incident_detail(
    incident_id: str,
    lang: LanguageCode = Query(default=LanguageCode.EN),
    tracking_token: Optional[str] = Query(default=None),
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> IncidentDetailOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    # Enforce strict authorization: authorized staff OR owner presenting matching tracking_token
    is_staff = user is not None and user.role in ("ambulance_108", "hospital_er", "admin")
    is_owner = _safe_token_eq(tracking_token, inc.tracking_token)
    if not is_staff and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in as 108/ER staff or provide the incident tracking_token.",
        )
    if (
        is_staff
        and user.role == "hospital_er"
        and inc.matched_hospital_id != user.hospital_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hospital ER accounts may only view incidents routed to their assigned facility.",
        )

    base = inc.to_schema()
    candidates, _, _ = rank_hospitals_for_incident(
        db=db,
        lat=inc.lat,
        lng=inc.lng,
        severity=Severity(inc.severity),
        mechanism=inc.mechanism,
        avpu=AVPUState(inc.avpu),
        heavy_bleeding=inc.heavy_bleeding,
        use_live_osrm=False,
        blood_group=base.blood_group.value,
        pre_op_red_flags=base.pre_op_red_flags,
    )

    amb = db.get(Ambulance, inc.assigned_ambulance_id) if inc.assigned_ambulance_id else None
    matched_hosp = db.get(Hospital, inc.matched_hospital_id) if inc.matched_hospital_id else None

    triage_out = build_triage_guidance(
        incident=inc,
        avpu=AVPUState(inc.avpu),
        airway_ok=inc.airway_ok,
        heavy_bleeding=inc.heavy_bleeding,
        helmet_on=inc.helmet_on,
        lang=lang,
        hospital=matched_hosp,
    )

    public_base = _redact_incident_pii(base) if user is None else base
    if user is None and triage_out.edar_stub is not None:
        triage_out.edar_stub.abha_id = None
        triage_out.edar_stub.pre_op_red_flags = []

    return IncidentDetailOut(
        **public_base.model_dump(),
        hospital_candidates=candidates,
        assigned_ambulance=amb.to_schema() if amb is not None else None,
        triage_guidance=triage_out,
    )


@router.post("/{incident_id}/cancel", response_model=IncidentOut)
async def cancel_incident(
    incident_id: str,
    request: Request,
    tracking_token: Optional[str] = Query(default=None),
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> IncidentOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    is_staff = user is not None and user.role in ("ambulance_108", "admin")
    is_owner = _safe_token_eq(tracking_token, inc.tracking_token)
    if not is_staff and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in as 108/Admin staff or provide the incident tracking_token to cancel.",
        )

    now = datetime.now(timezone.utc)
    inc.status = IncidentStatus.CANCELLED.value
    inc.updated_at = now

    if inc.assigned_ambulance_id:
        amb = db.get(Ambulance, inc.assigned_ambulance_id)
        if amb is not None and amb.assigned_incident_id == inc.id:
            amb.status = "AVAILABLE"
            amb.assigned_incident_id = None
            amb.target_hospital_id = None
            amb.route_geojson_json = None
            amb.eta_minutes = None
            amb.progress_pct = 0.0
            amb.updated_at = now

    db.commit()
    db.refresh(inc)
    inc_out = inc.to_schema()
    await ws_manager.broadcast_event(
        WSEventType.INCIDENT_CANCELLED, inc_out, request_id=_req_id(request)
    )
    return inc_out


@router.post("/{incident_id}/dispatch", response_model=DispatchAssignmentOut)
async def dispatch_incident(
    incident_id: str,
    request: Request,
    _user: AuthUser = Depends(require_roles("ambulance_108", "admin")),
    db: Session = Depends(get_db),
) -> DispatchAssignmentOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    if inc.status == IncidentStatus.CANCELLED.value:
        raise HTTPException(status_code=400, detail="Cannot dispatch a cancelled incident")

    assignment = assign_ambulance_and_route(db, inc, use_live_osrm=False, rerouted=False)
    await ws_manager.broadcast_event(
        WSEventType.DISPATCH_ASSIGNED, assignment, request_id=_req_id(request)
    )
    return assignment


@router.post("/{incident_id}/notify-contacts", response_model=NotifyContactsResponse)
async def notify_incident_contacts(
    incident_id: str,
    payload: NotifyContactsRequest,
    request: Request,
    tracking_token: Optional[str] = Query(default=None, max_length=128),
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> NotifyContactsResponse:
    """Update optional victim medical ID / pre-op flags & send ICE alerts (staff or owner token only)."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    is_staff = user is not None and user.role in ("ambulance_108", "admin")
    is_owner = _safe_token_eq(tracking_token, inc.tracking_token)
    if not is_staff and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in as 108/Admin staff or provide the incident tracking_token to alert contacts.",
        )

    now = datetime.now(timezone.utc)
    req_id = _req_id(request)
    medical_updated = False

    if payload.blood_group is not None:
        inc.blood_group = payload.blood_group.value
        medical_updated = True
    if payload.pre_op_red_flags is not None:
        inc.pre_op_red_flags_json = json.dumps(payload.pre_op_red_flags)
        medical_updated = True
    if payload.abha_id is not None:
        inc.abha_id = payload.abha_id
    if payload.medical_summary is not None:
        inc.medical_summary = payload.medical_summary

    contacts: list[EmergencyContactIn | EmergencyContactOut] = list(payload.contacts)
    # Only authenticated staff may look up a persisted server profile_id by ID (prevents unauth IDOR)
    if not contacts and payload.profile_id and is_staff:
        prof = db.get(MedicalProfile, payload.profile_id)
        if prof is not None:
            prof_schema = prof.to_schema()
            contacts = list(prof_schema.contacts)
            if payload.blood_group is None and prof_schema.blood_group != BloodGroup.UNKNOWN:
                inc.blood_group = prof_schema.blood_group.value
                medical_updated = True
            if payload.pre_op_red_flags is None and prof_schema.surgical_red_flags:
                inc.pre_op_red_flags_json = json.dumps(prof_schema.surgical_red_flags)
                medical_updated = True
            if payload.abha_id is None and prof_schema.abha_id:
                inc.abha_id = prof_schema.abha_id

    if medical_updated:
        inc.updated_at = now
        db.commit()
        db.refresh(inc)
        prev_hosp_id = inc.matched_hospital_id
        dispatch_out = assign_ambulance_and_route(
            db, inc, use_live_osrm=False, rerouted=(prev_hosp_id is not None)
        )
        db.refresh(inc)
        if dispatch_out.matched_hospital.id != prev_hosp_id:
            await ws_manager.broadcast_event(
                WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
            )

    new_alerts = _build_contact_alerts(inc, contacts, channel=payload.channel)
    existing_raw = json.loads(inc.contact_alerts_json) if inc.contact_alerts_json else []
    combined_raw = existing_raw + [a.model_dump(mode="json") for a in new_alerts]
    inc.contact_alerts_json = json.dumps(combined_raw)
    inc.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(inc)

    inc_out = inc.to_schema()
    resp = NotifyContactsResponse(
        incident_id=inc.id,
        alerts_sent=new_alerts,
        incident=inc_out,
    )
    if new_alerts:
        await ws_manager.broadcast_event(
            WSEventType.CONTACTS_ALERTED, resp, request_id=req_id
        )
    return resp


def _build_lifecycle_response(inc: Incident) -> IncidentLifecycleOut:
    """Assemble canonical incident lifecycle timeline combining DB baseline + stored events."""
    stored = state_store.get_lifecycle_events(inc.id)
    events: list[LifecycleEventOut] = []
    if not any(e.get("stage") == "REPORTED" for e in stored):
        created_iso = (
            inc.created_at.replace(tzinfo=timezone.utc).isoformat()
            if inc.created_at.tzinfo is None
            else inc.created_at.isoformat()
        )
        events.append(
            LifecycleEventOut(
                stage="REPORTED",
                label="Incident Detected / Reported",
                actor_role="public",
                note=f"{inc.mechanism} · {inc.severity}",
                timestamp=created_iso,
            )
        )
    if inc.assigned_ambulance_id and not any(e.get("stage") == "DISPATCHED" for e in stored):
        updated_iso = (
            inc.updated_at.replace(tzinfo=timezone.utc).isoformat()
            if inc.updated_at.tzinfo is None
            else inc.updated_at.isoformat()
        )
        events.append(
            LifecycleEventOut(
                stage="DISPATCHED",
                label=f"Assigned {inc.assigned_ambulance_id}",
                actor_role="system",
                note=f"Matched {inc.matched_hospital_name or 'Pending hospital'}",
                timestamp=updated_iso,
            )
        )
    for e in stored:
        events.append(LifecycleEventOut.model_validate(e))
    ack = state_store.get_hospital_ack(inc.id)
    declined = state_store.get_declined_hospitals(inc.id)
    ack_status = ack.get("status", "PENDING")
    if ack_status not in ("PENDING", "ACCEPTED", "DECLINED_REROUTED"):
        ack_status = "PENDING"
    return IncidentLifecycleOut(
        incident_id=inc.id,
        current_status=inc.status,
        matched_hospital_id=inc.matched_hospital_id,
        matched_hospital_name=inc.matched_hospital_name,
        assigned_ambulance_id=inc.assigned_ambulance_id,
        hospital_ack_status=ack_status,  # type: ignore[arg-type]
        hospital_ack_reason=str(ack.get("reason", "")),
        declined_hospital_ids=declined,
        events=events,
    )


@router.get("/{incident_id}/lifecycle", response_model=IncidentLifecycleOut)
def get_incident_lifecycle(
    incident_id: str,
    tracking_token: Optional[str] = Query(default=None, max_length=128),
    user: Optional[AuthUser] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> IncidentLifecycleOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    is_owner = bool(tracking_token and inc.tracking_token and secrets.compare_digest(tracking_token, inc.tracking_token))
    if user is None and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in as authorized staff or supply the incident tracking_token.",
        )
    if user is not None and user.role == "hospital_er" and inc.matched_hospital_id != user.hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hospital ER accounts may only view lifecycle for incidents routed to their facility.",
        )
    return _build_lifecycle_response(inc)


@router.post("/{incident_id}/hospital-response", response_model=IncidentLifecycleOut)
async def submit_hospital_response(
    incident_id: str,
    payload: HospitalResponseRequest,
    request: Request,
    user: AuthUser = Depends(require_roles("hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> IncidentLifecycleOut:
    """Allow receiving trauma ER (or admin) to ACCEPT or DECLINE & auto-reroute to next-best facility."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    if user.role == "hospital_er" and inc.matched_hospital_id != user.hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hospital ER accounts may only respond to incidents routed to their own facility.",
        )
    now_iso = datetime.now(timezone.utc).isoformat()
    hosp_id = inc.matched_hospital_id or (user.hospital_id or "unknown")
    hosp_name = inc.matched_hospital_name or hosp_id
    req_id = _req_id(request)

    if payload.decision == "ACCEPT":
        existing_ack = state_store.get_hospital_ack(inc.id)
        if existing_ack.get("status") == "ACCEPTED" and existing_ack.get("hospital_id") == hosp_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Trauma bay has already been accepted by this facility.",
            )
        state_store.set_hospital_ack(inc.id, "ACCEPTED", hosp_id, payload.reason.strip())
        state_store.append_lifecycle_event(
            inc.id,
            {
                "stage": "HOSPITAL_ACCEPTED",
                "label": f"Trauma Bay Accepted · {hosp_name}",
                "actor_role": user.role,
                "note": payload.reason.strip() or "CT/OT team notified for pre-arrival.",
                "timestamp": now_iso,
            },
        )
        inc.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(inc)
        await ws_manager.broadcast_event(
            WSEventType.INCIDENT_CREATED, inc.to_schema(), request_id=req_id
        )
        return _build_lifecycle_response(inc)

    # DECLINE -> exclude declined hospital & auto-reroute to next-best trauma center!
    declined = set(state_store.add_declined_hospital(inc.id, hosp_id))
    reason_txt = payload.reason.strip() or "Capacity temporarily unavailable"
    state_store.append_lifecycle_event(
        inc.id,
        {
            "stage": "HOSPITAL_DECLINED",
            "label": f"Declined by {hosp_name}",
            "actor_role": user.role,
            "note": reason_txt,
            "timestamp": now_iso,
        },
    )
    dispatch_out = assign_ambulance_and_route(
        db,
        inc,
        use_live_osrm=False,
        rerouted=True,
        exclude_hospital_ids=declined,
    )
    db.refresh(inc)
    state_store.set_hospital_ack(inc.id, "DECLINED_REROUTED", hosp_id, reason_txt)
    state_store.append_lifecycle_event(
        inc.id,
        {
            "stage": "REROUTED",
            "label": f"Auto-Rerouted → {dispatch_out.matched_hospital.name}",
            "actor_role": "system",
            "note": f"Bypassed declined {hosp_name} (ETA {dispatch_out.recommended_eta_minutes:.0f} min).",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )
    await ws_manager.broadcast_event(
        WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
    )
    return _build_lifecycle_response(inc)


@router.post("/{incident_id}/lifecycle-stage", response_model=IncidentLifecycleOut)
async def advance_lifecycle_stage(
    incident_id: str,
    payload: LifecycleStageRequest,
    request: Request,
    user: AuthUser = Depends(require_roles("ambulance_108", "hospital_er", "admin")),
    db: Session = Depends(get_db),
) -> IncidentLifecycleOut:
    """Explicit canonical state transition for authorized 108 crew, ER, or admin."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")
    if user.role == "hospital_er" and inc.matched_hospital_id != user.hospital_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Hospital ER accounts may only update incidents routed to their own facility.",
        )
    if user.role == "ambulance_108" and user.unit_id and inc.assigned_ambulance_id != user.unit_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="108 crew accounts may only update incidents assigned to their own unit.",
        )
    inc.status = payload.stage
    inc.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(inc)
    labels = {
        "ACKNOWLEDGED": "Dispatch Acknowledged by Operator",
        "EN_ROUTE_TO_HOSPITAL": "Ambulance En Route to Trauma ER",
        "ARRIVED": "Arrived at Receiving Hospital",
        "HANDOVER": "Patient Handover Confirmed (MIST)",
        "CLOSED": "Incident Closed",
    }
    state_store.append_lifecycle_event(
        inc.id,
        {
            "stage": payload.stage,
            "label": labels[payload.stage],
            "actor_role": user.role,
            "note": payload.note.strip(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )
    req_id = _req_id(request)
    await ws_manager.broadcast_event(
        WSEventType.INCIDENT_CREATED, inc.to_schema(), request_id=req_id
    )
    return _build_lifecycle_response(inc)
