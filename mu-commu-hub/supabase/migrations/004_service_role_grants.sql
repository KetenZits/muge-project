-- ============================================================================
-- MU Connect V7 — Migration 004: Explicit PostgreSQL `service_role` Grants
-- ============================================================================
-- Purpose:
--   Ensures the Supabase `service_role` PostgreSQL role (used by server-only
--   Operations Console APIs `/api/ops/*` and `system_settings` Vault storage)
--   has explicit privileges on all `public` tables, sequences, and functions.
--   Required on Supabase projects where default schema privileges do not
--   automatically grant table permissions to `service_role` (otherwise PostgREST
--   returns HTTP 403 / PostgreSQL 42501 `permission denied for table ...`).
--
-- Idempotency:
--   100% safe to run repeatedly.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
