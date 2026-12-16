-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/003_category_h_and_audit_upgrades.sql
-- Purpose: Idempotent upgrade introducing Category H (Fire Services & Emergency
--          Rescue), subcategory-level SLA hours, complaint upvotes, expanded
--          real-world subcategories (A-H), and "Other / Unlisted Issue" support.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Schema Extensions (Idempotent Column & Constraint Upgrades)
-- ============================================================================

ALTER TABLE subcategories
    ADD COLUMN IF NOT EXISTS sla_hours INTEGER CHECK (sla_hours IS NULL OR sla_hours > 0);

ALTER TABLE complaints
    ADD COLUMN IF NOT EXISTS upvote_count INTEGER NOT NULL DEFAULT 0 CHECK (upvote_count >= 0);

ALTER TABLE complaints
    ADD COLUMN IF NOT EXISTS is_fire_service BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS is_emergency_default BOOLEAN NOT NULL DEFAULT FALSE;

-- Widen categories.code CHECK constraint from A-G to A-H (handles any auto-generated constraint name)
DO $$
DECLARE
    con_name TEXT;
BEGIN
    FOR con_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'categories'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%code%'
    LOOP
        EXECUTE format('ALTER TABLE public.categories DROP CONSTRAINT %I', con_name);
    END LOOP;

    ALTER TABLE public.categories
        ADD CONSTRAINT categories_code_check
        CHECK (code IN ('A','B','C','D','E','F','G','H'));
END $$;

-- ============================================================================
-- 2. Fire & Emergency Department, Category H, Subdivisions, Routing & Checklist
-- ============================================================================

INSERT INTO departments (code, name, description)
VALUES (
    'FIRE_EMERG',
    'Fire Services & Emergency Rescue',
    'Fire suppression, smoke/gas emergencies, electrical fire hazards, fire exit enforcement, and emergency rescue.'
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description;

-- Ensure Category G has no leftover Fire Services subcategories (deactivate if referenced, delete if unreferenced)
UPDATE subcategories
SET is_active = FALSE
WHERE category_code = 'G'
  AND name ILIKE '%fire%';

DELETE FROM subcategories s
WHERE s.category_code = 'G'
  AND s.name ILIKE '%fire%'
  AND NOT EXISTS (
      SELECT 1 FROM complaints c WHERE c.subcategory_id = s.id
  )
  AND NOT EXISTS (
      SELECT 1 FROM checklist_templates ct WHERE ct.subcategory_id = s.id
  );

-- Upsert Category H (Fire Services & Emergency Rescue)
INSERT INTO categories (
    code,
    name,
    description,
    duplicate_radius_meters,
    duplicate_window_days,
    similarity_threshold,
    default_sla_hours,
    requires_completion_photo,
    requires_inspection_report,
    requires_official_doc,
    is_emergency_eligible,
    is_emergency_default
)
VALUES (
    'H',
    'Fire Services & Emergency Rescue',
    'Active fires, smoke emergencies, transformer sparks/short-circuit hazards, blocked fire exits, and Fire NOC safety violations.',
    150,
    2,
    0.70,
    2,
    TRUE,
    TRUE,
    FALSE,
    TRUE,
    TRUE
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    duplicate_radius_meters = EXCLUDED.duplicate_radius_meters,
    duplicate_window_days = EXCLUDED.duplicate_window_days,
    similarity_threshold = EXCLUDED.similarity_threshold,
    default_sla_hours = EXCLUDED.default_sla_hours,
    requires_completion_photo = EXCLUDED.requires_completion_photo,
    requires_inspection_report = EXCLUDED.requires_inspection_report,
    requires_official_doc = EXCLUDED.requires_official_doc,
    is_emergency_eligible = EXCLUDED.is_emergency_eligible,
    is_emergency_default = EXCLUDED.is_emergency_default;

-- Create a Fire & Emergency subdivision in every existing zone (idempotent)
INSERT INTO subdivisions (municipality_id, zone_id, department_id, code, name, contact_phone)
SELECT
    z.municipality_id,
    z.id AS zone_id,
    d.id AS department_id,
    z.code || '-FIRE' AS code,
    m.code || ' ' || z.name || ' Fire & Rescue Station' AS name,
    '101' AS contact_phone
FROM zones z
JOIN municipalities m ON m.id = z.municipality_id
JOIN departments d ON d.code = 'FIRE_EMERG'
ON CONFLICT (code) DO NOTHING;

-- Create a rapid-response fire crew for each Fire & Emergency subdivision (idempotent)
INSERT INTO local_teams (subdivision_id, name, specialty, max_daily_tasks, is_active)
SELECT
    s.id AS subdivision_id,
    s.code || ' Rapid Fire & Rescue Crew' AS name,
    'Fire suppression, electrical spark containment, and emergency rescue' AS specialty,
    15 AS max_daily_tasks,
    TRUE AS is_active
FROM subdivisions s
JOIN departments d ON d.id = s.department_id
WHERE d.code = 'FIRE_EMERG'
ON CONFLICT (subdivision_id, name) DO NOTHING;

-- Map every existing ward to Category H -> Fire & Emergency department & zone subdivision
INSERT INTO ward_category_routing (ward_id, category_code, department_id, subdivision_id)
SELECT
    w.id AS ward_id,
    'H' AS category_code,
    d.id AS department_id,
    s.id AS subdivision_id
FROM wards w
JOIN departments d ON d.code = 'FIRE_EMERG'
JOIN subdivisions s ON s.zone_id = w.zone_id AND s.department_id = d.id
ON CONFLICT (ward_id, category_code) DO UPDATE
SET department_id = EXCLUDED.department_id,
    subdivision_id = EXCLUDED.subdivision_id;

-- Insert Category H checklist template if none exists yet
INSERT INTO checklist_templates (category_code, subcategory_id, schema_version, questions_json, is_active)
SELECT
    'H',
    NULL,
    1,
    '[
        {"key":"active_flames_or_smoke","label":"Are active flames, thick smoke, or sparks visible right now?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":30},
        {"key":"people_trapped_or_at_risk","label":"Are people trapped or in immediate danger nearby?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":30},
        {"key":"premise_type","label":"Type of affected location","type":"select","options":["Residential Building","Commercial / Market","Hospital / School","Transformer / Electric Pole","Vehicle / Open Ground"],"required":true,"priority_weight":15},
        {"key":"fire_engine_access","label":"Can a fire tender easily enter the street?","type":"select","options":["Wide Main Road","Narrow Lane","Blocked / Encroached Access"],"required":false,"priority_weight":10}
    ]'::jsonb,
    TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM checklist_templates
    WHERE category_code = 'H'
      AND subcategory_id IS NULL
      AND is_active = TRUE
);

