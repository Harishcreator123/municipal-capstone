-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/011_tn_multi_corp_demo_accounts.sql
-- Purpose: Idempotently seed 3-tier municipal staff logins across all 21
--          seeded Tamil Nadu Municipal Corporations:
--            - Tier 1 (MAIN_OFFICE): 1 per active corporation
--            - Tier 2 (SUBDIVISION): 1 per existing subdivision (184 rows)
--            - Tier 3 (LOCAL_TEAM):  1 per subdivision's first active local team (168 rows)
--          All 5 existing demo logins (citizen@, mainoffice@, subdivision@,
--          localteam@, admin@municipal.gov.in) remain completely untouched.
-- Default prototype password for all seeded demo staff: Password@123
-- Verified bcrypt hash from backend/sql/seed_data.sql (compatible with bcrypt.checkpw):
--   $2b$10$UtI.z12bH3rdJOu17RlRGebCudEwUeAnn3nHph/Y7YYeuK0Pt2DFG
-- Columns populated in public.users:
--   full_name, email, phone, password_hash, role,
--   municipality_id, subdivision_id, local_team_id, is_active
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Tier 1 (MAIN_OFFICE) — 1 Officer Account per Active Corporation
--    Email pattern: mainoffice.<corp_code_lower>@municipal.gov.in
--    (Preserves existing mainoffice@municipal.gov.in for GCC alongside mainoffice.gcc@)
-- ============================================================================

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
SELECT
    LEFT(m.code || ' Main Office Command Officer', 150) AS full_name,
    'mainoffice.' || LOWER(m.code) || '@municipal.gov.in' AS email,
    '1913' AS phone,
    '$2b$10$UtI.z12bH3rdJOu17RlRGebCudEwUeAnn3nHph/Y7YYeuK0Pt2DFG' AS password_hash,
    'MAIN_OFFICE' AS role,
    m.id AS municipality_id,
    NULL AS subdivision_id,
    NULL AS local_team_id,
    TRUE AS is_active
FROM municipalities m
WHERE m.is_active = TRUE
ON CONFLICT (email) DO NOTHING;

-- ============================================================================
-- 2. Tier 2 (SUBDIVISION) — 1 Supervisor Login for Every Existing Subdivision
--    Email pattern:
--      - Single-zone corporations (19 cities incl. AVMC):
--          sub.<corp_code_lower>.<dept_slug>@municipal.gov.in
--      - Multi-zone corporations (GCC, MDU):
--          sub.<corp_code_lower>.<zone_slug>.<dept_slug>@municipal.gov.in
-- ============================================================================

WITH muni_zone_counts AS (
    SELECT municipality_id, COUNT(*) AS zone_cnt
    FROM zones
    GROUP BY municipality_id
),
subdivision_emails AS (
    SELECT
        s.id AS subdivision_id,
        s.municipality_id,
        LEFT(s.name || ' Supervisor', 150) AS full_name,
        COALESCE(NULLIF(TRIM(s.contact_phone), ''), '1913') AS phone,
        LOWER(m.code) AS muni_slug,
        CASE
            WHEN COALESCE(mzc.zone_cnt, 1) > 1 THEN
                '.' || LOWER(
                    REGEXP_REPLACE(
                        REGEXP_REPLACE(z.code, '^' || m.code || '-', '', 'i'),
                        '[^a-zA-Z0-9]+',
                        '',
                        'g'
                    )
                )
            ELSE ''
        END AS zone_part,
        CASE d.code
            WHEN 'WATER_DRAIN' THEN 'water'
            WHEN 'SWM'         THEN 'swm'
            WHEN 'ROADS_ELEC'  THEN 'roads'
            WHEN 'PUB_HEALTH'  THEN 'health'
            WHEN 'PARKS_REC'   THEN 'parks'
            WHEN 'TOWN_PLAN'   THEN 'plan'
            WHEN 'CIVIC_ADMIN' THEN 'admin'
            WHEN 'FIRE_EMERG'  THEN 'fire'
            ELSE LOWER(REGEXP_REPLACE(d.code, '[^a-zA-Z0-9]+', '', 'g'))
        END AS dept_slug,
        ROW_NUMBER() OVER (
            PARTITION BY s.municipality_id, s.zone_id, s.department_id
            ORDER BY s.id ASC
        ) AS dup_rn
    FROM subdivisions s
    JOIN municipalities m ON m.id = s.municipality_id
    JOIN zones z ON z.id = s.zone_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN muni_zone_counts mzc ON mzc.municipality_id = s.municipality_id
    WHERE m.is_active = TRUE
)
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
SELECT
    se.full_name,
    'sub.' || se.muni_slug || se.zone_part || '.' || se.dept_slug
        || CASE WHEN se.dup_rn > 1 THEN '.' || se.dup_rn::TEXT ELSE '' END
        || '@municipal.gov.in' AS email,
    se.phone,
    '$2b$10$UtI.z12bH3rdJOu17RlRGebCudEwUeAnn3nHph/Y7YYeuK0Pt2DFG' AS password_hash,
    'SUBDIVISION' AS role,
    se.municipality_id,
    se.subdivision_id,
    NULL AS local_team_id,
    TRUE AS is_active
