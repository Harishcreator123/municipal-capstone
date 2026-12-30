"""FastAPI application entrypoint for Multi-Portal Municipal Routing System."""

from __future__ import annotations

import os

from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import parse_frontend_origins, settings
from app.database import get_db
from app.routers import auth, complaints, master, media, notifications, staff, voice_and_sla

ALLOWED_LOCAL_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
]

# Matches *.vercel.app over HTTPS (production and preview deployments)
VERCEL_ORIGIN_REGEX = r"^https://([a-zA-Z0-9-]+\.)+vercel\.app$"


def _build_cors_origins() -> list[str]:
    """Combine local dev origins with comma-separated FRONTEND_ORIGINS (trailing slashes stripped)."""
    env_origins = parse_frontend_origins(os.getenv("FRONTEND_ORIGINS", ""))
    combined: list[str] = []
    seen: set[str] = set()
    for origin in (*ALLOWED_LOCAL_ORIGINS, *settings.frontend_origins, *env_origins):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            combined.append(cleaned)
    return combined


ALLOWED_CORS_ORIGINS = _build_cors_origins()

app = FastAPI(
    title=settings.app_title,
    version=settings.app_version,
    description=(
        "Unified Municipal Grievance & Civic Operations API backed by PostgreSQL + PostGIS."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_origin_regex=VERCEL_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure uploads directory exists (uses /tmp/uploads on Vercel read-only filesystem)
try:
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount(
        "/uploads",
        StaticFiles(directory=str(settings.uploads_dir)),
        name="uploads",
    )
except OSError:
    pass

app.include_router(auth.router)
app.include_router(master.router)
app.include_router(media.router)
app.include_router(complaints.router)
app.include_router(notifications.router)
app.include_router(staff.router)
app.include_router(voice_and_sla.router)


@app.get("/", tags=["System"], summary="API metadata root")
def root() -> dict[str, str]:
    return {
        "service": settings.app_title,
        "version": settings.app_version,
        "docs": "/docs",
        "health": "/api/health",
    }


@app.get("/api/health", tags=["System"], summary="Verify PostgreSQL and PostGIS connectivity")
def health_check(db: Session = Depends(get_db)) -> JSONResponse:
    try:
        row = (
            db.execute(
                text(
                    """
                    SELECT
                        current_database() AS database_name,
                        PostGIS_Version() AS postgis_version
                    """
                )
            )
            .mappings()
            .one()
        )
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={
                "status": "ok",
                "service": settings.app_title,
                "version": settings.app_version,
                "database": "connected",
                "database_name": row["database_name"],
                "postgis_version": row["postgis_version"],
                "storage_provider": settings.storage_provider,
                "storage_bucket": settings.storage_bucket,
            },
        )
    except Exception as exc:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "degraded",
                "service": settings.app_title,
                "version": settings.app_version,
                "database": "error",
                "detail": str(exc),
            },
        )
