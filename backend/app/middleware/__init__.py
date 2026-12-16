"""FastAPI middleware registration for PRANA-108."""

from __future__ import annotations

from fastapi import FastAPI

from app.core.config import get_settings
from app.middleware.cors import setup_cors
from app.middleware.error_handler import register_exception_handlers
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.request_id import RequestIDMiddleware


def register_middlewares(app: FastAPI) -> None:
    """Attach exception handlers, rate limiter, request-ID, and CORS in safe order."""
    settings = get_settings()
    register_exception_handlers(app)
    app.add_middleware(RateLimitMiddleware, requests_per_minute=settings.rate_limit_per_minute)
    app.add_middleware(RequestIDMiddleware)
    setup_cors(app, settings.cors_origins)


__all__ = [
    "RateLimitMiddleware",
    "RequestIDMiddleware",
    "register_exception_handlers",
    "register_middlewares",
    "setup_cors",
]
