"""Pydantic v2 API, ML, Clinical Routing, Triage, Medical ID, Offline SOS, and WebSocket contracts for PRANA-108."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Enums & Literals
# ---------------------------------------------------------------------------


class Severity(str, Enum):
    CRITICAL = "CRITICAL"
    URGENT = "URGENT"
    MODERATE = "MODERATE"


class CrashClassification(str, Enum):
    CRASH = "CRASH"
    POTHOLE_BUMP = "POTHOLE_BUMP"
    HARSH_BRAKE = "HARSH_BRAKE"
    NORMAL = "NORMAL"


class IncidentMechanism(str, Enum):
    TWO_WHEELER_COLLISION = "TWO_WHEELER_COLLISION"
    HIGHWAY_HIGH_SPEED = "HIGHWAY_HIGH_SPEED"
    PEDESTRIAN_STRIKE = "PEDESTRIAN_STRIKE"
    ROLLOVER = "ROLLOVER"
    UNKNOWN = "UNKNOWN"


class IncidentStatus(str, Enum):
    PENDING_CONFIRMATION = "PENDING_CONFIRMATION"
    ACTIVE = "ACTIVE"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    DISPATCHED = "DISPATCHED"
    EN_ROUTE_TO_HOSPITAL = "EN_ROUTE_TO_HOSPITAL"
    ARRIVED = "ARRIVED"
    HANDOVER = "HANDOVER"
    CLOSED = "CLOSED"
    CANCELLED = "CANCELLED"


class AVPUState(str, Enum):
    A = "A"  # Alert
    V = "V"  # Voice responsive
    P = "P"  # Pain responsive
    U = "U"  # Unresponsive


class LanguageCode(str, Enum):
    EN = "en"
    HI = "hi"
    OR = "or"
    TE = "te"


class BloodGroup(str, Enum):
    O_POS = "O+"
    O_NEG = "O-"
    A_POS = "A+"
    A_NEG = "A-"
    B_POS = "B+"
    B_NEG = "B-"
    AB_POS = "AB+"
    AB_NEG = "AB-"
    UNKNOWN = "UNKNOWN"


class AmbulanceStatus(str, Enum):
    AVAILABLE = "AVAILABLE"
    DISPATCHED = "DISPATCHED"
    EN_ROUTE = "EN_ROUTE"
    ON_SCENE = "ON_SCENE"
    TRANSPORTING = "TRANSPORTING"


class FacilityType(str, Enum):
    LEVEL_1_TRAUMA = "LEVEL_1_TRAUMA"
    TERTIARY_HOSPITAL = "TERTIARY_HOSPITAL"
    DISTRICT_HOSPITAL = "DISTRICT_HOSPITAL"
    CHC = "CHC"
    PHC = "PHC"


class WSEventType(str, Enum):
    INCIDENT_CREATED = "incident.created"
    TRIAGE_UPDATED = "triage.updated"
    DISPATCH_ASSIGNED = "dispatch.assigned"
    HOSPITAL_CAPACITY_CHANGED = "hospital.capacity_changed"
    AMBULANCE_LOCATION = "ambulance.location"
    OFFLINE_SOS_DECODED = "offline_sos.decoded"
    INCIDENT_CANCELLED = "incident.cancelled"
    CONTACTS_ALERTED = "contacts.alerted"


# ---------------------------------------------------------------------------
# 0. Emergency Medical ID & ICE Contacts (v3)
# ---------------------------------------------------------------------------


class EmergencyContactIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    relation: str = Field(default="Family", min_length=1, max_length=60)
    phone: str = Field(..., min_length=5, max_length=32)


class EmergencyContactOut(BaseModel):
    name: str
    relation: str
    phone: str


class MedicalProfileIn(BaseModel):
    id: Optional[str] = Field(default=None, max_length=64)
    full_name: str = Field(..., min_length=1, max_length=120)
    age: Optional[int] = Field(default=None, ge=0, le=130)
    phone: Optional[str] = Field(default=None, max_length=32)
    blood_group: BloodGroup = Field(default=BloodGroup.UNKNOWN)
    abha_id: Optional[str] = Field(default=None, max_length=32)
    surgical_red_flags: list[str] = Field(default_factory=list)
    allergies: str = Field(default="", max_length=300)
    medications: str = Field(default="", max_length=300)
    medical_notes: str = Field(default="", max_length=500)
    contacts: list[EmergencyContactIn] = Field(default_factory=list, max_length=5)
    auto_alert_contacts: bool = True


class MedicalProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    age: Optional[int] = None
    phone: Optional[str] = None
    blood_group: BloodGroup = BloodGroup.UNKNOWN
    abha_id: Optional[str] = None
    surgical_red_flags: list[str] = Field(default_factory=list)
    allergies: str = ""
    medications: str = ""
    medical_notes: str = ""
    contacts: list[EmergencyContactOut] = Field(default_factory=list)
    auto_alert_contacts: bool = True
    created_at: datetime
    updated_at: datetime


class ContactAlertOut(BaseModel):
    contact_name: str
    relation: str
    phone: str
    channel: Literal["SMS_GATEWAY", "NATIVE_SMS"] = "SMS_GATEWAY"
    status: Literal["ALERTED"] = "ALERTED"
    message_preview: str
    sent_at: datetime = Field(default_factory=utc_now)


class NotifyContactsRequest(BaseModel):
    contacts: list[EmergencyContactIn] = Field(default_factory=list)
    profile_id: Optional[str] = None
    channel: Literal["SMS_GATEWAY", "NATIVE_SMS"] = "SMS_GATEWAY"
    blood_group: Optional[BloodGroup] = None
    pre_op_red_flags: Optional[list[str]] = None
    abha_id: Optional[str] = None
    medical_summary: Optional[str] = None


class NotifyContactsResponse(BaseModel):
    incident_id: str
    alerts_sent: list[ContactAlertOut] = Field(default_factory=list)
    incident: Optional["IncidentOut"] = None


class SafetyCheckMissedRequest(BaseModel):
    lat: float = Field(default=20.2038, ge=-90.0, le=90.0)
    lng: float = Field(default=85.7292, ge=-180.0, le=180.0)
    profile_id: Optional[str] = None
    medical_profile: Optional[MedicalProfileIn] = None
    victim_count: int = Field(default=1, ge=1, le=50)
    vehicle_type: str = Field(default="TWO_WHEELER", max_length=40)
    lang: LanguageCode = Field(default=LanguageCode.EN)
    notes: str = Field(
        default="Highway Ride Safety Check timer expired without check-in",
        max_length=300,
    )


class SafetyCheckGpsPoint(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)


class SafetyCheckStepRequest(BaseModel):
    stage: int = Field(default=1, ge=1, le=3)
    lat: float = Field(default=20.2038, ge=-90.0, le=90.0)
    lng: float = Field(default=85.7292, ge=-180.0, le=180.0)
    previous_gps: list[SafetyCheckGpsPoint] = Field(default_factory=list)
    on_highway: bool = Field(default=True)
    gps_moved_threshold_m: float = Field(default=150.0, ge=10.0, le=5000.0)
    profile_id: Optional[str] = None
    medical_profile: Optional[MedicalProfileIn] = None
    victim_count: int = Field(default=1, ge=1, le=50)
    vehicle_type: str = Field(default="TWO_WHEELER", max_length=40)
    lang: LanguageCode = Field(default=LanguageCode.EN)


class SafetyCheckStepResponse(BaseModel):
    status: str
    stage: int
    max_stages: int = 3
    family_alerts_sent: list[ContactAlertOut] = Field(default_factory=list)
    dispatch_triggered: bool = False
    highway_team_alerted: bool = False
    gps_stationary: bool = True
    max_distance_moved_m: float = 0.0
    next_reminder_minutes: Optional[int] = None
    message: str
    incident: Optional["IncidentOut"] = None


# ---------------------------------------------------------------------------
# 1. Telemetry & Multi-Modal Crash vs. Pothole Verification
# ---------------------------------------------------------------------------


class IMUSample(BaseModel):
    """Single 3-axis accelerometer + gyroscope sample."""

    t_ms: float = Field(..., ge=0, description="Timestamp offset in milliseconds")
    ax: float = Field(..., description="X-axis acceleration in m/s^2 (or g if normalized)")
    ay: float = Field(..., description="Y-axis acceleration in m/s^2")
    az: float = Field(..., description="Z-axis acceleration in m/s^2")
    gx: float = Field(0.0, description="Roll angular rate deg/s")
    gy: float = Field(0.0, description="Pitch angular rate deg/s")
    gz: float = Field(0.0, description="Yaw angular rate deg/s")


class IMUKinematicsFeatures(BaseModel):
    """Extracted sliding-window IMU kinematics (UAH-DriveSet / crash-trace aligned)."""

    peak_g: float = Field(..., ge=0.0, le=50.0, description="Peak resultant G-force")
    jerk_max: float = Field(..., ge=0.0, description="Max jerk magnitude in m/s^3")
    delta_v: float = Field(..., ge=0.0, description="Estimated speed drop in km/h")
    post_impact_stillness: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Fraction of post-peak window with near-zero linear motion (0..1)",
    )
    pitch_roll_delta: float = Field(
        ...,
        ge=0.0,
        le=180.0,
        description="Tilt / orientation change in degrees (e.g., two-wheeler fall)",
    )
    vertical_impulse_ratio: float = Field(
        0.3,
        ge=0.0,
        le=1.0,
        description="Ratio of vertical Z-axis impulse to total impulse (high in potholes)",
    )
    duration_ms: float = Field(
        250.0,
        ge=10.0,
        le=30000.0,
        description="Impact spike duration in ms (potholes <80ms, crashes >120ms)",
    )


class AudioFeaturesInput(BaseModel):
    """Extracted acoustic features or optional base64 WAV snippet (Titung/vehicle-audio aligned)."""

    rms_energy: float = Field(0.0, ge=0.0, le=1.0, description="Normalized RMS energy")
    peak_db: float = Field(-60.0, ge=-120.0, le=20.0, description="Peak dBFS")
    zero_crossing_rate: float = Field(0.0, ge=0.0, le=1.0, description="Zero-crossing rate")
    spectral_centroid_hz: float = Field(500.0, ge=0.0, le=24000.0)
    high_freq_burst_ratio: float = Field(
        0.0, ge=0.0, le=1.0, description="Energy ratio >2.5kHz (glass/metal shatter)"
    )
    low_freq_thud_ratio: float = Field(
        0.0, ge=0.0, le=1.0, description="Energy ratio <300Hz (suspension/pothole thump)"
    )
    mfcc_summary: Optional[list[float]] = Field(
        default=None, max_length=64, description="Optional compact MFCC mean vector"
    )
    wav_base64: Optional[str] = Field(
        default=None,
        max_length=700_000,
        description="Optional short mono WAV clip encoded in base64",
    )
    ambient_rain_noise: bool = Field(
        default=False, description="Flag if heavy rain/wind masking is detected"
    )


class TelemetryIngestRequest(BaseModel):
    """Payload sent from bystander/vehicle edge PWA or scenario simulator."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    speed_kmh: float = Field(0.0, ge=0.0, le=300.0)
    imu_samples: Optional[list[IMUSample]] = Field(default=None, max_length=2000)
    imu_features: Optional[IMUKinematicsFeatures] = Field(default=None)
    audio_features: Optional[AudioFeaturesInput] = Field(default=None)
    device_mount_loose: bool = Field(
        default=False, description="Indicates loose/pocket phone mount confidence degradation"
    )
    network_dead_zone: bool = Field(
        default=False, description="True if device is simulating 2G/offline fallback"
    )
    mechanism_hint: IncidentMechanism = Field(default=IncidentMechanism.TWO_WHEELER_COLLISION)
    lang: LanguageCode = Field(default=LanguageCode.EN)
    auto_create_incident: bool = Field(
        default=True,
        description="If true and crash is verified, creates an Incident and runs routing",
    )
    medical_profile: Optional[MedicalProfileIn] = Field(default=None)
    victim_count: int = Field(default=1, ge=1, le=50)
    vehicle_type: str = Field(default="TWO_WHEELER", max_length=40)


