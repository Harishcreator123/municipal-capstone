-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/004_expand_tn_municipalities.sql
-- Purpose: Idempotently expand the statewide platform to all 21 Tamil Nadu
--          Municipal Corporations with center coordinates, ~15 km default
--          central ward polygons (EPSG:4326), zones, subdivisions, local
--          field teams, and full A-H ward_category_routing.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Add Municipality Center Coordinates & Spatial Point (Idempotent)
-- ============================================================================

ALTER TABLE municipalities
    ADD COLUMN IF NOT EXISTS center_lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS center_lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS center_point GEOMETRY(Point, 4326);

CREATE INDEX IF NOT EXISTS idx_municipalities_center_point_gist
    ON municipalities USING GIST (center_point);

-- Backfill center coordinates for existing Greater Chennai (GCC) & Madurai (MDU)
UPDATE municipalities
SET center_lat = 13.0827,
    center_lng = 80.2707,
    center_point = ST_SetSRID(ST_MakePoint(80.2707, 13.0827), 4326)
WHERE code = 'GCC';

UPDATE municipalities
SET center_lat = 9.9252,
    center_lng = 78.1198,
    center_point = ST_SetSRID(ST_MakePoint(78.1198, 9.9252), 4326)
WHERE code = 'MDU';

-- ============================================================================
-- 2. Upsert All 19 Remaining Tamil Nadu Municipal Corporations
-- ============================================================================

INSERT INTO municipalities (code, name, district, is_active, center_lat, center_lng, center_point)
VALUES
    ('CCMC', 'Coimbatore City Municipal Corporation',      'Coimbatore',      TRUE, 11.0168, 76.9558, ST_SetSRID(ST_MakePoint(76.9558, 11.0168), 4326)),
    ('TCMC', 'Tiruchirappalli City Municipal Corporation', 'Tiruchirappalli', TRUE, 10.7905, 78.7047, ST_SetSRID(ST_MakePoint(78.7047, 10.7905), 4326)),
    ('SCMC', 'Salem City Municipal Corporation',           'Salem',           TRUE, 11.6643, 78.1460, ST_SetSRID(ST_MakePoint(78.1460, 11.6643), 4326)),
    ('TPMC', 'Tiruppur City Municipal Corporation',        'Tiruppur',        TRUE, 11.1085, 77.3411, ST_SetSRID(ST_MakePoint(77.3411, 11.1085), 4326)),
    ('ECMC', 'Erode City Municipal Corporation',           'Erode',           TRUE, 11.3410, 77.7172, ST_SetSRID(ST_MakePoint(77.7172, 11.3410), 4326)),
    ('VCMC', 'Vellore City Municipal Corporation',         'Vellore',         TRUE, 12.9165, 79.1325, ST_SetSRID(ST_MakePoint(79.1325, 12.9165), 4326)),
    ('TTMC', 'Thoothukudi City Municipal Corporation',     'Thoothukudi',     TRUE,  8.7642, 78.1348, ST_SetSRID(ST_MakePoint(78.1348,  8.7642), 4326)),
    ('DGMC', 'Dindigul City Municipal Corporation',        'Dindigul',        TRUE, 10.3624, 77.9695, ST_SetSRID(ST_MakePoint(77.9695, 10.3624), 4326)),
    ('TJMC', 'Thanjavur City Municipal Corporation',       'Thanjavur',       TRUE, 10.7870, 79.1378, ST_SetSRID(ST_MakePoint(79.1378, 10.7870), 4326)),
    ('NCMC', 'Nagercoil City Municipal Corporation',       'Kanniyakumari',   TRUE,  8.1833, 77.4119, ST_SetSRID(ST_MakePoint(77.4119,  8.1833), 4326)),
    ('HSMC', 'Hosur City Municipal Corporation',           'Krishnagiri',     TRUE, 12.7409, 77.8253, ST_SetSRID(ST_MakePoint(77.8253, 12.7409), 4326)),
    ('KBMC', 'Kumbakonam City Municipal Corporation',      'Thanjavur',       TRUE, 10.9602, 79.3845, ST_SetSRID(ST_MakePoint(79.3845, 10.9602), 4326)),
    ('KRMC', 'Karur City Municipal Corporation',           'Karur',           TRUE, 10.9601, 78.0766, ST_SetSRID(ST_MakePoint(78.0766, 10.9601), 4326)),
    ('CDMC', 'Cuddalore City Municipal Corporation',       'Cuddalore',       TRUE, 11.7480, 79.7714, ST_SetSRID(ST_MakePoint(79.7714, 11.7480), 4326)),
    ('KPMC', 'Kancheepuram City Municipal Corporation',    'Kancheepuram',    TRUE, 12.8342, 79.7036, ST_SetSRID(ST_MakePoint(79.7036, 12.8342), 4326)),
    ('TBMC', 'Tambaram City Municipal Corporation',        'Chengalpattu',    TRUE, 12.9249, 80.1000, ST_SetSRID(ST_MakePoint(80.1000, 12.9249), 4326)),
    ('AVMC', 'Avadi City Municipal Corporation',           'Tiruvallur',      TRUE, 13.1147, 80.0970, ST_SetSRID(ST_MakePoint(80.0970, 13.1147), 4326)),
    ('SVMC', 'Sivakasi City Municipal Corporation',        'Virudhunagar',    TRUE,  9.4533, 77.8024, ST_SetSRID(ST_MakePoint(77.8024,  9.4533), 4326)),
    ('PDMC', 'Pudukkottai City Municipal Corporation',     'Pudukkottai',     TRUE, 10.3797, 78.8208, ST_SetSRID(ST_MakePoint(78.8208, 10.3797), 4326))
