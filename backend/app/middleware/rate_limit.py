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

from app.core.config import get_settings
from app.core.logging import get_request_id
from app.core.state_store import state_store
from app.schemas.contracts import APIErrorDetail, APIErrorResponse

MAX_TRACKED_CLIENTS = 10_000


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-client-IP sliding-window rate limiter over 60-second windows with bounded memory."""

    def __init__(
        self,
        app,
        requests_per_minute: int = 240,
        exempt_paths: Optional[Iterable[str]] = None,
    ) -> None:
        super().__init__(app)
        self.requests_per_minute = max(1, requests_per_minute)
        self.window_seconds = 60.0
        self.exempt_paths = set(exempt_paths or ("/api/health", "/docs", "/openapi.json"))
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._last_prune: float = 0.0
        self._lock = Lock()

    def reset(self) -> None:
        """Clear stored rate-limit buckets (useful in tests)."""
        with self._lock:
            self._hits.clear()
            self._last_prune = 0.0

    def _client_key(self, request: Request) -> str:
        peer_host = request.client.host if request.client and request.client.host else "unknown"
        trusted = set(get_settings().trusted_proxies)
        if peer_host in trusted:
            forwarded = request.headers.get("X-Forwarded-For", "")
            hops = [h.strip() for h in forwarded.split(",") if h.strip()]
            for hop in reversed(hops):
                if hop not in trusted:
                    return hop
        return peer_host

    def _prune_locked(self, cutoff: float, now: float) -> None:
        if now - self._last_prune < 30.0 and len(self._hits) < MAX_TRACKED_CLIENTS:
            return
        self._last_prune = now
        empty_keys = []
        for k, dq in self._hits.items():
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if not dq:
                empty_keys.append(k)
        for k in empty_keys:
            self._hits.pop(k, None)
        if len(self._hits) >= MAX_TRACKED_CLIENTS:
            # Drop oldest arbitrary entries to cap memory usage
            overflow = len(self._hits) - (MAX_TRACKED_CLIENTS // 2)
            for k in list(self._hits.keys())[:overflow]:
                self._hits.pop(k, None)

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path in self.exempt_paths or request.method == "OPTIONS":
            return await call_next(request)

        now = time.monotonic()
        cutoff = now - self.window_seconds
        key = self._client_key(request)

        # Prefer atomic Redis sliding-window limiter across workers when configured
        redis_result = state_store.check_rate_limit_redis(
            key, self.requests_per_minute, self.window_seconds
        )
        if redis_result is not None:
            allowed, retry_after = redis_result
            if not allowed:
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
            return await call_next(request)

        with self._lock:
            self._prune_locked(cutoff, now)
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