class CrashAssessmentResponse(BaseModel):
    """Multi-modal crash vs. pothole assessment output."""

    classification: CrashClassification
    crash_probability: float = Field(..., ge=0.0, le=1.0)
    imu_score: float = Field(..., ge=0.0, le=1.0)
    audio_score: float = Field(..., ge=0.0, le=1.0)
    pothole_rejected: bool
    audio_dominant_class: Literal["crash", "tire", "scream", "ambulance", "road_noise", "unknown"] = "unknown"
    kinematics: IMUKinematicsFeatures
    failure_flags: list[str] = Field(default_factory=list)
    explanation: str
    incident: Optional["IncidentOut"] = None


# ---------------------------------------------------------------------------
# 2. Hospitals & Readiness
# ---------------------------------------------------------------------------


class HospitalOut(BaseModel):
    """Trauma center or peripheral PHC/CHC on a supported highway corridor."""

    model_config = ConfigDict(from_attributes=True)

    corridor: str = "odisha-nh16"

    id: str
    name: str
    facility_type: FacilityType
    corridor_zone: str
    address: str
    phone: str
    lat: float
    lng: float
    trauma_level: Literal[1, 2, 3, 0]
    has_ct: bool
    has_blood_bank: bool
    has_neuro: bool
    icu_beds_free: int = Field(..., ge=0)
    ot_ready: bool
    pm_rahat_empanelled: bool
    gjay_empanelled: bool
    updated_at: datetime


