"""Complaint intake, DAA routing, FSM governance, verification, feedback, and duplicate links."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.routers.media import resolve_supabase_media_urls
from app.security import AuthenticatedUser, get_current_user, require_roles
from app.services.daa_engine import (
    calculate_priority,
    find_duplicate_candidates,
    normalize_priority_reason,
    scan_nearby_duplicates_for_complaint,
    spatial_route_complaint,
)

router = APIRouter(prefix="/api/complaints", tags=["Complaints"])

VALID_CATEGORIES = frozenset({"A", "B", "C", "D", "E", "F", "G", "H"})
VALID_MEDIA_STAGES = frozenset({"INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"})


# ============================================================================
# Pydantic Schemas
# ============================================================================


class MediaAttachmentIn(BaseModel):
    media_stage: Literal["INTAKE", "INSPECTION", "COMPLETION", "OFFICIAL_DOC"] = "INTAKE"
    storage_bucket: str = Field(default_factory=lambda: settings.storage_bucket, max_length=100)
    object_key: str = Field(..., min_length=1)
    file_name: str | None = None
    mime_type: str | None = None
    file_size_bytes: int | None = Field(default=None, ge=0)
    is_restricted: bool = False
    capture_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    capture_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    captured_at: datetime | None = None


class CreateComplaintRequest(BaseModel):
    category_code: str = Field(..., min_length=1, max_length=1)
    subcategory_id: int | None = Field(default=None, gt=0)
    custom_issue_title: str | None = Field(default=None, max_length=200)
    title: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=5000)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    landmark: str | None = Field(default=None, max_length=500)
    municipality_id: int | None = Field(default=None, gt=0)
    ward_id: int | None = Field(default=None, gt=0)
    is_emergency: bool = False
    is_sos_mode: bool = False
    citizen_callback_phone: str | None = Field(default=None, max_length=30)
    recomplaint_parent_id: UUID | None = None
    checklist_responses: dict[str, Any] = Field(default_factory=dict)
    media_items: list[MediaAttachmentIn] = Field(default_factory=list)

    @field_validator("category_code")
    @classmethod
    def validate_category(cls, value: str) -> str:
        code = value.strip().upper()
        if code not in VALID_CATEGORIES:
            raise ValueError("category_code must be one of A, B, C, D, E, F, G, H.")
        return code

    @field_validator("title", "description")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return value.strip()

    @field_validator("custom_issue_title", "citizen_callback_phone")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_required_fields_for_mode(self) -> "CreateComplaintRequest":
        if not self.is_sos_mode:
            if len(self.title) < 4:
                raise ValueError("title must be at least 4 characters.")
            if len(self.description) < 10:
                raise ValueError("description must be at least 10 characters.")
        return self


class AssignComplaintRequest(BaseModel):
    subdivision_id: int = Field(..., gt=0)
    local_team_id: int | None = Field(default=None, gt=0)
    approved_deadline_at: datetime | None = None
    reason: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = Field(default=None, gt=0)


class AssignTeamRequest(BaseModel):
    local_team_id: int = Field(..., gt=0)
    instructions: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = Field(default=None, gt=0)


class StatusTransitionRequest(BaseModel):
    to_status: str = Field(..., min_length=3, max_length=35)
    expected_version: int = Field(..., gt=0)
    reason: str | None = Field(default=None, max_length=1000)
    blocker_reason: str | None = Field(default=None, max_length=250)

    @field_validator("to_status")
    @classmethod
    def normalize_status(cls, value: str) -> str:
        return value.strip().upper()


class SubmitVerificationRequest(BaseModel):
    inspection_notes: str | None = Field(default=None, max_length=3000)
    work_summary: str = Field(..., min_length=5, max_length=3000)
    transition_to_pending_verification: bool = True
    expected_version: int | None = Field(default=None, gt=0)
    media_items: list[MediaAttachmentIn] = Field(default_factory=list)


class ReviewVerificationRequest(BaseModel):
    verification_status: Literal["VERIFIED", "RETURNED_FOR_REWORK"]
    review_remarks: str | None = Field(default=None, max_length=2000)
    move_to_citizen_confirmation: bool = True


class CitizenFeedbackRequest(BaseModel):
    is_resolved: bool
    rating: int = Field(..., ge=1, le=5)
    comments: str | None = Field(default=None, max_length=2000)


class ReviewLinkRequest(BaseModel):
    action: Literal["CONFIRMED", "DISMISSED"]
    reason: str | None = Field(default=None, max_length=1000)


class MergeDuplicateRequest(BaseModel):
    child_complaint_id: UUID
    confirm: bool = Field(
        default=False,
        description="Explicit officer confirmation required before linking a child ticket as DUPLICATE_LINKED.",
    )
    reason: str | None = Field(default=None, max_length=1000)


class ComplaintMessageCreateRequest(BaseModel):
    body: str = Field(..., min_length=2, max_length=2000)
    message_type: Literal["OFFICIAL_UPDATE", "INFO_REQUEST", "INTERNAL_NOTE"] = "OFFICIAL_UPDATE"
    visible_to_citizen: bool = True

    @field_validator("body")
    @classmethod
    def clean_body(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Message body must be at least 2 characters.")
        return cleaned


def _table_exists(db: Session, table_name: str) -> bool:
    row = db.execute(
        text(
            """
            SELECT 1
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = :tname
            LIMIT 1
            """
        ),
        {"tname": table_name},
    ).first()
    return row is not None


def _table_has_column(db: Session, table_name: str, column_name: str) -> bool:
    row = db.execute(
        text(
            """
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = :tname
              AND column_name = :cname
            LIMIT 1
            """
        ),
        {"tname": table_name, "cname": column_name},
    ).first()
    return row is not None


def _recalculate_capped_duplicate_priority(db: Session, master_complaint_id: UUID) -> None:
    """Recompute a master ticket's priority using capped duplicate boost (never overrides safety hazards)."""
    master = (
        db.execute(
            text(
                """
                SELECT
                    c.id, c.category_code, c.subcategory_id, c.title, c.description,
                    c.is_emergency, c.is_sos_mode, c.checklist_responses,
                    cat.code, cat.name, cat.default_sla_hours, cat.is_emergency_default,
                    sc.default_severity AS subcat_severity
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                WHERE c.id = :mid
                """
            ),
            {"mid": master_complaint_id},
        )
        .mappings()
        .first()
    )
    if master is None:
        return

    confirmed_count_row = db.execute(
        text(
            """
            SELECT COUNT(*) AS cnt
            FROM complaint_links
            WHERE primary_complaint_id = :mid
              AND status = 'CONFIRMED'
            """
        ),
        {"mid": master_complaint_id},
    ).mappings().one()
    confirmed_dups = int(confirmed_count_row["cnt"] or 0)

    tmpl_row = (
        db.execute(
            text(
                """
                SELECT questions_json
                FROM checklist_templates
                WHERE is_active = TRUE
                  AND (
                      (:sid IS NOT NULL AND subcategory_id = :sid)
                      OR (category_code = :code AND subcategory_id IS NULL)
                  )
                ORDER BY CASE WHEN subcategory_id IS NOT NULL THEN 0 ELSE 1 END ASC, id ASC
                LIMIT 1
                """
            ),
            {"sid": master["subcategory_id"], "code": master["category_code"].strip()},
        )
        .mappings()
        .first()
    )
    questions = _parse_json_field(tmpl_row["questions_json"]) if tmpl_row else []
    if not isinstance(questions, list):
        questions = []

    checklist = _parse_json_field(master["checklist_responses"])
    if not isinstance(checklist, dict):
        checklist = {}

    new_score, new_band, new_reason = calculate_priority(
        category_row=dict(master),
        is_emergency=bool(master["is_emergency"]),
        description=f"{master['title']}. {master['description']}",
        checklist_responses=checklist,
        duplicate_count=confirmed_dups,
        subcategory_severity=(
            int(master["subcat_severity"]) if master["subcat_severity"] is not None else None
        ),
        checklist_questions=questions,
        is_sos_mode=bool(master["is_sos_mode"]),
    )
    db.execute(
        text(
            """
            UPDATE complaints
            SET priority_score = :score,
                priority_band = :band,
                priority_reason = CAST(:reason AS jsonb)
            WHERE id = :mid
            """
        ),
        {
            "score": new_score,
            "band": new_band,
            "reason": json.dumps(new_reason),
            "mid": master_complaint_id,
        },
    )


# ============================================================================
# Shared Helpers (also imported by voice_and_sla.py)
# ============================================================================


def _parse_json_field(value: Any) -> Any:
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return value
    return value


