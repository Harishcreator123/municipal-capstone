"""Master reference data endpoints: municipalities, taxonomy, PostGIS wards, subdivisions, teams."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.security import AuthenticatedUser, require_roles
from app.services.daa_engine import resolve_location_jurisdiction

router = APIRouter(prefix="/api/master", tags=["Master Data"])


class MunicipalityOut(BaseModel):
    id: int
    code: str
    name: str
    district: str
    is_active: bool
    center_lat: float | None = None
    center_lng: float | None = None
    created_at: datetime


class SubcategoryOut(BaseModel):
    id: int
    category_code: str
    subcategory_code: str | None = None
    name: str
    name_ta: str | None = None
    description_ta: str | None = None
    default_severity: int
    sla_hours: int
    is_active: bool
    checklist_questions: list[dict[str, Any]] = []


class ChecklistTemplateOut(BaseModel):
    id: int
    category_code: str
    subcategory_id: int | None = None
    subcategory_code: str | None = None
    schema_version: int
    questions_json: Any
    is_active: bool


class EmergencyContactOut(BaseModel):
    id: int
    municipality_id: int | None = None
    municipality_code: str | None = None
    municipality_name: str | None = None
    subdivision_id: int | None = None
    subdivision_code: str | None = None
    subdivision_name: str | None = None
    office_level: Literal["MAIN_OFFICE", "SUBDIVISION"] = "MAIN_OFFICE"
    category_code: str | None = None
    wing_name: str
    contact_person: str | None = None
    phone_number: str
    notes: str | None = None
    is_active: bool
    approval_status: Literal["PENDING_APPROVAL", "APPROVED", "REJECTED"] = "APPROVED"
    submitted_by: str | None = None
    approved_by: str | None = None
    updated_by: str | None = None
    updated_at: datetime


class EmergencyContactsResponse(BaseModel):
    main_office_contacts: list[EmergencyContactOut]
    subdivision_contacts: list[EmergencyContactOut]
    contacts: list[EmergencyContactOut]
    resolved_municipality_id: int | None = None
    resolved_municipality_name: str | None = None
    resolved_subdivision_id: int | None = None
    resolved_subdivision_name: str | None = None


class EmergencyContactCreate(BaseModel):
    municipality_id: int | None = Field(default=None, gt=0)
    subdivision_id: int | None = Field(default=None, gt=0)
    office_level: Literal["MAIN_OFFICE", "SUBDIVISION"] | None = None
    category_code: str | None = Field(default=None, max_length=4)
    wing_name: str = Field(..., min_length=2, max_length=120)
    contact_person: str | None = Field(default=None, max_length=120)
    phone_number: str = Field(..., min_length=3, max_length=30)
    notes: str | None = Field(default=None, max_length=1000)
    is_active: bool = True

    @field_validator("category_code")
    @classmethod
    def normalize_cat(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None

    @field_validator("wing_name", "phone_number")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned


class EmergencyContactUpdate(BaseModel):
    subdivision_id: int | None = Field(default=None, gt=0)
    office_level: Literal["MAIN_OFFICE", "SUBDIVISION"] | None = None
    category_code: str | None = Field(default=None, max_length=4)
    wing_name: str | None = Field(default=None, min_length=2, max_length=120)
    contact_person: str | None = Field(default=None, max_length=120)
    phone_number: str | None = Field(default=None, min_length=3, max_length=30)
    notes: str | None = Field(default=None, max_length=1000)
    is_active: bool | None = None

    @field_validator("category_code")
    @classmethod
    def normalize_cat(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None


class EmergencyContactApprovalRequest(BaseModel):
    action: Literal["APPROVED", "REJECTED"] = "APPROVED"
    notes: str | None = Field(default=None, max_length=1000)


class CategoryOut(BaseModel):
    code: str
    name: str
    description: str | None = None
    name_ta: str | None = None
    description_ta: str | None = None
    duplicate_radius_meters: int
    duplicate_window_days: int
    similarity_threshold: float
    default_sla_hours: int
    requires_completion_photo: bool
    requires_inspection_report: bool
    requires_official_doc: bool
    is_emergency_eligible: bool
    is_emergency_default: bool = False
    subcategories: list[SubcategoryOut] = []
    checklist_templates: list[ChecklistTemplateOut] = []


class WardOut(BaseModel):
    id: int
    municipality_id: int
    municipality_code: str
    municipality_name: str
    zone_id: int
    zone_code: str
    zone_name: str
    ward_number: int
    name: str
    gps_buffer_meters: int
    boundary_geojson: dict[str, Any]
    center_lat: float | None = None
    center_lng: float | None = None


class SubdivisionOut(BaseModel):
    id: int
    municipality_id: int
    municipality_code: str
    municipality_name: str
    zone_id: int
    zone_code: str
    zone_name: str
    department_id: int
    department_code: str
    department_name: str
    code: str
    name: str
    contact_phone: str | None = None


class LocalTeamOut(BaseModel):
    id: int
    subdivision_id: int
    subdivision_code: str
    subdivision_name: str
    municipality_id: int
    name: str
    specialty: str | None = None
    max_daily_tasks: int
    open_tasks_count: int = 0
    is_active: bool


def _ensure_parsed_json(value: Any) -> Any:
    if isinstance(value, str):
        return json.loads(value)
    return value


@router.get(
    "/municipalities",
    response_model=list[MunicipalityOut],
    summary="List all active municipalities with optional center coordinates",
)
def list_municipalities(db: Session = Depends(get_db)) -> list[MunicipalityOut]:
    rows = (
        db.execute(
            text(
                """
                SELECT
                    id, code, name, district, is_active,
                    center_lat, center_lng, created_at
                FROM municipalities
                WHERE is_active = TRUE
                ORDER BY id ASC
                """
            )
        )
        .mappings()
        .all()
    )
    return [MunicipalityOut(**dict(row)) for row in rows]


@router.get(
    "/resolve-location",
    summary="Resolve live GPS coordinates to the matching Tamil Nadu municipal corporation and ward",
)
def resolve_location(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return resolve_location_jurisdiction(db=db, latitude=lat, longitude=lng, max_nearest_km=35.0)


@router.get(
    "/categories",
    response_model=list[CategoryOut],
    summary="List A-H civic categories with active subcategories (including sla_hours) and checklist templates",
)
def list_categories(db: Session = Depends(get_db)) -> list[CategoryOut]:
    category_rows = (
        db.execute(
            text(
                """
                SELECT
                    code,
                    name,
                    description,
                    name_ta,
                    description_ta,
                    duplicate_radius_meters,
                    duplicate_window_days,
                    similarity_threshold,
                    default_sla_hours,
                    requires_completion_photo,
                    requires_inspection_report,
                    requires_official_doc,
                    is_emergency_eligible,
                    COALESCE(is_emergency_default, code = 'H') AS is_emergency_default
                FROM categories
                ORDER BY code ASC
                """
            )
        )
        .mappings()
        .all()
    )

    subcategory_rows = (
        db.execute(
            text(
                """
                SELECT
                    sc.id,
                    sc.category_code,
                    sc.subcategory_code,
                    sc.name,
                    sc.name_ta,
                    sc.description_ta,
                    sc.default_severity,
                    COALESCE(sc.sla_hours, cat.default_sla_hours) AS sla_hours,
                    sc.is_active
                FROM subcategories sc
                JOIN categories cat ON cat.code = sc.category_code
                WHERE sc.is_active = TRUE
                ORDER BY
                    sc.category_code ASC,
                    (CASE WHEN sc.name ILIKE 'Other / Unlisted%' THEN 1 ELSE 0 END) ASC,
                    sc.id ASC
                """
            )
        )
        .mappings()
        .all()
    )

    template_rows = (
        db.execute(
            text(
                """
                SELECT
                    id, category_code, subcategory_id, subcategory_code,
                    schema_version, questions_json, is_active
                FROM checklist_templates
                WHERE is_active = TRUE
                ORDER BY category_code ASC, subcategory_id NULLS FIRST, id ASC
                """
            )
        )
        .mappings()
        .all()
    )

    templates_by_code: dict[str, list[ChecklistTemplateOut]] = {}
    questions_by_subcat_id: dict[int, list[dict[str, Any]]] = {}
    category_default_questions: dict[str, list[dict[str, Any]]] = {}
    for row in template_rows:
        code = row["category_code"].strip()
        parsed_q = _ensure_parsed_json(row["questions_json"])
        q_list = parsed_q if isinstance(parsed_q, list) else []
        templates_by_code.setdefault(code, []).append(
            ChecklistTemplateOut(
                id=row["id"],
                category_code=code,
                subcategory_id=row["subcategory_id"],
                subcategory_code=row.get("subcategory_code"),
                schema_version=row["schema_version"],
                questions_json=q_list,
                is_active=row["is_active"],
            )
        )
        if row["subcategory_id"] is not None:
            questions_by_subcat_id[int(row["subcategory_id"])] = q_list
        elif code not in category_default_questions:
            category_default_questions[code] = q_list

    subcats_by_code: dict[str, list[SubcategoryOut]] = {}
    for row in subcategory_rows:
        code = row["category_code"].strip()
        sub_id = int(row["id"])
        subcats_by_code.setdefault(code, []).append(
            SubcategoryOut(
                id=sub_id,
                category_code=code,
                subcategory_code=row.get("subcategory_code"),
                name=row["name"],
                name_ta=row.get("name_ta"),
                description_ta=row.get("description_ta"),
                default_severity=row["default_severity"],
                sla_hours=int(row["sla_hours"]),
                is_active=row["is_active"],
                checklist_questions=questions_by_subcat_id.get(
                    sub_id, category_default_questions.get(code, [])
                ),
            )
        )

    results: list[CategoryOut] = []
    for row in category_rows:
        code = row["code"].strip()
        results.append(
            CategoryOut(
                code=code,
                name=row["name"],
                description=row["description"],
                name_ta=row.get("name_ta"),
                description_ta=row.get("description_ta"),
                duplicate_radius_meters=row["duplicate_radius_meters"],
                duplicate_window_days=row["duplicate_window_days"],
                similarity_threshold=float(row["similarity_threshold"]),
                default_sla_hours=row["default_sla_hours"],
                requires_completion_photo=row["requires_completion_photo"],
                requires_inspection_report=row["requires_inspection_report"],
                requires_official_doc=row["requires_official_doc"],
                is_emergency_eligible=row["is_emergency_eligible"],
                is_emergency_default=bool(row.get("is_emergency_default", code == "H")),
                subcategories=subcats_by_code.get(code, []),
                checklist_templates=templates_by_code.get(code, []),
            )
        )
    return results


@router.get(
    "/wards",
    response_model=list[WardOut],
    summary="List wards with PostGIS GeoJSON boundary polygons for Leaflet rendering",
)
def list_wards(
    municipality_id: int | None = Query(default=None, gt=0),
    zone_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
) -> list[WardOut]:
    conditions = ["m.is_active = TRUE"]
    params: dict[str, Any] = {}

    if municipality_id is not None:
        conditions.append("w.municipality_id = :municipality_id")
        params["municipality_id"] = municipality_id
    if zone_id is not None:
        conditions.append("w.zone_id = :zone_id")
        params["zone_id"] = zone_id

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    w.id,
                    w.municipality_id,
                    m.code AS municipality_code,
                    m.name AS municipality_name,
                    w.zone_id,
                    z.code AS zone_code,
                    z.name AS zone_name,
                    w.ward_number,
                    w.name,
                    w.gps_buffer_meters,
                    ST_AsGeoJSON(w.boundary)::json AS boundary_geojson,
                    ST_Y(ST_Centroid(w.boundary)) AS center_lat,
                    ST_X(ST_Centroid(w.boundary)) AS center_lng
                FROM wards w
                JOIN municipalities m ON m.id = w.municipality_id
                JOIN zones z ON z.id = w.zone_id
                WHERE {where_clause}
                ORDER BY w.municipality_id ASC, w.ward_number ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    output: list[WardOut] = []
    for row in rows:
        item = dict(row)
        item["boundary_geojson"] = _ensure_parsed_json(item["boundary_geojson"])
        output.append(WardOut(**item))
    return output


@router.get(
    "/subdivisions",
    response_model=list[SubdivisionOut],
    summary="List municipal subdivisions with optional municipality, zone, or department filters",
)
def list_subdivisions(
    municipality_id: int | None = Query(default=None, gt=0),
    zone_id: int | None = Query(default=None, gt=0),
    department_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
) -> list[SubdivisionOut]:
    conditions = ["m.is_active = TRUE"]
    params: dict[str, Any] = {}

    if municipality_id is not None:
        conditions.append("s.municipality_id = :municipality_id")
        params["municipality_id"] = municipality_id
    if zone_id is not None:
        conditions.append("s.zone_id = :zone_id")
        params["zone_id"] = zone_id
    if department_id is not None:
        conditions.append("s.department_id = :department_id")
        params["department_id"] = department_id

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    s.id,
                    s.municipality_id,
                    m.code AS municipality_code,
                    m.name AS municipality_name,
                    s.zone_id,
                    z.code AS zone_code,
                    z.name AS zone_name,
                    s.department_id,
                    d.code AS department_code,
                    d.name AS department_name,
                    s.code,
                    s.name,
                    s.contact_phone
                FROM subdivisions s
                JOIN municipalities m ON m.id = s.municipality_id
                JOIN zones z ON z.id = s.zone_id
                JOIN departments d ON d.id = s.department_id
                WHERE {where_clause}
                ORDER BY s.municipality_id ASC, s.zone_id ASC, s.department_id ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    return [SubdivisionOut(**dict(row)) for row in rows]


@router.get(
    "/teams",
    response_model=list[LocalTeamOut],
    summary="List local field teams with optional municipality or subdivision filters",
)
def list_teams(
    municipality_id: int | None = Query(default=None, gt=0),
    subdivision_id: int | None = Query(default=None, gt=0),
    include_inactive: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[LocalTeamOut]:
    conditions: list[str] = ["1 = 1"]
    params: dict[str, Any] = {}

    if not include_inactive:
        conditions.append("lt.is_active = TRUE")
    if municipality_id is not None:
        conditions.append("s.municipality_id = :municipality_id")
        params["municipality_id"] = municipality_id
    if subdivision_id is not None:
        conditions.append("lt.subdivision_id = :subdivision_id")
        params["subdivision_id"] = subdivision_id

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    lt.id,
                    lt.subdivision_id,
                    s.code AS subdivision_code,
                    s.name AS subdivision_name,
                    s.municipality_id,
                    lt.name,
                    lt.specialty,
                    lt.max_daily_tasks,
                    lt.is_active
                FROM local_teams lt
                JOIN subdivisions s ON s.id = lt.subdivision_id
                WHERE {where_clause}
                ORDER BY s.municipality_id ASC, lt.subdivision_id ASC, lt.id ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    return [LocalTeamOut(**dict(row)) for row in rows]


@router.get(
    "/local-teams",
    response_model=list[LocalTeamOut],
    summary="List active local field crews strictly scoped to the logged-in user's subdivision",
)
def list_scoped_local_teams(
    subdivision_id: int | None = Query(default=None, gt=0),
    municipality_id: int | None = Query(default=None, gt=0),
    current_user: AuthenticatedUser = Depends(
        require_roles("SUBDIVISION", "LOCAL_TEAM", "MAIN_OFFICE", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> list[LocalTeamOut]:
    conditions: list[str] = ["lt.is_active = TRUE"]
    params: dict[str, Any] = {}

    if current_user.role == "SUBDIVISION":
        if current_user.subdivision_id is None:
            return []
        # Strictly lock SUBDIVISION users to their own subdivision_id
        conditions.append("lt.subdivision_id = :user_sub_id")
        params["user_sub_id"] = current_user.subdivision_id
    elif current_user.role == "LOCAL_TEAM":
        if current_user.local_team_id is None:
            return []
        conditions.append("lt.id = :user_team_id")
        params["user_team_id"] = current_user.local_team_id
    elif current_user.role == "MAIN_OFFICE":
        if current_user.municipality_id is not None:
            conditions.append("s.municipality_id = :user_muni_id")
            params["user_muni_id"] = current_user.municipality_id
        if subdivision_id is not None:
            conditions.append("lt.subdivision_id = :subdivision_id")
            params["subdivision_id"] = subdivision_id
    else:
        if municipality_id is not None:
            conditions.append("s.municipality_id = :municipality_id")
            params["municipality_id"] = municipality_id
        if subdivision_id is not None:
            conditions.append("lt.subdivision_id = :subdivision_id")
            params["subdivision_id"] = subdivision_id

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    lt.id,
                    lt.subdivision_id,
                    s.code AS subdivision_code,
                    s.name AS subdivision_name,
                    s.municipality_id,
                    lt.name,
                    lt.specialty,
                    lt.max_daily_tasks,
                    lt.is_active,
                    COUNT(c.id) FILTER (
                        WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                    ) AS open_tasks_count
                FROM local_teams lt
                JOIN subdivisions s ON s.id = lt.subdivision_id
                LEFT JOIN complaints c ON c.assigned_team_id = lt.id
                WHERE {where_clause}
                GROUP BY
                    lt.id, lt.subdivision_id, s.code, s.name,
                    s.municipality_id, lt.name, lt.specialty,
                    lt.max_daily_tasks, lt.is_active
                ORDER BY open_tasks_count ASC, lt.name ASC, lt.id ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    return [
        LocalTeamOut(
            **{
                **dict(row),
                "open_tasks_count": int(row["open_tasks_count"] or 0),
            }
        )
        for row in rows
    ]


@router.get(
    "/categories/{code}/subcategories",
    response_model=list[SubcategoryOut],
    summary="List active subcategories for a category with subcategory_code and tailored checklist_questions",
)
def list_category_subcategories(
    code: str,
    db: Session = Depends(get_db),
) -> list[SubcategoryOut]:
    normalized = code.strip().upper()
    cat_row = (
        db.execute(
            text("SELECT code, default_sla_hours FROM categories WHERE code = :code"),
            {"code": normalized},
        )
        .mappings()
        .first()
    )
    if cat_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Category '{normalized}' not found.",
        )

    sub_rows = (
        db.execute(
            text(
                """
                SELECT
                    sc.id,
                    sc.category_code,
                    sc.subcategory_code,
                    sc.name,
                    sc.name_ta,
                    sc.description_ta,
                    sc.default_severity,
                    COALESCE(sc.sla_hours, :default_sla) AS sla_hours,
                    sc.is_active
                FROM subcategories sc
                WHERE sc.category_code = :code
                  AND sc.is_active = TRUE
                ORDER BY
                    (CASE WHEN sc.name ILIKE 'Other / Unlisted%' THEN 1 ELSE 0 END) ASC,
                    sc.id ASC
                """
            ),
            {"code": normalized, "default_sla": int(cat_row["default_sla_hours"])},
        )
        .mappings()
        .all()
    )

    tmpl_rows = (
        db.execute(
            text(
                """
                SELECT subcategory_id, questions_json
                FROM checklist_templates
                WHERE category_code = :code
                  AND is_active = TRUE
                ORDER BY subcategory_id NULLS FIRST, id ASC
                """
            ),
            {"code": normalized},
        )
        .mappings()
        .all()
    )

    fallback_questions: list[dict[str, Any]] = []
    sub_questions: dict[int, list[dict[str, Any]]] = {}
    for tmpl in tmpl_rows:
        parsed = _ensure_parsed_json(tmpl["questions_json"])
        q_list = parsed if isinstance(parsed, list) else []
        if tmpl["subcategory_id"] is None and not fallback_questions:
            fallback_questions = q_list
        elif tmpl["subcategory_id"] is not None:
            sub_questions[int(tmpl["subcategory_id"])] = q_list

    return [
        SubcategoryOut(
            id=int(r["id"]),
            category_code=r["category_code"].strip(),
            subcategory_code=r.get("subcategory_code"),
            name=r["name"],
            name_ta=r.get("name_ta"),
            description_ta=r.get("description_ta"),
            default_severity=int(r["default_severity"]),
            sla_hours=int(r["sla_hours"]),
            is_active=bool(r["is_active"]),
            checklist_questions=sub_questions.get(int(r["id"]), fallback_questions),
        )
        for r in sub_rows
    ]


_EMERGENCY_CONTACT_SELECT = """
    SELECT
        ec.id,
        ec.municipality_id,
        m.code AS municipality_code,
        m.name AS municipality_name,
        ec.subdivision_id,
        s.code AS subdivision_code,
        s.name AS subdivision_name,
        COALESCE(ec.office_level, 'MAIN_OFFICE') AS office_level,
        ec.category_code,
        ec.wing_name,
        ec.contact_person,
        ec.phone_number,
        ec.notes,
        ec.is_active,
        COALESCE(ec.approval_status, 'APPROVED') AS approval_status,
        ec.submitted_by,
        ec.approved_by,
        ec.updated_by,
        ec.updated_at
    FROM emergency_contacts ec
    LEFT JOIN municipalities m ON m.id = ec.municipality_id
    LEFT JOIN subdivisions s ON s.id = ec.subdivision_id
