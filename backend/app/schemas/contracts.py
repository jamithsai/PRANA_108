"""Pydantic v2 API, ML, Clinical Routing, Triage, Offline SOS, and WebSocket contracts for PRANA-108."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal, Optional, Union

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
    DISPATCHED = "DISPATCHED"
    EN_ROUTE_TO_HOSPITAL = "EN_ROUTE_TO_HOSPITAL"
    ARRIVED = "ARRIVED"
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
        default=None, description="Optional compact MFCC mean vector"
    )
    wav_base64: Optional[str] = Field(
        default=None, description="Optional short mono WAV clip encoded in base64"
    )
    ambient_rain_noise: bool = Field(
        default=False, description="Flag if heavy rain/wind masking is detected"
    )


class TelemetryIngestRequest(BaseModel):
    """Payload sent from bystander/vehicle edge PWA or scenario simulator."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    speed_kmh: float = Field(0.0, ge=0.0, le=300.0)
    imu_samples: Optional[list[IMUSample]] = Field(default=None)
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
    """Trauma center or peripheral PHC/CHC on the NH-16 corridor."""

    model_config = ConfigDict(from_attributes=True)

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
    """Bystander DR-ABC / AVPU check inputs."""

    avpu: AVPUState = AVPUState.A
    airway_ok: bool = True
    heavy_bleeding: bool = False
    helmet_on: bool = False
    lang: LanguageCode = LanguageCode.EN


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


class IncidentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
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
    created_at: datetime
    updated_at: datetime
    cancel_deadline_at: Optional[datetime] = None


class IncidentDetailOut(IncidentOut):
    """Extended incident payload with candidate hospital matrix, ambulance, and triage."""

    hospital_candidates: list[HospitalMatchCandidate] = Field(default_factory=list)
    assigned_ambulance: Optional[AmbulanceOut] = None
    triage_guidance: Optional[TriageGuidanceOut] = None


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


# ---------------------------------------------------------------------------
# 6. Offline <160-byte SMS/QR SOS Packet
# ---------------------------------------------------------------------------


class OfflineSOSPacket(BaseModel):
    """Compact <160-byte offline SOS packet schema."""

    version: int = Field(1, ge=1, le=15)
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


# ---------------------------------------------------------------------------
# 8. Health & Error Contracts
# ---------------------------------------------------------------------------


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    service: str = "prana-108-api"
    version: str = "0.1.0"
    database_ok: bool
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
