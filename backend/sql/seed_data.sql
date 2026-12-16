-- ============================================================================
-- Unified Municipal Grievance & Civic Operations Platform
-- File: backend/sql/seed_data.sql
-- Purpose: Multi-city reference data, spatial wards, A-G taxonomy, checklists,
--          complete 14-state FSM matrix, 5 RBAC test users, and 3 sample tickets
-- Default test password for all seeded users: Password@123
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Municipalities (Statewide Multi-City Unification: Chennai & Madurai)
-- ============================================================================

INSERT INTO municipalities (id, code, name, district, is_active) VALUES
    (1, 'GCC', 'Greater Chennai Corporation', 'Chennai', TRUE),
    (2, 'MDU', 'Madurai City Municipal Corporation', 'Madurai', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. Departments (Aligned to Categories A-G)
-- ============================================================================

INSERT INTO departments (id, code, name, description) VALUES
    (1, 'WATER_DRAIN', 'Water Supply & Drainage Engineering', 'Potable water distribution, pipeline repairs, sewerage lines, and stormwater drainage.'),
    (2, 'SWM',         'Solid Waste Management & Sanitation', 'Door-to-door garbage collection, transfer stations, street sweeping, and hazardous waste clearance.'),
    (3, 'ROADS_ELEC',  'Roads, Bridges & Street Lighting', 'Carriageway maintenance, pothole repairs, footpaths, street illumination, and electrical safety.'),
    (4, 'PUB_HEALTH',  'Public Health & Vector Control', 'Mosquito control, fogging, animal birth control, public toilet hygiene, and food safety.'),
    (5, 'PARKS_REC',   'Parks, Playfields & Public Spaces', 'Urban green spaces, avenue trees, children play equipment, and community plazas.'),
    (6, 'TOWN_PLAN',   'Urban Planning & Building Regulation', 'Building plan compliance, unauthorized construction enforcement, encroachment removal, and unsafe structures.'),
    (7, 'CIVIC_ADMIN', 'Civic Administrative Services', 'Birth and death registration, property tax assessments, trade licenses, and citizen certificates.')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 3. Zones (2 Zones per Municipality)
-- ============================================================================

INSERT INTO zones (id, municipality_id, code, name) VALUES
    (1, 1, 'GCC-Z09', 'Zone IX - Teynampet'),
    (2, 1, 'GCC-Z13', 'Zone XIII - Adyar'),
    (3, 2, 'MDU-Z02', 'Zone II - North'),
    (4, 2, 'MDU-Z04', 'Zone IV - Central')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 4. Wards (4 Valid Closed WGS84 Polygons, SRID 4326, lon/lat order)
-- ============================================================================

INSERT INTO wards (id, municipality_id, zone_id, ward_number, name, boundary, gps_buffer_meters) VALUES
    (
        1, 1, 1, 136, 'T. Nagar South',
        ST_GeomFromText(
            'POLYGON((80.2250 13.0300, 80.2450 13.0300, 80.2450 13.0500, 80.2250 13.0500, 80.2250 13.0300))',
            4326
        ),
        30
    ),
    (
        2, 1, 2, 173, 'Adyar West',
        ST_GeomFromText(
            'POLYGON((80.2480 12.9950, 80.2680 12.9950, 80.2680 13.0150, 80.2480 13.0150, 80.2480 12.9950))',
            4326
        ),
        30
    ),
    (
        3, 2, 3, 24, 'KK Nagar',
        ST_GeomFromText(
            'POLYGON((78.1350 9.9250, 78.1550 9.9250, 78.1550 9.9450, 78.1350 9.9450, 78.1350 9.9250))',
            4326
        ),
        30
    ),
    (
        4, 2, 4, 52, 'West Masi & Town Hall',
        ST_GeomFromText(
            'POLYGON((78.1050 9.9100, 78.1250 9.9100, 78.1250 9.9300, 78.1050 9.9300, 78.1050 9.9100))',
            4326
        ),
        30
    )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 5. Subdivisions (Zone x Department Matrix Across Both Municipalities)
-- ============================================================================

INSERT INTO subdivisions (id, municipality_id, zone_id, department_id, code, name, contact_phone) VALUES
    -- Greater Chennai Corporation - Zone IX (Teynampet)
    ( 1, 1, 1, 1, 'GCC-Z09-WATER', 'GCC Zone IX Water & Drainage Subdivision',   '+91-44-24340101'),
    ( 2, 1, 1, 2, 'GCC-Z09-SWM',   'GCC Zone IX Solid Waste Subdivision',        '+91-44-24340102'),
    ( 3, 1, 1, 3, 'GCC-Z09-ROADS', 'GCC Zone IX Roads & Streetlights Division',  '+91-44-24340103'),
    ( 4, 1, 1, 4, 'GCC-Z09-HLTH',  'GCC Zone IX Public Health Office',           '+91-44-24340104'),
    ( 5, 1, 1, 5, 'GCC-Z09-PARKS', 'GCC Zone IX Parks & Horticulture Unit',      '+91-44-24340105'),
    ( 6, 1, 1, 6, 'GCC-Z09-PLAN',  'GCC Zone IX Town Planning Enforcement',      '+91-44-24340106'),
    ( 7, 1, 1, 7, 'GCC-Z09-ADMIN', 'GCC Zone IX Civic Administrative Desk',      '+91-44-24340107'),

    -- Greater Chennai Corporation - Zone XIII (Adyar)
    ( 8, 1, 2, 1, 'GCC-Z13-WATER', 'GCC Zone XIII Water & Drainage Subdivision', '+91-44-24410201'),
    ( 9, 1, 2, 2, 'GCC-Z13-SWM',   'GCC Zone XIII Solid Waste Subdivision',      '+91-44-24410202'),
    (10, 1, 2, 3, 'GCC-Z13-ROADS', 'GCC Zone XIII Roads & Streetlights Division','+91-44-24410203'),
    (11, 1, 2, 4, 'GCC-Z13-HLTH',  'GCC Zone XIII Public Health Office',         '+91-44-24410204'),
    (12, 1, 2, 5, 'GCC-Z13-PARKS', 'GCC Zone XIII Parks & Horticulture Unit',    '+91-44-24410205'),
    (13, 1, 2, 6, 'GCC-Z13-PLAN',  'GCC Zone XIII Town Planning Enforcement',    '+91-44-24410206'),
    (14, 1, 2, 7, 'GCC-Z13-ADMIN', 'GCC Zone XIII Civic Administrative Desk',    '+91-44-24410207'),

    -- Madurai City Municipal Corporation - Zone II (North)
    (15, 2, 3, 1, 'MDU-Z02-WATER', 'MDU Zone II Water & Drainage Subdivision',   '+91-452-2530301'),
    (16, 2, 3, 2, 'MDU-Z02-SWM',   'MDU Zone II Solid Waste Subdivision',        '+91-452-2530302'),
    (17, 2, 3, 3, 'MDU-Z02-ROADS', 'MDU Zone II Roads & Streetlights Division',  '+91-452-2530303'),
    (18, 2, 3, 4, 'MDU-Z02-HLTH',  'MDU Zone II Public Health Office',           '+91-452-2530304'),
    (19, 2, 3, 5, 'MDU-Z02-PARKS', 'MDU Zone II Parks & Public Spaces Unit',     '+91-452-2530305'),
    (20, 2, 3, 6, 'MDU-Z02-PLAN',  'MDU Zone II Town Planning Enforcement',      '+91-452-2530306'),
    (21, 2, 3, 7, 'MDU-Z02-ADMIN', 'MDU Zone II Civic Administrative Desk',      '+91-452-2530307'),

    -- Madurai City Municipal Corporation - Zone IV (Central)
    (22, 2, 4, 1, 'MDU-Z04-WATER', 'MDU Zone IV Water & Drainage Subdivision',   '+91-452-2340401'),
    (23, 2, 4, 2, 'MDU-Z04-SWM',   'MDU Zone IV Solid Waste Subdivision',        '+91-452-2340402'),
    (24, 2, 4, 3, 'MDU-Z04-ROADS', 'MDU Zone IV Roads & Streetlights Division',  '+91-452-2340403'),
    (25, 2, 4, 4, 'MDU-Z04-HLTH',  'MDU Zone IV Public Health Office',           '+91-452-2340404'),
    (26, 2, 4, 5, 'MDU-Z04-PARKS', 'MDU Zone IV Parks & Public Spaces Unit',     '+91-452-2340405'),
    (27, 2, 4, 6, 'MDU-Z04-PLAN',  'MDU Zone IV Town Planning Enforcement',      '+91-452-2340406'),
    (28, 2, 4, 7, 'MDU-Z04-ADMIN', 'MDU Zone IV Civic Administrative Desk',      '+91-452-2340407')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 6. Local Field Teams
-- ============================================================================

INSERT INTO local_teams (id, subdivision_id, name, specialty, max_daily_tasks, is_active) VALUES
    ( 1,  1, 'T. Nagar Rapid Water Repair Crew',     'Main pipeline bursts, valve repairs, and sewage desilting',     12, TRUE),
    ( 2,  2, 'T. Nagar Conservancy Squad A',         'Garbage bin clearance, market sweeping, and waste lifting',     15, TRUE),
    ( 3,  3, 'Teynampet Road & Electrical Crew',     'Pothole patching, footpath repair, and LED streetlight faults', 10, TRUE),
    ( 4,  8, 'Adyar Stormwater & Water Squad',       'Water pressure restoration and stormwater drain clearance',     10, TRUE),
    ( 5,  9, 'Adyar Solid Waste Unit',               'Door-to-door collection and illegal dump removal',              14, TRUE),
    ( 6, 10, 'Adyar Streetlight & Road Team',        'Underground streetlight cable faults and carriageway repair',   10, TRUE),
    ( 7, 15, 'KK Nagar Water & Drainage Crew',       'Distribution pipe leakage and open culvert desilting',          10, TRUE),
    ( 8, 16, 'KK Nagar Conservancy Squad',           'Community bin clearance, bio-waste pickup, and sanitization',   14, TRUE),
    ( 9, 17, 'Madurai North Road Maintenance Team',  'Asphalt patchwork and arterial streetlight maintenance',        10, TRUE),
    (10, 22, 'Central Heritage Water Crew',          'Dense heritage-zone water supply and sewer maintenance',        10, TRUE),
    (11, 25, 'Central Vector Control Unit',          'Thermal fogging, anti-larval spraying, and public hygiene',     12, TRUE),
    (12, 28, 'Town Hall Vital Records Desk',         'Birth/death certificate issuance, corrections, and tax review', 20, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 7. Service Categories (A-G) with SLA, Deduplication & Proof Policies
-- ============================================================================

INSERT INTO categories (
    code, name, description,
    duplicate_radius_meters, duplicate_window_days, similarity_threshold,
    default_sla_hours,
    requires_completion_photo, requires_inspection_report, requires_official_doc,
    is_emergency_eligible
) VALUES
    (
        'A', 'Water Supply & Drainage',
        'Potable water supply interruptions, pipeline bursts, contamination, sewage overflow, and clogged stormwater drains.',
        150, 5, 0.72, 24,
        TRUE, TRUE, FALSE, TRUE
    ),
    (
        'B', 'Solid Waste & Sanitation',
        'Uncollected household garbage, overflowing community bins, illegal debris dumping, and dead animal/biohazard clearance.',
        100, 3, 0.70, 24,
        TRUE, FALSE, FALSE, TRUE
    ),
    (
        'C', 'Roads & Streetlights',
        'Damaged roads, deep potholes, broken footpaths, non-functional streetlights, and exposed live street electrical cables.',
        120, 14, 0.75, 48,
        TRUE, TRUE, FALSE, TRUE
    ),
    (
        'D', 'Public Health & Sanitation',
        'Mosquito breeding and fogging requests, stray animal safety, public toilet maintenance, and municipal food hygiene.',
        250, 10, 0.74, 36,
        TRUE, TRUE, FALSE, TRUE
    ),
    (
        'E', 'Parks & Public Spaces',
        'Public park upkeep, broken benches or play equipment, overgrown vegetation, and fallen non-hazardous tree branches.',
        150, 14, 0.76, 72,
        TRUE, FALSE, FALSE, FALSE
    ),
    (
        'F', 'Urban Planning & Building Regulation',
        'Unauthorized constructions, setback violations, footpath/road encroachments, and structurally unsafe dilapidated buildings.',
        80, 30, 0.78, 120,
        TRUE, TRUE, TRUE, TRUE
    ),
    (
        'G', 'Civic Administrative Services',
        'Birth and death certificate issuance or correction, property tax assessment queries, and municipal trade license grievances.',
        50, 30, 0.82, 72,
        FALSE, FALSE, TRUE, FALSE
    )
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- 8. Subcategories (3 per Category A-G = 21 Subcategories)
-- ============================================================================

INSERT INTO subcategories (id, category_code, name, default_severity, is_active) VALUES
    -- A: Water Supply & Drainage
    ( 1, 'A', 'Pipeline Leakage / Main Burst',                       4, TRUE),
    ( 2, 'A', 'No Water Supply / Low Pressure',                      3, TRUE),
    ( 3, 'A', 'Sewage Overflow / Blocked Stormwater Drain',          4, TRUE),

    -- B: Solid Waste & Sanitation
    ( 4, 'B', 'Uncollected Garbage / Overflowing Bin',               3, TRUE),
    ( 5, 'B', 'Illegal Dumping / Construction Debris',               2, TRUE),
    ( 6, 'B', 'Dead Animal Carcass / Biohazard Waste',               4, TRUE),

    -- C: Roads & Streetlights
    ( 7, 'C', 'Deep Pothole / Damaged Carriageway',                  3, TRUE),
    ( 8, 'C', 'Non-Functional Streetlight / Dark Stretch',           3, TRUE),
    ( 9, 'C', 'Exposed Live Cable / Fallen Pole / Road Cave-In',     5, TRUE),

    -- D: Public Health & Sanitation
    (10, 'D', 'Mosquito Breeding / Fogging Request',                 3, TRUE),
    (11, 'D', 'Stray Dog Menace / Public Safety Risk',               4, TRUE),
    (12, 'D', 'Unhygienic Public Toilet / Food Safety Violation',    3, TRUE),

    -- E: Parks & Public Spaces
    (13, 'E', 'Broken Play Equipment / Park Bench Damage',           2, TRUE),
    (14, 'E', 'Overgrown Vegetation / Fallen Tree Branch',           2, TRUE),
    (15, 'E', 'Park Lighting or Drinking Water Fault',               2, TRUE),

    -- F: Urban Planning & Building Regulation
    (16, 'F', 'Unauthorized Construction / Setback Violation',       3, TRUE),
    (17, 'F', 'Footpath or Public Road Encroachment',                3, TRUE),
    (18, 'F', 'Dilapidated / Structurally Unsafe Building',          5, TRUE),

    -- G: Civic Administrative Services
    (19, 'G', 'Birth Certificate Issuance / Name Correction',        2, TRUE),
    (20, 'G', 'Death Certificate Issuance / Correction',             2, TRUE),
    (21, 'G', 'Property Tax Assessment / Trade License Grievance',   2, TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 9. Dynamic Intake Checklist Templates (Category Defaults + Key Subcategories)
-- ============================================================================

INSERT INTO checklist_templates (id, category_code, subcategory_id, schema_version, questions_json, is_active) VALUES
    (
        1, 'A', NULL, 1,
        '[
            {"key":"active_flooding","label":"Is water or sewage actively flooding the road or entering homes?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":25},
            {"key":"contamination_suspected","label":"Does drinking water appear muddy, discolored, or foul-smelling?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":20},
            {"key":"affected_households","label":"Estimated number of affected households","type":"select","options":["1-5","6-20","21-50","50+"],"required":true,"priority_weight":15},
            {"key":"duration_hours","label":"Approximate duration of issue (hours)","type":"number","required":false,"priority_weight":10}
        ]'::jsonb,
        TRUE
    ),
    (
        2, 'B', NULL, 1,
        '[
            {"key":"near_sensitive_zone","label":"Is waste accumulated within 100m of a school, hospital, or market?","type":"boolean","required":true,"priority_weight":20},
            {"key":"hazardous_or_carcass","label":"Does it involve medical/chemical waste or a dead animal carcass?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":25},
            {"key":"days_uncollected","label":"Number of days garbage has remained uncollected","type":"number","required":true,"priority_weight":15},
            {"key":"blocking_traffic","label":"Is waste spilling onto the carriageway or blocking pedestrian movement?","type":"boolean","required":false,"priority_weight":10}
        ]'::jsonb,
        TRUE
    ),
    (
        3, 'C', NULL, 1,
        '[
            {"key":"live_electrical_hazard","label":"Is there an exposed live wire, sparking junction box, or fallen pole?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":30},
            {"key":"road_type","label":"Type of road affected","type":"select","options":["Arterial / Main Road","Bus Route Road","Residential Street","Footpath / Alley"],"required":true,"priority_weight":15},
            {"key":"lights_out_count","label":"If streetlight issue, how many consecutive poles are non-functional?","type":"number","required":false,"priority_weight":10},
            {"key":"accident_risk","label":"Has the defect caused or nearly caused a vehicle/pedestrian accident?","type":"boolean","required":true,"priority_weight":15}
        ]'::jsonb,
        TRUE
    ),
    (
        4, 'D', NULL, 1,
        '[
            {"key":"stagnant_water_present","label":"Is stagnant water or active mosquito larvae visible nearby?","type":"boolean","required":true,"priority_weight":15},
            {"key":"illness_cluster_reported","label":"Are multiple dengue/fever or food-borne illness cases reported nearby?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":25},
            {"key":"facility_type","label":"Type of affected premise","type":"select","options":["Residential Area","Public Toilet","Market / Eatery","School / Hospital Vicinity"],"required":true,"priority_weight":10}
        ]'::jsonb,
        TRUE
    ),
    (
        5, 'E', NULL, 1,
        '[
            {"key":"child_safety_hazard","label":"Is broken play equipment or sharp metal posing an injury risk?","type":"boolean","required":true,"priority_weight":20},
            {"key":"park_name","label":"Name of park or public ground","type":"text","required":true,"priority_weight":0},
            {"key":"tree_blocking_path","label":"Is a fallen branch blocking walkways or park entrances?","type":"boolean","required":false,"priority_weight":10}
        ]'::jsonb,
        TRUE
    ),
    (
        6, 'F', NULL, 1,
        '[
            {"key":"structural_collapse_risk","label":"Are visible cracks, tilting, or falling debris posing immediate collapse danger?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":30},
            {"key":"work_currently_ongoing","label":"Is unauthorized construction or encroachment actively ongoing right now?","type":"boolean","required":true,"priority_weight":15},
            {"key":"property_identifier","label":"Door number, plot number, or nearest cross-street","type":"text","required":true,"priority_weight":0}
        ]'::jsonb,
        TRUE
    ),
    (
        7, 'G', NULL, 1,
        '[
            {"key":"application_ref_no","label":"Existing application / acknowledgment reference number (if any)","type":"text","required":false,"priority_weight":0},
            {"key":"service_type","label":"Administrative service requested","type":"select","options":["Birth Certificate","Death Certificate","Property Tax","Trade License","Other Certificate"],"required":true,"priority_weight":5},
            {"key":"pending_days","label":"Days elapsed since original submission","type":"number","required":false,"priority_weight":15},
            {"key":"urgent_statutory_need","label":"Required urgently for school admission, passport, or pension verification?","type":"boolean","required":true,"priority_weight":10}
        ]'::jsonb,
        TRUE
    ),
    (
        8, 'A', 1, 1,
        '[
            {"key":"active_flooding","label":"Is pressurized water gushing onto the street?","type":"boolean","required":true,"emergency_trigger":true,"priority_weight":30},
            {"key":"pipe_size_estimate","label":"Estimated pipe category","type":"select","options":["Household Connection","Street Distribution Line","Main Trunk Pipeline"],"required":true,"priority_weight":20},
            {"key":"valve_shutoff_needed","label":"Does the street main valve require immediate isolation?","type":"boolean","required":true,"priority_weight":15}
        ]'::jsonb,
        TRUE
    ),
    (
        9, 'G', 19, 1,
        '[
            {"key":"hospital_or_home_birth","label":"Place of birth","type":"select","options":["Government Hospital","Private Hospital","Home Birth"],"required":true,"priority_weight":0},
            {"key":"registration_number","label":"Hospital / Municipal registration reference (if available)","type":"text","required":false,"priority_weight":0},
            {"key":"correction_required","label":"Is this a new issuance or correction of an existing certificate?","type":"select","options":["New Issuance","Name Addition","Spelling / Date Correction"],"required":true,"priority_weight":5}
        ]'::jsonb,
        TRUE
    )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 10. Ward-to-Department & Subdivision Routing Matrix (All 4 Wards x A-G = 28)