class HospitalReadinessUpdate(BaseModel):
    """Partial update payload to toggle ER readiness capabilities live."""

    has_ct: Optional[bool] = None
    has_blood_bank: Optional[bool] = None
    has_neuro: Optional[bool] = None
    icu_beds_free: Optional[int] = Field(default=None, ge=0, le=500)
    ot_ready: Optional[bool] = None
    pm_rahat_empanelled: Optional[bool] = None
    gjay_empanelled: Optional[bool] = None


class HospitalMatchCandidate(BaseModel):
    """Scored hospital candidate returned by the anti-referral routing engine."""

    hospital: HospitalOut
    distance_km: float
    eta_minutes: float
    suitability_score: float = Field(..., ge=0.0, le=100.0)
    is_referral_trap: bool
    missing_capabilities: list[str] = Field(default_factory=list)
    rationale: str


# ---------------------------------------------------------------------------
# 3. GeoJSON & Ambulances
# ---------------------------------------------------------------------------


class GeoJSONLineString(BaseModel):
    type: Literal["LineString"] = "LineString"
    coordinates: list[list[float]] = Field(
        ..., description="List of [lng, lat] coordinate pairs"
    )


class AmbulanceOut(BaseModel):
    """108 Emergency Ambulance state and route."""

    model_config = ConfigDict(from_attributes=True)

    corridor: str = "odisha-nh16"

    id: str
    callsign: str
    vehicle_type: Literal["ALS", "BLS"] = "ALS"
    base_station: str
    lat: float
    lng: float
    status: AmbulanceStatus
    assigned_incident_id: Optional[str] = None
    target_hospital_id: Optional[str] = None
    route_geojson: Optional[GeoJSONLineString] = None
    eta_minutes: Optional[float] = Field(default=None, ge=0.0)
    progress_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    updated_at: datetime


