import type {
  AVPUState,
  BloodGroup,
  IncidentMechanism,
  OfflineSOSEncodeResponse,
  OfflineSOSPacket,
  Severity,
} from "../types/contracts";

export const PACKET_PREFIX = "P108:";
export const EPOCH_BASE_UNIX = Math.floor(Date.UTC(2025, 0, 1, 0, 0, 0) / 1000);

const SEVERITY_TO_INT: Record<Severity, number> = {
  CRITICAL: 0,
  URGENT: 1,
  MODERATE: 2,
};

const INT_TO_SEVERITY: Record<number, Severity> = {
  0: "CRITICAL",
  1: "URGENT",
  2: "MODERATE",
};

const MECH_TO_INT: Record<IncidentMechanism, number> = {
  TWO_WHEELER_COLLISION: 0,
  HIGHWAY_HIGH_SPEED: 1,
  PEDESTRIAN_STRIKE: 2,
  ROLLOVER: 3,
  UNKNOWN: 4,
};

const INT_TO_MECH: Record<number, IncidentMechanism> = {
  0: "TWO_WHEELER_COLLISION",
  1: "HIGHWAY_HIGH_SPEED",
  2: "PEDESTRIAN_STRIKE",
  3: "ROLLOVER",
  4: "UNKNOWN",
};

const AVPU_TO_INT: Record<AVPUState, number> = {
  A: 0,
  V: 1,
  P: 2,
  U: 3,
};

const INT_TO_AVPU: Record<number, AVPUState> = {
  0: "A",
  1: "V",
  2: "P",
  3: "U",
};

const BLOOD_TO_INT: Record<BloodGroup, number> = {
  UNKNOWN: 0,
  "O+": 1,
  "O-": 2,
  "A+": 3,
  "A-": 4,
  "B+": 5,
  "B-": 6,
  "AB+": 7,
  "AB-": 8,
};

const INT_TO_BLOOD: Record<number, BloodGroup> = {
  0: "UNKNOWN",
  1: "O+",
  2: "O-",
  3: "A+",
  4: "A-",
  5: "B+",
  6: "B-",
  7: "AB+",
  8: "AB-",
};

const FLAG_MULTI_VICTIM = 0x08;
const FLAG_BLOOD_THINNER = 0x04;
const FLAG_DRUG_ALLERGY = 0x02;
const FLAG_PREOP_CHRONIC = 0x01;

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function crc16Ccitt(data: Uint8Array, init = 0xffff): number {
  let crc = init;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

export function packMedicalByte(
  bloodGroup: BloodGroup = "UNKNOWN",
  medicalFlags: string[] = [],
  multiVictim = false
): number {
  const bloodCode = (BLOOD_TO_INT[bloodGroup] ?? 0) & 0x0f;
  const normalized = new Set(
    medicalFlags.map((f) => f.trim().toUpperCase()).filter(Boolean)
  );
  let flagBits = 0;
  if (multiVictim || normalized.has("MULTI_VICTIM")) {
    flagBits |= FLAG_MULTI_VICTIM;
  }
  if (
    normalized.has("ON_BLOOD_THINNERS") ||
    normalized.has("BLOOD_CLOT_DISORDER") ||
    normalized.has("BLOOD_CLOT_OR_THINNER")
  ) {
    flagBits |= FLAG_BLOOD_THINNER;
  }
  if (normalized.has("DRUG_ALLERGY") || normalized.has("ANESTHESIA_ALLERGY")) {
    flagBits |= FLAG_DRUG_ALLERGY;
  }
  if (
    normalized.has("CARDIAC_IMPLANT") ||
    normalized.has("DIABETES") ||
    normalized.has("PREGNANT") ||
    normalized.has("CARDIAC_OR_PREOP_RISK")
  ) {
    flagBits |= FLAG_PREOP_CHRONIC;
  }
  return (bloodCode << 4) | flagBits;
}

export function unpackMedicalByte(medicalByte: number): {
  bloodGroup: BloodGroup;
  medicalFlags: string[];
  multiVictim: boolean;
} {
  const bloodCode = (medicalByte >> 4) & 0x0f;
  const flagBits = medicalByte & 0x0f;
  const flags: string[] = [];
  if (flagBits & FLAG_BLOOD_THINNER) flags.push("ON_BLOOD_THINNERS");
  if (flagBits & FLAG_DRUG_ALLERGY) flags.push("DRUG_ALLERGY");
  if (flagBits & FLAG_PREOP_CHRONIC) flags.push("CARDIAC_OR_PREOP_RISK");
  return {
    bloodGroup: INT_TO_BLOOD[bloodCode] ?? "UNKNOWN",
    medicalFlags: flags,
    multiVictim: Boolean(flagBits & FLAG_MULTI_VICTIM),
  };
}

export function toBase64UrlUnpadded(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;

    out += BASE64URL_ALPHABET[(triplet >> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triplet >> 12) & 0x3f];
    if (hasB1) out += BASE64URL_ALPHABET[(triplet >> 6) & 0x3f];
    if (hasB2) out += BASE64URL_ALPHABET[triplet & 0x3f];
  }
  return out;
}

