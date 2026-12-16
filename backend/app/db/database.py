"""SQLAlchemy database engine and session management (sync + optional async)."""

from __future__ import annotations

from contextlib import contextmanager
from typing import AsyncGenerator, Generator, Optional

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Base declarative class for PRANA-108 ORM models."""


def _make_sync_url(url: str) -> str:
    if url.startswith("sqlite+aiosqlite://"):
        return url.replace("sqlite+aiosqlite://", "sqlite://", 1)
    return url


def _make_async_url(url: str) -> str:
    if url.startswith("sqlite://") and not url.startswith("sqlite+aiosqlite://"):
        return url.replace("sqlite://", "sqlite+aiosqlite://", 1)
    return url


def _configure_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.close()


_engine: Optional[Engine] = None
_SessionLocal: Optional[sessionmaker[Session]] = None
_async_engine = None
_AsyncSessionLocal = None


def get_engine(database_url: Optional[str] = None) -> Engine:
    global _engine, _SessionLocal
    if _engine is None or database_url is not None:
        raw_url = database_url or get_settings().database_url
        sync_url = _make_sync_url(raw_url)
        connect_args = {"check_same_thread": False} if sync_url.startswith("sqlite") else {}
        _engine = create_engine(sync_url, connect_args=connect_args, future=True)
        if sync_url.startswith("sqlite"):
            event.listen(_engine, "connect", _configure_sqlite_pragmas)
        _SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    if _SessionLocal is None:
        get_engine()
    assert _SessionLocal is not None
    return _SessionLocal


def SessionLocal() -> Session:
    """Create a new synchronous SQLAlchemy Session."""
    return get_session_factory()()


def reset_database_engine(database_url: str) -> Engine:
    """Dispose existing engine and re-bind to a new URL (primarily for tests)."""
    global _engine, _SessionLocal, _async_engine, _AsyncSessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _async_engine = None
    _AsyncSessionLocal = None
    return get_engine(database_url)


def init_db(target_engine: Optional[Engine] = None) -> None:
    """Create all database tables if they do not exist."""
    import app.db.models  # noqa: F401

    eng = target_engine or get_engine()
    Base.metadata.create_all(bind=eng)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a synchronous SQLAlchemy Session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope() -> Generator[Session, None, None]:
    """Context manager for standalone scripts / seeders."""
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _ensure_async_engine():
    global _async_engine, _AsyncSessionLocal
    if _async_engine is None:
        from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

        async_url = _make_async_url(get_settings().database_url)
        _async_engine = create_async_engine(async_url, future=True)
        _AsyncSessionLocal = async_sessionmaker(
            bind=_async_engine, class_=AsyncSession, expire_on_commit=False
        )
    return _async_engine, _AsyncSessionLocal


async def init_async_db() -> None:
    """Async counterpart to init_db using aiosqlite."""
    import app.db.models  # noqa: F401

    async_eng, _ = _ensure_async_engine()
    async with async_eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_async_db() -> AsyncGenerator:
    """FastAPI dependency yielding an AsyncSession (requires aiosqlite)."""
    _, factory = _ensure_async_engine()
    async with factory() as session:
        yield session
