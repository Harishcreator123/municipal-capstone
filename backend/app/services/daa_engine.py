"""Decision & Allocation Algorithm (DAA) Engine for Multi-Portal Municipal Routing System.

Provides three core algorithmic services backed by PostgreSQL + PostGIS:
1. spatial_route_complaint: PostGIS containment + GPS-buffer fallback + ward routing + least-loaded team.
2. calculate_priority: Transparent 0-100 multi-factor priority score & URGENT/MEDIUM/LOW band.
3. find_duplicate_candidates: Hybrid PostGIS spatial proximity + text similarity deduplication.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from difflib import SequenceMatcher
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

# Base severity points per A-H category (0-100 scale contribution)
CATEGORY_BASE_SEVERITY: dict[str, float] = {
    "A": 35.0,  # Water Supply & Drainage
    "B": 28.0,  # Solid Waste & Sanitation
    "C": 32.0,  # Roads & Streetlights
    "D": 34.0,  # Public Health & Sanitation
    "E": 18.0,  # Parks & Public Spaces
    "F": 30.0,  # Urban Planning & Building Regulation
    "G": 20.0,  # Civic Administrative Services
    "H": 45.0,  # Fire Services & Emergency Rescue
}

# Primary urgent keywords specified for civic triage
URGENT_KEYWORDS: tuple[str, ...] = (
    "burst",
    "open manhole",
    "live wire",
    "fire",
    "sewage overflow",
    "hospital",
    "school",
)

# Secondary safety-critical phrases adding moderate urgency
SECONDARY_URGENT_KEYWORDS: tuple[str, ...] = (
    "exposed cable",
    "short circuit",
    "sinkhole",
    "cave-in",
    "collapse",
    "contaminated",
    "dengue",
    "gas leak",
    "electrocution",
    "flooding",
)

FIRE_SAFETY_TERMS: tuple[str, ...] = (
    "fire",
    "fire safety",
    "fire hazard",
    "hydrant",
    "smoke",
    "flammable",
)

EMERGENCY_CHECKLIST_FLAGS: frozenset[str] = frozenset(
    {
        "active_flooding",
        "contamination_suspected",
        "hazardous_or_carcass",
        "live_electrical_hazard",
        "illness_cluster_reported",
        "structural_collapse_risk",
        "fire_safety_hazard",
        "active_flames_or_smoke",
        "people_trapped_or_at_risk",
    }
)

RISK_CHECKLIST_FLAGS: dict[str, float] = {
    "near_sensitive_zone": 10.0,
    "blocking_traffic": 6.0,
    "accident_risk": 10.0,
    "stagnant_water_present": 8.0,
    "child_safety_hazard": 10.0,
    "tree_blocking_path": 6.0,
    "work_currently_ongoing": 8.0,
    "valve_shutoff_needed": 10.0,
    "urgent_statutory_need": 8.0,
}

STOPWORDS: frozenset[str] = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "been", "by", "for", "from",
        "has", "have", "in", "is", "it", "its", "near", "of", "on", "or",
        "our", "road", "street", "that", "the", "their", "there", "this",
        "to", "was", "were", "with",
    }
)

TOKEN_RE = re.compile(r"[a-z0-9]+")


def _find_nearest_city_primary_ward(
    db: Session,
    latitude: float,
    longitude: float,
    max_distance_meters: float = 35000.0,
) -> dict[str, Any] | None:
    """Find the nearest active municipality within max_distance_meters (default 35 km) and its primary ward."""
    nearest_muni = (
        db.execute(
            text(
                """
                SELECT
                    m.id AS municipality_id,
                    m.code AS municipality_code,
                    m.name AS municipality_name,
                    m.district,
                    m.center_lat,
                    m.center_lng,
                    ST_Distance(
                        COALESCE(
                            m.center_point,
                            ST_SetSRID(ST_MakePoint(m.center_lng, m.center_lat), 4326)
                        )::geography,
                        ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                    ) AS distance_meters
                FROM municipalities m
                WHERE m.is_active = TRUE
                  AND (m.center_point IS NOT NULL OR (m.center_lat IS NOT NULL AND m.center_lng IS NOT NULL))
                  AND ST_DWithin(
                      COALESCE(
                          m.center_point,
                          ST_SetSRID(ST_MakePoint(m.center_lng, m.center_lat), 4326)
                      )::geography,
                      ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                      :max_dist
                  )
                ORDER BY distance_meters ASC, m.id ASC
                LIMIT 1
                """
            ),
            {"lat": latitude, "lon": longitude, "max_dist": max_distance_meters},
        )
        .mappings()
        .first()
    )
    if nearest_muni is None:
        return None

    primary_ward = (
        db.execute(
            text(
                """
                SELECT
                    w.id AS ward_id,
                    w.ward_number,
                    w.name AS ward_name,
                    w.zone_id,
                    z.code AS zone_code,
                    z.name AS zone_name
                FROM wards w
                JOIN zones z ON z.id = w.zone_id
                WHERE w.municipality_id = :muni_id
                ORDER BY w.ward_number ASC, w.id ASC
                LIMIT 1
                """
            ),
            {"muni_id": nearest_muni["municipality_id"]},
        )
        .mappings()
        .first()
    )

    return {
        "municipality_id": nearest_muni["municipality_id"],
        "municipality_code": nearest_muni["municipality_code"],
        "municipality_name": nearest_muni["municipality_name"],
        "district": nearest_muni["district"],
        "center_lat": nearest_muni["center_lat"],
        "center_lng": nearest_muni["center_lng"],
        "ward_id": primary_ward["ward_id"] if primary_ward else None,
        "ward_number": primary_ward["ward_number"] if primary_ward else None,
        "ward_name": primary_ward["ward_name"] if primary_ward else None,
        "zone_id": primary_ward["zone_id"] if primary_ward else None,
        "zone_code": primary_ward["zone_code"] if primary_ward else None,
        "zone_name": primary_ward["zone_name"] if primary_ward else None,
        "distance_meters": float(nearest_muni["distance_meters"]),
    }


def resolve_location_jurisdiction(
    db: Session,
    latitude: float,
    longitude: float,
    max_nearest_km: float = 35.0,
) -> dict[str, Any]:
    """Resolve exact ward polygon or nearest Tamil Nadu municipality within 35 km for live GPS."""
    exact_row = (
        db.execute(
            text(
                """
                SELECT
                    w.id AS ward_id,
                    w.ward_number,
                    w.name AS ward_name,
                    w.municipality_id,
                    m.code AS municipality_code,
                    m.name AS municipality_name,
                    m.district,
                    m.center_lat,
                    m.center_lng,
                    w.zone_id,
                    z.code AS zone_code,
                    z.name AS zone_name,
                    0.0::double precision AS distance_meters
                FROM wards w
                JOIN municipalities m ON m.id = w.municipality_id
                JOIN zones z ON z.id = w.zone_id
                WHERE m.is_active = TRUE
                  AND ST_Contains(
                      w.boundary,
                      ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
                  )
                ORDER BY w.id ASC
                LIMIT 1
                """
            ),
            {"lat": latitude, "lon": longitude},
        )
        .mappings()
        .first()
    )

    if exact_row is None:
        exact_row = (
            db.execute(
                text(
                    """
                    SELECT
                        w.id AS ward_id,
                        w.ward_number,
                        w.name AS ward_name,
                        w.municipality_id,
                        m.code AS municipality_code,
                        m.name AS municipality_name,
                        m.district,
                        m.center_lat,
                        m.center_lng,
                        w.zone_id,
                        z.code AS zone_code,
                        z.name AS zone_name,
                        ST_Distance(
                            w.boundary::geography,
                            ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                        ) AS distance_meters
                    FROM wards w
                    JOIN municipalities m ON m.id = w.municipality_id
                    JOIN zones z ON z.id = w.zone_id
                    WHERE m.is_active = TRUE
                      AND ST_DWithin(
                          w.boundary::geography,
                          ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                          w.gps_buffer_meters
                      )
                    ORDER BY distance_meters ASC, w.id ASC
                    LIMIT 1
                    """
                ),
                {"lat": latitude, "lon": longitude},
            )
            .mappings()
            .first()
        )

    if exact_row is not None:
        r = dict(exact_row)
        return {
            "matched": True,
            "source": "WARD_POLYGON",
            "distance_meters": round(float(r["distance_meters"]), 2),
            "municipality": {
                "id": r["municipality_id"],
                "code": r["municipality_code"],
                "name": r["municipality_name"],
                "district": r["district"],
                "center_lat": r["center_lat"],
                "center_lng": r["center_lng"],
            },
            "ward": {
                "id": r["ward_id"],
                "ward_number": r["ward_number"],
                "name": r["ward_name"],
                "zone_id": r["zone_id"],
                "zone_code": r["zone_code"],
                "zone_name": r["zone_name"],
            },
        }

    nearest = _find_nearest_city_primary_ward(
        db=db,
        latitude=latitude,
        longitude=longitude,
        max_distance_meters=max_nearest_km * 1000.0,
    )
    if nearest is not None:
        return {
            "matched": True,
            "source": "NEAREST_CITY",
            "distance_meters": round(float(nearest["distance_meters"]), 2),
            "municipality": {
                "id": nearest["municipality_id"],
                "code": nearest["municipality_code"],
                "name": nearest["municipality_name"],
                "district": nearest["district"],
                "center_lat": nearest["center_lat"],
                "center_lng": nearest["center_lng"],
            },
            "ward": (
                {
                    "id": nearest["ward_id"],
                    "ward_number": nearest["ward_number"],
                    "name": nearest["ward_name"],
                    "zone_id": nearest["zone_id"],
                    "zone_code": nearest["zone_code"],
                    "zone_name": nearest["zone_name"],
                }
                if nearest["ward_id"] is not None
                else None
            ),
        }

    return {
        "matched": False,
        "source": "OUTSIDE_SERVICE_AREA",
        "distance_meters": None,
        "municipality": None,
        "ward": None,
    }


def spatial_route_complaint(
    db: Session,
    latitude: float | None,
    longitude: float | None,
    category_code: str,
    fallback_ward_id: int | None = None,
    fallback_municipality_id: int | None = None,
) -> dict[str, Any]:
    """Resolve municipality, zone, ward, department, subdivision, and least-loaded local team.

    Uses PostGIS ST_Contains(w.boundary, pt) first, falling back to
    ST_DWithin(w.boundary::geography, pt::geography, w.gps_buffer_meters) ordered by distance.
    """
    normalized_cat = category_code.strip().upper()
    ward_row: dict[str, Any] | None = None
    routing_method = "UNROUTED"

    if latitude is not None and longitude is not None:
        exact_row = (
            db.execute(
                text(
                    """
                    SELECT
                        w.id AS ward_id,
                        w.ward_number,
                        w.name AS ward_name,
                        w.municipality_id,
                        m.code AS municipality_code,
                        m.name AS municipality_name,
                        w.zone_id,
                        z.code AS zone_code,
                        z.name AS zone_name,
                        0.0::double precision AS distance_meters
                    FROM wards w
                    JOIN municipalities m ON m.id = w.municipality_id
                    JOIN zones z ON z.id = w.zone_id
                    WHERE m.is_active = TRUE
                      AND ST_Contains(
                          w.boundary,
                          ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
                      )
                    ORDER BY w.id ASC
                    LIMIT 1
                    """
                ),
                {"lat": latitude, "lon": longitude},
            )
            .mappings()
            .first()
        )

        if exact_row is not None:
            ward_row = dict(exact_row)
            routing_method = "EXACT_CONTAINMENT"
        else:
            buffer_row = (
                db.execute(
                    text(
                        """
                        SELECT
                            w.id AS ward_id,
                            w.ward_number,
                            w.name AS ward_name,
                            w.municipality_id,
                            m.code AS municipality_code,
                            m.name AS municipality_name,
                            w.zone_id,
                            z.code AS zone_code,
                            z.name AS zone_name,
                            ST_Distance(
                                w.boundary::geography,
                                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                            ) AS distance_meters
                        FROM wards w
                        JOIN municipalities m ON m.id = w.municipality_id
                        JOIN zones z ON z.id = w.zone_id
                        WHERE m.is_active = TRUE
                          AND ST_DWithin(
                              w.boundary::geography,
                              ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                              w.gps_buffer_meters
                          )
                        ORDER BY distance_meters ASC, w.id ASC
                        LIMIT 1
                        """
                    ),
                    {"lat": latitude, "lon": longitude},
                )
                .mappings()
                .first()
            )
            if buffer_row is not None:
                ward_row = dict(buffer_row)
                routing_method = "GPS_BUFFER_FALLBACK"
            else:
                nearest_row = _find_nearest_city_primary_ward(
                    db=db,
                    latitude=latitude,
                    longitude=longitude,
                    max_distance_meters=35000.0,
                )
                if nearest_row is not None:
                    ward_row = nearest_row
                    routing_method = "NEAREST_CITY_FALLBACK"

    if ward_row is None and fallback_ward_id is not None:
        explicit_row = (
            db.execute(
                text(
                    """
                    SELECT
                        w.id AS ward_id,
                        w.ward_number,
                        w.name AS ward_name,
                        w.municipality_id,
                        m.code AS municipality_code,
                        m.name AS municipality_name,
                        w.zone_id,
                        z.code AS zone_code,
                        z.name AS zone_name,
                        NULL::double precision AS distance_meters
                    FROM wards w
                    JOIN municipalities m ON m.id = w.municipality_id
                    JOIN zones z ON z.id = w.zone_id
                    WHERE w.id = :ward_id
                      AND m.is_active = TRUE
                    LIMIT 1
                    """
                ),
                {"ward_id": fallback_ward_id},
            )
            .mappings()
            .first()
        )
        if explicit_row is not None:
            ward_row = dict(explicit_row)
            routing_method = "EXPLICIT_WARD"

    result: dict[str, Any] = {
        "routing_method": routing_method,
        "distance_meters": (
            round(float(ward_row["distance_meters"]), 2)
            if ward_row and ward_row.get("distance_meters") is not None
            else None
        ),
        "municipality_id": ward_row["municipality_id"] if ward_row else fallback_municipality_id,
        "municipality_code": ward_row["municipality_code"] if ward_row else None,
        "municipality_name": ward_row["municipality_name"] if ward_row else None,
        "zone_id": ward_row["zone_id"] if ward_row else None,
        "zone_code": ward_row["zone_code"] if ward_row else None,
        "zone_name": ward_row["zone_name"] if ward_row else None,
        "ward_id": ward_row["ward_id"] if ward_row else None,
        "ward_number": ward_row["ward_number"] if ward_row else None,
        "ward_name": ward_row["ward_name"] if ward_row else None,
        "department_id": None,
        "department_code": None,
        "department_name": None,
        "subdivision_id": None,
        "subdivision_code": None,
        "subdivision_name": None,
        "recommended_team_id": None,
        "recommended_team_name": None,
        "recommended_team_open_load": None,
    }

    if result["municipality_id"] is not None and result["municipality_code"] is None:
        muni_row = (
            db.execute(
                text("SELECT code, name FROM municipalities WHERE id = :mid"),
                {"mid": result["municipality_id"]},
            )
            .mappings()
            .first()
        )
        if muni_row is not None:
            result["municipality_code"] = muni_row["code"]
            result["municipality_name"] = muni_row["name"]

    if result["ward_id"] is not None:
        routing_row = (
            db.execute(
                text(
                    """
                    SELECT
                        r.department_id,
                        d.code AS department_code,
                        d.name AS department_name,
                        r.subdivision_id,
                        s.code AS subdivision_code,
                        s.name AS subdivision_name
                    FROM ward_category_routing r
                    JOIN departments d ON d.id = r.department_id
                    JOIN subdivisions s ON s.id = r.subdivision_id
                    WHERE r.ward_id = :ward_id
                      AND r.category_code = :category_code
                    LIMIT 1
                    """
                ),
                {"ward_id": result["ward_id"], "category_code": normalized_cat},
            )
            .mappings()
            .first()
        )
        if routing_row is not None:
            result["department_id"] = routing_row["department_id"]
            result["department_code"] = routing_row["department_code"]
            result["department_name"] = routing_row["department_name"]
            result["subdivision_id"] = routing_row["subdivision_id"]
            result["subdivision_code"] = routing_row["subdivision_code"]
            result["subdivision_name"] = routing_row["subdivision_name"]

    if result["subdivision_id"] is not None:
        team_row = (
            db.execute(
                text(
                    """
                    SELECT
                        lt.id AS team_id,
                        lt.name AS team_name,
                        COUNT(c.id) FILTER (
                            WHERE c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                        ) AS open_complaints
                    FROM local_teams lt
                    LEFT JOIN complaints c ON c.assigned_team_id = lt.id
                    WHERE lt.subdivision_id = :subdivision_id
                      AND lt.is_active = TRUE
                    GROUP BY lt.id, lt.name, lt.max_daily_tasks
                    ORDER BY open_complaints ASC, lt.max_daily_tasks DESC, lt.id ASC
                    LIMIT 1
                    """
                ),
                {"subdivision_id": result["subdivision_id"]},
            )
            .mappings()
            .first()
        )
        if team_row is not None:
            result["recommended_team_id"] = team_row["team_id"]
            result["recommended_team_name"] = team_row["team_name"]
            result["recommended_team_open_load"] = int(team_row["open_complaints"])

    return result


DEFAULT_CATEGORY_SEVERITY: dict[str, int] = {
    "A": 4,
    "B": 3,
    "C": 3,
    "D": 4,
    "E": 2,
    "F": 3,
    "G": 2,
    "H": 5,
}

PROXIMITY_EXPOSURE_TERMS: tuple[str, ...] = (
    "school",
    "hospital",
    "clinic",
    "market",
    "bus stand",
    "bus stop",
    "arterial",
    "main road",
    "petrol",
    "crowded",
    "junction",
)


def _is_yes_answer(value: Any) -> bool:
    if isinstance(value, bool):
        return value is True
    if isinstance(value, str):
        return value.strip().lower() in ("yes", "true", "1")
    return False


def calculate_priority(
    category_row: Mapping[str, Any],
    is_emergency: bool,
    description: str,
    checklist_responses: Mapping[str, Any] | None,
    duplicate_count: int = 0,
    subcategory_severity: int | None = None,
    checklist_questions: list[Mapping[str, Any]] | None = None,
    is_sos_mode: bool = False,
) -> tuple[float, str, dict[str, Any]]:
    """Calculate transparent 0-100 priority score, priority band, and explainable breakdown.

    Formula:
      - Base = severity * 15
      - +25 per "Yes" (True) on an isEmergencyTrigger checklist answer
      - +10 proximity / high-exposure bonus (school, hospital, arterial road, large impact)
      - Auto-escalate to CRITICAL FAST-TRACK (URGENT) whenever:
        total >= 85, category_code == 'H', severity >= 5, is_sos_mode == True, or is_emergency == True.
      - When is_sos_mode == True: priority_score = max(score, 98.0).
    """
    code = str(category_row.get("code", "G")).strip().upper()
    checklist = dict(checklist_responses or {})
    desc_lower = (description or "").lower()
    is_fire_service = code == "H"

    # 1. Severity base score (Base = severity * 15)
    effective_severity = (
        max(1, min(5, int(subcategory_severity)))
        if subcategory_severity is not None
        else DEFAULT_CATEGORY_SEVERITY.get(code, 2)
    )
    base_score = float(effective_severity * 15)

    # 2. Emergency-trigger checklist questions (+25 per "Yes")
    trigger_keys: set[str] = set(EMERGENCY_CHECKLIST_FLAGS)
    if checklist_questions:
        for q in checklist_questions:
            q_id = str(q.get("id") or q.get("key") or "").strip()
            if q_id and (q.get("isEmergencyTrigger") is True or q.get("emergency_trigger") is True):
                trigger_keys.add(q_id)

    emergency_trigger_hits: list[str] = []
    for k, v in checklist.items():
        if _is_yes_answer(v) and k in trigger_keys:
            emergency_trigger_hits.append(k)
    emergency_trigger_score = float(len(emergency_trigger_hits) * 25)

    # 3. Proximity / high-exposure bonus (+10)
    matched_primary = [kw for kw in URGENT_KEYWORDS if kw in desc_lower]
    matched_secondary = [
        kw for kw in SECONDARY_URGENT_KEYWORDS if kw in desc_lower and kw not in matched_primary
    ]
    matched_proximity = [term for term in PROXIMITY_EXPOSURE_TERMS if term in desc_lower]

    checklist_exposure = (
        _is_yes_answer(checklist.get("near_sensitive_zone"))
        or _is_yes_answer(checklist.get("high_footfall"))
        or _is_yes_answer(checklist.get("safety_hotspot"))
        or _is_yes_answer(checklist.get("near_water_or_school"))
        or _is_yes_answer(checklist.get("accident_risk"))
        or _is_yes_answer(checklist.get("child_safety_hazard"))
        or _is_yes_answer(checklist.get("stagnant_water_present"))
        or _is_yes_answer(checklist.get("blocking_traffic"))
        or _is_yes_answer(checklist.get("valve_shutoff_needed"))
        or "50+" in str(checklist.get("affected_households", ""))
        or "arterial" in str(checklist.get("road_type", "")).lower()
        or "main" in str(checklist.get("road_type", "")).lower()
        or "hospital" in str(checklist.get("premise_type", "")).lower()
        or "school" in str(checklist.get("premise_type", "")).lower()
    )
    proximity_bonus = 10.0 if (matched_proximity or checklist_exposure) else 0.0

    # Non-trigger checklist & keyword supplementary signals
    checklist_factors = list(emergency_trigger_hits)
    for flag in RISK_CHECKLIST_FLAGS:
        if _is_yes_answer(checklist.get(flag)) and flag not in checklist_factors:
            checklist_factors.append(flag)

    keyword_score = min(len(matched_primary) * 5.0 + len(matched_secondary) * 3.0, 15.0)
    score_without_dups = (
        base_score
        + emergency_trigger_score
        + proximity_bonus
        + keyword_score
    )

    safe_dups = max(0, int(duplicate_count))
    raw_duplicate_boost = min(safe_dups * 4.0, 10.0)
    is_inherently_urgent = bool(
        is_sos_mode
        or is_fire_service
        or effective_severity >= 5
        or is_emergency
        or score_without_dups >= 75.0
    )
    if is_inherently_urgent:
        duplicate_boost = raw_duplicate_boost
        duplicate_boost_capped = safe_dups * 4.0 > 10.0
    else:
        # Cap duplicate boost so duplicate count alone never pushes a routine ticket into URGENT (>= 75)
        max_non_urgent_boost = max(0.0, 74.0 - score_without_dups)
        duplicate_boost = min(raw_duplicate_boost, max_non_urgent_boost)
        duplicate_boost_capped = (safe_dups * 4.0) > duplicate_boost

    pre_override_score = round(score_without_dups + duplicate_boost, 2)
    raw_score = pre_override_score

    # 4. Auto-escalation to CRITICAL FAST-TRACK (URGENT)
    emergency_override = False
    emergency_reason: str | None = None
    fast_track_tier = "STANDARD"
    floor_target = 0.0

    if is_sos_mode:
        emergency_override = True
        fast_track_tier = "CRITICAL FAST-TRACK"
        emergency_reason = "1-Tap Emergency SOS Mode dispatched — immediate officer callback required"
        floor_target = 98.0
        raw_score = max(raw_score, floor_target)
    elif is_fire_service:
        emergency_override = True
        fast_track_tier = "CRITICAL FAST-TRACK"
        emergency_reason = "Category H Fire Services & Emergency Rescue fast-track triggered"
        floor_target = 95.0
        raw_score = max(raw_score, floor_target)
    elif effective_severity >= 5:
        emergency_override = True
        fast_track_tier = "CRITICAL FAST-TRACK"
        emergency_reason = "Critical Severity 5/5 subcategory auto-escalated to CRITICAL FAST-TRACK"
        floor_target = 90.0
        raw_score = max(raw_score, floor_target)
    elif score_without_dups >= 85.0:
        emergency_override = True
        fast_track_tier = "CRITICAL FAST-TRACK"
        emergency_reason = "Composite priority score >= 85 auto-escalated to CRITICAL FAST-TRACK"
    elif is_emergency:
        emergency_override = True
        fast_track_tier = "CRITICAL FAST-TRACK"
        emergency_reason = "Explicit Civic Emergency flag set at intake"
        floor_target = 90.0
        raw_score = max(raw_score, floor_target)

    final_score = round(max(0.0, min(100.0, raw_score)), 2)
    emergency_floor_boost = round(max(0.0, final_score - min(100.0, pre_override_score)), 2)
    pre_cap_total = round(pre_override_score + emergency_floor_boost, 2)
    capped_at_100 = pre_cap_total > 100.0

    if final_score >= 75.0 or emergency_override:
        priority_band = "URGENT"
    elif final_score >= 40.0:
        priority_band = "MEDIUM"
    else:
        priority_band = "LOW"

    priority_reason: dict[str, Any] = {
        "category_code": code,
        "is_fire_service": is_fire_service,
        "is_sos_mode": is_sos_mode,
        "fast_track_tier": fast_track_tier,
        "subcategory_severity": effective_severity,
        "category_base_score": round(base_score, 2),
        "emergency_trigger_score": round(emergency_trigger_score, 2),
        "emergency_trigger_hits": emergency_trigger_hits,
        "proximity_exposure_bonus": round(proximity_bonus, 2),
        "keyword_score": round(keyword_score, 2),
        "matched_keywords": matched_primary + matched_secondary,
        "checklist_score": round(emergency_trigger_score + proximity_bonus, 2),
        "checklist_factors": checklist_factors,
        "duplicate_count": safe_dups,
        "duplicate_boost": round(duplicate_boost, 2),
        "duplicate_boost_capped": duplicate_boost_capped,
        "emergency_floor_boost": emergency_floor_boost,
        "emergency_override": emergency_override,
        "emergency_reason": emergency_reason,
        "pre_cap_total": pre_cap_total,
        "capped_at_100": capped_at_100,
        "final_score": final_score,
        "priority_band": priority_band,
    }
    return final_score, priority_band, priority_reason


def normalize_priority_reason(
    raw_reason: Mapping[str, Any] | None,
    *,
    priority_score: float,
    category_code: str,
    subcategory_severity: int | None = None,
    is_emergency: bool = False,
    checklist_responses: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Normalize legacy/seeded and modern priority_reason dicts so UI cards sum cleanly to priority_score."""
    reason: dict[str, Any] = dict(raw_reason or {})
    code = str(reason.get("category_code") or category_code or "G").strip().upper()
    score_val = round(float(priority_score or 0.0), 2)

    # 1. Severity Base (handle legacy seeded `base_severity` vs modern `category_base_score`)
    base_val = reason.get("category_base_score")
    if base_val is None and reason.get("base_severity") is not None:
        base_val = float(reason["base_severity"])
    elif base_val is None:
        eff_sev = (
            max(1, min(5, int(subcategory_severity)))
            if subcategory_severity is not None
            else DEFAULT_CATEGORY_SEVERITY.get(code, 2)
        )
        base_val = float(eff_sev * 15)
    else:
        base_val = float(base_val)

    # 2. Emergency Triggers & Proximity / Risk
    has_modern_split = (
        "emergency_trigger_score" in reason or "proximity_exposure_bonus" in reason
    )
    if has_modern_split:
        emerg_trig = float(reason.get("emergency_trigger_score") or 0.0)
        prox_bonus = float(reason.get("proximity_exposure_bonus") or 0.0)
    else:
        # Legacy seeded tickets stored combined `checklist_score` without separate split
        emerg_trig = 0.0
        prox_bonus = float(reason.get("checklist_score") or 0.0)

    keyword_val = float(reason.get("keyword_score") or 0.0)
    dup_boost = float(reason.get("duplicate_boost") or 0.0)

    # 3. Urgent Floor / Emergency Boost
    if reason.get("emergency_floor_boost") is not None:
        emerg_floor = float(reason["emergency_floor_boost"])
    elif reason.get("emergency_boost") is not None:
        emerg_floor = float(reason["emergency_boost"])
    else:
        component_sum = round(base_val + emerg_trig + prox_bonus + keyword_val + dup_boost, 2)
        if score_val > component_sum and (is_emergency or reason.get("emergency_override")):
            emerg_floor = round(score_val - component_sum, 2)
        else:
            emerg_floor = 0.0

    # If a legacy/partial row still has a positive remainder attributable to proximity/checklist risk
    subtotal = round(base_val + emerg_trig + prox_bonus + keyword_val + dup_boost + emerg_floor, 2)
    if prox_bonus == 0.0 and subtotal < score_val:
        checklist = dict(checklist_responses or {})
        if _is_yes_answer(checklist.get("near_sensitive_zone")) or _is_yes_answer(
            checklist.get("accident_risk")
        ):
            prox_bonus = round(min(10.0, score_val - subtotal), 2)
            subtotal = round(subtotal + prox_bonus, 2)

    pre_cap_total = round(float(reason.get("pre_cap_total") or subtotal), 2)
    capped_at_100 = bool(reason.get("capped_at_100") or (pre_cap_total > 100.0 and score_val == 100.0))

    reason["category_code"] = code
    reason["category_base_score"] = round(base_val, 2)
    reason["emergency_trigger_score"] = round(emerg_trig, 2)
    reason["proximity_exposure_bonus"] = round(prox_bonus, 2)
    reason["keyword_score"] = round(keyword_val, 2)
    reason["duplicate_boost"] = round(dup_boost, 2)
    reason["duplicate_boost_capped"] = bool(reason.get("duplicate_boost_capped", False))
    reason["emergency_floor_boost"] = round(emerg_floor, 2)
    reason["pre_cap_total"] = pre_cap_total
    reason["capped_at_100"] = capped_at_100
    reason["final_score"] = score_val
    return reason


