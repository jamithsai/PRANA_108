"""Structured JSON error handlers matching APIErrorResponse."""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.logging import get_request_id
from app.schemas.contracts import APIErrorDetail, APIErrorResponse
from app.services.offline_packet import OfflinePacketError

logger = logging.getLogger(__name__)


def _resolve_request_id(request: Request) -> str | None:
    return getattr(request.state, "request_id", None) or get_request_id()


def _error_response(
    status_code: int,
    code: str,
    message: str,
    request: Request,
    details=None,
) -> JSONResponse:
    req_id = _resolve_request_id(request)
    body = APIErrorResponse(
        error=APIErrorDetail(
            code=code,
            message=message,
            request_id=req_id,
            details=details,
        )
    )
    headers = {"X-Request-ID": req_id} if req_id else {}
    return JSONResponse(status_code=status_code, content=body.model_dump(mode="json"), headers=headers)


def register_exception_handlers(app: FastAPI) -> None:
    """Register structured JSON handlers for HTTP, validation, packet, and 500 errors."""

    @app.exception_handler(OfflinePacketError)
    async def offline_packet_handler(request: Request, exc: OfflinePacketError) -> JSONResponse:
        return _error_response(400, "BAD_PACKET", str(exc), request)

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        code = "NOT_FOUND" if exc.status_code == 404 else f"HTTP_{exc.status_code}"
        detail = exc.detail
        message = detail if isinstance(detail, str) else "Request failed"
        extra = None if isinstance(detail, str) else detail
        return _error_response(exc.status_code, code, message, request, details=extra)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        sanitized = [
            {k: v for k, v in err.items() if k not in ("input", "ctx")}
            for err in exc.errors()
        ]
        return _error_response(
            422,
            "VALIDATION_ERROR",
            "Request payload validation failed",
            request,
            details=sanitized,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception: %s", exc)
        return _error_response(
            500,
            "INTERNAL_ERROR",
            "An internal server error occurred",
            request,
        )