def _serialize_row(row: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in dict(row).items():
        if isinstance(value, UUID):
            out[key] = str(value)
        elif isinstance(value, datetime):
            out[key] = value.isoformat()
        elif key in ("priority_score", "similarity_score") and value is not None:
            out[key] = float(value)
        elif key in ("priority_reason", "checklist_responses", "score_breakdown"):
            out[key] = _parse_json_field(value)
        elif key == "category_code" and isinstance(value, str):
            out[key] = value.strip()
        else:
            out[key] = value
    return out


def build_media_preview_url(request: Request, storage_bucket: str, object_key: str) -> str:
    encoded_key = quote(object_key.lstrip("/"), safe="/")
    if settings.use_supabase_storage:
        return f"{settings.supabase_url}/storage/v1/object/public/{storage_bucket}/{encoded_key}"
    base_url = str(request.base_url).rstrip("/")
    return f"{base_url}/uploads/{encoded_key}"


def resolve_media_preview_urls(request: Request, media_items: list[dict[str, Any]]) -> None:
    """Attach valid Supabase signed URLs (batch-signed in 1 call) or local preview URLs to media dicts."""
    if not media_items:
        return
    signed_map: dict[tuple[str, str], str] = {}
    if settings.use_supabase_storage:
        bucket_to_keys: dict[str, list[str]] = {}
        for item in media_items:
            bucket = str(item.get("storage_bucket") or settings.storage_bucket)
            key = str(item.get("object_key") or "").lstrip("/")
            if key:
                bucket_to_keys.setdefault(bucket, []).append(key)
        signed_map = resolve_supabase_media_urls(bucket_to_keys, expires_in=3600)

    for item in media_items:
        bucket = str(item.get("storage_bucket") or settings.storage_bucket)
        key = str(item.get("object_key") or "").lstrip("/")
        signed_url = signed_map.get((bucket, key))
        item["preview_url"] = (
            signed_url if signed_url else build_media_preview_url(request, bucket, key)
        )


def generate_ticket_no(db: Session, municipality_code: str | None) -> str:
    prefix = (municipality_code or "MUN").strip().upper()[:6]
    year = datetime.now(timezone.utc).year
    for _ in range(10):
        suffix = f"{secrets.randbelow(900000) + 100000}"
        candidate = f"{prefix}-{year}-{suffix}"
        exists = db.execute(
            text("SELECT 1 FROM complaints WHERE ticket_no = :ticket_no"),
            {"ticket_no": candidate},
        ).first()
        if exists is None:
            return candidate
    return f"{prefix}-{year}-{secrets.token_hex(3).upper()}"


def log_audit(
    db: Session,
    actor_id: UUID | None,
    actor_role: str | None,
    entity_type: str,
    entity_id: str | UUID,
    action: str,
    old_values: dict[str, Any] | None = None,
    new_values: dict[str, Any] | None = None,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO audit_trail (
                actor_id, actor_role, entity_type, entity_id, action, old_values, new_values
            )
            VALUES (
                :actor_id,
                :actor_role,
                :entity_type,
                :entity_id,
                :action,
                CAST(:old_values AS jsonb),
                CAST(:new_values AS jsonb)
            )
            """
        ),
        {
            "actor_id": actor_id,
            "actor_role": actor_role,
            "entity_type": entity_type,
            "entity_id": str(entity_id),
            "action": action,
            "old_values": json.dumps(old_values, default=str) if old_values is not None else None,
            "new_values": json.dumps(new_values, default=str) if new_values is not None else None,
        },
    )


def log_status_history(
    db: Session,
    complaint_id: UUID,
    from_status: str | None,
    to_status: str,
    changed_by: UUID | None,
    changed_role: str | None,
    reason: str | None = None,
) -> None:
    db.execute(
        text(
            """
            INSERT INTO status_history (
                complaint_id, from_status, to_status, changed_by, changed_role, reason
            )
            VALUES (
                :complaint_id, :from_status, :to_status, :changed_by, :changed_role, :reason
            )
            """
        ),
        {
            "complaint_id": complaint_id,
            "from_status": from_status,
            "to_status": to_status,
            "changed_by": changed_by,
            "changed_role": changed_role,
            "reason": reason,
        },
    )


def attach_media_items(
    db: Session,
    complaint_id: UUID,
    uploaded_by: UUID | None,
    media_items: list[MediaAttachmentIn],
) -> list[dict[str, Any]]:
    inserted_media: list[dict[str, Any]] = []
    if not media_items:
        return inserted_media
    has_geo_cols = _table_has_column(db, "complaint_media", "capture_lat")
    for item in media_items:
        resolved_captured_at = (
            item.captured_at
            if item.captured_at is not None
            else (
                datetime.now(timezone.utc)
                if item.capture_lat is not None and item.capture_lng is not None
                else None
            )
        )
        if has_geo_cols:
            row = (
                db.execute(
                    text(
                        """
                        INSERT INTO complaint_media (
                            complaint_id,
                            uploaded_by,
                            media_stage,
                            storage_bucket,
                            object_key,
                            file_name,
                            mime_type,
                            file_size_bytes,
                            is_restricted,
                            capture_lat,
                            capture_lng,
                            captured_at
                        )
                        VALUES (
                            :complaint_id,
                            :uploaded_by,
                            :media_stage,
                            :storage_bucket,
                            :object_key,
                            :file_name,
                            :mime_type,
                            :file_size_bytes,
                            :is_restricted,
                            :capture_lat,
                            :capture_lng,
                            :captured_at
                        )
                        RETURNING
                            id, complaint_id, uploaded_by, media_stage,
                            storage_bucket, object_key, file_name, mime_type,
                            file_size_bytes, is_restricted,
                            capture_lat, capture_lng, captured_at, created_at
                        """
                    ),
                    {
                        "complaint_id": complaint_id,
                        "uploaded_by": uploaded_by,
                        "media_stage": item.media_stage,
                        "storage_bucket": item.storage_bucket or settings.storage_bucket,
                        "object_key": item.object_key,
                        "file_name": item.file_name,
                        "mime_type": item.mime_type,
                        "file_size_bytes": item.file_size_bytes,
                        "is_restricted": item.is_restricted,
                        "capture_lat": item.capture_lat,
                        "capture_lng": item.capture_lng,
                        "captured_at": resolved_captured_at,
                    },
                )
                .mappings()
                .one()
            )
        else:
            row = (
                db.execute(
                    text(
                        """
                        INSERT INTO complaint_media (
                            complaint_id,
                            uploaded_by,
                            media_stage,
                            storage_bucket,
                            object_key,
                            file_name,
                            mime_type,
                            file_size_bytes,
                            is_restricted
                        )
                        VALUES (
                            :complaint_id,
                            :uploaded_by,
                            :media_stage,
                            :storage_bucket,
                            :object_key,
                            :file_name,
                            :mime_type,
                            :file_size_bytes,
                            :is_restricted
                        )
                        RETURNING
                            id, complaint_id, uploaded_by, media_stage,
                            storage_bucket, object_key, file_name, mime_type,
                            file_size_bytes, is_restricted, created_at
                        """
                    ),
                    {
                        "complaint_id": complaint_id,
                        "uploaded_by": uploaded_by,
                        "media_stage": item.media_stage,
                        "storage_bucket": item.storage_bucket or settings.storage_bucket,
                        "object_key": item.object_key,
                        "file_name": item.file_name,
                        "mime_type": item.mime_type,
                        "file_size_bytes": item.file_size_bytes,
                        "is_restricted": item.is_restricted,
                    },
                )
                .mappings()
                .one()
            )
        inserted_media.append(_serialize_row(row))
    return inserted_media


def _check_proof_requirements(
    db: Session,
    complaint_id: UUID,
    category_row: dict[str, Any],
) -> None:
    missing: list[str] = []

    if category_row.get("requires_completion_photo"):
        has_completion = db.execute(
            text(
                """
                SELECT 1
                FROM complaint_media
                WHERE complaint_id = :cid
                  AND media_stage = 'COMPLETION'
                LIMIT 1
                """
            ),
            {"cid": complaint_id},
        ).first()
        if has_completion is None:
            missing.append("COMPLETION photo in complaint_media")

    if category_row.get("requires_inspection_report"):
        has_report = db.execute(
            text(
                """
                SELECT 1
                FROM verification_reports
                WHERE complaint_id = :cid
                LIMIT 1
                """
            ),
            {"cid": complaint_id},
        ).first()
        has_inspection_media = db.execute(
            text(
                """
                SELECT 1
                FROM complaint_media
                WHERE complaint_id = :cid
                  AND media_stage = 'INSPECTION'
                LIMIT 1
                """
            ),
            {"cid": complaint_id},
        ).first()
        if has_report is None and has_inspection_media is None:
            missing.append("inspection report in verification_reports or INSPECTION media")

    if category_row.get("requires_official_doc"):
        has_doc = db.execute(
            text(
                """
                SELECT 1
                FROM complaint_media
                WHERE complaint_id = :cid
                  AND media_stage = 'OFFICIAL_DOC'
                LIMIT 1
                """
            ),
            {"cid": complaint_id},
        ).first()
        if has_doc is None:
            missing.append("OFFICIAL_DOC artifact in complaint_media")

    if missing:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Proof verification failed for this category. Missing required evidence: "
                + "; ".join(missing)
                + "."
            ),
        )


def _load_complaint_with_category(db: Session, complaint_id: UUID) -> dict[str, Any]:
    row = (
        db.execute(
            text(
                """
                SELECT
                    c.*,
                    cat.name AS category_name,
                    cat.default_sla_hours,
                    cat.requires_completion_photo,
                    cat.requires_inspection_report,
                    cat.requires_official_doc,
                    cat.is_emergency_eligible
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                WHERE c.id = :cid
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found.",
        )
    return dict(row)


def _assert_complaint_access(complaint: dict[str, Any], user: AuthenticatedUser) -> None:
    if user.role == "SYSTEM_ADMIN":
        return
    if user.role == "MAIN_OFFICE":
        if (
            user.municipality_id is not None
            and complaint.get("municipality_id") is not None
            and complaint["municipality_id"] != user.municipality_id
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Complaint belongs to a different municipality.",
            )
        return
    if user.role == "CITIZEN":
        if complaint.get("citizen_id") != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only access complaints you submitted.",
            )
        return
    if user.role == "SUBDIVISION":
        if user.subdivision_id is None or complaint.get("subdivision_id") != user.subdivision_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Complaint is not assigned to your subdivision.",
            )
        return
    if user.role == "LOCAL_TEAM":
        if user.local_team_id is None or complaint.get("assigned_team_id") != user.local_team_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Complaint is not assigned to your local team.",
            )
        return


