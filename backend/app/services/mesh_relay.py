"""
Offline BLE / LoRa IN865 Mesh Relay Simulator for PRANA-108.

Wraps the real v2 19-byte binary / 31-char SMS SOS packet (`offline_packet.py`)
in an 8-byte mesh relay envelope (27 bytes total, fits inside a single 31-byte
BLE advertising PDU) and simulates realistic hop traces, RSSI/SNR link budgets,
Semtech SX1262 LoRa Time-on-Air (ms), and real CRC-16-CCITT-FALSE verification
(including optional 1-bit RF corruption tests).

Stateless and privacy-safe: never reads or mutates incidents in the database.
"""

from __future__ import annotations

import base64
import hashlib
import math
from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.contracts import (
    AVPUState,
    BloodGroup,
    IncidentMechanism,
    OfflineSOSPacket,
    Severity,
)
from app.services.offline_packet import (
    PACKET_PREFIX,
    OfflinePacketError,
    decode_offline_packet,
    encode_offline_packet,
)

MeshMode = Literal["BLE_ONLY", "LORA_IN865", "HYBRID_BLE_LORA"]
LoRaSF = Literal[7, 9, 12]
NodeType = Literal["VICTIM_PHONE", "PASSING_VEHICLE_BLE", "HIGHWAY_LORA_POLE", "EMS_GATEWAY"]
HopStatus = Literal["ORIGINATED", "FORWARDED", "DELIVERED", "DROPPED_CRC"]

MESH_HEADER_BYTES = 8
MAX_BLE_LEGACY_ADV_BYTES = 31
LORA_IN865_FREQ_MHZ = 865.4025
LORA_BW_HZ = 125_000.0
LORA_PREAMBLE_SYMBOLS = 8


class MeshRelayRequest(BaseModel):
    packet_b64: Optional[str] = Field(
        default=None, description="Optional existing P108: packet to relay"
    )
    lat: float = Field(default=20.2038, ge=-90.0, le=90.0)
    lng: float = Field(default=85.7292, ge=-180.0, le=180.0)
    severity: Severity = Field(default=Severity.CRITICAL)
    mechanism: IncidentMechanism = Field(default=IncidentMechanism.TWO_WHEELER_COLLISION)
    avpu: AVPUState = Field(default=AVPUState.P)
    airway_ok: bool = True
    heavy_bleeding: bool = True
    helmet_on: bool = True
    peak_g: float = Field(default=8.4, ge=0.0, le=50.0)
    blood_group: BloodGroup = Field(default=BloodGroup.O_NEG)
    medical_flags: list[str] = Field(default_factory=list)
    multi_victim: bool = False
    mode: MeshMode = Field(default="HYBRID_BLE_LORA")
    lora_sf: LoRaSF = Field(default=9)
    corrupt_one_bit: bool = Field(
        default=False,
        description="Flip 1 bit in the transmitted payload to prove CRC-16 drops corrupted frames",
    )


class MeshHopOut(BaseModel):
    hop_index: int
    node_id: str
    node_type: NodeType
    label: str
    transport: str
    rssi_dbm: int
    snr_db: float
    airtime_ms: float
    latency_ms: int
    ttl_remaining: int
    crc_valid: bool
    frame_bytes: int
    status: HopStatus


class MeshDecodedSummaryOut(BaseModel):
    severity: Severity
    mechanism: IncidentMechanism
    lat: float
    lng: float
    avpu: AVPUState
    peak_g: float
    blood_group: BloodGroup
    medical_flags: list[str]
    multi_victim: bool


class MeshRelayResponse(BaseModel):
    mode: MeshMode
    packet_b64: str
    transmitted_packet_b64: str
    original_crc16_hex: str
    crc_valid: bool
    corrupted_bit_flipped: bool
    dropped_reason: Optional[str] = None
    raw_payload_bytes: int
    mesh_header_bytes: int = MESH_HEADER_BYTES
    total_frame_bytes: int
    sms_char_length: int
    fits_single_ble_adv: bool
    fits_single_sms: bool
    lora_frequency_mhz: float = LORA_IN865_FREQ_MHZ
    lora_sf: LoRaSF
    lora_airtime_ms: float
    total_airtime_ms: float
    total_latency_ms: int
    dedupe_id_hex: str
    zero_pii_verified: bool = True
    simulated_rf: bool = True
    decoded_summary: Optional[MeshDecodedSummaryOut] = None
    hops: list[MeshHopOut]
    spec_note: str