class AmbulanceLocationStepRequest(BaseModel):
    """Optional explicit coordinate update or simulation step advance."""

    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    advance_step_pct: float = Field(default=20.0, ge=0.0, le=100.0)


# ---------------------------------------------------------------------------
# 4. Triage, Legal Shield, PM-RAHAT & e-DAR / MIST
# ---------------------------------------------------------------------------


class TriageUpdateRequest(BaseModel):
    """Bystander DR-ABC / AVPU check inputs and optional post-creation scene updates."""

    avpu: AVPUState = AVPUState.A
    airway_ok: bool = True
    heavy_bleeding: bool = False
    helmet_on: bool = False
    lang: LanguageCode = LanguageCode.EN
    victim_count: Optional[int] = Field(default=None, ge=1, le=50)
    vehicle_type: Optional[str] = Field(default=None, max_length=40)


class TriageStepOut(BaseModel):
    order: int
    title: str
    instruction: str
    critical_warning: Optional[str] = None
    voice_text: str


class RahVeerShieldOut(BaseModel):
    law_reference: str
    scheme_name: str
    reward_inr: int
    headline: str
    protections: list[str]


class PMRahatEligibilityOut(BaseModel):
    eligible: bool
    scheme_name: str
    cashless_cap_inr: int
    golden_hour_window_hours: int
    hospital_empanelled: bool
    note: str


