"""Derived role-scoped in-app notification feed & jurisdiction scope metadata.

Read-only endpoint (`GET /api/notifications/summary`) synthesizing notifications
directly from existing operational tables (`complaints`, `complaint_messages`,
`status_history`, `assignment_history`, `verification_reports`, and
`emergency_contacts`) with strict RBAC and municipality/subdivision/team isolation.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.routers.complaints import _table_exists, _table_has_column
from app.security import AuthenticatedUser, get_current_user

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])

FRIENDLY_STATUS_LABELS: dict[str, str] = {
    "SUBMITTED": "Submitted",
    "UNDER_REVIEW": "Under Review",
    "ASSIGNED": "Assigned to Office",
    "REASSIGNED": "Reassigned",
    "ACCEPTED": "Accepted by Field Office",
    "IN_PROGRESS": "Work In Progress",
    "BLOCKED": "On Hold / Blocked",
    "PENDING_VERIFICATION": "Work Done — Office Check",
    "RETURNED_FOR_REWORK": "Sent Back for Rework",
    "VERIFIED": "Office Approved",
    "AWAITING_CITIZEN_CONFIRMATION": "Awaiting Citizen Review",
    "CLOSED": "Closed",
    "REOPENED": "Reopened by Citizen",
    "CANCELLED": "Cancelled",
    "DUPLICATE_LINKED": "Linked as Duplicate",
}


def _iso(dt: Any) -> str:
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    if dt is None:
        return datetime.now(timezone.utc).isoformat()
    return str(dt)


def _clip(value: str | None, max_len: int = 160) -> str:
    cleaned = " ".join((value or "").split()).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return f"{cleaned[: max_len - 1].rstrip()}…"


def _load_scope_metadata(db: Session, current_user: AuthenticatedUser) -> dict[str, Any]:
    """Resolve readable municipality, subdivision, and local team names for the current user."""
    muni_row = None
    if current_user.municipality_id is not None:
        muni_row = (
            db.execute(
                text("SELECT id, code, name, district FROM municipalities WHERE id = :mid"),
                {"mid": current_user.municipality_id},
            )
            .mappings()
            .first()
        )

    sub_row = None
    if current_user.subdivision_id is not None:
        sub_row = (
            db.execute(
                text(
                    """
                    SELECT s.id, s.code, s.name, m.id AS muni_id, m.code AS muni_code, m.name AS muni_name
                    FROM subdivisions s
                    JOIN municipalities m ON m.id = s.municipality_id
                    WHERE s.id = :sid
                    """
                ),
                {"sid": current_user.subdivision_id},
            )
            .mappings()
            .first()
        )

    team_row = None
    if current_user.local_team_id is not None:
        team_row = (
            db.execute(
                text(
                    """
                    SELECT lt.id, lt.name, lt.specialty, s.id AS sub_id, s.code AS sub_code, s.name AS sub_name,
                           m.id AS muni_id, m.code AS muni_code, m.name AS muni_name
                    FROM local_teams lt
                    JOIN subdivisions s ON s.id = lt.subdivision_id
                    JOIN municipalities m ON m.id = s.municipality_id
                    WHERE lt.id = :tid
                    """
                ),
                {"tid": current_user.local_team_id},
            )
            .mappings()
            .first()
        )

    muni_id = (
        (muni_row["id"] if muni_row else None)
        or (sub_row["muni_id"] if sub_row else None)
        or (team_row["muni_id"] if team_row else None)
    )
    muni_code = (
        (muni_row["code"] if muni_row else None)
        or (sub_row["muni_code"] if sub_row else None)
        or (team_row["muni_code"] if team_row else None)
    )
    muni_name = (
        (muni_row["name"] if muni_row else None)
        or (sub_row["muni_name"] if sub_row else None)
        or (team_row["muni_name"] if team_row else None)
    )
    sub_id = (sub_row["id"] if sub_row else None) or (team_row["sub_id"] if team_row else None)
    sub_code = (sub_row["code"] if sub_row else None) or (team_row["sub_code"] if team_row else None)
    sub_name = (sub_row["name"] if sub_row else None) or (team_row["sub_name"] if team_row else None)
    team_id = team_row["id"] if team_row else current_user.local_team_id
    team_name = team_row["name"] if team_row else None

    if current_user.role == "SYSTEM_ADMIN":
        scope_label = "Statewide (All Corporations)"
    elif current_user.role == "MAIN_OFFICE":
        scope_label = (
            f"{muni_name} ({muni_code})" if muni_name and muni_code else (muni_name or "Assigned Corporation")
        )
    elif current_user.role == "SUBDIVISION":
        parts = [p for p in (muni_code, sub_name) if p]
        scope_label = " • ".join(parts) if parts else f"Subdivision #{current_user.subdivision_id or '—'}"
    elif current_user.role == "LOCAL_TEAM":
        parts = [p for p in (muni_code, sub_name, team_name) if p]
        scope_label = " • ".join(parts) if parts else f"Local Team #{current_user.local_team_id or '—'}"
    else:
        scope_label = (
            f"{muni_name} ({muni_code})" if muni_name and muni_code else "Statewide Citizen Portal"
        )

    return {
        "role": current_user.role,
        "is_statewide": current_user.role == "SYSTEM_ADMIN",
        "municipality_id": muni_id,
        "municipality_code": muni_code,
        "municipality_name": muni_name,
        "subdivision_id": sub_id,
        "subdivision_code": sub_code,
        "subdivision_name": sub_name,
        "local_team_id": team_id,
        "local_team_name": team_name,
        "scope_label": scope_label,
    }


def _build_citizen_notifications(
    db: Session,
    current_user: AuthenticatedUser,
    limit: int,
) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    items: list[dict[str, Any]] = []
    complaint_hints: dict[str, dict[str, Any]] = {}

    def _touch_hint(
        cid: str,
        *,
        created_at: str,
        event_type: str,
        is_info_request: bool = False,
        preview: str | None = None,
    ) -> None:
        entry = complaint_hints.setdefault(
            cid,
            {
                "has_info_request": False,
                "latest_info_request_at": None,
                "latest_info_request_preview": None,
                "latest_update_at": None,
                "latest_event_type": None,
            },
        )
        if entry["latest_update_at"] is None or created_at > entry["latest_update_at"]:
            entry["latest_update_at"] = created_at
            entry["latest_event_type"] = event_type
        if is_info_request:
            entry["has_info_request"] = True
            if (
                entry["latest_info_request_at"] is None
                or created_at > entry["latest_info_request_at"]
            ):
                entry["latest_info_request_at"] = created_at
                entry["latest_info_request_preview"] = preview

    # 1. Citizen-visible official updates & info requests in complaint_messages
    if _table_exists(db, "complaint_messages"):
        msg_rows = (
            db.execute(
                text(
                    """
                    SELECT
                        cm.id,
                        cm.complaint_id,
                        c.ticket_no,
                        c.title AS complaint_title,
                        cm.message_type,
                        cm.body,
                        cm.sender_role,
                        u.full_name AS actor_name,
                        cm.created_at
                    FROM complaint_messages cm
                    JOIN complaints c ON c.id = cm.complaint_id
                    LEFT JOIN users u ON u.id = cm.sender_id
                    WHERE c.citizen_id = :uid
                      AND cm.visible_to_citizen = TRUE
                      AND (cm.sender_id IS NULL OR cm.sender_id <> :uid)
                    ORDER BY cm.created_at DESC
                    LIMIT :lim
                    """
                ),
                {"uid": current_user.id, "lim": limit},
            )
            .mappings()
            .all()
        )
        for row in msg_rows:
            is_info = row["message_type"] == "INFO_REQUEST"
            ev_type = "INFORMATION_REQUESTED" if is_info else "OFFICIAL_UPDATE"
            created_iso = _iso(row["created_at"])
            cid_str = str(row["complaint_id"])
            preview_txt = _clip(row["body"])
            items.append(
                {
                    "event_id": f"msg:{row['id']}",
                    "complaint_id": cid_str,
                    "ticket_no": row["ticket_no"],
                    "event_type": ev_type,
                    "severity": "action" if is_info else "info",
                    "title": (
                        f"Information Requested — {row['ticket_no']}"
                        if is_info
                        else f"Official Update — {row['ticket_no']}"
                    ),
                    "preview": preview_txt,
                    "actor_name": row["actor_name"] or "Municipal Office",
                    "action_path": f"/complaints/{cid_str}",
                    "created_at": created_iso,
                }
            )
            _touch_hint(
                cid_str,
                created_at=created_iso,
                event_type=ev_type,
                is_info_request=is_info,
                preview=preview_txt,
            )

    # 2. Staff status changes on citizen's complaints
    status_rows = (
        db.execute(
            text(
                """
                SELECT
                    sh.id,
                    sh.complaint_id,
                    c.ticket_no,
                    c.title AS complaint_title,
                    sh.from_status,
                    sh.to_status,
                    sh.reason,
                    sh.changed_role,
                    u.full_name AS actor_name,
                    sh.created_at
                FROM status_history sh
                JOIN complaints c ON c.id = sh.complaint_id
                LEFT JOIN users u ON u.id = sh.changed_by
                WHERE c.citizen_id = :uid
                  AND COALESCE(sh.changed_role, '') <> 'CITIZEN'
                  AND (sh.changed_by IS NULL OR sh.changed_by <> :uid)
                ORDER BY sh.created_at DESC
                LIMIT :lim
                """
            ),
            {"uid": current_user.id, "lim": limit},
        )
        .mappings()
        .all()
    )
    confirm_seen_cids: set[str] = set()
    for row in status_rows:
        to_st = str(row["to_status"] or "")
        friendly = FRIENDLY_STATUS_LABELS.get(to_st, to_st.replace("_", " ").title())
        is_confirm = to_st in ("AWAITING_CITIZEN_CONFIRMATION", "VERIFIED")
        ev_type = "AWAITING_CITIZEN_CONFIRMATION" if is_confirm else "STATUS_UPDATE"
        cid_str = str(row["complaint_id"])
        if is_confirm:
            confirm_seen_cids.add(cid_str)
        created_iso = _iso(row["created_at"])
        preview_txt = _clip(row["reason"] or row["complaint_title"])
        items.append(
            {
                "event_id": f"st:{row['id']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": ev_type,
                "severity": "action" if is_confirm else "info",
                "title": (
                    f"Confirm Resolution — {row['ticket_no']}"
                    if is_confirm
                    else f"{friendly} — {row['ticket_no']}"
                ),
                "preview": preview_txt,
                "actor_name": row["actor_name"] or "Municipal Officer",
                "action_path": f"/complaints/{cid_str}",
                "created_at": created_iso,
            }
        )
        _touch_hint(cid_str, created_at=created_iso, event_type=ev_type)

    # 3. Ensure active AWAITING_CITIZEN_CONFIRMATION / VERIFIED complaints always appear
    awaiting_rows = (
        db.execute(
            text(
                """
                SELECT id, ticket_no, title, status, updated_at
                FROM complaints
                WHERE citizen_id = :uid
                  AND status IN ('AWAITING_CITIZEN_CONFIRMATION', 'VERIFIED')
                ORDER BY updated_at DESC
                LIMIT 10
                """
            ),
            {"uid": current_user.id},
        )
        .mappings()
        .all()
    )
    for row in awaiting_rows:
        cid_str = str(row["id"])
        if cid_str in confirm_seen_cids:
            continue
        created_iso = _iso(row["updated_at"])
        items.append(
            {
                "event_id": f"confirm:{cid_str}:{row['status']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "AWAITING_CITIZEN_CONFIRMATION",
                "severity": "action",
                "title": f"Confirm Resolution — {row['ticket_no']}",
                "preview": _clip(f"Work approved by office. Please confirm & rate: {row['title']}"),
                "actor_name": "Main Office",
                "action_path": f"/complaints/{cid_str}",
                "created_at": created_iso,
            }
        )
        _touch_hint(cid_str, created_at=created_iso, event_type="AWAITING_CITIZEN_CONFIRMATION")

    return items, complaint_hints


def _build_main_office_notifications(
    db: Session,
    current_user: AuthenticatedUser,
    limit: int,
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    params: dict[str, Any] = {"lim": max(10, limit // 2)}

    if current_user.role == "MAIN_OFFICE" and current_user.municipality_id is not None:
        muni_clause = "(c.municipality_id = :muni_id OR c.municipality_id IS NULL)"
        ec_muni_clause = "(ec.municipality_id = :muni_id OR ec.municipality_id IS NULL)"
        params["muni_id"] = current_user.municipality_id
    else:
        muni_clause = "1 = 1"
        ec_muni_clause = "1 = 1"

    has_sos_col = _table_has_column(db, "complaints", "is_sos_mode")
    has_blocker_col = _table_has_column(db, "complaints", "blocker_reason")
    sos_select = "COALESCE(c.is_sos_mode, FALSE) AS is_sos_mode" if has_sos_col else "FALSE AS is_sos_mode"
    blocker_select = "c.blocker_reason" if has_blocker_col else "NULL::text AS blocker_reason"

    # 1. Recent SUBMITTED complaints (highlighting SOS / Emergency)
    submitted_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.title,
                    c.priority_band,
                    c.is_emergency,
                    {sos_select},
                    u.full_name AS citizen_name,
                    m.code AS muni_code,
                    c.created_at
                FROM complaints c
                LEFT JOIN users u ON u.id = c.citizen_id
                LEFT JOIN municipalities m ON m.id = c.municipality_id
                WHERE {muni_clause}
                  AND c.status IN ('SUBMITTED', 'UNDER_REVIEW')
                ORDER BY c.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in submitted_rows:
        cid_str = str(row["id"])
        is_sos = bool(row["is_sos_mode"])
        is_urgent = is_sos or bool(row["is_emergency"]) or row["priority_band"] in ("URGENT", "CRITICAL")
        items.append(
            {
                "event_id": f"new:{cid_str}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "SOS_SUBMITTED" if is_sos else "NEW_COMPLAINT",
                "severity": "urgent" if is_urgent else "info",
                "title": (
                    f"SOS Emergency — {row['ticket_no']}"
                    if is_sos
                    else f"New Report — {row['ticket_no']}"
                ),
                "preview": _clip(row["title"]),
                "actor_name": row["citizen_name"] or "Citizen",
                "action_path": f"/complaints/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    # 2. PENDING_VERIFICATION submissions awaiting Level-1 Office Check
    ver_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    vr.id,
                    vr.complaint_id,
                    c.ticket_no,
                    c.title AS complaint_title,
                    vr.work_summary,
                    u.full_name AS actor_name,
                    vr.created_at
                FROM verification_reports vr
                JOIN complaints c ON c.id = vr.complaint_id
                LEFT JOIN users u ON u.id = vr.submitted_by
                WHERE {muni_clause}
                  AND vr.verification_status = 'PENDING'
                  AND c.status = 'PENDING_VERIFICATION'
                ORDER BY vr.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in ver_rows:
        cid_str = str(row["complaint_id"])
        items.append(
            {
                "event_id": f"ver:{row['id']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "PENDING_VERIFICATION",
                "severity": "action",
                "title": f"Office Check Needed — {row['ticket_no']}",
                "preview": _clip(row["work_summary"] or row["complaint_title"]),
                "actor_name": row["actor_name"] or "Subdivision Officer",
                "action_path": f"/complaints/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    # 3. Active BLOCKED field hold alerts
    blocked_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.title,
                    {blocker_select},
                    s.name AS subdivision_name,
                    (
                        SELECT sh.reason
                        FROM status_history sh
                        WHERE sh.complaint_id = c.id AND sh.to_status = 'BLOCKED'
                        ORDER BY sh.created_at DESC
                        LIMIT 1
                    ) AS fallback_reason,
                    c.updated_at
                FROM complaints c
                LEFT JOIN subdivisions s ON s.id = c.subdivision_id
                WHERE {muni_clause}
                  AND c.status = 'BLOCKED'
                ORDER BY c.updated_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in blocked_rows:
        cid_str = str(row["id"])
        hold_reason = row["blocker_reason"] or row["fallback_reason"] or row["title"]
        items.append(
            {
                "event_id": f"blocked:{cid_str}:{_iso(row['updated_at'])[:19]}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "FIELD_HOLD",
                "severity": "urgent",
                "title": f"Field Hold Alert — {row['ticket_no']}",
                "preview": _clip(hold_reason),
                "actor_name": row["subdivision_name"] or "Field Crew",
                "action_path": f"/complaints/{cid_str}",
                "created_at": _iso(row["updated_at"]),
            }
        )

    # 4. Citizen reopens (REOPENED in status_history)
    reopen_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    sh.id,
                    sh.complaint_id,
                    c.ticket_no,
                    c.title AS complaint_title,
                    sh.reason,
                    u.full_name AS actor_name,
                    sh.created_at
                FROM status_history sh
                JOIN complaints c ON c.id = sh.complaint_id
                LEFT JOIN users u ON u.id = sh.changed_by
                WHERE {muni_clause}
                  AND sh.to_status = 'REOPENED'
                ORDER BY sh.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in reopen_rows:
        cid_str = str(row["complaint_id"])
        items.append(
            {
                "event_id": f"reopen:{row['id']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "CITIZEN_REOPENED",
                "severity": "urgent",
                "title": f"Reopened by Citizen — {row['ticket_no']}",
                "preview": _clip(row["reason"] or row["complaint_title"]),
                "actor_name": row["actor_name"] or "Citizen",
                "action_path": f"/complaints/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    # 5. Citizen replies in complaint_messages (if any exist)
    if _table_exists(db, "complaint_messages"):
        reply_rows = (
            db.execute(
                text(
                    f"""
                    SELECT
                        cm.id,
                        cm.complaint_id,
                        c.ticket_no,
                        cm.body,
                        u.full_name AS actor_name,
                        cm.created_at
                    FROM complaint_messages cm
                    JOIN complaints c ON c.id = cm.complaint_id
                    LEFT JOIN users u ON u.id = cm.sender_id
                    WHERE {muni_clause}
                      AND cm.sender_role = 'CITIZEN'
                    ORDER BY cm.created_at DESC
                    LIMIT :lim
                    """
                ),
                params,
            )
            .mappings()
            .all()
        )
        for row in reply_rows:
            cid_str = str(row["complaint_id"])
            items.append(
                {
                    "event_id": f"creply:{row['id']}",
                    "complaint_id": cid_str,
                    "ticket_no": row["ticket_no"],
                    "event_type": "CITIZEN_REPLY",
                    "severity": "action",
                    "title": f"Citizen Reply — {row['ticket_no']}",
                    "preview": _clip(row["body"]),
                    "actor_name": row["actor_name"] or "Citizen",
                    "action_path": f"/complaints/{cid_str}",
                    "created_at": _iso(row["created_at"]),
                }
            )

    # 6. Pending Tier-2 Emergency Contact approvals
    if _table_exists(db, "emergency_contacts") and _table_has_column(
        db, "emergency_contacts", "approval_status"
    ):
        ec_rows = (
            db.execute(
                text(
                    f"""
                    SELECT
                        ec.id,
                        ec.wing_name,
                        ec.phone_number,
                        s.name AS subdivision_name,
                        m.code AS muni_code,
                        ec.updated_at
                    FROM emergency_contacts ec
                    LEFT JOIN subdivisions s ON s.id = ec.subdivision_id
                    LEFT JOIN municipalities m ON m.id = ec.municipality_id
                    WHERE {ec_muni_clause}
                      AND ec.approval_status = 'PENDING_APPROVAL'
                    ORDER BY ec.updated_at DESC
                    LIMIT 10
                    """
                ),
                params,
            )
            .mappings()
            .all()
        )
        for row in ec_rows:
            items.append(
                {
                    "event_id": f"ec:{row['id']}",
                    "complaint_id": None,
                    "ticket_no": row["muni_code"] or "SOS",
                    "event_type": "EMERGENCY_CONTACT_APPROVAL",
                    "severity": "action",
                    "title": f"Emergency Line Approval — {row['wing_name']}",
                    "preview": _clip(
                        f"{row['subdivision_name'] or 'Subdivision'} submitted {row['phone_number']} for Main Office sign-off."
                    ),
                    "actor_name": row["subdivision_name"] or "Subdivision Officer",
                    "action_path": "/?open_contacts=1",
                    "created_at": _iso(row["updated_at"]),
                }
            )

    return items


def _build_subdivision_notifications(
    db: Session,
    current_user: AuthenticatedUser,
    limit: int,
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    params: dict[str, Any] = {"lim": max(10, limit // 2)}

    if current_user.role == "LOCAL_TEAM":
        if current_user.local_team_id is None:
            return []
        c_scope = "c.assigned_team_id = :team_id"
        ah_scope = "ah.local_team_id = :team_id"
        params["team_id"] = current_user.local_team_id
    else:
        if current_user.subdivision_id is None:
            return []
        c_scope = "c.subdivision_id = :sub_id"
        ah_scope = "ah.subdivision_id = :sub_id"
        params["sub_id"] = current_user.subdivision_id

    has_action_type = _table_has_column(db, "assignment_history", "action_type")
    action_sel = "COALESCE(ah.action_type, 'ASSIGNED') AS action_type" if has_action_type else "'ASSIGNED' AS action_type"
    has_sos_col = _table_has_column(db, "complaints", "is_sos_mode")

    # 1. Newly assigned / reassigned work orders
    assign_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    ah.id,
                    ah.complaint_id,
                    c.ticket_no,
                    c.title AS complaint_title,
                    {action_sel},
                    ah.reason,
                    lt.name AS team_name,
                    u.full_name AS actor_name,
                    ah.created_at
                FROM assignment_history ah
                JOIN complaints c ON c.id = ah.complaint_id
                LEFT JOIN local_teams lt ON lt.id = ah.local_team_id
                LEFT JOIN users u ON u.id = ah.assigned_by
                WHERE {ah_scope}
                  AND c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                ORDER BY ah.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in assign_rows:
        cid_str = str(row["complaint_id"])
        is_reassign = row["action_type"] == "REASSIGNED"
        items.append(
            {
                "event_id": f"assign:{row['id']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "WORK_ORDER_REASSIGNED" if is_reassign else "WORK_ORDER_ASSIGNED",
                "severity": "info",
                "title": (
                    f"Assignment Updated — {row['ticket_no']}"
                    if is_reassign
                    else f"New Work Order — {row['ticket_no']}"
                ),
                "preview": _clip(
                    row["reason"]
                    or (f"{row['complaint_title']} ({row['team_name']})" if row["team_name"] else row["complaint_title"])
                ),
                "actor_name": row["actor_name"] or "Dispatch Officer",
                "action_path": f"/tasks/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    # 2. RETURNED_FOR_REWORK alerts
    rework_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    sh.id,
                    sh.complaint_id,
                    c.ticket_no,
                    c.title AS complaint_title,
                    sh.reason,
                    u.full_name AS actor_name,
                    sh.created_at
                FROM status_history sh
                JOIN complaints c ON c.id = sh.complaint_id
                LEFT JOIN users u ON u.id = sh.changed_by
                WHERE {c_scope}
                  AND sh.to_status = 'RETURNED_FOR_REWORK'
                ORDER BY sh.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in rework_rows:
        cid_str = str(row["complaint_id"])
        items.append(
            {
                "event_id": f"rework:{row['id']}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "RETURNED_FOR_REWORK",
                "severity": "urgent",
                "title": f"Rework Needed — {row['ticket_no']}",
                "preview": _clip(row["reason"] or row["complaint_title"]),
                "actor_name": row["actor_name"] or "Main Office",
                "action_path": f"/tasks/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    # 3. Active SOS / Critical Emergency escalations in scope
    sos_filter = "(COALESCE(c.is_sos_mode, FALSE) = TRUE OR c.is_emergency = TRUE)" if has_sos_col else "c.is_emergency = TRUE"
    sos_rows = (
        db.execute(
            text(
                f"""
                SELECT
                    c.id,
                    c.ticket_no,
                    c.title,
                    c.landmark,
                    c.created_at
                FROM complaints c
                WHERE {c_scope}
                  AND c.status NOT IN ('CLOSED', 'CANCELLED', 'DUPLICATE_LINKED')
                  AND {sos_filter}
                ORDER BY c.created_at DESC
                LIMIT :lim
                """
            ),
            params,
        )
        .mappings()
        .all()
    )
    for row in sos_rows:
        cid_str = str(row["id"])
        landmark_suffix = f" • {row['landmark']}" if row["landmark"] else ""
        items.append(
            {
                "event_id": f"sos:{cid_str}",
                "complaint_id": cid_str,
                "ticket_no": row["ticket_no"],
                "event_type": "SOS_ESCALATION",
                "severity": "urgent",
                "title": f"SOS / Urgent Dispatch — {row['ticket_no']}",
                "preview": _clip(f"{row['title']}{landmark_suffix}"),
                "actor_name": "Emergency Fast-Track",
                "action_path": f"/tasks/{cid_str}",
                "created_at": _iso(row["created_at"]),
            }
        )

    return items


@router.get(
    "/summary",
    summary="Return role-scoped derived in-app notifications and readable jurisdiction scope metadata",
)
def get_notification_summary(
    limit: int = Query(default=25, ge=5, le=60),
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    scope = _load_scope_metadata(db, current_user)
    complaint_hints: dict[str, dict[str, Any]] = {}

    if current_user.role == "CITIZEN":
        raw_items, complaint_hints = _build_citizen_notifications(db, current_user, limit)
    elif current_user.role in ("MAIN_OFFICE", "SYSTEM_ADMIN"):
        raw_items = _build_main_office_notifications(db, current_user, limit)
    else:
        raw_items = _build_subdivision_notifications(db, current_user, limit)

    # Deduplicate by event_id & sort newest first
    deduped: dict[str, dict[str, Any]] = {}
    for item in raw_items:
        deduped.setdefault(item["event_id"], item)

    sorted_items = sorted(
        deduped.values(),
        key=lambda x: x["created_at"],
        reverse=True,
    )[:limit]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "role": current_user.role,
        "scope": scope,
        "scope_label": scope["scope_label"],
        "items": sorted_items,
        "complaint_hints": complaint_hints,
    }