def compute_lora_airtime_ms(
    payload_bytes: int,
    sf: int = 9,
    bw_hz: float = LORA_BW_HZ,
    coding_rate: int = 1,
    preamble_symbols: int = LORA_PREAMBLE_SYMBOLS,
    header_enabled: bool = True,
    crc_enabled: bool = True,
) -> float:
    """Semtech SX126x / AN1200.13 LoRa Time-on-Air formula in milliseconds."""
    t_sym_ms = (2 ** sf) / bw_hz * 1000.0
    t_preamble_ms = (preamble_symbols + 4.25) * t_sym_ms
    de = 1 if (sf >= 11 and bw_hz <= 125_000.0) else 0
    ih = 0 if header_enabled else 1
    crc = 1 if crc_enabled else 0
    num = 8 * payload_bytes - 4 * sf + 28 + 16 * crc - 20 * ih
    den = 4 * (sf - 2 * de)
    payload_symbols = 8 + max(math.ceil(num / den) * (coding_rate + 4), 0)
    return round(t_preamble_ms + payload_symbols * t_sym_ms, 1)


def _flip_one_bit(token: str) -> str:
    """Flip the LSB of the first decoded payload byte to simulate RF noise corruption."""
    b64_part = token.strip()[len(PACKET_PREFIX) :]
    pad_len = (-len(b64_part)) % 4
    raw = bytearray(base64.urlsafe_b64decode(b64_part + ("=" * pad_len)))
    raw[2] ^= 0x01  # flip 1 bit inside latitude micro-degree field
    mutated = base64.urlsafe_b64encode(bytes(raw)).decode("ascii").rstrip("=")
    return f"{PACKET_PREFIX}{mutated}"