def _tokenize(text_value: str) -> set[str]:
    return {
        tok
        for tok in TOKEN_RE.findall((text_value or "").lower())
        if len(tok) > 1 and tok not in STOPWORDS
    }


def _compute_text_similarity(
    title_a: str,
    desc_a: str,
    title_b: str,
    desc_b: str,
) -> tuple[float, float, float]:
    combined_a = f"{title_a or ''} {desc_a or ''}".strip().lower()
    combined_b = f"{title_b or ''} {desc_b or ''}".strip().lower()

    tokens_a = _tokenize(combined_a)
    tokens_b = _tokenize(combined_b)
    if tokens_a and tokens_b:
        token_jaccard = len(tokens_a & tokens_b) / float(len(tokens_a | tokens_b))
    else:
        token_jaccard = 0.0

    title_ratio = SequenceMatcher(
        None,
        (title_a or "").strip().lower(),
        (title_b or "").strip().lower(),
    ).ratio()
    body_ratio = SequenceMatcher(None, combined_a, combined_b).ratio()
    sequence_ratio = 0.5 * title_ratio + 0.5 * body_ratio

    text_score = min(1.0, max(0.0, 0.60 * token_jaccard + 0.40 * sequence_ratio))
    return round(text_score, 4), round(token_jaccard, 4), round(sequence_ratio, 4)


