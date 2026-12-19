-- ============================================================================
-- MU Connect V7 — Migration 006: Phase 7.2 Follow System & Privacy Settings
-- ============================================================================
-- Purpose:
--   1. Add `show_follow_lists` privacy preference column to `public.profiles`
--      (default `true`) and extend `guard_profile_sensitive_columns()` so
--      non-owner staff updates cannot mutate a user's privacy setting.
--   2. Create `public.user_follows` with composite PK, self-follow guard,
--      directional indexes, explicit privileges, and privacy-enforced RLS.
--   3. Add lightweight `SECURITY DEFINER` RPCs:
--        - `public.get_follow_counts(target_user_id uuid)` for accurate
--          follower/following counts even when a profile hides follow lists.
--        - `public.get_follow_list(target_user_id uuid, list_type text)` for
--          privacy-checked ordered Followers / Following retrieval.
--
-- Safety & Idempotency:
--   100% additive and safe to run on live databases shared with `main`.
--   NEVER drops or renames any existing tables or columns.
--   Does NOT attach `public.user_follows` to `supabase_realtime` (free-tier safe).
--   Every SECURITY DEFINER function sets `SET search_path = public`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Privacy Column on `public.profiles` & Column Guard Update
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_follow_lists BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id     UUID;
  v_actor_role   TEXT;
  v_actor_status TEXT;
