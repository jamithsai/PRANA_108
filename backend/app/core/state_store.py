"""
Dual-mode StateStore & Rate-Limit backend (Redis when PRANA_REDIS_URL is active,
safe bounded in-memory fallback for local dev / pytest / free-tier single-worker deploys).
"""

from __future__ import annotations

import logging
import time
import uuid
from threading import Lock
from typing import Optional

from app.core.config import get_settings

logger = logging.getLogger(__name__)

GREEN_OVERRIDE_TTL_SECONDS = 86_400  # 24h auto-expire
WS_PUBSUB_CHANNEL = "prana:ws:events"


class SharedStateStore:
    """Shared KV + sliding-window rate limiter backed by Redis with graceful local fallback."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._local_overrides: dict[str, bool] = {}
        self._redis_client = None
        self._redis_url_bound: Optional[str] = None
        self._redis_healthy = False

    def reset_connection(self) -> None:
        with self._lock:
            self._redis_client = None
            self._redis_url_bound = None
            self._redis_healthy = False
            self._local_overrides.clear()

    def _get_sync_redis(self):
        url = get_settings().redis_url
        if not url:
            self._redis_healthy = False
            return None
        with self._lock:
            if self._redis_client is not None and self._redis_url_bound == url:
                return self._redis_client
            try:
                import redis  # type: ignore[import-not-found]

                client = redis.Redis.from_url(
                    url,
                    decode_responses=True,
                    socket_timeout=1.5,
                    socket_connect_timeout=1.5,
                )
                client.ping()
                self._redis_client = client
                self._redis_url_bound = url
                self._redis_healthy = True
                logger.info("Connected to Redis shared state store.")
                return client
            except Exception as exc:
                logger.warning("Redis unavailable; using local in-memory state store: %s", exc)
                self._redis_client = None
                self._redis_url_bound = url
                self._redis_healthy = False
                return None

    @property
    def redis_connected(self) -> bool:
        client = self._get_sync_redis()
        if client is None:
            return False
        try:
            client.ping()
            self._redis_healthy = True
            return True
        except Exception:
            self._redis_healthy = False
            return False

    def set_green_override(self, incident_id: str, enabled: bool) -> bool:
        key = f"prana:gc:override:{incident_id}"
        client = self._get_sync_redis()
        if client is not None:
            try:
                if enabled:
                    client.set(key, "1", ex=GREEN_OVERRIDE_TTL_SECONDS)
                else:
                    client.delete(key)
            except Exception as exc:
                logger.warning("Redis override write failed; updating local fallback: %s", exc)
                self._redis_healthy = False

        with self._lock:
            if enabled:
                self._local_overrides[incident_id] = True
            else:
                self._local_overrides.pop(incident_id, None)
            return self._local_overrides.get(incident_id, False)

    def get_green_override(self, incident_id: str) -> bool:
        key = f"prana:gc:override:{incident_id}"
        client = self._get_sync_redis()
        if client is not None:
            try:
                val = client.get(key)
                return val == "1"
            except Exception as exc:
                logger.warning("Redis override read failed; reading local fallback: %s", exc)
                self._redis_healthy = False

        with self._lock:
            return self._local_overrides.get(incident_id, False)

    def check_rate_limit_redis(
        self, client_key: str, limit: int, window_seconds: float
    ) -> Optional[tuple[bool, int]]:
        """Atomic Redis sorted-set sliding-window check.

        Returns (allowed, retry_after_sec) when Redis handled the request,
        or None when Redis is unavailable and caller should use local fallback.
        """
        client = self._get_sync_redis()
        if client is None:
            return None
        now_ms = int(time.time() * 1000)
        window_ms = int(window_seconds * 1000)
        cutoff_ms = now_ms - window_ms
        rkey = f"prana:rl:{client_key}"
        member = f"{now_ms}-{uuid.uuid4().hex[:8]}"
        try:
            pipe = client.pipeline(transaction=True)
            pipe.zremrangebyscore(rkey, "-inf", cutoff_ms)
            pipe.zcard(rkey)
            pipe.zadd(rkey, {member: now_ms})
            pipe.expire(rkey, int(window_seconds) + 5)
            _, current_count, _, _ = pipe.execute()
            if int(current_count) >= limit:
                # Undo the probe add so denied hits don't prolong lockout indefinitely
                client.zrem(rkey, member)
                oldest = client.zrange(rkey, 0, 0, withscores=True)
                if oldest:
                    oldest_ms = int(oldest[0][1])
                    retry = max(1, int((oldest_ms + window_ms - now_ms) / 1000) + 1)
                else:
                    retry = 1
                return False, retry
            return True, 0
        except Exception as exc:
            logger.warning("Redis rate limit failed; falling back to local limiter: %s", exc)
            self._redis_healthy = False
            return None


state_store = SharedStateStore()
