import type { CorridorId, LanguageCode } from "../types/contracts";

export interface CorridorMeta {
  id: CorridorId;
  shortLabel: string;
  label: string;
  subtitle: string;
  defaultLang: LanguageCode;
  primaryCrash: { lat: number; lng: number; label: string };
}

export const MOBILE_CORRIDORS: Record<CorridorId, CorridorMeta> = {
  "odisha-nh16": {
    id: "odisha-nh16",
    shortLabel: "OD · NH-16",
    label: "Odisha NH-16 (Khordha–BBSR–Cuttack)",
    subtitle: "ODISHA NH-16 CORRIDOR",
    defaultLang: "or",
    primaryCrash: {
      lat: 20.2038,
      lng: 85.7292,
      label: "Janla / Pitapalli · NH-16",
    },
  },
  "hyderabad-nh65": {
    id: "hyderabad-nh65",
    shortLabel: "HYD · NH-65",
    label: "Hyderabad NH-65 / NH-44 / ORR",
    subtitle: "HYDERABAD NH-65/ORR",
    defaultLang: "te",
    primaryCrash: {
      lat: 17.329,
      lng: 78.6025,
      label: "Hayathnagar · NH-65 East",
    },
  },
};

export const DEMO_ACCOUNTS = [
  {
    label: "108 Crew · Odisha",
    email: "dispatch@prana108.in",
    password: "Prana108!Amb",
    roleTag: "AMBULANCE 108",
  },
  {
    label: "108 Crew · Hyderabad",
    email: "dispatch.hyd@prana108.in",
    password: "Prana108!HydAmb",
    roleTag: "TS-108 CREW",
  },
  {
    label: "AIIMS BBSR ER",
    email: "er.aiims@prana108.in",
    password: "Prana108!Aiims",
    roleTag: "TRAUMA ER",
  },
  {
    label: "NIMS HYD ER",
    email: "er.nims@prana108.in",
    password: "Prana108!Nims",
    roleTag: "TRAUMA ER",
  },
] as const;

export const BLOOD_GROUPS = [
  "UNKNOWN",
  "O+",
  "O-",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
] as const;

export const SURGICAL_RED_FLAGS = [
  { code: "ON_BLOOD_THINNERS", label: "Blood Thinners" },
  { code: "BLOOD_CLOT_DISORDER", label: "Clotting Disorder" },
  { code: "DRUG_ALLERGY", label: "Drug Allergy" },
  { code: "DIABETES", label: "Diabetes" },
  { code: "HEART_CONDITION", label: "Heart / Cardiac" },
  { code: "ASTHMA_RESPIRATORY", label: "Asthma" },
] as const;
