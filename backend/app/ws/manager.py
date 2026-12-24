"""Role- & tenant-scoped WebSocket ConnectionManager for /ws."""

from __future__ import annotations

import asyncio
import logging
import secrets
from dataclasses import dataclass
from typing import Any, Optional

from fastapi import WebSocket
from pydantic import BaseModel

from app.core.auth import AuthUser
from app.core.logging import get_request_id
from app.schemas.contracts import WSEventEnvelope, WSEventType

logger = logging.getLogger(__name__)

SENSITIVE_INCIDENT_FIELDS = (
    "tracking_token",
    "abha_id",
    "medical_summary",
    "contact_alerts_sent",
    "pre_op_red_flags",
    "blood_group",
    "offline_packet_b64",
)


def _serialize_payload(data: Any) -> dict[str, Any]:
    if isinstance(data, BaseModel):
        return data.model_dump(mode="json")
    if isinstance(data, dict):
        return dict(data)
    return {"value": data}


def _strip_fields(payload: dict[str, Any], keys: tuple[str, ...]) -> dict[str, Any]:
    out = dict(payload)
    for k in keys:
        if k in out:
            if k in ("contact_alerts_sent", "pre_op_red_flags"):
                out[k] = []
            elif k == "blood_group":
                out[k] = "UNKNOWN"
            else:
                out[k] = None
    if isinstance(out.get("incident"), dict):
        out["incident"] = _strip_fields(out["incident"], keys)
    if isinstance(out.get("edar_stub"), dict):
        edar = dict(out["edar_stub"])
        edar["abha_id"] = None
        edar["pre_op_red_flags"] = []
        edar["blood_group"] = "UNKNOWN"
        edar["mist_s"] = "Redacted"
        out["edar_stub"] = edar
    return out


def _safe_eq(a: Optional[str], b: Optional[str]) -> bool:
    if not a or not b:
        return False
    return secrets.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


@dataclass
class _ClientSession:
    websocket: WebSocket
    user: Optional[AuthUser] = None
    tracking_token: Optional[str] = None


class ConnectionManager:
    """Tracks authenticated/scoped WebSocket clients and delivers only authorized events."""

    def __init__(self, max_connections: int = 500) -> None:
        self._sessions: dict[WebSocket, _ClientSession] = {}
        self._lock = asyncio.Lock()
        self.max_connections = max_connections

    @property
    def active_count(self) -> int:
        return len(self._sessions)

    async def connect(
        self,
        websocket: WebSocket,
        *,
        user: Optional[AuthUser] = None,
        tracking_token: Optional[str] = None,
    ) -> bool:
        async with self._lock:
            if len(self._sessions) >= self.max_connections:
                return False
            self._sessions[websocket] = _ClientSession(
                websocket=websocket,
                user=user,
                tracking_token=tracking_token,
            )
            count = len(self._sessions)
        logger.info("WebSocket client connected (active=%d, authed=%s)", count, user is not None)
        return True

    async def update_scope(
        self,
        websocket: WebSocket,
        *,
        user: Optional[AuthUser] = None,
        tracking_token: Optional[str] = None,
    ) -> None:
        async with self._lock:
            sess = self._sessions.get(websocket)
            if sess is not None:
                if user is not None:
                    sess.user = user
                    sess.tracking_token = None
                elif tracking_token:
                    sess.tracking_token = tracking_token

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._sessions.pop(websocket, None)
            count = len(self._sessions)
        logger.info("WebSocket client disconnected (active=%d)", count)

    def _extract_scope(self, event: WSEventType, payload: dict[str, Any]) -> dict[str, Optional[str]]:
        inc = payload.get("incident") if isinstance(payload.get("incident"), dict) else payload
        hospital_id = (
            payload.get("matched_hospital_id")
            or inc.get("matched_hospital_id")
            or (payload.get("hospital", {}) or {}).get("id")
            or (payload.get("matched_hospital", {}) or {}).get("id")
        )
        if event == WSEventType.HOSPITAL_CAPACITY_CHANGED and payload.get("id"):
            hospital_id = payload.get("id")
        token = payload.get("tracking_token") or inc.get("tracking_token")
        return {
            "hospital_id": str(hospital_id) if hospital_id else None,
            "tracking_token": str(token) if token else None,
        }

    def _payload_for_session(
        self,
        session: _ClientSession,
        event: WSEventType,
        raw_payload: dict[str, Any],
        scope: dict[str, Optional[str]],
    ) -> Optional[dict[str, Any]]:
        user = session.user

        # Unauthenticated / citizen sockets: ONLY receive events matching their own tracking_token,
        # strictly redacted (never broadcast other incidents or tracking_token!).
        if user is None:
            if session.tracking_token and _safe_eq(session.tracking_token, scope["tracking_token"]):
                return _strip_fields(raw_payload, SENSITIVE_INCIDENT_FIELDS)
            return None

        # Admin: full visibility minus echoing tracking_token unnecessarily
        if user.role == "admin":
            return _strip_fields(raw_payload, ("tracking_token",))

        # 108 Ambulance Crew: fleet/dispatch/triage visibility without raw tracking_token
        if user.role == "ambulance_108":
            return _strip_fields(raw_payload, ("tracking_token",))

        # Hospital ER: own hospital capacity + incidents routed to their hospital_id ONLY
        if user.role == "hospital_er":
            if event == WSEventType.HOSPITAL_CAPACITY_CHANGED:
                if scope["hospital_id"] and scope["hospital_id"] == user.hospital_id:
                    return raw_payload
                return None
            if event in (
                WSEventType.INCIDENT_CREATED,
                WSEventType.DISPATCH_ASSIGNED,
                WSEventType.TRIAGE_UPDATED,
                WSEventType.INCIDENT_CANCELLED,
                WSEventType.CONTACTS_ALERTED,
            ):
                if scope["hospital_id"] and scope["hospital_id"] == user.hospital_id:
                    return _strip_fields(raw_payload, ("tracking_token",))
                return None
            return None

        return None

    async def broadcast_event(
        self,
        event: WSEventType,
        data: Any,
        request_id: Optional[str] = None,
    ) -> int:
        """Broadcast a WSEventEnvelope strictly filtered per subscriber role & tenant."""
        raw_payload = _serialize_payload(data)
        scope = self._extract_scope(event, raw_payload)
        req_id = request_id or get_request_id()

        async with self._lock:
            targets = list(self._sessions.values())

        if not targets:
            return 0

        dead: list[WebSocket] = []
        sent = 0
        for sess in targets:
            filtered = self._payload_for_session(sess, event, raw_payload, scope)
            if filtered is None:
                continue
            envelope = WSEventEnvelope(
                event=event,
                request_id=req_id,
                data=filtered,
            )
            try:
                await sess.websocket.send_text(envelope.model_dump_json())
                sent += 1
            except Exception as exc:
                logger.warning("Dropping stale WebSocket connection: %s", exc)
                dead.append(sess.websocket)

        if dead:
            async with self._lock:
                for ws in dead:
                    self._sessions.pop(ws, None)

        return sent


ws_manager = ConnectionManager()
