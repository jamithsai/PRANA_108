"""Structured logging with request_id propagation via contextvars."""

from __future__ import annotations

import contextvars
import json
import logging
import sys
from datetime import datetime, timezone
from typing import Optional

_request_id_ctx: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar(
    "prana_request_id", default=None
)


def get_request_id() -> Optional[str]:
    return _request_id_ctx.get()


def set_request_id(request_id: Optional[str]) -> contextvars.Token[Optional[str]]:
    return _request_id_ctx.set(request_id)


def reset_request_id(token: contextvars.Token[Optional[str]]) -> None:
    _request_id_ctx.reset(token)


class JsonLogFormatter(logging.Formatter):
    """Formats log records as single-line JSON with timestamp and request_id."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "request_id": get_request_id(),
            "msg": record.getMessage(),
        }
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: str = "INFO") -> None:
    """Configure root logger once for clean structured output."""
    root = logging.getLogger()
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    root.setLevel(numeric_level)

    if not any(getattr(h, "_prana_handler", False) for h in root.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonLogFormatter())
        handler._prana_handler = True  # type: ignore[attr-defined]
        root.handlers.clear()
        root.addHandler(handler)