BEGIN
  -- Service-role server routes (auth.role() = 'service_role') and SQL migrations bypass client guards.
  IF auth.role() = 'authenticated' THEN
    v_actor_id := auth.uid();

    -- Authenticated browser/client sessions may NEVER alter `role`.
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'FORBIDDEN_ROLE_CHANGE' USING ERRCODE = '42501';
    END IF;

    SELECT p.role, p.moderation_status
      INTO v_actor_role, v_actor_status
      FROM public.profiles AS p
     WHERE p.id = v_actor_id;

    -- Guard `moderation_status` mutations
    IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN
      IF v_actor_role IS NULL OR v_actor_role NOT IN ('admin', 'personnel') OR v_actor_status = 'suspended' THEN
        RAISE EXCEPTION 'FORBIDDEN_MODERATION_STATUS_CHANGE' USING ERRCODE = '42501';
      END IF;

      IF v_actor_id = OLD.id THEN
        RAISE EXCEPTION 'FORBIDDEN_SELF_MODERATION' USING ERRCODE = '42501';
      END IF;

      IF v_actor_role = 'personnel' AND OLD.role = 'admin' THEN
        RAISE EXCEPTION 'FORBIDDEN_MODERATE_ADMIN' USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Non-owner staff updates may ONLY touch `moderation_status` (and `updated_at`),
    -- never another user's identity, personal profile attributes, or privacy preferences.
    IF v_actor_id IS DISTINCT FROM OLD.id THEN
      IF (
        NEW.username          IS DISTINCT FROM OLD.username OR
        NEW.display_name      IS DISTINCT FROM OLD.display_name OR
        NEW.email             IS DISTINCT FROM OLD.email OR
        NEW.avatar_url        IS DISTINCT FROM OLD.avatar_url OR
        NEW.bio               IS DISTINCT FROM OLD.bio OR
        NEW.faculty           IS DISTINCT FROM OLD.faculty OR
        NEW.major             IS DISTINCT FROM OLD.major OR
        NEW.year              IS DISTINCT FROM OLD.year OR
        NEW.interests         IS DISTINCT FROM OLD.interests OR
        NEW.skills            IS DISTINCT FROM OLD.skills OR
        NEW.open_to           IS DISTINCT FROM OLD.open_to OR
        NEW.social_links      IS DISTINCT FROM OLD.social_links OR
        NEW.preferred_locale  IS DISTINCT FROM OLD.preferred_locale OR
        NEW.onboarded         IS DISTINCT FROM OLD.onboarded OR
        NEW.show_follow_lists IS DISTINCT FROM OLD.show_follow_lists
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_PROFILE_FIELD_EDIT' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Follows Table (`public.user_follows`) & Indexes
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_follows (
  follower_id  UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT chk_user_follows_no_self_follow CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower_id
  ON public.user_follows (follower_id);

CREATE INDEX IF NOT EXISTS idx_user_follows_following_id
  ON public.user_follows (following_id);

-- ----------------------------------------------------------------------------
-- 3. Grants & Privacy-Safe RLS Policies on `public.user_follows`
-- ----------------------------------------------------------------------------

ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.user_follows TO authenticated;
GRANT ALL ON public.user_follows TO service_role;

DROP POLICY IF EXISTS user_follows_insert_own ON public.user_follows;
CREATE POLICY user_follows_insert_own
  ON public.user_follows
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND auth.uid() = follower_id
    AND follower_id <> following_id
  );

DROP POLICY IF EXISTS user_follows_delete_own ON public.user_follows;
CREATE POLICY user_follows_delete_own
  ON public.user_follows
  FOR DELETE
  TO authenticated
  USING (auth.uid() = follower_id);

-- Privacy-enforced SELECT policy:
--   - Users can always read rows where they are the follower or the followed user.
--   - Third-party direct table reads only see rows where BOTH profiles allow public
--     follow lists, ensuring a private user's followers/following never leak via raw queries.
DROP POLICY IF EXISTS user_follows_select_privacy ON public.user_follows;
CREATE POLICY user_follows_select_privacy
  ON public.user_follows
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = follower_id
    OR auth.uid() = following_id
    OR (
      EXISTS (
        SELECT 1
          FROM public.profiles AS p_follower
         WHERE p_follower.id = user_follows.follower_id
           AND p_follower.show_follow_lists = true
      )
      AND EXISTS (
        SELECT 1
          FROM public.profiles AS p_following
         WHERE p_following.id = user_follows.following_id
           AND p_following.show_follow_lists = true
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 4. Privacy-Safe RPCs (SECURITY DEFINER, STABLE, search_path = public)
-- ----------------------------------------------------------------------------

-- 4.1 Accurate follower & following counts even when `show_follow_lists = false`
CREATE OR REPLACE FUNCTION public.get_follow_counts(target_user_id UUID)
RETURNS TABLE (
  followers_count BIGINT,
  following_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT count(*)::bigint FROM public.user_follows WHERE following_id = target_user_id) AS followers_count,
    (SELECT count(*)::bigint FROM public.user_follows WHERE follower_id = target_user_id) AS following_count;
$$;

REVOKE ALL ON FUNCTION public.get_follow_counts(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_follow_counts(UUID) TO authenticated, anon, service_role;

-- 4.2 Ordered follow list respecting the target profile's `show_follow_lists` setting
CREATE OR REPLACE FUNCTION public.get_follow_list(
  target_user_id UUID,
  list_type      TEXT
)
RETURNS TABLE (
  user_id     UUID,
  followed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_can_view BOOLEAN := false;
BEGIN
  IF list_type NOT IN ('followers', 'following') THEN
    RAISE EXCEPTION 'INVALID_FOLLOW_LIST_TYPE' USING ERRCODE = '22023';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() = target_user_id THEN
    v_can_view := true;
  ELSE
    SELECT COALESCE(p.show_follow_lists, true)
      INTO v_can_view
      FROM public.profiles AS p
     WHERE p.id = target_user_id;
  END IF;

  IF NOT COALESCE(v_can_view, false) THEN
    RETURN;
  END IF;

  IF list_type = 'followers' THEN
    RETURN QUERY
      SELECT uf.follower_id AS user_id, uf.created_at AS followed_at
        FROM public.user_follows AS uf
       WHERE uf.following_id = target_user_id
       ORDER BY uf.created_at DESC;
  ELSE
    RETURN QUERY
      SELECT uf.following_id AS user_id, uf.created_at AS followed_at
        FROM public.user_follows AS uf
       WHERE uf.follower_id = target_user_id
       ORDER BY uf.created_at DESC;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_follow_list(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_follow_list(UUID, TEXT) TO authenticated, service_role;
