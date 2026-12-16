"""WebSocket ConnectionManager broadcasting canonical WSEventEnvelope messages on /ws."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Optional, Set

from fastapi import WebSocket
from pydantic import BaseModel

from app.core.logging import get_request_id
from app.schemas.contracts import WSEventEnvelope, WSEventType

logger = logging.getLogger(__name__)


def _serialize_payload(data: Any) -> dict[str, Any]:
    if isinstance(data, BaseModel):
        return data.model_dump(mode="json")
    if isinstance(data, dict):
        return data
    return {"value": data}


class ConnectionManager:
    """Tracks active WebSocket clients and broadcasts structured JSON envelopes."""

    def __init__(self) -> None:
        self._connections: Set[WebSocket] = set()
        self._lock = asyncio.Lock()

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.info("WebSocket client connected (active=%d)", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info("WebSocket client disconnected (active=%d)", len(self._connections))

    async def broadcast_event(
        self,
        event: WSEventType,
        data: Any,
        request_id: Optional[str] = None,
    ) -> int:
        """Broadcast a WSEventEnvelope to all connected clients.

        Returns count of clients that successfully received the message.
        """
        envelope = WSEventEnvelope(
            event=event,
            request_id=request_id or get_request_id(),
            data=_serialize_payload(data),
        )
        text = envelope.model_dump_json()

        async with self._lock:
            targets = list(self._connections)

        if not targets:
            return 0

        dead: list[WebSocket] = []
        sent = 0
        for ws in targets:
            try:
                await ws.send_text(text)
                sent += 1
            except Exception as exc:
                logger.warning("Dropping stale WebSocket connection: %s", exc)
                dead.append(ws)

        if dead:
            async with self._lock:
                for ws in dead:
                    self._connections.discard(ws)

        return sent


ws_manager = ConnectionManager()
