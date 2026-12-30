"""Government-ready 3-Tier Staff & Office Account Management endpoints."""

from __future__ import annotations

from datetime import datetime
import json
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.routers.complaints import _table_exists
from app.security import AuthenticatedUser, hash_password, require_roles

router = APIRouter(prefix="/api/staff", tags=["Staff Management"])

StaffRoleName = Literal["SYSTEM_ADMIN", "MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM"]
CreatableStaffRole = Literal["MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM"]


class StaffUserOut(BaseModel):
    id: UUID
    full_name: str
    email: str
    phone: str | None = None
    role: StaffRoleName
    municipality_id: int | None = None
    municipality_code: str | None = None
    municipality_name: str | None = None
    subdivision_id: int | None = None
    subdivision_code: str | None = None
    subdivision_name: str | None = None
    local_team_id: int | None = None
    local_team_name: str | None = None
    is_active: bool
    created_at: datetime


class StaffListResponse(BaseModel):
    items: list[StaffUserOut]
    total: int
    demo_mode: bool
    scope_municipality_id: int | None = None
    counts_by_role: dict[str, int]


class StaffCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=25)
    password: str = Field(..., min_length=8, max_length=72)
    role: CreatableStaffRole
    municipality_id: int | None = Field(default=None, gt=0)
    subdivision_id: int | None = Field(default=None, gt=0)
    local_team_id: int | None = Field(default=None, gt=0)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes.")
        return value


class StaffUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=25)
    is_active: bool | None = None
    subdivision_id: int | None = Field(default=None, gt=0)
    local_team_id: int | None = Field(default=None, gt=0)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


_STAFF_SELECT_SQL = """
    SELECT
        u.id,
        u.full_name,
        u.email,
        u.phone,
        u.role,
        u.municipality_id,
        m.code AS municipality_code,
        m.name AS municipality_name,
        u.subdivision_id,
        s.code AS subdivision_code,
        s.name AS subdivision_name,
        u.local_team_id,
        lt.name AS local_team_name,
        u.is_active,
        u.created_at
    FROM users u
    LEFT JOIN municipalities m ON m.id = u.municipality_id
    LEFT JOIN subdivisions s ON s.id = u.subdivision_id
    LEFT JOIN local_teams lt ON lt.id = u.local_team_id
"""


def _write_staff_audit(
    db: Session,
    *,
    actor: AuthenticatedUser,
    entity_id: str,
    action: str,
    old_values: dict[str, Any] | None,
    new_values: dict[str, Any] | None,
) -> None:
    if not _table_exists(db, "audit_trail"):
        return
    db.execute(
        text(
            """
            INSERT INTO audit_trail (
                actor_id,
                actor_role,
                entity_type,
                entity_id,
                action,
                old_values,
                new_values
            )
            VALUES (
                :actor_id,
                :actor_role,
                'STAFF_USER',
                :entity_id,
                :action,
                CAST(:old_values AS jsonb),
                CAST(:new_values AS jsonb)
            )
            """
        ),
        {
            "actor_id": actor.id,
            "actor_role": actor.role,
            "entity_id": entity_id,
            "action": action,
            "old_values": json.dumps(old_values) if old_values is not None else None,
            "new_values": json.dumps(new_values) if new_values is not None else None,
        },
    )


def _fetch_staff_user(db: Session, user_id: UUID) -> StaffUserOut | None:
    row = (
        db.execute(
            text(f"{_STAFF_SELECT_SQL} WHERE u.id = :uid"),
            {"uid": user_id},
        )
        .mappings()
        .first()
    )
    return StaffUserOut(**dict(row)) if row else None


def _validate_office_hierarchy(
    db: Session,
    *,
    role: str,
    municipality_id: int,
    subdivision_id: int | None,
    local_team_id: int | None,
) -> tuple[int | None, int | None]:
    """Validate municipality -> subdivision -> local_team ownership and return normalized IDs."""
    muni_row = (
        db.execute(
            text("SELECT id, is_active FROM municipalities WHERE id = :mid"),
            {"mid": municipality_id},
        )
        .mappings()
        .first()
    )
    if muni_row is None or not muni_row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected municipal corporation was not found or is inactive.",
        )

    if role == "MAIN_OFFICE":
        return None, None

    if subdivision_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A Subdivision / Department office is required for {role} accounts.",
        )

    sub_row = (
        db.execute(
            text("SELECT id, municipality_id FROM subdivisions WHERE id = :sid"),
            {"sid": subdivision_id},
        )
        .mappings()
        .first()
    )
    if sub_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected subdivision office was not found.",
        )
    if int(sub_row["municipality_id"]) != int(municipality_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected subdivision does not belong to the chosen municipal corporation.",
        )

    if role == "SUBDIVISION":
        return int(subdivision_id), None

    # role == "LOCAL_TEAM"
    if local_team_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A Local Field Team is required for Tier 3 (LOCAL_TEAM) accounts.",
        )

    team_row = (
        db.execute(
            text("SELECT id, subdivision_id, is_active FROM local_teams WHERE id = :tid"),
            {"tid": local_team_id},
        )
        .mappings()
        .first()
    )
    if team_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected local field team was not found.",
        )
    if int(team_row["subdivision_id"]) != int(subdivision_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected local field team does not belong to the chosen subdivision.",
        )

    return int(subdivision_id), int(local_team_id)