FROM subdivision_emails se
ON CONFLICT (email) DO NOTHING;

-- ============================================================================
-- 3. Tier 3 (LOCAL_TEAM) — 1 Field Crew Login for the First Active Team in
--    Every Seeded Subdivision That Has an Active Local Team
--    Email pattern:
--      - Single-zone corporations (19 cities incl. AVMC):
--          team.<corp_code_lower>.<dept_slug>@municipal.gov.in
--      - Multi-zone corporations (GCC, MDU):
--          team.<corp_code_lower>.<zone_slug>.<dept_slug>@municipal.gov.in
-- ============================================================================

WITH muni_zone_counts AS (
    SELECT municipality_id, COUNT(*) AS zone_cnt
    FROM zones
    GROUP BY municipality_id
),
primary_teams AS (
    SELECT DISTINCT ON (lt.subdivision_id)
        lt.id AS local_team_id,
        lt.subdivision_id,
        lt.name AS team_name
    FROM local_teams lt
    WHERE lt.is_active = TRUE
    ORDER BY lt.subdivision_id ASC, lt.id ASC
),
team_emails AS (
    SELECT
        pt.local_team_id,
        s.id AS subdivision_id,
        s.municipality_id,
        LEFT(pt.team_name || ' Lead', 150) AS full_name,
        COALESCE(NULLIF(TRIM(s.contact_phone), ''), '1913') AS phone,
        LOWER(m.code) AS muni_slug,
        CASE
            WHEN COALESCE(mzc.zone_cnt, 1) > 1 THEN
                '.' || LOWER(
                    REGEXP_REPLACE(
                        REGEXP_REPLACE(z.code, '^' || m.code || '-', '', 'i'),
                        '[^a-zA-Z0-9]+',
                        '',
                        'g'
                    )
                )
            ELSE ''
        END AS zone_part,
        CASE d.code
            WHEN 'WATER_DRAIN' THEN 'water'
            WHEN 'SWM'         THEN 'swm'
            WHEN 'ROADS_ELEC'  THEN 'roads'
            WHEN 'PUB_HEALTH'  THEN 'health'
            WHEN 'PARKS_REC'   THEN 'parks'
            WHEN 'TOWN_PLAN'   THEN 'plan'
            WHEN 'CIVIC_ADMIN' THEN 'admin'
            WHEN 'FIRE_EMERG'  THEN 'fire'
            ELSE LOWER(REGEXP_REPLACE(d.code, '[^a-zA-Z0-9]+', '', 'g'))
        END AS dept_slug,
        ROW_NUMBER() OVER (
            PARTITION BY s.municipality_id, s.zone_id, s.department_id
            ORDER BY s.id ASC
        ) AS dup_rn
    FROM primary_teams pt
    JOIN subdivisions s ON s.id = pt.subdivision_id
    JOIN municipalities m ON m.id = s.municipality_id
    JOIN zones z ON z.id = s.zone_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN muni_zone_counts mzc ON mzc.municipality_id = s.municipality_id
    WHERE m.is_active = TRUE
)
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
SELECT
    te.full_name,
    'team.' || te.muni_slug || te.zone_part || '.' || te.dept_slug
        || CASE WHEN te.dup_rn > 1 THEN '.' || te.dup_rn::TEXT ELSE '' END
        || '@municipal.gov.in' AS email,
    te.phone,
    '$2b$10$UtI.z12bH3rdJOu17RlRGebCudEwUeAnn3nHph/Y7YYeuK0Pt2DFG' AS password_hash,
    'LOCAL_TEAM' AS role,
    te.municipality_id,
    te.subdivision_id,
    te.local_team_id,
    TRUE AS is_active
FROM team_emails te
ON CONFLICT (email) DO NOTHING;

COMMIT;
