"""Prod A infrastructure tests: Postgres URL normalization, Redis StateStore & WS pub/sub."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.auth import AuthUser
from app.core.config import get_settings
from app.core.state_store import SharedStateStore
from app.db.database import (
    init_db,
    normalize_async_db_url,
    normalize_sync_db_url,
    reset_database_engine,
    session_scope,
)
from app.db.seed import seed_database
from app.main import create_app
from app.schemas.contracts import WSEventType
from app.ws.manager import ConnectionManager


def test_db_url_normalization():
    assert normalize_sync_db_url("postgres://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"
    assert normalize_sync_db_url("postgresql://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"
    assert normalize_sync_db_url("postgresql+asyncpg://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"
    assert normalize_sync_db_url("sqlite+aiosqlite:///tmp/a.db") == "sqlite:///tmp/a.db"

    assert normalize_async_db_url("postgres://u:p@h:5432/db") == "postgresql+asyncpg://u:p@h:5432/db"
    assert normalize_async_db_url("postgresql+psycopg://u:p@h:5432/db") == "postgresql+asyncpg://u:p@h:5432/db"
    assert normalize_async_db_url("sqlite:///tmp/a.db") == "sqlite+aiosqlite:///tmp/a.db"


def test_state_store_local_fallback_and_fake_redis_parity():
    store = SharedStateStore()
    assert store.get_green_override("inc-x") is False
    store.set_green_override("inc-x", True)
    assert store.get_green_override("inc-x") is True
    store.set_green_override("inc-x", False)
    assert store.get_green_override("inc-x") is False
    assert store.check_rate_limit_redis("127.0.0.1", 5, 60.0) is None

    # Inject a lightweight fake Redis client to verify Redis code paths without a live daemon
    class _FakePipe:
        def __init__(self, backing: dict[str, dict[str, float]]):
            self.backing = backing
            self.key = ""
            self.ops: list[tuple] = []

        def zremrangebyscore(self, k, _min, cutoff):
            self.key = k
            self.ops.append(("trim", cutoff))

        def zcard(self, k):
            self.key = k
            self.ops.append(("card",))

        def zadd(self, k, mapping):
            self.key = k
            self.ops.append(("add", mapping))

        def expire(self, k, _ttl):
            self.key = k
            self.ops.append(("exp",))

        def execute(self):
            zset = self.backing.setdefault(self.key, {})
            out = []
            for op in self.ops:
                if op[0] == "trim":
                    for mk, sc in list(zset.items()):
                        if sc <= op[1]:
                            zset.pop(mk, None)
                    out.append(0)
                elif op[0] == "card":
                    out.append(len(zset))
                elif op[0] == "add":
                    zset.update(op[1])
                    out.append(1)
                else:
                    out.append(True)
            return out

    class _FakeRedis:
        def __init__(self):
            self.kv: dict[str, str] = {}
            self.zsets: dict[str, dict[str, float]] = {}

        def ping(self):
            return True

        def set(self, k, v, ex=None):
            assert ex and ex > 0
            self.kv[k] = v

        def get(self, k):
            return self.kv.get(k)

        def delete(self, k):
            self.kv.pop(k, None)

        def pipeline(self, transaction=True):
            assert transaction is True
            return _FakePipe(self.zsets)

        def zrem(self, k, m):
            self.zsets.get(k, {}).pop(m, None)

        def zrange(self, k, _s, _e, withscores=False):
            items = sorted(self.zsets.get(k, {}).items(), key=lambda kv: kv[1])
            return items if withscores else [i[0] for i in items]

    fake = _FakeRedis()
    store._get_sync_redis = lambda: fake  # type: ignore[method-assign]

    assert store.set_green_override("inc-r", True) is True
    assert fake.kv.get("prana:gc:override:inc-r") == "1"
    assert store.get_green_override("inc-r") is True
    store.set_green_override("inc-r", False)
    assert "prana:gc:override:inc-r" not in fake.kv

    assert store.check_rate_limit_redis("10.0.0.1", 2, 60.0) == (True, 0)
    assert store.check_rate_limit_redis("10.0.0.1", 2, 60.0) == (True, 0)
    allowed, retry = store.check_rate_limit_redis("10.0.0.1", 2, 60.0) or (True, 0)
    assert allowed is False
    assert retry >= 1


@pytest.mark.asyncio
async def test_ws_manager_cross_worker_rbac_scoping():
    class _FakeWS:
        def __init__(self):
            self.messages: list[str] = []

        async def send_text(self, text: str):
            self.messages.append(text)

    mgr = ConnectionManager()
    aiims_ws = _FakeWS()
    scb_ws = _FakeWS()
    anon_ws = _FakeWS()

    await mgr.connect(
        aiims_ws,  # type: ignore[arg-type]
        user=AuthUser(id="u1", email="a@x", full_name="AIIMS", role="hospital_er", hospital_id="hosp-aiims-bbsr"),
    )
    await mgr.connect(
        scb_ws,  # type: ignore[arg-type]
        user=AuthUser(id="u2", email="s@x", full_name="SCB", role="hospital_er", hospital_id="hosp-scb-cuttack"),
    )
    await mgr.connect(anon_ws)  # type: ignore[arg-type]

    sent = await mgr._deliver_local(
        WSEventType.INCIDENT_CREATED,
        {"id": "inc-9", "matched_hospital_id": "hosp-aiims-bbsr", "tracking_token": "trk-secret"},
        request_id="req-pub-1",
    )
    assert sent == 1
    assert len(aiims_ws.messages) == 1
    assert '"tracking_token":null' in aiims_ws.messages[0]
    assert scb_ws.messages == []
    assert anon_ws.messages == []


def test_health_reports_infra_dialect_and_pubsub_mode(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_health_a.db"
    monkeypatch.setenv("PRANA_DB_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.delenv("PRANA_REDIS_URL", raising=False)
    get_settings.cache_clear()
    reset_database_engine(f"sqlite:///{db_file.as_posix()}")
    init_db()
    with session_scope() as db:
        seed_database(db, force=True)

    app = create_app()
    with TestClient(app) as tc:
        res = tc.get("/api/health")
        assert res.status_code == 200
        body = res.json()
        assert body["database_ok"] is True
        assert body["db_dialect"] == "sqlite"
        assert body["redis_connected"] is False
        assert body["ws_pubsub_mode"] == "local"

    get_settings.cache_clear()