@router.get(
    "/users",
    response_model=StaffListResponse,
    summary="List municipal staff accounts (strictly municipality-scoped for MAIN_OFFICE)",
)
def list_staff_users(
    municipality_id: int | None = Query(default=None, gt=0),
    role: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    include_inactive: bool = Query(default=True),
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> StaffListResponse:
    conditions: list[str] = []
    params: dict[str, Any] = {}
    scope_muni_id: int | None = None

    if current_user.role == "MAIN_OFFICE":
        if current_user.municipality_id is None:
            return StaffListResponse(
                items=[],
                total=0,
                demo_mode=settings.DEMO_MODE,
                scope_municipality_id=None,
                counts_by_role={"MAIN_OFFICE": 0, "SUBDIVISION": 0, "LOCAL_TEAM": 0},
            )
        scope_muni_id = int(current_user.municipality_id)
        conditions.append("u.municipality_id = :scope_muni_id")
        conditions.append("u.role IN ('MAIN_OFFICE', 'SUBDIVISION', 'LOCAL_TEAM')")
        params["scope_muni_id"] = scope_muni_id
    else:
        conditions.append("u.role IN ('SYSTEM_ADMIN', 'MAIN_OFFICE', 'SUBDIVISION', 'LOCAL_TEAM')")
        if municipality_id is not None:
            conditions.append("u.municipality_id = :muni_id")
            params["muni_id"] = municipality_id

    if not include_inactive:
        conditions.append("u.is_active = TRUE")

    if role:
        normalized_role = role.strip().upper()
        allowed_filter_roles = (
            {"MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM"}
            if current_user.role == "MAIN_OFFICE"
            else {"SYSTEM_ADMIN", "MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM"}
        )
        if normalized_role not in allowed_filter_roles:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid staff role filter '{role}'.",
            )
        conditions.append("u.role = :role_filter")
        params["role_filter"] = normalized_role

    if search and search.strip():
        params["q"] = f"%{search.strip()}%"
        conditions.append(
            """
            (
                u.full_name ILIKE :q
                OR u.email ILIKE :q
                OR COALESCE(m.code, '') ILIKE :q
                OR COALESCE(m.name, '') ILIKE :q
                OR COALESCE(s.name, '') ILIKE :q
                OR COALESCE(lt.name, '') ILIKE :q
            )
            """
        )

    where_sql = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                {_STAFF_SELECT_SQL}
                WHERE {where_sql}
                ORDER BY
                    CASE u.role
                        WHEN 'SYSTEM_ADMIN' THEN 0
                        WHEN 'MAIN_OFFICE' THEN 1
                        WHEN 'SUBDIVISION' THEN 2
                        WHEN 'LOCAL_TEAM' THEN 3
                        ELSE 4
                    END ASC,
                    COALESCE(m.id, 0) ASC,
                    COALESCE(s.id, 0) ASC,
                    u.full_name ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    items = [StaffUserOut(**dict(row)) for row in rows]
    counts: dict[str, int] = {
        "MAIN_OFFICE": 0,
        "SUBDIVISION": 0,
        "LOCAL_TEAM": 0,
    }
    if current_user.role == "SYSTEM_ADMIN":
        counts["SYSTEM_ADMIN"] = 0
    for item in items:
        counts[item.role] = counts.get(item.role, 0) + 1

    return StaffListResponse(
        items=items,
        total=len(items),
        demo_mode=settings.DEMO_MODE,
        scope_municipality_id=scope_muni_id,
        counts_by_role=counts,
    )


