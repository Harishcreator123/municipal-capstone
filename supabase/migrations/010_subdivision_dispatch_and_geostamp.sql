-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/010_subdivision_dispatch_and_geostamp.sql
-- Purpose:
--   1. Add structured blocker_reason column on complaints so field holds
--      (BLOCKED status) surface clearly as Main Office Field Hold Alerts.
--   2. Add GPS geo-stamp metadata columns (capture_lat, capture_lng,
--      captured_at) on complaint_media for verified on-site completion proof.
--   3. Add partial index for active BLOCKED field holds.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

-- 1. Structured Blocker / Hold Reason on complaints
ALTER TABLE complaints
    ADD COLUMN IF NOT EXISTS blocker_reason TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_blocked_holds
    ON complaints (municipality_id, subdivision_id, updated_at DESC)
    WHERE status = 'BLOCKED';

-- 2. Mobile Camera Geo-Stamp Metadata on complaint_media
ALTER TABLE complaint_media
    ADD COLUMN IF NOT EXISTS capture_lat DOUBLE PRECISION NULL,
    ADD COLUMN IF NOT EXISTS capture_lng DOUBLE PRECISION NULL,
    ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_complaint_media_capture_lat'
    ) THEN
        ALTER TABLE complaint_media
            ADD CONSTRAINT chk_complaint_media_capture_lat
            CHECK (capture_lat IS NULL OR (capture_lat BETWEEN -90.0 AND 90.0));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_complaint_media_capture_lng'
    ) THEN
        ALTER TABLE complaint_media
            ADD CONSTRAINT chk_complaint_media_capture_lng
            CHECK (capture_lng IS NULL OR (capture_lng BETWEEN -180.0 AND 180.0));
    END IF;
END $$;

COMMIT;
