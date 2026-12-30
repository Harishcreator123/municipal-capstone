"""Application configuration loaded from backend/.env and environment variables."""

from __future__ import annotations

import importlib.util
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - optional when env vars are injected directly
    def load_dotenv(*_args: object, **_kwargs: object) -> bool:
        return False

BACKEND_DIR = Path(__file__).resolve().parent.parent
WORKSPACE_DIR = BACKEND_DIR.parent

# Load backend/.env first, then optional root .env without overriding existing env vars
load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(WORKSPACE_DIR / ".env", override=False)


def _preferred_pg_driver() -> str:
    """Prefer psycopg2 (Vercel lightweight binary) or fall back to psycopg v3 if installed."""
    if importlib.util.find_spec("psycopg2") is not None:
        return "psycopg2"
    if importlib.util.find_spec("psycopg") is not None:
        return "psycopg"
    return "psycopg2"


def normalize_database_url(raw_url: str) -> str:
    """Normalize PostgreSQL URLs to an installed SQLAlchemy DBAPI driver."""
    url = raw_url.strip()
    driver = _preferred_pg_driver()
    if url.startswith("postgres://"):
        return f"postgresql+{driver}://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return f"postgresql+{driver}://" + url[len("postgresql://"):]
    if url.startswith("postgresql+psycopg://") and driver == "psycopg2" and importlib.util.find_spec("psycopg") is None:
        return "postgresql+psycopg2://" + url[len("postgresql+psycopg://"):]
    if url.startswith("postgresql+psycopg2://") and driver == "psycopg" and importlib.util.find_spec("psycopg2") is None:
        return "postgresql+psycopg://" + url[len("postgresql+psycopg2://"):]
    return url


def parse_frontend_origins(raw_origins: str) -> tuple[str, ...]:
    """Parse comma-separated FRONTEND_ORIGINS, trimming spaces and trailing slashes."""
    origins: list[str] = []
    seen: set[str] = set()
    for part in raw_origins.split(","):
        cleaned = part.strip().rstrip("/")
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            origins.append(cleaned)
    return tuple(origins)


@dataclass(frozen=True)
class Settings:
    app_title: str
    app_version: str
    database_url: str
    jwt_secret: str
    jwt_algorithm: str
    access_token_expire_minutes: int
    supabase_url: str
    supabase_service_role_key: str
    storage_bucket: str
    uploads_dir: Path
    max_upload_bytes: int
    google_client_id: str = ""
    environment: str = "development"
    demo_mode: bool = True
    is_vercel: bool = False
    frontend_origins: tuple[str, ...] = ()
    cron_secret: str = ""
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_name: str = "Multi-Portal Municipal Routing System"

    @property
    def sqlalchemy_database_url(self) -> str:
        return normalize_database_url(self.database_url)

    @property
    def use_supabase_storage(self) -> bool:
        return bool(self.supabase_url.strip() and self.supabase_service_role_key.strip())

    @property
    def storage_provider(self) -> str:
        if self.use_supabase_storage:
            return "supabase"
        if self.environment == "production":
            return "unconfigured"
        return "local"

    @property
    def use_smtp_email(self) -> bool:
        return bool(self.smtp_user.strip() and self.smtp_password.strip())

    @property
    def DEMO_MODE(self) -> bool:
        return self.demo_mode

    @property
    def SMTP_HOST(self) -> str:
        return self.smtp_host

    @property
    def SMTP_PORT(self) -> int:
        return self.smtp_port

    @property
    def SMTP_USER(self) -> str:
        return self.smtp_user

    @property
    def SMTP_PASSWORD(self) -> str:
        return self.smtp_password

    @property
    def SMTP_FROM_NAME(self) -> str:
        return self.smtp_from_name


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    raw_db_url = os.getenv(
        "DATABASE_URL",
        "postgresql://postgres:postgres@localhost:5432/municipal_routing",
    )
    expire_minutes_raw = os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720")
    try:
        expire_minutes = max(1, int(expire_minutes_raw))
    except ValueError:
        expire_minutes = 720

    max_upload_mb_raw = os.getenv("MAX_UPLOAD_MB", "15")
    try:
        max_upload_mb = max(1, int(max_upload_mb_raw))
    except ValueError:
        max_upload_mb = 15

    smtp_port_raw = os.getenv("SMTP_PORT", "587")
    try:
        smtp_port = max(1, int(smtp_port_raw))
    except ValueError:
        smtp_port = 587

    jwt_secret_val = (
        os.getenv("JWT_SECRET")
        or os.getenv("JWT_SECRET_KEY")
        or "dev-insecure-jwt-secret-change-in-production"
    )

    is_vercel = os.getenv("VERCEL", "").strip().lower() in {"1", "true", "yes"}
    demo_mode_raw = os.getenv("DEMO_MODE", "true").strip().lower()
    demo_mode = demo_mode_raw not in {"0", "false", "no", "off"}
    uploads_dir = Path("/tmp/uploads") if is_vercel else (BACKEND_DIR / "uploads")
    frontend_origins = parse_frontend_origins(os.getenv("FRONTEND_ORIGINS", ""))

    return Settings(
        app_title="Multi-Portal Municipal Routing System",
        app_version="1.0.0",
        database_url=raw_db_url,
        jwt_secret=jwt_secret_val,
        jwt_algorithm=os.getenv("JWT_ALGORITHM", "HS256"),
        access_token_expire_minutes=expire_minutes,
        supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        storage_bucket=(
            os.getenv("SUPABASE_STORAGE_BUCKET", "").strip()
            or os.getenv("STORAGE_BUCKET", "").strip()
            or "complaint-media"
        ),
        uploads_dir=uploads_dir,
        max_upload_bytes=max_upload_mb * 1024 * 1024,
        google_client_id=os.getenv("GOOGLE_CLIENT_ID", "").strip(),
        environment=os.getenv("ENVIRONMENT", "development").strip().lower() or "development",
        demo_mode=demo_mode,
        is_vercel=is_vercel,
        frontend_origins=frontend_origins,
        cron_secret=os.getenv("CRON_SECRET", "").strip(),
        smtp_host=os.getenv("SMTP_HOST", "smtp.gmail.com").strip() or "smtp.gmail.com",
        smtp_port=smtp_port,
        smtp_user=os.getenv("SMTP_USER", "").strip(),
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip(),
        smtp_from_name=(
            os.getenv("SMTP_FROM_NAME", "Multi-Portal Municipal Routing System").strip()
            or "Multi-Portal Municipal Routing System"
        ),
    )


settings = get_settings()
