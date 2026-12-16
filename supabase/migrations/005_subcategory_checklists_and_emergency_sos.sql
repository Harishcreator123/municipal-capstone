-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/005_subcategory_checklists_and_emergency_sos.sql
-- Purpose:
--   1. Create `emergency_contacts` table + seed starter duty control room
--      contacts for all 21 Tamil Nadu Municipal Corporations.
--   2. Add `is_sos_mode` & `citizen_callback_phone` to `complaints`, and
--      `subcategory_code` to `subcategories` & `checklist_templates`.
--   3. Split/rename legacy combined rows and upsert all 75 A1-H6 subcategories
--      with exact severities, SLAs, and subcategory codes.
--   4. Upsert tailored per-subcategory diagnostic `checklist_templates` for
--      every single subcategory A1 through H6 (keeping technical IDs optional).
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Schema Extensions (Idempotent)
-- ============================================================================

CREATE TABLE IF NOT EXISTS emergency_contacts (
    id              SERIAL PRIMARY KEY,
    municipality_id INTEGER REFERENCES municipalities(id) ON DELETE CASCADE,
    category_code   VARCHAR(4) NULL,
    wing_name       VARCHAR(120) NOT NULL,
    contact_person  VARCHAR(120) NULL,
    phone_number    VARCHAR(30) NOT NULL,
    notes           TEXT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by      UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_muni_cat
    ON emergency_contacts (municipality_id, category_code)
    WHERE is_active = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_emergency_contacts_muni_wing
    ON emergency_contacts (COALESCE(municipality_id, 0), LOWER(wing_name));

ALTER TABLE complaints
    ADD COLUMN IF NOT EXISTS is_sos_mode BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS citizen_callback_phone VARCHAR(30) NULL;

ALTER TABLE subcategories
    ADD COLUMN IF NOT EXISTS subcategory_code VARCHAR(10) NULL;

ALTER TABLE checklist_templates
    ADD COLUMN IF NOT EXISTS subcategory_code VARCHAR(10) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_subcategories_code
    ON subcategories (subcategory_code)
    WHERE subcategory_code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_checklist_templates_subcat_id
    ON checklist_templates (subcategory_id)
    WHERE subcategory_id IS NOT NULL;

-- ============================================================================
-- 2. Seed Starter Emergency Duty Control Room Numbers for All 21 TN Corporations
-- ============================================================================

INSERT INTO emergency_contacts (
    municipality_id, category_code, wing_name, contact_person, phone_number, notes, is_active
)
SELECT
    m.id,
    seed.category_code,
    seed.wing_name,
    m.code || ' ' || seed.duty_role AS contact_person,
    seed.phone_number,
    seed.notes || ' (' || m.name || ')' AS notes,
    TRUE
FROM municipalities m
CROSS JOIN (
    VALUES
        ('H', 'Fire & Rescue Control Room',               'Station Fire Officer (24x7)',       '101',          'Immediate fire suppression, smoke, LPG leak, and rescue dispatch'),
        ('C', 'TNEB / Electrical Emergency Squad',        'Duty Assistant Engineer (TANGEDCO)','1912',         'Live fallen wires, sparking transformers, and street electrical hazards'),
        ('A', 'Water & Sewerage Emergency Response',      'Duty Water Supply Engineer',        '1916',         'Trunk water main burst, sewage flooding, and open manhole isolation'),
        (NULL,'Municipal Disaster Control Room',          'Corporation Duty Control Officer',  '1913',         '24x7 Municipal Emergency Operations Center & civic helpline')
) AS seed(category_code, wing_name, duty_role, phone_number, notes)
WHERE m.is_active = TRUE
ON CONFLICT (COALESCE(municipality_id, 0), LOWER(wing_name)) DO NOTHING;

-- ============================================================================
-- 3. Safely Rename Legacy Combined Subcategories Before Upserting A1-H6
-- ============================================================================

UPDATE subcategories
SET name = 'Exposed Live Cable / Fallen Pole',
    subcategory_code = 'C3',
    default_severity = 5,
    sla_hours = 4,
    is_active = TRUE
WHERE category_code = 'C'
  AND name = 'Exposed Live Cable / Fallen Pole / Road Cave-In'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'C' AND name = 'Exposed Live Cable / Fallen Pole'
  );

UPDATE subcategories
SET name = 'Property Tax Assessment / Name Transfer',
    subcategory_code = 'G3',
    default_severity = 2,
    sla_hours = 96,
    is_active = TRUE
WHERE category_code = 'G'
  AND name = 'Property Tax Assessment / Trade License Grievance'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'G' AND name = 'Property Tax Assessment / Name Transfer'
  );