def find_duplicate_candidates(
    db: Session,
    complaint_id: UUID | str,
    category_code: str,
    latitude: float | None,
    longitude: float | None,
    title: str,
    description: str,
    radius_meters: int,
    window_days: int,
    threshold: float,
) -> list[dict[str, Any]]:
    """Find potential duplicate open complaints and persist SUGGESTED links in complaint_links."""
    normalized_cat = category_code.strip().upper()
    complaint_uuid = UUID(str(complaint_id))
    safe_radius = max(0, int(radius_meters))
    safe_window = max(1, int(window_days))
    safe_threshold = float(threshold)

    has_coords = latitude is not None and longitude is not None
    if has_coords:
        candidate_rows = (
            db.execute(
                text(
                    """
                    SELECT
                        id,
                        ticket_no,
                        title,
                        description,
                        status,
                        created_at,
                        ST_Distance(
                            location_point::geography,
                            ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                        ) AS distance_meters
                    FROM complaints
                    WHERE id <> :complaint_id
                      AND category_code = :category_code
                      AND status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                      AND created_at >= now() - make_interval(days => :window_days)
                      AND location_point IS NOT NULL
                      AND ST_DWithin(
                          location_point::geography,
                          ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                          :radius_meters
                      )
                    ORDER BY distance_meters ASC, created_at ASC
                    LIMIT 25
                    """
                ),
                {
                    "complaint_id": complaint_uuid,
                    "category_code": normalized_cat,
                    "window_days": safe_window,
                    "lat": latitude,
                    "lon": longitude,
                    "radius_meters": safe_radius,
                },
            )
            .mappings()
            .all()
        )
    else:
        candidate_rows = (
            db.execute(
                text(
                    """
                    SELECT
                        id,
                        ticket_no,
                        title,
                        description,
                        status,
                        created_at,
                        NULL::double precision AS distance_meters
                    FROM complaints
                    WHERE id <> :complaint_id
                      AND category_code = :category_code
                      AND status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                      AND created_at >= now() - make_interval(days => :window_days)
                    ORDER BY created_at DESC
                    LIMIT 40
                    """
                ),
                {
                    "complaint_id": complaint_uuid,
                    "category_code": normalized_cat,
                    "window_days": safe_window,
                },
            )
            .mappings()
            .all()
        )

    matches: list[dict[str, Any]] = []
    for cand in candidate_rows:
        text_score, token_jaccard, seq_ratio = _compute_text_similarity(
            title,
            description,
            cand["title"],
            cand["description"],
        )

        dist = cand["distance_meters"]
        if dist is not None and safe_radius > 0:
            spatial_score = max(0.0, 1.0 - (float(dist) / float(safe_radius)))
            combined_score = round(0.45 * spatial_score + 0.55 * text_score, 3)
        elif dist is not None:
            spatial_score = 1.0 if float(dist) == 0.0 else 0.0
            combined_score = round(0.45 * spatial_score + 0.55 * text_score, 3)
        else:
            spatial_score = None
            combined_score = round(text_score, 3)

        if combined_score < safe_threshold:
            continue

        breakdown: dict[str, Any] = {
            "distance_meters": round(float(dist), 2) if dist is not None else None,
            "radius_meters": safe_radius,
            "spatial_score": round(spatial_score, 4) if spatial_score is not None else None,
            "text_score": text_score,
            "token_jaccard": token_jaccard,
            "sequence_ratio": seq_ratio,
            "threshold": safe_threshold,
            "combined_score": combined_score,
        }

        inserted = (
            db.execute(
                text(
                    """
                    INSERT INTO complaint_links (
                        primary_complaint_id,
                        linked_complaint_id,
                        link_type,
                        similarity_score,
                        score_breakdown,
                        status
                    )
                    VALUES (
                        :primary_id,
                        :linked_id,
                        'DUPLICATE',
                        :similarity_score,
                        CAST(:score_breakdown AS jsonb),
                        'SUGGESTED'
                    )
                    ON CONFLICT (primary_complaint_id, linked_complaint_id) DO NOTHING
                    RETURNING id
                    """
                ),
                {
                    "primary_id": cand["id"],
                    "linked_id": complaint_uuid,
                    "similarity_score": combined_score,
                    "score_breakdown": json.dumps(breakdown),
                },
            )
            .mappings()
            .first()
        )

        matches.append(
            {
                "link_id": str(inserted["id"]) if inserted else None,
                "primary_complaint_id": str(cand["id"]),
                "primary_ticket_no": cand["ticket_no"],
                "primary_title": cand["title"],
                "linked_complaint_id": str(complaint_uuid),
                "similarity_score": combined_score,
                "score_breakdown": breakdown,
                "status": "SUGGESTED",
            }
        )

    matches.sort(key=lambda item: item["similarity_score"], reverse=True)
    return matches


