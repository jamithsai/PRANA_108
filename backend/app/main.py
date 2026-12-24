"""PRANA-108 FastAPI Application Entrypoint."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect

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
from app.core.auth import AuthUser, decode_access_token
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.database import init_db, session_scope
from app.db.models import User
from app.db.seed import seed_database
from app.middleware import register_middlewares
from app.ml.eval_benchmark import run_honest_benchmark
from app.ws.manager import ws_manager


def _origin_allowed(origin: str | None) -> bool:
    if not origin:
        return True  # non-browser clients (CLI, native mobile, tests)
    allowed = get_settings().cors_origins
    if "*" in allowed:
        return True
    return origin.rstrip("/") in {o.rstrip("/") for o in allowed}


def _resolve_ws_token(raw_token: str) -> AuthUser | None:
    try:
        claim = decode_access_token(raw_token)
    except HTTPException:
        return None
    with session_scope() as db:
        row = db.get(User, claim.id)
        if row is None or not row.is_active:
            return None
        return AuthUser(
            id=row.id,
            email=row.email,
            full_name=row.full_name,
            role=row.role,
            hospital_id=row.hospital_id,
            unit_id=row.unit_id,
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.validate_production_safety()
    configure_logging(settings.log_level)
    init_db()
    with session_scope() as db:
        seed_database(db)
    # Warm ML models & benchmark cache on startup for zero-latency first request
    incidents.get_imu_classifier()
    incidents.get_audio_detector()
    run_honest_benchmark()
    await ws_manager.start_pubsub()
    try:
        yield
    finally:
        await ws_manager.stop_pubsub()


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
        if not _origin_allowed(websocket.headers.get("origin")):
            await websocket.close(code=1008)
            return

        auth_user: AuthUser | None = None
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            auth_user = _resolve_ws_token(auth_header[7:].strip())

        await websocket.accept()
        accepted = await ws_manager.connect(websocket, user=auth_user)
        if not accepted:
            await websocket.close(code=1013)
            return

        try:
            while True:
                raw_msg = await websocket.receive_text()
                # Support in-band auth frame: {"type":"auth","token":"..."}
                # or citizen single-incident subscription: {"type":"track","tracking_token":"..."}
                if not raw_msg or len(raw_msg) > 4096:
                    continue
                try:
                    msg = json.loads(raw_msg)
                except Exception:
                    continue
                if not isinstance(msg, dict):
                    continue
                msg_type = msg.get("type")
                if msg_type == "auth" and isinstance(msg.get("token"), str):
                    resolved = _resolve_ws_token(msg["token"].strip())
                    if resolved is not None:
                        await ws_manager.update_scope(websocket, user=resolved)
                        await websocket.send_text(
                            json.dumps({"event": "auth.ok", "role": resolved.role})
                        )
                    else:
                        await websocket.send_text(json.dumps({"event": "auth.error"}))
                        await websocket.close(code=1008)
                        return
                elif msg_type == "track" and isinstance(msg.get("tracking_token"), str):
                    tok = msg["tracking_token"].strip()
                    if 8 <= len(tok) <= 128:
                        await ws_manager.update_scope(websocket, tracking_token=tok)
                        await websocket.send_text(json.dumps({"event": "track.ok"}))
        except WebSocketDisconnect:
            await ws_manager.disconnect(websocket)
        except Exception:
            await ws_manager.disconnect(websocket)

    return app


app = create_app()
