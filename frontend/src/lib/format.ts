import type { AVPUState, IncidentStatus } from "./types";

const AVPU_LABELS: Record<AVPUState, string> = {
  A: "Awake & Alert",
  V: "Responds to Voice",
  P: "Responds to Pain",
  U: "Unconscious",
};

const MECHANISM_LABELS: Record<string, string> = {
  TWO_WHEELER_COLLISION: "Two-Wheeler Collision",
  HIGHWAY_HIGH_SPEED: "High-Speed Highway Impact",
  PEDESTRIAN_STRIKE: "Pedestrian Impact",
  ROLLOVER: "Vehicle Rollover",
  UNKNOWN: "Road Trauma Incident",
};

const STATUS_LABELS: Record<IncidentStatus, string> = {
  PENDING_CONFIRMATION: "Waiting 10s Confirm",
  ACTIVE: "Needs Dispatch",
  ACKNOWLEDGED: "Acknowledged by 108",
  DISPATCHED: "108 Dispatched",
  EN_ROUTE_TO_HOSPITAL: "En Route to ER",
  ARRIVED: "Arrived at ER",
  HANDOVER: "ER Handover Done",
  CLOSED: "Episode Closed",
  CANCELLED: "Cancelled",
};

export const SURGICAL_RED_FLAG_OPTIONS: { code: string; label: string }[] = [
  { code: "ON_BLOOD_THINNERS", label: "On Blood Thinners" },
  { code: "BLOOD_CLOT_DISORDER", label: "Blood Clot Disorder" },
  { code: "DRUG_ALLERGY", label: "Drug / Anesthesia Allergy" },
  { code: "DIABETES", label: "Diabetes" },
  { code: "CARDIAC_IMPLANT", label: "Cardiac Implant" },
  { code: "PREGNANT", label: "Pregnant" },
];

const RED_FLAG_LABEL_MAP: Record<string, string> = {
  ON_BLOOD_THINNERS: "On Blood Thinners",
  BLOOD_CLOT_DISORDER: "Blood Clot Disorder",
  DRUG_ALLERGY: "Drug / Anesthesia Allergy",
  DIABETES: "Diabetes",
  CARDIAC_IMPLANT: "Cardiac Implant",
  PREGNANT: "Pregnant",
  CARDIAC_OR_PREOP_RISK: "Cardiac / Pre-Op Risk",
};

const VEHICLE_LABELS: Record<string, string> = {
  TWO_WHEELER: "Two-Wheeler",
  CAR: "Car / SUV",
  HEAVY_VEHICLE: "Heavy Vehicle / Truck",
};

export function formatMechanism(raw: string): string {
  return MECHANISM_LABELS[raw] || raw.replaceAll("_", " ");
}

export function formatIncidentStatus(status: IncidentStatus): string {
  return STATUS_LABELS[status] || status;
}

export function formatRedFlag(code: string): string {
  return RED_FLAG_LABEL_MAP[code] || code.replaceAll("_", " ");
}

export function formatVehicleType(raw?: string | null): string {
  if (!raw) return "Two-Wheeler";
  return VEHICLE_LABELS[raw] || raw.replaceAll("_", " ");
}

export function formatTriageSummary(opts: {
  triageState?: string;
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
}): string {
  const parts: string[] = [AVPU_LABELS[opts.avpu] || `Level ${opts.avpu}`];
  parts.push(opts.airwayOk ? "Airway Clear" : "Airway Blocked");
  parts.push(opts.heavyBleeding ? "Heavy Bleeding" : "No Major Bleeding");
  parts.push(opts.helmetOn ? "Helmet On" : "No Helmet");

  if (opts.triageState && opts.triageState.includes("SPINAL")) {
    parts.push("Neck/Spine Caution");
  }
  return parts.join(" · ");
}

export function formatNH16Stretch(lat: number, lng: number): string {
  // Hyderabad NH-65 / NH-44 / ORR
  if (lat >= 16.8 && lat <= 18.2 && lng >= 77.7 && lng <= 79.2) {
    if (lng >= 78.64) return "Ghatkesar ORR East";
    if (lng >= 78.57) return "Hayathnagar · NH-65 East";
    if (lng >= 78.52) return "LB Nagar · NH-65";
    if (lat <= 17.3) return "Shamshabad · NH-44 Airport";
    if (lng <= 78.31) return "Patancheru · NH-65 West";
    if (lng <= 78.39) return "Gachibowli · ORR West";
    if (lng >= 78.47) return "Secunderabad / NH-44";
    return "Punjagutta / Jubilee Hills";
  }
  // Odisha NH-16
  if (lat >= 20.31 || lng >= 85.85) return "Pahala / Phulnakhara Stretch";
  if (lat >= 20.248 && lng >= 85.755) return "Tamando / Khandagiri Stretch";
  if (lat <= 20.165 || lng <= 85.615) return "Tangi Highway Corridor";
  if (lat <= 20.195 || lng <= 85.67) return "Khordha Bypass Stretch";
  return "Pitapalli / Janla Stretch";
}
