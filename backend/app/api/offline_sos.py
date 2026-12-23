"""Offline <160-Byte SMS/QR SOS Packet Router (v1 29B & v2 31B Medical Flag)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.incidents import create_and_dispatch_incident
from app.db.database import get_db
from app.schemas.contracts import (
    IncidentOut,
    LanguageCode,
    OfflineSOSDecodeRequest,
    OfflineSOSDecodeResponse,
    OfflineSOSEncodeResponse,
    OfflineSOSPacket,
    WSEventType,
)
from app.services.mesh_relay import MeshRelayRequest, MeshRelayResponse, simulate_mesh_relay
from app.services.offline_packet import decode_offline_packet, encode_offline_packet
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api/offline-sos", tags=["offline-sos"])


@router.post("/encode", response_model=OfflineSOSEncodeResponse)
def encode_sos_packet(payload: OfflineSOSPacket) -> OfflineSOSEncodeResponse:
    return encode_offline_packet(payload)


@router.post("/mesh-relay", response_model=MeshRelayResponse)
def run_mesh_relay_simulation(payload: MeshRelayRequest) -> MeshRelayResponse:
    """Stateless public simulator for BLE / LoRa IN865 multi-hop relay & CRC-16 verification."""
    return simulate_mesh_relay(payload)


@router.post("/decode", response_model=OfflineSOSDecodeResponse)
async def decode_sos_packet(
    payload: OfflineSOSDecodeRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> OfflineSOSDecodeResponse:
    # Raises OfflinePacketError -> handled by global error handler as HTTP 400 BAD_PACKET
    packet, crc16_hex, byte_length = decode_offline_packet(payload.packet_b64)

    created_inc: Optional[IncidentOut] = None
    dispatch_out = None
    if payload.create_incident:
        inc, dispatch_out = create_and_dispatch_incident(
            db,
            lat=packet.lat,
            lng=packet.lng,
            severity=packet.severity,
            mechanism=packet.mechanism.value,
            crash_probability=0.90,
            imu_score=0.90,
            audio_score=0.0,
            pothole_rejected=False,
            failure_flags=["rural_2g_dead_zone_offline_sms_decoded"],
            avpu=packet.avpu,
            airway_ok=packet.airway_ok,
            heavy_bleeding=packet.heavy_bleeding,
            helmet_on=packet.helmet_on,
            lang=LanguageCode.EN,
            peak_g=packet.peak_g,
            victim_count=2 if packet.multi_victim else 1,
            blood_group=packet.blood_group,
            pre_op_red_flags=list(packet.medical_flags),
        )
        created_inc = inc.to_schema()

    resp = OfflineSOSDecodeResponse(
        valid_checksum=True,
        byte_length=byte_length,
        crc16_hex=crc16_hex,
        payload=packet,
        blood_group=packet.blood_group,
        medical_flags=list(packet.medical_flags),
        multi_victim=packet.multi_victim,
        incident=created_inc,
    )

    req_id = getattr(request.state, "request_id", None)
    await ws_manager.broadcast_event(
        WSEventType.OFFLINE_SOS_DECODED, resp, request_id=req_id
    )
    if created_inc is not None and dispatch_out is not None:
        await ws_manager.broadcast_event(
            WSEventType.INCIDENT_CREATED, created_inc, request_id=req_id
        )
        await ws_manager.broadcast_event(
            WSEventType.DISPATCH_ASSIGNED, dispatch_out, request_id=req_id
        )

    return resp
