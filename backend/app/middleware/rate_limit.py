"""Lightweight in-memory sliding-window rate limiter middleware."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict, Iterable, Optional

from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.logging import get_request_id
from app.schemas.contracts import APIErrorDetail, APIErrorResponse


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-client-IP sliding-window rate limiter over 60-second windows."""

    def __init__(
        self,
        app,
        requests_per_minute: int = 240,
        exempt_paths: Optional[Iterable[str]] = None,
    ) -> None:
        super().__init__(app)
        self.requests_per_minute = max(1, requests_per_minute)
        self.window_seconds = 60.0
        self.exempt_paths = set(exempt_paths or ("/api/health", "/ws", "/docs", "/openapi.json"))
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def reset(self) -> None:
        """Clear stored rate-limit buckets (useful in tests)."""
        with self._lock:
            self._hits.clear()

    def _client_key(self, request: Request) -> str:
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        if request.client and request.client.host:
            return request.client.host
        return "unknown"

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path in self.exempt_paths or request.method == "OPTIONS":
            return await call_next(request)

        now = time.monotonic()
        cutoff = now - self.window_seconds
        key = self._client_key(request)

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.requests_per_minute:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
                req_id = getattr(request.state, "request_id", None) or get_request_id()
                body = APIErrorResponse(
                    error=APIErrorDetail(
                        code="RATE_LIMITED",
                        message=f"Rate limit exceeded ({self.requests_per_minute} req/min)",
                        request_id=req_id,
                    )
                )
                headers = {"Retry-After": str(retry_after)}
                if req_id:
                    headers["X-Request-ID"] = req_id
                return JSONResponse(
                    status_code=429,
                    content=body.model_dump(mode="json"),
                    headers=headers,
                )
            bucket.append(now)

        return await call_next(request)
