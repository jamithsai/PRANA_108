"""Incidents & Telemetry Crash Verification Router."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import Ambulance, Hospital, Incident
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
    CrashAssessmentResponse,
    CrashClassification,
    DispatchAssignmentOut,
    IMUKinematicsFeatures,
    IncidentCreate,
    IncidentDetailOut,
    IncidentOut,
    IncidentStatus,
    LanguageCode,
    OfflineSOSPacket,
    Severity,
    TelemetryIngestRequest,
    WSEventType,
)
from app.services.offline_packet import encode_offline_packet
from app.services.routing import assign_ambulance_and_route, rank_hospitals_for_incident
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
) -> tuple[Incident, DispatchAssignmentOut]:
    """Persist a new incident with its <160B offline SOS packet and run anti-referral routing."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    inc_id = f"inc-{uuid.uuid4().hex[:10]}"

    from app.schemas.contracts import IncidentMechanism

    try:
        mech_enum = IncidentMechanism(mechanism)
    except ValueError:
        mech_enum = IncidentMechanism.UNKNOWN

    packet_res = encode_offline_packet(
        OfflineSOSPacket(
            version=1,
            lat=lat,
            lng=lng,
            severity=severity,
            mechanism=mech_enum,
            avpu=avpu,
            airway_ok=airway_ok,
            heavy_bleeding=heavy_bleeding,
            helmet_on=helmet_on,
            peak_g=peak_g,
        )
    )

    incident = Incident(
        id=inc_id,
        lat=lat,
        lng=lng,
        severity=severity.value,
        mechanism=mech_enum.value,
        status=IncidentStatus.ACTIVE.value,
        triage_state=f"AVPU:{avpu.value}",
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
        created_at=now,
        updated_at=now,
        cancel_deadline_at=now + timedelta(seconds=settings.cancel_countdown_seconds),
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)

    dispatch_out = assign_ambulance_and_route(db, incident, use_live_osrm=False, rerouted=False)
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
        )
        created_inc_out = inc.to_schema()
        req_id = _req_id(request)
        await ws_manager.broadcast_event(
            WSEventType.INCIDENT_CREATED, created_inc_out, request_id=req_id
        )
        await ws_manager.broadcast_event(
            WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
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


@router.get("", response_model=list[IncidentOut])
def list_incidents(
    include_cancelled: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[IncidentOut]:
    query = db.query(Incident)
    if not include_cancelled:
        query = query.filter(Incident.status != IncidentStatus.CANCELLED.value)
    rows = query.order_by(Incident.created_at.desc()).all()
    return [row.to_schema() for row in rows]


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
    )
    inc_out = inc.to_schema()
    req_id = _req_id(request)
    await ws_manager.broadcast_event(WSEventType.INCIDENT_CREATED, inc_out, request_id=req_id)
    await ws_manager.broadcast_event(WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id)
    return inc_out


@router.get("/{incident_id}", response_model=IncidentDetailOut)
def get_incident_detail(
    incident_id: str,
    lang: LanguageCode = Query(default=LanguageCode.EN),
    db: Session = Depends(get_db),
) -> IncidentDetailOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    candidates, _, _ = rank_hospitals_for_incident(
        db=db,
        lat=inc.lat,
        lng=inc.lng,
        severity=Severity(inc.severity),
        mechanism=inc.mechanism,
        avpu=AVPUState(inc.avpu),
        heavy_bleeding=inc.heavy_bleeding,
        use_live_osrm=False,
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

    base = inc.to_schema()
    return IncidentDetailOut(
        **base.model_dump(),
        hospital_candidates=candidates,
        assigned_ambulance=amb.to_schema() if amb is not None else None,
        triage_guidance=triage_out,
    )


@router.post("/{incident_id}/cancel", response_model=IncidentOut)
async def cancel_incident(
    incident_id: str,
    request: Request,
    db: Session = Depends(get_db),
) -> IncidentOut:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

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
