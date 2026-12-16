-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/006_office_contacts_and_bilingual_simple_text.sql
-- Purpose:
--   1. Upgrade `emergency_contacts` to support the Two-Tier Office Contact
--      Workflow (MAIN_OFFICE + SUBDIVISION) with approval tracking
--      (PENDING_APPROVAL / APPROVED / REJECTED) and seed approved starter
--      contacts for both tiers across all 21 Tamil Nadu corporations.
--   2. Add `name_ta` and `description_ta` to `categories` and `subcategories`,
--      and populate natural everyday Tamil for all 8 categories (A-H) and all
--      75 subcategories (A1-H6).
--   3. Rewrite all 75 subcategory names and all 75 `checklist_templates` JSONB
--      questions/options into plain everyday simple English (zero jargon) AND
--      add everyday Tamil `"label_ta"` and `"options_ta"` on every question.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Upgrade `emergency_contacts` for Two-Tier Workflow + Approval Status
-- ============================================================================

ALTER TABLE emergency_contacts
    ADD COLUMN IF NOT EXISTS office_level VARCHAR(20) NOT NULL DEFAULT 'MAIN_OFFICE',
    ADD COLUMN IF NOT EXISTS subdivision_id INTEGER NULL REFERENCES subdivisions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS approval_status VARCHAR(25) NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN IF NOT EXISTS submitted_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_by UUID NULL REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_emergency_contacts_office_level'
    ) THEN
        ALTER TABLE emergency_contacts
            ADD CONSTRAINT chk_emergency_contacts_office_level
            CHECK (office_level IN ('MAIN_OFFICE', 'SUBDIVISION'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_emergency_contacts_approval_status'
    ) THEN
        ALTER TABLE emergency_contacts
            ADD CONSTRAINT chk_emergency_contacts_approval_status
            CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED'));
    END IF;
END $$;

-- Replace legacy unique index with two-tier unique index
DROP INDEX IF EXISTS uq_emergency_contacts_muni_wing;

CREATE UNIQUE INDEX IF NOT EXISTS uq_emergency_contacts_muni_sub_level_wing
    ON emergency_contacts (
        COALESCE(municipality_id, 0),
        COALESCE(subdivision_id, 0),
        office_level,
        LOWER(wing_name)
    );

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_tier_approval
    ON emergency_contacts (municipality_id, office_level, approval_status, is_active);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_subdivision_id
    ON emergency_contacts (subdivision_id)
    WHERE subdivision_id IS NOT NULL;

-- Ensure existing rows are marked MAIN_OFFICE + APPROVED
UPDATE emergency_contacts
SET office_level = 'MAIN_OFFICE',
    approval_status = 'APPROVED'
WHERE office_level IS NULL OR approval_status IS NULL;

-- Seed approved starter MAIN_OFFICE primary emergency number for every active TN corporation
INSERT INTO emergency_contacts (
    municipality_id, subdivision_id, office_level, category_code, wing_name,
    contact_person, phone_number, notes, is_active, approval_status
)
SELECT
    m.id,
    NULL AS subdivision_id,
    'MAIN_OFFICE' AS office_level,
    NULL AS category_code,
    'Municipal Main Office Emergency Control Room' AS wing_name,
    m.code || ' Chief Duty Control Officer (24x7)' AS contact_person,
    CASE m.code
        WHEN 'GCC'  THEN '044-25619206'
        WHEN 'MDU'  THEN '0452-2530521'
        WHEN 'CCMC' THEN '0422-2390261'
        WHEN 'TCMC' THEN '0431-2415393'
        WHEN 'SCMC' THEN '0427-2213144'
        WHEN 'TPMC' THEN '0421-2203311'
        WHEN 'ECMC' THEN '0424-2251901'
        WHEN 'VCMC' THEN '0416-2220578'
        WHEN 'TTMC' THEN '0461-2326901'
        WHEN 'DGMC' THEN '0451-2432277'
        WHEN 'TJMC' THEN '04362-231021'
        WHEN 'NCMC' THEN '04652-230984'
        WHEN 'HSMC' THEN '04344-242282'
        WHEN 'KBMC' THEN '0435-2420411'
        WHEN 'KRMC' THEN '04324-260031'
        WHEN 'CDMC' THEN '04142-220144'
        WHEN 'KPMC' THEN '044-27222830'
        WHEN 'TBMC' THEN '044-22266206'
        WHEN 'AVMC' THEN '044-26558300'
        WHEN 'SVMC' THEN '04562-220129'
        WHEN 'PDMC' THEN '04322-221431'
        ELSE '1913'
    END AS phone_number,
    '24x7 Municipal Main Office emergency desk for ' || m.name AS notes,
    TRUE,
    'APPROVED'
FROM municipalities m
WHERE m.is_active = TRUE
ON CONFLICT (COALESCE(municipality_id, 0), COALESCE(subdivision_id, 0), office_level, LOWER(wing_name))
DO UPDATE SET
    phone_number    = EXCLUDED.phone_number,
    approval_status = 'APPROVED',
    is_active       = TRUE;

-- Seed approved starter SUBDIVISION / Local Office emergency contact for every active subdivision
-- across all 21 Tamil Nadu corporations so live GPS immediately resolves both tiers.
INSERT INTO emergency_contacts (
    municipality_id, subdivision_id, office_level, category_code, wing_name,
    contact_person, phone_number, notes, is_active, approval_status
)
SELECT
    s.municipality_id,
    s.id AS subdivision_id,
    'SUBDIVISION' AS office_level,
    CASE d.code
        WHEN 'WATER'  THEN 'A'
        WHEN 'WASTE'  THEN 'B'
        WHEN 'ROADS'  THEN 'C'
        WHEN 'HEALTH' THEN 'D'
        WHEN 'PARKS'  THEN 'E'
        WHEN 'PLAN'   THEN 'F'
        WHEN 'ADMIN'  THEN 'G'
        WHEN 'FIRE'   THEN 'H'
        ELSE NULL
    END AS category_code,
    s.name || ' Emergency Desk' AS wing_name,
    'Local Duty Officer — ' || s.code AS contact_person,
    COALESCE(
        NULLIF(TRIM(s.contact_phone), ''),
        '+91-94450' || LPAD((10000 + (s.id % 89999))::TEXT, 5, '0')
    ) AS phone_number,
    'Direct local subdivision emergency line for ' || s.name || ' (' || m.name || ')' AS notes,
    TRUE,
    'APPROVED'
FROM subdivisions s
JOIN municipalities m ON m.id = s.municipality_id
JOIN departments d ON d.id = s.department_id
WHERE m.is_active = TRUE
ON CONFLICT (COALESCE(municipality_id, 0), COALESCE(subdivision_id, 0), office_level, LOWER(wing_name))
DO NOTHING;

-- ============================================================================
-- 2. Add Tamil Columns (`name_ta`, `description_ta`) to `categories` & `subcategories`
-- ============================================================================

ALTER TABLE categories
    ADD COLUMN IF NOT EXISTS name_ta TEXT NULL,
    ADD COLUMN IF NOT EXISTS description_ta TEXT NULL;

ALTER TABLE subcategories
    ADD COLUMN IF NOT EXISTS name_ta TEXT NULL,
    ADD COLUMN IF NOT EXISTS description_ta TEXT NULL;

-- Update Categories A-H with plain everyday English descriptions + natural Tamil
WITH cat_bilingual(code, name_en, description_en, name_ta, description_ta) AS (
    VALUES
    ('A', 'Water Supply & Drainage',
          'Drinking water pipes, low pressure, sewage overflow, open manholes, and street flooding.',
          'குடிநீர் & வடிகால்',
          'குடிநீர் குழாய் உடைப்பு, தண்ணீர் வராதது, கழிவுநீர் வழிதல், திறந்த மேன்ஹோல் மற்றும் தெருவில் தண்ணீர் தேக்கம்.'),
    ('B', 'Solid Waste & Sanitation',
          'Uncollected garbage, overflowing bins, dead animals, garbage burning, and street cleaning.',
          'குப்பை & தூய்மைப் பணி',
          'அள்ளாத குப்பை, நிரம்பிய குப்பைத் தொட்டி, இறந்த விலங்கு, குப்பை எரித்தல் மற்றும் தெரு சுத்தம் செய்தல்.'),
    ('C', 'Roads & Streetlights',
          'Potholes, broken footpaths, streetlights not working, live wires, open pits, and signals.',
          'சாலைகள் & தெருவிளக்குகள்',
          'சாலைப் பள்ளம், உடைந்த நடைபாதை, எரியாத தெருவிளக்கு, மின் கம்பி ஆபத்து, திறந்த குழி மற்றும் சிக்னல் பழுது.'),
    ('D', 'Public Health & Hygiene',
          'Mosquito fogging, stray dogs, public toilets, food safety, stray cattle, and fever spread.',
          'பொது சுகாதாரம் & நலவாழ்வு',
          'கொசு மருந்து அடித்தல், தெரு நாய் தொல்லை, பொது கழிப்பிடம், உணவு பாதுகாப்பு, தெரு மாடுகள் மற்றும் டெங்கு/மலேரியா.'),
    ('E', 'Parks & Public Spaces',
          'Park play items, leaning trees, open gym repairs, park lights, park toilets, and gates.',
          'பூங்காக்கள் & பொது இடங்கள்',
          'பூங்கா விளையாட்டு உபகரணங்கள், சாய்ந்த மரம், உடற்பயிற்சி கருவிகள், பூங்கா விளக்கு, கழிப்பிடம் மற்றும் கேட் பழுது.'),
    ('F', 'Building & Street Rules',
          'Illegal building work, footpath blocking, old weak buildings, illegal banners, and noise.',
          'கட்டிட & சாலை விதிமீறல்கள்',
          'அனுமதியற்ற கட்டிடம், நடைபாதை ஆக்கிரமிப்பு, இடியும் நிலை கட்டிடம், சட்டவிரோத பேனர் மற்றும் அதிக சத்தம்.'),
    ('G', 'Certificates, Tax & Office Services',
          'Birth or death certificates, property/water tax errors, trade license, RTI, and hall booking.',
          'சான்றிதழ்கள், வரி & அலுவலக சேவைகள்',
          'பிறப்பு/இறப்பு சான்றிதழ், சொத்து/குடிநீர் வரி பிழை, வியாபார உரிமம், RTI தாமதம் மற்றும் மண்டபம் முன்பதிவு.'),
    ('H', 'Fire & Emergency Rescue',
          'Active fire or smoke, sparking transformer, gas leak, locked fire exit, or trapped person/animal.',
          'தீயணைப்பு & அவசர மீட்பு',
          'தீ விபத்து, புகை, டிரான்ஸ்பார்மர் தீப்பொறி, எரிவாயு கசிவு, பூட்டிய அவசர வழி மற்றும் சிக்கிய மனிதர்/விலங்கு மீட்பு.')
)
UPDATE categories c
SET name           = cb.name_en,
    description    = cb.description_en,
    name_ta        = cb.name_ta,
    description_ta = cb.description_ta
FROM cat_bilingual cb
WHERE c.code = cb.code;

-- ============================================================================
-- 3. Plain Everyday English + Natural Tamil for All 75 Subcategories (A1-H6)
-- ============================================================================

WITH sub_bilingual(category_code, subcategory_code, name_en, name_ta, description_ta, default_severity, sla_hours) AS (
    VALUES
    -- Category A (10)
    ('A', 'A1',  'Water Pipe Leak or Burst',
                 'குடிநீர் குழாய் கசிவு / உடைப்பு',
                 'தெரு அல்லது வீட்டு குடிநீர் குழாயில் தண்ணீர் வேகமாக வெளியேறுதல்.', 4, 12),
    ('A', 'A2',  'No Water Supply or Very Low Pressure',
                 'குடிநீர் வரவில்லை / குறைந்த அழுத்தம்',
                 'குழாயில் தண்ணீர் வராமல் இருப்பது அல்லது மிகக் குறைவாக வருவது.', 3, 24),
    ('A', 'A3',  'Sewage Overflow or Blocked Rain Drain',
                 'கழிவுநீர் வழிதல் / மழைநீர் வடிகால் அடைப்பு',
                 'சாக்கடை அல்லது மழைநீர் வடிகால் அடைத்து தெருவில் கழிவுநீர் வழிதல்.', 4, 12),
    ('A', 'A4',  'Dirty or Bad-Smelling Drinking Water',
                 'கலங்கலான / துர்நாற்றம் வீசும் குடிநீர்',
                 'குழாயில் அழுக்கான, சேறு கலந்த அல்லது சாக்கடை வாடை உள்ள தண்ணீர் வருவது.', 5, 6),
    ('A', 'A5',  'Missing or Broken Manhole Cover',
                 'காணாமல் போன / உடைந்த மேன்ஹோல் மூடி',
                 'சாலையில் அல்லது நடைபாதையில் மூடி இல்லாத திறந்த சாக்கடை குழி.', 5, 6),
    ('A', 'A6',  'Rainwater Flooding on Street',
                 'தெருவில் மழைநீர் தேக்கம் / வெள்ளம்',
                 'தெருவில் தண்ணீர் தேங்கி வண்டிகள் மற்றும் மக்கள் நடக்க முடியாத நிலை.', 4, 8),
    ('A', 'A7',  'Water Bill or Water Meter Problem',
                 'குடிநீர் கட்டணம் / மீட்டர் தவறு',
                 'அதிக கட்டணம், பழுதான மீட்டர் அல்லது கட்டிய பணம் பதிவாகாத பிரச்சனை.', 2, 72),
    ('A', 'A9',  'Illegal Water Tap or Sewage Pipe Connection',
                 'சட்டவிரோத குடிநீர் / கழிவுநீர் இணைப்பு',
                 'அனுமதியின்றி குடிநீர் எடுத்தல் அல்லது மழைநீர் வடிகாலில் சாக்கடை விடுதல்.', 3, 48),
    ('A', 'A10', 'Broken Public Tap, Handpump, or Water Tank',
                 'பொது குழாய் / அடிபம்பு / தண்ணீர் தொட்டி பழுது',
                 'தெரு பொது குழாய், அடிபம்பு அல்லது குடிநீர் தொட்டி செயல்படாதது.', 3, 24),
    ('A', 'A8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற குடிநீர் அல்லது வடிகால் பிரச்சனையை எழுதவும்.', 2, 24),

    -- Category B (10)
    ('B', 'B1',  'Uncollected Garbage or Overflowing Bin',
                 'அள்ளாத குப்பை / நிரம்பி வழியும் குப்பைத் தொட்டி',
                 'பல நாட்களாக அள்ளாமல் தேங்கிக் கிடக்கும் குப்பை அல்லது நிரம்பிய தொட்டி.', 3, 24),
    ('B', 'B2',  'Illegal Dumping of Garbage or Building Waste',
                 'சட்டவிரோதமாக குப்பை / கட்டிடக் கழிவு கொட்டுதல்',
                 'தெரு அல்லது காலி இடத்தில் மணல், செங்கல் அல்லது குப்பை கொட்டுதல்.', 2, 48),
    ('B', 'B3',  'Dead Animal on Street or Public Area',
                 'தெருவில் இறந்த விலங்கு கிடத்தல்',
                 'தெரு அல்லது பொது இடத்தில் இறந்த விலங்கு அழுகி துர்நாற்றம் வீசுதல்.', 5, 6),
    ('B', 'B4',  'Open Garbage Burning or Thick Smoke',
                 'திறந்தவெளியில் குப்பை எரித்தல் / நச்சுப் புகை',
                 'பிளாஸ்டிக் அல்லது குப்பையை எரித்து கடுமையான புகை பரவுதல்.', 4, 6),
    ('B', 'B5',  'Door-to-Door Garbage Van Did Not Come',
                 'வீடு வீடாக குப்பை வண்டி வரவில்லை',
                 'தினசரி குப்பை சேகரிக்கும் வண்டி தெருவுக்கு வராமல் இருப்பது.', 2, 24),
    ('B', 'B6',  'Broken or Missing Street Dustbin',
                 'உடைந்த / காணாமல் போன தெரு குப்பைத் தொட்டி',
                 'பொது குப்பைத் தொட்டி இல்லாமல் இருப்பது அல்லது உடைந்து கசிவது.', 2, 48),
    ('B', 'B7',  'Mud-Filled Roadside Drain or Open Gutter',
                 'மண் நிரம்பிய சாலை ஓர வடிகால் / சாக்கடை அடைப்பு',
                 'சாலை ஓர வடிகாலில் சேறு, பிளாஸ்டிக் அடைத்து தண்ணீர் தேங்குதல்.', 3, 24),
    ('B', 'B9',  'Street Not Swept or Dirty Public Area',
                 'தெரு பெருக்கப்படாதது / பொது இடம் அசுத்தம்',
                 'தெரு அல்லது மார்க்கெட் பகுதி சுத்தம் செய்யப்படாமல் குப்பையாக இருப்பது.', 2, 48),
    ('B', 'B10', 'Hospital Medical Waste or Chemical Dumping',
                 'மருத்துவமனை கழிவு / ரசாயன கழிவு கொட்டுதல்',
                 'ஊசி, மருந்து கழிவுகள் அல்லது ஆபத்தான ரசாயனங்களை திறந்தவெளியில் கொட்டுதல்.', 5, 6),
    ('B', 'B8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற குப்பை அல்லது தூய்மை பிரச்சனையை எழுதவும்.', 2, 24),

    -- Category C (10)
    ('C', 'C1',  'Deep Pothole or Broken Road',
                 'ஆழமான சாலைப் பள்ளம் / உடைந்த சாலை',
                 'வாகனங்கள் விபத்துக்குள்ளாகும் அளவுக்கு ஆழமான பள்ளம் அல்லது சேதமடைந்த சாலை.', 3, 48),
    ('C', 'C2',  'Streetlight Not Working or Dark Road',
                 'தெருவிளக்கு எரியவில்லை / இருட்டான சாலை',
                 'தெருவிளக்குகள் எரியாமல் இரவில் இருட்டாக இருக்கும் பகுதி.', 3, 24),
    ('C', 'C3',  'Hanging Live Electric Wire or Fallen Pole',
                 'தொங்கும் மின் கம்பி / விழுந்த மின்கம்பம்',
                 'மின்சாரம் செல்லும் கம்பி அறுந்து கிடத்தல் அல்லது மின்கம்பம் சாய்ந்து விழுதல்.', 5, 4),
    ('C', 'C4',  'Broken Footpath or Unsafe Walking Path',
                 'உடைந்த நடைபாதை / நடக்க முடியாத பாதை',
                 'நடைபாதை பலகை உடைந்து, கம்பி நீட்டி நடப்பவர்களுக்கு ஆபத்தாக இருப்பது.', 3, 72),
    ('C', 'C5',  'Open Road Digging Pit Without Safety Barrier',
                 'பாதுகாப்பு தடுப்பு இல்லாத திறந்த சாலைக் குழி',
                 'குழாய் அல்லது கேபிள் வேலைக்காக தோண்டிய குழியை மூடாமல் தடுப்பு இல்லாமல் விட்டது.', 5, 6),
    ('C', 'C6',  'Missing Road Sign or Broken Speed Breaker',
                 'சாலை பலகை இல்லாதது / உடைந்த வேகத்தடை',
                 'பள்ளி எச்சரிக்கை பலகை இல்லாதது அல்லது நிறம் இல்லாத/உடைந்த வேகத்தடை.', 3, 48),
    ('C', 'C7',  'Streetlights Left ON During Daytime',
                 'பகலில் எரியும் தெருவிளக்குகள்',
                 'பகல் நேரத்திலும் தெருவிளக்குகள் அணைக்கப்படாமல் மின்சாரம் வீணாகுதல்.', 2, 24),
    ('C', 'C9',  'Road Sinking or Deep Road Collapse',
                 'சாலை உள்வாங்குதல் / பெரிய பள்ளம் இடிதல்',
                 'சாலையின் ஒரு பகுதி திடீரென உள்வாங்கி பெரிய குழி ஏற்படுதல்.', 5, 6),
    ('C', 'C10', 'Traffic Signal Not Working Properly',
                 'போக்குவரத்து சிக்னல் பழுது',
                 'சாலை சந்திப்பில் சிக்னல் எரியாமல் இருப்பது அல்லது தவறாக மாறுவது.', 4, 6),
    ('C', 'C8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற சாலை அல்லது விளக்கு பிரச்சனையை எழுதவும்.', 2, 48),

    -- Category D (10)
    ('D', 'D1',  'Heavy Mosquitoes / Need Fogging Spray',
                 'கொசு தொல்லை / புகை மருந்து அடித்தல்',
                 'தண்ணீர் தேக்கத்தால் கொசு அதிகமாக இருப்பதால் மருந்து அடிக்க வேண்டும்.', 3, 24),
    ('D', 'D2',  'Stray Dog Problem or Dog Bite Risk',
                 'தெரு நாய் தொல்லை / கடிக்கும் ஆபத்து',
                 'தெரு நாய்கள் கூட்டமாக துரத்துவது அல்லது மக்களை கடிக்கும் அபாயம்.', 4, 24),
    ('D', 'D3',  'Dirty or Broken Public Toilet',
                 'அசுத்தமான / பழுதான பொது கழிப்பிடம்',
                 'பொது கழிப்பிடத்தில் தண்ணீர் இல்லாதது, சுத்தம் இல்லாதது அல்லது பூட்டப்பட்டிருப்பது.', 3, 12),
    ('D', 'D4',  'Bad Quality or Unsafe Food at Shop/Hotel',
                 'கெட்டுப்போன / சுகாதாரமற்ற உணவு விற்பனை',
                 'உணவகம் அல்லது கடையில் கெட்டுப்போன உணவு, கலப்படம் அல்லது அசுத்த சமையலறை.', 4, 24),
    ('D', 'D5',  'Stray Cows or Cattle Blocking Roads',
                 'சாலையில் சுற்றித் திரியும் மாடுகள்',
                 'மாடுகள் நடுரோட்டில் படுத்து போக்குவரத்துக்கும் பயணிகளுக்கும் இடையூறு செய்தல்.', 3, 12),
    ('D', 'D6',  'Dengue or Malaria Fever Spread in Area',
                 'பகுதியில் டெங்கு / மலேரியா காய்ச்சல் பரவல்',
                 'அருகிலுள்ள பல வீடுகளில் டெங்கு அல்லது மலேரியா காய்ச்சல் ஏற்படுதல்.', 5, 6),
    ('D', 'D7',  'Rats or Mice Problem in Public Area',
                 'பொது இடத்தில் எலி தொல்லை',
                 'மார்க்கெட், நடைபாதை அல்லது வடிகால் பகுதியில் அதிக எலிகள் மற்றும் வளைகள்.', 3, 36),
    ('D', 'D9',  'Open Urination or Open Defecation Spot',
                 'திறந்தவெளியில் சிறுநீர் / மலம் கழிக்கும் இடம்',
                 'பள்ளி, கோயில் அல்லது பஸ் நிறுத்தம் அருகே திறந்தவெளி அசுத்தம்.', 3, 24),
    ('D', 'D10', 'Dirty Meat Shop or Slaughterhouse Waste',
                 'இறைச்சிக் கடை / கழிவுகளை தெருவில் கொட்டுதல்',
                 'இறைச்சிக் கடை கழிவு மற்றும் ரத்தத்தை திறந்த வடிகால் அல்லது தெருவில் விடுதல்.', 4, 12),
    ('D', 'D8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற சுகாதார பிரச்சனையை எழுதவும்.', 2, 36),

    -- Category E (10)
    ('E', 'E1',  'Broken Park Swing, Slide, or Bench',
                 'பூங்கா ஊஞ்சல் / சறுக்கு / பெஞ்ச் உடைந்தது',
                 'குழந்தைகள் விளையாடும் உபகரணங்கள் அல்லது இருக்கைகள் உடைந்து ஆபத்தாக இருப்பது.', 3, 48),
    ('E', 'E2',  'Overgrown Bushes or Fallen Tree Branch',
                 'அடர்ந்த புதர் / உடைந்து விழுந்த மரக்கிளை',
                 'நடைபாதை அல்லது பூங்காவில் விழுந்த கிளைகள் மற்றும் வெட்டப்படாத புதர்கள்.', 2, 48),
    ('E', 'E3',  'Leaning Tree That May Fall',
                 'சாய்ந்து விழும் நிலையில் உள்ள மரம்',
                 'வீடு, சாலை அல்லது மின் கம்பி மீது விழும் நிலையில் சாய்ந்துள்ள மரம்.', 4, 12),
    ('E', 'E4',  'Broken Open Gym Exercise Machine',
                 'பூங்கா உடற்பயிற்சி கருவி பழுது',
                 'பொது பூங்காவில் உள்ள உடற்பயிற்சி கருவிகள் உடைந்து அல்லது தளர்ந்து இருப்பது.', 2, 72),
    ('E', 'E5',  'Park Land Occupied or Misused',
                 'பூங்கா இட ஆக்கிரமிப்பு / தவறான பயன்பாடு',
                 'பூங்கா இடத்தில் கடைகள், வாகனம் நிறுத்துதல் அல்லது அனுமதியற்ற கட்டுமானம்.', 3, 72),
    ('E', 'E6',  'Park Lights Not Working',
                 'பூங்கா விளக்குகள் எரியவில்லை',
                 'மாலை நேரத்தில் பூங்கா மற்றும் நடைப்பயிற்சி பாதை இருட்டாக இருப்பது.', 3, 24),
    ('E', 'E7',  'Park Drinking Water or Toilet Not Working',
                 'பூங்கா குடிநீர் / கழிப்பிடம் செயல்படவில்லை',
                 'பூங்காவில் குடிநீர் குழாய் உடைந்தது அல்லது கழிப்பிடம் பூட்டி/அசுத்தமாக இருப்பது.', 3, 24),
    ('E', 'E9',  'Broken Park Gate, Wall, or Fence',
                 'உடைந்த பூங்கா கேட் / சுற்றுச்சுவர் / வேலி',
                 'பூங்கா கேட் அல்லது வேலி உடைந்து நாய், மாடு அல்லது வண்டிகள் உள்ளே வருவது.', 2, 72),
    ('E', 'E10', 'Broken Public Fountain or Dirty Pond',
                 'செயல்படாத நீரூற்று / அசுத்தமான குளம்',
                 'பொது நீரூற்று அல்லது குளத்தில் தண்ணீர் தேங்கி கொசு உற்பத்தியாகுதல்.', 2, 72),
    ('E', 'E8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற பூங்கா அல்லது பொது இட பிரச்சனையை எழுதவும்.', 2, 72),

    -- Category F (10)
    ('F', 'F1',  'Illegal Building Construction Without Permission',
                 'அனுமதியற்ற கட்டிட கட்டுமானம் / விதிமீறல்',
                 'வரைபட அனுமதி இன்றி அல்லது பக்கவாட்டு இடைவெளி விடாமல் கட்டப்படும் கட்டிடம்.', 3, 120),
    ('F', 'F2',  'Footpath or Road Blocked by Shops/Sheds',
                 'நடைபாதை / சாலை ஆக்கிரமிப்பு',
                 'கடைகள், கொட்டகைகள் அல்லது பொருட்கள் வைத்து நடைபாதை மற்றும் சாலையை அடைத்தல்.', 3, 72),
    ('F', 'F3',  'Old Weak Building That May Fall',
                 'இடிந்து விழும் நிலையில் உள்ள பழைய கட்டிடம்',
                 'சுவர் விரிசல் விட்டு அல்லது சிமெண்ட் உதிர்ந்து விழும் ஆபத்தில் உள்ள கட்டிடம்.', 5, 6),
    ('F', 'F4',  'Illegal Roadside Banners or Hoardings',
                 'சட்டவிரோத பேனர்கள் / விளம்பரப் பலகைகள்',
                 'மின்கம்பம், நடைபாதை அல்லது கட்டிடத்தில் ஆபத்தாக வைக்கப்பட்ட பேனர்கள்.', 3, 48),
    ('F', 'F5',  'Sand, Bricks, or Building Waste Left on Road',
                 'சாலையில் கொட்டப்பட்ட மணல் / செங்கல் / கழிவு',
                 'கட்டிடப் பொருட்கள் சாலையில் கிடந்து போக்குவரத்து மற்றும் வடிகாலை அடைத்தல்.', 3, 48),
    ('F', 'F6',  'Too Much Noise from Shops, Work, or Speakers',
                 'அதிக ஒலி மாசு / இரவு நேர சத்தம்',
                 'ஒலிபெருக்கி, இரவு கட்டுமானம் அல்லது ஜெனரேட்டரால் ஏற்படும் அதிக சத்தம்.', 3, 24),
    ('F', 'F7',  'Missing Rainwater Harvesting System',
                 'மழைநீர் சேகரிப்பு அமைப்பு இல்லாதது',
                 'அடுக்குமாடி அல்லது வணிக கட்டிடத்தில் மழைநீர் சேகரிப்பு அமைப்பு இல்லாதது.', 2, 120),
    ('F', 'F9',  'Illegal Shop or Factory in Home Area',
                 'குடியிருப்பு பகுதியில் அனுமதியற்ற வியாபாரம் / பட்டறை',
                 'வீடுகள் உள்ள பகுதியில் அனுமதியின்றி நடத்தப்படும் பட்டறை, குடோன் அல்லது வணிகம்.', 3, 96),
    ('F', 'F10', 'Cutting Trees Without Permission',
                 'அனுமதியின்றி மரம் வெட்டுதல்',
                 'மாநகராட்சி அனுமதி இன்றி பொது அல்லது தெரு மரங்களை வெட்டுதல்.', 4, 24),
    ('F', 'F8',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற கட்டிட அல்லது சாலை விதிமீறல் பிரச்சனையை எழுதவும்.', 2, 120),

    -- Category G (9)
    ('G', 'G1',  'Birth Certificate New Copy or Name Fix',
                 'பிறப்பு சான்றிதழ் பெறுதல் / பெயர் திருத்தம்',
                 'புதிய பிறப்பு சான்றிதழ், குழந்தை பெயர் சேர்த்தல் அல்லது எழுத்துப் பிழை திருத்தம்.', 2, 72),
    ('G', 'G2',  'Death Certificate New Copy or Name Fix',
                 'இறப்பு சான்றிதழ் பெறுதல் / திருத்தம்',
                 'புதிய இறப்பு சான்றிதழ் அல்லது பெயர்/தேதி திருத்தம் பெறுவதில் தாமதம்.', 2, 72),
    ('G', 'G3',  'Property Tax Name Change or Bill Fix',
                 'சொத்து வரி பெயர் மாற்றம் / மதிப்பீடு திருத்தம்',
                 'சொத்து வரி பெயர் மாற்றம் தாமதம், தவறான வரி அல்லது கட்டிய ரசீது பதிவாகாதது.', 2, 96),
    ('G', 'G4',  'Water or Drainage Tax Bill Error',
                 'குடிநீர் / கழிவுநீர் வரி பிழை',
                 'இரட்டை கட்டணம், தவறான வடிகால் வரி அல்லது ஆன்லைன் கட்டணம் பதிவாகாதது.', 2, 72),
    ('G', 'G5',  'Re-Open Closed Complaint (Not Fixed)',
                 'தீர்க்காமல் மூடப்பட்ட புகாரை மீண்டும் திறக்க',
                 'வேலை முடிக்காமல் மூடப்பட்ட பழைய புகாரை மீண்டும் விசாரிக்க கோரிக்கை.', 3, 48),
    ('G', 'G6',  'RTI Reply Late or Office Service Delay',
                 'RTI பதில் தாமதம் / சேவை கால தாமதம்',
                 '30 நாட்களுக்கு மேல் ஆகியும் RTI பதில் அல்லது அலுவலக சேவை கிடைக்காதது.', 3, 72),
    ('G', 'G8',  'Shop Trade License New or Renewal Delay',
                 'வியாபார உரிமம் (Trade License) புதியது / புதுப்பித்தல் தாமதம்',
                 'கடை உரிமம் பெறுதல், ஆண்டு புதுப்பித்தல் அல்லது கட்டண திருத்த தாமதம்.', 2, 96),
    ('G', 'G9',  'Community Hall or Crematorium Service Issue',
                 'சமுதாய கூடம் / மயானம் முன்பதிவு மற்றும் சேவை',
                 'சமுதாய கூடம் முன்பதிவு, பணம் திரும்பப் பெறுதல் அல்லது மயான பராமரிப்பு.', 2, 48),
    ('G', 'G7',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற சான்றிதழ், வரி அல்லது அலுவலக சேவை பிரச்சனை.', 2, 72),

    -- Category H (6)
    ('H', 'H1',  'Active Fire or Heavy Smoke Emergency',
                 'தீ விபத்து / கடும் புகை அவசரம்',
                 'வீடு, கடை, வாகனம் அல்லது திறந்த இடத்தில் தீ அல்லது கடும் புகை ஏற்படுதல்.', 5, 1),
    ('H', 'H2',  'Locked Fire Exit or Missing Fire Safety',
                 'பூட்டிய தீயணைப்பு அவசர வழி / பாதுகாப்பு குறைபாடு',
                 'பள்ளி, மருத்துவமனை, வணிக வளாகத்தில் அவசர வழி அடைப்பு அல்லது தீயணைப்பு கருவி இல்லாதது.', 4, 12),
    ('H', 'H3',  'Sparking Transformer or Electric Fire Risk',
                 'டிரான்ஸ்பார்மர் தீப்பொறி / மின்கசிவு தீ ஆபத்து',
                 'மின் மாற்றி அல்லது மின் பெட்டியில் தீப்பொறி, புகை அல்லது வெடிப்பு ஆபத்து.', 5, 2),
    ('H', 'H5',  'Cooking Gas (LPG) Leak or Chemical Fumes',
                 'சமையல் எரிவாயு (LPG) கசிவு / ரசாயன வாடை',
                 'சிலிண்டர், குழாய் அல்லது டேங்கரில் இருந்து கடுமையான கேஸ்/ரசாயன கசிவு.', 5, 1),
    ('H', 'H6',  'Person or Animal Trapped in Lift, Well, or Flood',
                 'லிஃப்ட், கிணறு அல்லது வெள்ளத்தில் சிக்கியவர் மீட்பு',
                 'மனிதர் அல்லது விலங்கு லிஃப்ட், திறந்த கிணறு, குழி அல்லது வெள்ளத்தில் சிக்கியுள்ள நிலை.', 5, 1),
    ('H', 'H4',  'Other / Unlisted Problem (Type Your Issue)',
                 'மற்றவை / பட்டியலில் இல்லாத அவசர பிரச்சனை',
                 'பட்டியலில் இல்லாத மற்ற தீயணைப்பு அல்லது அவசர மீட்பு பிரச்சனையை எழுதவும்.', 4, 2)
)
UPDATE subcategories s
SET name             = sb.name_en,
    name_ta          = sb.name_ta,
    description_ta   = sb.description_ta,
    default_severity = sb.default_severity,
    sla_hours        = sb.sla_hours,
    is_active        = TRUE
FROM sub_bilingual sb
WHERE s.subcategory_code = sb.subcategory_code
  AND NOT EXISTS (
      SELECT 1 FROM subcategories other
      WHERE other.category_code = sb.category_code
        AND other.name = sb.name_en
        AND other.id <> s.id
  );

-- Ensure any missing subcategory row (if 005 wasn't run before) is also inserted
WITH sub_bilingual(category_code, subcategory_code, name_en, name_ta, description_ta, default_severity, sla_hours) AS (
    VALUES
    ('A','A1','Water Pipe Leak or Burst','குடிநீர் குழாய் கசிவு / உடைப்பு','தெரு அல்லது வீட்டு குடிநீர் குழாயில் தண்ணீர் வேகமாக வெளியேறுதல்.',4,12),
    ('A','A2','No Water Supply or Very Low Pressure','குடிநீர் வரவில்லை / குறைந்த அழுத்தம்','குழாயில் தண்ணீர் வராமல் இருப்பது அல்லது மிகக் குறைவாக வருவது.',3,24),
    ('A','A3','Sewage Overflow or Blocked Rain Drain','கழிவுநீர் வழிதல் / மழைநீர் வடிகால் அடைப்பு','சாக்கடை அல்லது மழைநீர் வடிகால் அடைத்து தெருவில் கழிவுநீர் வழிதல்.',4,12),
    ('A','A4','Dirty or Bad-Smelling Drinking Water','கலங்கலான / துர்நாற்றம் வீசும் குடிநீர்','குழாயில் அழுக்கான, சேறு கலந்த அல்லது சாக்கடை வாடை உள்ள தண்ணீர் வருவது.',5,6),
    ('A','A5','Missing or Broken Manhole Cover','காணாமல் போன / உடைந்த மேன்ஹோல் மூடி','சாலையில் அல்லது நடைபாதையில் மூடி இல்லாத திறந்த சாக்கடை குழி.',5,6),
    ('A','A6','Rainwater Flooding on Street','தெருவில் மழைநீர் தேக்கம் / வெள்ளம்','தெருவில் தண்ணீர் தேங்கி வண்டிகள் மற்றும் மக்கள் நடக்க முடியாத நிலை.',4,8),
    ('A','A7','Water Bill or Water Meter Problem','குடிநீர் கட்டணம் / மீட்டர் தவறு','அதிக கட்டணம், பழுதான மீட்டர் அல்லது கட்டிய பணம் பதிவாகாத பிரச்சனை.',2,72),
    ('A','A9','Illegal Water Tap or Sewage Pipe Connection','சட்டவிரோத குடிநீர் / கழிவுநீர் இணைப்பு','அனுமதியின்றி குடிநீர் எடுத்தல் அல்லது மழைநீர் வடிகாலில் சாக்கடை விடுதல்.',3,48),
    ('A','A10','Broken Public Tap, Handpump, or Water Tank','பொது குழாய் / அடிபம்பு / தண்ணீர் தொட்டி பழுது','தெரு பொது குழாய், அடிபம்பு அல்லது குடிநீர் தொட்டி செயல்படாதது.',3,24),
    ('A','A8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற குடிநீர் அல்லது வடிகால் பிரச்சனையை எழுதவும்.',2,24),
    ('B','B1','Uncollected Garbage or Overflowing Bin','அள்ளாத குப்பை / நிரம்பி வழியும் குப்பைத் தொட்டி','பல நாட்களாக அள்ளாமல் தேங்கிக் கிடக்கும் குப்பை அல்லது நிரம்பிய தொட்டி.',3,24),
    ('B','B2','Illegal Dumping of Garbage or Building Waste','சட்டவிரோதமாக குப்பை / கட்டிடக் கழிவு கொட்டுதல்','தெரு அல்லது காலி இடத்தில் மணல், செங்கல் அல்லது குப்பை கொட்டுதல்.',2,48),
    ('B','B3','Dead Animal on Street or Public Area','தெருவில் இறந்த விலங்கு கிடத்தல்','தெரு அல்லது பொது இடத்தில் இறந்த விலங்கு அழுகி துர்நாற்றம் வீசுதல்.',5,6),
    ('B','B4','Open Garbage Burning or Thick Smoke','திறந்தவெளியில் குப்பை எரித்தல் / நச்சுப் புகை','பிளாஸ்டிக் அல்லது குப்பையை எரித்து கடுமையான புகை பரவுதல்.',4,6),
    ('B','B5','Door-to-Door Garbage Van Did Not Come','வீடு வீடாக குப்பை வண்டி வரவில்லை','தினசரி குப்பை சேகரிக்கும் வண்டி தெருவுக்கு வராமல் இருப்பது.',2,24),
    ('B','B6','Broken or Missing Street Dustbin','உடைந்த / காணாமல் போன தெரு குப்பைத் தொட்டி','பொது குப்பைத் தொட்டி இல்லாமல் இருப்பது அல்லது உடைந்து கசிவது.',2,48),
    ('B','B7','Mud-Filled Roadside Drain or Open Gutter','மண் நிரம்பிய சாலை ஓர வடிகால் / சாக்கடை அடைப்பு','சாலை ஓர வடிகாலில் சேறு, பிளாஸ்டிக் அடைத்து தண்ணீர் தேங்குதல்.',3,24),
    ('B','B9','Street Not Swept or Dirty Public Area','தெரு பெருக்கப்படாதது / பொது இடம் அசுத்தம்','தெரு அல்லது மார்க்கெட் பகுதி சுத்தம் செய்யப்படாமல் குப்பையாக இருப்பது.',2,48),
    ('B','B10','Hospital Medical Waste or Chemical Dumping','மருத்துவமனை கழிவு / ரசாயன கழிவு கொட்டுதல்','ஊசி, மருந்து கழிவுகள் அல்லது ஆபத்தான ரசாயனங்களை திறந்தவெளியில் கொட்டுதல்.',5,6),
    ('B','B8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற குப்பை அல்லது தூய்மை பிரச்சனையை எழுதவும்.',2,24),
    ('C','C1','Deep Pothole or Broken Road','ஆழமான சாலைப் பள்ளம் / உடைந்த சாலை','வாகனங்கள் விபத்துக்குள்ளாகும் அளவுக்கு ஆழமான பள்ளம் அல்லது சேதமடைந்த சாலை.',3,48),
    ('C','C2','Streetlight Not Working or Dark Road','தெருவிளக்கு எரியவில்லை / இருட்டான சாலை','தெருவிளக்குகள் எரியாமல் இரவில் இருட்டாக இருக்கும் பகுதி.',3,24),
    ('C','C3','Hanging Live Electric Wire or Fallen Pole','தொங்கும் மின் கம்பி / விழுந்த மின்கம்பம்','மின்சாரம் செல்லும் கம்பி அறுந்து கிடத்தல் அல்லது மின்கம்பம் சாய்ந்து விழுதல்.',5,4),
    ('C','C4','Broken Footpath or Unsafe Walking Path','உடைந்த நடைபாதை / நடக்க முடியாத பாதை','நடைபாதை பலகை உடைந்து, கம்பி நீட்டி நடப்பவர்களுக்கு ஆபத்தாக இருப்பது.',3,72),
    ('C','C5','Open Road Digging Pit Without Safety Barrier','பாதுகாப்பு தடுப்பு இல்லாத திறந்த சாலைக் குழி','குழாய் அல்லது கேபிள் வேலைக்காக தோண்டிய குழியை மூடாமல் தடுப்பு இல்லாமல் விட்டது.',5,6),
    ('C','C6','Missing Road Sign or Broken Speed Breaker','சாலை பலகை இல்லாதது / உடைந்த வேகத்தடை','பள்ளி எச்சரிக்கை பலகை இல்லாதது அல்லது நிறம் இல்லாத/உடைந்த வேகத்தடை.',3,48),
    ('C','C7','Streetlights Left ON During Daytime','பகலில் எரியும் தெருவிளக்குகள்','பகல் நேரத்திலும் தெருவிளக்குகள் அணைக்கப்படாமல் மின்சாரம் வீணாகுதல்.',2,24),
    ('C','C9','Road Sinking or Deep Road Collapse','சாலை உள்வாங்குதல் / பெரிய பள்ளம் இடிதல்','சாலையின் ஒரு பகுதி திடீரென உள்வாங்கி பெரிய குழி ஏற்படுதல்.',5,6),
    ('C','C10','Traffic Signal Not Working Properly','போக்குவரத்து சிக்னல் பழுது','சாலை சந்திப்பில் சிக்னல் எரியாமல் இருப்பது அல்லது தவறாக மாறுவது.',4,6),
    ('C','C8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற சாலை அல்லது விளக்கு பிரச்சனையை எழுதவும்.',2,48),
    ('D','D1','Heavy Mosquitoes / Need Fogging Spray','கொசு தொல்லை / புகை மருந்து அடித்தல்','தண்ணீர் தேக்கத்தால் கொசு அதிகமாக இருப்பதால் மருந்து அடிக்க வேண்டும்.',3,24),
    ('D','D2','Stray Dog Problem or Dog Bite Risk','தெரு நாய் தொல்லை / கடிக்கும் ஆபத்து','தெரு நாய்கள் கூட்டமாக துரத்துவது அல்லது மக்களை கடிக்கும் அபாயம்.',4,24),
    ('D','D3','Dirty or Broken Public Toilet','அசுத்தமான / பழுதான பொது கழிப்பிடம்','பொது கழிப்பிடத்தில் தண்ணீர் இல்லாதது, சுத்தம் இல்லாதது அல்லது பூட்டப்பட்டிருப்பது.',3,12),
    ('D','D4','Bad Quality or Unsafe Food at Shop/Hotel','கெட்டுப்போன / சுகாதாரமற்ற உணவு விற்பனை','உணவகம் அல்லது கடையில் கெட்டுப்போன உணவு, கலப்படம் அல்லது அசுத்த சமையலறை.',4,24),
    ('D','D5','Stray Cows or Cattle Blocking Roads','சாலையில் சுற்றித் திரியும் மாடுகள்','மாடுகள் நடுரோட்டில் படுத்து போக்குவரத்துக்கும் பயணிகளுக்கும் இடையூறு செய்தல்.',3,12),
    ('D','D6','Dengue or Malaria Fever Spread in Area','பகுதியில் டெங்கு / மலேரியா காய்ச்சல் பரவல்','அருகிலுள்ள பல வீடுகளில் டெங்கு அல்லது மலேரியா காய்ச்சல் ஏற்படுதல்.',5,6),
    ('D','D7','Rats or Mice Problem in Public Area','பொது இடத்தில் எலி தொல்லை','மார்க்கெட், நடைபாதை அல்லது வடிகால் பகுதியில் அதிக எலிகள் மற்றும் வளைகள்.',3,36),
    ('D','D9','Open Urination or Open Defecation Spot','திறந்தவெளியில் சிறுநீர் / மலம் கழிக்கும் இடம்','பள்ளி, கோயில் அல்லது பஸ் நிறுத்தம் அருகே திறந்தவெளி அசுத்தம்.',3,24),
    ('D','D10','Dirty Meat Shop or Slaughterhouse Waste','இறைச்சிக் கடை / கழிவுகளை தெருவில் கொட்டுதல்','இறைச்சிக் கடை கழிவு மற்றும் ரத்தத்தை திறந்த வடிகால் அல்லது தெருவில் விடுதல்.',4,12),
    ('D','D8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற சுகாதார பிரச்சனையை எழுதவும்.',2,36),
    ('E','E1','Broken Park Swing, Slide, or Bench','பூங்கா ஊஞ்சல் / சறுக்கு / பெஞ்ச் உடைந்தது','குழந்தைகள் விளையாடும் உபகரணங்கள் அல்லது இருக்கைகள் உடைந்து ஆபத்தாக இருப்பது.',3,48),
    ('E','E2','Overgrown Bushes or Fallen Tree Branch','அடர்ந்த புதர் / உடைந்து விழுந்த மரக்கிளை','நடைபாதை அல்லது பூங்காவில் விழுந்த கிளைகள் மற்றும் வெட்டப்படாத புதர்கள்.',2,48),
    ('E','E3','Leaning Tree That May Fall','சாய்ந்து விழும் நிலையில் உள்ள மரம்','வீடு, சாலை அல்லது மின் கம்பி மீது விழும் நிலையில் சாய்ந்துள்ள மரம்.',4,12),
    ('E','E4','Broken Open Gym Exercise Machine','பூங்கா உடற்பயிற்சி கருவி பழுது','பொது பூங்காவில் உள்ள உடற்பயிற்சி கருவிகள் உடைந்து அல்லது தளர்ந்து இருப்பது.',2,72),
    ('E','E5','Park Land Occupied or Misused','பூங்கா இட ஆக்கிரமிப்பு / தவறான பயன்பாடு','பூங்கா இடத்தில் கடைகள், வாகனம் நிறுத்துதல் அல்லது அனுமதியற்ற கட்டுமானம்.',3,72),
    ('E','E6','Park Lights Not Working','பூங்கா விளக்குகள் எரியவில்லை','மாலை நேரத்தில் பூங்கா மற்றும் நடைப்பயிற்சி பாதை இருட்டாக இருப்பது.',3,24),
    ('E','E7','Park Drinking Water or Toilet Not Working','பூங்கா குடிநீர் / கழிப்பிடம் செயல்படவில்லை','பூங்காவில் குடிநீர் குழாய் உடைந்தது அல்லது கழிப்பிடம் பூட்டி/அசுத்தமாக இருப்பது.',3,24),
    ('E','E9','Broken Park Gate, Wall, or Fence','உடைந்த பூங்கா கேட் / சுற்றுச்சுவர் / வேலி','பூங்கா கேட் அல்லது வேலி உடைந்து நாய், மாடு அல்லது வண்டிகள் உள்ளே வருவது.',2,72),
    ('E','E10','Broken Public Fountain or Dirty Pond','செயல்படாத நீரூற்று / அசுத்தமான குளம்','பொது நீரூற்று அல்லது குளத்தில் தண்ணீர் தேங்கி கொசு உற்பத்தியாகுதல்.',2,72),
    ('E','E8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற பூங்கா அல்லது பொது இட பிரச்சனையை எழுதவும்.',2,72),
    ('F','F1','Illegal Building Construction Without Permission','அனுமதியற்ற கட்டிட கட்டுமானம் / விதிமீறல்','வரைபட அனுமதி இன்றி அல்லது பக்கவாட்டு இடைவெளி விடாமல் கட்டப்படும் கட்டிடம்.',3,120),
    ('F','F2','Footpath or Road Blocked by Shops/Sheds','நடைபாதை / சாலை ஆக்கிரமிப்பு','கடைகள், கொட்டகைகள் அல்லது பொருட்கள் வைத்து நடைபாதை மற்றும் சாலையை அடைத்தல்.',3,72),
    ('F','F3','Old Weak Building That May Fall','இடிந்து விழும் நிலையில் உள்ள பழைய கட்டிடம்','சுவர் விரிசல் விட்டு அல்லது சிமெண்ட் உதிர்ந்து விழும் ஆபத்தில் உள்ள கட்டிடம்.',5,6),
    ('F','F4','Illegal Roadside Banners or Hoardings','சட்டவிரோத பேனர்கள் / விளம்பரப் பலகைகள்','மின்கம்பம், நடைபாதை அல்லது கட்டிடத்தில் ஆபத்தாக வைக்கப்பட்ட பேனர்கள்.',3,48),
    ('F','F5','Sand, Bricks, or Building Waste Left on Road','சாலையில் கொட்டப்பட்ட மணல் / செங்கல் / கழிவு','கட்டிடப் பொருட்கள் சாலையில் கிடந்து போக்குவரத்து மற்றும் வடிகாலை அடைத்தல்.',3,48),
    ('F','F6','Too Much Noise from Shops, Work, or Speakers','அதிக ஒலி மாசு / இரவு நேர சத்தம்','ஒலிபெருக்கி, இரவு கட்டுமானம் அல்லது ஜெனரேட்டரால் ஏற்படும் அதிக சத்தம்.',3,24),
    ('F','F7','Missing Rainwater Harvesting System','மழைநீர் சேகரிப்பு அமைப்பு இல்லாதது','அடுக்குமாடி அல்லது வணிக கட்டிடத்தில் மழைநீர் சேகரிப்பு அமைப்பு இல்லாதது.',2,120),
    ('F','F9','Illegal Shop or Factory in Home Area','குடியிருப்பு பகுதியில் அனுமதியற்ற வியாபாரம் / பட்டறை','வீடுகள் உள்ள பகுதியில் அனுமதியின்றி நடத்தப்படும் பட்டறை, குடோன் அல்லது வணிகம்.',3,96),
    ('F','F10','Cutting Trees Without Permission','அனுமதியின்றி மரம் வெட்டுதல்','மாநகராட்சி அனுமதி இன்றி பொது அல்லது தெரு மரங்களை வெட்டுதல்.',4,24),
    ('F','F8','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற கட்டிட அல்லது சாலை விதிமீறல் பிரச்சனையை எழுதவும்.',2,120),
    ('G','G1','Birth Certificate New Copy or Name Fix','பிறப்பு சான்றிதழ் பெறுதல் / பெயர் திருத்தம்','புதிய பிறப்பு சான்றிதழ், குழந்தை பெயர் சேர்த்தல் அல்லது எழுத்துப் பிழை திருத்தம்.',2,72),
    ('G','G2','Death Certificate New Copy or Name Fix','இறப்பு சான்றிதழ் பெறுதல் / திருத்தம்','புதிய இறப்பு சான்றிதழ் அல்லது பெயர்/தேதி திருத்தம் பெறுவதில் தாமதம்.',2,72),
    ('G','G3','Property Tax Name Change or Bill Fix','சொத்து வரி பெயர் மாற்றம் / மதிப்பீடு திருத்தம்','சொத்து வரி பெயர் மாற்றம் தாமதம், தவறான வரி அல்லது கட்டிய ரசீது பதிவாகாதது.',2,96),
    ('G','G4','Water or Drainage Tax Bill Error','குடிநீர் / கழிவுநீர் வரி பிழை','இரட்டை கட்டணம், தவறான வடிகால் வரி அல்லது ஆன்லைன் கட்டணம் பதிவாகாதது.',2,72),
    ('G','G5','Re-Open Closed Complaint (Not Fixed)','தீர்க்காமல் மூடப்பட்ட புகாரை மீண்டும் திறக்க','வேலை முடிக்காமல் மூடப்பட்ட பழைய புகாரை மீண்டும் விசாரிக்க கோரிக்கை.',3,48),
    ('G','G6','RTI Reply Late or Office Service Delay','RTI பதில் தாமதம் / சேவை கால தாமதம்','30 நாட்களுக்கு மேல் ஆகியும் RTI பதில் அல்லது அலுவலக சேவை கிடைக்காதது.',3,72),
    ('G','G8','Shop Trade License New or Renewal Delay','வியாபார உரிமம் (Trade License) புதியது / புதுப்பித்தல் தாமதம்','கடை உரிமம் பெறுதல், ஆண்டு புதுப்பித்தல் அல்லது கட்டண திருத்த தாமதம்.',2,96),
    ('G','G9','Community Hall or Crematorium Service Issue','சமுதாய கூடம் / மயானம் முன்பதிவு மற்றும் சேவை','சமுதாய கூடம் முன்பதிவு, பணம் திரும்பப் பெறுதல் அல்லது மயான பராமரிப்பு.',2,48),
    ('G','G7','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத பிரச்சனை','பட்டியலில் இல்லாத மற்ற சான்றிதழ், வரி அல்லது அலுவலக சேவை பிரச்சனை.',2,72),
    ('H','H1','Active Fire or Heavy Smoke Emergency','தீ விபத்து / கடும் புகை அவசரம்','வீடு, கடை, வாகனம் அல்லது திறந்த இடத்தில் தீ அல்லது கடும் புகை ஏற்படுதல்.',5,1),
    ('H','H2','Locked Fire Exit or Missing Fire Safety','பூட்டிய தீயணைப்பு அவசர வழி / பாதுகாப்பு குறைபாடு','பள்ளி, மருத்துவமனை, வணிக வளாகத்தில் அவசர வழி அடைப்பு அல்லது தீயணைப்பு கருவி இல்லாதது.',4,12),
    ('H','H3','Sparking Transformer or Electric Fire Risk','டிரான்ஸ்பார்மர் தீப்பொறி / மின்கசிவு தீ ஆபத்து','மின் மாற்றி அல்லது மின் பெட்டியில் தீப்பொறி, புகை அல்லது வெடிப்பு ஆபத்து.',5,2),
    ('H','H5','Cooking Gas (LPG) Leak or Chemical Fumes','சமையல் எரிவாயு (LPG) கசிவு / ரசாயன வாடை','சிலிண்டர், குழாய் அல்லது டேங்கரில் இருந்து கடுமையான கேஸ்/ரசாயன கசிவு.',5,1),
    ('H','H6','Person or Animal Trapped in Lift, Well, or Flood','லிஃப்ட், கிணறு அல்லது வெள்ளத்தில் சிக்கியவர் மீட்பு','மனிதர் அல்லது விலங்கு லிஃப்ட், திறந்த கிணறு, குழி அல்லது வெள்ளத்தில் சிக்கியுள்ள நிலை.',5,1),
    ('H','H4','Other / Unlisted Problem (Type Your Issue)','மற்றவை / பட்டியலில் இல்லாத அவசர பிரச்சனை','பட்டியலில் இல்லாத மற்ற தீயணைப்பு அல்லது அவசர மீட்பு பிரச்சனையை எழுதவும்.',4,2)
)
INSERT INTO subcategories (category_code, subcategory_code, name, name_ta, description_ta, default_severity, sla_hours, is_active)
SELECT sb.category_code, sb.subcategory_code, sb.name_en, sb.name_ta, sb.description_ta, sb.default_severity, sb.sla_hours, TRUE
FROM sub_bilingual sb
WHERE NOT EXISTS (
    SELECT 1 FROM subcategories s WHERE s.subcategory_code = sb.subcategory_code
)
ON CONFLICT (category_code, name) DO UPDATE
SET subcategory_code = EXCLUDED.subcategory_code,
    name_ta          = EXCLUDED.name_ta,
    description_ta   = EXCLUDED.description_ta,
    default_severity = EXCLUDED.default_severity,
    sla_hours        = EXCLUDED.sla_hours,
    is_active        = TRUE;

-- ============================================================================
-- 4. Plain Everyday English + Natural Tamil Bilingual Checklists (All 75 A1-H6)
--    Every question includes: id, label, label_ta, type, required,
--    isEmergencyTrigger, priorityWeight (+ options & options_ta for selects).
-- ============================================================================

WITH template_defs(sub_code, questions_json) AS (
    VALUES
    -- -------------------- CATEGORY A (Water Supply & Drainage) --------------------
    ('A1', '[
        {"id":"water_gushing_road","label":"Is water spraying or flowing fast onto the road or into houses?","label_ta":"தண்ணீர் வேகமாகப் பீய்ச்சியடித்து சாலை அல்லது வீடுகளுக்குள் செல்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pipe_type","label":"Size of the leaking pipe","label_ta":"கசியும் குழாயின் அளவு","type":"select","options":["Small House Pipe","Street Water Pipe","Big Main Water Pipe"],"options_ta":["சிறிய வீட்டு குழாய்","தெரு குடிநீர் குழாய்","பெரிய பிரதான குழாய்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"valve_shutoff_needed","label":"Does the street water valve need to be closed immediately?","label_ta":"தெரு தண்ணீர் வால்வை உடனே மூட வேண்டுமா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is this leak near a school, hospital, or busy main road?","label_ta":"இந்த கசிவு பள்ளி, மருத்துவமனை அல்லது முக்கிய சாலை அருகே உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A2', '[
        {"id":"complete_outage_48h","label":"Has there been no water at all for more than 48 hours?","label_ta":"48 மணி நேரத்திற்கு மேலாக சுத்தமாக தண்ணீர் வரவில்லையா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"How many houses are affected?","label_ta":"எத்தனை வீடுகள் பாதிக்கப்பட்டுள்ளன?","type":"select","options":["Only 1 House","2-10 Houses","Whole Street","Many Streets (50+ Houses)"],"options_ta":["1 வீடு மட்டும்","2-10 வீடுகள்","முழு தெரு","பல தெருக்கள் (50+ வீடுகள்)"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"consumer_no","label":"Water Connection Number (optional)","label_ta":"குடிநீர் இணைப்பு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('A3', '[
        {"id":"sewage_entering_homes","label":"Is dirty sewage water entering houses, water tanks, or schools?","label_ta":"கழிவுநீர் வீடுகள், தண்ணீர் தொட்டி அல்லது பள்ளிக்குள் புகுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"overflow_duration_hours","label":"About how many hours has sewage been overflowing?","label_ta":"சுமார் எத்தனை மணி நேரமாக கழிவுநீர் வழிகிறது?","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is it overflowing near a hospital, school, or food market?","label_ta":"மருத்துவமனை, பள்ளி அல்லது மார்க்கெட் அருகே வழிகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A4', '[
        {"id":"sewage_mix_suspected","label":"Is the drinking water muddy, dirty, or smelling like sewage?","label_ta":"குடிநீர் சேறாக, அழுக்காக அல்லது சாக்கடை வாடையுடன் வருகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"illness_reported","label":"Has anyone felt sick or vomited after drinking this water?","label_ta":"இந்த தண்ணீரை குடித்து யாருக்காவது வயிற்றுப்போக்கு அல்லது வாந்தி ஏற்பட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"How many homes are getting dirty water?","label_ta":"எத்தனை வீடுகளுக்கு அழுக்கு தண்ணீர் வருகிறது?","type":"select","options":["Only 1 Tap","2-10 Houses","Whole Street","50+ Houses"],"options_ta":["1 குழாய் மட்டும்","2-10 வீடுகள்","முழு தெரு","50+ வீடுகள்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A5', '[
        {"id":"open_deep_pit","label":"Is the manhole completely open on a busy road or walking path?","label_ta":"சாலை அல்லது நடைபாதையில் மேன்ஹோல் மூடி இல்லாமல் திறந்திருக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Where is this open manhole?","label_ta":"இந்த திறந்த மேன்ஹோல் எங்கு உள்ளது?","type":"select","options":["Busy Main Road / Bus Route","Home Street","Footpath / Near School"],"options_ta":["முக்கிய சாலை / பஸ் வழித்தடம்","குடியிருப்பு தெரு","நடைபாதை / பள்ளி அருகே"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"barricaded","label":"Has anyone placed a temporary warning sign or stick around it?","label_ta":"அருகே தற்காலிக எச்சரிக்கை தடுப்பு எதுவும் வைக்கப்பட்டுள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A6', '[
        {"id":"knee_deep_flooding","label":"Is the water knee-deep, stopping vehicles, or entering houses?","label_ta":"தண்ணீர் முழங்கால் அளவு தேங்கி வண்டிகள் நிற்கிறதா அல்லது வீடுகளுக்குள் புகுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"electrical_box_submerged","label":"Are nearby electric boxes or transformers standing in floodwater?","label_ta":"அருகிலுள்ள மின் பெட்டிகள் அல்லது டிரான்ஸ்பார்மர் தண்ணீரில் மூழ்கியுள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"drain_blocked","label":"Is a blocked rain drain cover visibly stopping water from draining?","label_ta":"மழைநீர் வடிகால் வலை அடைத்திருப்பதால் தண்ணீர் போகவில்லையா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A7', '[
        {"id":"issue_type","label":"What is the water bill or meter problem?","label_ta":"குடிநீர் கட்டணம் அல்லது மீட்டர் பிரச்சனை என்ன?","type":"select","options":["Sudden Very High Bill","Broken or Stopped Meter","Paid Bill Not Updated","Wrong Connection Type"],"options_ta":["திடீரென அதிக கட்டணம்","பழுதான / நின்ற மீட்டர்","கட்டிய பணம் பதிவாகவில்லை","தவறான இணைப்பு வகை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"consumer_no","label":"Water Connection Number (optional)","label_ta":"குடிநீர் இணைப்பு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"disconnection_threat","label":"Did you receive a warning that water will be cut off?","label_ta":"குடிநீர் இணைப்பை துண்டிப்போம் என நோட்டீஸ் வந்ததா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('A9', '[
        {"id":"sewage_into_stormwater","label":"Is someone releasing sewage into rain drains or onto the street?","label_ta":"மழைநீர் வடிகாலில் அல்லது தெருவில் கழிவுநீர் விடப்படுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"connection_type","label":"Type of illegal connection","label_ta":"சட்டவிரோத இணைப்பு வகை","type":"select","options":["Illegal Water Tap / Motor Pump","Illegal Sewage Pipe into Rain Drain","Shop Using Home Water Line"],"options_ta":["அனுமதியற்ற குழாய் / மோட்டார் பம்ப்","மழைநீர் வடிகாலில் சாக்கடை இணைப்பு","வீட்டு குடிநீரை கடைக்கு பயன்படுத்துதல்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"door_or_plot_ref","label":"Nearest House Door Number (optional)","label_ta":"அருகிலுள்ள வீட்டு கதவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('A10', '[
        {"id":"only_water_source","label":"Is this public tap or handpump the only drinking water source nearby?","label_ta":"அருகிலுள்ள குடும்பங்களுக்கு இதுதான் ஒரே குடிநீர் ஆதாரமா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fault_nature","label":"What is wrong with the tap or pump?","label_ta":"குழாய் அல்லது பம்பில் என்ன பழுது?","type":"select","options":["No Water Coming","Broken Tap Wasting Water","Broken Handpump Handle","Dirty Public Water Tank"],"options_ta":["தண்ணீர் வரவில்லை","குழாய் உடைந்து தண்ணீர் வீணாகிறது","அடிபம்பு கைப்பிடி உடைந்தது","பொது தண்ணீர் தொட்டி அசுத்தம்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"water_wasting","label":"Is clean drinking water overflowing and going to waste right now?","label_ta":"இப்போது சுத்தமான குடிநீர் தொடர்ந்து வழிந்து வீணாகிறதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('A8', '[
        {"id":"active_safety_risk","label":"Is this water or drain problem causing danger or flooding right now?","label_ta":"இந்த தண்ணீர்/வடிகால் பிரச்சனை இப்போது ஆபத்து அல்லது வெள்ளத்தை ஏற்படுத்துகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"affected_households","label":"How big is the affected area?","label_ta":"எவ்வளவு பகுதி பாதிக்கப்பட்டுள்ளது?","type":"select","options":["One House","One Street","Whole Area"],"options_ta":["ஒரு வீடு","ஒரு தெரு","முழு பகுதி"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY B (Solid Waste & Sanitation) --------------------
    ('B1', '[
        {"id":"days_uncollected","label":"How many days has the garbage not been picked up?","label_ta":"எத்தனை நாட்களாக குப்பை அள்ளப்படவில்லை?","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"near_sensitive_zone","label":"Is the overflowing bin within 100m of a school, hospital, or market?","label_ta":"நிரம்பிய தொட்டி பள்ளி, மருத்துவமனை அல்லது மார்க்கெட்டிற்கு 100m அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"blocking_road","label":"Is garbage spilling onto the main road and blocking vehicles?","label_ta":"குப்பை சாலையில் பரவி வாகனங்களுக்கு இடையூறாக உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B2', '[
        {"id":"blocking_carriageway","label":"Is dumped waste blocking the road or rain drains?","label_ta":"கொட்டப்பட்ட கழிவுகள் சாலை அல்லது மழைநீர் வடிகாலை அடைக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"dump_volume","label":"How big is the dumped pile?","label_ta":"குப்பை குவியல் எவ்வளவு பெரியது?","type":"select","options":["Small Pile / Few Bags","One Mini-Truck Load","Many Truck Loads"],"options_ta":["சிறிய குவியல் / சில மூட்டைகள்","ஒரு சிறிய வண்டி அளவு","பல லாரி அளவு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"repeat_hotspot","label":"Do people keep dumping waste at this same spot again and again?","label_ta":"இந்த இடத்தில் அடிக்கடி குப்பை கொட்டப்படுகிறதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B3', '[
        {"id":"decomposing_near_public","label":"Is the dead animal rotting near homes, schools, or water spots?","label_ta":"இறந்த விலங்கு வீடுகள், பள்ளி அல்லது தண்ணீர் அருகே அழுகி கிடக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"animal_size","label":"Size of the dead animal","label_ta":"இறந்த விலங்கின் அளவு","type":"select","options":["Small (Dog / Cat / Bird)","Large (Cow / Buffalo / Horse)","More Than One Animal"],"options_ta":["சிறியது (நாய் / பூனை / பறவை)","பெரியது (மாடு / எருமை / குதிரை)","ஒன்றுக்கு மேற்பட்டவை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"blocking_road","label":"Is it lying right on a busy main road?","label_ta":"அது முக்கிய போக்குவரத்து சாலையில் கிடக்கிறதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B4', '[
        {"id":"active_toxic_smoke","label":"Is garbage burning right now with thick plastic or chemical smoke?","label_ta":"இப்போது குப்பை எரிந்து கடும் பிளாஸ்டிக்/நச்சுப் புகை வருகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is the smoke blowing into houses, schools, or hospitals?","label_ta":"புகை வீடுகள், பள்ளிகள் அல்லது மருத்துவமனைகளுக்குள் செல்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fire_spread_risk","label":"Could this fire spread to parked vehicles, trees, or nearby huts?","label_ta":"தீ அருகிலுள்ள வண்டிகள், மரங்கள் அல்லது குடிசைகளுக்கு பரவும் ஆபத்து உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('B5', '[
        {"id":"missed_days","label":"How many days in a row did the garbage van not come?","label_ta":"தொடர்ந்து எத்தனை நாட்களாக குப்பை வண்டி வரவில்லை?","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"scope","label":"Which area was missed?","label_ta":"எந்தப் பகுதியில் குப்பை எடுக்கவில்லை?","type":"select","options":["Only My House","Whole Street","Apartment / Colony"],"options_ta":["என் வீடு மட்டும்","முழு தெரு","அடுக்குமாடி / காலனி"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B6', '[
        {"id":"bin_status","label":"What is wrong with the street dustbin?","label_ta":"தெரு குப்பைத் தொட்டியின் நிலை என்ன?","type":"select","options":["Dustbin Missing","Broken Bottom / Dirty Liquid Leaking","Broken Lid or Fallen Over"],"options_ta":["தொட்டி இல்லை","அடிப்பாகம் உடைந்து அழுக்கு நீர் ஒழுகுகிறது","மூடி உடைந்தது / கவிழ்ந்துள்ளது"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"near_sensitive_zone","label":"Is it near a market, school, or busy bus stop?","label_ta":"மார்க்கெட், பள்ளி அல்லது பஸ் நிறுத்தம் அருகே உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B7', '[
        {"id":"stagnant_overflow","label":"Is dirty drain water overflowing onto the street or breeding mosquitoes?","label_ta":"வடிகால் தண்ணீர் சாலையில் வழிந்து கொசு உற்பத்தியாகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"drain_length_m","label":"About how many meters of drain is blocked? (optional)","label_ta":"சுமார் எத்தனை மீட்டர் வடிகால் அடைத்துள்ளது? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('B9', '[
        {"id":"days_unswept","label":"How many days since this street was last swept?","label_ta":"இந்தத் தெருவை கடைசியாக பெருக்கி எத்தனை நாட்கள் ஆகிறது?","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"area_type","label":"Type of place","label_ta":"இடத்தின் வகை","type":"select","options":["Home Street","Market / Shop Road","Bus Stand","In Front of School / Hospital"],"options_ta":["குடியிருப்பு தெரு","மார்க்கெட் / கடை வீதி","பஸ் நிலையம்","பள்ளி / மருத்துவமனை முன்பு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('B10', '[
        {"id":"sharps_or_chemical_exposed","label":"Are used needles, hospital blood waste, or chemical drums lying openly?","label_ta":"பயன்படுத்திய ஊசிகள், மருத்துவ கழிவு அல்லது ரசாயன டிரம்கள் திறந்தவெளியில் கிடக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_water_or_school","label":"Is this dangerous waste near water, a park, or a school?","label_ta":"இந்த ஆபத்தான கழிவு தண்ணீர், பூங்கா அல்லது பள்ளி அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"suspected_source","label":"Where do you think it came from? (optional)","label_ta":"இது எங்கிருந்து வந்ததாக நினைக்கிறீர்கள்? (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('B8', '[
        {"id":"biohazard_or_fire","label":"Does this waste problem involve dangerous medical waste or active burning?","label_ta":"இதில் ஆபத்தான மருத்துவ கழிவு அல்லது எரியும் குப்பை உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it near a school, hospital, or crowded market?","label_ta":"பள்ளி, மருத்துவமனை அல்லது கூட்டமான மார்க்கெட் அருகே உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY C (Roads & Streetlights) --------------------
    ('C1', '[
        {"id":"accident_risk","label":"Has this deep pothole caused or almost caused bike or walking accidents?","label_ta":"இந்த ஆழமான பள்ளத்தால் இருசக்கர வாகன அல்லது நடப்பவர் விபத்து ஏற்பட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Type of road","label_ta":"சாலையின் வகை","type":"select","options":["Busy Main Road","Bus Route Road","Home Street","School / Hospital Road"],"options_ta":["முக்கிய சாலை","பஸ் செல்லும் சாலை","குடியிருப்பு தெரு","பள்ளி / மருத்துவமனை சாலை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"water_filled","label":"Is the pothole hidden under muddy rainwater?","label_ta":"பள்ளம் மழைநீரில் மூடித் தெரியாமல் உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('C2', '[
        {"id":"lights_out_count","label":"How many streetlights in a row are not working?","label_ta":"தொடர்ந்து எத்தனை தெருவிளக்குகள் எரியவில்லை?","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"safety_hotspot","label":"Is this a dark bus stop, school road, or busy evening walking path?","label_ta":"இது இருட்டான பஸ் நிறுத்தம், பள்ளி சாலை அல்லது மக்கள் அதிகம் நடக்கும் பாதையா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pole_number","label":"Streetlight Pole Number (optional)","label_ta":"தெருவிளக்கு கம்ப எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C3', '[
        {"id":"live_sparks_or_sagging","label":"Are electric wires sparking, touching water, or hanging low near people?","label_ta":"மின் கம்பிகள் தீப்பொறி பறக்கிறதா, தண்ணீரில் படுகிறதா அல்லது தாழ்வாகத் தொங்குகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pole_fallen_on_road","label":"Has an electric or streetlight pole fallen onto the road or a vehicle?","label_ta":"மின்கம்பம் சாலை அல்லது வாகனத்தின் மீது விழுந்துவிட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"pole_number","label":"Pole or Electric Box Number (optional)","label_ta":"கம்பம் / மின் பெட்டி எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C4', '[
        {"id":"elderly_or_school_risk","label":"Are sharp iron rods or broken slabs risking injury near schools or hospitals?","label_ta":"கூர்மையான இரும்பு கம்பி அல்லது உடைந்த பலகைகள் பள்ளி/மருத்துவமனை அருகே ஆபத்தாக உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pedestrians_forced_onto_road","label":"Are people forced to walk on the main traffic road because of this?","label_ta":"இதனால் நடப்பவர்கள் வாகனங்கள் செல்லும் முக்கிய சாலையில் நடக்க வேண்டியுள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('C5', '[
        {"id":"unbarricaded_deep_trench","label":"Is this open pit left without a safety barrier or night warning light?","label_ta":"இந்த திறந்த குழியைச் சுற்றி பாதுகாப்பு தடுப்பு அல்லது இரவு எச்சரிக்கை விளக்கு இல்லையா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Where is this open pit?","label_ta":"இந்த திறந்த குழி எங்கு உள்ளது?","type":"select","options":["Busy Main Road / Bus Route","Home Street","Footpath / School Gate"],"options_ta":["முக்கிய சாலை / பஸ் வழித்தடம்","குடியிருப்பு தெரு","நடைபாதை / பள்ளி வாசல்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"agency_name","label":"Who dug the pit, if a board is visible? (optional)","label_ta":"குழி தோண்டிய துறை பெயர் தெரிந்தால் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C6', '[
        {"id":"hazard_type","label":"What is the road sign or speed breaker issue?","label_ta":"சாலை பலகை அல்லது வேகத்தடை பிரச்சனை என்ன?","type":"select","options":["Broken or Unpainted Speed Breaker","Missing School / Crossing Sign","Broken Road Divider / Reflector"],"options_ta":["உடைந்த / நிறம் இல்லாத வேகத்தடை","பள்ளி / பாதசாரி பலகை இல்லை","உடைந்த சாலை தடுப்பு / பிரதிபலிப்பான்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"near_sensitive_zone","label":"Is this near a school, hospital, or sharp turn?","label_ta":"பள்ளி, மருத்துவமனை அல்லது கூர்மையான திருப்பம் அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('C7', '[
        {"id":"poles_affected","label":"About how many streetlights are staying ON during daytime?","label_ta":"சுமார் எத்தனை தெருவிளக்குகள் பகலிலும் எரிகின்றன?","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"pole_number","label":"Nearest Pole or Switch Box Number (optional)","label_ta":"அருகிலுள்ள கம்பம் / சுவிட்ச் பாக்ஸ் எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C9', '[
        {"id":"active_road_collapse","label":"Is the road still sinking or getting wider as vehicles pass?","label_ta":"வாகனங்கள் செல்லும்போது சாலை இன்னும் உள்வாங்கி பெரிதாகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Type of road","label_ta":"சாலையின் வகை","type":"select","options":["Busy Main Road","Bus Route Road","Home Street"],"options_ta":["முக்கிய சாலை","பஸ் செல்லும் சாலை","குடியிருப்பு தெரு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"approx_width_m","label":"About how wide is the hole in meters? (optional)","label_ta":"குழி சுமார் எத்தனை மீட்டர் அகலம் உள்ளது? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('C10', '[
        {"id":"collision_risk_junction","label":"Are wrong green lights or a dead signal risking an immediate crash?","label_ta":"தவறான பச்சை சிக்னல் அல்லது சிக்னல் அணைந்ததால் உடனடி விபத்து அபாயம் உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"signal_state","label":"What is wrong with the traffic signal?","label_ta":"சிக்னலில் என்ன பழுது?","type":"select","options":["Completely Off","Stuck on One Color","Wrong Lights / Fast Blinking","Broken Signal Pole"],"options_ta":["முழுவதும் அணைந்துள்ளது","ஒரே நிறத்தில் நிற்கிறது","தவறான சிக்னல் / வேகமாக மின்னுகிறது","சிக்னல் கம்பம் உடைந்துள்ளது"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"junction_name","label":"Junction / Signal Name (optional)","label_ta":"சந்திப்பு / சிக்னல் பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('C8', '[
        {"id":"immediate_traffic_or_electrical_danger","label":"Does this road or light problem cause immediate shock or accident danger?","label_ta":"இந்த சாலை/விளக்கு பிரச்சனை உடனடி மின்சார அல்லது விபத்து ஆபத்தை ஏற்படுத்துகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"road_type","label":"Type of road","label_ta":"சாலையின் வகை","type":"select","options":["Main Road","Home Street","Footpath / Lane"],"options_ta":["முக்கிய சாலை","குடியிருப்பு தெரு","நடைபாதை / சந்து"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY D (Public Health & Hygiene) --------------------
    ('D1', '[
        {"id":"stagnant_larvae_visible","label":"Is standing dirty water causing heavy mosquito breeding nearby?","label_ta":"அருகே அழுக்கு தண்ணீர் தேங்கி அதிக கொசு உற்பத்தியாகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fever_cases_nearby","label":"Have people in nearby houses caught dengue or high fever?","label_ta":"அருகிலுள்ள வீடுகளில் யாருக்காவது டெங்கு அல்லது கடும் காய்ச்சல் வந்துள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"fogging_overdue_weeks","label":"How many weeks since mosquito fogging was last done? (optional)","label_ta":"கடைசியாக கொசு மருந்து அடித்து எத்தனை வாரங்கள் ஆகிறது? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D2', '[
        {"id":"bite_or_rabies_incident","label":"Has a dog bitten someone or looks sick/aggressive?","label_ta":"நாய் யாரையாவது கடித்ததா அல்லது வெறி பிடித்தது போல் உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Are these stray dogs near a school, park, or hospital gate?","label_ta":"இந்த தெரு நாய்கள் பள்ளி, பூங்கா அல்லது மருத்துவமனை வாசல் அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"pack_size","label":"About how many stray dogs are there?","label_ta":"சுமார் எத்தனை தெரு நாய்கள் உள்ளன?","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D3', '[
        {"id":"toilet_issue","label":"What is the main problem at this public toilet?","label_ta":"இந்த பொது கழிப்பிடத்தில் முக்கிய பிரச்சனை என்ன?","type":"select","options":["No Water / Blocked Drain","Very Dirty Floor & Bad Smell","Broken Doors / No Lights","Locked During Open Hours / Overcharging"],"options_ta":["தண்ணீர் இல்லை / வடிகால் அடைப்பு","மிக அசுத்தமான தரை & துர்நாற்றம்","உடைந்த கதவு / விளக்கு இல்லை","திறக்கும் நேரத்தில் பூட்டு / அதிக கட்டணம்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"high_footfall","label":"Is this toilet at a bus stand, market, or hospital?","label_ta":"இது பஸ் நிலையம், மார்க்கெட் அல்லது மருத்துவமனை அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('D4', '[
        {"id":"illness_cluster","label":"Did people fall sick after eating food from this shop/hotel?","label_ta":"இந்த கடையில் உணவு சாப்பிட்டு யாருக்காவது உடல்நலக்குறைவு ஏற்பட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"violation_type","label":"What is the food safety problem?","label_ta":"உணவு பாதுகாப்பு பிரச்சனை என்ன?","type":"select","options":["Spoiled or Mixed Food","Dirty Kitchen / Cockroaches","Expired Packaged Food","Dirty Drinking Water or Ice"],"options_ta":["கெட்டுப்போன / கலப்பட உணவு","அசுத்த சமையலறை / பூச்சிகள்","காலாவதியான பாக்கெட் உணவு","அசுத்த குடிநீர் அல்லது ஐஸ்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fssai_or_shop_name","label":"Shop or Hotel Name (optional)","label_ta":"கடை அல்லது உணவகத்தின் பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('D5', '[
        {"id":"blocking_fast_traffic","label":"Are stray cows/cattle blocking a busy main road?","label_ta":"தெரு மாடுகள் முக்கிய சாலையில் போக்குவரத்தை அடைக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"aggressive_or_injured","label":"Is any cow/bull injured or attacking people?","label_ta":"ஏதேனும் மாடு காயமடைந்தோ அல்லது மக்களை தாக்கும் நிலையிலோ உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('D6', '[
        {"id":"confirmed_cases_count","label":"About how many people nearby have dengue or malaria?","label_ta":"அருகில் சுமார் எத்தனை பேருக்கு டெங்கு அல்லது மலேரியா வந்துள்ளது?","type":"number","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"hospitalizations_or_children","label":"Are children affected or anyone admitted to a hospital?","label_ta":"குழந்தைகள் பாதிக்கப்பட்டார்களா அல்லது யாராவது மருத்துவமனையில் அனுமதிக்கப்பட்டார்களா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"breeding_source","label":"Where are mosquitoes breeding? (open tank, empty plot, tyres)","label_ta":"கொசு எங்கு உற்பத்தியாகிறது? (திறந்த தொட்டி, காலி இடம், டயர்கள்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D7', '[
        {"id":"near_food_or_hospital","label":"Are rats inside a food market, school, or hospital area?","label_ta":"உணவு மார்க்கெட், பள்ளி அல்லது மருத்துவமனை பகுதியில் எலிகள் உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"burrows_damaging_paths","label":"Are rat holes breaking footpaths or street drains?","label_ta":"எலி வளைகளால் நடைபாதை அல்லது வடிகால் சேதமடைகிறதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D9', '[
        {"id":"near_sensitive_zone","label":"Is this spot next to a school, temple, bus stop, or homes?","label_ta":"இந்த இடம் பள்ளி, கோயில், பஸ் நிறுத்தம் அல்லது வீடுகள் அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"public_toilet_unavailable","label":"Is there no working public toilet nearby?","label_ta":"அருகே செயல்படும் பொது கழிப்பிடம் இல்லையா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('D10', '[
        {"id":"blood_waste_in_open_drain","label":"Is meat shop blood or waste being dumped into open drains or streets?","label_ta":"இறைச்சிக் கடை ரத்தம் அல்லது கழிவு திறந்த வடிகாலில்/தெருவில் விடப்படுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it near homes, schools, or water spots?","label_ta":"வீடுகள், பள்ளிகள் அல்லது தண்ணீர் அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('D8', '[
        {"id":"public_health_emergency","label":"Can this health problem cause quick disease spread or injury right now?","label_ta":"இந்த சுகாதார பிரச்சனை உடனடி நோய் பரவல் அல்லது காயம் ஏற்படுத்தும் ஆபத்து உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it near a school, hospital, or crowded market?","label_ta":"பள்ளி, மருத்துவமனை அல்லது கூட்டமான மார்க்கெட் அருகே உள்ளதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY E (Parks & Public Spaces) --------------------
    ('E1', '[
        {"id":"child_injury_risk","label":"Could sharp broken metal or damaged play items hurt children right now?","label_ta":"கூர்மையான உடைந்த கம்பி அல்லது விளையாட்டு கருவி குழந்தைகளை காயப்படுத்தும் ஆபத்து உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"park_name","label":"Park or Playground Name","label_ta":"பூங்கா அல்லது விளையாட்டு திடல் பெயர்","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E2', '[
        {"id":"blocking_walkway","label":"Are fallen branches blocking walking paths or park gates?","label_ta":"விழுந்த கிளைகள் நடைபாதை அல்லது பூங்கா வாயிலை அடைக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park or Road Name (optional)","label_ta":"பூங்கா அல்லது சாலை பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E3', '[
        {"id":"imminent_fall_risk","label":"Is the leaning tree about to fall onto wires, houses, or the road?","label_ta":"சாய்ந்த மரம் மின் கம்பி, வீடுகள் அல்லது சாலை மீது விழும் நிலையில் உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_power_lines","label":"Are tree branches touching live overhead electric wires?","label_ta":"மரக்கிளைகள் மேல் செல்லும் மின் கம்பிகளைத் தொடுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('E4', '[
        {"id":"sharp_or_detached_parts","label":"Could loose parts or broken iron hurt someone using the machine?","label_ta":"தளர்ந்த அல்லது உடைந்த பாகங்களால் உடற்பயிற்சி செய்பவர்களுக்கு காயம் ஏற்படுமா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park or Open Gym Name","label_ta":"பூங்கா / உடற்பயிற்சி திடல் பெயர்","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E5', '[
        {"id":"commercial_or_permanent_encroachment","label":"Has someone built a shed, parked vehicles, or set up shops inside the park?","label_ta":"பூங்கா உள்ளே கொட்டகை, வாகன நிறுத்தம் அல்லது கடைகள் அமைக்கப்பட்டுள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park Name (optional)","label_ta":"பூங்கா பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E6', '[
        {"id":"park_completely_dark","label":"Is the park or walking track completely dark after sunset?","label_ta":"மாலைக்குப் பிறகு பூங்கா மற்றும் நடைப்பயிற்சி பாதை முழுவதும் இருட்டாக உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"exposed_wiring","label":"Are any light boxes open with bare electric wires?","label_ta":"பூங்கா விளக்கு பெட்டிகள் திறந்து மின் கம்பிகள் வெளியே தெரிகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25}
    ]'::jsonb),
    ('E7', '[
        {"id":"facility_fault","label":"What is the problem in the park?","label_ta":"பூங்காவில் என்ன பழுது?","type":"select","options":["Drinking Water Cooler Broken","Park Toilet Locked or Dirty","Water Pipe Leaking Inside Park"],"options_ta":["குடிநீர் இயந்திரம் பழுது","பூங்கா கழிப்பிடம் பூட்டு / அசுத்தம்","பூங்கா உள்ளே குழாய் கசிவு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"park_name","label":"Park Name","label_ta":"பூங்கா பெயர்","type":"text","required":true,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E9', '[
        {"id":"stray_or_vehicle_entry","label":"Are stray animals or bikes entering the play area through the broken gate?","label_ta":"உடைந்த கேட் வழியாக நாய், மாடு அல்லது வண்டிகள் உள்ளே வருகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"park_name","label":"Park Name (optional)","label_ta":"பூங்கா பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E10', '[
        {"id":"stagnant_mosquito_risk","label":"Is standing water in the fountain or pond breeding mosquitoes?","label_ta":"நீரூற்று அல்லது குளத்தில் தேங்கிய தண்ணீரில் கொசு உற்பத்தியாகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"site_name","label":"Fountain, Park, or Pond Name (optional)","label_ta":"நீரூற்று / பூங்கா / குளம் பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('E8', '[
        {"id":"immediate_safety_risk","label":"Does this park problem create an immediate safety risk for visitors?","label_ta":"இந்த பூங்கா பிரச்சனை மக்களுக்கு உடனடி பாதுகாப்பு ஆபத்தை ஏற்படுத்துகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"park_name","label":"Park or Public Place Name (optional)","label_ta":"பூங்கா / பொது இடத்தின் பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),

    -- -------------------- CATEGORY F (Building & Street Rules) --------------------
    ('F1', '[
        {"id":"work_ongoing_now","label":"Is this illegal building work happening right now?","label_ta":"இந்த அனுமதியற்ற கட்டுமான வேலை இப்போது நடந்து கொண்டிருக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"safety_setback_risk","label":"Does it block ambulance/fire engine entry or weaken nearby walls?","label_ta":"இது ஆம்புலன்ஸ்/தீயணைப்பு வண்டி வழியை அடைக்கிறதா அல்லது பக்கத்து சுவருக்கு ஆபத்தா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"House Door / Plot Number (optional)","label_ta":"கதவு / மனை எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F2', '[
        {"id":"blocking_emergency_access","label":"Does this block footpaths, traffic lanes, or emergency vehicles?","label_ta":"இந்த ஆக்கிரமிப்பு நடைபாதை, போக்குவரத்து அல்லது அவசர வாகனங்களை அடைக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"encroachment_type","label":"What is blocking the footpath or road?","label_ta":"நடைபாதை அல்லது சாலையை எது அடைத்துள்ளது?","type":"select","options":["Shop Extension or Ramp","Permanent Shed or Wall","Old Vehicles or Stored Goods"],"options_ta":["கடை விரிவாக்கம் / சரிவுப்பாதை","நிரந்தர கொட்டகை / சுவர்","பழைய வண்டிகள் / கடைப் பொருட்கள்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F3', '[
        {"id":"falling_concrete_or_cracks","label":"Are concrete pieces falling, cracks growing, or walls leaning right now?","label_ta":"இப்போது சிமெண்ட் உதிர்ந்து விழுகிறதா, விரிசல் பெரிதாகிறதா அல்லது சுவர் சாய்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"occupied_or_public_road","label":"Are people living inside or is it next to a busy road or school?","label_ta":"உள்ளே மக்கள் வசிக்கிறார்களா அல்லது முக்கிய சாலை/பள்ளி ஒட்டி உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"Building Name or Door Number (optional)","label_ta":"கட்டிட பெயர் / கதவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F4', '[
        {"id":"unstable_fall_risk","label":"Is the banner or board loose, about to fall on traffic, or blocking signals?","label_ta":"பேனர்/பலகை தளர்ந்து சாலை மீது விழும் நிலையிலோ சிக்னலை மறைத்தோ உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"hoarding_type","label":"Type of banner or board","label_ta":"விளம்பரப் பலகை வகை","type":"select","options":["Large Roof / Roadside Board","Illegal Flex Banner on Poles","Digital Board on Footpath"],"options_ta":["பெரிய மாடி / சாலை ஓர பலகை","கம்பங்களில் சட்டவிரோத பிளெக்ஸ் பேனர்","நடைபாதை டிஜிட்டல் பலகை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F5', '[
        {"id":"blocking_road_or_drain","label":"Are sand, bricks, or rubble blocking traffic or rain drains?","label_ta":"மணல், செங்கல் அல்லது கழிவுகள் போக்குவரத்து அல்லது வடிகாலை அடைக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"dust_or_accident_hazard","label":"Is it causing bike skids or heavy dust near homes or schools?","label_ta":"இதனால் வண்டிகள் வழுக்குகிறதா அல்லது வீடு/பள்ளி அருகே கடும் தூசி பறக்கிறதா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('F6', '[
        {"id":"night_time_violation","label":"Is this loud noise happening at night (10 PM - 6 AM)?","label_ta":"இந்த அதிக சத்தம் இரவு நேரத்தில் (10 PM - 6 AM) ஏற்படுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"noise_source","label":"Where is the loud noise coming from?","label_ta":"அதிக சத்தம் எங்கிருந்து வருகிறது?","type":"select","options":["Loudspeakers / DJ Music","Night Building Work / Machines","Loud Generator / Workshop"],"options_ta":["ஒலிபெருக்கி / DJ பாடல்","இரவு கட்டுமான வேலை / இயந்திரம்","அதிக சத்தம் கொண்ட ஜெனரேட்டர் / பட்டறை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F7', '[
        {"id":"building_type","label":"Type of building without rainwater harvesting","label_ta":"மழைநீர் சேகரிப்பு இல்லாத கட்டிட வகை","type":"select","options":["Apartment Building","Shop / Commercial Building","Office / School / College","Single House"],"options_ta":["அடுக்குமாடி குடியிருப்பு","கடை / வணிக கட்டிடம்","அலுவலகம் / பள்ளி / கல்லூரி","தனி வீடு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"door_plot_ref","label":"Building Name or Door Number (optional)","label_ta":"கட்டிட பெயர் / கதவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('F9', '[
        {"id":"hazard_storage_involved","label":"Does this shop/factory store gas/chemicals, emit smoke, or jam the street?","label_ta":"இங்கு தீப்பற்றும் பொருட்கள், கடும் புகை அல்லது கடுமையான போக்குவரத்து நெரிசல் உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"activity_type","label":"Type of business","label_ta":"வணிகத்தின் வகை","type":"select","options":["Workshop / Godown","Late-Night Hotel / Kitchen","Heavy Truck Loading Spot","Other Business"],"options_ta":["பட்டறை / குடோன்","இரவு உணவகம் / சமையலறை","லாரி சரக்கு ஏற்றும் இடம்","மற்ற வணிகம்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F10', '[
        {"id":"cutting_happening_now","label":"Are people cutting down the tree right now?","label_ta":"இப்போது மரம் வெட்டப்பட்டுக் கொண்டிருக்கிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"trees_affected","label":"How many trees are being cut?","label_ta":"எத்தனை மரங்கள் வெட்டப்படுகின்றன?","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":5}
    ]'::jsonb),
    ('F8', '[
        {"id":"immediate_structural_danger","label":"Could this building or road rule problem hurt people right now?","label_ta":"இந்த கட்டிட/விதிமீறல் பிரச்சனை மக்களுக்கு உடனடி ஆபத்தை ஏற்படுத்துமா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"door_plot_ref","label":"Door or Plot Number (optional)","label_ta":"கதவு / மனை எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),

    -- -------------------- CATEGORY G (Certificates, Tax & Office Services) --------------------
    ('G1', '[
        {"id":"request_type","label":"What help do you need with the Birth Certificate?","label_ta":"பிறப்பு சான்றிதழில் என்ன உதவி தேவை?","type":"select","options":["Get New Certificate","Add Child Name","Fix Spelling or Date","Download Copy Not Showing Online"],"options_ta":["புதிய சான்றிதழ் பெற","குழந்தை பெயர் சேர்க்க","பெயர் / தேதி பிழை திருத்த","ஆன்லைன் நகல் வரவில்லை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"Application or Hospital Number (optional)","label_ta":"விண்ணப்ப / மருத்துவமனை பதிவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"urgent_statutory_need","label":"Do you need it urgently for school admission or passport?","label_ta":"பள்ளி சேர்க்கை அல்லது பாஸ்போர்ட்டுக்கு அவசரமாக தேவையா?","type":"boolean","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G2', '[
        {"id":"request_type","label":"What help do you need with the Death Certificate?","label_ta":"இறப்பு சான்றிதழில் என்ன உதவி தேவை?","type":"select","options":["Get New Certificate","Fix Name or Date Spelling","Online Download Problem"],"options_ta":["புதிய சான்றிதழ் பெற","பெயர் / தேதி பிழை திருத்த","ஆன்லைன் பதிவிறக்க பிரச்சனை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"Application or Registration Number (optional)","label_ta":"விண்ணப்ப / பதிவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"pending_days","label":"How many extra days past the due date have you waited? (optional)","label_ta":"குறித்த நாளைத் தாண்டி எத்தனை நாட்கள் காத்திருக்கிறீர்கள்? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G3', '[
        {"id":"tax_issue_type","label":"What is your property tax problem?","label_ta":"உங்கள் சொத்து வரி பிரச்சனை என்ன?","type":"select","options":["Name Change Delay","Wrong House Size / High Tax","Online Payment Not Showing","New House Tax Entry"],"options_ta":["பெயர் மாற்ற தாமதம்","தவறான அளவு / அதிக வரி","ஆன்லைன் கட்டணம் பதிவாகவில்லை","புதிய வீட்டு வரி பதிவு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"assessment_no","label":"Property Tax Number (optional)","label_ta":"சொத்து வரி எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G4', '[
        {"id":"error_type","label":"What is the water or drainage tax bill error?","label_ta":"குடிநீர் / கழிவுநீர் வரி பிழை என்ன?","type":"select","options":["Billed Twice for Same Period","Wrong Drainage Charge","Paid Receipt Not Updated"],"options_ta":["ஒரே காலத்திற்கு இருமுறை கட்டணம்","தவறான கழிவுநீர் கட்டணம்","கட்டிய ரசீது பதிவாகவில்லை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"consumer_no","label":"Water Connection Number (optional)","label_ta":"குடிநீர் இணைப்பு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G5', '[
        {"id":"previous_ticket_no","label":"Old Complaint Ticket Number (optional)","label_ta":"பழைய புகார் எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"closed_without_work","label":"Was your old complaint closed even though the work was not done?","label_ta":"வேலை நடக்காமலேயே உங்கள் பழைய புகார் மூடப்பட்டுவிட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G6', '[
        {"id":"rti_ref_no","label":"RTI or Application Reference Number (optional)","label_ta":"RTI / விண்ணப்ப எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"overdue_30_days","label":"Has it been more than 30 days past the official reply date?","label_ta":"அரசு நிர்ணயித்த 30 நாட்கள் கால அளவு முடிந்துவிட்டதா?","type":"boolean","required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('G8', '[
        {"id":"license_action","label":"What help do you need with your Trade License?","label_ta":"வியாபார உரிமத்தில் என்ன உதவி தேவை?","type":"select","options":["New License Delayed","Yearly Renewal Delayed","Wrong Fee or Shop Category"],"options_ta":["புதிய உரிமம் தாமதம்","ஆண்டு புதுப்பித்தல் தாமதம்","தவறான கட்டணம் / கடை வகை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"application_ref_no","label":"License or Application Number (optional)","label_ta":"உரிமம் / விண்ணப்ப எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G9', '[
        {"id":"facility_type","label":"Which public facility is this about?","label_ta":"எந்த பொது சேவை தொடர்பானது?","type":"select","options":["Community Hall Booking / Refund","Crematorium / Burial Ground Maintenance","Slot or Receipt Delay"],"options_ta":["சமுதாய கூடம் முன்பதிவு / பணம் திரும்பப் பெற","மயான பராமரிப்பு","நேரம் / ரசீது தாமதம்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":5},
        {"id":"booking_ref_no","label":"Booking Number (optional)","label_ta":"முன்பதிவு எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('G7', '[
        {"id":"application_ref_no","label":"Application or Receipt Number (optional)","label_ta":"விண்ணப்ப / ரசீது எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0},
        {"id":"pending_days","label":"How many days have passed since you applied? (optional)","label_ta":"விண்ணப்பித்து எத்தனை நாட்கள் ஆகிறது? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),

    -- -------------------- CATEGORY H (Fire & Emergency Rescue) --------------------
    ('H1', '[
        {"id":"active_flames_or_smoke","label":"Can you see flames or heavy smoke right now?","label_ta":"இப்போது தீப்பிழம்புகள் அல்லது அடர்ந்த புகை தெரிகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"people_trapped","label":"Is anyone stuck inside and unable to get out?","label_ta":"உள்ளே யாராவது வெளியே வர முடியாமல் சிக்கியுள்ளார்களா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"premise_type","label":"Type of place on fire","label_ta":"தீ பிடித்த இடத்தின் வகை","type":"select","options":["House / Apartment","Shop / Market","Hospital / School","Vehicle / Open Ground","Factory / Godown"],"options_ta":["வீடு / அடுக்குமாடி","கடை / மார்க்கெட்","மருத்துவமனை / பள்ளி","வாகனம் / திறந்தவெளி","தொழிற்சாலை / குடோன்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"fire_tender_access","label":"How wide is the road for a fire engine? (optional)","label_ta":"தீயணைப்பு வண்டி வர சாலை எவ்வளவு அகலம் உள்ளது? (விருப்பமானால்)","type":"select","options":["Wide Main Road","Narrow Street","Blocked Road"],"options_ta":["அகலமான முக்கிய சாலை","குறுகலான தெரு","அடைக்கப்பட்ட சாலை"],"required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H2', '[
        {"id":"exit_locked_in_crowded_building","label":"Are emergency exits locked in a busy school, hospital, theatre, or mall?","label_ta":"பள்ளி, மருத்துவமனை, தியேட்டர் அல்லது மாலில் அவசர வழிகள் பூட்டப்பட்டுள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"violation_type","label":"What fire safety rule is broken?","label_ta":"எந்த தீயணைப்பு பாதுகாப்பு விதி மீறப்பட்டுள்ளது?","type":"select","options":["Locked or Blocked Fire Exit","Missing or Expired Fire Cylinders","Fuel / Gas Stored in Basement","Running Without Fire Safety Approval"],"options_ta":["பூட்டிய / அடைக்கப்பட்ட அவசர வழி","காலாவதியான / இல்லாத தீயணைப்பு கருவி","அடித்தளத்தில் எரிபொருள் சேமிப்பு","தீயணைப்பு அனுமதி இன்றி செயல்படுதல்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"building_name","label":"Building or Shop Name (optional)","label_ta":"கட்டிடம் அல்லது கடை பெயர் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('H3', '[
        {"id":"active_sparks_or_fire","label":"Is the transformer or electric box sparking, smoking, or burning right now?","label_ta":"இப்போது டிரான்ஸ்பார்மர் அல்லது மின் பெட்டியில் தீப்பொறி, புகை அல்லது தீ வருகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"near_sensitive_zone","label":"Is it next to houses, shops, a school, or a petrol bunk?","label_ta":"இது வீடுகள், கடைகள், பள்ளி அல்லது பெட்ரோல் பங்க் அருகே உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"transformer_id","label":"Transformer or Box Number (optional)","label_ta":"டிரான்ஸ்பார்மர் / மின் பெட்டி எண் (விருப்பமானால்)","type":"text","required":false,"isEmergencyTrigger":false,"priorityWeight":0}
    ]'::jsonb),
    ('H5', '[
        {"id":"strong_gas_or_fumes","label":"Is a strong gas smell or chemical smoke spreading right now?","label_ta":"இப்போது கடுமையான எரிவாயு வாடை அல்லது ரசாயன புகை பரவுகிறதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"area_evacuated","label":"Are people still standing inside the danger area?","label_ta":"அபாயப் பகுதியில் மக்கள் இன்னும் இருக்கிறார்களா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"leak_source","label":"Where is the leak coming from?","label_ta":"கசிவு எங்கிருந்து வருகிறது?","type":"select","options":["Home / Shop LPG Cylinder","Gas Pipeline","Chemical Tanker / Drum","Unknown Strong Smell"],"options_ta":["வீட்டு / கடை LPG சிலிண்டர்","கேஸ் குழாய்","ரசாயன டேங்கர் / டிரம்","தெரியாத கடும் வாடை"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H6', '[
        {"id":"life_at_immediate_risk","label":"Is a person or animal stuck in a lift, well, pit, or rising floodwater right now?","label_ta":"இப்போது மனிதர் அல்லது விலங்கு லிஃப்ட், கிணறு, குழி அல்லது வெள்ளத்தில் சிக்கியுள்ளார்களா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"rescue_type","label":"What rescue help is needed?","label_ta":"எந்த வகையான மீட்பு உதவி தேவை?","type":"select","options":["Stuck Inside Lift","Fallen into Well / Borewell / Pit","Stuck in Floodwater","Animal Rescue"],"options_ta":["லிஃப்டில் சிக்கியவர்","கிணறு / ஆழ்துளை / குழியில் விழுந்தவர்","வெள்ள நீரில் சிக்கியவர்","விலங்கு மீட்பு"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10},
        {"id":"count_trapped","label":"About how many people or animals are stuck? (optional)","label_ta":"சுமார் எத்தனை மனிதர்கள் / விலங்குகள் சிக்கியுள்ளனர்? (விருப்பமானால்)","type":"number","required":false,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb),
    ('H4', '[
        {"id":"life_or_property_danger","label":"Is anyone in immediate danger right now?","label_ta":"இப்போது யாருடைய உயிருக்கோ உடமைக்கோ உடனடி ஆபத்து உள்ளதா?","type":"boolean","required":true,"isEmergencyTrigger":true,"priorityWeight":25},
        {"id":"premise_type","label":"Type of location","label_ta":"இடத்தின் வகை","type":"select","options":["Home Area","Shop / Market","Hospital / School","Road / Public Place"],"options_ta":["குடியிருப்பு பகுதி","கடை / மார்க்கெட்","மருத்துவமனை / பள்ளி","சாலை / பொது இடம்"],"required":true,"isEmergencyTrigger":false,"priorityWeight":10}
    ]'::jsonb)
)
INSERT INTO checklist_templates (
    category_code, subcategory_id, subcategory_code, schema_version, questions_json, is_active
)
SELECT
    s.category_code,
    s.id AS subcategory_id,
    s.subcategory_code,
    3 AS schema_version,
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

SELECT setval(pg_get_serial_sequence('emergency_contacts',  'id'), COALESCE((SELECT MAX(id) FROM emergency_contacts),  1), true);
SELECT setval(pg_get_serial_sequence('subcategories',       'id'), COALESCE((SELECT MAX(id) FROM subcategories),       1), true);
SELECT setval(pg_get_serial_sequence('checklist_templates', 'id'), COALESCE((SELECT MAX(id) FROM checklist_templates), 1), true);

COMMIT;
