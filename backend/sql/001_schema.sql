-- ============================================================================
-- Unified Municipal Grievance & Civic Operations Platform
-- File: backend/sql/001_schema.sql
-- Engine: PostgreSQL 15+ with PostGIS 3+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
SET search_path TO public, extensions;

-- ============================================================================
-- 1. Administrative Hierarchy & Spatial Jurisdiction Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS municipalities (
    id           SERIAL PRIMARY KEY,
    code         VARCHAR(30) NOT NULL UNIQUE,
    name         VARCHAR(150) NOT NULL,
    district     VARCHAR(100) NOT NULL,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    center_lat   DOUBLE PRECISION,
    center_lng   DOUBLE PRECISION,
    center_point GEOMETRY(Point, 4326),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_municipalities_center_point_gist
    ON municipalities USING GIST (center_point);

CREATE TABLE IF NOT EXISTS departments (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(30) NOT NULL UNIQUE,
    name        VARCHAR(150) NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS zones (
    id              SERIAL PRIMARY KEY,
    municipality_id INT NOT NULL REFERENCES municipalities(id) ON DELETE RESTRICT,
    code            VARCHAR(30) NOT NULL,
    name            VARCHAR(150) NOT NULL,
    UNIQUE (municipality_id, code)
);

CREATE INDEX IF NOT EXISTS idx_zones_municipality_id
    ON zones (municipality_id);

CREATE TABLE IF NOT EXISTS wards (
    id                SERIAL PRIMARY KEY,
    municipality_id   INT NOT NULL REFERENCES municipalities(id) ON DELETE RESTRICT,
    zone_id           INT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
    ward_number       INT NOT NULL CHECK (ward_number > 0),
    name              VARCHAR(150) NOT NULL,
    boundary          GEOMETRY(Polygon, 4326) NOT NULL,
    gps_buffer_meters INT NOT NULL DEFAULT 30 CHECK (gps_buffer_meters >= 0),
    UNIQUE (municipality_id, ward_number)
);

CREATE INDEX IF NOT EXISTS idx_wards_boundary_gist
    ON wards USING GIST (boundary);

CREATE INDEX IF NOT EXISTS idx_wards_municipality_zone
    ON wards (municipality_id, zone_id);

CREATE TABLE IF NOT EXISTS subdivisions (
    id              SERIAL PRIMARY KEY,
    municipality_id INT NOT NULL REFERENCES municipalities(id) ON DELETE RESTRICT,
    zone_id         INT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
    department_id   INT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    code            VARCHAR(40) NOT NULL UNIQUE,
    name            VARCHAR(180) NOT NULL,
    contact_phone   VARCHAR(25)
);

CREATE INDEX IF NOT EXISTS idx_subdivisions_muni_zone_dept
    ON subdivisions (municipality_id, zone_id, department_id);

CREATE TABLE IF NOT EXISTS local_teams (
    id              SERIAL PRIMARY KEY,
    subdivision_id  INT NOT NULL REFERENCES subdivisions(id) ON DELETE RESTRICT,
    name            VARCHAR(150) NOT NULL,
    specialty       VARCHAR(150),
    max_daily_tasks INT NOT NULL DEFAULT 10 CHECK (max_daily_tasks > 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (subdivision_id, name)
);

CREATE INDEX IF NOT EXISTS idx_local_teams_subdivision_id
    ON local_teams (subdivision_id);

-- ============================================================================
-- 2. Civic Service Taxonomy, Checklists & Routing Rules
-- ============================================================================

CREATE TABLE IF NOT EXISTS categories (
    code                       CHAR(1) PRIMARY KEY CHECK (code IN ('A','B','C','D','E','F','G','H')),
    name                       VARCHAR(150) NOT NULL UNIQUE,
    description                TEXT,
    name_ta                    TEXT NULL,
    description_ta             TEXT NULL,
    duplicate_radius_meters    INT NOT NULL DEFAULT 100 CHECK (duplicate_radius_meters >= 0),
    duplicate_window_days      INT NOT NULL DEFAULT 7 CHECK (duplicate_window_days > 0),
    similarity_threshold       NUMERIC(3,2) NOT NULL DEFAULT 0.75 CHECK (similarity_threshold >= 0.00 AND similarity_threshold <= 1.00),
    default_sla_hours          INT NOT NULL DEFAULT 48 CHECK (default_sla_hours > 0),
    requires_completion_photo  BOOLEAN NOT NULL DEFAULT TRUE,
    requires_inspection_report BOOLEAN NOT NULL DEFAULT FALSE,
    requires_official_doc      BOOLEAN NOT NULL DEFAULT FALSE,
    is_emergency_eligible      BOOLEAN NOT NULL DEFAULT FALSE,
    is_emergency_default       BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS subcategories (
    id               SERIAL PRIMARY KEY,
    category_code    CHAR(1) NOT NULL REFERENCES categories(code) ON DELETE RESTRICT,
    subcategory_code VARCHAR(10) UNIQUE,
    name             VARCHAR(150) NOT NULL,
    name_ta          TEXT NULL,
    description_ta   TEXT NULL,
    default_severity INT NOT NULL DEFAULT 2 CHECK (default_severity BETWEEN 1 AND 5),
    sla_hours        INTEGER CHECK (sla_hours IS NULL OR sla_hours > 0),
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (category_code, name)
);

CREATE INDEX IF NOT EXISTS idx_subcategories_category_code
    ON subcategories (category_code);

CREATE TABLE IF NOT EXISTS checklist_templates (
    id               SERIAL PRIMARY KEY,
    category_code    CHAR(1) NOT NULL REFERENCES categories(code) ON DELETE RESTRICT,
    subcategory_id   INT REFERENCES subcategories(id) ON DELETE SET NULL,
    subcategory_code VARCHAR(10),
    schema_version   INT NOT NULL DEFAULT 1 CHECK (schema_version > 0),
    questions_json   JSONB NOT NULL,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
    id              SERIAL PRIMARY KEY,
    municipality_id INTEGER REFERENCES municipalities(id) ON DELETE CASCADE,
    subdivision_id  INTEGER NULL REFERENCES subdivisions(id) ON DELETE CASCADE,
    office_level    VARCHAR(20) NOT NULL DEFAULT 'MAIN_OFFICE'
                        CHECK (office_level IN ('MAIN_OFFICE', 'SUBDIVISION')),
    category_code   VARCHAR(4) NULL,
    wing_name       VARCHAR(120) NOT NULL,
    contact_person  VARCHAR(120) NULL,
    phone_number    VARCHAR(30) NOT NULL,
    notes           TEXT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    approval_status VARCHAR(25) NOT NULL DEFAULT 'APPROVED'
                        CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED')),
    submitted_by    UUID NULL,
    approved_by     UUID NULL,
    updated_by      UUID NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checklist_templates_cat_subcat
    ON checklist_templates (category_code, subcategory_id);

CREATE TABLE IF NOT EXISTS ward_category_routing (
    id             SERIAL PRIMARY KEY,
    ward_id        INT NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
    category_code  CHAR(1) NOT NULL REFERENCES categories(code) ON DELETE RESTRICT,
    department_id  INT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    subdivision_id INT NOT NULL REFERENCES subdivisions(id) ON DELETE RESTRICT,
    UNIQUE (ward_id, category_code)
);

CREATE INDEX IF NOT EXISTS idx_ward_category_routing_subdivision
    ON ward_category_routing (subdivision_id);

CREATE INDEX IF NOT EXISTS idx_ward_category_routing_dept
    ON ward_category_routing (department_id);

-- ============================================================================
-- 3. Identity & Role-Based Access Control
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name        VARCHAR(150) NOT NULL,
    email            VARCHAR(255) NOT NULL UNIQUE,
    phone            VARCHAR(25),
    password_hash    TEXT NULL,
    google_sub       VARCHAR(128) NULL,
    default_landmark TEXT NULL,
    role             VARCHAR(25) NOT NULL CHECK (
                         role IN ('CITIZEN','MAIN_OFFICE','SUBDIVISION','LOCAL_TEAM','SYSTEM_ADMIN')
                     ),
    municipality_id  INT REFERENCES municipalities(id) ON DELETE SET NULL,
    subdivision_id   INT REFERENCES subdivisions(id) ON DELETE SET NULL,
    local_team_id    INT REFERENCES local_teams(id) ON DELETE SET NULL,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_google_sub
    ON users (google_sub)
    WHERE google_sub IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_role
    ON users (role);

CREATE INDEX IF NOT EXISTS idx_users_municipality_subdivision
    ON users (municipality_id, subdivision_id);

CREATE TABLE IF NOT EXISTS email_verification_otps (
    id              SERIAL PRIMARY KEY,
    email           VARCHAR(255) NOT NULL,
    otp_hash        VARCHAR(255) NOT NULL,
    full_name       VARCHAR(255) NOT NULL,
    phone           VARCHAR(30) NULL,
    municipality_id INTEGER NULL REFERENCES municipalities(id) ON DELETE SET NULL,
    attempts        INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    expires_at      TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_otps_email_exp
    ON email_verification_otps (LOWER(email), expires_at);

-- ============================================================================
-- 4. Core Grievance Lifecycle, Duplicate Links & Media Evidence
-- ============================================================================

CREATE TABLE IF NOT EXISTS complaints (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_no             VARCHAR(30) UNIQUE NOT NULL,
    citizen_id            UUID REFERENCES users(id) ON DELETE SET NULL,
    channel               VARCHAR(20) NOT NULL DEFAULT 'WEB' CHECK (channel IN ('WEB','VOICE_BOT')),
    category_code         CHAR(1) NOT NULL REFERENCES categories(code) ON DELETE RESTRICT,
    subcategory_id        INT REFERENCES subcategories(id) ON DELETE SET NULL,
    title                 TEXT NOT NULL,
    description           TEXT NOT NULL,
    latitude              DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude BETWEEN -90.0 AND 90.0)),
    longitude             DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude BETWEEN -180.0 AND 180.0)),
    location_point        GEOMETRY(Point, 4326),
    landmark              TEXT,
    municipality_id       INT REFERENCES municipalities(id) ON DELETE RESTRICT,
    zone_id               INT REFERENCES zones(id) ON DELETE RESTRICT,
    ward_id               INT REFERENCES wards(id) ON DELETE RESTRICT,
    department_id         INT REFERENCES departments(id) ON DELETE RESTRICT,
    subdivision_id        INT REFERENCES subdivisions(id) ON DELETE RESTRICT,
    assigned_team_id      INT REFERENCES local_teams(id) ON DELETE SET NULL,
    status                VARCHAR(35) NOT NULL DEFAULT 'SUBMITTED' CHECK (
                              status IN (
                                  'SUBMITTED',
                                  'UNDER_REVIEW',
                                  'ASSIGNED',
                                  'ACCEPTED',
                                  'IN_PROGRESS',
                                  'BLOCKED',
                                  'PENDING_VERIFICATION',
                                  'RETURNED_FOR_REWORK',
                                  'VERIFIED',
                                  'AWAITING_CITIZEN_CONFIRMATION',
                                  'CLOSED',
                                  'REOPENED',
                                  'CANCELLED',
                                  'DUPLICATE_LINKED'
                              )
                          ),
    blocker_reason        TEXT NULL,
    is_emergency          BOOLEAN NOT NULL DEFAULT FALSE,
    is_fire_service       BOOLEAN NOT NULL DEFAULT FALSE,
    is_sos_mode           BOOLEAN NOT NULL DEFAULT FALSE,
    citizen_callback_phone VARCHAR(30),
    upvote_count          INTEGER NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
    priority_score        NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (priority_score >= 0),
    priority_band         VARCHAR(15) NOT NULL DEFAULT 'MEDIUM' CHECK (
                              priority_band IN ('LOW','MEDIUM','HIGH','URGENT','CRITICAL')
                          ),
    priority_reason       JSONB NOT NULL DEFAULT '{}'::jsonb,
    recomplaint_parent_id UUID REFERENCES complaints(id) ON DELETE SET NULL,
    checklist_responses   JSONB NOT NULL DEFAULT '{}'::jsonb,
    deadline_at           TIMESTAMPTZ,
    version               INT NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_complaints_not_self_parent CHECK (
        recomplaint_parent_id IS NULL OR recomplaint_parent_id <> id
    )
);

-- Required operational and spatial indexes on complaints
CREATE INDEX IF NOT EXISTS idx_complaints_location_point_gist
    ON complaints USING GIST (location_point);

CREATE INDEX IF NOT EXISTS idx_complaints_operational_composite
    ON complaints (status, category_code, ward_id, subdivision_id, deadline_at);

CREATE INDEX IF NOT EXISTS idx_complaints_status
    ON complaints (status);

CREATE INDEX IF NOT EXISTS idx_complaints_category_code
    ON complaints (category_code);

CREATE INDEX IF NOT EXISTS idx_complaints_ward_id
    ON complaints (ward_id);

CREATE INDEX IF NOT EXISTS idx_complaints_subdivision_id
    ON complaints (subdivision_id);

CREATE INDEX IF NOT EXISTS idx_complaints_deadline_at
    ON complaints (deadline_at);

CREATE INDEX IF NOT EXISTS idx_complaints_citizen_id
    ON complaints (citizen_id);

CREATE INDEX IF NOT EXISTS idx_complaints_assigned_team_id
    ON complaints (assigned_team_id);

CREATE INDEX IF NOT EXISTS idx_complaints_municipality_id
    ON complaints (municipality_id);

CREATE INDEX IF NOT EXISTS idx_complaints_blocked_holds
    ON complaints (municipality_id, subdivision_id, updated_at DESC)
    WHERE status = 'BLOCKED';

-- Automatic updated_at maintenance trigger
CREATE OR REPLACE FUNCTION set_complaints_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON complaints;
CREATE TRIGGER trg_complaints_updated_at
    BEFORE UPDATE ON complaints
    FOR EACH ROW
    EXECUTE FUNCTION set_complaints_updated_at();

CREATE TABLE IF NOT EXISTS complaint_links (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    primary_complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    linked_complaint_id  UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    link_type            VARCHAR(20) NOT NULL DEFAULT 'DUPLICATE' CHECK (
                             link_type IN ('DUPLICATE','RELATED','RECOMPLAINT')
                         ),
    similarity_score     NUMERIC(4,3) CHECK (
                             similarity_score IS NULL OR (similarity_score >= 0.000 AND similarity_score <= 1.000)
                         ),
    score_breakdown      JSONB,
    status               VARCHAR(20) NOT NULL DEFAULT 'SUGGESTED' CHECK (
                             status IN ('SUGGESTED','CONFIRMED','DISMISSED')
                         ),
    reviewed_by          UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (primary_complaint_id, linked_complaint_id),
    CONSTRAINT chk_complaint_links_distinct CHECK (primary_complaint_id <> linked_complaint_id)
);

CREATE INDEX IF NOT EXISTS idx_complaint_links_primary
    ON complaint_links (primary_complaint_id);

CREATE INDEX IF NOT EXISTS idx_complaint_links_linked
    ON complaint_links (linked_complaint_id);

CREATE INDEX IF NOT EXISTS idx_complaint_links_status
    ON complaint_links (status);

CREATE TABLE IF NOT EXISTS complaint_media (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id    UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    uploaded_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    media_stage     VARCHAR(25) NOT NULL CHECK (
                        media_stage IN ('INTAKE','INSPECTION','COMPLETION','OFFICIAL_DOC')
                    ),
    storage_bucket  VARCHAR(100) NOT NULL DEFAULT 'complaint-media',
    object_key      TEXT NOT NULL,
    file_name       TEXT,
    mime_type       VARCHAR(100),
    file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
    is_restricted   BOOLEAN NOT NULL DEFAULT FALSE,
    capture_lat     DOUBLE PRECISION CHECK (capture_lat IS NULL OR (capture_lat BETWEEN -90.0 AND 90.0)),
    capture_lng     DOUBLE PRECISION CHECK (capture_lng IS NULL OR (capture_lng BETWEEN -180.0 AND 180.0)),
    captured_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_complaint_media_complaint_stage
    ON complaint_media (complaint_id, media_stage);

CREATE INDEX IF NOT EXISTS idx_complaint_media_uploaded_by
    ON complaint_media (uploaded_by);

-- ============================================================================
-- 5. Finite State Machine, History, Verification, Feedback & Audit
-- ============================================================================

CREATE TABLE IF NOT EXISTS status_transitions (
    id                   SERIAL PRIMARY KEY,
    from_status          VARCHAR(35) NOT NULL CHECK (
                             from_status IN (
                                 'SUBMITTED','UNDER_REVIEW','ASSIGNED','ACCEPTED','IN_PROGRESS',
                                 'BLOCKED','PENDING_VERIFICATION','RETURNED_FOR_REWORK','VERIFIED',
                                 'AWAITING_CITIZEN_CONFIRMATION','CLOSED','REOPENED','CANCELLED',
                                 'DUPLICATE_LINKED'
                             )
                         ),
    to_status            VARCHAR(35) NOT NULL CHECK (
                             to_status IN (
                                 'SUBMITTED','UNDER_REVIEW','ASSIGNED','ACCEPTED','IN_PROGRESS',
                                 'BLOCKED','PENDING_VERIFICATION','RETURNED_FOR_REWORK','VERIFIED',
                                 'AWAITING_CITIZEN_CONFIRMATION','CLOSED','REOPENED','CANCELLED',
                                 'DUPLICATE_LINKED'
                             )
                         ),
    allowed_role         VARCHAR(25) NOT NULL CHECK (
                             allowed_role IN ('CITIZEN','MAIN_OFFICE','SUBDIVISION','LOCAL_TEAM','SYSTEM_ADMIN')
                         ),
    requires_reason      BOOLEAN NOT NULL DEFAULT FALSE,
    requires_proof_check BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (from_status, to_status, allowed_role),
    CONSTRAINT chk_status_transitions_distinct CHECK (from_status <> to_status)
);

CREATE INDEX IF NOT EXISTS idx_status_transitions_lookup
    ON status_transitions (from_status, allowed_role);

CREATE TABLE IF NOT EXISTS status_history (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    from_status  VARCHAR(35) CHECK (
                     from_status IS NULL OR from_status IN (
                         'SUBMITTED','UNDER_REVIEW','ASSIGNED','ACCEPTED','IN_PROGRESS',
                         'BLOCKED','PENDING_VERIFICATION','RETURNED_FOR_REWORK','VERIFIED',
                         'AWAITING_CITIZEN_CONFIRMATION','CLOSED','REOPENED','CANCELLED',
                         'DUPLICATE_LINKED'
                     )
                 ),
    to_status    VARCHAR(35) NOT NULL CHECK (
                     to_status IN (
                         'SUBMITTED','UNDER_REVIEW','ASSIGNED','REASSIGNED','ACCEPTED','IN_PROGRESS',
                         'BLOCKED','PENDING_VERIFICATION','RETURNED_FOR_REWORK','VERIFIED',
                         'AWAITING_CITIZEN_CONFIRMATION','CLOSED','REOPENED','CANCELLED',
                         'DUPLICATE_LINKED'
                     )
                 ),
    changed_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    changed_role VARCHAR(25) CHECK (
                     changed_role IS NULL OR changed_role IN (
                         'CITIZEN','MAIN_OFFICE','SUBDIVISION','LOCAL_TEAM','SYSTEM_ADMIN'
                     )
                 ),
    reason       TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_status_history_complaint_time
    ON status_history (complaint_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_status_history_changed_by
    ON status_history (changed_by);

CREATE TABLE IF NOT EXISTS assignment_history (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id         UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    assigned_by          UUID REFERENCES users(id) ON DELETE SET NULL,
    subdivision_id       INT REFERENCES subdivisions(id) ON DELETE SET NULL,
    local_team_id        INT REFERENCES local_teams(id) ON DELETE SET NULL,
    approved_deadline_at TIMESTAMPTZ,
    action_type          VARCHAR(25) NOT NULL DEFAULT 'ASSIGNED' CHECK (
                             action_type IN ('ASSIGNED','REASSIGNED')
                         ),
    reason               TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assignment_history_complaint_time
    ON assignment_history (complaint_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_assignment_history_subdivision
    ON assignment_history (subdivision_id);

CREATE INDEX IF NOT EXISTS idx_assignment_history_team
    ON assignment_history (local_team_id);

CREATE TABLE IF NOT EXISTS verification_reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id        UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    submitted_by        UUID REFERENCES users(id) ON DELETE SET NULL,
    subdivision_id      INT REFERENCES subdivisions(id) ON DELETE SET NULL,
    inspection_notes    TEXT,
    work_summary        TEXT NOT NULL,
    verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    verification_status VARCHAR(25) NOT NULL DEFAULT 'PENDING' CHECK (
                            verification_status IN ('PENDING','VERIFIED','RETURNED_FOR_REWORK')
                        ),
    review_remarks      TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_verification_reports_complaint_time
    ON verification_reports (complaint_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_verification_reports_subdivision_status
    ON verification_reports (subdivision_id, verification_status);

CREATE TABLE IF NOT EXISTS citizen_feedback (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    citizen_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    is_resolved  BOOLEAN NOT NULL,
    rating       INT CHECK (rating BETWEEN 1 AND 5),
    comments     TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_citizen_feedback_complaint_id
    ON citizen_feedback (complaint_id);

CREATE INDEX IF NOT EXISTS idx_citizen_feedback_citizen_id
    ON citizen_feedback (citizen_id);

CREATE TABLE IF NOT EXISTS audit_trail (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    UUID,
    actor_role  VARCHAR(25),
    entity_type VARCHAR(50) NOT NULL,
    entity_id   TEXT NOT NULL,
    action      VARCHAR(50) NOT NULL,
    old_values  JSONB,
    new_values  JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_trail_entity
    ON audit_trail (entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_audit_trail_actor
    ON audit_trail (actor_id);

CREATE INDEX IF NOT EXISTS idx_audit_trail_created_at
    ON audit_trail (created_at DESC);

CREATE TABLE IF NOT EXISTS complaint_messages (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id       UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    sender_id          UUID REFERENCES users(id) ON DELETE SET NULL,
    sender_role        VARCHAR(25) NOT NULL CHECK (
                           sender_role IN ('CITIZEN','MAIN_OFFICE','SUBDIVISION','LOCAL_TEAM','SYSTEM_ADMIN')
                       ),
    message_type       VARCHAR(30) NOT NULL DEFAULT 'OFFICIAL_UPDATE' CHECK (
                           message_type IN ('OFFICIAL_UPDATE','INFO_REQUEST','INTERNAL_NOTE')
                       ),
    body               TEXT NOT NULL CHECK (char_length(trim(body)) > 0),
    visible_to_citizen BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_complaint_messages_complaint_time
    ON complaint_messages (complaint_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_complaint_messages_visible
    ON complaint_messages (complaint_id, visible_to_citizen);