-- Align slightly varied legacy labels from migration 003 so zero duplicates are created
UPDATE subcategories
SET name = 'Daytime Streetlight Fault - Lights Left On'
WHERE category_code = 'C'
  AND name = 'Daytime Streetlight Fault (Lights Left On)'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'C' AND name = 'Daytime Streetlight Fault - Lights Left On'
  );

UPDATE subcategories
SET name = 'Vector-Borne Disease Cluster - Dengue / Malaria'
WHERE category_code = 'D'
  AND name = 'Vector-Borne Disease Cluster (Dengue / Malaria)'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'D' AND name = 'Vector-Borne Disease Cluster - Dengue / Malaria'
  );

UPDATE subcategories
SET name = 'Rainwater Harvesting - RWH Non-Compliance'
WHERE category_code = 'F'
  AND name = 'Rainwater Harvesting (RWH) Non-Compliance'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'F' AND name = 'Rainwater Harvesting - RWH Non-Compliance'
  );

UPDATE subcategories
SET name = 'Transformer Spark / Short-Circuit Hazard'
WHERE category_code = 'H'
  AND name = 'Transformer Spark / Short Circuit Hazard'
  AND NOT EXISTS (
      SELECT 1 FROM subcategories
      WHERE category_code = 'H' AND name = 'Transformer Spark / Short-Circuit Hazard'
  );

-- ============================================================================
-- 4. Upsert Complete A1-H6 Subcategory Matrix (75 Active Subcategories)
-- ============================================================================

