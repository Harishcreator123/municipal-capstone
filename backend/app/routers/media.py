"""Media upload router with Supabase Storage (signed & public URLs) and local dev fallback."""

from __future__ import annotations

import logging
import mimetypes
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from urllib.parse import quote
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from pydantic import BaseModel

from app.config import settings
from app.security import AuthenticatedUser, get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/media", tags=["Media"])

VALID_MEDIA_STAGES = frozenset({"INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"})
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
SAFE_SEGMENT_RE = re.compile(r"[^A-Za-z0-9_-]+")

EXT_MIME_FALLBACKS: dict[str, str] = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".pdf": "application/pdf",
}


class MediaUploadResponse(BaseModel):
    storage_bucket: str
    object_key: str
    file_name: str
    mime_type: str
    file_size_bytes: int
    media_stage: Literal["INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"]
    storage_provider: Literal["supabase", "local"]
    preview_url: str
    capture_lat: float | None = None
    capture_lng: float | None = None
    captured_at: str | None = None


def _sanitize_filename(original_name: str | None) -> str:
    base = Path(original_name or "upload.bin").name
    cleaned = SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        return "upload.bin"
    return cleaned[:120]


def _detect_mime_type(safe_file_name: str, reported_content_type: str | None) -> str:
    ext = Path(safe_file_name).suffix.lower()
    if reported_content_type and reported_content_type not in ("application/octet-stream", "binary/octet-stream"):
        return reported_content_type
    if ext in EXT_MIME_FALLBACKS:
        return EXT_MIME_FALLBACKS[ext]
    guessed, _ = mimetypes.guess_type(safe_file_name)
    return guessed or reported_content_type or "application/octet-stream"


def _build_object_key(media_stage: str, safe_file_name: str, complaint_id: str | None) -> str:
    now = datetime.now(timezone.utc)
    unique_prefix = uuid4().hex
    stage_dir = media_stage.lower()
    if complaint_id:
        safe_cid = SAFE_SEGMENT_RE.sub("", complaint_id.strip())[:64]
        if safe_cid:
            return f"complaints/{safe_cid}/{stage_dir}/{unique_prefix}_{safe_file_name}"
    return f"{stage_dir}/{now:%Y/%m}/{unique_prefix}_{safe_file_name}"


def _normalize_signed_url(base_url: str, signed_path: str) -> str:
    cleaned = signed_path.strip()
    if cleaned.startswith("http://") or cleaned.startswith("https://"):
        return cleaned
    if not cleaned.startswith("/"):
        cleaned = "/" + cleaned
    if cleaned.startswith("/object/"):
        return f"{base_url}/storage/v1{cleaned}"
    if cleaned.startswith("/storage/v1/"):
        return f"{base_url}{cleaned}"
    return f"{base_url}/storage/v1{cleaned}"


def resolve_supabase_media_urls(
    bucket_to_keys: dict[str, list[str]],
    expires_in: int = 3600,
) -> dict[tuple[str, str], str]:
    """Batch-sign Supabase Storage object keys so private and public buckets both render cleanly.

    Uses Supabase Storage v1 batch sign endpoint (1 HTTP round-trip per bucket),
    falling back gracefully for missing seeded placeholder keys so real uploaded files
    always receive a valid signed URL with working Content-Type & CORS headers.
    """
    resolved: dict[tuple[str, str], str] = {}
    if not settings.use_supabase_storage or not bucket_to_keys:
        return resolved

    base_url = settings.supabase_url.rstrip("/")
    service_key = settings.supabase_service_role_key
    auth_headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
        "Content-Type": "application/json",
    }

    try:
        with httpx.Client(timeout=10.0) as client:
            for bucket, raw_keys in bucket_to_keys.items():
                unique_keys = list(dict.fromkeys(k.lstrip("/") for k in raw_keys if k and k.strip()))
                if not unique_keys:
                    continue

                batch_url = f"{base_url}/storage/v1/object/sign/{bucket}"
                try:
                    resp = client.post(
                        batch_url,
                        json={"expiresIn": expires_in, "paths": unique_keys},
                        headers=auth_headers,
                    )
                    if resp.status_code == 200:
                        items = resp.json()
                        if isinstance(items, list):
                            for entry in items:
                                if not isinstance(entry, dict):
                                    continue
                                path_val = str(entry.get("path") or "").lstrip("/")
                                signed_val = entry.get("signedURL") or entry.get("signedUrl")
                                if path_val and signed_val and not entry.get("error"):
                                    resolved[(bucket, path_val)] = _normalize_signed_url(
                                        base_url, str(signed_val)
                                    )
                            continue
                except httpx.HTTPError as exc:
                    logger.warning("Supabase batch sign failed for bucket %s: %s", bucket, exc)

                # Single-key fallback if batch endpoint returned non-200
                for key in unique_keys:
                    if (bucket, key) in resolved:
                        continue
                    encoded_key = quote(key, safe="/")
                    single_url = f"{base_url}/storage/v1/object/sign/{bucket}/{encoded_key}"
                    try:
                        s_resp = client.post(
                            single_url,
                            json={"expiresIn": expires_in},
                            headers=auth_headers,
                        )
                        if s_resp.status_code == 200:
                            s_data = s_resp.json()
                            signed_val = s_data.get("signedURL") or s_data.get("signedUrl")
                            if signed_val:
                                resolved[(bucket, key)] = _normalize_signed_url(
                                    base_url, str(signed_val)
                                )
                    except httpx.HTTPError:
                        continue
    except Exception as exc:
        logger.warning("Unexpected error signing Supabase Storage URLs: %s", exc)

    return resolved


