"""Compact <160-byte offline SMS/QR SOS packet encoder & decoder (v1 29B & v2 31B with Medical Flag)."""

from __future__ import annotations

import base64
import struct
from datetime import datetime, timezone
from typing import List, Tuple

from app.schemas.contracts import (
    AVPUState,
    BloodGroup,
    IncidentMechanism,
    OfflineSOSPacket,
    OfflineSOSEncodeResponse,
    Severity,
)

PACKET_PREFIX = "P108:"
EPOCH_BASE_UNIX = int(datetime(2025, 1, 1, 0, 0, 0, tzinfo=timezone.utc).timestamp())
RAW_V1_BODY_STRUCT = struct.Struct(">HiiHI")
RAW_V1_FULL_STRUCT = struct.Struct(">HiiHIH")
RAW_V2_BODY_STRUCT = struct.Struct(">HiiHIB")
RAW_V2_FULL_STRUCT = struct.Struct(">HiiHIBH")

_SEVERITY_TO_INT = {
    Severity.CRITICAL: 0,
    Severity.URGENT: 1,
    Severity.MODERATE: 2,
}
_INT_TO_SEVERITY = {v: k for k, v in _SEVERITY_TO_INT.items()}

_MECH_TO_INT = {
    IncidentMechanism.TWO_WHEELER_COLLISION: 0,
    IncidentMechanism.HIGHWAY_HIGH_SPEED: 1,
    IncidentMechanism.PEDESTRIAN_STRIKE: 2,
    IncidentMechanism.ROLLOVER: 3,
    IncidentMechanism.UNKNOWN: 4,
}
_INT_TO_MECH = {v: k for k, v in _MECH_TO_INT.items()}

_AVPU_TO_INT = {
    AVPUState.A: 0,
    AVPUState.V: 1,
    AVPUState.P: 2,
    AVPUState.U: 3,
}
_INT_TO_AVPU = {v: k for k, v in _AVPU_TO_INT.items()}

_BLOOD_TO_INT = {
    BloodGroup.UNKNOWN: 0,
    BloodGroup.O_POS: 1,
    BloodGroup.O_NEG: 2,
    BloodGroup.A_POS: 3,
    BloodGroup.A_NEG: 4,
    BloodGroup.B_POS: 5,
    BloodGroup.B_NEG: 6,
    BloodGroup.AB_POS: 7,
    BloodGroup.AB_NEG: 8,
}
_INT_TO_BLOOD = {v: k for k, v in _BLOOD_TO_INT.items()}

FLAG_MULTI_VICTIM = 0x08
FLAG_BLOOD_THINNER = 0x04
FLAG_DRUG_ALLERGY = 0x02
FLAG_PREOP_CHRONIC = 0x01


class OfflinePacketError(ValueError):
    """Raised when an offline SOS packet fails format, length, or CRC validation."""


