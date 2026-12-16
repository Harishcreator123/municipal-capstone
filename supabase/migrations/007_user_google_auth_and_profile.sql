-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/007_user_google_auth_and_profile.sql
-- Purpose:
--   1. Allow `users.password_hash` to be NULL for Google-only accounts until
--      the citizen optionally sets a Municipal Portal password in Profile Settings.
--   2. Add `google_sub` (unique when not null) to identify Google-linked accounts
--      and `default_landmark` to save the citizen's preferred street/landmark.
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

ALTER TABLE users
    ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS google_sub VARCHAR(128) NULL,
    ADD COLUMN IF NOT EXISTS default_landmark TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_google_sub
    ON users (google_sub)
    WHERE google_sub IS NOT NULL;

COMMIT;
