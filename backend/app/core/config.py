"""Application configuration loaded from environment variables with safe defaults."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import BaseModel, Field

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SQLITE_PATH = BACKEND_DIR / "prana108.db"


def _parse_csv(raw: str, default: List[str]) -> List[str]:
    if not raw.strip():
        return default
    return [item.strip() for item in raw.split(",") if item.strip()]


class Settings(BaseModel):
    """Runtime settings for PRANA-108 FastAPI service."""

    app_name: str = "PRANA-108 API"
    app_version: str = "0.1.0"
    environment: str = Field(default_factory=lambda: os.getenv("PRANA_ENV", "development"))
    log_level: str = Field(default_factory=lambda: os.getenv("PRANA_LOG_LEVEL", "INFO"))
    database_url: str = Field(
        default_factory=lambda: os.getenv(
            "PRANA_DB_URL",
            f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}",
        )
    )
    db_pool_size: int = Field(default_factory=lambda: int(os.getenv("PRANA_DB_POOL_SIZE", "5")))
    db_max_overflow: int = Field(default_factory=lambda: int(os.getenv("PRANA_DB_MAX_OVERFLOW", "10")))
    db_pool_recycle: int = Field(default_factory=lambda: int(os.getenv("PRANA_DB_POOL_RECYCLE", "1800")))
    enable_postgis: bool = Field(
        default_factory=lambda: os.getenv("PRANA_ENABLE_POSTGIS", "true").strip().lower()
        in ("1", "true", "yes")
    )
    redis_url: str = Field(default_factory=lambda: os.getenv("PRANA_REDIS_URL", "").strip())
    cors_origins: List[str] = Field(
        default_factory=lambda: _parse_csv(
            os.getenv("PRANA_CORS_ORIGINS", ""),
            [
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "http://localhost:3001",
                "http://127.0.0.1:3001",
            ],
        )
    )
    rate_limit_per_minute: int = Field(
        default_factory=lambda: int(os.getenv("PRANA_RATE_LIMIT_PER_MIN", "240"))
    )
    osrm_base_url: str = Field(
        default_factory=lambda: os.getenv(
            "PRANA_OSRM_BASE_URL", "https://router.project-osrm.org"
        )
    )
    overpass_url: str = Field(
        default_factory=lambda: os.getenv(
            "PRANA_OVERPASS_URL", "https://overpass-api.de/api/interpreter"
        )
    )
    cancel_countdown_seconds: int = Field(
        default_factory=lambda: int(os.getenv("PRANA_CANCEL_SECONDS", "10"))
    )
    auth_secret: str = Field(
        default_factory=lambda: os.getenv(
            "PRANA_AUTH_SECRET", "prana108-dev-only-change-in-production-secret"
        )
    )
    auth_token_ttl_minutes: int = Field(
        default_factory=lambda: int(os.getenv("PRANA_AUTH_TTL_MIN", "120"))
    )
    enable_demo_accounts: bool = Field(
        default_factory=lambda: (
            os.getenv("PRANA_ENABLE_DEMO_ACCOUNTS", "").strip().lower()
            in ("1", "true", "yes")
            if os.getenv("PRANA_ENABLE_DEMO_ACCOUNTS", "").strip()
            else os.getenv("PRANA_ENV", "development").strip().lower() != "production"
        )
    )
    staff_invite_code: str = Field(
        default_factory=lambda: os.getenv("PRANA_STAFF_INVITE_CODE", "").strip()
    )
    trusted_proxies: List[str] = Field(
        default_factory=lambda: _parse_csv(os.getenv("PRANA_TRUSTED_PROXIES", ""), [])
    )

    def validate_production_safety(self) -> None:
        """Fail fast on insecure default secrets when running in production."""
        if self.environment.strip().lower() == "production":
            if (
                not self.auth_secret
                or self.auth_secret.startswith("prana108-dev-only")
                or len(self.auth_secret) < 32
            ):
                raise RuntimeError(
                    "Refusing to start in production with missing, short (<32B), "
                    "or default PRANA_AUTH_SECRET."
                )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