def scan_nearby_duplicates_for_complaint(
    db: Session,
    *,
    complaint_id: UUID | str,
    municipality_id: int | None,
    category_code: str,
    subcategory_id: int | None,
    latitude: float | None,
    longitude: float | None,
    title: str,
    description: str,
    radius_meters: float = 100.0,
    window_days: int = 14,
) -> list[dict[str, Any]]:
    """Read-only PostGIS duplicate scan for officer review (never auto-merges).

    Filters strictly to:
      - same municipality (when municipality_id is known),
      - open statuses only (excludes CLOSED, CANCELLED, DUPLICATE_LINKED),
      - within `radius_meters` (default 100 m) using PostGIS ST_DWithin when GPS exists,
      - matching category_code (scoring an explicit bonus when subcategory_id matches),
      - within `window_days`.
    """
    complaint_uuid = UUID(str(complaint_id))
    normalized_cat = category_code.strip().upper()
    safe_radius = max(10.0, float(radius_meters))
    safe_window = max(1, int(window_days))
    has_coords = latitude is not None and longitude is not None

    conditions = [
        "c.id <> :complaint_id",
        "c.category_code = :category_code",
        "c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')",
        "c.created_at >= now() - make_interval(days => :window_days)",
    ]
    params: dict[str, Any] = {
        "complaint_id": complaint_uuid,
        "category_code": normalized_cat,
        "window_days": safe_window,
    }

    if municipality_id is not None:
        conditions.append("c.municipality_id = :municipality_id")
        params["municipality_id"] = municipality_id

    if has_coords:
        conditions.append("c.location_point IS NOT NULL")
        conditions.append(
            "ST_DWithin("
            "c.location_point::geography, "
            "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, "
            ":radius_meters"
            ")"
        )
        params["lat"] = latitude
        params["lon"] = longitude
        params["radius_meters"] = safe_radius
        distance_expr = (
            "ST_Distance("
            "c.location_point::geography, "
            "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography"
            ") AS distance_meters"
        )
        order_by = "distance_meters ASC, c.created_at DESC"
    else:
        distance_expr = "NULL::double precision AS distance_meters"
        order_by = "c.created_at DESC"

    where_clause = " AND ".join(conditions)
    rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.title,
                    c.description,
                    c.status,
                    c.priority_band,
                    c.priority_score,
                    c.subcategory_id,
                    sc.name AS subcategory_name,
                    c.landmark,
                    c.created_at,
                    {distance_expr},
                    existing_link.id AS existing_link_id,
                    existing_link.status AS existing_link_status
                FROM complaints c
                LEFT JOIN subcategories sc ON sc.id = c.subcategory_id
                LEFT JOIN complaint_links existing_link
                    ON (
                        (existing_link.primary_complaint_id = :complaint_id AND existing_link.linked_complaint_id = c.id)
                        OR (existing_link.primary_complaint_id = c.id AND existing_link.linked_complaint_id = :complaint_id)
                    )
                WHERE {where_clause}
                ORDER BY {order_by}
                LIMIT 20
                """
            ),
            params,
        )
        .mappings()
        .all()
    )

    candidates: list[dict[str, Any]] = []
    for cand in rows:
        if cand["existing_link_status"] in ("CONFIRMED", "DISMISSED"):
            continue
        text_score, token_jaccard, seq_ratio = _compute_text_similarity(
            title,
            description,
            cand["title"],
            cand["description"],
        )
        subcat_match = bool(
            subcategory_id is not None
            and cand["subcategory_id"] is not None
            and int(cand["subcategory_id"]) == int(subcategory_id)
        )
        dist = cand["distance_meters"]
        if dist is not None and safe_radius > 0:
            spatial_score = max(0.0, 1.0 - (float(dist) / float(safe_radius)))
            combined = 0.45 * spatial_score + 0.45 * text_score + (0.10 if subcat_match else 0.0)
        else:
            spatial_score = None
            combined = 0.85 * text_score + (0.15 if subcat_match else 0.0)
        combined_score = round(min(1.0, max(0.0, combined)), 3)

        candidates.append(
            {
                "complaint_id": str(cand["id"]),
                "ticket_no": cand["ticket_no"],
                "title": cand["title"],
                "status": cand["status"],
                "priority_band": cand["priority_band"],
                "priority_score": float(cand["priority_score"] or 0.0),
                "subcategory_id": cand["subcategory_id"],
                "subcategory_name": cand["subcategory_name"],
                "subcategory_match": subcat_match,
                "landmark": cand["landmark"],
                "created_at": cand["created_at"].isoformat() if cand["created_at"] else None,
                "distance_meters": round(float(dist), 1) if dist is not None else None,
                "similarity_score": combined_score,
                "score_breakdown": {
                    "distance_meters": round(float(dist), 2) if dist is not None else None,
                    "radius_meters": safe_radius,
                    "spatial_score": round(spatial_score, 4) if spatial_score is not None else None,
                    "text_score": text_score,
                    "token_jaccard": token_jaccard,
                    "sequence_ratio": seq_ratio,
                    "subcategory_match": subcat_match,
                    "combined_score": combined_score,
                },
                "existing_link_id": str(cand["existing_link_id"]) if cand["existing_link_id"] else None,
                "existing_link_status": cand["existing_link_status"],
            }
        )

    candidates.sort(
        key=lambda item: (
            item["similarity_score"],
            -(item["distance_meters"] if item["distance_meters"] is not None else 99999.0),
        ),
        reverse=True,
    )
    return candidates
