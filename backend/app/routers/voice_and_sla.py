"""AI Voice Helpline intake, token-free evidence lookup, analytics KPIs, and SLA escalations."""

from __future__ import annotations

import hmac
import mimetypes
import re
import secrets
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.routers.complaints import (
    VALID_CATEGORIES,
    MediaAttachmentIn,
    _table_has_column,
    attach_media_items,
    build_media_preview_url,
    create_complaint_with_daa,
    log_audit,
    resolve_media_preview_urls,
)
from app.routers.media import (
    _build_object_key,
    _sanitize_filename,
    _save_to_local_disk,
    _upload_to_supabase,
)
from app.security import AuthenticatedUser, hash_password, require_roles
from app.services.daa_engine import spatial_route_complaint

router = APIRouter(tags=["Voice Bot, Analytics & SLA"])

PHONE_DIGITS_RE = re.compile(r"\D+")


class VoiceIntakeRequest(BaseModel):
    caller_name: str = Field(..., min_length=2, max_length=150)
    caller_phone: str = Field(..., min_length=6, max_length=25)
    category_code: str = Field(..., min_length=1, max_length=1)
    subcategory_id: int | None = Field(default=None, gt=0)
    title: str = Field(..., min_length=4, max_length=300)
    description: str = Field(..., min_length=10, max_length=5000)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    landmark: str | None = Field(default=None, max_length=500)
    municipality_id: int | None = Field(default=None, gt=0)
    ward_id: int | None = Field(default=None, gt=0)
    is_emergency: bool = False
    checklist_responses: dict[str, Any] = Field(default_factory=dict)
    needs_evidence_link: bool = True

    @field_validator("category_code")
    @classmethod
    def normalize_category(cls, value: str) -> str:
        code = value.strip().upper()
        if code not in VALID_CATEGORIES:
            raise ValueError("category_code must be one of A, B, C, D, E, F, G, H.")
        return code

    @field_validator("caller_name", "caller_phone", "title", "description")
    @classmethod
    def strip_value(cls, value: str) -> str:
        return value.strip()


def _normalize_phone_digits(phone: str) -> str:
    return PHONE_DIGITS_RE.sub("", phone or "")


def _mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    digits = _normalize_phone_digits(phone)
    if len(digits) <= 4:
        return "****"
    return f"{'*' * (len(digits) - 4)}{digits[-4:]}"


def _find_or_create_voice_citizen(
    db: Session,
    caller_name: str,
    caller_phone: str,
    municipality_id: int | None,
) -> dict[str, Any]:
    digits = _normalize_phone_digits(caller_phone)
    existing = (
        db.execute(
            text(
                """
                SELECT id, full_name, email, phone, role, municipality_id
                FROM users
                WHERE phone = :raw_phone
                   OR (
                       :digits <> ''
                       AND regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') = :digits
                   )
                ORDER BY created_at ASC
                LIMIT 1
                """
            ),
            {"raw_phone": caller_phone, "digits": digits},
        )
        .mappings()
        .first()
    )
    if existing is not None:
        return dict(existing)

    # Create a citizen profile for the first-time voice caller
    email_slug = digits or secrets.token_hex(4)
    candidate_email = f"voice.{email_slug}@voice.municipal.local"
    email_exists = db.execute(
        text("SELECT 1 FROM users WHERE LOWER(email) = LOWER(:email)"),
        {"email": candidate_email},
    ).first()
    if email_exists is not None:
        candidate_email = f"voice.{email_slug}.{secrets.token_hex(3)}@voice.municipal.local"

    temp_password_hash = hash_password(secrets.token_urlsafe(24))
    created = (
        db.execute(
            text(
                """
                INSERT INTO users (
                    full_name, email, phone, password_hash, role, municipality_id, is_active
                )
                VALUES (
                    :full_name, :email, :phone, :password_hash, 'CITIZEN', :municipality_id, TRUE
                )
                RETURNING id, full_name, email, phone, role, municipality_id
                """
            ),
            {
                "full_name": caller_name,
                "email": candidate_email,
                "phone": caller_phone,
                "password_hash": temp_password_hash,
                "municipality_id": municipality_id,
            },
        )
        .mappings()
        .one()
    )
    return dict(created)


