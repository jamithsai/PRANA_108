"""PRANA-108 FastAPI Application Entrypoint."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from app.api import (
    ambulances,
    auth,
    eval as eval_router,
    health,
    hospitals,
    incidents,
    offline_sos,
    profiles,
    triage,
)
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.database import init_db, session_scope
from app.db.seed import seed_database
from app.middleware import register_middlewares
from app.ml.eval_benchmark import run_honest_benchmark
from app.ws.manager import ws_manager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    init_db()
    with session_scope() as db:
        seed_database(db)
    # Warm ML models & benchmark cache on startup for zero-latency first request
    incidents.get_imu_classifier()
    incidents.get_audio_detector()
    run_honest_benchmark()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="PRANA-108 Golden-Hour Emergency Care & Clinical Anti-Referral API",
        lifespan=lifespan,
    )

    register_middlewares(app)

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(incidents.router)
    app.include_router(hospitals.router)
    app.include_router(ambulances.router)
    app.include_router(triage.router)
    app.include_router(eval_router.router)
    app.include_router(offline_sos.router)
    app.include_router(profiles.router)

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket) -> None:
        await ws_manager.connect(websocket)
        try:
            while True:
                # Keep connection alive; ignore client heartbeat/text frames
                await websocket.receive_text()
        except WebSocketDisconnect:
            await ws_manager.disconnect(websocket)
        except Exception:
            await ws_manager.disconnect(websocket)

    return app


app = create_app()