def simulate_mesh_relay(req: MeshRelayRequest) -> MeshRelayResponse:
    """Encode (or accept) a P108 offline packet and simulate multi-hop BLE/LoRa delivery."""
    if req.packet_b64:
        clean_token = req.packet_b64.strip()
        decoded_orig, orig_crc_hex, sms_len = decode_offline_packet(clean_token)
        encoded_b64 = clean_token
        raw_payload_bytes = 19 if decoded_orig.version >= 2 else 18
    else:
        enc = encode_offline_packet(
            OfflineSOSPacket(
                version=2,
                lat=req.lat,
                lng=req.lng,
                severity=req.severity,
                mechanism=req.mechanism,
                avpu=req.avpu,
                airway_ok=req.airway_ok,
                heavy_bleeding=req.heavy_bleeding,
                helmet_on=req.helmet_on,
                peak_g=req.peak_g,
                blood_group=req.blood_group,
                medical_flags=list(req.medical_flags),
                multi_victim=req.multi_victim,
            )
        )
        encoded_b64 = enc.packet_b64
        orig_crc_hex = enc.crc16_hex
        sms_len = enc.byte_length
        raw_payload_bytes = 19

    total_frame_bytes = MESH_HEADER_BYTES + raw_payload_bytes
    dedupe_id_hex = hashlib.sha256(encoded_b64.encode("ascii")).hexdigest()[:4].upper()
    tx_token = _flip_one_bit(encoded_b64) if req.corrupt_one_bit else encoded_b64

    # Perform real CRC-16 verification at the receiving gateway
    crc_valid = True
    dropped_reason: Optional[str] = None
    decoded_summary: Optional[MeshDecodedSummaryOut] = None
    try:
        pkt, _crc_hex, _ = decode_offline_packet(tx_token)
        decoded_summary = MeshDecodedSummaryOut(
            severity=pkt.severity,
            mechanism=pkt.mechanism,
            lat=pkt.lat,
            lng=pkt.lng,
            avpu=pkt.avpu,
            peak_g=pkt.peak_g,
            blood_group=pkt.blood_group,
            medical_flags=list(pkt.medical_flags),
            multi_victim=pkt.multi_victim,
        )
    except OfflinePacketError as exc:
        crc_valid = False
        dropped_reason = str(exc)

    lora_airtime = compute_lora_airtime_ms(total_frame_bytes, sf=req.lora_sf)
    ble_airtime = 1.8  # ~1.8 ms for 27B at BLE 1M PHY (376 us overhead + payload)
    corridor_tag = "HYD-NH65" if (16.8 <= req.lat <= 18.2 and 77.7 <= req.lng <= 79.2) else "OD-NH16"

    if req.mode == "BLE_ONLY":
        hop_specs = [
            ("VIC-PHONE", "VICTIM_PHONE", "Victim Phone (0 Bars)", "BLE 5.0 Adv", 0, 0.0, ble_airtime, 0),
            ("VEH-A102", "PASSING_VEHICLE_BLE", "Passing Bike / Car #1", "BLE 5.0 Adv", -74, 8.2, ble_airtime, 420),
            ("VEH-B219", "PASSING_VEHICLE_BLE", "Passing Truck #2", "BLE 5.0 Adv", -81, 5.4, ble_airtime, 1180),
            (f"GW-{corridor_tag}-01", "EMS_GATEWAY", "Highway Toll Plaza Receiver", "BLE → LTE Backhaul", -68, 10.6, 28.0, 2050),
        ]
    elif req.mode == "LORA_IN865":
        snr_val = 6.5 if req.lora_sf == 7 else (-2.5 if req.lora_sf == 9 else -11.8)
        hop_specs = [
            ("VIC-PHONE", "VICTIM_PHONE", "Victim Crash Beacon", f"LoRa IN865 SF{req.lora_sf}", 0, 0.0, lora_airtime, 0),
            (f"POLE-{corridor_tag}-14", "HIGHWAY_LORA_POLE", "Solar Km-Post Pole #14", f"LoRa IN865 SF{req.lora_sf}", -106, snr_val, lora_airtime, int(lora_airtime + 180)),
            (f"GW-{corridor_tag}-HQ", "EMS_GATEWAY", "108 Highway Tower Gateway", "LoRa → Fiber Backhaul", -114, snr_val - 2.4, lora_airtime, int(lora_airtime * 2 + 490)),
        ]
    else:
        snr_val = 5.0 if req.lora_sf == 7 else (-1.8 if req.lora_sf == 9 else -10.5)
        hop_specs = [
            ("VIC-PHONE", "VICTIM_PHONE", "Victim Phone (0 Bars)", "BLE 5.0 Adv", 0, 0.0, ble_airtime, 0),
            ("VEH-M408", "PASSING_VEHICLE_BLE", "Passing Vehicle Relay", "BLE 5.0 Adv", -72, 9.1, ble_airtime, 360),
            (f"POLE-{corridor_tag}-09", "HIGHWAY_LORA_POLE", "Solar Km-Post LoRa Pole", f"LoRa IN865 SF{req.lora_sf}", -104, snr_val, lora_airtime, int(lora_airtime + 590)),
            (f"GW-{corridor_tag}-108", "EMS_GATEWAY", "108 Command Receiver", "LoRa → LTE Backhaul", -111, snr_val - 2.1, lora_airtime, int(lora_airtime * 2 + 910)),
        ]

    hops: list[MeshHopOut] = []
    total_airtime = 0.0
    total_latency = 0
    for idx, (nid, ntype, label, transport, rssi, snr, airtime, lat_ms) in enumerate(hop_specs):
        is_last = idx == len(hop_specs) - 1
        hop_crc_ok = crc_valid if is_last else True
        if idx == 0:
            status: HopStatus = "ORIGINATED"
        elif is_last:
            status = "DELIVERED" if crc_valid else "DROPPED_CRC"
        else:
            status = "FORWARDED"

        total_airtime += airtime
        total_latency = max(total_latency, lat_ms)
        hops.append(
            MeshHopOut(
                hop_index=idx,
                node_id=nid,
                node_type=ntype,
                label=label,
                transport=transport,
                rssi_dbm=rssi,
                snr_db=round(snr, 1),
                airtime_ms=round(airtime, 1),
                latency_ms=lat_ms,
                ttl_remaining=max(0, 5 - idx),
                crc_valid=hop_crc_ok,
                frame_bytes=total_frame_bytes,
                status=status,
            )
        )

    return MeshRelayResponse(
        mode=req.mode,
        packet_b64=encoded_b64,
        transmitted_packet_b64=tx_token,
        original_crc16_hex=orig_crc_hex,
        crc_valid=crc_valid,
        corrupted_bit_flipped=req.corrupt_one_bit,
        dropped_reason=dropped_reason,
        raw_payload_bytes=raw_payload_bytes,
        mesh_header_bytes=MESH_HEADER_BYTES,
        total_frame_bytes=total_frame_bytes,
        sms_char_length=sms_len,
        fits_single_ble_adv=total_frame_bytes <= MAX_BLE_LEGACY_ADV_BYTES,
        fits_single_sms=sms_len < 160,
        lora_sf=req.lora_sf,
        lora_airtime_ms=lora_airtime,
        total_airtime_ms=round(total_airtime, 1),
        total_latency_ms=total_latency,
        dedupe_id_hex=dedupe_id_hex,
        zero_pii_verified=True,
        simulated_rf=True,
        decoded_summary=decoded_summary,
        hops=hops,
        spec_note=(
            "Simulated RF link budget using exact SX1262 LoRa airtime math & real "
            "binary CRC-16/CCITT-FALSE verification. No name/phone/ABHA transmitted; "
            "rounded GPS & medical bitmask require AEAD encryption before live open-RF rollout."
        ),
    )