def create_complaint_with_daa(
    db: Session,
    *,
    citizen_id: UUID | None,
    actor_id: UUID | None,
    actor_role: str,
    channel: Literal["WEB", "VOICE_BOT"],
    category_code: str,
    subcategory_id: int | None,
    title: str,
    description: str,
    latitude: float | None,
    longitude: float | None,
    landmark: str | None,
    fallback_municipality_id: int | None,
    fallback_ward_id: int | None,
    is_emergency: bool,
    recomplaint_parent_id: UUID | None,
    checklist_responses: dict[str, Any],
    media_items: list[MediaAttachmentIn],
    custom_issue_title: str | None = None,
    is_sos_mode: bool = False,
    citizen_callback_phone: str | None = None,
) -> dict[str, Any]:
    """Full DAA complaint creation pipeline shared by Web and Voice Bot intake."""
    normalized_cat = category_code.strip().upper()
    category_row = (
        db.execute(
            text("SELECT * FROM categories WHERE code = :code"),
            {"code": normalized_cat},
        )
        .mappings()
        .first()
    )
    if category_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid category_code '{category_code}'.",
        )
    cat_dict = dict(category_row)

    subcat_dict: dict[str, Any] | None = None
    if subcategory_id is not None:
        subcat_row = (
            db.execute(
                text(
                    """
                    SELECT id, name, default_severity, sla_hours
                    FROM subcategories
                    WHERE id = :sid AND category_code = :code AND is_active = TRUE
                    """
                ),
                {"sid": subcategory_id, "code": normalized_cat},
            )
            .mappings()
            .first()
        )
        if subcat_row is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected subcategory does not belong to this category or is inactive.",
            )
        subcat_dict = dict(subcat_row)

    if recomplaint_parent_id is not None:
        parent = db.execute(
            text("SELECT id FROM complaints WHERE id = :pid"),
            {"pid": recomplaint_parent_id},
        ).first()
        if parent is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Referenced recomplaint_parent_id does not exist.",
            )

    cleaned_custom = (custom_issue_title or "").strip() or None
    cleaned_callback = (citizen_callback_phone or "").strip() or None

    # Auto-populate clear SOS emergency headline/description when minimal SOS payload is sent
    effective_title = (title or "").strip()
    effective_desc = (description or "").strip()
    if is_sos_mode:
        emergency_label = (
            cleaned_custom
            or (subcat_dict["name"] if subcat_dict else None)
            or cat_dict["name"]
        )
        if len(effective_title) < 4:
            lm_suffix = f" near {landmark.strip()}" if landmark and landmark.strip() else ""
            effective_title = f"SOS EMERGENCY: {emergency_label}{lm_suffix}"[:300]
        if len(effective_desc) < 10:
            cb_note = (
                f" Immediate officer callback requested at {cleaned_callback}."
                if cleaned_callback
                else ""
            )
            extra_note = f" Citizen note: {effective_desc}." if effective_desc else ""
            effective_desc = (
                f"1-Tap Emergency SOS Alert dispatched for {emergency_label}.{extra_note}{cb_note}"
            )

    stored_description = (
        f"[Custom Issue: {cleaned_custom}] {effective_desc}"
        if cleaned_custom and not effective_desc.startswith(f"[Custom Issue: {cleaned_custom}]")
        else effective_desc
    )

    # Load active checklist questions for accurate isEmergencyTrigger (+25) scoring
    tmpl_row = (
        db.execute(
            text(
                """
                SELECT questions_json
                FROM checklist_templates
                WHERE is_active = TRUE
                  AND (
                      (:sid IS NOT NULL AND subcategory_id = :sid)
                      OR (category_code = :code AND subcategory_id IS NULL)
                  )
                ORDER BY CASE WHEN subcategory_id IS NOT NULL THEN 0 ELSE 1 END ASC, id ASC
                LIMIT 1
                """
            ),
            {"sid": subcategory_id, "code": normalized_cat},
        )
        .mappings()
        .first()
    )
    active_checklist_questions = (
        _parse_json_field(tmpl_row["questions_json"])
        if tmpl_row is not None
        else []
    )
    if not isinstance(active_checklist_questions, list):
        active_checklist_questions = []

    # 1. Spatial routing & least-loaded team recommendation
    #    GPS coordinates always take precedence over user profile or payload municipality_id.
    routing = spatial_route_complaint(
        db=db,
        latitude=latitude,
        longitude=longitude,
        category_code=normalized_cat,
        fallback_ward_id=fallback_ward_id,
        fallback_municipality_id=fallback_municipality_id,
    )
    gps_overrode_municipality = bool(
        latitude is not None
        and longitude is not None
        and routing.get("routing_method")
        in ("EXACT_CONTAINMENT", "GPS_BUFFER_FALLBACK", "NEAREST_CITY_FALLBACK")
        and fallback_municipality_id is not None
        and routing.get("municipality_id") is not None
        and routing.get("municipality_id") != fallback_municipality_id
    )
    routing["gps_overrode_municipality"] = gps_overrode_municipality

    # 2. Automatic emergency, SOS & Fire Service flags + initial priority calculation
    is_fire_service = normalized_cat == "H"
    subcat_severity = int(subcat_dict["default_severity"]) if subcat_dict else None
    requested_emergency = bool(
        is_sos_mode
        or is_emergency
        or is_fire_service
        or bool(cat_dict.get("is_emergency_default", False))
        or (subcat_severity is not None and subcat_severity >= 5)
    )

    similarity_title = f"{cleaned_custom} - {effective_title}" if cleaned_custom else effective_title
    combined_desc = f"{similarity_title}. {stored_description}"
    priority_score, priority_band, priority_reason = calculate_priority(
        category_row=cat_dict,
        is_emergency=requested_emergency,
        description=combined_desc,
        checklist_responses=checklist_responses,
        duplicate_count=0,
        subcategory_severity=subcat_severity,
        checklist_questions=active_checklist_questions,
        is_sos_mode=is_sos_mode,
    )
    effective_emergency = bool(
        requested_emergency or priority_reason.get("emergency_override", False)
    )

    # 3. Initial SLA deadline from subcategory sla_hours (falling back to category default_sla_hours)
    effective_sla_hours = (
        int(subcat_dict["sla_hours"])
        if subcat_dict and subcat_dict.get("sla_hours") is not None
        else int(cat_dict["default_sla_hours"])
    )
    if is_sos_mode:
        effective_sla_hours = min(effective_sla_hours, 2)
    deadline_at = datetime.now(timezone.utc) + timedelta(hours=effective_sla_hours)

    ticket_no = generate_ticket_no(db, routing.get("municipality_code"))
    has_coords = latitude is not None and longitude is not None

    location_expr = (
        "ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)"
        if has_coords
        else "NULL"
    )

    inserted = (
        db.execute(
            text(
                f"""
                INSERT INTO complaints (
                    ticket_no,
                    citizen_id,
                    channel,
                    category_code,
                    subcategory_id,
                    title,
                    description,
                    latitude,
                    longitude,
                    location_point,
                    landmark,
                    municipality_id,
                    zone_id,
                    ward_id,
                    department_id,
                    subdivision_id,
                    assigned_team_id,
                    status,
                    is_emergency,
                    is_fire_service,
                    is_sos_mode,
                    citizen_callback_phone,
                    upvote_count,
                    priority_score,
                    priority_band,
                    priority_reason,
                    recomplaint_parent_id,
                    checklist_responses,
                    deadline_at,
                    version
                )
                VALUES (
                    :ticket_no,
                    :citizen_id,
                    :channel,
                    :category_code,
                    :subcategory_id,
                    :title,
                    :description,
                    :latitude,
                    :longitude,
                    {location_expr},
                    :landmark,
                    :municipality_id,
                    :zone_id,
                    :ward_id,
                    :department_id,
                    :subdivision_id,
                    NULL,
                    'SUBMITTED',
                    :is_emergency,
                    :is_fire_service,
                    :is_sos_mode,
                    :citizen_callback_phone,
                    0,
                    :priority_score,
                    :priority_band,
                    CAST(:priority_reason AS jsonb),
                    :recomplaint_parent_id,
                    CAST(:checklist_responses AS jsonb),
                    :deadline_at,
                    1
                )
                RETURNING
                    id, ticket_no, citizen_id, channel, category_code, subcategory_id,
                    title, description, latitude, longitude, landmark,
                    municipality_id, zone_id, ward_id, department_id, subdivision_id,
                    assigned_team_id, status, is_emergency, is_fire_service,
                    is_sos_mode, citizen_callback_phone, upvote_count,
                    priority_score, priority_band, priority_reason,
                    recomplaint_parent_id, checklist_responses,
                    deadline_at, version, created_at, updated_at
                """
            ),
            {
                "ticket_no": ticket_no,
                "citizen_id": citizen_id,
                "channel": channel,
                "category_code": normalized_cat,
                "subcategory_id": subcategory_id,
                "title": effective_title,
                "description": stored_description,
                "latitude": latitude,
                "longitude": longitude,
                "landmark": landmark,
                "municipality_id": routing.get("municipality_id"),
                "zone_id": routing.get("zone_id"),
                "ward_id": routing.get("ward_id"),
                "department_id": routing.get("department_id"),
                "subdivision_id": routing.get("subdivision_id"),
                "is_emergency": effective_emergency,
                "is_fire_service": is_fire_service,
                "is_sos_mode": is_sos_mode,
                "citizen_callback_phone": cleaned_callback,
                "priority_score": priority_score,
                "priority_band": priority_band,
                "priority_reason": json.dumps(priority_reason),
                "recomplaint_parent_id": recomplaint_parent_id,
                "checklist_responses": json.dumps(checklist_responses or {}),
                "deadline_at": deadline_at,
            },
        )
        .mappings()
        .one()
    )
    complaint_id: UUID = inserted["id"]

    # 4. Duplicate candidate detection (including custom_issue_title) & priority re-scoring
    duplicate_candidates = find_duplicate_candidates(
        db=db,
        complaint_id=complaint_id,
        category_code=normalized_cat,
        latitude=latitude,
        longitude=longitude,
        title=similarity_title,
        description=stored_description,
        radius_meters=int(cat_dict["duplicate_radius_meters"]),
        window_days=int(cat_dict["duplicate_window_days"]),
        threshold=float(cat_dict["similarity_threshold"]),
    )

    complaint_dict = _serialize_row(inserted)
    complaint_dict["sla_due_at"] = complaint_dict.get("deadline_at")
    complaint_dict["sla_hours_applied"] = effective_sla_hours

    if duplicate_candidates:
        new_score, new_band, new_reason = calculate_priority(
            category_row=cat_dict,
            is_emergency=effective_emergency,
            description=combined_desc,
            checklist_responses=checklist_responses,
            duplicate_count=len(duplicate_candidates),
            subcategory_severity=subcat_severity,
            checklist_questions=active_checklist_questions,
            is_sos_mode=is_sos_mode,
        )
        db.execute(
            text(
                """
                UPDATE complaints
                SET priority_score = :score,
                    priority_band = :band,
                    priority_reason = CAST(:reason AS jsonb)
                WHERE id = :cid
                """
            ),
            {
                "score": new_score,
                "band": new_band,
                "reason": json.dumps(new_reason),
                "cid": complaint_id,
            },
        )
        complaint_dict["priority_score"] = new_score
        complaint_dict["priority_band"] = new_band
        complaint_dict["priority_reason"] = new_reason

    # 5. Attach submitted media items
    attached_media = attach_media_items(
        db=db,
        complaint_id=complaint_id,
        uploaded_by=actor_id or citizen_id,
        media_items=media_items,
    )

    # 6. Initial status_history & audit_trail entries
    intake_reason = (
        "Submitted via AI Voice Helpline intake."
        if channel == "VOICE_BOT"
        else "Submitted via web portal."
    )
    log_status_history(
        db=db,
        complaint_id=complaint_id,
        from_status=None,
        to_status="SUBMITTED",
        changed_by=actor_id or citizen_id,
        changed_role=actor_role,
        reason=intake_reason,
    )
    log_audit(
        db=db,
        actor_id=actor_id or citizen_id,
        actor_role=actor_role,
        entity_type="complaint",
        entity_id=complaint_id,
        action="COMPLAINT_CREATED",
        old_values=None,
        new_values={
            "ticket_no": ticket_no,
            "channel": channel,
            "category_code": normalized_cat,
            "status": "SUBMITTED",
            "priority_score": complaint_dict["priority_score"],
            "priority_band": complaint_dict["priority_band"],
            "ward_id": routing.get("ward_id"),
            "subdivision_id": routing.get("subdivision_id"),
            "duplicate_candidates_found": len(duplicate_candidates),
        },
    )

    db.commit()

    return {
        "complaint": complaint_dict,
        "daa_routing": routing,
        "duplicate_candidates": duplicate_candidates,
        "media": attached_media,
    }


# ============================================================================
# Endpoints
# ============================================================================


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Submit a new municipal complaint with automated DAA spatial routing, priority, and deduplication",
)
def create_complaint(
    payload: CreateComplaintRequest,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        result = create_complaint_with_daa(
            db=db,
            citizen_id=current_user.id,
            actor_id=current_user.id,
            actor_role=current_user.role,
            channel="WEB",
            category_code=payload.category_code,
            subcategory_id=payload.subcategory_id,
            custom_issue_title=payload.custom_issue_title,
            title=payload.title,
            description=payload.description,
            latitude=payload.latitude,
            longitude=payload.longitude,
            landmark=payload.landmark,
            fallback_municipality_id=payload.municipality_id or current_user.municipality_id,
            fallback_ward_id=payload.ward_id,
            is_emergency=payload.is_emergency,
            is_sos_mode=payload.is_sos_mode,
            citizen_callback_phone=payload.citizen_callback_phone or current_user.phone,
            recomplaint_parent_id=payload.recomplaint_parent_id,
            checklist_responses=payload.checklist_responses,
            media_items=payload.media_items,
        )
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Database constraint violation while creating complaint.",
        ) from exc

    resolve_media_preview_urls(request, result["media"])
    return result