INSERT INTO subcategories (category_code, subcategory_code, name, default_severity, sla_hours, is_active)
VALUES
    -- Category A: Water Supply & Drainage (A1-A10)
    ('A', 'A1',  'Pipeline Leakage / Main Burst',                       4, 12,  TRUE),
    ('A', 'A2',  'No Water Supply / Low Pressure',                      3, 24,  TRUE),
    ('A', 'A3',  'Sewage Overflow / Blocked Stormwater Drain',          4, 12,  TRUE),
    ('A', 'A4',  'Contaminated Water / Foul-Smelling Supply',           5, 6,   TRUE),
    ('A', 'A5',  'Missing / Broken Manhole Cover',                      5, 6,   TRUE),
    ('A', 'A6',  'Waterlogging / Street Flooding',                      4, 8,   TRUE),
    ('A', 'A7',  'Water Billing / Meter Discrepancy',                   2, 72,  TRUE),
    ('A', 'A9',  'Illegal Water / Sewage Connection',                   3, 48,  TRUE),
    ('A', 'A10', 'Public Tap / Handpump / Sump Fault',                  3, 24,  TRUE),
    ('A', 'A8',  'Other / Unlisted Issue (Specify Problem)',            2, 24,  TRUE),

    -- Category B: Solid Waste & Sanitation (B1-B10)
    ('B', 'B1',  'Uncollected Garbage / Overflowing Bin',               3, 24,  TRUE),
    ('B', 'B2',  'Illegal Dumping / Construction Debris',               2, 48,  TRUE),
    ('B', 'B3',  'Dead Animal Carcass / Biohazard Waste',               5, 6,   TRUE),
    ('B', 'B4',  'Open Garbage Burning / Toxic Smoke',                  4, 6,   TRUE),
    ('B', 'B5',  'Missed Door-to-Door Collection',                      2, 24,  TRUE),
    ('B', 'B6',  'Damaged / Missing Dustbin',                           2, 48,  TRUE),
    ('B', 'B7',  'Silted Roadside Drain / Open Gutter Blockage',        3, 24,  TRUE),
    ('B', 'B9',  'Lack of Street Sweeping / Public Area Cleaning',      2, 48,  TRUE),
    ('B', 'B10', 'Biomedical / Hazardous Industrial Waste Dumping',     5, 6,   TRUE),
    ('B', 'B8',  'Other / Unlisted Issue (Specify Problem)',            2, 24,  TRUE),

    -- Category C: Roads & Streetlights (C1-C10)
    ('C', 'C1',  'Deep Pothole / Damaged Carriageway',                  3, 48,  TRUE),
    ('C', 'C2',  'Non-Functional Streetlight / Dark Stretch',           3, 24,  TRUE),
    ('C', 'C3',  'Exposed Live Cable / Fallen Pole',                    5, 4,   TRUE),
    ('C', 'C4',  'Broken Footpath / Damaged Pedestrian Walkway',        3, 72,  TRUE),
    ('C', 'C5',  'Open Utility Trench / Unbarricaded Digging',          5, 6,   TRUE),
    ('C', 'C6',  'Missing Traffic Sign / Damaged Speed Breaker',        3, 48,  TRUE),
    ('C', 'C7',  'Daytime Streetlight Fault - Lights Left On',          2, 24,  TRUE),
    ('C', 'C9',  'Road Cave-In / Sinkhole',                             5, 6,   TRUE),
    ('C', 'C10', 'Malfunctioning Traffic Signal / Blinker',             4, 6,   TRUE),
    ('C', 'C8',  'Other / Unlisted Issue (Specify Problem)',            2, 48,  TRUE),

    -- Category D: Public Health & Sanitation (D1-D10)
    ('D', 'D1',  'Mosquito Breeding / Fogging Request',                 3, 24,  TRUE),
    ('D', 'D2',  'Stray Dog Menace / Public Safety Risk',               4, 24,  TRUE),
    ('D', 'D3',  'Unhygienic Public Toilet',                            3, 12,  TRUE),
    ('D', 'D4',  'Food Safety Violation / Adulteration',                4, 24,  TRUE),
    ('D', 'D5',  'Stray Cattle on Roads',                               3, 12,  TRUE),
    ('D', 'D6',  'Vector-Borne Disease Cluster - Dengue / Malaria',     5, 6,   TRUE),
    ('D', 'D7',  'Rodent Infestation in Public Area',                   3, 36,  TRUE),
    ('D', 'D9',  'Open Defecation / Public Urination Spot',             3, 24,  TRUE),
    ('D', 'D10', 'Unhygienic Slaughterhouse / Meat Shop Waste',         4, 12,  TRUE),
    ('D', 'D8',  'Other / Unlisted Issue (Specify Problem)',            2, 36,  TRUE),

    -- Category E: Parks & Public Spaces (E1-E10)
    ('E', 'E1',  'Broken Play Equipment / Park Bench Damage',           3, 48,  TRUE),
    ('E', 'E2',  'Overgrown Vegetation / Fallen Tree Branch',           2, 48,  TRUE),
    ('E', 'E3',  'Leaning Tree Pruning / Fall Hazard',                  4, 12,  TRUE),
    ('E', 'E4',  'Open Gym Equipment Damage',                           2, 72,  TRUE),
    ('E', 'E5',  'Park Encroachment / Misuse',                          3, 72,  TRUE),
    ('E', 'E6',  'Park Lighting Fault',                                 3, 24,  TRUE),
    ('E', 'E7',  'Park Water / Toilet Facility Fault',                  3, 24,  TRUE),
    ('E', 'E9',  'Broken Park Gate / Boundary Wall / Fencing',          2, 72,  TRUE),
    ('E', 'E10', 'Public Fountain / Water Body Maintenance',            2, 72,  TRUE),
    ('E', 'E8',  'Other / Unlisted Issue (Specify Problem)',            2, 72,  TRUE),

    -- Category F: Urban Planning & Building Regulation (F1-F10)
    ('F', 'F1',  'Unauthorized Construction / Setback Violation',       3, 120, TRUE),
    ('F', 'F2',  'Footpath or Public Road Encroachment',                3, 72,  TRUE),
    ('F', 'F3',  'Dilapidated / Structurally Unsafe Building',          5, 6,   TRUE),
    ('F', 'F4',  'Illegal Hoardings / Banners',                         3, 48,  TRUE),
    ('F', 'F5',  'Road Construction Debris Dumping',                    3, 48,  TRUE),
    ('F', 'F6',  'Residential / Commercial Noise Nuisance',             3, 24,  TRUE),
    ('F', 'F7',  'Rainwater Harvesting - RWH Non-Compliance',           2, 120, TRUE),
    ('F', 'F9',  'Unauthorized Commercial Activity in Residential Zone',3, 96,  TRUE),
    ('F', 'F10', 'Illegal Tree Felling / Cutting Without Permission',   4, 24,  TRUE),
    ('F', 'F8',  'Other / Unlisted Issue (Specify Problem)',            2, 120, TRUE),

    -- Category G: Civic Administrative Services (G1-G9)
    ('G', 'G1',  'Birth Certificate Issuance / Name Correction',        2, 72,  TRUE),
    ('G', 'G2',  'Death Certificate Issuance / Correction',             2, 72,  TRUE),
    ('G', 'G3',  'Property Tax Assessment / Name Transfer',             2, 96,  TRUE),
    ('G', 'G4',  'Water / Sewerage Tax Error',                          2, 72,  TRUE),
    ('G', 'G5',  'Grievance Re-Open Appeal',                            3, 48,  TRUE),
    ('G', 'G6',  'RTI Delay / Service Charter Breach',                  3, 72,  TRUE),
    ('G', 'G8',  'Trade License Issuance / Renewal Delay',              2, 96,  TRUE),
    ('G', 'G9',  'Community Hall / Crematorium Booking & Service Issue',2, 48,  TRUE),
    ('G', 'G7',  'Other / Unlisted Issue (Specify Problem)',            2, 72,  TRUE),

    -- Category H: Fire Services & Emergency Rescue (H1-H6)
    ('H', 'H1',  'Active Fire / Smoke Emergency',                       5, 1,   TRUE),
    ('H', 'H2',  'Blocked Fire Exit / Fire NOC Violation',              4, 12,  TRUE),
    ('H', 'H3',  'Transformer Spark / Short-Circuit Hazard',            5, 2,   TRUE),
    ('H', 'H5',  'LPG Gas Leak / Chemical Spill Emergency',             5, 1,   TRUE),
    ('H', 'H6',  'Person / Animal Trapped in Lift, Well, or Floodwater',5, 1,   TRUE),
    ('H', 'H4',  'Other / Unlisted Issue (Specify Problem)',            4, 2,   TRUE)