export function fromBase64UrlUnpadded(b64: string): Uint8Array {
  const clean = b64.replace(/=+$/, "");
  const byteLen = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(byteLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64URL_ALPHABET.indexOf(clean[i]);
    const c1 = BASE64URL_ALPHABET.indexOf(clean[i + 1] ?? "");
    const c2 = i + 2 < clean.length ? BASE64URL_ALPHABET.indexOf(clean[i + 2]) : 0;
    const c3 = i + 3 < clean.length ? BASE64URL_ALPHABET.indexOf(clean[i + 3]) : 0;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error("Invalid base64url character in P108 packet");
    }
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triplet & 0xff;
  }

  return out;
}

/**
 * Pure client-side <160-byte SOS encoder matching backend/app/services/offline_packet.py
 * byte-for-byte:
 * - v1: 18 binary bytes -> "P108:" + 24 = 29 ASCII bytes
 * - v2: 19 binary bytes -> "P108:" + 26 = 31 ASCII bytes (1-byte blood group + pre-op/multi-victim flags)
 */
export function encodeOfflineSOSLocal(
  packet: OfflineSOSPacket
): OfflineSOSEncodeResponse {
  const epochMin =
    packet.timestamp_epoch_min != null
      ? Math.max(0, Math.min(0xffffffff, Math.trunc(packet.timestamp_epoch_min)))
      : Math.max(
          0,
          Math.floor((Math.floor(Date.now() / 1000) - EPOCH_BASE_UNIX) / 60)
        );

  const hasV2Medical =
    (packet.blood_group && packet.blood_group !== "UNKNOWN") ||
    Boolean(packet.medical_flags?.length) ||
    Boolean(packet.multi_victim);
  const useV2 = packet.version >= 2 || hasV2Medical;
  const effectiveVersion = useV2 ? Math.max(2, packet.version) : 1;

  const sevCode = SEVERITY_TO_INT[packet.severity] ?? 0;
  const mechCode = MECH_TO_INT[packet.mechanism] ?? 4;
  const avpuCode = AVPU_TO_INT[packet.avpu] ?? 1;

  const header =
    ((effectiveVersion & 0x0f) << 12) |
    ((sevCode & 0x03) << 10) |
    ((mechCode & 0x07) << 7) |
    ((avpuCode & 0x03) << 5) |
    ((packet.airway_ok ? 1 : 0) << 4) |
    ((packet.heavy_bleeding ? 1 : 0) << 3) |
    ((packet.helmet_on ? 1 : 0) << 2);

  const latMicro = Math.max(
    -90_000_000,
    Math.min(90_000_000, Math.round(packet.lat * 1_000_000))
  );
  const lngMicro = Math.max(
    -180_000_000,
    Math.min(180_000_000, Math.round(packet.lng * 1_000_000))
  );
  const peakGCenti = Math.max(
    0,
    Math.min(5000, Math.round(packet.peak_g * 100))
  );

  const full = new Uint8Array(useV2 ? 19 : 18);
  const view = new DataView(full.buffer);
  view.setUint16(0, header, false);
  view.setInt32(2, latMicro, false);
  view.setInt32(6, lngMicro, false);
  view.setUint16(10, peakGCenti, false);
  view.setUint32(12, epochMin, false);

  let decodedBlood: BloodGroup = "UNKNOWN";
  let decodedFlags: string[] = [];
  let decodedMulti = false;
  if (useV2) {
    const medByte = packMedicalByte(
      packet.blood_group ?? "UNKNOWN",
      packet.medical_flags ?? [],
      Boolean(packet.multi_victim)
    );
    view.setUint8(16, medByte);
    const unpacked = unpackMedicalByte(medByte);
    decodedBlood = unpacked.bloodGroup;
    decodedFlags = unpacked.medicalFlags;
    decodedMulti = unpacked.multiVictim;
    const checksum = crc16Ccitt(full.subarray(0, 17));
    view.setUint16(17, checksum, false);
  } else {
    const checksum = crc16Ccitt(full.subarray(0, 16));
    view.setUint16(16, checksum, false);
  }

  const checksum = view.getUint16(useV2 ? 17 : 16, false);
  const token = `${PACKET_PREFIX}${toBase64UrlUnpadded(full)}`;
  const crcHex = checksum.toString(16).toUpperCase().padStart(4, "0");

  return {
    packet_b64: token,
    byte_length: token.length,
    crc16_hex: crcHex,
    fits_single_sms: token.length < 160,
    payload: {
      ...packet,
      version: effectiveVersion,
      lat: Number((latMicro / 1_000_000).toFixed(6)),
      lng: Number((lngMicro / 1_000_000).toFixed(6)),
      peak_g: Number((peakGCenti / 100).toFixed(2)),
      timestamp_epoch_min: epochMin,
      blood_group: decodedBlood,
      medical_flags: decodedFlags,
      multi_victim: decodedMulti,
      crc16: checksum,
    },
  };
}