@router.post(
    "/users",
    response_model=StaffUserOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create an officer or field-crew login within authorized municipal scope",
)
def create_staff_user(
    payload: StaffCreateRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> StaffUserOut:
    if current_user.role == "MAIN_OFFICE":
        if payload.role == "MAIN_OFFICE":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Main Office officers can only create Tier 2 (Subdivision) and Tier 3 (Local Field Team) accounts.",
            )
        if current_user.municipality_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is not bound to a municipal corporation.",
            )
        if (
            payload.municipality_id is not None
            and int(payload.municipality_id) != int(current_user.municipality_id)
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only create staff accounts inside your own municipal corporation.",
            )
        target_municipality_id = int(current_user.municipality_id)
    else:
        if payload.municipality_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please select a Municipal Corporation for this staff account.",
            )
        target_municipality_id = int(payload.municipality_id)

    norm_sub_id, norm_team_id = _validate_office_hierarchy(
        db,
        role=payload.role,
        municipality_id=target_municipality_id,
        subdivision_id=payload.subdivision_id,
        local_team_id=payload.local_team_id,
    )

    existing = db.execute(
        text("SELECT id FROM users WHERE LOWER(email) = LOWER(:email)"),
        {"email": payload.email},
    ).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with email '{payload.email}' already exists.",
        )

    pw_hash = hash_password(payload.password)
    try:
        created_id = db.execute(
            text(
                """
                INSERT INTO users (
                    full_name,
                    email,
                    phone,
                    password_hash,
                    role,
                    municipality_id,
                    subdivision_id,
                    local_team_id,
                    is_active
                )
                VALUES (
                    :full_name,
                    :email,
                    :phone,
                    :password_hash,
                    :role,
                    :municipality_id,
                    :subdivision_id,
                    :local_team_id,
                    TRUE
                )
                RETURNING id
                """
            ),
            {
                "full_name": payload.full_name,
                "email": payload.email,
                "phone": payload.phone,
                "password_hash": pw_hash,
                "role": payload.role,
                "municipality_id": target_municipality_id,
                "subdivision_id": norm_sub_id,
                "local_team_id": norm_team_id,
            },
        ).scalar_one()

        _write_staff_audit(
            db,
            actor=current_user,
            entity_id=str(created_id),
            action="STAFF_USER_CREATED",
            old_values=None,
            new_values={
                "email": payload.email,
                "full_name": payload.full_name,
                "role": payload.role,
                "municipality_id": target_municipality_id,
                "subdivision_id": norm_sub_id,
                "local_team_id": norm_team_id,
                "is_active": True,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    staff_user = _fetch_staff_user(db, created_id)
    assert staff_user is not None
    return staff_user


@router.patch(
    "/users/{user_id}",
    response_model=StaffUserOut,
    summary="Update officer details, active status, or subdivision/team assignment within scope",
)
def update_staff_user(
    user_id: UUID,
    payload: StaffUpdateRequest,
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> StaffUserOut:
    target = (
        db.execute(
            text(
                """
                SELECT
                    id, full_name, email, phone, role,
                    municipality_id, subdivision_id, local_team_id, is_active
                FROM users
                WHERE id = :uid
                """
            ),
            {"uid": user_id},
        )
        .mappings()
        .first()
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Staff account not found.",
        )

    target_role = str(target["role"])
    if target_role == "CITIZEN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Citizen accounts cannot be managed from the Staff & Offices screen.",
        )

    if str(target["id"]) == str(current_user.id) and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own currently signed-in account.",
        )

    if current_user.role == "MAIN_OFFICE":
        if target_role in ("SYSTEM_ADMIN", "MAIN_OFFICE"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Main Office officers can only manage Tier 2 (Subdivision) and Tier 3 (Local Field Team) accounts.",
            )
        if (
            current_user.municipality_id is None
            or target["municipality_id"] is None
            or int(target["municipality_id"]) != int(current_user.municipality_id)
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only manage staff accounts belonging to your municipal corporation.",
            )

    fields_set = payload.model_fields_set
    next_full_name = payload.full_name if payload.full_name is not None else target["full_name"]
    next_phone = payload.phone if "phone" in fields_set else target["phone"]
    next_is_active = payload.is_active if payload.is_active is not None else bool(target["is_active"])
    next_sub_id = payload.subdivision_id if "subdivision_id" in fields_set else target["subdivision_id"]
    next_team_id = payload.local_team_id if "local_team_id" in fields_set else target["local_team_id"]

    if ("subdivision_id" in fields_set or "local_team_id" in fields_set) and target_role in (
        "MAIN_OFFICE",
        "SYSTEM_ADMIN",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign subdivision or local team to a {target_role} account.",
        )

    if target_role in ("SUBDIVISION", "LOCAL_TEAM") and (
        "subdivision_id" in fields_set or "local_team_id" in fields_set
    ):
        if target["municipality_id"] is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Target staff account is missing a municipal corporation.",
            )
        next_sub_id, next_team_id = _validate_office_hierarchy(
            db,
            role=target_role,
            municipality_id=int(target["municipality_id"]),
            subdivision_id=next_sub_id,
            local_team_id=next_team_id,
        )

    old_snapshot = {
        "full_name": target["full_name"],
        "phone": target["phone"],
        "is_active": bool(target["is_active"]),
        "subdivision_id": target["subdivision_id"],
        "local_team_id": target["local_team_id"],
    }
    new_snapshot = {
        "full_name": next_full_name,
        "phone": next_phone,
        "is_active": next_is_active,
        "subdivision_id": next_sub_id,
        "local_team_id": next_team_id,
    }

    db.execute(
        text(
            """
            UPDATE users
            SET full_name = :full_name,
                phone = :phone,
                is_active = :is_active,
                subdivision_id = :subdivision_id,
                local_team_id = :local_team_id
            WHERE id = :uid
            """
        ),
        {
            "full_name": next_full_name,
            "phone": next_phone,
            "is_active": next_is_active,
            "subdivision_id": next_sub_id,
            "local_team_id": next_team_id,
            "uid": user_id,
        },
    )

    _write_staff_audit(
        db,
        actor=current_user,
        entity_id=str(user_id),
        action="STAFF_USER_UPDATED",
        old_values=old_snapshot,
        new_values=new_snapshot,
    )
    db.commit()

    updated = _fetch_staff_user(db, user_id)
    assert updated is not None
    return updated
