"""SQLAlchemy engine, PostGIS search_path hook, and FastAPI DB session dependency."""

from __future__ import annotations

from collections.abc import Generator
import os
from typing import Any

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings

# Register native uuid.UUID adaptation when psycopg2-binary is active
try:
    import psycopg2.extras

    psycopg2.extras.register_uuid()
except ImportError:
    pass


def _is_vercel_runtime() -> bool:
    return settings.is_vercel or os.getenv("VERCEL", "").strip().lower() in {"1", "true", "yes"}


def _configure_postgis_search_path(dbapi_connection: Any, _connection_record: Any) -> None:
    """Ensure PostGIS functions in `extensions` schema resolve on every connection."""
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("SET search_path TO public, extensions;")
    finally:
        cursor.close()
    # Commit so SET persists across subsequent rollbacks and connection stays IDLE
    if not getattr(dbapi_connection, "autocommit", False):
        dbapi_connection.commit()


def create_db_engine(database_url: str | None = None) -> Engine:
    url = database_url or settings.sqlalchemy_database_url
    engine_kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "future": True,
    }
    if _is_vercel_runtime():
        # Use NullPool in Vercel serverless functions so Supabase pooler connections stay healthy
        engine_kwargs["poolclass"] = NullPool

    db_engine = create_engine(url, **engine_kwargs)
    if db_engine.dialect.name == "postgresql":
        event.listen(db_engine, "connect", _configure_postgis_search_path)
    return db_engine


engine: Engine = create_db_engine()

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session per FastAPI request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