export function decodeOfflineSOSLocal(token: string): {
  validChecksum: boolean;
  crc16Hex: string;
  byteLength: number;
  payload: OfflineSOSPacket;
} {
  const cleaned = token.trim();
  if (!cleaned.startsWith(PACKET_PREFIX)) {
    throw new Error(`Invalid packet prefix; expected '${PACKET_PREFIX}'`);
  }
  const b64Part = cleaned.slice(PACKET_PREFIX.length);
  if (!b64Part) {
    throw new Error("Empty packet payload");
  }
  const raw = fromBase64UrlUnpadded(b64Part);
  if (raw.length !== 18 && raw.length !== 19) {
    throw new Error(`Unexpected packet size ${raw.length}B (expected 18B or 19B)`);
  }

  const isV2 = raw.length === 19;
  const bodyEnd = isV2 ? 17 : 16;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const expectedCrc = view.getUint16(bodyEnd, false);
  const actualCrc = crc16Ccitt(raw.subarray(0, bodyEnd));
  if (actualCrc !== expectedCrc) {
    throw new Error(
      `CRC-16 mismatch: expected ${expectedCrc
        .toString(16)
        .toUpperCase()
        .padStart(4, "0")}, got ${actualCrc
        .toString(16)
        .toUpperCase()
        .padStart(4, "0")}`
    );
  }

  const header = view.getUint16(0, false);
  const latMicro = view.getInt32(2, false);
  const lngMicro = view.getInt32(6, false);
  const peakGCenti = view.getUint16(10, false);
  const epochMin = view.getUint32(12, false);
  const med = isV2
    ? unpackMedicalByte(view.getUint8(16))
    : { bloodGroup: "UNKNOWN" as BloodGroup, medicalFlags: [] as string[], multiVictim: false };

  const version = (header >> 12) & 0x0f;
  const sevCode = (header >> 10) & 0x03;
  const mechCode = (header >> 7) & 0x07;
  const avpuCode = (header >> 5) & 0x03;
  const airway_ok = Boolean((header >> 4) & 0x01);
  const heavy_bleeding = Boolean((header >> 3) & 0x01);
  const helmet_on = Boolean((header >> 2) & 0x01);

  return {
    validChecksum: true,
    crc16Hex: actualCrc.toString(16).toUpperCase().padStart(4, "0"),
    byteLength: cleaned.length,
    payload: {
      version,
      lat: Number((latMicro / 1_000_000).toFixed(6)),
      lng: Number((lngMicro / 1_000_000).toFixed(6)),
      severity: INT_TO_SEVERITY[sevCode] ?? "CRITICAL",
      mechanism: INT_TO_MECH[mechCode] ?? "UNKNOWN",
      avpu: INT_TO_AVPU[avpuCode] ?? "V",
      airway_ok,
      heavy_bleeding,
      helmet_on,
      peak_g: Number((peakGCenti / 100).toFixed(2)),
      timestamp_epoch_min: epochMin,
      blood_group: med.bloodGroup,
      medical_flags: med.medicalFlags,
      multi_victim: med.multiVictim,
      crc16: actualCrc,
    },
  };
}