-- ============================================================================
-- 3. Deactivate Legacy Combined Subcategories Before Upserting Split Rows
-- ============================================================================

UPDATE subcategories
SET is_active = FALSE
WHERE (category_code = 'D' AND name = 'Unhygienic Public Toilet / Food Safety Violation')
   OR (category_code = 'E' AND name = 'Park Lighting or Drinking Water Fault');

-- ============================================================================
-- 4. Upsert Expanded Real-World Subcategories Across Categories A through H
--    + "Other / Unlisted Issue (Specify Problem)" in Every Category A-H
-- ============================================================================

INSERT INTO subcategories (category_code, name, default_severity, sla_hours, is_active)
VALUES
    -- Category A: Water Supply & Drainage (default 24h)
    ('A', 'Pipeline Leakage / Main Burst',                       4, 12,  TRUE),
    ('A', 'No Water Supply / Low Pressure',                      3, 24,  TRUE),
    ('A', 'Sewage Overflow / Blocked Stormwater Drain',          4, 12,  TRUE),
    ('A', 'Contaminated Water / Foul-Smelling Supply',           5, 6,   TRUE),
    ('A', 'Missing / Broken Manhole Cover',                      5, 6,   TRUE),
    ('A', 'Waterlogging / Street Flooding',                      4, 8,   TRUE),
    ('A', 'Water Billing / Meter Discrepancy',                   2, 72,  TRUE),
    ('A', 'Other / Unlisted Issue (Specify Problem)',            2, 24,  TRUE),

    -- Category B: Solid Waste & Sanitation (default 24h)
    ('B', 'Uncollected Garbage / Overflowing Bin',               3, 24,  TRUE),
    ('B', 'Illegal Dumping / Construction Debris',               2, 48,  TRUE),
    ('B', 'Dead Animal Carcass / Biohazard Waste',               5, 6,   TRUE),
    ('B', 'Open Garbage Burning / Toxic Smoke',                  4, 6,   TRUE),
    ('B', 'Missed Door-to-Door Collection',                      2, 24,  TRUE),
    ('B', 'Damaged / Missing Dustbin',                           2, 48,  TRUE),
    ('B', 'Silted Roadside Drain / Open Gutter Blockage',        3, 24,  TRUE),
    ('B', 'Other / Unlisted Issue (Specify Problem)',            2, 24,  TRUE),

    -- Category C: Roads & Streetlights (default 48h)
    ('C', 'Deep Pothole / Damaged Carriageway',                  3, 48,  TRUE),
    ('C', 'Non-Functional Streetlight / Dark Stretch',           3, 24,  TRUE),
    ('C', 'Exposed Live Cable / Fallen Pole / Road Cave-In',     5, 4,   TRUE),
    ('C', 'Broken Footpath / Damaged Pedestrian Walkway',        3, 72,  TRUE),
    ('C', 'Open Utility Trench / Unbarricaded Digging',          5, 6,   TRUE),
    ('C', 'Missing Traffic Sign / Damaged Speed Breaker',        3, 48,  TRUE),
    ('C', 'Daytime Streetlight Fault (Lights Left On)',          2, 24,  TRUE),
    ('C', 'Other / Unlisted Issue (Specify Problem)',            2, 48,  TRUE),

    -- Category D: Public Health & Sanitation (default 36h)
    ('D', 'Mosquito Breeding / Fogging Request',                 3, 24,  TRUE),
    ('D', 'Stray Dog Menace / Public Safety Risk',               4, 24,  TRUE),
    ('D', 'Unhygienic Public Toilet',                            3, 12,  TRUE),
    ('D', 'Food Safety Violation / Adulteration',                4, 24,  TRUE),
    ('D', 'Stray Cattle on Roads',                               3, 12,  TRUE),
    ('D', 'Vector-Borne Disease Cluster (Dengue / Malaria)',     5, 6,   TRUE),
    ('D', 'Rodent Infestation in Public Area',                   3, 36,  TRUE),
    ('D', 'Other / Unlisted Issue (Specify Problem)',            2, 36,  TRUE),

    -- Category E: Parks & Public Spaces (default 72h)
    ('E', 'Broken Play Equipment / Park Bench Damage',           3, 48,  TRUE),
    ('E', 'Overgrown Vegetation / Fallen Tree Branch',           2, 48,  TRUE),
    ('E', 'Leaning Tree Pruning / Fall Hazard',                  4, 12,  TRUE),
    ('E', 'Open Gym Equipment Damage',                           2, 72,  TRUE),
    ('E', 'Park Encroachment / Misuse',                          3, 72,  TRUE),
    ('E', 'Park Lighting Fault',                                 3, 24,  TRUE),
    ('E', 'Park Water / Toilet Facility Fault',                  3, 24,  TRUE),
    ('E', 'Other / Unlisted Issue (Specify Problem)',            2, 72,  TRUE),

    -- Category F: Urban Planning & Building Regulation (default 120h)
    ('F', 'Unauthorized Construction / Setback Violation',       3, 120, TRUE),
    ('F', 'Footpath or Public Road Encroachment',                3, 72,  TRUE),
    ('F', 'Dilapidated / Structurally Unsafe Building',          5, 6,   TRUE),
    ('F', 'Illegal Hoardings / Banners',                         3, 48,  TRUE),
    ('F', 'Road Construction Debris Dumping',                    3, 48,  TRUE),
    ('F', 'Residential / Commercial Noise Nuisance',             3, 24,  TRUE),
    ('F', 'Rainwater Harvesting (RWH) Non-Compliance',           2, 120, TRUE),
    ('F', 'Other / Unlisted Issue (Specify Problem)',            2, 120, TRUE),

    -- Category G: Civic Administrative Services (default 72h)
    ('G', 'Birth Certificate Issuance / Name Correction',        2, 72,  TRUE),
    ('G', 'Death Certificate Issuance / Correction',             2, 72,  TRUE),
    ('G', 'Property Tax Assessment / Trade License Grievance',   2, 96,  TRUE),
    ('G', 'Water / Sewerage Tax Error',                          2, 72,  TRUE),
    ('G', 'Grievance Re-Open Appeal',                            3, 48,  TRUE),
    ('G', 'RTI Delay / Service Charter Breach',                  3, 72,  TRUE),
    ('G', 'Other / Unlisted Issue (Specify Problem)',            2, 72,  TRUE),

    -- Category H: Fire Services & Emergency Rescue (default 2h)
    ('H', 'Active Fire / Smoke Emergency',                       5, 1,   TRUE),
    ('H', 'Blocked Fire Exit / Fire NOC Violation',              4, 12,  TRUE),
    ('H', 'Transformer Spark / Short Circuit Hazard',            5, 2,   TRUE),
    ('H', 'Other / Unlisted Issue (Specify Problem)',            4, 2,   TRUE)
ON CONFLICT (category_code, name) DO UPDATE
SET default_severity = EXCLUDED.default_severity,
    sla_hours        = EXCLUDED.sla_hours,
    is_active        = TRUE;

-- Keep sequences synchronized after any inserts
SELECT setval(pg_get_serial_sequence('departments',           'id'), COALESCE((SELECT MAX(id) FROM departments),           1), true);
SELECT setval(pg_get_serial_sequence('subdivisions',          'id'), COALESCE((SELECT MAX(id) FROM subdivisions),          1), true);
SELECT setval(pg_get_serial_sequence('local_teams',           'id'), COALESCE((SELECT MAX(id) FROM local_teams),           1), true);
SELECT setval(pg_get_serial_sequence('subcategories',         'id'), COALESCE((SELECT MAX(id) FROM subcategories),         1), true);
SELECT setval(pg_get_serial_sequence('checklist_templates',   'id'), COALESCE((SELECT MAX(id) FROM checklist_templates),   1), true);
SELECT setval(pg_get_serial_sequence('ward_category_routing', 'id'), COALESCE((SELECT MAX(id) FROM ward_category_routing), 1), true);

COMMIT;