def crc16_ccitt(data: bytes, init: int = 0xFFFF) -> int:
    """Compute CRC-16-CCITT-FALSE checksum over `data`."""
    crc = init
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def current_epoch_minutes() -> int:
    """Minutes elapsed since 2025-01-01T00:00:00Z."""
    now_ts = int(datetime.now(timezone.utc).timestamp())
    return max(0, (now_ts - EPOCH_BASE_UNIX) // 60)


def pack_medical_byte(
    blood_group: BloodGroup,
    medical_flags: List[str],
    multi_victim: bool,
) -> int:
    """Pack 4-bit blood group (bits 7..4) and 4-bit surgical/multi-victim flags (bits 3..0)."""
    blood_code = _BLOOD_TO_INT.get(blood_group, 0) & 0x0F
    normalized = {f.strip().upper() for f in medical_flags if f and f.strip()}

    flag_bits = 0
    if multi_victim or "MULTI_VICTIM" in normalized:
        flag_bits |= FLAG_MULTI_VICTIM
    if normalized & {"ON_BLOOD_THINNERS", "BLOOD_CLOT_DISORDER", "BLOOD_CLOT_OR_THINNER"}:
        flag_bits |= FLAG_BLOOD_THINNER
    if normalized & {"DRUG_ALLERGY", "ANESTHESIA_ALLERGY"}:
        flag_bits |= FLAG_DRUG_ALLERGY
    if normalized & {"CARDIAC_IMPLANT", "DIABETES", "PREGNANT", "CARDIAC_OR_PREOP_RISK"}:
        flag_bits |= FLAG_PREOP_CHRONIC

    return (blood_code << 4) | flag_bits


def unpack_medical_byte(medical_byte: int) -> Tuple[BloodGroup, List[str], bool]:
    """Unpack 1-byte medical & multi-victim bitfield into (blood_group, medical_flags, multi_victim)."""
    blood_code = (medical_byte >> 4) & 0x0F
    flag_bits = medical_byte & 0x0F
    blood_group = _INT_TO_BLOOD.get(blood_code, BloodGroup.UNKNOWN)
    multi_victim = bool(flag_bits & FLAG_MULTI_VICTIM)
    flags: List[str] = []
    if flag_bits & FLAG_BLOOD_THINNER:
        flags.append("ON_BLOOD_THINNERS")
    if flag_bits & FLAG_DRUG_ALLERGY:
        flags.append("DRUG_ALLERGY")
    if flag_bits & FLAG_PREOP_CHRONIC:
        flags.append("CARDIAC_OR_PREOP_RISK")
    return blood_group, flags, multi_victim


def encode_offline_packet(packet: OfflineSOSPacket) -> OfflineSOSEncodeResponse:
    """Encode an OfflineSOSPacket into a compact <160-byte base64url string with CRC-16.

    - Encodes v1 (18B raw -> 29 chars) only when `version == 1` and no v2 medical/multi-victim fields are set.
    - Encodes v2 (19B raw -> 31 chars) otherwise, embedding the 1-byte blood group + pre-op/multi-victim flag.
    """
    epoch_min = (
        packet.timestamp_epoch_min
        if packet.timestamp_epoch_min is not None
        else current_epoch_minutes()
    )
    epoch_min = max(0, min(0xFFFFFFFF, int(epoch_min)))

    has_v2_medical = (
        packet.blood_group != BloodGroup.UNKNOWN
        or bool(packet.medical_flags)
        or packet.multi_victim
    )
    use_v2 = packet.version >= 2 or has_v2_medical
    effective_version = max(2, packet.version) if use_v2 else 1

    sev_code = _SEVERITY_TO_INT[packet.severity]
    mech_code = _MECH_TO_INT.get(packet.mechanism, 4)
    avpu_code = _AVPU_TO_INT[packet.avpu]

    header = (
        ((effective_version & 0x0F) << 12)
        | ((sev_code & 0x03) << 10)
        | ((mech_code & 0x07) << 7)
        | ((avpu_code & 0x03) << 5)
        | ((1 if packet.airway_ok else 0) << 4)
        | ((1 if packet.heavy_bleeding else 0) << 3)
        | ((1 if packet.helmet_on else 0) << 2)
    )

    lat_micro = max(-90_000_000, min(90_000_000, round(packet.lat * 1_000_000)))
    lng_micro = max(-180_000_000, min(180_000_000, round(packet.lng * 1_000_000)))
    peak_g_centi = max(0, min(5000, round(packet.peak_g * 100)))

    if use_v2:
        medical_byte = pack_medical_byte(
            packet.blood_group, packet.medical_flags, packet.multi_victim
        )
        body = RAW_V2_BODY_STRUCT.pack(
            header, lat_micro, lng_micro, peak_g_centi, epoch_min, medical_byte
        )
        decoded_blood, decoded_flags, decoded_multi = unpack_medical_byte(medical_byte)
    else:
        body = RAW_V1_BODY_STRUCT.pack(header, lat_micro, lng_micro, peak_g_centi, epoch_min)
        decoded_blood, decoded_flags, decoded_multi = BloodGroup.UNKNOWN, [], False

    checksum = crc16_ccitt(body)
    full_bytes = body + struct.pack(">H", checksum)

    b64 = base64.urlsafe_b64encode(full_bytes).decode("ascii").rstrip("=")
    token = f"{PACKET_PREFIX}{b64}"
    byte_length = len(token.encode("ascii"))
    if byte_length >= 160:
        raise OfflinePacketError(f"Encoded packet exceeded 160 bytes ({byte_length}B)")

    resolved_payload = packet.model_copy(
        update={
            "version": effective_version,
            "lat": round(lat_micro / 1_000_000, 6),
            "lng": round(lng_micro / 1_000_000, 6),
            "peak_g": round(peak_g_centi / 100.0, 2),
            "timestamp_epoch_min": epoch_min,
            "blood_group": decoded_blood,
            "medical_flags": decoded_flags,
            "multi_victim": decoded_multi,
            "crc16": checksum,
        }
    )

    return OfflineSOSEncodeResponse(
        packet_b64=token,
        byte_length=byte_length,
        crc16_hex=f"{checksum:04X}",
        payload=resolved_payload,
    )


def decode_offline_packet(token: str) -> Tuple[OfflineSOSPacket, str, int]:
    """Decode and CRC-verify a v1 (18B/29ch) or v2 (19B/31ch) compact SOS packet string.

    Returns (OfflineSOSPacket, crc16_hex, byte_length).
    Raises OfflinePacketError on malformed input or checksum mismatch.
    """
    cleaned = token.strip()
    if not cleaned.startswith(PACKET_PREFIX):
        raise OfflinePacketError(f"Invalid packet prefix; expected '{PACKET_PREFIX}'")

    b64_part = cleaned[len(PACKET_PREFIX) :]
    if not b64_part:
        raise OfflinePacketError("Empty packet payload")

    pad_len = (-len(b64_part)) % 4
    try:
        raw = base64.urlsafe_b64decode(b64_part + ("=" * pad_len))
    except Exception as exc:
        raise OfflinePacketError("Invalid base64url encoding") from exc

    if len(raw) == RAW_V1_FULL_STRUCT.size:
        body = raw[: RAW_V1_BODY_STRUCT.size]
        (expected_crc,) = struct.unpack(">H", raw[RAW_V1_BODY_STRUCT.size :])
        actual_crc = crc16_ccitt(body)
        if actual_crc != expected_crc:
            raise OfflinePacketError(
                f"CRC-16 mismatch: expected {expected_crc:04X}, got {actual_crc:04X}"
            )
        header, lat_micro, lng_micro, peak_g_centi, epoch_min = RAW_V1_BODY_STRUCT.unpack(body)
        blood_group, medical_flags, multi_victim = BloodGroup.UNKNOWN, [], False
    elif len(raw) == RAW_V2_FULL_STRUCT.size:
        body = raw[: RAW_V2_BODY_STRUCT.size]
        (expected_crc,) = struct.unpack(">H", raw[RAW_V2_BODY_STRUCT.size :])
        actual_crc = crc16_ccitt(body)
        if actual_crc != expected_crc:
            raise OfflinePacketError(
                f"CRC-16 mismatch: expected {expected_crc:04X}, got {actual_crc:04X}"
            )
        header, lat_micro, lng_micro, peak_g_centi, epoch_min, medical_byte = (
            RAW_V2_BODY_STRUCT.unpack(body)
        )
        blood_group, medical_flags, multi_victim = unpack_medical_byte(medical_byte)
    else:
        raise OfflinePacketError(
            f"Unexpected packet size {len(raw)}B (expected {RAW_V1_FULL_STRUCT.size}B or {RAW_V2_FULL_STRUCT.size}B)"
        )

    version = (header >> 12) & 0x0F
    sev_code = (header >> 10) & 0x03
    mech_code = (header >> 7) & 0x07
    avpu_code = (header >> 5) & 0x03
    airway_ok = bool((header >> 4) & 0x01)
    heavy_bleeding = bool((header >> 3) & 0x01)
    helmet_on = bool((header >> 2) & 0x01)

    if version < 1:
        raise OfflinePacketError(f"Unsupported packet version {version}")
    if sev_code not in _INT_TO_SEVERITY:
        raise OfflinePacketError(f"Unknown severity code {sev_code}")

    lat = lat_micro / 1_000_000.0
    lng = lng_micro / 1_000_000.0
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise OfflinePacketError("Decoded coordinates out of WGS84 bounds")

    packet = OfflineSOSPacket(
        version=version,
        lat=lat,
        lng=lng,
        severity=_INT_TO_SEVERITY[sev_code],
        mechanism=_INT_TO_MECH.get(mech_code, IncidentMechanism.UNKNOWN),
        avpu=_INT_TO_AVPU[avpu_code],
        airway_ok=airway_ok,
        heavy_bleeding=heavy_bleeding,
        helmet_on=helmet_on,
        peak_g=round(peak_g_centi / 100.0, 2),
        timestamp_epoch_min=epoch_min,
        blood_group=blood_group,
        medical_flags=medical_flags,
        multi_victim=multi_victim,
        crc16=actual_crc,
    )
    return packet, f"{actual_crc:04X}", len(cleaned.encode("ascii"))
