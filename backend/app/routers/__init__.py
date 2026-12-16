"""API routers for Multi-Portal Municipal Routing System."""

from app.routers import auth, complaints, master, media, voice_and_sla

__all__ = ["auth", "complaints", "master", "media", "voice_and_sla"]