-- ============================================================================

INSERT INTO ward_category_routing (id, ward_id, category_code, department_id, subdivision_id) VALUES
    -- Ward 1: GCC Ward 136 (T. Nagar South, Zone IX)
    ( 1, 1, 'A', 1,  1),
    ( 2, 1, 'B', 2,  2),
    ( 3, 1, 'C', 3,  3),
    ( 4, 1, 'D', 4,  4),
    ( 5, 1, 'E', 5,  5),
    ( 6, 1, 'F', 6,  6),
    ( 7, 1, 'G', 7,  7),

    -- Ward 2: GCC Ward 173 (Adyar West, Zone XIII)
    ( 8, 2, 'A', 1,  8),
    ( 9, 2, 'B', 2,  9),
    (10, 2, 'C', 3, 10),
    (11, 2, 'D', 4, 11),
    (12, 2, 'E', 5, 12),
    (13, 2, 'F', 6, 13),
    (14, 2, 'G', 7, 14),

    -- Ward 3: Madurai Ward 24 (KK Nagar, Zone II)
    (15, 3, 'A', 1, 15),
    (16, 3, 'B', 2, 16),
    (17, 3, 'C', 3, 17),
    (18, 3, 'D', 4, 18),
    (19, 3, 'E', 5, 19),
    (20, 3, 'F', 6, 20),
    (21, 3, 'G', 7, 21),

    -- Ward 4: Madurai Ward 52 (West Masi & Town Hall, Zone IV)
    (22, 4, 'A', 1, 22),
    (23, 4, 'B', 2, 23),
    (24, 4, 'C', 3, 24),
    (25, 4, 'D', 4, 25),
    (26, 4, 'E', 5, 26),
    (27, 4, 'F', 6, 27),
    (28, 4, 'G', 7, 28)
