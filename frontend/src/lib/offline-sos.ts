import type {
  AVPUState,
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
 * byte-for-byte so rural 2G / zero-data dead zones still produce CRC-16 verified packets.
 */
export function encodeOfflineSOSLocal(
  packet: OfflineSOSPacket
): OfflineSOSEncodeResponse {
  const epochMin =
    packet.timestamp_epoch_min != null
      ? Math.max(0, Math.min(0xffffffff, Math.trunc(packet.timestamp_epoch_min)))
      : Math.max(0, Math.floor((Math.floor(Date.now() / 1000) - EPOCH_BASE_UNIX) / 60));

  const sevCode = SEVERITY_TO_INT[packet.severity] ?? 0;
  const mechCode = MECH_TO_INT[packet.mechanism] ?? 4;
  const avpuCode = AVPU_TO_INT[packet.avpu] ?? 1;

  const header =
    ((packet.version & 0x0f) << 12) |
    ((sevCode & 0x03) << 10) |
    ((mechCode & 0x07) << 7) |
    ((avpuCode & 0x03) << 5) |
    ((packet.airway_ok ? 1 : 0) << 4) |
    ((packet.heavy_bleeding ? 1 : 0) << 3) |
    ((packet.helmet_on ? 1 : 0) << 2);

  const latMicro = Math.max(-90_000_000, Math.min(90_000_000, Math.round(packet.lat * 1_000_000)));
  const lngMicro = Math.max(-180_000_000, Math.min(180_000_000, Math.round(packet.lng * 1_000_000)));
  const peakGCenti = Math.max(0, Math.min(5000, Math.round(packet.peak_g * 100)));

  const full = new Uint8Array(18);
  const view = new DataView(full.buffer);
  view.setUint16(0, header, false);
  view.setInt32(2, latMicro, false);
  view.setInt32(6, lngMicro, false);
  view.setUint16(10, peakGCenti, false);
  view.setUint32(12, epochMin, false);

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
      lat: Number((latMicro / 1_000_000).toFixed(6)),
      lng: Number((lngMicro / 1_000_000).toFixed(6)),
      peak_g: Number((peakGCenti / 100).toFixed(2)),
      timestamp_epoch_min: epochMin,
      crc16: checksum,
    },
  };
}
