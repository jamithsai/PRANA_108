export type Severity = "CRITICAL" | "URGENT" | "MODERATE";

export type CrashClassification =
  | "CRASH"
  | "POTHOLE_BUMP"
  | "HARSH_BRAKE"
  | "NORMAL";

export type IncidentMechanism =
  | "TWO_WHEELER_COLLISION"
  | "HIGHWAY_HIGH_SPEED"
  | "PEDESTRIAN_STRIKE"
  | "ROLLOVER"
  | "UNKNOWN";

export type IncidentStatus =
  | "PENDING_CONFIRMATION"
  | "ACTIVE"
  | "ACKNOWLEDGED"
  | "DISPATCHED"
  | "EN_ROUTE_TO_HOSPITAL"
  | "ARRIVED"
  | "HANDOVER"
  | "CLOSED"
  | "CANCELLED";

export type AVPUState = "A" | "V" | "P" | "U";

export type LanguageCode = "en" | "hi" | "or" | "te";

export type CorridorId = "odisha-nh16" | "hyderabad-nh65";

export type BloodGroup =
  | "O+"
  | "O-"
  | "A+"
  | "A-"
  | "B+"
  | "B-"
  | "AB+"
  | "AB-"
  | "UNKNOWN";

export type VehicleType = "TWO_WHEELER" | "CAR" | "HEAVY_VEHICLE";

export type AmbulanceStatus =
  | "AVAILABLE"
  | "DISPATCHED"
  | "EN_ROUTE"
  | "ON_SCENE"
  | "TRANSPORTING";

export type FacilityType =
  | "LEVEL_1_TRAUMA"
  | "TERTIARY_HOSPITAL"
  | "DISTRICT_HOSPITAL"
  | "CHC"
  | "PHC";

export type WSEventType =
  | "incident.created"
  | "triage.updated"
  | "dispatch.assigned"
  | "hospital.capacity_changed"
  | "ambulance.location"
  | "offline_sos.decoded"
  | "incident.cancelled"
  | "contacts.alerted";

export interface EmergencyContactIn {
  name: string;
  relation: string;
  phone: string;
}

export interface EmergencyContactOut {
  name: string;
  relation: string;
  phone: string;
}

export interface MedicalProfileIn {
  id?: string | null;
  full_name: string;
  age?: number | null;
  phone?: string | null;
  blood_group: BloodGroup;
  abha_id?: string | null;
  surgical_red_flags: string[];
  allergies: string;
  medications: string;
  medical_notes: string;
  contacts: EmergencyContactIn[];
  auto_alert_contacts: boolean;
}