class EDARStubOut(BaseModel):
    """Structured MoRTH e-DAR + MIST Pre-Arrival ER handoff card."""

    edar_ref_id: str
    incident_id: str
    timestamp_utc: datetime
    coordinates: dict[str, float]
    mechanism: str
    severity: Severity
    mist_m: str  # Mechanism
    mist_i: str  # Injuries suspected
    mist_s: str  # Signs (AVPU / airway / bleeding)
    mist_t: str  # Treatment / Bystander stabilization given
    matched_hospital_name: Optional[str] = None
    eta_minutes: Optional[float] = None
    abha_id: Optional[str] = None
    blood_group: BloodGroup = BloodGroup.UNKNOWN
    pre_op_red_flags: list[str] = Field(default_factory=list)
    pre_auth_status: str = "DRAFT"


class TriageGuidanceOut(BaseModel):
    incident_id: str
    avpu: AVPUState
    airway_ok: bool
    heavy_bleeding: bool
    helmet_on: bool
    lang: LanguageCode
    computed_severity: Severity
    triage_state: str
    steps: list[TriageStepOut]
    summary_voice_text: str
    rah_veer_shield: RahVeerShieldOut
    pm_rahat_eligible: PMRahatEligibilityOut
    edar_stub: EDARStubOut


# ---------------------------------------------------------------------------
# 5. Incidents & Anti-Referral Routing
# ---------------------------------------------------------------------------