"""


def _serialize_emergency_contact(row: Any) -> EmergencyContactOut:
    data = dict(row)
    for uuid_col in ("submitted_by", "approved_by", "updated_by"):
        if data.get(uuid_col) is not None:
            data[uuid_col] = str(data[uuid_col])
    return EmergencyContactOut(**data)


def _fetch_emergency_contact_by_id(db: Session, contact_id: int) -> EmergencyContactOut:
    row = (
        db.execute(
            text(f"{_EMERGENCY_CONTACT_SELECT} WHERE ec.id = :cid"),
            {"cid": contact_id},
        )
        .mappings()
        .one()
    )
    return _serialize_emergency_contact(row)


def _resolve_local_subdivision_for_ward(
    db: Session,
    ward_id: int | None,
    municipality_id: int | None,
    category_code: str | None,
) -> tuple[int | None, str | None]:
    """Resolve the local subdivision for a ward (preferring category match, then zone/muni)."""
    if ward_id is not None:
        params: dict[str, Any] = {"ward_id": ward_id}
        order_cat = "CASE WHEN wcr.category_code = 'H' THEN 0 ELSE 1 END"
        if category_code and category_code.strip():
            params["cat"] = category_code.strip().upper()
            order_cat = (
                "CASE WHEN wcr.category_code = :cat THEN 0 "
                "WHEN wcr.category_code = 'H' THEN 1 ELSE 2 END"
            )
        row = (
            db.execute(
                text(
                    f"""
                    SELECT s.id, s.name
                    FROM ward_category_routing wcr
                    JOIN subdivisions s ON s.id = wcr.subdivision_id
                    WHERE wcr.ward_id = :ward_id
                    ORDER BY {order_cat}, wcr.id ASC
                    LIMIT 1
                    """
                ),
                params,
            )
            .mappings()
            .first()
        )
        if row is not None:
            return int(row["id"]), str(row["name"])

        zone_sub = (
            db.execute(
                text(
                    """
                    SELECT s.id, s.name
                    FROM wards w
                    JOIN subdivisions s ON s.zone_id = w.zone_id AND s.municipality_id = w.municipality_id
                    WHERE w.id = :ward_id
                    ORDER BY s.id ASC
                    LIMIT 1
                    """
                ),
                {"ward_id": ward_id},
            )
            .mappings()
            .first()
        )
        if zone_sub is not None:
            return int(zone_sub["id"]), str(zone_sub["name"])

    if municipality_id is not None:
        muni_sub = (
            db.execute(
                text(
                    """
                    SELECT id, name
                    FROM subdivisions
                    WHERE municipality_id = :muni_id
                    ORDER BY id ASC
                    LIMIT 1
                    """
                ),
                {"muni_id": municipality_id},
            )
            .mappings()
            .first()
        )
        if muni_sub is not None:
            return int(muni_sub["id"]), str(muni_sub["name"])

    return None, None


@router.get(
    "/emergency-contacts",
    response_model=EmergencyContactsResponse,
    summary="List two-tier (Main Office + Subdivision) emergency duty contacts resolved by live GPS or municipality",
)
def list_emergency_contacts(
    municipality_id: int | None = Query(default=None, gt=0),
    subdivision_id: int | None = Query(default=None, gt=0),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    category_code: str | None = Query(default=None),
    include_inactive: bool = Query(default=False),
    include_pending: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> EmergencyContactsResponse:
    resolved_muni_id: int | None = municipality_id
    resolved_muni_name: str | None = None
    resolved_sub_id: int | None = subdivision_id
    resolved_sub_name: str | None = None
    resolved_ward_id: int | None = None

    # Resolve live citizen GPS coordinates to municipality + ward + local subdivision
    if lat is not None and lng is not None:
        loc = resolve_location_jurisdiction(db=db, latitude=lat, longitude=lng, max_nearest_km=35.0)
        if loc.get("matched") and loc.get("municipality"):
            resolved_muni_id = int(loc["municipality"]["id"])
            resolved_muni_name = str(loc["municipality"]["name"])
            if loc.get("ward") and loc["ward"].get("id") is not None:
                resolved_ward_id = int(loc["ward"]["id"])

    if resolved_sub_id is None and (resolved_ward_id is not None or resolved_muni_id is not None):
        if not include_pending:
            resolved_sub_id, resolved_sub_name = _resolve_local_subdivision_for_ward(
                db=db,
                ward_id=resolved_ward_id,
                municipality_id=resolved_muni_id,
                category_code=category_code,
            )
    elif resolved_sub_id is not None:
        sub_row = (
            db.execute(
                text("SELECT name, municipality_id FROM subdivisions WHERE id = :sid"),
                {"sid": resolved_sub_id},
            )
            .mappings()
            .first()
        )
        if sub_row is not None:
            resolved_sub_name = str(sub_row["name"])
            if resolved_muni_id is None:
                resolved_muni_id = int(sub_row["municipality_id"])

    if resolved_muni_id is not None and resolved_muni_name is None:
        m_row = (
            db.execute(
                text("SELECT name FROM municipalities WHERE id = :mid"),
                {"mid": resolved_muni_id},
            )
            .mappings()
            .first()
        )
        if m_row is not None:
            resolved_muni_name = str(m_row["name"])

    conditions: list[str] = ["1 = 1"]
    params: dict[str, Any] = {}

    if not include_pending:
        conditions.append("ec.approval_status = 'APPROVED'")
        conditions.append("ec.is_active = TRUE")
    elif not include_inactive:
        conditions.append("(ec.is_active = TRUE OR ec.approval_status = 'PENDING_APPROVAL')")

    if resolved_muni_id is not None:
        conditions.append("(ec.municipality_id = :muni_id OR ec.municipality_id IS NULL)")
        params["muni_id"] = resolved_muni_id

    normalized_cat = category_code.strip().upper() if category_code and category_code.strip() else None
    order_cat_clause = "ec.category_code NULLS FIRST"
    if normalized_cat:
        params["category_code"] = normalized_cat
        order_cat_clause = (
            "CASE WHEN UPPER(ec.category_code) = :category_code THEN 0 "
            "WHEN ec.category_code IS NULL THEN 1 ELSE 2 END"
        )

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                {_EMERGENCY_CONTACT_SELECT}
                WHERE {where_clause}
                ORDER BY
                    CASE ec.approval_status
                        WHEN 'PENDING_APPROVAL' THEN 0
                        WHEN 'APPROVED' THEN 1
                        ELSE 2
                    END ASC,
                    CASE WHEN ec.municipality_id IS NOT NULL THEN 0 ELSE 1 END ASC,
                    {order_cat_clause},
                    ec.id ASC
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    all_serialized = [_serialize_emergency_contact(r) for r in rows]

    main_office_contacts = [c for c in all_serialized if c.office_level == "MAIN_OFFICE"]
    all_sub_contacts = [c for c in all_serialized if c.office_level == "SUBDIVISION"]

    if include_pending:
        # Officer view: scope subdivision rows if a specific subdivision_id was requested
        if subdivision_id is not None:
            subdivision_contacts = [
                c for c in all_sub_contacts if c.subdivision_id == subdivision_id
            ]
        else:
            subdivision_contacts = all_sub_contacts
    else:
        # Citizen live view: match the citizen's local subdivision first, falling back to corporation's approved subdivision contacts
        if resolved_sub_id is not None:
            exact_sub = [c for c in all_sub_contacts if c.subdivision_id == resolved_sub_id]
            subdivision_contacts = exact_sub if exact_sub else all_sub_contacts
        else:
            subdivision_contacts = all_sub_contacts

    # Pin dedicated Main Office primary desk first for citizen clarity
    main_office_contacts.sort(
        key=lambda c: (
            0 if "main office" in c.wing_name.lower() else 1,
            0 if normalized_cat and c.category_code == normalized_cat else (1 if c.category_code is None else 2),
            c.id,
        )
    )

    return EmergencyContactsResponse(
        main_office_contacts=main_office_contacts,
        subdivision_contacts=subdivision_contacts,
        contacts=[*main_office_contacts, *subdivision_contacts],
        resolved_municipality_id=resolved_muni_id,
        resolved_municipality_name=resolved_muni_name,
        resolved_subdivision_id=resolved_sub_id,
        resolved_subdivision_name=resolved_sub_name,
    )


@router.post(
    "/emergency-contacts",
    response_model=EmergencyContactOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a Main Office (auto-approved) or Subdivision (pending Main Office approval) emergency contact",
)
def create_emergency_contact(
    payload: EmergencyContactCreate,
    current_user: AuthenticatedUser = Depends(
        require_roles("MAIN_OFFICE", "SUBDIVISION", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> EmergencyContactOut:
    target_muni = payload.municipality_id
    target_sub = payload.subdivision_id

    if current_user.role == "SUBDIVISION":
        office_level: Literal["MAIN_OFFICE", "SUBDIVISION"] = "SUBDIVISION"
        approval_status: Literal["PENDING_APPROVAL", "APPROVED"] = "PENDING_APPROVAL"
        target_muni = current_user.municipality_id
        target_sub = current_user.subdivision_id
        if target_sub is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Your account is not linked to a subdivision office.",
            )
        approved_by = None
    else:
        if current_user.role != "SYSTEM_ADMIN":
            if target_muni is None:
                target_muni = current_user.municipality_id
            elif current_user.municipality_id is not None and target_muni != current_user.municipality_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Officers can only manage emergency contacts for their own municipality.",
                )
        office_level = payload.office_level or ("SUBDIVISION" if target_sub is not None else "MAIN_OFFICE")
        if office_level == "MAIN_OFFICE":
            target_sub = None
        approval_status = "APPROVED"
        approved_by = current_user.id

    try:
        inserted = (
            db.execute(
                text(
                    """
                    INSERT INTO emergency_contacts (
                        municipality_id, subdivision_id, office_level, category_code,
                        wing_name, contact_person, phone_number, notes, is_active,
                        approval_status, submitted_by, approved_by, updated_by, updated_at
                    )
                    VALUES (
                        :municipality_id, :subdivision_id, :office_level, :category_code,
                        :wing_name, :contact_person, :phone_number, :notes, :is_active,
                        :approval_status, :submitted_by, :approved_by, :updated_by, now()
                    )
                    RETURNING id
                    """
                ),
                {
                    "municipality_id": target_muni,
                    "subdivision_id": target_sub,
                    "office_level": office_level,
                    "category_code": payload.category_code,
                    "wing_name": payload.wing_name,
                    "contact_person": (payload.contact_person or "").strip() or None,
                    "phone_number": payload.phone_number,
                    "notes": (payload.notes or "").strip() or None,
                    "is_active": payload.is_active,
                    "approval_status": approval_status,
                    "submitted_by": current_user.id,
                    "approved_by": approved_by,
                    "updated_by": current_user.id,
                },
            )
            .mappings()
            .one()
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An emergency contact for '{payload.wing_name}' already exists at this office level. Edit the existing entry instead.",
        )

    return _fetch_emergency_contact_by_id(db, int(inserted["id"]))


@router.put(
    "/emergency-contacts/{contact_id}",
    response_model=EmergencyContactOut,
    summary="Update an emergency contact (Subdivision edits require Main Office re-approval)",
)
def update_emergency_contact(
    contact_id: int,
    payload: EmergencyContactUpdate,
    current_user: AuthenticatedUser = Depends(
        require_roles("MAIN_OFFICE", "SUBDIVISION", "SYSTEM_ADMIN")
    ),
    db: Session = Depends(get_db),
) -> EmergencyContactOut:
    existing = (
        db.execute(
            text("SELECT * FROM emergency_contacts WHERE id = :cid"),
            {"cid": contact_id},
        )
        .mappings()
        .first()
    )
    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency contact not found.",
        )

    existing_level = str(existing.get("office_level") or "MAIN_OFFICE")
    if current_user.role == "SUBDIVISION":
        if existing_level != "SUBDIVISION" or existing.get("subdivision_id") != current_user.subdivision_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Subdivision officers can only edit emergency contacts belonging to their own subdivision.",
            )
    elif (
        current_user.role != "SYSTEM_ADMIN"
        and current_user.municipality_id is not None
        and existing["municipality_id"] is not None
        and existing["municipality_id"] != current_user.municipality_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Officers can only edit emergency contacts in their own municipality.",
        )

    updates = payload.model_dump(exclude_unset=True)
    next_wing = (updates.get("wing_name") or existing["wing_name"]).strip()
    next_phone = (updates.get("phone_number") or existing["phone_number"]).strip()
    next_cat = updates["category_code"] if "category_code" in updates else existing["category_code"]
    next_person = (
        ((updates["contact_person"] or "").strip() or None)
        if "contact_person" in updates
        else existing["contact_person"]
    )
    next_notes = (
        ((updates["notes"] or "").strip() or None)
        if "notes" in updates
        else existing["notes"]
    )
    next_active = (
        bool(updates["is_active"]) if "is_active" in updates else bool(existing["is_active"])
    )

    if current_user.role == "SUBDIVISION":
        next_level = "SUBDIVISION"
        next_sub_id = current_user.subdivision_id
        next_approval = "PENDING_APPROVAL"
        next_submitted_by = current_user.id
        next_approved_by = None
    else:
        next_level = updates.get("office_level") or existing_level
        next_sub_id = (
            None
            if next_level == "MAIN_OFFICE"
            else (updates["subdivision_id"] if "subdivision_id" in updates else existing.get("subdivision_id"))
        )
        next_approval = "APPROVED"
        next_submitted_by = existing.get("submitted_by") or current_user.id
        next_approved_by = current_user.id

    try:
        db.execute(
            text(
                """
                UPDATE emergency_contacts
                SET office_level = :office_level,
                    subdivision_id = :subdivision_id,
                    category_code = :category_code,
                    wing_name = :wing_name,
                    contact_person = :contact_person,
                    phone_number = :phone_number,
                    notes = :notes,
                    is_active = :is_active,
                    approval_status = :approval_status,
                    submitted_by = :submitted_by,
                    approved_by = :approved_by,
                    updated_by = :updated_by,
                    updated_at = now()
                WHERE id = :cid
                """
            ),
            {
                "office_level": next_level,
                "subdivision_id": next_sub_id,
                "category_code": next_cat,
                "wing_name": next_wing,
                "contact_person": next_person,
                "phone_number": next_phone,
                "notes": next_notes,
                "is_active": next_active,
                "approval_status": next_approval,
                "submitted_by": next_submitted_by,
                "approved_by": next_approved_by,
                "updated_by": current_user.id,
                "cid": contact_id,
            },
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Another emergency contact named '{next_wing}' already exists at this office level.",
        )

    return _fetch_emergency_contact_by_id(db, contact_id)


@router.post(
    "/emergency-contacts/{contact_id}/approve",
    response_model=EmergencyContactOut,
    summary="Approve or reject a Subdivision-submitted emergency contact (Main Office / System Admin)",
)
def approve_emergency_contact(
    contact_id: int,
    payload: EmergencyContactApprovalRequest | None = Body(default=None),
    current_user: AuthenticatedUser = Depends(require_roles("MAIN_OFFICE", "SYSTEM_ADMIN")),
    db: Session = Depends(get_db),
) -> EmergencyContactOut:
    existing = (
        db.execute(
            text("SELECT * FROM emergency_contacts WHERE id = :cid"),
            {"cid": contact_id},
        )
        .mappings()
        .first()
    )
    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Emergency contact not found.",
        )

    if (
        current_user.role != "SYSTEM_ADMIN"
        and current_user.municipality_id is not None
        and existing["municipality_id"] is not None
        and existing["municipality_id"] != current_user.municipality_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Officers can only review emergency contacts in their own municipality.",
        )

    decision = payload.action if payload is not None else "APPROVED"
    next_notes = (
        ((payload.notes or "").strip() or existing["notes"])
        if payload is not None and payload.notes is not None
        else existing["notes"]
    )

    db.execute(
        text(
            """
            UPDATE emergency_contacts
            SET approval_status = :decision,
                is_active = :is_active,
                approved_by = :approved_by,
                notes = :notes,
                updated_by = :updated_by,
                updated_at = now()
            WHERE id = :cid
            """
        ),
        {
            "decision": decision,
            "is_active": decision == "APPROVED",
            "approved_by": current_user.id,
            "notes": next_notes,
            "updated_by": current_user.id,
            "cid": contact_id,
        },
    )
    db.commit()

    return _fetch_emergency_contact_by_id(db, contact_id)
