-- ============================================================================
-- MU Connect V7 — Migration 003: Database-Level Mahidol Email Auth Hook
-- ============================================================================
-- Purpose:
--   Enforces official Mahidol University email domain restrictions inside
--   Supabase GoTrue (`Before User Created` Auth Hook) so direct API requests
--   cannot bypass frontend domain checks when enabled in production.
--
-- Allowed Domains (exact match, case-insensitive, single '@', non-empty local):
--   1. @mahidol.ac.th
--   2. @mahidol.edu
--   3. @student.mahidol.ac.th
--   4. @alumni.mahidol.ac.th
--
-- Idempotency:
--   Safe to re-run (`CREATE OR REPLACE FUNCTION` + explicit GRANT/REVOKE).
--
-- Activation (3 clicks in Supabase Dashboard):
--   1. Run this SQL in Supabase Dashboard -> SQL Editor.
--   2. Navigate to Authentication -> Hooks -> Before User Created.
--   3. Enable the hook, select PostgreSQL Function `public.hook_enforce_mahidol_email`,
--      and save. Pair with `NEXT_PUBLIC_ENFORCE_MAHIDOL_EMAIL=true` in `.env.local`
--      and Vercel Environment Variables.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.hook_enforce_mahidol_email(event JSONB)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_email  TEXT;
  v_parts  TEXT[];
  v_local  TEXT;
  v_domain TEXT;
BEGIN
  v_email := lower(trim(coalesce(event -> 'user' ->> 'email', '')));
  v_parts := string_to_array(v_email, '@');

  -- Strictly require exactly one '@', non-empty whitespace-free local part,
  -- and exact match against the 4 official Mahidol domains.
  IF array_length(v_parts, 1) = 2 THEN
    v_local  := v_parts[1];
    v_domain := v_parts[2];

    IF length(v_local) > 0
       AND v_local !~ '\s'
       AND v_domain IN (
         'mahidol.ac.th',
         'mahidol.edu',
         'student.mahidol.ac.th',
         'alumni.mahidol.ac.th'
       )
    THEN
      RETURN '{}'::jsonb;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'error',
    jsonb_build_object(
      'http_code', 403,
      'message', 'Only Mahidol University email addresses (@student.mahidol.ac.th, @mahidol.ac.th, @mahidol.edu, or @alumni.mahidol.ac.th) are allowed.'
    )
  );
END;
$$;

-- Restrict execution strictly to `supabase_auth_admin` per Supabase Auth Hooks security guidelines
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.hook_enforce_mahidol_email(JSONB) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.hook_enforce_mahidol_email(JSONB) FROM authenticated, anon, PUBLIC;