async def _upload_to_supabase(
    bucket: str,
    object_key: str,
    content: bytes,
    mime_type: str,
) -> str:
    base_url = settings.supabase_url.rstrip("/")
    service_key = settings.supabase_service_role_key
    encoded_key = quote(object_key, safe="/")
    upload_url = f"{base_url}/storage/v1/object/{bucket}/{encoded_key}"

    headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
        "Content-Type": mime_type,
        "Cache-Control": "3600",
        "x-upsert": "true",
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            upload_resp = await client.post(upload_url, content=content, headers=headers)
            if upload_resp.status_code not in (200, 201):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=(
                        f"Supabase Storage upload failed ({upload_resp.status_code}): "
                        f"{upload_resp.text[:300]}"
                    ),
                )

            # Generate a 1-hour signed URL so private buckets render seamlessly with proper MIME & CORS
            sign_url = f"{base_url}/storage/v1/object/sign/{bucket}/{encoded_key}"
            sign_resp = await client.post(
                sign_url,
                json={"expiresIn": 3600},
                headers={
                    "Authorization": f"Bearer {service_key}",
                    "apikey": service_key,
                    "Content-Type": "application/json",
                },
            )
            if sign_resp.status_code == 200:
                s_data = sign_resp.json()
                signed_path = s_data.get("signedURL") or s_data.get("signedUrl")
                if signed_path:
                    return _normalize_signed_url(base_url, str(signed_path))
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to communicate with Supabase Storage: {exc}",
        ) from exc

    return f"{base_url}/storage/v1/object/public/{bucket}/{encoded_key}"


def _save_to_local_disk(
    request: Request,
    object_key: str,
    content: bytes,
) -> str:
    uploads_root = settings.uploads_dir.resolve()
    uploads_root.mkdir(parents=True, exist_ok=True)

    target_path = (uploads_root / Path(*object_key.split("/"))).resolve()
    if uploads_root not in target_path.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage object key path.",
        )

    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(content)

    base_url = str(request.base_url).rstrip("/")
    return f"{base_url}/uploads/{quote(object_key, safe='/')}"


def _parse_optional_timestamp(raw_ts: str | None) -> str | None:
    if not raw_ts or not raw_ts.strip():
        return None
    cleaned = raw_ts.strip()
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except ValueError:
        return datetime.now(timezone.utc).isoformat()


@router.post(
    "/upload",
    response_model=MediaUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload complaint evidence media to Supabase Storage (or local dev uploads) with optional GPS geo-stamp",
)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
    media_stage: str = Form("INTAKE"),
    complaint_id: str | None = Form(default=None),
    capture_lat: float | None = Form(default=None),
    capture_lng: float | None = Form(default=None),
    captured_at: str | None = Form(default=None),
    _current_user: AuthenticatedUser = Depends(get_current_user),
) -> MediaUploadResponse:
    normalized_stage = media_stage.strip().upper()
    if normalized_stage not in VALID_MEDIA_STAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Invalid media_stage '{media_stage}'. "
                f"Allowed values: {', '.join(sorted(VALID_MEDIA_STAGES))}."
            ),
        )

    if capture_lat is not None and not (-90.0 <= capture_lat <= 90.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="capture_lat must be between -90 and 90.",
        )
    if capture_lng is not None and not (-180.0 <= capture_lng <= 180.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="capture_lng must be between -180 and 180.",
        )

    content = await file.read()
    file_size_bytes = len(content)
    if file_size_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if file_size_bytes > settings.max_upload_bytes:
        max_mb = settings.max_upload_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Uploaded file exceeds the maximum allowed size of {max_mb} MB.",
        )

    safe_file_name = _sanitize_filename(file.filename)
    mime_type = _detect_mime_type(safe_file_name, file.content_type)
    bucket = settings.storage_bucket
    object_key = _build_object_key(normalized_stage, safe_file_name, complaint_id)

    if settings.use_supabase_storage:
        preview_url = await _upload_to_supabase(
            bucket=bucket,
            object_key=object_key,
            content=content,
            mime_type=mime_type,
        )
        provider: Literal["supabase", "local"] = "supabase"
    elif settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Persistent cloud media storage is not configured for production. "
                "Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET."
            ),
        )
    else:
        preview_url = _save_to_local_disk(
            request=request,
            object_key=object_key,
            content=content,
        )
        provider = "local"

    resolved_captured_at = _parse_optional_timestamp(captured_at)
    if resolved_captured_at is None and capture_lat is not None and capture_lng is not None:
        resolved_captured_at = datetime.now(timezone.utc).isoformat()

    return MediaUploadResponse(
        storage_bucket=bucket,
        object_key=object_key,
        file_name=safe_file_name,
        mime_type=mime_type,
        file_size_bytes=file_size_bytes,
        media_stage=normalized_stage,  # type: ignore[arg-type]
        storage_provider=provider,
        preview_url=preview_url,
        capture_lat=capture_lat,
        capture_lng=capture_lng,
        captured_at=resolved_captured_at,
    )