@router.get(
    "",
    summary="List complaints scoped to the authenticated user's role with filters",
)
def list_complaints(
    status_filter: str | None = Query(default=None, alias="status"),
    category_code: str | None = Query(default=None),
    priority_band: str | None = Query(default=None),
    municipality_id: int | None = Query(default=None, gt=0),
    search: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    conditions: list[str] = ["1 = 1"]
    params: dict[str, Any] = {"limit": limit, "offset": offset}

    # Strict role-based queue scoping
    if current_user.role == "CITIZEN":
        conditions.append("c.citizen_id = :citizen_id")
        params["citizen_id"] = current_user.id
        order_by = "c.created_at DESC"
    elif current_user.role == "MAIN_OFFICE":
        if current_user.municipality_id is not None:
            conditions.append("(c.municipality_id = :user_muni_id OR c.municipality_id IS NULL)")
            params["user_muni_id"] = current_user.municipality_id
        order_by = "c.is_sos_mode DESC, c.priority_score DESC, c.deadline_at ASC NULLS LAST, c.created_at DESC"
    elif current_user.role == "SYSTEM_ADMIN":
        if municipality_id is not None:
            conditions.append("c.municipality_id = :filter_muni_id")
            params["filter_muni_id"] = municipality_id
        order_by = "c.is_sos_mode DESC, c.priority_score DESC, c.deadline_at ASC NULLS LAST, c.created_at DESC"
    elif current_user.role == "SUBDIVISION":
        if current_user.subdivision_id is None:
            return []
        conditions.append("c.subdivision_id = :user_subdivision_id")
        params["user_subdivision_id"] = current_user.subdivision_id
        order_by = "c.is_sos_mode DESC, c.is_emergency DESC, c.priority_score DESC, c.deadline_at ASC NULLS LAST"
    elif current_user.role == "LOCAL_TEAM":
        if current_user.local_team_id is None:
            return []
        conditions.append("c.assigned_team_id = :user_team_id")
        params["user_team_id"] = current_user.local_team_id
        order_by = "c.is_sos_mode DESC, c.is_emergency DESC, c.priority_score DESC, c.deadline_at ASC NULLS LAST"
    else:
        return []

    if status_filter:
        statuses = [s.strip().upper() for s in status_filter.split(",") if s.strip()]
        if statuses:
            status_placeholders = ", ".join(f":st_{idx}" for idx in range(len(statuses)))
            conditions.append(f"c.status IN ({status_placeholders})")
            for idx, st in enumerate(statuses):
                params[f"st_{idx}"] = st

    if category_code:
        conditions.append("c.category_code = :category_code")
        params["category_code"] = category_code.strip().upper()

    if priority_band:
        conditions.append("c.priority_band = :priority_band")
        params["priority_band"] = priority_band.strip().upper()

    if search and search.strip():
        conditions.append(
            "(c.ticket_no ILIKE :search OR c.title ILIKE :search "
            "OR c.description ILIKE :search OR COALESCE(c.landmark, '') ILIKE :search)"
        )
        params["search"] = f"%{search.strip()}%"

    where_clause = " AND ".join(conditions)
    has_blocker_col = _table_has_column(db, "complaints", "blocker_reason")
    blocker_select = (
        "c.blocker_reason," if has_blocker_col else "NULL::text AS blocker_reason,"
    )
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id, c.ticket_no, c.citizen_id, c.channel,
                    c.category_code, cat.name AS category_name,
                    c.subcategory_id, sc.subcategory_code, sc.name AS subcategory_name,
                    c.title, c.description, c.latitude, c.longitude, c.landmark,
                    c.municipality_id, m.code AS municipality_code, m.name AS municipality_name,
                    c.zone_id, z.code AS zone_code, z.name AS zone_name,
                    c.ward_id, w.ward_number, w.name AS ward_name,
                    c.department_id, d.name AS department_name,
                    c.subdivision_id, s.code AS subdivision_code, s.name AS subdivision_name,
                    c.assigned_team_id, lt.name AS assigned_team_name,
                    u.full_name AS citizen_name,
                    c.status, {blocker_select} c.is_emergency, c.is_fire_service,
                    c.is_sos_mode, c.citizen_callback_phone, c.upvote_count,
                    c.priority_score, c.priority_band,
                    c.priority_reason, c.recomplaint_parent_id, c.checklist_responses,
                    c.deadline_at, c.version, c.created_at, c.updated_at,
                    (
                        c.deadline_at IS NOT NULL
                        AND c.deadline_at < now()
                        AND c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS is_overdue
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                LEFT JOIN municipalities m ON m.id = c.municipality_id
                LEFT JOIN zones z ON z.id = c.zone_id
                LEFT JOIN wards w ON w.id = c.ward_id
                LEFT JOIN departments d ON d.id = c.department_id
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                LEFT JOIN local_teams lt ON lt.id = c.assigned_team_id
                LEFT JOIN users u ON u.id = c.citizen_id
                WHERE {where_clause}
                ORDER BY {order_by}
                LIMIT :limit OFFSET :offset
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    return [_serialize_row(row) for row in rows]


@router.get(
    "/nearby",
    summary="Find nearby open complaints within radius_m using PostGIS ST_DWithin",
)
def list_nearby_open_complaints(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    category_code: str | None = Query(default=None),
    radius_m: float = Query(default=50.0, gt=0.0, le=5000.0),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    conditions = [
        "c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')",
        "c.location_point IS NOT NULL",
        (
            "ST_DWithin("
            "c.location_point::geography, "
            "ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, "
            ":radius_m"
            ")"
        ),
    ]
    params: dict[str, Any] = {"lat": lat, "lng": lng, "radius_m": radius_m}

    if category_code and category_code.strip():
        normalized = category_code.strip().upper()
        if normalized not in VALID_CATEGORIES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="category_code must be one of A, B, C, D, E, F, G, H.",
            )
        conditions.append("c.category_code = :category_code")
        params["category_code"] = normalized

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.category_code,
                    cat.name AS category_name,
                    sc.name AS subcategory_name,
                    c.title,
                    c.description,
                    c.status,
                    c.priority_band,
                    c.is_emergency,
                    c.upvote_count,
                    ROUND(
                        ST_Distance(
                            c.location_point::geography,
                            ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography
                        )::numeric,
                        1
                    ) AS distance_m,
                    c.created_at
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                WHERE {where_clause}
                ORDER BY distance_m ASC, c.upvote_count DESC, c.created_at DESC
                LIMIT 10
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    output: list[dict[str, Any]] = []
    for row in rows:
        item = _serialize_row(row)
        item["distance_m"] = float(row["distance_m"]) if row["distance_m"] is not None else 0.0
        output.append(item)
    return output


@router.post(
    "/{ticket_no}/upvote",
    summary="Support an existing open nearby complaint (+1 upvote_count and slight priority boost)",
)
def upvote_complaint(
    ticket_no: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cleaned_ticket = ticket_no.strip().upper()
    existing = (
        db.execute(
            text(
                """
                SELECT id, ticket_no, status, is_emergency, upvote_count, priority_score, priority_band
                FROM complaints
                WHERE UPPER(ticket_no) = :ticket_no
                """
            ),
            {"ticket_no": cleaned_ticket},
        )
        .mappings()
        .first()
    )
    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Complaint ticket '{cleaned_ticket}' not found.",
        )

    if existing["status"] in ("CLOSED", "CANCELLED", "DUPLICATE_LINKED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot support ticket '{cleaned_ticket}' because its status is '{existing['status']}'.",
        )

    old_score = float(existing["priority_score"] or 0.0)
    new_score = round(min(100.0, old_score + 2.5), 2)
    if new_score >= 75.0 or existing["is_emergency"]:
        new_band = "URGENT"
    elif new_score >= 40.0:
        new_band = "MEDIUM"
    else:
        new_band = "LOW"

    updated = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET upvote_count = upvote_count + 1,
                    priority_score = :new_score,
                    priority_band = :new_band
                WHERE id = :cid
                RETURNING id, ticket_no, status, upvote_count, priority_score, priority_band
                """
            ),
            {
                "new_score": new_score,
                "new_band": new_band,
                "cid": existing["id"],
            },
        )
        .mappings()
        .one()
    )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint",
        entity_id=existing["id"],
        action="COMPLAINT_UPVOTED",
        old_values={
            "upvote_count": int(existing["upvote_count"]),
            "priority_score": old_score,
        },
        new_values={
            "upvote_count": int(updated["upvote_count"]),
            "priority_score": float(updated["priority_score"]),
            "priority_band": updated["priority_band"],
        },
    )

    db.commit()
    return _serialize_row(updated)


@router.get(
    "/{complaint_id}",
    summary="Fetch full complaint details including media, history, assignments, links, verification, and feedback",
)
def get_complaint_detail(
    complaint_id: UUID,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    has_blocker_col = _table_has_column(db, "complaints", "blocker_reason")
    blocker_select = (
        "c.blocker_reason," if has_blocker_col else "NULL::text AS blocker_reason,"
    )
    row = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id, c.ticket_no, c.citizen_id, c.channel,
                    c.category_code, cat.name AS category_name,
                    cat.default_sla_hours,
                    cat.requires_completion_photo,
                    cat.requires_inspection_report,
                    cat.requires_official_doc,
                    c.subcategory_id, sc.subcategory_code, sc.name AS subcategory_name,
                    sc.default_severity AS subcategory_severity,
                    c.title, c.description, c.latitude, c.longitude, c.landmark,
                    c.municipality_id, m.code AS municipality_code, m.name AS municipality_name,
                    c.zone_id, z.code AS zone_code, z.name AS zone_name,
                    c.ward_id, w.ward_number, w.name AS ward_name,
                    c.department_id, d.code AS department_code, d.name AS department_name,
                    c.subdivision_id, s.code AS subdivision_code, s.name AS subdivision_name,
                    c.assigned_team_id, lt.name AS assigned_team_name,
                    u.full_name AS citizen_name, u.email AS citizen_email, u.phone AS citizen_phone,
                    c.status, {blocker_select} c.is_emergency, c.is_fire_service,
                    c.is_sos_mode, c.citizen_callback_phone, c.upvote_count,
                    c.priority_score, c.priority_band,
                    c.priority_reason, c.recomplaint_parent_id, c.checklist_responses,
                    c.deadline_at, c.version, c.created_at, c.updated_at,
                    (
                        c.deadline_at IS NOT NULL
                        AND c.deadline_at < now()
                        AND c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS is_overdue
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                LEFT JOIN municipalities m ON m.id = c.municipality_id
                LEFT JOIN zones z ON z.id = c.zone_id
                LEFT JOIN wards w ON w.id = c.ward_id
                LEFT JOIN departments d ON d.id = c.department_id
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                LEFT JOIN local_teams lt ON lt.id = c.assigned_team_id
                LEFT JOIN users u ON u.id = c.citizen_id
                WHERE c.id = :cid
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint not found.",
        )

    raw_complaint = dict(row)
    _assert_complaint_access(raw_complaint, current_user)
    complaint_data = _serialize_row(raw_complaint)
    complaint_data["priority_reason"] = normalize_priority_reason(
        complaint_data.get("priority_reason"),
        priority_score=float(complaint_data.get("priority_score") or 0.0),
        category_code=str(complaint_data.get("category_code") or "G"),
        subcategory_severity=(
            int(raw_complaint["subcategory_severity"])
            if raw_complaint.get("subcategory_severity") is not None
            else None
        ),
        is_emergency=bool(raw_complaint.get("is_emergency")),
        checklist_responses=complaint_data.get("checklist_responses"),
    )

    has_geo_cols = _table_has_column(db, "complaint_media", "capture_lat")
    geo_select = (
        "cm.capture_lat, cm.capture_lng, cm.captured_at,"
        if has_geo_cols
        else "NULL::double precision AS capture_lat, NULL::double precision AS capture_lng, NULL::timestamptz AS captured_at,"
    )
    media_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    cm.id, cm.complaint_id, cm.uploaded_by, u.full_name AS uploaded_by_name,
                    cm.media_stage, cm.storage_bucket, cm.object_key, cm.file_name,
                    cm.mime_type, cm.file_size_bytes, cm.is_restricted,
                    {geo_select} cm.created_at
                FROM complaint_media cm
                LEFT JOIN users u ON u.id = cm.uploaded_by
                WHERE cm.complaint_id = :cid
                  AND (:allow_restricted = TRUE OR cm.is_restricted = FALSE)
                ORDER BY cm.created_at ASC
                """
            ),
            {"cid": complaint_id, "allow_restricted": current_user.role != "CITIZEN"},
        )
        .mappings()
        .all()
    )
    media_list = [_serialize_row(m_row) for m_row in media_rows]
    resolve_media_preview_urls(request, media_list)

    status_history_rows = (
        db.execute(
            text(
                """
                SELECT
                    sh.id, sh.complaint_id, sh.from_status, sh.to_status,
                    sh.changed_by, u.full_name AS changed_by_name,
                    sh.changed_role, sh.reason, sh.created_at
                FROM status_history sh
                LEFT JOIN users u ON u.id = sh.changed_by
                WHERE sh.complaint_id = :cid
                ORDER BY sh.created_at ASC
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .all()
    )

    has_action_type_col = _table_has_column(db, "assignment_history", "action_type")
    action_type_select = (
        "ah.action_type" if has_action_type_col else "'ASSIGNED'::varchar AS action_type"
    )
    assignment_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    ah.id, ah.complaint_id, ah.assigned_by, u.full_name AS assigned_by_name,
                    ah.subdivision_id, s.name AS subdivision_name,
                    ah.local_team_id, lt.name AS local_team_name,
                    ah.approved_deadline_at, {action_type_select}, ah.reason, ah.created_at
                FROM assignment_history ah
                LEFT JOIN users u ON u.id = ah.assigned_by
                LEFT JOIN subdivisions s ON s.id = ah.subdivision_id
                LEFT JOIN local_teams lt ON lt.id = ah.local_team_id
                WHERE ah.complaint_id = :cid
                ORDER BY ah.created_at DESC
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .all()
    )

    link_rows = (
        db.execute(
            text(
                """
                SELECT
                    cl.id, cl.primary_complaint_id, pc.ticket_no AS primary_ticket_no,
                    pc.title AS primary_title, pc.status AS primary_status,
                    cl.linked_complaint_id, lc.ticket_no AS linked_ticket_no,
                    lc.title AS linked_title, lc.status AS linked_status,
                    cl.link_type, cl.similarity_score, cl.score_breakdown,
                    cl.status, cl.reviewed_by, ru.full_name AS reviewed_by_name,
                    cl.created_at
                FROM complaint_links cl
                JOIN complaints pc ON pc.id = cl.primary_complaint_id
                JOIN complaints lc ON lc.id = cl.linked_complaint_id
                LEFT JOIN users ru ON ru.id = cl.reviewed_by
                WHERE cl.primary_complaint_id = :cid
                   OR cl.linked_complaint_id = :cid
                ORDER BY cl.similarity_score DESC NULLS LAST, cl.created_at DESC
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .all()
    )

    verification_rows = (
        db.execute(
            text(
                """
                SELECT
                    vr.id, vr.complaint_id, vr.submitted_by, su.full_name AS submitted_by_name,
                    vr.subdivision_id, s.name AS subdivision_name,
                    vr.inspection_notes, vr.work_summary,
                    vr.verified_by, vu.full_name AS verified_by_name,
                    vr.verification_status, vr.review_remarks,
                    vr.created_at, vr.reviewed_at
                FROM verification_reports vr
                LEFT JOIN users su ON su.id = vr.submitted_by
                LEFT JOIN users vu ON vu.id = vr.verified_by
                LEFT JOIN subdivisions s ON s.id = vr.subdivision_id
                WHERE vr.complaint_id = :cid
                ORDER BY vr.created_at DESC
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .all()
    )

    feedback_rows = (
        db.execute(
            text(
                """
                SELECT
                    cf.id, cf.complaint_id, cf.citizen_id, u.full_name AS citizen_name,
                    cf.is_resolved, cf.rating, cf.comments, cf.created_at
                FROM citizen_feedback cf
                LEFT JOIN users u ON u.id = cf.citizen_id
                WHERE cf.complaint_id = :cid
                ORDER BY cf.created_at DESC
                """
            ),
            {"cid": complaint_id},
        )
        .mappings()
        .all()
    )

    allowed_transitions = (
        db.execute(
            text(
                """
                SELECT to_status, requires_reason, requires_proof_check
                FROM status_transitions
                WHERE from_status = :current_status
                  AND allowed_role = :role
                ORDER BY to_status ASC
                """
            ),
            {"current_status": raw_complaint["status"], "role": current_user.role},
        )
        .mappings()
        .all()
    )

    # Load subcategory-specific checklist template schema so UI renders ONLY relevant fields
    subcat_id = raw_complaint.get("subcategory_id")
    subcat_code = raw_complaint.get("subcategory_code")
    cat_code_clean = str(raw_complaint.get("category_code") or "").strip().upper()
    if subcat_id is not None or subcat_code:
        schema_row = (
            db.execute(
                text(
                    """
                    SELECT questions_json
                    FROM checklist_templates
                    WHERE is_active = TRUE
                      AND (
                          (:sid IS NOT NULL AND subcategory_id = :sid)
                          OR (:scode IS NOT NULL AND subcategory_code = :scode)
                      )
                    ORDER BY CASE WHEN subcategory_id IS NOT NULL THEN 0 ELSE 1 END ASC, id ASC
                    LIMIT 1
                    """
                ),
                {"sid": subcat_id, "scode": subcat_code},
            )
            .mappings()
            .first()
        )
    else:
        schema_row = (
            db.execute(
                text(
                    """
                    SELECT questions_json
                    FROM checklist_templates
                    WHERE is_active = TRUE
                      AND category_code = :code
                      AND subcategory_id IS NULL
                    ORDER BY id ASC
                    LIMIT 1
                    """
                ),
                {"code": cat_code_clean},
            )
            .mappings()
            .first()
        )
    checklist_schema = (
        _parse_json_field(schema_row["questions_json"]) if schema_row is not None else []
    )
    if not isinstance(checklist_schema, list):
        checklist_schema = []

    messages_list: list[dict[str, Any]] = []
    if _table_exists(db, "complaint_messages"):
        message_rows = (
            db.execute(
                text(
                    """
                    SELECT
                        cm.id, cm.complaint_id, cm.sender_id, u.full_name AS sender_name,
                        cm.sender_role, cm.message_type, cm.body,
                        cm.visible_to_citizen, cm.created_at
                    FROM complaint_messages cm
                    LEFT JOIN users u ON u.id = cm.sender_id
                    WHERE cm.complaint_id = :cid
                      AND (:allow_internal = TRUE OR cm.visible_to_citizen = TRUE)
                    ORDER BY cm.created_at ASC
                    """
                ),
                {"cid": complaint_id, "allow_internal": current_user.role != "CITIZEN"},
            )
            .mappings()
            .all()
        )
        messages_list = [_serialize_row(r) for r in message_rows]

    return {
        **complaint_data,
        "checklist_schema": checklist_schema,
        "media": media_list,
        "status_history": [_serialize_row(r) for r in status_history_rows],
        "assignment_history": [_serialize_row(r) for r in assignment_rows],
        "complaint_links": [_serialize_row(r) for r in link_rows],
        "verification_reports": [_serialize_row(r) for r in verification_rows],
        "citizen_feedback": [_serialize_row(r) for r in feedback_rows],
        "messages": messages_list,
        "allowed_transitions": [dict(t) for t in allowed_transitions],
    }


@router.patch(
    "/{complaint_id}/assign",
    summary="Assign a complaint to a subdivision, optional local team, and approved SLA deadline",
)
def assign_complaint(
    complaint_id: UUID,
    payload: AssignComplaintRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    if payload.expected_version is not None and complaint["version"] != payload.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Optimistic lock conflict: expected version {payload.expected_version}, "
                f"but current version is {complaint['version']}."
            ),
        )

    sub_row = (
        db.execute(
            text(
                """
                SELECT id, municipality_id, zone_id, department_id, code, name
                FROM subdivisions
                WHERE id = :sid
                """
            ),
            {"sid": payload.subdivision_id},
        )
        .mappings()
        .first()
    )
    if sub_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected subdivision_id does not exist.",
        )

    if payload.local_team_id is not None:
        team_row = (
            db.execute(
                text(
                    """
                    SELECT id, subdivision_id, name, is_active
                    FROM local_teams
                    WHERE id = :tid
                    """
                ),
                {"tid": payload.local_team_id},
            )
            .mappings()
            .first()
        )
        if team_row is None or not team_row["is_active"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected local_team_id does not exist or is inactive.",
            )
        if team_row["subdivision_id"] != payload.subdivision_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected local_team does not belong to the chosen subdivision.",
            )

    current_status = complaint["status"]
    initial_assign_statuses = {"SUBMITTED", "UNDER_REVIEW", "REOPENED"}
    active_reassign_statuses = {
        "ASSIGNED",
        "ACCEPTED",
        "IN_PROGRESS",
        "BLOCKED",
        "RETURNED_FOR_REWORK",
    }

    if current_status in initial_assign_statuses:
        allowed = db.execute(
            text(
                """
                SELECT 1
                FROM status_transitions
                WHERE from_status = :from_status
                  AND to_status = 'ASSIGNED'
                  AND allowed_role = :role
                """
            ),
            {"from_status": current_status, "role": current_user.role},
        ).first()
        if allowed is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot assign complaint while in status '{current_status}'.",
            )
        is_reassignment = False
        next_status = "ASSIGNED"
    elif current_status in active_reassign_statuses:
        # Active-ticket reassignment: preserve current operational status while updating office/team/SLA
        is_reassignment = True
        next_status = current_status
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign or reassign complaint while in status '{current_status}'.",
        )

    new_deadline = payload.approved_deadline_at or complaint["deadline_at"]

    updated = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET municipality_id = COALESCE(municipality_id, :muni_id),
                    zone_id = COALESCE(zone_id, :zone_id),
                    department_id = :dept_id,
                    subdivision_id = :subdivision_id,
                    assigned_team_id = :local_team_id,
                    deadline_at = :deadline_at,
                    status = :next_status,
                    version = version + 1
                WHERE id = :cid
                  AND version = :current_version
                RETURNING
                    id, ticket_no, status, department_id, subdivision_id,
                    assigned_team_id, deadline_at, version, updated_at
                """
            ),
            {
                "muni_id": sub_row["municipality_id"],
                "zone_id": sub_row["zone_id"],
                "dept_id": sub_row["department_id"],
                "subdivision_id": payload.subdivision_id,
                "local_team_id": payload.local_team_id,
                "deadline_at": new_deadline,
                "next_status": next_status,
                "cid": complaint_id,
                "current_version": complaint["version"],
            },
        )
        .mappings()
        .first()
    )
    if updated is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaint was modified concurrently. Please refresh and retry.",
        )

    action_type = "REASSIGNED" if is_reassignment else "ASSIGNED"
    cleaned_reason = (payload.reason or "").strip() or None
    default_history_reason = (
        f"Reassigned to {sub_row['name']} (status preserved as {current_status})."
        if is_reassignment
        else f"Assigned to {sub_row['name']}."
    )
    has_action_type_col = _table_has_column(db, "assignment_history", "action_type")
    if has_action_type_col:
        assignment_row = (
            db.execute(
                text(
                    """
                    INSERT INTO assignment_history (
                        complaint_id, assigned_by, subdivision_id, local_team_id,
                        approved_deadline_at, action_type, reason
                    )
                    VALUES (
                        :cid, :assigned_by, :subdivision_id, :local_team_id,
                        :approved_deadline_at, :action_type, :reason
                    )
                    RETURNING id, complaint_id, assigned_by, subdivision_id,
                              local_team_id, approved_deadline_at, action_type, reason, created_at
                    """
                ),
                {
                    "cid": complaint_id,
                    "assigned_by": current_user.id,
                    "subdivision_id": payload.subdivision_id,
                    "local_team_id": payload.local_team_id,
                    "approved_deadline_at": new_deadline,
                    "action_type": action_type,
                    "reason": cleaned_reason or default_history_reason,
                },
            )
            .mappings()
            .one()
        )
    else:
        assignment_row = (
            db.execute(
                text(
                    """
                    INSERT INTO assignment_history (
                        complaint_id, assigned_by, subdivision_id, local_team_id,
                        approved_deadline_at, reason
                    )
                    VALUES (
                        :cid, :assigned_by, :subdivision_id, :local_team_id,
                        :approved_deadline_at, :reason
                    )
                    RETURNING id, complaint_id, assigned_by, subdivision_id,
                              local_team_id, approved_deadline_at, reason, created_at
                    """
                ),
                {
                    "cid": complaint_id,
                    "assigned_by": current_user.id,
                    "subdivision_id": payload.subdivision_id,
                    "local_team_id": payload.local_team_id,
                    "approved_deadline_at": new_deadline,
                    "reason": (
                        f"[REASSIGNED] {cleaned_reason or default_history_reason}"
                        if is_reassignment
                        else (cleaned_reason or default_history_reason)
                    ),
                },
            )
            .mappings()
            .one()
        )

    if is_reassignment:
        # Log REASSIGNED in status_history (uses nested savepoint fallback if migration 009 not yet applied)
        try:
            with db.begin_nested():
                log_status_history(
                    db=db,
                    complaint_id=complaint_id,
                    from_status=current_status,
                    to_status="REASSIGNED",
                    changed_by=current_user.id,
                    changed_role=current_user.role,
                    reason=cleaned_reason or default_history_reason,
                )
        except IntegrityError:
            log_status_history(
                db=db,
                complaint_id=complaint_id,
                from_status=current_status,
                to_status=current_status,
                changed_by=current_user.id,
                changed_role=current_user.role,
                reason=f"[REASSIGNED] {cleaned_reason or default_history_reason}",
            )
    else:
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status="ASSIGNED",
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=cleaned_reason or default_history_reason,
        )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint",
        entity_id=complaint_id,
        action="COMPLAINT_REASSIGNED" if is_reassignment else "COMPLAINT_ASSIGNED",
        old_values={
            "status": current_status,
            "subdivision_id": complaint.get("subdivision_id"),
            "assigned_team_id": complaint.get("assigned_team_id"),
            "deadline_at": complaint.get("deadline_at"),
        },
        new_values={
            "status": next_status,
            "action_type": action_type,
            "subdivision_id": payload.subdivision_id,
            "assigned_team_id": payload.local_team_id,
            "deadline_at": new_deadline,
        },
    )

    db.commit()
    return {
        "complaint": _serialize_row(updated),
        "assignment": _serialize_row(assignment_row),
        "is_reassignment": is_reassignment,
    }