ON CONFLICT (ward_id, category_code) DO NOTHING;

-- ============================================================================
-- 11. Complete FSM Role Transition Matrix (All 14 Statuses x 5 Roles)
-- Statuses:
--   SUBMITTED, UNDER_REVIEW, ASSIGNED, ACCEPTED, IN_PROGRESS, BLOCKED,
--   PENDING_VERIFICATION, RETURNED_FOR_REWORK, VERIFIED,
--   AWAITING_CITIZEN_CONFIRMATION, CLOSED, REOPENED, CANCELLED, DUPLICATE_LINKED
-- ============================================================================

INSERT INTO status_transitions (from_status, to_status, allowed_role, requires_reason, requires_proof_check) VALUES
    -- 1. From SUBMITTED
    ('SUBMITTED', 'UNDER_REVIEW',      'MAIN_OFFICE',  FALSE, FALSE),
    ('SUBMITTED', 'UNDER_REVIEW',      'SYSTEM_ADMIN', FALSE, FALSE),
    ('SUBMITTED', 'ASSIGNED',          'MAIN_OFFICE',  FALSE, FALSE),
    ('SUBMITTED', 'ASSIGNED',          'SYSTEM_ADMIN', FALSE, FALSE),
    ('SUBMITTED', 'DUPLICATE_LINKED',  'MAIN_OFFICE',  TRUE,  FALSE),
    ('SUBMITTED', 'DUPLICATE_LINKED',  'SYSTEM_ADMIN', TRUE,  FALSE),
    ('SUBMITTED', 'CANCELLED',         'CITIZEN',      TRUE,  FALSE),
    ('SUBMITTED', 'CANCELLED',         'MAIN_OFFICE',  TRUE,  FALSE),
    ('SUBMITTED', 'CANCELLED',         'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 2. From UNDER_REVIEW
    ('UNDER_REVIEW', 'ASSIGNED',         'MAIN_OFFICE',  FALSE, FALSE),
    ('UNDER_REVIEW', 'ASSIGNED',         'SYSTEM_ADMIN', FALSE, FALSE),
    ('UNDER_REVIEW', 'DUPLICATE_LINKED', 'MAIN_OFFICE',  TRUE,  FALSE),
    ('UNDER_REVIEW', 'DUPLICATE_LINKED', 'SYSTEM_ADMIN', TRUE,  FALSE),
    ('UNDER_REVIEW', 'CANCELLED',        'CITIZEN',      TRUE,  FALSE),
    ('UNDER_REVIEW', 'CANCELLED',        'MAIN_OFFICE',  TRUE,  FALSE),
    ('UNDER_REVIEW', 'CANCELLED',        'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 3. From ASSIGNED
    ('ASSIGNED', 'ACCEPTED',         'SUBDIVISION',  FALSE, FALSE),
    ('ASSIGNED', 'ACCEPTED',         'LOCAL_TEAM',   FALSE, FALSE),
    ('ASSIGNED', 'ACCEPTED',         'SYSTEM_ADMIN', FALSE, FALSE),
    ('ASSIGNED', 'UNDER_REVIEW',     'SUBDIVISION',  TRUE,  FALSE),
    ('ASSIGNED', 'UNDER_REVIEW',     'MAIN_OFFICE',  TRUE,  FALSE),
    ('ASSIGNED', 'UNDER_REVIEW',     'SYSTEM_ADMIN', TRUE,  FALSE),
    ('ASSIGNED', 'DUPLICATE_LINKED', 'MAIN_OFFICE',  TRUE,  FALSE),
    ('ASSIGNED', 'DUPLICATE_LINKED', 'SYSTEM_ADMIN', TRUE,  FALSE),
    ('ASSIGNED', 'CANCELLED',        'MAIN_OFFICE',  TRUE,  FALSE),
    ('ASSIGNED', 'CANCELLED',        'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 4. From ACCEPTED
    ('ACCEPTED', 'IN_PROGRESS', 'SUBDIVISION',  FALSE, FALSE),
    ('ACCEPTED', 'IN_PROGRESS', 'LOCAL_TEAM',   FALSE, FALSE),
    ('ACCEPTED', 'IN_PROGRESS', 'SYSTEM_ADMIN', FALSE, FALSE),
    ('ACCEPTED', 'BLOCKED',     'SUBDIVISION',  TRUE,  FALSE),
    ('ACCEPTED', 'BLOCKED',     'LOCAL_TEAM',   TRUE,  FALSE),
    ('ACCEPTED', 'BLOCKED',     'SYSTEM_ADMIN', TRUE,  FALSE),
    ('ACCEPTED', 'ASSIGNED',    'MAIN_OFFICE',  TRUE,  FALSE),
    ('ACCEPTED', 'ASSIGNED',    'SUBDIVISION',  TRUE,  FALSE),
    ('ACCEPTED', 'CANCELLED',   'MAIN_OFFICE',  TRUE,  FALSE),
    ('ACCEPTED', 'CANCELLED',   'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 5. From IN_PROGRESS
    ('IN_PROGRESS', 'PENDING_VERIFICATION', 'LOCAL_TEAM',   FALSE, TRUE),
    ('IN_PROGRESS', 'PENDING_VERIFICATION', 'SUBDIVISION',  FALSE, TRUE),
    ('IN_PROGRESS', 'PENDING_VERIFICATION', 'SYSTEM_ADMIN', FALSE, TRUE),
    ('IN_PROGRESS', 'BLOCKED',              'LOCAL_TEAM',   TRUE,  FALSE),
    ('IN_PROGRESS', 'BLOCKED',              'SUBDIVISION',  TRUE,  FALSE),
    ('IN_PROGRESS', 'BLOCKED',              'SYSTEM_ADMIN', TRUE,  FALSE),
    ('IN_PROGRESS', 'CANCELLED',            'MAIN_OFFICE',  TRUE,  FALSE),
    ('IN_PROGRESS', 'CANCELLED',            'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 6. From BLOCKED
    ('BLOCKED', 'IN_PROGRESS', 'LOCAL_TEAM',   TRUE, FALSE),
    ('BLOCKED', 'IN_PROGRESS', 'SUBDIVISION',  TRUE, FALSE),
    ('BLOCKED', 'IN_PROGRESS', 'MAIN_OFFICE',  TRUE, FALSE),
    ('BLOCKED', 'IN_PROGRESS', 'SYSTEM_ADMIN', TRUE, FALSE),
    ('BLOCKED', 'ASSIGNED',    'MAIN_OFFICE',  TRUE, FALSE),
    ('BLOCKED', 'ASSIGNED',    'SYSTEM_ADMIN', TRUE, FALSE),
    ('BLOCKED', 'CANCELLED',   'MAIN_OFFICE',  TRUE, FALSE),
    ('BLOCKED', 'CANCELLED',   'SYSTEM_ADMIN', TRUE, FALSE),

    -- 7. From PENDING_VERIFICATION
    ('PENDING_VERIFICATION', 'VERIFIED',            'MAIN_OFFICE',  FALSE, TRUE),
    ('PENDING_VERIFICATION', 'VERIFIED',            'SUBDIVISION',  FALSE, TRUE),
    ('PENDING_VERIFICATION', 'VERIFIED',            'SYSTEM_ADMIN', FALSE, TRUE),
    ('PENDING_VERIFICATION', 'RETURNED_FOR_REWORK', 'MAIN_OFFICE',  TRUE,  FALSE),
    ('PENDING_VERIFICATION', 'RETURNED_FOR_REWORK', 'SUBDIVISION',  TRUE,  FALSE),
    ('PENDING_VERIFICATION', 'RETURNED_FOR_REWORK', 'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 8. From RETURNED_FOR_REWORK
    ('RETURNED_FOR_REWORK', 'IN_PROGRESS', 'LOCAL_TEAM',   FALSE, FALSE),
    ('RETURNED_FOR_REWORK', 'IN_PROGRESS', 'SUBDIVISION',  FALSE, FALSE),
    ('RETURNED_FOR_REWORK', 'IN_PROGRESS', 'SYSTEM_ADMIN', FALSE, FALSE),
    ('RETURNED_FOR_REWORK', 'BLOCKED',     'LOCAL_TEAM',   TRUE,  FALSE),
    ('RETURNED_FOR_REWORK', 'BLOCKED',     'SUBDIVISION',  TRUE,  FALSE),
    ('RETURNED_FOR_REWORK', 'ASSIGNED',    'MAIN_OFFICE',  TRUE,  FALSE),
    ('RETURNED_FOR_REWORK', 'ASSIGNED',    'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 9. From VERIFIED
    ('VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'MAIN_OFFICE',  FALSE, TRUE),
    ('VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'SUBDIVISION',  FALSE, TRUE),
    ('VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'SYSTEM_ADMIN', FALSE, TRUE),
    ('VERIFIED', 'RETURNED_FOR_REWORK',           'MAIN_OFFICE',  TRUE,  FALSE),
    ('VERIFIED', 'CLOSED',                        'MAIN_OFFICE',  TRUE,  TRUE),
    ('VERIFIED', 'CLOSED',                        'SYSTEM_ADMIN', TRUE,  TRUE),

    -- 10. From AWAITING_CITIZEN_CONFIRMATION
    ('AWAITING_CITIZEN_CONFIRMATION', 'CLOSED',   'CITIZEN',      FALSE, FALSE),
    ('AWAITING_CITIZEN_CONFIRMATION', 'CLOSED',   'MAIN_OFFICE',  TRUE,  FALSE),
    ('AWAITING_CITIZEN_CONFIRMATION', 'CLOSED',   'SYSTEM_ADMIN', TRUE,  FALSE),
    ('AWAITING_CITIZEN_CONFIRMATION', 'REOPENED', 'CITIZEN',      TRUE,  FALSE),
    ('AWAITING_CITIZEN_CONFIRMATION', 'REOPENED', 'MAIN_OFFICE',  TRUE,  FALSE),
    ('AWAITING_CITIZEN_CONFIRMATION', 'REOPENED', 'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 11. From CLOSED
    ('CLOSED', 'REOPENED', 'CITIZEN',      TRUE, FALSE),
    ('CLOSED', 'REOPENED', 'MAIN_OFFICE',  TRUE, FALSE),
    ('CLOSED', 'REOPENED', 'SYSTEM_ADMIN', TRUE, FALSE),

    -- 12. From REOPENED
    ('REOPENED', 'UNDER_REVIEW', 'MAIN_OFFICE',  FALSE, FALSE),
    ('REOPENED', 'UNDER_REVIEW', 'SYSTEM_ADMIN', FALSE, FALSE),
    ('REOPENED', 'ASSIGNED',     'MAIN_OFFICE',  FALSE, FALSE),
    ('REOPENED', 'ASSIGNED',     'SYSTEM_ADMIN', FALSE, FALSE),
    ('REOPENED', 'CANCELLED',    'MAIN_OFFICE',  TRUE,  FALSE),
    ('REOPENED', 'CANCELLED',    'SYSTEM_ADMIN', TRUE,  FALSE),

    -- 13. From DUPLICATE_LINKED
    ('DUPLICATE_LINKED', 'UNDER_REVIEW', 'MAIN_OFFICE',  TRUE,  FALSE),
    ('DUPLICATE_LINKED', 'UNDER_REVIEW', 'SYSTEM_ADMIN', TRUE,  FALSE),
    ('DUPLICATE_LINKED', 'CLOSED',       'MAIN_OFFICE',  FALSE, FALSE),
    ('DUPLICATE_LINKED', 'CLOSED',       'SYSTEM_ADMIN', FALSE, FALSE),

    -- 14. From CANCELLED (Admin recovery)
    ('CANCELLED', 'UNDER_REVIEW', 'SYSTEM_ADMIN', TRUE, FALSE)
ON CONFLICT (from_status, to_status, allowed_role) DO NOTHING;

-- ============================================================================
-- 12. Test Users (5 Roles — bcrypt hashes verified for "Password@123")
-- ============================================================================

INSERT INTO users (
    id, full_name, email, phone, password_hash, role,
    municipality_id, subdivision_id, local_team_id, is_active
) VALUES
    (
        '11111111-1111-4111-8111-111111111101',
        'Arjun Sundaram',
        'citizen@municipal.gov.in',
        '+91-9840100001',
        '$2b$10$IsoLiUHr4cJmCLHqaHFRs.eLJgzGqnW1zbLmB0Sb1jiitqx4LY9IG',
        'CITIZEN',
        1, NULL, NULL, TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111102',
        'Priya Narayanan',
        'mainoffice@municipal.gov.in',
        '+91-9840100002',
        '$2b$10$UtI.z12bH3rdJOu17RlRGebCudEwUeAnn3nHph/Y7YYeuK0Pt2DFG',
        'MAIN_OFFICE',
        1, NULL, NULL, TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111103',
        'Karthik Subramanian',
        'subdivision@municipal.gov.in',
        '+91-9840100003',
        '$2b$10$6Oly3tgdwefqQ8Yiv/twQuEBEnHAFDAUXFqRsDZJGm6e8pwHCPx56',
        'SUBDIVISION',
        1, 1, NULL, TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111104',
        'Murugan Velayutham',
        'localteam@municipal.gov.in',
        '+91-9840100004',
        '$2b$10$LfLdlMC5yp4/bdWOZg35ieUvP3OtuBeMQxNcr32aii52WeJO.ibqe',
        'LOCAL_TEAM',
        1, 1, 1, TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111105',
        'Meenakshi Rajagopal',
        'admin@municipal.gov.in',
        '+91-9840100005',
        '$2b$10$MeehBabiY6PS033ZjcIAX.p9ZFaCiHMuFInOgOFtRUjPzrx36PMw.',
        'SYSTEM_ADMIN',
        NULL, NULL, NULL, TRUE
    )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 13. Sample Complaints (3 Realistic Initial Tickets Across Chennai & Madurai)
-- ============================================================================

INSERT INTO complaints (
    id, ticket_no, citizen_id, channel,
    category_code, subcategory_id,
    title, description,
    latitude, longitude, location_point, landmark,
    municipality_id, zone_id, ward_id, department_id, subdivision_id, assigned_team_id,
    status, is_emergency, priority_score, priority_band, priority_reason,
    checklist_responses, deadline_at, version, created_at, updated_at
) VALUES
    -- Sample 1: Chennai (T. Nagar) Emergency Water Main Burst — IN_PROGRESS
    (
        '22222222-2222-4222-8222-222222222201',
        'GCC-2026-000001',
        '11111111-1111-4111-8111-111111111101',
        'WEB',
        'A', 1,
        'Major drinking water main pipeline burst near Panagal Park',
        'A pressurized municipal water trunk pipe burst early morning along North Usman Road, flooding two traffic lanes and cutting off potable water supply to nearby apartments.',
        13.0405, 80.2337,
        ST_SetSRID(ST_MakePoint(80.2337, 13.0405), 4326),
        'Opposite Panagal Park Bus Stop, North Usman Road, T. Nagar',
        1, 1, 1, 1, 1, 1,
        'IN_PROGRESS', TRUE, 92.50, 'URGENT',
        '{"base_severity":40,"emergency_boost":30,"checklist_score":22.5,"factors":["active_flooding","trunk_pipeline","high_household_impact"]}'::jsonb,
        '{"active_flooding":true,"pipe_size_estimate":"Main Trunk Pipeline","valve_shutoff_needed":true,"affected_households":"50+"}'::jsonb,
        now() + interval '12 hours',
        4,
        now() - interval '6 hours',
        now() - interval '1 hour'
    ),

    -- Sample 2: Chennai (Adyar) Streetlight Outage via Voice Bot — SUBMITTED
    (
        '22222222-2222-4222-8222-222222222202',
        'GCC-2026-000002',
        '11111111-1111-4111-8111-111111111101',
        'VOICE_BOT',
        'C', 8,
        'Six consecutive streetlights out along Sardar Patel Road',
        'Reported via Tamil/English voice helpline: six LED streetlight poles between Gandhi Nagar bus stop and Adyar signal have been completely dark for three nights, creating a pedestrian crossing hazard.',
        13.0067, 80.2565,
        ST_SetSRID(ST_MakePoint(80.2565, 13.0067), 4326),
        'Near Gandhi Nagar Bus Stand, Sardar Patel Road, Adyar',
        1, 2, 2, 3, 10, NULL,
        'SUBMITTED', FALSE, 64.00, 'MEDIUM',
        '{"base_severity":30,"emergency_boost":0,"checklist_score":34.0,"factors":["arterial_road","multiple_poles_out","accident_risk"]}'::jsonb,
        '{"live_electrical_hazard":false,"road_type":"Arterial / Main Road","lights_out_count":6,"accident_risk":true}'::jsonb,
        now() + interval '46 hours',
        1,
        now() - interval '2 hours',
        now() - interval '2 hours'
    ),

    -- Sample 3: Madurai (KK Nagar) Overflowing Garbage Bin — PENDING_VERIFICATION
    (
        '22222222-2222-4222-8222-222222222203',
        'MDU-2026-000001',
        '11111111-1111-4111-8111-111111111101',
        'WEB',
        'B', 4,
        'Overflowing community waste bin outside KK Nagar Government School',
        'Municipal compactor bin has not been cleared for three days and waste is spilling across the school entrance footpath, causing foul odor and stray cattle crowding.',
        9.9352, 78.1448,
        ST_SetSRID(ST_MakePoint(78.1448, 9.9352), 4326),
        'Opposite Government Higher Secondary School, Alagar Kovil Main Road, KK Nagar',
        2, 3, 3, 2, 16, 8,
        'PENDING_VERIFICATION', FALSE, 58.25, 'MEDIUM',
        '{"base_severity":25,"emergency_boost":0,"checklist_score":33.25,"factors":["near_sensitive_zone","days_uncollected_3"]}'::jsonb,
        '{"near_sensitive_zone":true,"hazardous_or_carcass":false,"days_uncollected":3,"blocking_traffic":true}'::jsonb,
        now() + interval '6 hours',
        5,
        now() - interval '18 hours',
        now() - interval '30 minutes'
    )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 14. Seeded Lifecycle History, Assignment, Verification & Audit Records
-- ============================================================================

INSERT INTO status_history (id, complaint_id, from_status, to_status, changed_by, changed_role, reason, created_at) VALUES
    -- History for GCC-2026-000001
    ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', NULL,        'SUBMITTED',   '11111111-1111-4111-8111-111111111101', 'CITIZEN',     'Submitted via citizen web portal with GPS coordinates.', now() - interval '6 hours'),
    ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', 'SUBMITTED', 'ASSIGNED',    '11111111-1111-4111-8111-111111111102', 'MAIN_OFFICE', 'Emergency fast-track assignment to Zone IX Water Subdivision.', now() - interval '5 hours 30 minutes'),
    ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222201', 'ASSIGNED',  'ACCEPTED',    '11111111-1111-4111-8111-111111111103', 'SUBDIVISION', 'Accepted by Zone IX Water & Drainage Subdivision and dispatched T. Nagar Rapid Water Repair Crew.', now() - interval '5 hours'),
    ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222201', 'ACCEPTED',  'IN_PROGRESS', '11111111-1111-4111-8111-111111111104', 'LOCAL_TEAM',  'Isolated main street valve; excavation and pipe collar replacement underway.', now() - interval '1 hour'),

    -- History for GCC-2026-000002
    ('33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222202', NULL,        'SUBMITTED',   '11111111-1111-4111-8111-111111111101', 'CITIZEN',     'Submitted via multilingual voice bot intake.', now() - interval '2 hours'),

    -- History for MDU-2026-000001
    ('33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222203', NULL,         'SUBMITTED',            '11111111-1111-4111-8111-111111111101', 'CITIZEN',     'Submitted via citizen web portal.', now() - interval '18 hours'),
    ('33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222203', 'SUBMITTED',  'ASSIGNED',             '11111111-1111-4111-8111-111111111102', 'MAIN_OFFICE', 'Routed to Madurai Zone II Solid Waste Subdivision.', now() - interval '16 hours'),
    ('33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222203', 'ASSIGNED',   'ACCEPTED',             '11111111-1111-4111-8111-111111111105', 'SYSTEM_ADMIN','Acknowledged and scheduled for morning compactor shift.', now() - interval '14 hours'),
    ('33333333-3333-4333-8333-333333333309', '22222222-2222-4222-8222-222222222203', 'ACCEPTED',   'IN_PROGRESS',          '11111111-1111-4111-8111-111111111105', 'SYSTEM_ADMIN','KK Nagar Conservancy Squad deployed with tipper and bleaching powder.', now() - interval '3 hours'),
    ('33333333-3333-4333-8333-333333333310', '22222222-2222-4222-8222-222222222203', 'IN_PROGRESS','PENDING_VERIFICATION', '11111111-1111-4111-8111-111111111105', 'SYSTEM_ADMIN','Bin emptied, perimeter swept, disinfected, and completion photo uploaded.', now() - interval '30 minutes')
ON CONFLICT (id) DO NOTHING;

INSERT INTO assignment_history (id, complaint_id, assigned_by, subdivision_id, local_team_id, approved_deadline_at, reason, created_at) VALUES
    (
        '44444444-4444-4444-8444-444444444401',
        '22222222-2222-4222-8222-222222222201',
        '11111111-1111-4111-8111-111111111102',
        1, 1,
        now() + interval '12 hours',
        'Emergency water main burst in Ward 136; priority SLA shortened to 12 hours.',
        now() - interval '5 hours 30 minutes'
    ),
    (
        '44444444-4444-4444-8444-444444444402',
        '22222222-2222-4222-8222-222222222203',
        '11111111-1111-4111-8111-111111111102',
        16, 8,
        now() + interval '6 hours',
        'Assigned to KK Nagar Conservancy Squad due to school proximity.',
        now() - interval '16 hours'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO complaint_media (
    id, complaint_id, uploaded_by, media_stage,
    storage_bucket, object_key, file_name, mime_type, file_size_bytes, is_restricted
) VALUES
    (
        '55555555-5555-4555-8555-555555555501',
        '22222222-2222-4222-8222-222222222201',
        '11111111-1111-4111-8111-111111111101',
        'INTAKE',
        'complaint-media',
        'complaints/GCC-2026-000001/intake/water-burst-north-usman.jpg',
        'water-burst-north-usman.jpg',
        'image/jpeg',
        428640,
        FALSE
    ),
    (
        '55555555-5555-4555-8555-555555555502',
        '22222222-2222-4222-8222-222222222203',
        '11111111-1111-4111-8111-111111111105',
        'COMPLETION',
        'complaint-media',
        'complaints/MDU-2026-000001/completion/kk-nagar-bin-cleared.jpg',
        'kk-nagar-bin-cleared.jpg',
        'image/jpeg',
        312480,
        FALSE
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO verification_reports (
    id, complaint_id, submitted_by, subdivision_id,
    inspection_notes, work_summary, verification_status, created_at
) VALUES
    (
        '66666666-6666-4666-8666-666666666601',
        '22222222-2222-4222-8222-222222222203',
        '11111111-1111-4111-8111-111111111105',
        16,
        'Site inspected before and after clearance; footpath cleared and sanitized with bleaching powder.',
        'Compactor vehicle lifted 1.2 tonnes of accumulated solid waste, washed surrounding curb, and restored bin lid.',
        'PENDING',
        now() - interval '30 minutes'
    )
ON CONFLICT (id) DO NOTHING;

INSERT INTO audit_trail (id, actor_id, actor_role, entity_type, entity_id, action, old_values, new_values, created_at) VALUES
    (
        '77777777-7777-4777-8777-777777777701',
        '11111111-1111-4111-8111-111111111102',
        'MAIN_OFFICE',
        'complaint',
        '22222222-2222-4222-8222-222222222201',
        'EMERGENCY_ASSIGNMENT',
        '{"status":"SUBMITTED","assigned_team_id":null}'::jsonb,
        '{"status":"ASSIGNED","subdivision_id":1,"assigned_team_id":1,"priority_band":"URGENT"}'::jsonb,
        now() - interval '5 hours 30 minutes'
    )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 15. Synchronize SERIAL Sequences After Explicit ID Seeds
-- ============================================================================

SELECT setval(pg_get_serial_sequence('municipalities',        'id'), COALESCE((SELECT MAX(id) FROM municipalities),        1), true);
SELECT setval(pg_get_serial_sequence('departments',           'id'), COALESCE((SELECT MAX(id) FROM departments),           1), true);
SELECT setval(pg_get_serial_sequence('zones',                 'id'), COALESCE((SELECT MAX(id) FROM zones),                 1), true);
SELECT setval(pg_get_serial_sequence('wards',                 'id'), COALESCE((SELECT MAX(id) FROM wards),                 1), true);
SELECT setval(pg_get_serial_sequence('subdivisions',          'id'), COALESCE((SELECT MAX(id) FROM subdivisions),          1), true);
SELECT setval(pg_get_serial_sequence('local_teams',           'id'), COALESCE((SELECT MAX(id) FROM local_teams),           1), true);
SELECT setval(pg_get_serial_sequence('subcategories',         'id'), COALESCE((SELECT MAX(id) FROM subcategories),         1), true);
SELECT setval(pg_get_serial_sequence('checklist_templates',   'id'), COALESCE((SELECT MAX(id) FROM checklist_templates),   1), true);
SELECT setval(pg_get_serial_sequence('ward_category_routing', 'id'), COALESCE((SELECT MAX(id) FROM ward_category_routing), 1), true);
SELECT setval(pg_get_serial_sequence('status_transitions',    'id'), COALESCE((SELECT MAX(id) FROM status_transitions),    1), true);

COMMIT;