# ============================================================================
# 1. AI Voice Helpline Intake & Token-Free Evidence Upload Flow
# ============================================================================


@router.post(
    "/api/voice/intake",
    status_code=status.HTTP_201_CREATED,
    summary="Submit a municipal complaint from the simulated AI Voice Helpline",
)
def voice_helpline_intake(
    payload: VoiceIntakeRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        citizen = _find_or_create_voice_citizen(
            db=db,
            caller_name=payload.caller_name,
            caller_phone=payload.caller_phone,
            municipality_id=payload.municipality_id,
        )

        result = create_complaint_with_daa(
            db=db,
            citizen_id=citizen["id"],
            actor_id=citizen["id"],
            actor_role="CITIZEN",
            channel="VOICE_BOT",
            category_code=payload.category_code,
            subcategory_id=payload.subcategory_id,
            title=payload.title,
            description=payload.description,
            latitude=payload.latitude,
            longitude=payload.longitude,
            landmark=payload.landmark,
            fallback_municipality_id=payload.municipality_id or citizen.get("municipality_id"),
            fallback_ward_id=payload.ward_id,
            is_emergency=payload.is_emergency,
            recomplaint_parent_id=None,
            checklist_responses=payload.checklist_responses,
            media_items=[],
        )
    except HTTPException:
        db.rollback()
        raise

    complaint = result["complaint"]
    routing = result["daa_routing"]
    ticket_no = complaint["ticket_no"]
    evidence_link = f"/evidence-upload/{ticket_no}" if payload.needs_evidence_link else None

    routed_ward = {
        "ward_id": routing.get("ward_id"),
        "ward_number": routing.get("ward_number"),
        "ward_name": routing.get("ward_name"),
        "zone_name": routing.get("zone_name"),
        "municipality_code": routing.get("municipality_code"),
        "municipality_name": routing.get("municipality_name"),
        "department_name": routing.get("department_name"),
        "subdivision_name": routing.get("subdivision_name"),
        "routing_method": routing.get("routing_method"),
    }

    return {
        "complaint_id": complaint["id"],
        "ticket_no": ticket_no,
        "channel": "VOICE_BOT",
        "status": complaint["status"],
        "priority_score": complaint["priority_score"],
        "priority_band": complaint["priority_band"],
        "priority_reason": complaint["priority_reason"],
        "routed_ward": routed_ward,
        "evidence_upload_link": evidence_link,
        "sms_preview": (
            f"Multi-Portal Municipal Routing System: Your voice grievance {ticket_no} is registered "
            f"(Priority: {complaint['priority_band']}). "
            + (
                f"Upload photos/videos securely here: {evidence_link}"
                if evidence_link
                else "Our municipal team will keep you updated."
            )
        ),
        "duplicate_candidates": result["duplicate_candidates"],
        "complaint": complaint,
    }


@router.get(
    "/api/voice/ticket/{ticket_no}",
    summary="Public token-free lookup by ticket_no for the voice-bot SMS/WhatsApp evidence upload page",
)
def lookup_voice_ticket(
    ticket_no: str,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cleaned_ticket = ticket_no.strip().upper()
    row = (
        db.execute(
            text(
                """
                SELECT
                    c.id, c.ticket_no, c.channel, c.category_code, cat.name AS category_name,
                    sc.name AS subcategory_name, c.title, c.description, c.landmark,
                    c.status, c.is_emergency, c.priority_score, c.priority_band,
                    c.deadline_at, c.created_at,
                    m.name AS municipality_name, z.name AS zone_name,
                    w.ward_number, w.name AS ward_name,
                    s.name AS subdivision_name,
                    u.full_name AS caller_name, u.phone AS caller_phone
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                LEFT JOIN municipalities m ON m.id = c.municipality_id
                LEFT JOIN zones z ON z.id = c.zone_id
                LEFT JOIN wards w ON w.id = c.ward_id
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                LEFT JOIN users u ON u.id = c.citizen_id
                WHERE UPPER(c.ticket_no) = :ticket_no
                """
            ),
            {"ticket_no": cleaned_ticket},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket '{cleaned_ticket}' was not found.",
        )

    media_rows = (
        db.execute(
            text(
                """
                SELECT
                    id, media_stage, storage_bucket, object_key,
                    file_name, mime_type, file_size_bytes, created_at
                FROM complaint_media
                WHERE complaint_id = :cid
                  AND is_restricted = FALSE
                ORDER BY created_at ASC
                """
            ),
            {"cid": row["id"]},
        )
        .mappings()
        .all()
    )

    existing_media = [
        {
            "id": str(m["id"]),
            "media_stage": m["media_stage"],
            "storage_bucket": m["storage_bucket"],
            "object_key": m["object_key"],
            "file_name": m["file_name"],
            "mime_type": m["mime_type"],
            "file_size_bytes": m["file_size_bytes"],
            "created_at": m["created_at"].isoformat() if m["created_at"] else None,
            "preview_url": "",
        }
        for m in media_rows
    ]
    resolve_media_preview_urls(request, existing_media)

    return {
        "complaint_id": str(row["id"]),
        "ticket_no": row["ticket_no"],
        "channel": row["channel"],
        "category_code": row["category_code"].strip(),
        "category_name": row["category_name"],
        "subcategory_name": row["subcategory_name"],
        "title": row["title"],
        "description": row["description"],
        "landmark": row["landmark"],
        "status": row["status"],
        "is_emergency": row["is_emergency"],
        "priority_score": float(row["priority_score"]),
        "priority_band": row["priority_band"],
        "municipality_name": row["municipality_name"],
        "zone_name": row["zone_name"],
        "ward_number": row["ward_number"],
        "ward_name": row["ward_name"],
        "subdivision_name": row["subdivision_name"],
        "caller_name": row["caller_name"],
        "caller_phone_masked": _mask_phone(row["caller_phone"]),
        "deadline_at": row["deadline_at"].isoformat() if row["deadline_at"] else None,
        "created_at": row["created_at"].isoformat() if row["created_at"] else None,
        "can_upload_evidence": row["status"] not in ("CLOSED", "CANCELLED", "DUPLICATE_LINKED"),
        "existing_media": existing_media,
    }


@router.post(
    "/api/voice/ticket/{ticket_no}/evidence",
    status_code=status.HTTP_201_CREATED,
    summary="Token-free evidence upload to attach photos/videos and optional location proof to a voice-bot complaint",
)
async def upload_voice_ticket_evidence(
    ticket_no: str,
    request: Request,
    file: UploadFile = File(...),
    latitude: float | None = Form(default=None),
    longitude: float | None = Form(default=None),
    landmark: str | None = Form(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cleaned_ticket = ticket_no.strip().upper()
    row = (
        db.execute(
            text(
                """
                SELECT id, ticket_no, citizen_id, status, category_code, ward_id
                FROM complaints
                WHERE UPPER(ticket_no) = :ticket_no
                """
            ),
            {"ticket_no": cleaned_ticket},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ticket '{cleaned_ticket}' was not found.",
        )
    if row["status"] in ("CLOSED", "CANCELLED", "DUPLICATE_LINKED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot attach new evidence while ticket is '{row['status']}'.",
        )

    content = await file.read()
    file_size = len(content)
    if file_size == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if file_size > settings.max_upload_bytes:
        max_mb = settings.max_upload_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_mb} MB.",
        )

    safe_name = _sanitize_filename(file.filename)
    guessed_mime, _ = mimetypes.guess_type(safe_name)
    mime_type = (
        file.content_type
        if file.content_type and file.content_type != "application/octet-stream"
        else guessed_mime or file.content_type or "application/octet-stream"
    )
    bucket = settings.storage_bucket
    object_key = _build_object_key("INTAKE", safe_name, row["ticket_no"])

    if settings.use_supabase_storage:
        preview_url = await _upload_to_supabase(bucket, object_key, content, mime_type)
    elif settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Persistent cloud media storage is not configured for production. "
                "Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET."
            ),
        )
    else:
        preview_url = _save_to_local_disk(request, object_key, content)

    attached = attach_media_items(
        db=db,
        complaint_id=row["id"],
        uploaded_by=row["citizen_id"],
        media_items=[
            MediaAttachmentIn(
                media_stage="INTAKE",
                storage_bucket=bucket,
                object_key=object_key,
                file_name=safe_name,
                mime_type=mime_type,
                file_size_bytes=file_size,
                is_restricted=False,
            )
        ],
    )[0]
    attached["preview_url"] = preview_url

    location_updated = False
    routed_ward: dict[str, Any] | None = None
    cleaned_landmark = (landmark or "").strip() or None
    if latitude is not None and longitude is not None:
        if not (-90.0 <= latitude <= 90.0 and -180.0 <= longitude <= 180.0):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Latitude must be between -90 and 90, and longitude between -180 and 180.",
            )
        routing = spatial_route_complaint(
            db=db,
            latitude=latitude,
            longitude=longitude,
            category_code=row["category_code"].strip(),
        )
        db.execute(
            text(
                """
                UPDATE complaints
                SET latitude = :lat,
                    longitude = :lon,
                    location_point = ST_SetSRID(ST_MakePoint(:lon, :lat), 4326),
                    landmark = COALESCE(:landmark, landmark),
                    municipality_id = COALESCE(municipality_id, :muni_id),
                    zone_id = COALESCE(zone_id, :zone_id),
                    ward_id = COALESCE(ward_id, :ward_id),
                    department_id = COALESCE(department_id, :dept_id),
                    subdivision_id = COALESCE(subdivision_id, :sub_id)
                WHERE id = :cid
                """
            ),
            {
                "lat": latitude,
                "lon": longitude,
                "landmark": cleaned_landmark,
                "muni_id": routing.get("municipality_id"),
                "zone_id": routing.get("zone_id"),
                "ward_id": routing.get("ward_id"),
                "dept_id": routing.get("department_id"),
                "sub_id": routing.get("subdivision_id"),
                "cid": row["id"],
            },
        )
        location_updated = True
        routed_ward = {
            "ward_number": routing.get("ward_number"),
            "ward_name": routing.get("ward_name"),
            "subdivision_name": routing.get("subdivision_name"),
            "routing_method": routing.get("routing_method"),
        }
    elif cleaned_landmark:
        db.execute(
            text("UPDATE complaints SET landmark = :landmark WHERE id = :cid"),
            {"landmark": cleaned_landmark, "cid": row["id"]},
        )
        location_updated = True

    log_audit(
        db=db,
        actor_id=row["citizen_id"],
        actor_role="CITIZEN",
        entity_type="complaint_media",
        entity_id=attached["id"],
        action="VOICE_EVIDENCE_ATTACHED",
        old_values=None,
        new_values={
            "ticket_no": row["ticket_no"],
            "object_key": object_key,
            "file_name": safe_name,
            "location_updated": location_updated,
        },
    )
    db.commit()

    return {
        "ticket_no": row["ticket_no"],
        "media": attached,
        "location_updated": location_updated,
        "routed_ward": routed_ward,
    }


# ============================================================================
# 2. Main Office Analytics Dashboard KPIs
# ============================================================================


@router.get(
    "/api/analytics/dashboard",
    summary="Return operational KPI counts, category/status breakdowns, and subdivision workload",
)
def get_dashboard_analytics(
    municipality_id: int | None = Query(default=None, gt=0),
    current_user: AuthenticatedUser = Depends(
        require_roles("MAIN_OFFICE", "SUBDIVISION", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    conditions: list[str] = ["1 = 1"]
    params: dict[str, Any] = {}

    if current_user.role == "MAIN_OFFICE":
        effective_muni = current_user.municipality_id
        if effective_muni is not None:
            conditions.append("(c.municipality_id = :muni_id OR c.municipality_id IS NULL)")
            params["muni_id"] = effective_muni
    elif current_user.role == "SUBDIVISION":
        if current_user.subdivision_id is not None:
            conditions.append("c.subdivision_id = :sub_id")
            params["sub_id"] = current_user.subdivision_id
        else:
            conditions.append("1 = 0")
    elif municipality_id is not None:
        conditions.append("c.municipality_id = :muni_id")
        params["muni_id"] = municipality_id

    where_clause = " AND ".join(conditions)

    kpi_row = (
        db.execute(
            text(
                f"""
                SELECT
                    COUNT(*) AS total,
                    COUNT(*) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS open,
                    COUNT(*) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND (c.priority_band IN ('URGENT', 'CRITICAL') OR c.is_emergency = TRUE)
                    ) AS urgent,
                    COUNT(*) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND c.deadline_at IS NOT NULL
                          AND c.deadline_at < now()
                    ) AS overdue,
                    COUNT(*) FILTER (WHERE c.status = 'CLOSED') AS closed,
                    COUNT(*) FILTER (WHERE c.status = 'PENDING_VERIFICATION') AS pending_verification,
                    COUNT(*) FILTER (WHERE c.status = 'BLOCKED') AS blocked,
                    COUNT(*) FILTER (WHERE c.status = 'DUPLICATE_LINKED') AS duplicate_linked
                FROM complaints c
                WHERE {where_clause}
                """
            ),
            params,
        )
        .mappings()
        .one()
    )

    by_category_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    cat.code AS category_code,
                    cat.name AS category_name,
                    COUNT(c.id) AS total,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS open,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND (c.priority_band IN ('URGENT', 'CRITICAL') OR c.is_emergency = TRUE)
                    ) AS urgent,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND c.deadline_at IS NOT NULL
                          AND c.deadline_at < now()
                    ) AS overdue
                FROM categories cat
                LEFT JOIN complaints c
                    ON c.category_code = cat.code
                   AND ({where_clause})
                GROUP BY cat.code, cat.name
                ORDER BY cat.code ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    by_status_rows = (
        db.execute(
            text(
                f"""
                SELECT c.status, COUNT(*) AS count
                FROM complaints c
                WHERE {where_clause}
                GROUP BY c.status
                ORDER BY count DESC, c.status ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    sub_conditions = ["1 = 1"]
    sub_params: dict[str, Any] = {}
    if current_user.role == "MAIN_OFFICE" and current_user.municipality_id is not None:
        sub_conditions.append("s.municipality_id = :muni_id")
        sub_params["muni_id"] = current_user.municipality_id
    elif current_user.role == "SUBDIVISION" and current_user.subdivision_id is not None:
        sub_conditions.append("s.id = :sub_id")
        sub_params["sub_id"] = current_user.subdivision_id
    elif municipality_id is not None:
        sub_conditions.append("s.municipality_id = :muni_id")
        sub_params["muni_id"] = municipality_id

    sub_where = " AND ".join(sub_conditions)
    workload_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    s.id AS subdivision_id,
                    s.code AS subdivision_code,
                    s.name AS subdivision_name,
                    z.name AS zone_name,
                    d.name AS department_name,
                    COUNT(c.id) AS total_count,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS open_count,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND (c.priority_band IN ('URGENT', 'CRITICAL') OR c.is_emergency = TRUE)
                    ) AS urgent_count,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                          AND c.deadline_at IS NOT NULL
                          AND c.deadline_at < now()
                    ) AS overdue_count,
                    COUNT(c.id) FILTER (WHERE c.status = 'CLOSED') AS closed_count,
                    ROUND(
                        AVG(
                            EXTRACT(EPOCH FROM (c.updated_at - c.created_at)) / 3600.0
                        ) FILTER (
                            WHERE c.status IN ('VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'CLOSED')
                        )::numeric,
                        1
                    ) AS avg_resolution_hours
                FROM subdivisions s
                JOIN departments d ON d.id = s.department_id
                LEFT JOIN zones z ON z.id = s.zone_id
                LEFT JOIN complaints c ON c.subdivision_id = s.id
                WHERE {sub_where}
                GROUP BY s.id, s.code, s.name, z.name, d.name
                HAVING COUNT(c.id) > 0
                ORDER BY open_count DESC, urgent_count DESC, s.id ASC
                """
            ),
            sub_params,
        )
        .mappings()
        .all()
    )

    # Pending subdivision emergency duty contact approvals for dashboard badge
    ec_conditions = ["approval_status = 'PENDING_APPROVAL'"]
    ec_params: dict[str, Any] = {}
    if current_user.role == "MAIN_OFFICE" and current_user.municipality_id is not None:
        ec_conditions.append("(municipality_id = :muni_id OR municipality_id IS NULL)")
        ec_params["muni_id"] = current_user.municipality_id
    elif municipality_id is not None:
        ec_conditions.append("(municipality_id = :muni_id OR municipality_id IS NULL)")
        ec_params["muni_id"] = municipality_id

    pending_emergency_approvals = 0
    try:
        ec_row = (
            db.execute(
                text(
                    f"""
                    SELECT COUNT(*) AS cnt
                    FROM emergency_contacts
                    WHERE {' AND '.join(ec_conditions)}
                    """
                ),
                ec_params,
            )
            .mappings()
            .one()
        )
        pending_emergency_approvals = int(ec_row["cnt"] or 0)
    except Exception:
        pending_emergency_approvals = 0

    rating_row = (
        db.execute(
            text(
                f"""
                SELECT ROUND(AVG(cf.rating)::numeric, 2) AS avg_rating, COUNT(cf.id) AS feedback_count
                FROM citizen_feedback cf
                JOIN complaints c ON c.id = cf.complaint_id
                WHERE {where_clause}
                """
            ),
            params,
        )
        .mappings()
        .one()
    )

    total_count = int(kpi_row["total"])
    open_count = int(kpi_row["open"])
    overdue_count = int(kpi_row["overdue"])
    sla_compliance_pct = (
        round(((open_count - overdue_count) / open_count) * 100.0, 2)
        if open_count > 0
        else 100.0
    )

    subdivision_workload_out = []
    for r in workload_rows:
        s_total = int(r["total_count"])
        s_open = int(r["open_count"])
        s_overdue = int(r["overdue_count"])
        s_sla = round(((s_total - s_overdue) / s_total) * 100.0, 1) if s_total > 0 else 100.0
        subdivision_workload_out.append(
            {
                "subdivision_id": r["subdivision_id"],
                "subdivision_code": r["subdivision_code"],
                "subdivision_name": r["subdivision_name"],
                "zone_name": r["zone_name"],
                "department_name": r["department_name"],
                "total_count": s_total,
                "open_count": s_open,
                "urgent_count": int(r["urgent_count"]),
                "overdue_count": s_overdue,
                "closed_count": int(r["closed_count"]),
                "avg_resolution_hours": (
                    float(r["avg_resolution_hours"])
                    if r["avg_resolution_hours"] is not None
                    else None
                ),
                "sla_compliance_pct": s_sla,
            }
        )

    # Active Field Holds (BLOCKED tickets with structured blocker_reason)
    has_blocker_col = _table_has_column(db, "complaints", "blocker_reason")
    blocker_expr = (
        """COALESCE(
            NULLIF(TRIM(c.blocker_reason), ''),
            (
                SELECT sh.reason
                FROM status_history sh
                WHERE sh.complaint_id = c.id AND sh.to_status = 'BLOCKED'
                ORDER BY sh.created_at DESC
                LIMIT 1
            )
        )"""
        if has_blocker_col
        else """(
            SELECT sh.reason
            FROM status_history sh
            WHERE sh.complaint_id = c.id AND sh.to_status = 'BLOCKED'
            ORDER BY sh.created_at DESC
            LIMIT 1
        )"""
    )
    blocked_hold_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.title,
                    c.priority_band,
                    c.priority_score,
                    c.is_emergency,
                    {blocker_expr} AS blocker_reason,
                    s.name AS subdivision_name,
                    w.ward_number,
                    w.name AS ward_name,
                    c.updated_at
                FROM complaints c
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                LEFT JOIN wards w ON w.id = c.ward_id
                WHERE {where_clause}
                  AND c.status = 'BLOCKED'
                ORDER BY c.priority_score DESC, c.updated_at DESC
                LIMIT 20
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    return {
        "total": total_count,
        "open": open_count,
        "urgent": int(kpi_row["urgent"]),
        "overdue": overdue_count,
        "closed": int(kpi_row["closed"]),
        "pending_verification": int(kpi_row["pending_verification"]),
        "blocked": int(kpi_row["blocked"]),
        "blocked_holds": [
            {
                "id": str(b["id"]),
                "ticket_no": b["ticket_no"],
                "title": b["title"],
                "priority_band": b["priority_band"],
                "priority_score": float(b["priority_score"] or 0.0),
                "is_emergency": bool(b["is_emergency"]),
                "blocker_reason": b["blocker_reason"] or "Field dependency hold active",
                "subdivision_name": b["subdivision_name"],
                "ward_number": b["ward_number"],
                "ward_name": b["ward_name"],
                "updated_at": b["updated_at"].isoformat() if b["updated_at"] else None,
            }
            for b in blocked_hold_rows
        ],
        "duplicate_linked": int(kpi_row["duplicate_linked"]),
        "pending_emergency_approvals": pending_emergency_approvals,
        "sla_compliance_pct": sla_compliance_pct,
        "avg_citizen_rating": (
            float(rating_row["avg_rating"]) if rating_row["avg_rating"] is not None else None
        ),
        "feedback_count": int(rating_row["feedback_count"]),
        "by_category": [
            {
                "category_code": r["category_code"].strip(),
                "category_name": r["category_name"],
                "total": int(r["total"]),
                "open": int(r["open"]),
                "urgent": int(r["urgent"]),
                "overdue": int(r["overdue"]),
            }
            for r in by_category_rows
        ],
        "by_status": [
            {"status": r["status"], "count": int(r["count"])}
            for r in by_status_rows
        ],
        "subdivision_workload": subdivision_workload_out,
    }


# ============================================================================
# 3. SLA Breach Detection & Escalation Audit Logging (+ Vercel Cron Endpoint)
# ============================================================================


def _run_sla_escalation_scan(
    db: Session,
    *,
    actor_id: UUID | None,
    actor_role: str,
    municipality_id: int | None = None,
    include_unrouted: bool = False,
) -> dict[str, Any]:
    conditions = [
        "c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')",
        "c.deadline_at IS NOT NULL",
        "c.deadline_at < now()",
    ]
    params: dict[str, Any] = {}

    if municipality_id is not None:
        if include_unrouted:
            conditions.append("(c.municipality_id = :muni_id OR c.municipality_id IS NULL)")
        else:
            conditions.append("c.municipality_id = :muni_id")
        params["muni_id"] = municipality_id

    where_clause = " AND ".join(conditions)
    overdue_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id, c.ticket_no, c.title, c.category_code, cat.name AS category_name,
                    c.status, c.is_emergency, c.priority_score, c.priority_band,
                    c.municipality_id, m.name AS municipality_name,
                    c.ward_id, w.ward_number, w.name AS ward_name,
                    c.subdivision_id, s.name AS subdivision_name,
                    c.assigned_team_id, lt.name AS assigned_team_name,
                    c.deadline_at,
                    ROUND(EXTRACT(EPOCH FROM (now() - c.deadline_at)) / 3600.0, 2) AS hours_overdue
                FROM complaints c
                JOIN categories cat ON cat.code = c.category_code
                LEFT JOIN municipalities m ON m.id = c.municipality_id
                LEFT JOIN wards w ON w.id = c.ward_id
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                LEFT JOIN local_teams lt ON lt.id = c.assigned_team_id
                WHERE {where_clause}
                ORDER BY c.deadline_at ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    overdue_list: list[dict[str, Any]] = []
    for row in overdue_rows:
        item = {
            "id": str(row["id"]),
            "ticket_no": row["ticket_no"],
            "title": row["title"],
            "category_code": row["category_code"].strip(),
            "category_name": row["category_name"],
            "status": row["status"],
            "is_emergency": row["is_emergency"],
            "priority_score": float(row["priority_score"]),
            "priority_band": row["priority_band"],
            "municipality_id": row["municipality_id"],
            "municipality_name": row["municipality_name"],
            "ward_id": row["ward_id"],
            "ward_number": row["ward_number"],
            "ward_name": row["ward_name"],
            "subdivision_id": row["subdivision_id"],
            "subdivision_name": row["subdivision_name"],
            "assigned_team_id": row["assigned_team_id"],
            "assigned_team_name": row["assigned_team_name"],
            "deadline_at": row["deadline_at"].isoformat() if row["deadline_at"] else None,
            "hours_overdue": float(row["hours_overdue"]) if row["hours_overdue"] is not None else 0.0,
        }
        overdue_list.append(item)

        log_audit(
            db=db,
            actor_id=actor_id,
            actor_role=actor_role,
            entity_type="complaint",
            entity_id=row["id"],
            action="SLA_BREACH_ALERT",
            old_values=None,
            new_values={
                "ticket_no": item["ticket_no"],
                "status": item["status"],
                "priority_band": item["priority_band"],
                "deadline_at": item["deadline_at"],
                "hours_overdue": item["hours_overdue"],
                "subdivision_id": item["subdivision_id"],
                "assigned_team_id": item["assigned_team_id"],
            },
        )

    db.commit()
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "overdue_count": len(overdue_list),
        "alerts_logged": len(overdue_list),
        "overdue_complaints": overdue_list,
    }


@router.post(
    "/api/sla/check-escalations",
    summary="Detect overdue open complaints past deadline_at and log SLA_BREACH_ALERT entries in audit_trail",
)
def check_sla_escalations(
    municipality_id: int | None = Query(default=None, gt=0),
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if current_user.role == "MAIN_OFFICE" and current_user.municipality_id is not None:
        return _run_sla_escalation_scan(
            db=db,
            actor_id=current_user.id,
            actor_role=current_user.role,
            municipality_id=current_user.municipality_id,
            include_unrouted=True,
        )
    return _run_sla_escalation_scan(
        db=db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        municipality_id=municipality_id,
        include_unrouted=False,
    )


def _verify_cron_secret(authorization: str | None, x_cron_secret: str | None) -> None:
    expected = settings.cron_secret.strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="CRON_SECRET is not configured on the server.",
        )
    provided = ""
    if x_cron_secret and x_cron_secret.strip():
        provided = x_cron_secret.strip()
    elif authorization and authorization.lower().startswith("bearer "):
        provided = authorization[7:].strip()

    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing CRON_SECRET credential.",
        )


@router.get(
    "/api/sla/cron-escalations",
    summary="CRON_SECRET-protected once-daily SLA escalation scan endpoint for Vercel Hobby Cron",
)
@router.post(
    "/api/sla/cron-escalations",
    summary="CRON_SECRET-protected once-daily SLA escalation scan endpoint (POST alias)",
)
def cron_sla_escalations(
    authorization: str | None = Header(default=None),
    x_cron_secret: str | None = Header(default=None, alias="X-Cron-Secret"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _verify_cron_secret(authorization, x_cron_secret)
    return _run_sla_escalation_scan(
        db=db,
        actor_id=None,
        actor_role="SYSTEM_ADMIN",
        municipality_id=None,
        include_unrouted=False,
    )