@router.patch(
    "/{complaint_id}/assign-team",
    summary="Subdivision Supervisor crew assignment/reassignment strictly within their own subdivision",
)
def assign_local_team_by_subdivision(
    complaint_id: UUID,
    payload: AssignTeamRequest,
    current_user: AuthenticatedUser = Depends(require_roles("SUBDIVISION", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    if payload.expected_version is not None and complaint["version"] != payload.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Concurrent update conflict: expected version {payload.expected_version}, "
                f"but current version is {complaint['version']}. Refresh and try again."
            ),
        )

    current_status = complaint["status"]
    if current_status in (
        "PENDING_VERIFICATION",
        "VERIFIED",
        "AWAITING_CITIZEN_CONFIRMATION",
        "CLOSED",
        "CANCELLED",
        "DUPLICATE_LINKED",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign or reassign a field crew while ticket is '{current_status}'.",
        )

    team_row = (
        db.execute(
            text(
                """
                SELECT id, subdivision_id, name, specialty, is_active
                FROM local_teams
                WHERE id = :tid
                """
            ),
            {"tid": payload.local_team_id},
        )
        .mappings()
        .first()
    )
    if team_row is None or not team_row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected local field crew does not exist or is inactive.",
        )

    # Strict subdivision isolation: SUBDIVISION can ONLY assign teams inside their own subdivision
    if current_user.role == "SUBDIVISION":
        if (
            current_user.subdivision_id is None
            or complaint.get("subdivision_id") != current_user.subdivision_id
            or team_row["subdivision_id"] != current_user.subdivision_id
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only dispatch active field crews within your own subdivision.",
            )
    elif (
        complaint.get("subdivision_id") is not None
        and team_row["subdivision_id"] != complaint.get("subdivision_id")
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected local crew does not belong to the complaint's assigned subdivision.",
        )

    old_team_id = complaint.get("assigned_team_id")
    is_reassignment = old_team_id is not None
    action_type = "REASSIGNED" if is_reassignment else "ASSIGNED"

    updated = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET assigned_team_id = :team_id,
                    version = version + 1
                WHERE id = :cid
                  AND version = :current_version
                RETURNING id, ticket_no, status, subdivision_id, assigned_team_id, version, updated_at
                """
            ),
            {
                "team_id": payload.local_team_id,
                "cid": complaint_id,
                "current_version": complaint["version"],
            },
        )
        .mappings()
        .first()
    )
    if updated is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Work order was updated concurrently. Please refresh and retry.",
        )

    instructions = (payload.instructions or "").strip() or None
    base_label = (
        f"Reassigned field crew to {team_row['name']}"
        if is_reassignment
        else f"Dispatched local field crew: {team_row['name']}"
    )
    full_reason = f"{base_label} — Instructions: {instructions}" if instructions else f"{base_label}."

    has_action_type_col = _table_has_column(db, "assignment_history", "action_type")
    if has_action_type_col:
        assignment_row = (
            db.execute(
                text(
                    """
                    INSERT INTO assignment_history (
                        complaint_id, assigned_by, subdivision_id, local_team_id,
                        approved_deadline_at, action_type, reason
                    )
                    VALUES (
                        :cid, :assigned_by, :sub_id, :team_id,
                        :deadline_at, :action_type, :reason
                    )
                    RETURNING id, complaint_id, assigned_by, subdivision_id,
                              local_team_id, approved_deadline_at, action_type, reason, created_at
                    """
                ),
                {
                    "cid": complaint_id,
                    "assigned_by": current_user.id,
                    "sub_id": complaint.get("subdivision_id") or team_row["subdivision_id"],
                    "team_id": payload.local_team_id,
                    "deadline_at": complaint.get("deadline_at"),
                    "action_type": action_type,
                    "reason": full_reason,
                },
            )
            .mappings()
            .one()
        )
    else:
        assignment_row = (
            db.execute(
                text(
                    """
                    INSERT INTO assignment_history (
                        complaint_id, assigned_by, subdivision_id, local_team_id,
                        approved_deadline_at, reason
                    )
                    VALUES (
                        :cid, :assigned_by, :sub_id, :team_id,
                        :deadline_at, :reason
                    )
                    RETURNING id, complaint_id, assigned_by, subdivision_id,
                              local_team_id, approved_deadline_at, reason, created_at
                    """
                ),
                {
                    "cid": complaint_id,
                    "assigned_by": current_user.id,
                    "sub_id": complaint.get("subdivision_id") or team_row["subdivision_id"],
                    "team_id": payload.local_team_id,
                    "deadline_at": complaint.get("deadline_at"),
                    "reason": full_reason,
                },
            )
            .mappings()
            .one()
        )

    # Record crew dispatch/reassignment in Activity Log (status_history) with supervisor name
    try:
        with db.begin_nested():
            log_status_history(
                db=db,
                complaint_id=complaint_id,
                from_status=current_status,
                to_status="REASSIGNED" if is_reassignment else "ASSIGNED",
                changed_by=current_user.id,
                changed_role=current_user.role,
                reason=full_reason,
            )
    except IntegrityError:
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status=current_status,
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=full_reason,
        )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint",
        entity_id=complaint_id,
        action="CREW_REASSIGNED" if is_reassignment else "CREW_DISPATCHED",
        old_values={"assigned_team_id": old_team_id, "status": current_status},
        new_values={
            "assigned_team_id": payload.local_team_id,
            "assigned_team_name": team_row["name"],
            "subdivision_id": team_row["subdivision_id"],
            "instructions": instructions,
        },
    )

    db.commit()
    return {
        "complaint": {**_serialize_row(updated), "assigned_team_name": team_row["name"]},
        "assignment": _serialize_row(assignment_row),
        "is_reassignment": is_reassignment,
    }


@router.patch(
    "/{complaint_id}/status",
    summary="Transition complaint FSM status with optimistic locking, role validation, and proof checks",
)
def transition_complaint_status(
    complaint_id: UUID,
    payload: StatusTransitionRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    # 1. Optimistic locking check
    if complaint["version"] != payload.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Optimistic lock mismatch: expected version {payload.expected_version}, "
                f"current version is {complaint['version']}. Refresh and try again."
            ),
        )

    current_status = complaint["status"]
    to_status = payload.to_status

    # 2. Validate FSM rule in status_transitions
    rule = (
        db.execute(
            text(
                """
                SELECT from_status, to_status, allowed_role, requires_reason, requires_proof_check
                FROM status_transitions
                WHERE from_status = :from_status
                  AND to_status = :to_status
                  AND allowed_role = :role
                """
            ),
            {
                "from_status": current_status,
                "to_status": to_status,
                "role": current_user.role,
            },
        )
        .mappings()
        .first()
    )
    if rule is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Transition '{current_status}' -> '{to_status}' is not allowed "
                f"for role '{current_user.role}'."
            ),
        )

    # 3. Enforce mandatory reason when required (and structured hold reason for BLOCKED)
    blocker_text = (payload.blocker_reason or "").strip() or None
    reason_text = (payload.reason or "").strip() or None
    if to_status == "BLOCKED" and blocker_text:
        if reason_text and blocker_text.lower() not in reason_text.lower():
            combined_reason = f"{blocker_text} — {reason_text}"
        else:
            combined_reason = reason_text or blocker_text
    else:
        combined_reason = reason_text

    if (rule["requires_reason"] or to_status == "BLOCKED") and not combined_reason:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"A reason is required to transition from '{current_status}' to '{to_status}'.",
        )

    # 4. Enforce category proof check when required
    if rule["requires_proof_check"]:
        _check_proof_requirements(db, complaint_id, complaint)

    # 5. Atomic update guarded by expected_version (+ blocker_reason maintenance)
    has_blocker_col = _table_has_column(db, "complaints", "blocker_reason")
    if has_blocker_col:
        next_blocker = (blocker_text or combined_reason) if to_status == "BLOCKED" else None
        updated = (
            db.execute(
                text(
                    """
                    UPDATE complaints
                    SET status = :to_status,
                        blocker_reason = :blocker_reason,
                        version = version + 1
                    WHERE id = :cid
                      AND version = :expected_version
                    RETURNING id, ticket_no, status, blocker_reason, version, updated_at
                    """
                ),
                {
                    "to_status": to_status,
                    "blocker_reason": next_blocker,
                    "cid": complaint_id,
                    "expected_version": payload.expected_version,
                },
            )
            .mappings()
            .first()
        )
    else:
        updated = (
            db.execute(
                text(
                    """
                    UPDATE complaints
                    SET status = :to_status,
                        version = version + 1
                    WHERE id = :cid
                      AND version = :expected_version
                    RETURNING id, ticket_no, status, version, updated_at
                    """
                ),
                {
                    "to_status": to_status,
                    "cid": complaint_id,
                    "expected_version": payload.expected_version,
                },
            )
            .mappings()
            .first()
        )
    if updated is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Concurrent modification detected while updating status.",
        )

    log_status_history(
        db=db,
        complaint_id=complaint_id,
        from_status=current_status,
        to_status=to_status,
        changed_by=current_user.id,
        changed_role=current_user.role,
        reason=combined_reason,
    )
    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint",
        entity_id=complaint_id,
        action="STATUS_TRANSITION",
        old_values={"status": current_status, "version": complaint["version"]},
        new_values={
            "status": to_status,
            "version": updated["version"],
            "blocker_reason": blocker_text if to_status == "BLOCKED" else None,
            "reason": combined_reason,
        },
    )

    db.commit()
    return _serialize_row(updated)


@router.post(
    "/{complaint_id}/verification",
    status_code=status.HTTP_201_CREATED,
    summary="Submit field inspection/completion verification report and optionally move to PENDING_VERIFICATION",
)
def submit_verification_report(
    complaint_id: UUID,
    payload: SubmitVerificationRequest,
    current_user: AuthenticatedUser = Depends(
        require_roles("SUBDIVISION", "LOCAL_TEAM", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    if payload.expected_version is not None and complaint["version"] != payload.expected_version:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Optimistic lock mismatch: expected version {payload.expected_version}, "
                f"current version is {complaint['version']}."
            ),
        )

    attached_media = attach_media_items(
        db=db,
        complaint_id=complaint_id,
        uploaded_by=current_user.id,
        media_items=payload.media_items,
    )

    report = (
        db.execute(
            text(
                """
                INSERT INTO verification_reports (
                    complaint_id,
                    submitted_by,
                    subdivision_id,
                    inspection_notes,
                    work_summary,
                    verification_status
                )
                VALUES (
                    :cid,
                    :submitted_by,
                    :subdivision_id,
                    :inspection_notes,
                    :work_summary,
                    'PENDING'
                )
                RETURNING
                    id, complaint_id, submitted_by, subdivision_id,
                    inspection_notes, work_summary, verified_by,
                    verification_status, review_remarks, created_at, reviewed_at
                """
            ),
            {
                "cid": complaint_id,
                "submitted_by": current_user.id,
                "subdivision_id": complaint.get("subdivision_id") or current_user.subdivision_id,
                "inspection_notes": payload.inspection_notes,
                "work_summary": payload.work_summary.strip(),
            },
        )
        .mappings()
        .one()
    )

    current_status = complaint["status"]
    new_status = current_status
    new_version = complaint["version"]

    if payload.transition_to_pending_verification:
        rule = (
            db.execute(
                text(
                    """
                    SELECT requires_proof_check
                    FROM status_transitions
                    WHERE from_status = :from_status
                      AND to_status = 'PENDING_VERIFICATION'
                      AND allowed_role = :role
                    """
                ),
                {"from_status": current_status, "role": current_user.role},
            )
            .mappings()
            .first()
        )
        if rule is None:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Cannot transition complaint from '{current_status}' to "
                    f"'PENDING_VERIFICATION' as '{current_user.role}'."
                ),
            )

        if rule["requires_proof_check"]:
            try:
                _check_proof_requirements(db, complaint_id, complaint)
            except HTTPException:
                db.rollback()
                raise

        updated = (
            db.execute(
                text(
                    """
                    UPDATE complaints
                    SET status = 'PENDING_VERIFICATION',
                        version = version + 1
                    WHERE id = :cid
                      AND version = :current_version
                    RETURNING status, version
                    """
                ),
                {"cid": complaint_id, "current_version": complaint["version"]},
            )
            .mappings()
            .first()
        )
        if updated is None:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Concurrent update detected while submitting verification report.",
            )

        new_status = updated["status"]
        new_version = updated["version"]
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status="PENDING_VERIFICATION",
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=payload.work_summary.strip(),
        )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="verification_report",
        entity_id=report["id"],
        action="VERIFICATION_SUBMITTED",
        old_values={"complaint_status": current_status},
        new_values={
            "complaint_id": str(complaint_id),
            "complaint_status": new_status,
            "verification_status": "PENDING",
        },
    )

    db.commit()
    return {
        "verification_report": _serialize_row(report),
        "complaint_status": new_status,
        "complaint_version": new_version,
        "attached_media": attached_media,
    }


@router.patch(
    "/{complaint_id}/verification/{report_id}/review",
    summary="Main Office review of submitted verification report (VERIFIED or RETURNED_FOR_REWORK)",
)
def review_verification_report(
    complaint_id: UUID,
    report_id: UUID,
    payload: ReviewVerificationRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    existing_report = (
        db.execute(
            text(
                """
                SELECT id, verification_status
                FROM verification_reports
                WHERE id = :rid AND complaint_id = :cid
                """
            ),
            {"rid": report_id, "cid": complaint_id},
        )
        .mappings()
        .first()
    )
    if existing_report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification report not found for this complaint.",
        )

    remarks = (payload.review_remarks or "").strip() or None
    if payload.verification_status == "RETURNED_FOR_REWORK" and not remarks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="review_remarks is required when returning work for rework.",
        )

    current_status = complaint["status"]
    if payload.verification_status == "VERIFIED":
        _check_proof_requirements(db, complaint_id, complaint)
        final_status = (
            "AWAITING_CITIZEN_CONFIRMATION"
            if payload.move_to_citizen_confirmation
            else "VERIFIED"
        )
    else:
        final_status = "RETURNED_FOR_REWORK"

    updated_report = (
        db.execute(
            text(
                """
                UPDATE verification_reports
                SET verified_by = :reviewer_id,
                    verification_status = :v_status,
                    review_remarks = :remarks,
                    reviewed_at = now()
                WHERE id = :rid
                RETURNING
                    id, complaint_id, submitted_by, subdivision_id,
                    inspection_notes, work_summary, verified_by,
                    verification_status, review_remarks, created_at, reviewed_at
                """
            ),
            {
                "reviewer_id": current_user.id,
                "v_status": payload.verification_status,
                "remarks": remarks,
                "rid": report_id,
            },
        )
        .mappings()
        .one()
    )

    updated_complaint = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET status = :final_status,
                    version = version + 1
                WHERE id = :cid
                RETURNING id, ticket_no, status, version, updated_at
                """
            ),
            {"final_status": final_status, "cid": complaint_id},
        )
        .mappings()
        .one()
    )

    if payload.verification_status == "VERIFIED":
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status="VERIFIED",
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=remarks or "Field work and evidence verified by Main Office.",
        )
        if payload.move_to_citizen_confirmation:
            log_status_history(
                db=db,
                complaint_id=complaint_id,
                from_status="VERIFIED",
                to_status="AWAITING_CITIZEN_CONFIRMATION",
                changed_by=current_user.id,
                changed_role=current_user.role,
                reason="Sent to citizen for final resolution confirmation.",
            )
    else:
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status="RETURNED_FOR_REWORK",
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=remarks,
        )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="verification_report",
        entity_id=report_id,
        action="VERIFICATION_REVIEWED",
        old_values={
            "verification_status": existing_report["verification_status"],
            "complaint_status": current_status,
        },
        new_values={
            "verification_status": payload.verification_status,
            "complaint_status": final_status,
            "review_remarks": remarks,
        },
    )

    db.commit()
    return {
        "verification_report": _serialize_row(updated_report),
        "complaint": _serialize_row(updated_complaint),
    }