export interface MedicalProfileOut {
  id: string;
  full_name: string;
  age: number | null;
  phone: string | null;
  blood_group: BloodGroup;
  abha_id: string | null;
  surgical_red_flags: string[];
  allergies: string;
  medications: string;
  medical_notes: string;
  contacts: EmergencyContactOut[];
  auto_alert_contacts: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContactAlertOut {
  contact_name: string;
  relation: string;
  phone: string;
  channel: "SMS_GATEWAY" | "NATIVE_SMS";
  status: "ALERTED";
  message_preview: string;
  sent_at: string;
}

export interface NotifyContactsRequest {
  contacts: EmergencyContactIn[];
  profile_id?: string | null;
  channel?: "SMS_GATEWAY" | "NATIVE_SMS";
  blood_group?: BloodGroup | null;
  pre_op_red_flags?: string[] | null;
  abha_id?: string | null;
  medical_summary?: string | null;
}

export interface NotifyContactsResponse {
  incident_id: string;
  alerts_sent: ContactAlertOut[];
  incident: IncidentOut | null;
}

export interface SafetyCheckMissedRequest {
  lat?: number;
  lng?: number;
  profile_id?: string | null;
  medical_profile?: MedicalProfileIn | null;
  victim_count?: number;
  vehicle_type?: string;
  lang?: LanguageCode;
  notes?: string;
}

export interface SafetyCheckGpsPoint {
  lat: number;
  lng: number;
}

export interface SafetyCheckStepRequest {
  stage: 1 | 2 | 3;
  lat: number;
  lng: number;
  previous_gps: SafetyCheckGpsPoint[];
  on_highway?: boolean;
  gps_moved_threshold_m?: number;
  profile_id?: string | null;
  medical_profile?: MedicalProfileIn | null;
  victim_count?: number;
  vehicle_type?: string;
  lang?: LanguageCode;
}

export interface SafetyCheckStepResponse {
  status: string;
  stage: number;
  max_stages: number;
  family_alerts_sent: ContactAlertOut[];
  dispatch_triggered: boolean;
  highway_team_alerted: boolean;
  gps_stationary: boolean;
  max_distance_moved_m: number;
  next_reminder_minutes: number | null;
  message: string;
  incident: IncidentOut | null;
}

export interface IMUSample {
  t_ms: number;
  ax: number;
  ay: number;
  az: number;
  gx?: number;
  gy?: number;
  gz?: number;
}

export interface IMUKinematicsFeatures {
  peak_g: number;
  jerk_max: number;
  delta_v: number;
  post_impact_stillness: number;
  pitch_roll_delta: number;
  vertical_impulse_ratio: number;
  duration_ms: number;
}

export interface AudioFeaturesInput {
  rms_energy: number;
  peak_db: number;
  zero_crossing_rate: number;
  spectral_centroid_hz: number;
  high_freq_burst_ratio: number;
  low_freq_thud_ratio: number;
  mfcc_summary?: number[] | null;
  wav_base64?: string | null;
  ambient_rain_noise: boolean;
}

export interface TelemetryIngestRequest {
  lat: number;
  lng: number;
  speed_kmh: number;
  imu_samples?: IMUSample[] | null;
  imu_features?: IMUKinematicsFeatures | null;
  audio_features?: AudioFeaturesInput | null;
  device_mount_loose?: boolean;
  network_dead_zone?: boolean;
  mechanism_hint?: IncidentMechanism;
  lang?: LanguageCode;
  auto_create_incident?: boolean;
  victim_count?: number;
  vehicle_type?: string;
  medical_profile?: MedicalProfileIn | null;
}

export interface GeoJSONLineString {
  type: "LineString";
  coordinates: [number, number][];
}

export interface HospitalOut {
  corridor?: string;
  id: string;
  name: string;
  facility_type: FacilityType;
  corridor_zone: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  trauma_level: 1 | 2 | 3 | 0;
  has_ct: boolean;
  has_blood_bank: boolean;
  has_neuro: boolean;
  icu_beds_free: number;
  ot_ready: boolean;
  pm_rahat_empanelled: boolean;
  gjay_empanelled: boolean;
  updated_at: string;
}

export interface HospitalReadinessUpdate {
  has_ct?: boolean;
  has_blood_bank?: boolean;
  has_neuro?: boolean;
  icu_beds_free?: number;
  ot_ready?: boolean;
  pm_rahat_empanelled?: boolean;
  gjay_empanelled?: boolean;
}

export interface HospitalMatchCandidate {
  hospital: HospitalOut;
  distance_km: number;
  eta_minutes: number;
  suitability_score: number;
  is_referral_trap: boolean;
  missing_capabilities: string[];
  rationale: string;
}

export interface AmbulanceOut {
  corridor?: string;
  id: string;
  callsign: string;
  vehicle_type: "ALS" | "BLS";
  base_station: string;
  lat: number;
  lng: number;
  status: AmbulanceStatus;
  assigned_incident_id: string | null;
  target_hospital_id: string | null;
  route_geojson: GeoJSONLineString | null;
  eta_minutes: number | null;
  progress_pct: number;
  updated_at: string;
}

export interface AmbulanceLocationStepRequest {
  lat?: number | null;
  lng?: number | null;
  advance_step_pct?: number;
}

export type SignalState = "CLEARED" | "GREEN_LOCKED" | "HOLD_QUEUE" | "STANDBY";

export interface GreenCorridorSignalOut {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
  order: number;
  distance_from_start_km: number;
  distance_from_ambulance_km: number;
  eta_seconds: number;
  state: SignalState;
  preemption_window: string;
  estimated_saved_sec: number;
}

export interface GreenCorridorPlanOut {
  incident_id: string;
  corridor: string;
  corridor_label: string;
  ambulance_id: string | null;
  ambulance_callsign: string | null;
  ambulance_progress_pct: number;
  matched_hospital_name: string | null;
  control_desk: string;
  wave_active: boolean;
  manual_override: boolean;
  simulated_wave: boolean;
  total_signals: number;
  green_locked_count: number;
  cleared_count: number;
  estimated_time_saved_sec: number;
  next_signal_name: string | null;
  next_signal_eta_sec: number | null;
  police_dispatch_preview: string;
  integration_note: string;
  updated_at: string;
  signals: GreenCorridorSignalOut[];
}

export interface TriageUpdateRequest {
  avpu: AVPUState;
  airway_ok: boolean;
  heavy_bleeding: boolean;
  helmet_on: boolean;
  lang: LanguageCode;
  victim_count?: number;
  vehicle_type?: VehicleType;
}

export interface TriageStepOut {
  order: number;
  title: string;
  instruction: string;
  critical_warning: string | null;
  voice_text: string;
}

export interface RahVeerShieldOut {
  law_reference: string;
  scheme_name: string;
  reward_inr: number;
  headline: string;
  protections: string[];
}

export interface PMRahatEligibilityOut {
  eligible: boolean;
  scheme_name: string;
  cashless_cap_inr: number;
  golden_hour_window_hours: number;
  hospital_empanelled: boolean;
  note: string;
}

export interface EDARStubOut {
  edar_ref_id: string;
  incident_id: string;
  timestamp_utc: string;
  coordinates: { lat: number; lng: number };
  mechanism: string;
  severity: Severity;
  mist_m: string;
  mist_i: string;
  mist_s: string;
  mist_t: string;
  matched_hospital_name: string | null;
  eta_minutes: number | null;
  abha_id?: string | null;
  blood_group?: BloodGroup;
  pre_op_red_flags?: string[];
  pre_auth_status?: string;
}

export interface TriageGuidanceOut {
  incident_id: string;
  avpu: AVPUState;
  airway_ok: boolean;
  heavy_bleeding: boolean;
  helmet_on: boolean;
  lang: LanguageCode;
  computed_severity: Severity;
  triage_state: string;
  steps: TriageStepOut[];
  summary_voice_text: string;
  rah_veer_shield: RahVeerShieldOut;
  pm_rahat_eligible: PMRahatEligibilityOut;
  edar_stub: EDARStubOut;
}

export interface IncidentCreate {
  lat: number;
  lng: number;
  severity?: Severity;
  mechanism?: IncidentMechanism;
  crash_probability?: number;
  imu_score?: number;
  audio_score?: number;
  pothole_rejected?: boolean;
  failure_flags?: string[];
  avpu?: AVPUState;
  airway_ok?: boolean;
  heavy_bleeding?: boolean;
  helmet_on?: boolean;
  lang?: LanguageCode;
  victim_count?: number;
  vehicle_type?: string;
  blood_group?: BloodGroup;
  pre_op_red_flags?: string[];
  abha_id?: string | null;
  medical_summary?: string | null;
  medical_profile?: MedicalProfileIn | null;
}

export interface IncidentOut {
  corridor?: string;
  id: string;
  tracking_token?: string | null;
  lat: number;
  lng: number;
  severity: Severity;
  mechanism: string;
  status: IncidentStatus;
  triage_state: string;
  matched_hospital_id: string | null;
  nearest_hospital_id: string | null;
  referral_trap_avoided: boolean;
  offline_packet_b64: string;
  crash_probability: number;
  imu_score: number;
  audio_score: number;
  pothole_rejected: boolean;
  failure_flags: string[];
  assigned_ambulance_id: string | null;
  matched_hospital_name: string | null;
  nearest_hospital_name: string | null;
  recommended_eta_minutes: number | null;
  nearest_eta_minutes: number | null;
  referral_trap_reason: string | null;
  recommended_route_geojson: GeoJSONLineString | null;
  nearest_route_geojson: GeoJSONLineString | null;
  avpu: AVPUState;
  airway_ok: boolean;
  heavy_bleeding: boolean;
  helmet_on: boolean;
  victim_count: number;
  vehicle_type: string;
  blood_group: BloodGroup;
  pre_op_red_flags: string[];
  abha_id: string | null;
  medical_summary: string | null;
  contact_alerts_sent: ContactAlertOut[];
  created_at: string;
  updated_at: string;
  cancel_deadline_at: string | null;
}

export interface IncidentDetailOut extends IncidentOut {
  hospital_candidates: HospitalMatchCandidate[];
  assigned_ambulance: AmbulanceOut | null;
  triage_guidance: TriageGuidanceOut | null;
}

export interface PublicIncidentTrackOut {
  incident: IncidentOut;
  assigned_ambulance: AmbulanceOut | null;
  destination_hospital: HospitalOut | null;
}

export interface CrashAssessmentResponse {
  classification: CrashClassification;
  crash_probability: number;
  imu_score: number;
  audio_score: number;
  pothole_rejected: boolean;
  audio_dominant_class:
    | "crash"
    | "tire"
    | "scream"
    | "ambulance"
    | "road_noise"
    | "unknown";
  kinematics: IMUKinematicsFeatures;
  failure_flags: string[];
  explanation: string;
  incident: IncidentOut | null;
}

export interface DispatchAssignmentOut {
  incident_id: string;
  ambulance: AmbulanceOut | null;
  matched_hospital: HospitalOut;
  nearest_hospital: HospitalOut | null;
  referral_trap_avoided: boolean;
  referral_trap_reason: string | null;
  recommended_route_geojson: GeoJSONLineString | null;
  nearest_route_geojson: GeoJSONLineString | null;
  recommended_eta_minutes: number;
  nearest_eta_minutes: number | null;
  rerouted: boolean;
}

export interface HospitalReadinessResponse {
  hospital: HospitalOut;
  rerouted_dispatches: DispatchAssignmentOut[];
}

export interface LifecycleEventOut {
  stage: string;
  label: string;
  actor_role: string;
  note: string;
  timestamp: string;
}

export interface IncidentLifecycleOut {
  incident_id: string;
  current_status: string;
  matched_hospital_id: string | null;
  matched_hospital_name: string | null;
  assigned_ambulance_id: string | null;
  hospital_ack_status: "PENDING" | "ACCEPTED" | "DECLINED_REROUTED";
  hospital_ack_reason: string;
  declined_hospital_ids: string[];
  events: LifecycleEventOut[];
}

export interface HospitalResponseRequest {
  decision: "ACCEPT" | "DECLINE";
  reason?: string;
}

export type LifecycleStageTarget =
  | "ACKNOWLEDGED"
  | "EN_ROUTE_TO_HOSPITAL"
  | "ARRIVED"
  | "HANDOVER"
  | "CLOSED";

export interface LifecycleStageRequest {
  stage: LifecycleStageTarget;
  note?: string;
}

export interface OfflineSOSPacket {
  version: number;
  lat: number;
  lng: number;
  severity: Severity;
  mechanism: IncidentMechanism;
  avpu: AVPUState;
  airway_ok: boolean;
  heavy_bleeding: boolean;
  helmet_on: boolean;
  peak_g: number;
  timestamp_epoch_min?: number | null;
  blood_group?: BloodGroup;
  medical_flags?: string[];
  multi_victim?: boolean;
  crc16?: number | null;
}

export interface OfflineSOSEncodeResponse {
  packet_b64: string;
  byte_length: number;
  crc16_hex: string;
  payload: OfflineSOSPacket;
}

export interface OfflineSOSDecodeRequest {
  packet_b64: string;
  create_incident?: boolean;
}

export interface OfflineSOSDecodeResponse {
  valid_checksum: boolean;
  byte_length: number;
  crc16_hex: string;
  payload: OfflineSOSPacket;
  blood_group: BloodGroup;
  medical_flags: string[];
  multi_victim: boolean;
  incident: IncidentOut | null;
}

export type MeshMode = "BLE_ONLY" | "LORA_IN865" | "HYBRID_BLE_LORA";
export type LoRaSF = 7 | 9 | 12;

export interface MeshRelayRequest {
  packet_b64?: string | null;
  lat?: number;
  lng?: number;
  severity?: Severity;
  mechanism?: IncidentMechanism;
  avpu?: AVPUState;
  airway_ok?: boolean;
  heavy_bleeding?: boolean;
  helmet_on?: boolean;
  peak_g?: number;
  blood_group?: BloodGroup;
  medical_flags?: string[];
  multi_victim?: boolean;
  mode?: MeshMode;
  lora_sf?: LoRaSF;
  corrupt_one_bit?: boolean;
}

export interface MeshHopOut {
  hop_index: number;
  node_id: string;
  node_type:
    | "VICTIM_PHONE"
    | "PASSING_VEHICLE_BLE"
    | "HIGHWAY_LORA_POLE"
    | "EMS_GATEWAY";
  label: string;
  transport: string;
  rssi_dbm: number;
  snr_db: number;
  airtime_ms: number;
  latency_ms: number;
  ttl_remaining: number;
  crc_valid: boolean;
  frame_bytes: number;
  status: "ORIGINATED" | "FORWARDED" | "DELIVERED" | "DROPPED_CRC";
}

export interface MeshDecodedSummaryOut {
  severity: Severity;
  mechanism: IncidentMechanism;
  lat: number;
  lng: number;
  avpu: AVPUState;
  peak_g: number;
  blood_group: BloodGroup;
  medical_flags: string[];
  multi_victim: boolean;
}

export interface MeshRelayResponse {
  mode: MeshMode;
  packet_b64: string;
  transmitted_packet_b64: string;
  original_crc16_hex: string;
  crc_valid: boolean;
  corrupted_bit_flipped: boolean;
  dropped_reason: string | null;
  raw_payload_bytes: number;
  mesh_header_bytes: number;
  total_frame_bytes: number;
  sms_char_length: number;
  fits_single_ble_adv: boolean;
  fits_single_sms: boolean;
  lora_frequency_mhz: number;
  lora_sf: LoRaSF;
  lora_airtime_ms: number;
  total_airtime_ms: number;
  total_latency_ms: number;
  dedupe_id_hex: string;
  zero_pii_verified: boolean;
  simulated_rf: boolean;
  decoded_summary: MeshDecodedSummaryOut | null;
  hops: MeshHopOut[];
  spec_note: string;
}

export interface DatasetSourceOut {
  name: string;
  role: string;
  license_or_attribution: string;
  sample_count: number;
  notes: string;
}

export interface ConfusionMatrixOut {
  labels: string[];
  matrix: number[][];
  accuracy: number;
  crash_precision: number;
  crash_recall: number;
  crash_f1: number;
}

export interface FailureModeOut {
  id: string;
  title: string;
  condition: string;
  observed_degradation: string;
  mitigation: string;
}

export interface BaselineComparisonOut {
  name: string;
  evaluated_trials: number;
  binary_accuracy: number;
  crash_precision: number;
  crash_recall: number;
  crash_f1: number;
  false_alarms: number;
}

export interface LatencyMetricsOut {
  imu_median_ms: number;
  imu_p95_ms: number;
  audio_median_ms: number;
  audio_p95_ms: number;
  runs: number;
  runtime: string;
}

export interface EvalBenchmarkOut {
  model_version: string;
  evaluated_at: string;
  evaluated_windows: number;
  dataset_sources: DatasetSourceOut[];
  confusion_matrix: ConfusionMatrixOut;
  pothole_false_positive_rate: number;
  harsh_brake_false_positive_rate: number;
  failure_modes: FailureModeOut[];
  honest_limitations: string[];
  baseline_comparison?: BaselineComparisonOut | null;
  latency_ms?: LatencyMetricsOut | null;
}

export interface HealthOut {
  status: "ok" | "degraded";
  service: string;
  version: string;
  database_ok: boolean;
  db_dialect?: string;
  redis_connected?: boolean;
  ws_pubsub_mode?: "redis" | "local";
  hospitals_seeded: number;
  ambulances_seeded: number;
  active_ws_clients: number;
  timestamp: string;
}

export interface APIErrorResponse {
  error: {
    code: string;
    message: string;
    request_id?: string | null;
    details?: unknown;
  };
}

export interface WSEventEnvelope<T = Record<string, unknown>> {
  event: WSEventType;
  timestamp: string;
  request_id?: string | null;
  data: T;
}
