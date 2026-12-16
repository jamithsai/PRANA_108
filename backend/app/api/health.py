"""Health check router (`GET /api/health`)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import Ambulance, Hospital
from app.schemas.contracts import HealthOut, utc_now
from app.ws.manager import ws_manager

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthOut)
def get_health(db: Session = Depends(get_db)) -> HealthOut:
    settings = get_settings()
    database_ok = True
    hospitals_count = 0
    ambulances_count = 0
    try:
        db.execute(text("SELECT 1"))
        hospitals_count = db.query(Hospital).count()
        ambulances_count = db.query(Ambulance).count()
    except Exception:
        database_ok = False

    return HealthOut(
        status="ok" if database_ok else "degraded",
        service="prana-108-api",
        version=settings.app_version,
        database_ok=database_ok,
        hospitals_seeded=hospitals_count,
        ambulances_seeded=ambulances_count,
        active_ws_clients=ws_manager.active_count,
        timestamp=utc_now(),
    )