@router.post(
    "/{complaint_id}/feedback",
    status_code=status.HTTP_201_CREATED,
    summary="Submit citizen resolution confirmation feedback (CLOSED if resolved, REOPENED otherwise)",
)
def submit_citizen_feedback(
    complaint_id: UUID,
    payload: CitizenFeedbackRequest,
    current_user: AuthenticatedUser = Depends(require_roles("CITIZEN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    current_status = complaint["status"]
    if current_status not in ("AWAITING_CITIZEN_CONFIRMATION", "VERIFIED", "CLOSED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Citizen feedback cannot be submitted while complaint is in status '{current_status}'."
            ),
        )

    target_status = "CLOSED" if payload.is_resolved else "REOPENED"
    comments = (payload.comments or "").strip() or None

    feedback_row = (
        db.execute(
            text(
                """
                INSERT INTO citizen_feedback (
                    complaint_id, citizen_id, is_resolved, rating, comments
                )
                VALUES (
                    :cid, :citizen_id, :is_resolved, :rating, :comments
                )
                RETURNING id, complaint_id, citizen_id, is_resolved, rating, comments, created_at
                """
            ),
            {
                "cid": complaint_id,
                "citizen_id": current_user.id,
                "is_resolved": payload.is_resolved,
                "rating": payload.rating,
                "comments": comments,
            },
        )
        .mappings()
        .one()
    )

    updated_complaint = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET status = :target_status,
                    version = version + 1
                WHERE id = :cid
                RETURNING id, ticket_no, status, version, updated_at
                """
            ),
            {"target_status": target_status, "cid": complaint_id},
        )
        .mappings()
        .one()
    )

    if current_status != target_status:
        default_reason = (
            f"Citizen confirmed resolution (rating {payload.rating}/5)."
            if payload.is_resolved
            else f"Citizen reported issue unresolved (rating {payload.rating}/5)."
        )
        log_status_history(
            db=db,
            complaint_id=complaint_id,
            from_status=current_status,
            to_status=target_status,
            changed_by=current_user.id,
            changed_role=current_user.role,
            reason=comments or default_reason,
        )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="citizen_feedback",
        entity_id=feedback_row["id"],
        action="CITIZEN_FEEDBACK_SUBMITTED",
        old_values={"complaint_status": current_status},
        new_values={
            "complaint_status": target_status,
            "is_resolved": payload.is_resolved,
            "rating": payload.rating,
        },
    )

    db.commit()
    return {
        "feedback": _serialize_row(feedback_row),
        "complaint": _serialize_row(updated_complaint),
    }


@router.post(
    "/{complaint_id}/links/{link_id}/review",
    summary="Confirm or dismiss a suggested duplicate complaint link",
)
def review_duplicate_link(
    complaint_id: UUID,
    link_id: UUID,
    payload: ReviewLinkRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    link_row = (
        db.execute(
            text(
                """
                SELECT
                    id, primary_complaint_id, linked_complaint_id,
                    link_type, similarity_score, score_breakdown, status
                FROM complaint_links
                WHERE id = :link_id
                  AND (primary_complaint_id = :cid OR linked_complaint_id = :cid)
                """
            ),
            {"link_id": link_id, "cid": complaint_id},
        )
        .mappings()
        .first()
    )
    if link_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Duplicate link not found for this complaint.",
        )

    updated_link = (
        db.execute(
            text(
                """
                UPDATE complaint_links
                SET status = :action,
                    reviewed_by = :reviewer_id
                WHERE id = :link_id
                RETURNING
                    id, primary_complaint_id, linked_complaint_id,
                    link_type, similarity_score, score_breakdown,
                    status, reviewed_by, created_at
                """
            ),
            {
                "action": payload.action,
                "reviewer_id": current_user.id,
                "link_id": link_id,
            },
        )
        .mappings()
        .one()
    )

    linked_complaint_summary: dict[str, Any] | None = None
    reason_text = (payload.reason or "").strip() or None

    if payload.action == "CONFIRMED":
        linked_id: UUID = link_row["linked_complaint_id"]
        linked_existing = (
            db.execute(
                text("SELECT id, ticket_no, status, version FROM complaints WHERE id = :lid"),
                {"lid": linked_id},
            )
            .mappings()
            .one()
        )
        old_linked_status = linked_existing["status"]

        updated_linked = (
            db.execute(
                text(
                    """
                    UPDATE complaints
                    SET status = 'DUPLICATE_LINKED',
                        version = version + 1
                    WHERE id = :lid
                    RETURNING id, ticket_no, status, version, updated_at
                    """
                ),
                {"lid": linked_id},
            )
            .mappings()
            .one()
        )
        linked_complaint_summary = _serialize_row(updated_linked)

        if old_linked_status != "DUPLICATE_LINKED":
            log_status_history(
                db=db,
                complaint_id=linked_id,
                from_status=old_linked_status,
                to_status="DUPLICATE_LINKED",
                changed_by=current_user.id,
                changed_role=current_user.role,
                reason=(
                    reason_text
                    or f"Confirmed duplicate of primary complaint {link_row['primary_complaint_id']}."
                ),
            )
        _recalculate_capped_duplicate_priority(db, link_row["primary_complaint_id"])

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint_link",
        entity_id=link_id,
        action=f"DUPLICATE_LINK_{payload.action}",
        old_values={"status": link_row["status"]},
        new_values={
            "status": payload.action,
            "primary_complaint_id": str(link_row["primary_complaint_id"]),
            "linked_complaint_id": str(link_row["linked_complaint_id"]),
            "reason": reason_text,
        },
    )

    db.commit()
    return {
        "link": _serialize_row(updated_link),
        "linked_complaint": linked_complaint_summary,
    }


@router.get(
    "/{complaint_id}/duplicates/nearby",
    summary="Run on-demand PostGIS nearby duplicate scan (same municipality, open tickets, <= 100m, category/subcategory)",
)
def find_nearby_duplicates_for_triage(
    complaint_id: UUID,
    radius_m: float = Query(default=100.0, gt=5.0, le=2000.0),
    window_days: int | None = Query(default=None, ge=1, le=90),
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    cat_window_row = (
        db.execute(
            text("SELECT duplicate_window_days FROM categories WHERE code = :code"),
            {"code": str(complaint["category_code"]).strip().upper()},
        )
        .mappings()
        .first()
    )
    effective_window = (
        window_days
        if window_days is not None
        else int((cat_window_row["duplicate_window_days"] if cat_window_row else 14) or 14)
    )

    candidates = scan_nearby_duplicates_for_complaint(
        db=db,
        complaint_id=complaint_id,
        municipality_id=complaint.get("municipality_id"),
        category_code=str(complaint["category_code"]).strip().upper(),
        subcategory_id=complaint.get("subcategory_id"),
        latitude=complaint.get("latitude"),
        longitude=complaint.get("longitude"),
        title=complaint.get("title") or "",
        description=complaint.get("description") or "",
        radius_meters=radius_m,
        window_days=effective_window,
    )
    return {
        "complaint_id": str(complaint_id),
        "ticket_no": complaint["ticket_no"],
        "radius_meters": radius_m,
        "window_days": effective_window,
        "has_gps": complaint.get("latitude") is not None and complaint.get("longitude") is not None,
        "candidates": candidates,
    }


@router.post(
    "/{complaint_id}/duplicates/merge",
    summary="Explicitly confirm and link a nearby duplicate ticket as DUPLICATE_LINKED under this master ticket",
)
def confirm_merge_duplicate(
    complaint_id: UUID,
    payload: MergeDuplicateRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not payload.confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit officer confirmation (confirm=true) is required before linking a duplicate.",
        )
    if payload.child_complaint_id == complaint_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot link a complaint as a duplicate of itself.",
        )

    master = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(master, current_user)
    if master["status"] in ("CLOSED", "CANCELLED", "DUPLICATE_LINKED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot merge duplicates into a ticket with status '{master['status']}'.",
        )

    child = _load_complaint_with_category(db, payload.child_complaint_id)
    _assert_complaint_access(child, current_user)
    if child["status"] in ("CLOSED", "CANCELLED", "DUPLICATE_LINKED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Child ticket '{child['ticket_no']}' cannot be linked because its status is '{child['status']}'.",
        )

    # Compute transparent similarity breakdown for audit record
    candidates = scan_nearby_duplicates_for_complaint(
        db=db,
        complaint_id=complaint_id,
        municipality_id=master.get("municipality_id"),
        category_code=str(master["category_code"]).strip().upper(),
        subcategory_id=master.get("subcategory_id"),
        latitude=master.get("latitude"),
        longitude=master.get("longitude"),
        title=master.get("title") or "",
        description=master.get("description") or "",
        radius_meters=500.0,
        window_days=90,
    )
    matched = next((c for c in candidates if c["complaint_id"] == str(payload.child_complaint_id)), None)
    similarity_score = matched["similarity_score"] if matched else 1.0
    score_breakdown = (
        matched["score_breakdown"]
        if matched
        else {"officer_confirmed_merge": True, "combined_score": 1.0}
    )

    # Upsert CONFIRMED link preserving both tickets in DB
    existing_link = (
        db.execute(
            text(
                """
                SELECT id, status
                FROM complaint_links
                WHERE (primary_complaint_id = :mid AND linked_complaint_id = :cid)
                   OR (primary_complaint_id = :cid AND linked_complaint_id = :mid)
                LIMIT 1
                """
            ),
            {"mid": complaint_id, "cid": payload.child_complaint_id},
        )
        .mappings()
        .first()
    )

    if existing_link is not None:
        link_row = (
            db.execute(
                text(
                    """
                    UPDATE complaint_links
                    SET primary_complaint_id = :mid,
                        linked_complaint_id = :cid,
                        link_type = 'DUPLICATE',
                        similarity_score = :sim,
                        score_breakdown = CAST(:breakdown AS jsonb),
                        status = 'CONFIRMED',
                        reviewed_by = :reviewer_id
                    WHERE id = :lid
                    RETURNING
                        id, primary_complaint_id, linked_complaint_id,
                        link_type, similarity_score, score_breakdown,
                        status, reviewed_by, created_at
                    """
                ),
                {
                    "mid": complaint_id,
                    "cid": payload.child_complaint_id,
                    "sim": similarity_score,
                    "breakdown": json.dumps(score_breakdown),
                    "reviewer_id": current_user.id,
                    "lid": existing_link["id"],
                },
            )
            .mappings()
            .one()
        )
    else:
        link_row = (
            db.execute(
                text(
                    """
                    INSERT INTO complaint_links (
                        primary_complaint_id, linked_complaint_id, link_type,
                        similarity_score, score_breakdown, status, reviewed_by
                    )
                    VALUES (
                        :mid, :cid, 'DUPLICATE',
                        :sim, CAST(:breakdown AS jsonb), 'CONFIRMED', :reviewer_id
                    )
                    RETURNING
                        id, primary_complaint_id, linked_complaint_id,
                        link_type, similarity_score, score_breakdown,
                        status, reviewed_by, created_at
                    """
                ),
                {
                    "mid": complaint_id,
                    "cid": payload.child_complaint_id,
                    "sim": similarity_score,
                    "breakdown": json.dumps(score_breakdown),
                    "reviewer_id": current_user.id,
                },
            )
            .mappings()
            .one()
        )

    old_child_status = child["status"]
    updated_child = (
        db.execute(
            text(
                """
                UPDATE complaints
                SET status = 'DUPLICATE_LINKED',
                    version = version + 1
                WHERE id = :cid
                RETURNING id, ticket_no, status, version, updated_at
                """
            ),
            {"cid": payload.child_complaint_id},
        )
        .mappings()
        .one()
    )

    reason_text = (payload.reason or "").strip() or (
        f"Confirmed duplicate linked under master ticket {master['ticket_no']}."
    )
    log_status_history(
        db=db,
        complaint_id=payload.child_complaint_id,
        from_status=old_child_status,
        to_status="DUPLICATE_LINKED",
        changed_by=current_user.id,
        changed_role=current_user.role,
        reason=reason_text,
    )

    _recalculate_capped_duplicate_priority(db, complaint_id)

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint_link",
        entity_id=link_row["id"],
        action="DUPLICATE_MERGED_CONFIRMED",
        old_values={"child_status": old_child_status},
        new_values={
            "primary_complaint_id": str(complaint_id),
            "primary_ticket_no": master["ticket_no"],
            "linked_complaint_id": str(payload.child_complaint_id),
            "linked_ticket_no": child["ticket_no"],
            "child_status": "DUPLICATE_LINKED",
            "reason": reason_text,
        },
    )

    db.commit()
    return {
        "link": _serialize_row(link_row),
        "linked_complaint": _serialize_row(updated_child),
    }


@router.post(
    "/{complaint_id}/messages",
    status_code=status.HTTP_201_CREATED,
    summary="Send an official municipal update, citizen information request, or internal note on a complaint",
)
def post_complaint_message(
    complaint_id: UUID,
    payload: ComplaintMessageCreateRequest,
    current_user: AuthenticatedUser = Depends(
        require_roles("MAIN_OFFICE", "SUBDIVISION", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    if not _table_exists(db, "complaint_messages"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Table 'complaint_messages' is not initialized yet. "
                "Please run supabase/migrations/009_triage_messages_reassignment_and_seed_cleanup.sql."
            ),
        )

    visible = False if payload.message_type == "INTERNAL_NOTE" else bool(payload.visible_to_citizen)
    inserted = (
        db.execute(
            text(
                """
                INSERT INTO complaint_messages (
                    complaint_id, sender_id, sender_role, message_type, body, visible_to_citizen
                )
                VALUES (
                    :cid, :sender_id, :sender_role, :message_type, :body, :visible
                )
                RETURNING
                    id, complaint_id, sender_id, sender_role, message_type,
                    body, visible_to_citizen, created_at
                """
            ),
            {
                "cid": complaint_id,
                "sender_id": current_user.id,
                "sender_role": current_user.role,
                "message_type": payload.message_type,
                "body": payload.body,
                "visible": visible,
            },
        )
        .mappings()
        .one()
    )

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint_message",
        entity_id=inserted["id"],
        action="COMPLAINT_MESSAGE_SENT",
        old_values=None,
        new_values={
            "complaint_id": str(complaint_id),
            "ticket_no": complaint["ticket_no"],
            "message_type": payload.message_type,
            "visible_to_citizen": visible,
        },
    )

    db.commit()
    result = _serialize_row(inserted)
    result["sender_name"] = current_user.full_name
    return result


@router.post(
    "/{complaint_id}/media",
    status_code=status.HTTP_201_CREATED,
    summary="Attach an uploaded media record (INTAKE, INSPECTION, COMPLETION, OFFICIAL_DOC) to an existing complaint",
)
def attach_complaint_media(
    complaint_id: UUID,
    payload: MediaAttachmentIn,
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    complaint = _load_complaint_with_category(db, complaint_id)
    _assert_complaint_access(complaint, current_user)

    if current_user.role == "CITIZEN" and payload.media_stage in ("INSPECTION", "COMPLETION"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only municipal officials or field teams can attach INSPECTION or COMPLETION media.",
        )

    attached = attach_media_items(
        db=db,
        complaint_id=complaint_id,
        uploaded_by=current_user.id,
        media_items=[payload],
    )[0]
    resolve_media_preview_urls(request, [attached])

    log_audit(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        entity_type="complaint_media",
        entity_id=attached["id"],
        action="COMPLAINT_MEDIA_ATTACHED",
        old_values=None,
        new_values={
            "complaint_id": str(complaint_id),
            "ticket_no": complaint["ticket_no"],
            "media_stage": payload.media_stage,
            "storage_bucket": attached["storage_bucket"],
            "object_key": attached["object_key"],
            "file_name": attached["file_name"],
        },
    )

    db.commit()
    return attached
