-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/009_triage_messages_reassignment_and_seed_cleanup.sql
-- Purpose:
--   1. Add complaint_messages table for Main Office -> Citizen official updates
--      and information requests (with citizen visibility control).
--   2. Support active-ticket reassignment audit logging by widening
--      status_history.to_status CHECK to allow 'REASSIGNED' and adding
--      assignment_history.action_type ('ASSIGNED' | 'REASSIGNED').
--   3. Update seeded complaint GCC-2026-000002 channel from VOICE_BOT to WEB
--      and remove voice-bot references from seeded copy while preserving the
--      complaints.channel schema column.
--   4. Idempotently ensure Category H exists in categories for A-H analytics.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- ============================================================================
-- 1. Official Updates & Citizen Information Request Messages Table
-- ============================================================================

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

-- ============================================================================
-- 2. Active-Ticket Reassignment Support in status_history & assignment_history
-- ============================================================================

ALTER TABLE assignment_history
    ADD COLUMN IF NOT EXISTS action_type VARCHAR(25) NOT NULL DEFAULT 'ASSIGNED';

DO $$
DECLARE
    con_name TEXT;
BEGIN
    -- Ensure clean CHECK constraint on assignment_history.action_type
    FOR con_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'assignment_history'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%action_type%'
    LOOP
        EXECUTE format('ALTER TABLE public.assignment_history DROP CONSTRAINT %I', con_name);
    END LOOP;

    ALTER TABLE public.assignment_history
        ADD CONSTRAINT assignment_history_action_type_check
        CHECK (action_type IN ('ASSIGNED', 'REASSIGNED'));

    -- Widen status_history.to_status CHECK to allow 'REASSIGNED' audit events
    -- while keeping complaints.status strictly limited to the 14 FSM states
    FOR con_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'status_history'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%to_status%'
    LOOP
        EXECUTE format('ALTER TABLE public.status_history DROP CONSTRAINT %I', con_name);
    END LOOP;

    ALTER TABLE public.status_history
        ADD CONSTRAINT status_history_to_status_check
        CHECK (
            to_status IN (
                'SUBMITTED',
                'UNDER_REVIEW',
                'ASSIGNED',
                'REASSIGNED',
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
        );
END $$;

-- ============================================================================
-- 3. Seed Cleanup: Convert Seeded GCC-2026-000002 from VOICE_BOT to WEB
-- ============================================================================

UPDATE complaints
SET channel = 'WEB',
    description = CASE
        WHEN description ILIKE 'Reported via Tamil/English voice helpline:%'
            THEN 'Six LED streetlight poles between Gandhi Nagar bus stop and Adyar signal have been completely dark for three nights, creating a pedestrian crossing hazard.'
        ELSE description
    END
WHERE ticket_no = 'GCC-2026-000002'
  AND channel = 'VOICE_BOT';

UPDATE status_history
SET reason = 'Submitted via citizen web portal.'
WHERE complaint_id = (SELECT id FROM complaints WHERE ticket_no = 'GCC-2026-000002' LIMIT 1)
  AND reason ILIKE '%voice bot%';

-- ============================================================================
-- 4. Guarantee Category H Exists in categories for A-H Breakdown Analytics
-- ============================================================================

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
ON CONFLICT (code) DO NOTHING;

COMMIT;