class IncidentCreate(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    severity: Severity = Severity.CRITICAL
    mechanism: IncidentMechanism = IncidentMechanism.TWO_WHEELER_COLLISION
    crash_probability: float = Field(default=0.92, ge=0.0, le=1.0)
    imu_score: float = Field(default=0.90, ge=0.0, le=1.0)
    audio_score: float = Field(default=0.85, ge=0.0, le=1.0)
    pothole_rejected: bool = False
    failure_flags: list[str] = Field(default_factory=list)
    avpu: AVPUState = AVPUState.V
    airway_ok: bool = True
    heavy_bleeding: bool = False
    helmet_on: bool = True
    lang: LanguageCode = LanguageCode.EN
    victim_count: int = Field(default=1, ge=1, le=50)
    vehicle_type: str = Field(default="TWO_WHEELER", max_length=40)
    blood_group: BloodGroup = Field(default=BloodGroup.UNKNOWN)
    pre_op_red_flags: list[str] = Field(default_factory=list)
    abha_id: Optional[str] = None
    medical_summary: Optional[str] = None
    medical_profile: Optional[MedicalProfileIn] = None


class IncidentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    corridor: str = "odisha-nh16"
    id: str
    tracking_token: Optional[str] = None
    lat: float
    lng: float
    severity: Severity
    mechanism: str
    status: IncidentStatus
    triage_state: str
    matched_hospital_id: Optional[str] = None
    nearest_hospital_id: Optional[str] = None
    referral_trap_avoided: bool = False
    offline_packet_b64: str
    crash_probability: float = 0.0
    imu_score: float = 0.0
    audio_score: float = 0.0
    pothole_rejected: bool = False
    failure_flags: list[str] = Field(default_factory=list)
    assigned_ambulance_id: Optional[str] = None
    matched_hospital_name: Optional[str] = None
    nearest_hospital_name: Optional[str] = None
    recommended_eta_minutes: Optional[float] = None
    nearest_eta_minutes: Optional[float] = None
    referral_trap_reason: Optional[str] = None
    recommended_route_geojson: Optional[GeoJSONLineString] = None
    nearest_route_geojson: Optional[GeoJSONLineString] = None
    avpu: AVPUState = AVPUState.V
    airway_ok: bool = True
    heavy_bleeding: bool = False
    helmet_on: bool = True
    victim_count: int = 1
    vehicle_type: str = "TWO_WHEELER"
    blood_group: BloodGroup = BloodGroup.UNKNOWN
    pre_op_red_flags: list[str] = Field(default_factory=list)
    abha_id: Optional[str] = None
    medical_summary: Optional[str] = None
    contact_alerts_sent: list[ContactAlertOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    cancel_deadline_at: Optional[datetime] = None


class IncidentDetailOut(IncidentOut):
    """Extended incident payload with candidate hospital matrix, ambulance, and triage."""

    hospital_candidates: list[HospitalMatchCandidate] = Field(default_factory=list)
    assigned_ambulance: Optional[AmbulanceOut] = None
    triage_guidance: Optional[TriageGuidanceOut] = None


class PublicIncidentTrackOut(BaseModel):
    """Scoped public view: strictly the caller's single incident, single assigned 108, and destination hospital."""

    incident: IncidentOut
    assigned_ambulance: Optional[AmbulanceOut] = None
    destination_hospital: Optional[HospitalOut] = None


class DispatchAssignmentOut(BaseModel):
    incident_id: str
    ambulance: Optional[AmbulanceOut] = None
    matched_hospital: HospitalOut
    nearest_hospital: Optional[HospitalOut] = None
    referral_trap_avoided: bool
    referral_trap_reason: Optional[str] = None
    recommended_route_geojson: Optional[GeoJSONLineString] = None
    nearest_route_geojson: Optional[GeoJSONLineString] = None
    recommended_eta_minutes: float
    nearest_eta_minutes: Optional[float] = None
    rerouted: bool = False


class HospitalReadinessResponse(BaseModel):
    hospital: HospitalOut
    rerouted_dispatches: list[DispatchAssignmentOut] = Field(default_factory=list)


class LifecycleEventOut(BaseModel):
    stage: str
    label: str
    actor_role: str
    note: str = ""
    timestamp: str


class IncidentLifecycleOut(BaseModel):
    incident_id: str
    current_status: str
    matched_hospital_id: Optional[str] = None
    matched_hospital_name: Optional[str] = None
    assigned_ambulance_id: Optional[str] = None
    hospital_ack_status: Literal["PENDING", "ACCEPTED", "DECLINED_REROUTED"] = "PENDING"
    hospital_ack_reason: str = ""
    declined_hospital_ids: list[str] = Field(default_factory=list)
    events: list[LifecycleEventOut] = Field(default_factory=list)


class HospitalResponseRequest(BaseModel):
    decision: Literal["ACCEPT", "DECLINE"]
    reason: str = Field(default="", max_length=240)


class LifecycleStageRequest(BaseModel):
    stage: Literal[
        "ACKNOWLEDGED",
        "EN_ROUTE_TO_HOSPITAL",
        "ARRIVED",
        "HANDOVER",
        "CLOSED",
    ]
    note: str = Field(default="", max_length=240)


# ---------------------------------------------------------------------------
# 6. Offline <160-byte SMS/QR SOS Packet (v1 29B & v2 31B with Medical Flag)
# ---------------------------------------------------------------------------


class OfflineSOSPacket(BaseModel):
    """Compact <160-byte offline SOS packet schema (v1=29B, v2=31B with 1-byte medical flags)."""

    version: int = Field(2, ge=1, le=15)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    severity: Severity = Severity.CRITICAL
    mechanism: IncidentMechanism = IncidentMechanism.TWO_WHEELER_COLLISION
    avpu: AVPUState = AVPUState.V
    airway_ok: bool = True
    heavy_bleeding: bool = False
    helmet_on: bool = False
    peak_g: float = Field(default=6.5, ge=0.0, le=50.0)
    timestamp_epoch_min: Optional[int] = Field(
        default=None, description="UTC Unix minutes since 2025-01-01"
    )
    blood_group: BloodGroup = Field(default=BloodGroup.UNKNOWN)
    medical_flags: list[str] = Field(default_factory=list)
    multi_victim: bool = Field(default=False)
    crc16: Optional[int] = Field(default=None, description="CRC-16-CCITT checksum")


class OfflineSOSEncodeResponse(BaseModel):
    packet_b64: str = Field(..., description="Compact SMS/QR payload (<160 bytes)")
    byte_length: int = Field(..., lt=160)
    crc16_hex: str
    payload: OfflineSOSPacket


class OfflineSOSDecodeRequest(BaseModel):
    packet_b64: str = Field(..., min_length=6, max_length=200)
    create_incident: bool = Field(default=True)

    @field_validator("packet_b64")
    @classmethod
    def strip_whitespace(cls, v: str) -> str:
        return v.strip()


class OfflineSOSDecodeResponse(BaseModel):
    valid_checksum: bool
    byte_length: int
    crc16_hex: str
    payload: OfflineSOSPacket
    blood_group: BloodGroup = BloodGroup.UNKNOWN
    medical_flags: list[str] = Field(default_factory=list)
    multi_victim: bool = False
    incident: Optional[IncidentOut] = None


# ---------------------------------------------------------------------------
# 7. Honest Accuracy & Failure Lab (/api/eval)
# ---------------------------------------------------------------------------


class DatasetSourceOut(BaseModel):
    name: str
    role: str
    license_or_attribution: str
    sample_count: int
    notes: str


class ConfusionMatrixOut(BaseModel):
    labels: list[str]
    matrix: list[list[int]]
    accuracy: float = Field(..., ge=0.0, le=1.0)
    crash_precision: float = Field(..., ge=0.0, le=1.0)
    crash_recall: float = Field(..., ge=0.0, le=1.0)
    crash_f1: float = Field(..., ge=0.0, le=1.0)


class FailureModeOut(BaseModel):
    id: str
    title: str
    condition: str
    observed_degradation: str
    mitigation: str


class EvalBenchmarkOut(BaseModel):
    model_version: str
    evaluated_at: datetime
    evaluated_windows: int
    dataset_sources: list[DatasetSourceOut]
    confusion_matrix: ConfusionMatrixOut
    pothole_false_positive_rate: float = Field(..., ge=0.0, le=1.0)
    harsh_brake_false_positive_rate: float = Field(..., ge=0.0, le=1.0)
    failure_modes: list[FailureModeOut]
    honest_limitations: list[str]
    baseline_comparison: Optional[dict[str, Any]] = None
    latency_ms: Optional[dict[str, Any]] = None


# ---------------------------------------------------------------------------
# 8. Health & Error Contracts
# ---------------------------------------------------------------------------


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    service: str = "prana-108-api"
    version: str = "0.1.0"
    database_ok: bool
    db_dialect: str = "sqlite"
    redis_connected: bool = False
    ws_pubsub_mode: Literal["redis", "local"] = "local"
    hospitals_seeded: int
    ambulances_seeded: int
    active_ws_clients: int
    timestamp: datetime = Field(default_factory=utc_now)


class APIErrorDetail(BaseModel):
    code: str
    message: str
    request_id: Optional[str] = None
    details: Optional[Any] = None


class APIErrorResponse(BaseModel):
    error: APIErrorDetail


# ---------------------------------------------------------------------------
# 9. WebSocket Event Envelope (/ws)
# ---------------------------------------------------------------------------


class WSEventEnvelope(BaseModel):
    """Canonical WebSocket broadcast envelope on /ws."""

    event: WSEventType
    timestamp: datetime = Field(default_factory=utc_now)
    request_id: Optional[str] = None
    data: dict[str, Any]


# Resolve forward references
CrashAssessmentResponse.model_rebuild()
NotifyContactsResponse.model_rebuild()