ON CONFLICT (category_code, name) DO UPDATE
SET subcategory_code = EXCLUDED.subcategory_code,
    default_severity = EXCLUDED.default_severity,
    sla_hours        = EXCLUDED.sla_hours,
    is_active        = TRUE;

-- ============================================================================
-- 5. Tailored Subcategory-Specific Diagnostic Checklists (A1-H6)
--    Technical IDs (pole numbers, consumer numbers, etc.) remain optional.
-- ============================================================================

WITH template_defs(sub_code, questions_json) AS (
    VALUES
    -- -------------------- CATEGORY A (Water Supply & Drainage) --------------------
    ('A1', '[
        {"id":"water_gushing_road","label":"Is pressurized water gushing onto the road or flooding homes?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pipe_type","label":"Estimated pipeline size","type":"select","options":["Household Connection","Street Distribution Pipe","Main Trunk Pipeline"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"valve_shutoff_needed","label":"Does the street main valve need immediate shutoff?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is the burst near a school, hospital, or main arterial road?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A2', '[
        {"id":"complete_outage_48h","label":"Has there been zero water supply for over 48 hours?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"Estimated affected households","type":"select","options":["Single House","2-10 Houses","Entire Street","Multiple Streets / 50+"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"consumer_no","label":"Water Consumer / Connection No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('A3', '[
        {"id":"sewage_entering_homes","label":"Is raw sewage entering homes, drinking sumps, or schools?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"overflow_duration_hours","label":"Approximate hours of continuous overflow","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is overflow outside a hospital, school, or food market?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A4', '[
        {"id":"sewage_mix_suspected","label":"Does drinking water smell of sewage or look visibly muddy/colored?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"illness_reported","label":"Have residents reported stomach illness or vomiting after consumption?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"How many households receive contaminated water?","type":"select","options":["Single Tap","2-10 Houses","Entire Street","50+ Houses"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A5', '[
        {"id":"open_deep_pit","label":"Is the manhole completely uncovered or collapsed on a live road/footpath?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Location of open manhole","type":"select","options":["Main / Bus Route Road","Residential Street","Footpath / School Zone"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"barricaded","label":"Has any temporary warning barricade been placed?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A6', '[
        {"id":"knee_deep_flooding","label":"Is floodwater above knee-level or stalling vehicles/entering homes?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"electrical_box_submerged","label":"Are nearby electrical pillar boxes or transformers partially submerged?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"drain_blocked","label":"Is a clogged stormwater grating visibly causing the stagnation?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A7', '[
        {"id":"issue_type","label":"Type of billing / meter discrepancy","type":"select","options":["Sudden High Bill","Faulty / Stopped Meter","Payment Not Reflected","Wrong Tariff Category"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"consumer_no","label":"Water Consumer / Assessment Number (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"disconnection_threat","label":"Has a disconnection notice been issued due to this error?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A9', '[
        {"id":"sewage_into_stormwater","label":"Is illegal sewage being discharged into stormwater drains or open streets?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"connection_type","label":"Suspected violation type","type":"select","options":["Unauthorized Water Tap / Motor Pumping","Illegal Sewage Line Into Drain","Commercial Diversion"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"door_or_plot_ref","label":"Nearest door number or plot landmark (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('A10', '[
        {"id":"only_water_source","label":"Is this public tap/handpump the sole drinking water source for nearby families?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fault_nature","label":"Nature of fault","type":"select","options":["No Water Flow","Broken Tap / Continuous Wastage","Damaged Handpump Handle","Contaminated Sump"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"water_wasting","label":"Is treated drinking water continuously overflowing and going to waste?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A8', '[
        {"id":"active_safety_risk","label":"Does this unlisted water/drainage issue pose an immediate safety or flooding hazard?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"Estimated affected area","type":"select","options":["Single Premise","Street Level","Entire Locality"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY B (Solid Waste & Sanitation) --------------------
    ('B1', '[
        {"id":"days_uncollected","label":"Number of days garbage has remained uncollected","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is the overflowing bin within 100m of a school, hospital, or market?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"blocking_road","label":"Is garbage spilling onto the carriageway and blocking traffic?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B2', '[
        {"id":"blocking_carriageway","label":"Is construction debris blocking road traffic or stormwater drains?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"dump_volume","label":"Approximate dump size","type":"select","options":["Few Bags / Small Pile","Single Tipper Load","Multiple Truckloads"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"repeat_hotspot","label":"Is this a recurring illegal dumping hotspot?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B3', '[
        {"id":"decomposing_near_public","label":"Is the dead animal carcass decomposing near homes, schools, or water sources?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"animal_size","label":"Approximate carcass size","type":"select","options":["Small (Dog / Cat / Bird)","Large (Cow / Buffalo / Horse)","Multiple Carcasses"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"blocking_road","label":"Is it lying directly on a main traffic lane?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B4', '[
        {"id":"active_toxic_smoke","label":"Is garbage actively burning right now with thick plastic/chemical smoke?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is smoke blowing into residences, schools, or hospitals?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fire_spread_risk","label":"Could the fire spread to nearby parked vehicles, trees, or huts?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('B5', '[
        {"id":"missed_days","label":"Consecutive days collection vehicle was missed","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"scope","label":"Scope of missed service","type":"select","options":["Single House","Entire Street","Apartment / Gated Cluster"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B6', '[
        {"id":"bin_status","label":"Condition of community dustbin","type":"select","options":["Completely Missing","Broken Bottom / Leaking Leachate","Lid Damaged / Overturned"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"near_sensitive_zone","label":"Located near a market, school, or busy bus stop?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B7', '[
        {"id":"stagnant_overflow","label":"Is silted gutter water overflowing onto the street or breeding mosquitoes?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"drain_length_m","label":"Approximate blocked stretch (meters, optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B9', '[
        {"id":"days_unswept","label":"Days since street/public area was last swept","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"area_type","label":"Type of public area","type":"select","options":["Residential Street","Market / Commercial Stretch","Bus Stand / Transit Hub","School / Hospital Frontage"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B10', '[
        {"id":"sharps_or_chemical_exposed","label":"Are medical syringes, blood waste, or chemical drums exposed in public?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_water_or_school","label":"Is hazardous waste near a water body, park, or school?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"suspected_source","label":"Suspected source (clinic / workshop / unknown, optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('B8', '[
        {"id":"biohazard_or_fire","label":"Does this unlisted sanitation issue involve biohazard waste or active burning?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it near a school, hospital, or crowded market?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY C (Roads & Streetlights) --------------------
    ('C1', '[
        {"id":"accident_risk","label":"Has this deep pothole caused or nearly caused two-wheeler/pedestrian accidents?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Type of road affected","type":"select","options":["Arterial / Main Road","Bus Route Road","Residential Street","School / Hospital Approach"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"water_filled","label":"Is the pothole hidden under stagnant rainwater?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('C2', '[
        {"id":"lights_out_count","label":"Number of consecutive streetlight poles not working","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"safety_hotspot","label":"Is this a dark bus stop, women/pedestrian transit stretch, or school road?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pole_number","label":"Streetlight Pole Number (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C3', '[
        {"id":"live_sparks_or_sagging","label":"Are live electric cables sparking, touching water, or sagging at pedestrian height?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pole_fallen_on_road","label":"Has an electric/streetlight pole fallen onto a road or vehicle?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pole_number","label":"Pole / Pillar Box Number (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C4', '[
        {"id":"elderly_or_school_risk","label":"Are exposed iron rods or broken slabs endangering pedestrians near schools/hospitals?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pedestrians_forced_onto_road","label":"Does the damage force pedestrians to walk on fast-moving road lanes?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('C5', '[
        {"id":"unbarricaded_deep_trench","label":"Is an unbarricaded deep utility trench left open without warning lights at night?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Location of open trench","type":"select","options":["Main / Bus Route Road","Residential Street","Footpath / School Gate"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"agency_name","label":"Utility agency name if visible (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C6', '[
        {"id":"hazard_type","label":"Issue type","type":"select","options":["Unmarked / Broken Speed Breaker","Missing School Zone / Pedestrian Sign","Damaged Road Divider / Reflector"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"near_sensitive_zone","label":"Located near a school, hospital, or blind junction?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('C7', '[
        {"id":"poles_affected","label":"Approximate number of lights staying ON during daytime","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"pole_number","label":"Nearest Pole / Timer Box ID (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C9', '[
        {"id":"active_road_collapse","label":"Is the carriageway actively caving in or widening under traffic?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Road classification","type":"select","options":["Arterial / Main Road","Bus Route Road","Residential Street"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"approx_width_m","label":"Estimated sinkhole diameter (meters, optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('C10', '[
        {"id":"collision_risk_junction","label":"Are conflicting green lights or a dead signal causing immediate collision risk?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"signal_state","label":"Observed signal failure","type":"select","options":["Completely Off","Stuck on Single Color","Conflicting / Rapid Blinking","Damaged Pole / Head"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"junction_name","label":"Junction / Signal Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C8', '[
        {"id":"immediate_traffic_or_electrical_danger","label":"Does this unlisted road/lighting problem pose an immediate electrical or accident danger?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Road type","type":"select","options":["Main Road","Residential Street","Footpath / Alley"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY D (Public Health & Sanitation) --------------------
    ('D1', '[
        {"id":"stagnant_larvae_visible","label":"Is stagnant water or visible mosquito breeding present?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fever_cases_nearby","label":"Have fever or dengue cases been reported in nearby houses?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"fogging_overdue_weeks","label":"Weeks since last municipal fogging (optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D2', '[
        {"id":"bite_or_rabies_incident","label":"Has a dog bite occurred or is an animal showing suspected rabies symptoms?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is the stray pack near a school, park, or hospital entrance?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pack_size","label":"Approximate number of dogs","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D3', '[
        {"id":"toilet_issue","label":"Primary hygiene issue","type":"select","options":["No Water / Choked Drains","Unattended / Filthy Floor","Broken Doors / No Lighting","Overcharging / Locked During Hours"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"high_footfall","label":"Located at a bus stand, market, or hospital frontage?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('D4', '[
        {"id":"illness_cluster","label":"Have customers fallen ill after consuming food from this premise?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"violation_type","label":"Nature of food safety violation","type":"select","options":["Spoiled / Adulterated Food","Unhygienic Kitchen / Pests","Expired Packaged Goods","Contaminated Street Water/Ice"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fssai_or_shop_name","label":"Shop / Eatery Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('D5', '[
        {"id":"blocking_fast_traffic","label":"Are stray cattle blocking arterial traffic or causing accident risk?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"aggressive_or_injured","label":"Is any animal injured or behaving aggressively toward pedestrians?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('D6', '[
        {"id":"confirmed_cases_count","label":"Approximate number of suspected/confirmed dengue or malaria cases nearby","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"hospitalizations_or_children","label":"Are multiple children or hospitalized cases affected in this street?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"breeding_source","label":"Suspected breeding source (open sump, vacant plot, tyres, etc.)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D7', '[
        {"id":"near_food_or_hospital","label":"Is rodent infestation inside a public market, school, or hospital zone?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"burrows_damaging_paths","label":"Are rat burrows damaging footpaths or underground drains?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D9', '[
        {"id":"near_sensitive_zone","label":"Is this spot adjacent to a school, temple, bus stop, or residential compound?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"public_toilet_unavailable","label":"Is there a lack of functional public toilet nearby?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D10', '[
        {"id":"blood_waste_in_open_drain","label":"Is slaughterhouse waste/blood being dumped into open drains or streets?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Located near residential homes, schools, or water bodies?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('D8', '[
        {"id":"public_health_emergency","label":"Does this unlisted health issue pose an immediate infection or bite hazard?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Located near a school, hospital, or crowded market?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY E (Parks & Public Spaces) --------------------
    ('E1', '[
        {"id":"child_injury_risk","label":"Is sharp metal or broken play equipment posing an immediate injury risk to children?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"park_name","label":"Name of Park / Playfield","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E2', '[
        {"id":"blocking_walkway","label":"Are fallen branches blocking walkways, park gates, or sightlines?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Name of Park / Avenue (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E3', '[
        {"id":"imminent_fall_risk","label":"Is the leaning tree uprooting or threatening overhead wires, homes, or traffic?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_power_lines","label":"Are branches touching live overhead electric lines?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('E4', '[
        {"id":"sharp_or_detached_parts","label":"Are loose weights or broken welds creating an injury risk for users?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park / Open Gym Name","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E5', '[
        {"id":"commercial_or_permanent_encroachment","label":"Is permanent construction, illegal parking, or commercial vending occupying park land?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E6', '[
        {"id":"park_completely_dark","label":"Is the park or walking track completely dark after sunset, causing safety concerns?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"exposed_wiring","label":"Are any park lamp junction boxes open with exposed wires?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('E7', '[
        {"id":"facility_fault","label":"Type of facility issue","type":"select","options":["Drinking Water Cooler Broken","Park Toilet Locked / Unclean","Pipeline Leaking Inside Park"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"park_name","label":"Park Name","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E9', '[
        {"id":"stray_or_vehicle_entry","label":"Does the broken gate/fence allow stray animals or vehicles onto play areas?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E10', '[
        {"id":"stagnant_mosquito_risk","label":"Is the non-working fountain/pond holding stagnant water breeding mosquitoes?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"site_name","label":"Fountain / Park / Pond Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E8', '[
        {"id":"immediate_safety_risk","label":"Does this unlisted park/public-space issue pose an immediate safety hazard?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"park_name","label":"Park or Public Space Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),

    -- -------------------- CATEGORY F (Urban Planning & Building Regulation) --------------------
    ('F1', '[
        {"id":"work_ongoing_now","label":"Is unauthorized construction actively ongoing right now?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"safety_setback_risk","label":"Does the construction block emergency/fire tender access or endanger neighboring walls?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"Door / Plot Number (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F2', '[
        {"id":"blocking_emergency_access","label":"Does the encroachment block pedestrian footpaths, traffic lanes, or emergency vehicles?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"encroachment_type","label":"Type of encroachment","type":"select","options":["Shop Extension / Ramp","Permanent Shed / Wall","Abandoned Vehicles / Commercial Storage"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F3', '[
        {"id":"falling_concrete_or_cracks","label":"Are slabs falling, deep structural cracks widening, or walls tilting right now?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"occupied_or_public_road","label":"Is the unsafe building occupied or bordering a busy road/school?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"Building Name / Door No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F4', '[
        {"id":"unstable_fall_risk","label":"Is the illegal hoarding loose, overhanging traffic, or obstructing traffic signals?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"hoarding_type","label":"Type of installation","type":"select","options":["Large Rooftop / Roadside Hoarding","Illegal Flex Banner on Poles","Footpath Digital Board"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F5', '[
        {"id":"blocking_road_or_drain","label":"Are sand/bricks/rubble blocking road traffic or stormwater inlets?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"dust_or_accident_hazard","label":"Is unbarricaded material causing skidding or severe dust near homes/schools?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('F6', '[
        {"id":"night_time_violation","label":"Is excessive noise occurring during quiet night hours (10 PM - 6 AM)?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"noise_source","label":"Primary source of noise","type":"select","options":["Loudspeakers / DJ","Night Construction / Machinery","Industrial Generator / Workshop"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F7', '[
        {"id":"building_type","label":"Type of property lacking RWH","type":"select","options":["Apartment Complex","Commercial Building","Institution / Office","Individual Plot"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"door_plot_ref","label":"Building Name / Door No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F9', '[
        {"id":"hazard_storage_involved","label":"Does the unauthorized commercial activity involve flammable storage, heavy fumes, or severe traffic jam?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"activity_type","label":"Type of commercial activity","type":"select","options":["Workshop / Warehouse","Late-Night Eatery / Kitchen","Heavy Goods Loading Hub","Other Commercial Use"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F10', '[
        {"id":"cutting_happening_now","label":"Is unauthorized tree cutting actively taking place right now?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"trees_affected","label":"Number of trees being felled/damaged","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F8', '[
        {"id":"immediate_structural_danger","label":"Does this unlisted building/planning issue pose an immediate collapse or public danger?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"Door / Plot Reference (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),

    -- -------------------- CATEGORY G (Civic Administrative Services) --------------------
    ('G1', '[
        {"id":"request_type","label":"Type of Birth Certificate request","type":"select","options":["New Issuance","Child Name Addition","Spelling / Date Correction","Digital Copy Missing Online"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"Application / Hospital Registration No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"urgent_statutory_need","label":"Urgently required for school admission or passport deadline?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G2', '[
        {"id":"request_type","label":"Type of Death Certificate request","type":"select","options":["New Issuance","Name / Date Spelling Correction","Legal Heir / Digital Download Issue"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"Application / Registration Reference No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"pending_days","label":"Days elapsed since submission (optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G3', '[
        {"id":"tax_issue_type","label":"Property tax issue type","type":"select","options":["Name Transfer / Mutation Delay","Wrong Built-Up Area / Over-Assessment","Online Payment Not Credited","New Property Assessment"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"assessment_no","label":"Property Tax Assessment No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G4', '[
        {"id":"error_type","label":"Type of water/sewerage tax error","type":"select","options":["Double Billing / Duplicate Demand","Wrong Sewerage Charge","Payment Receipt Not Updated"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"consumer_no","label":"CMC / Consumer Connection Number (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G5', '[
        {"id":"previous_ticket_no","label":"Previous Complaint Ticket No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"closed_without_work","label":"Was the previous complaint marked CLOSED without resolving the issue on site?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G6', '[
        {"id":"rti_ref_no","label":"RTI / Service Application Reference No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"overdue_30_days","label":"Has the 30-day statutory RTI/Citizen Charter window expired?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G8', '[
        {"id":"license_action","label":"Trade License action requested","type":"select","options":["New Trade License Delay","Annual Renewal Delay","Fee / Category Correction"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"License / Application No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G9', '[
        {"id":"facility_type","label":"Civic facility involved","type":"select","options":["Community Hall Booking / Refund","Crematorium / Burial Ground Maintenance","Slot / Certificate Delay"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"booking_ref_no","label":"Booking Reference No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G7', '[
        {"id":"application_ref_no","label":"Existing Application / Receipt Reference No. (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"pending_days","label":"Days elapsed since initial request (optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY H (Fire Services & Emergency Rescue) --------------------
    ('H1', '[
        {"id":"active_flames_or_smoke","label":"Are active flames or thick smoke visible right now?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"people_trapped","label":"Are people trapped inside or unable to evacuate?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"premise_type","label":"Type of affected premise","type":"select","options":["Residential Building","Commercial / Market","Hospital / School","Vehicle / Open Ground","Industrial / Warehouse"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fire_tender_access","label":"Road width for fire tender entry (optional)","type":"select","options":["Wide Main Road","Narrow Street","Blocked / Encroached Access"],"required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H2', '[
        {"id":"exit_locked_in_crowded_building","label":"Are fire exits locked/blocked in an active school, hospital, theatre, or mall?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"violation_type","label":"Observed Fire Safety / NOC Violation","type":"select","options":["Blocked / Locked Fire Exit","Missing / Expired Extinguishers","Flammable Storage in Basement","Operating Without Fire NOC"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"building_name","label":"Building / Establishment Name (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('H3', '[
        {"id":"active_sparks_or_fire","label":"Is the transformer or electrical panel actively sparking, smoking, or on fire?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it next to homes, shops, a school, or a petrol bunk?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"transformer_id","label":"Transformer / Pillar Box ID (optional)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('H5', '[
        {"id":"strong_gas_or_fumes","label":"Is a strong LPG gas odor or toxic chemical fume actively spreading right now?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"area_evacuated","label":"Are nearby residents/pedestrians still exposed in the hazard zone?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"leak_source","label":"Suspected source","type":"select","options":["Domestic / Commercial LPG Cylinder","Gas Pipeline","Chemical Tanker / Drum","Unknown Fumes"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H6', '[
        {"id":"life_at_immediate_risk","label":"Is a person or animal currently trapped in a lift, well, drain, or rising floodwater?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"rescue_type","label":"Type of rescue needed","type":"select","options":["Trapped in Lift / Elevator","Fallen into Open Well / Borewell / Pit","Stranded in Floodwater","Animal Rescue"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"count_trapped","label":"Estimated number of persons/animals trapped (optional)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H4', '[
        {"id":"life_or_property_danger","label":"Is there an immediate life-safety, fire, or rescue danger right now?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"premise_type","label":"Type of location","type":"select","options":["Residential","Commercial / Market","Hospital / School","Road / Public Area"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb)
)
INSERT INTO checklist_templates (
    category_code, subcategory_id, subcategory_code, schema_version, questions_json, is_active
)
SELECT
    s.category_code,
    s.id AS subcategory_id,
    s.subcategory_code,
    2 AS schema_version,
    td.questions_json,
    TRUE AS is_active
FROM template_defs td
JOIN subcategories s ON s.subcategory_code = td.sub_code
ON CONFLICT (subcategory_id) WHERE subcategory_id IS NOT NULL
DO UPDATE SET
    subcategory_code = EXCLUDED.subcategory_code,
    schema_version   = EXCLUDED.schema_version,
    questions_json   = EXCLUDED.questions_json,
    is_active        = TRUE;

-- Synchronize SERIAL sequences cleanly
SELECT setval(pg_get_serial_sequence('emergency_contacts',  'id'), COALESCE((SELECT MAX(id) FROM emergency_contacts),  1), true);
SELECT setval(pg_get_serial_sequence('subcategories',       'id'), COALESCE((SELECT MAX(id) FROM subcategories),       1), true);
SELECT setval(pg_get_serial_sequence('checklist_templates', 'id'), COALESCE((SELECT MAX(id) FROM checklist_templates), 1), true);

COMMIT;