ON CONFLICT (code) DO UPDATE
SET name         = EXCLUDED.name,
    district     = EXCLUDED.district,
    is_active    = TRUE,
    center_lat   = EXCLUDED.center_lat,
    center_lng   = EXCLUDED.center_lng,
    center_point = EXCLUDED.center_point;

-- ============================================================================
-- 3. Default Central Zone & ~15 km Central Ward Polygon (EPSG:4326)
--    for Every Newly Added Corporation (Keeping GCC & MDU Wards Intact)
-- ============================================================================

INSERT INTO zones (municipality_id, code, name)
SELECT
    m.id,
    m.code || '-Z01' AS code,
    'Zone I - Central' AS name
FROM municipalities m
WHERE m.code NOT IN ('GCC', 'MDU')
  AND m.is_active = TRUE
ON CONFLICT (municipality_id, code) DO NOTHING;

-- ~15 km x 15 km EPSG:4326 bounding box polygon (+/-0.0675 deg lat, +/-0.0685 deg lon)
INSERT INTO wards (municipality_id, zone_id, ward_number, name, boundary, gps_buffer_meters)
SELECT
    m.id AS municipality_id,
    z.id AS zone_id,
    1 AS ward_number,
    split_part(m.name, ' ', 1) || ' Central Ward' AS name,
    ST_MakeEnvelope(
        m.center_lng - 0.0685,
        m.center_lat - 0.0675,
        m.center_lng + 0.0685,
        m.center_lat + 0.0675,
        4326
    ) AS boundary,
    50 AS gps_buffer_meters
FROM municipalities m
JOIN zones z ON z.municipality_id = m.id AND z.code = m.code || '-Z01'
WHERE m.code NOT IN ('GCC', 'MDU')
  AND m.center_lat IS NOT NULL
  AND m.center_lng IS NOT NULL
ON CONFLICT (municipality_id, ward_number) DO UPDATE
SET boundary = EXCLUDED.boundary,
    name     = EXCLUDED.name;

-- ============================================================================
-- 4. Default Subdivisions (All Departments), Local Field Teams, and
--    Complete A-H Ward-Category Routing for Every Newly Added Corporation
-- ============================================================================

INSERT INTO subdivisions (municipality_id, zone_id, department_id, code, name, contact_phone)
SELECT
    m.id AS municipality_id,
    z.id AS zone_id,
    d.id AS department_id,
    m.code || '-Z01-' || d.code AS code,
    m.code || ' Central ' || d.name || ' Subdivision' AS name,
    CASE WHEN d.code = 'FIRE_EMERG' THEN '101' ELSE '1913' END AS contact_phone
FROM municipalities m
JOIN zones z ON z.municipality_id = m.id AND z.code = m.code || '-Z01'
CROSS JOIN departments d
WHERE m.code NOT IN ('GCC', 'MDU')
  AND m.is_active = TRUE
ON CONFLICT (code) DO NOTHING;

INSERT INTO local_teams (subdivision_id, name, specialty, max_daily_tasks, is_active)
SELECT
    s.id AS subdivision_id,
    LEFT(m.code || ' ' || d.name || ' Field Team', 150) AS name,
    'Primary rapid-response municipal crew for ' || d.name AS specialty,
    12 AS max_daily_tasks,
    TRUE AS is_active
FROM subdivisions s
JOIN municipalities m ON m.id = s.municipality_id
JOIN departments d ON d.id = s.department_id
WHERE m.code NOT IN ('GCC', 'MDU')
  AND m.is_active = TRUE
ON CONFLICT (subdivision_id, name) DO NOTHING;

-- Map every newly created central ward across all categories A-H
WITH cat_dept_map(category_code, dept_code) AS (
    VALUES
        ('A', 'WATER_DRAIN'),
        ('B', 'SWM'),
        ('C', 'ROADS_ELEC'),
        ('D', 'PUB_HEALTH'),
        ('E', 'PARKS_REC'),
        ('F', 'TOWN_PLAN'),
        ('G', 'CIVIC_ADMIN'),
        ('H', 'FIRE_EMERG')
)
INSERT INTO ward_category_routing (ward_id, category_code, department_id, subdivision_id)
SELECT
    w.id AS ward_id,
    cat.code AS category_code,
    d.id AS department_id,
    s.id AS subdivision_id
FROM wards w
JOIN municipalities m ON m.id = w.municipality_id
JOIN cat_dept_map cdm ON TRUE
JOIN categories cat ON cat.code = cdm.category_code
JOIN departments d ON d.code = cdm.dept_code
JOIN subdivisions s
    ON s.municipality_id = m.id
   AND s.zone_id = w.zone_id
   AND s.department_id = d.id
WHERE m.code NOT IN ('GCC', 'MDU')
ON CONFLICT (ward_id, category_code) DO UPDATE
SET department_id  = EXCLUDED.department_id,
    subdivision_id = EXCLUDED.subdivision_id;

-- Synchronize SERIAL sequences cleanly
SELECT setval(pg_get_serial_sequence('municipalities',        'id'), COALESCE((SELECT MAX(id) FROM municipalities),        1), true);
SELECT setval(pg_get_serial_sequence('zones',                 'id'), COALESCE((SELECT MAX(id) FROM zones),                 1), true);
SELECT setval(pg_get_serial_sequence('wards',                 'id'), COALESCE((SELECT MAX(id) FROM wards),                 1), true);
SELECT setval(pg_get_serial_sequence('subdivisions',          'id'), COALESCE((SELECT MAX(id) FROM subdivisions),          1), true);
SELECT setval(pg_get_serial_sequence('local_teams',           'id'), COALESCE((SELECT MAX(id) FROM local_teams),           1), true);
SELECT setval(pg_get_serial_sequence('ward_category_routing', 'id'), COALESCE((SELECT MAX(id) FROM ward_category_routing), 1), true);

COMMIT;
