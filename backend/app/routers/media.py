"""Media upload router with Supabase Storage and local filesystem fallback."""

from __future__ import annotations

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

router = APIRouter(prefix="/api/media", tags=["Media"])

VALID_MEDIA_STAGES = frozenset({"INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"})
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
SAFE_SEGMENT_RE = re.compile(r"[^A-Za-z0-9_-]+")


class MediaUploadResponse(BaseModel):
    storage_bucket: str
    object_key: str
    file_name: str
    mime_type: str
    file_size_bytes: int
    media_stage: Literal["INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"]
    storage_provider: Literal["supabase", "local"]
    preview_url: str


def _sanitize_filename(original_name: str | None) -> str:
    base = Path(original_name or "upload.bin").name
    cleaned = SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        return "upload.bin"
    return cleaned[:120]


def _build_object_key(media_stage: str, safe_file_name: str, complaint_id: str | None) -> str:
    now = datetime.now(timezone.utc)
    unique_prefix = uuid4().hex
    stage_dir = media_stage.lower()
    if complaint_id:
        safe_cid = SAFE_SEGMENT_RE.sub("", complaint_id.strip())[:64]
        if safe_cid:
            return f"complaints/{safe_cid}/{stage_dir}/{unique_prefix}_{safe_file_name}"
    return f"{stage_dir}/{now:%Y/%m}/{unique_prefix}_{safe_file_name}"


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

            # Generate a 1-hour signed URL so private buckets render seamlessly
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
                signed_path = sign_resp.json().get("signedURL")
                if signed_path:
                    if signed_path.startswith("http://") or signed_path.startswith("https://"):
                        return signed_path
                    if not signed_path.startswith("/"):
                        signed_path = "/" + signed_path
                    if signed_path.startswith("/object/"):
                        return f"{base_url}/storage/v1{signed_path}"
                    return f"{base_url}{signed_path}"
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


@router.post(
    "/upload",
    response_model=MediaUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload complaint evidence media to Supabase Storage or local uploads",
)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
    media_stage: str = Form("INTAKE"),
    complaint_id: str | None = Form(default=None),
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
    guessed_mime, _ = mimetypes.guess_type(safe_file_name)
    mime_type = (
        file.content_type
        if file.content_type and file.content_type != "application/octet-stream"
        else guessed_mime or file.content_type or "application/octet-stream"
    )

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

    return MediaUploadResponse(
        storage_bucket=bucket,
        object_key=object_key,
        file_name=safe_file_name,
        mime_type=mime_type,
        file_size_bytes=file_size_bytes,
        media_stage=normalized_stage,  # type: ignore[arg-type]
        storage_provider=provider,
        preview_url=preview_url,
    )
