-- ============================================================================
-- Multi-Portal Municipal Routing System
-- File: supabase/migrations/008_email_otp_verification.sql
-- Purpose:
--   Add `email_verification_otps` table for 1-time 6-digit Email OTP
--   verification during first-time citizen registration (portal password is
--   set immediately after OTP login via POST /api/auth/portal-password).
-- ============================================================================

SET search_path TO public, extensions;

BEGIN;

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

COMMIT;
