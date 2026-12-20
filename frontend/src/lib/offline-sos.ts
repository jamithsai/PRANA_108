import type {
  AVPUState,
  BloodGroup,
  IncidentMechanism,
  OfflineSOSEncodeResponse,
  OfflineSOSPacket,
  Severity,
} from "./types";

const PACKET_PREFIX = "P108:";
const EPOCH_BASE_UNIX = Math.floor(Date.UTC(2025, 0, 1, 0, 0, 0) / 1000);

const SEVERITY_TO_INT: Record<Severity, number> = {
  CRITICAL: 0,
  URGENT: 1,
  MODERATE: 2,
};

const MECH_TO_INT: Record<IncidentMechanism, number> = {
  TWO_WHEELER_COLLISION: 0,
  HIGHWAY_HIGH_SPEED: 1,
  PEDESTRIAN_STRIKE: 2,
  ROLLOVER: 3,
  UNKNOWN: 4,
};

const AVPU_TO_INT: Record<AVPUState, number> = {
  A: 0,
  V: 1,
  P: 2,
  U: 3,
};

const BLOOD_GROUP_LIST: BloodGroup[] = [
  "UNKNOWN",
  "O+",
  "O-",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
];

const BLOOD_GROUP_TO_INT: Record<BloodGroup, number> = {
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

export function packMedicalByte(
  bloodGroup: BloodGroup = "UNKNOWN",
  medicalFlags: string[] = [],
  multiVictim = false
): number {
  const bgNibble = (BLOOD_GROUP_TO_INT[bloodGroup] ?? 0) & 0x0f;
  const upperSet = new Set(medicalFlags.map((f) => f.toUpperCase()));
  const multiBit = multiVictim ? 0x08 : 0;
  const thinnersBit =
    upperSet.has("ON_BLOOD_THINNERS") || upperSet.has("BLOOD_CLOT_DISORDER")
      ? 0x04
      : 0;
  const allergyBit =
    upperSet.has("DRUG_ALLERGY") || upperSet.has("ANESTHESIA_ALLERGY")
      ? 0x02
      : 0;
  const cardiacBit =
    upperSet.has("CARDIAC_OR_PREOP_RISK") ||
    upperSet.has("CARDIAC_IMPLANT") ||
    upperSet.has("DIABETES") ||
    upperSet.has("PREGNANT")
      ? 0x01
      : 0;
  return ((bgNibble << 4) | multiBit | thinnersBit | allergyBit | cardiacBit) & 0xff;
}

export function unpackMedicalByte(byteVal: number): {
  blood_group: BloodGroup;
  multi_victim: boolean;
  medical_flags: string[];
} {
  const bgNibble = (byteVal >> 4) & 0x0f;
  const blood_group = BLOOD_GROUP_LIST[bgNibble] ?? "UNKNOWN";
  const multi_victim = Boolean(byteVal & 0x08);
  const medical_flags: string[] = [];
  if (byteVal & 0x04) medical_flags.push("ON_BLOOD_THINNERS");
  if (byteVal & 0x02) medical_flags.push("DRUG_ALLERGY");
  if (byteVal & 0x01) medical_flags.push("CARDIAC_OR_PREOP_RISK");
  return { blood_group, multi_victim, medical_flags };
}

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

function toBase64UrlUnpadded(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Pure client-side <160-byte SOS encoder matching backend/app/services/offline_packet.py
 * byte-for-byte (v1 = 18B / 29 ASCII chars; v2 = 19B / 31 ASCII chars with 1-byte Medical & Multi-Victim Bitfield).
 */
export function encodeOfflineSOSLocal(
  packet: OfflineSOSPacket
): OfflineSOSEncodeResponse {
  const version = packet.version === 1 ? 1 : 2;
  const epochMin =
    packet.timestamp_epoch_min != null
      ? Math.max(0, Math.min(0xffffffff, Math.trunc(packet.timestamp_epoch_min)))
      : Math.max(0, Math.floor((Math.floor(Date.now() / 1000) - EPOCH_BASE_UNIX) / 60));

  const sevCode = SEVERITY_TO_INT[packet.severity] ?? 0;
  const mechCode = MECH_TO_INT[packet.mechanism] ?? 4;
  const avpuCode = AVPU_TO_INT[packet.avpu] ?? 1;

  const header =
    ((version & 0x0f) << 12) |
    ((sevCode & 0x03) << 10) |
    ((mechCode & 0x07) << 7) |
    ((avpuCode & 0x03) << 5) |
    ((packet.airway_ok ? 1 : 0) << 4) |
    ((packet.heavy_bleeding ? 1 : 0) << 3) |
    ((packet.helmet_on ? 1 : 0) << 2);

  const latMicro = Math.max(-90_000_000, Math.min(90_000_000, Math.round(packet.lat * 1_000_000)));
  const lngMicro = Math.max(-180_000_000, Math.min(180_000_000, Math.round(packet.lng * 1_000_000)));
  const peakGCenti = Math.max(0, Math.min(5000, Math.round(packet.peak_g * 100)));

  const totalBytes = version >= 2 ? 19 : 18;
  const full = new Uint8Array(totalBytes);
  const view = new DataView(full.buffer);
  view.setUint16(0, header, false);
  view.setInt32(2, latMicro, false);
  view.setInt32(6, lngMicro, false);
  view.setUint16(10, peakGCenti, false);
  view.setUint32(12, epochMin, false);

  const bloodGroup = packet.blood_group ?? "UNKNOWN";
  const medicalFlags = packet.medical_flags ?? [];
  const multiVictim = Boolean(packet.multi_victim);

  if (version >= 2) {
    full[16] = packMedicalByte(bloodGroup, medicalFlags, multiVictim);
    const checksum = crc16Ccitt(full.subarray(0, 17));
    view.setUint16(17, checksum, false);
    const token = `${PACKET_PREFIX}${toBase64UrlUnpadded(full)}`;
    const crcHex = checksum.toString(16).toUpperCase().padStart(4, "0");
    return {
      packet_b64: token,
      byte_length: token.length,
      crc16_hex: crcHex,
      payload: {
        ...packet,
        version: 2,
        lat: Number((latMicro / 1_000_000).toFixed(6)),
        lng: Number((lngMicro / 1_000_000).toFixed(6)),
        peak_g: Number((peakGCenti / 100).toFixed(2)),
        timestamp_epoch_min: epochMin,
        blood_group: bloodGroup,
        medical_flags: medicalFlags,
        multi_victim: multiVictim,
        crc16: checksum,
      },
    };
  }

  const checksum = crc16Ccitt(full.subarray(0, 16));
  view.setUint16(16, checksum, false);
  const token = `${PACKET_PREFIX}${toBase64UrlUnpadded(full)}`;
  const crcHex = checksum.toString(16).toUpperCase().padStart(4, "0");

  return {
    packet_b64: token,
    byte_length: token.length,
    crc16_hex: crcHex,
    payload: {
      ...packet,
      version: 1,
      lat: Number((latMicro / 1_000_000).toFixed(6)),
      lng: Number((lngMicro / 1_000_000).toFixed(6)),
      peak_g: Number((peakGCenti / 100).toFixed(2)),
      timestamp_epoch_min: epochMin,
      blood_group: "UNKNOWN",
      medical_flags: [],
      multi_victim: false,
      crc16: checksum,
    },
  };
}
