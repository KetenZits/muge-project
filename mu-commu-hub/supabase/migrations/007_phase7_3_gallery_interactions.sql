-- ============================================================================
-- MU Connect V7 — Migration 007: Phase 7.3 Gallery Likes & Comments
-- ============================================================================
-- Purpose:
--   1. Create `public.gallery_likes` referencing `public.gallery_items(id)`
--      with composite PK `(photo_id, user_id)` and directional indexes.
--   2. Create `public.gallery_comments` referencing `public.gallery_items(id)`
--      with trimmed length check (`1..500` chars) and chronological index
--      `(photo_id, created_at ASC)` for paginated loading.
--   3. Enable RLS with explicit grants and author/photo-owner delete protection.
--   4. Provide a lightweight Egress-friendly aggregate function
--      `public.get_gallery_interaction_counts(photo_ids uuid[])` for grid badges.
--
-- Safety & Idempotency:
--   100% additive and safe to run on live databases shared with `main`.
--   NEVER drops or renames any existing tables or columns.
--   Does NOT attach `gallery_likes` or `gallery_comments` to `supabase_realtime`
--   (free-tier safe; uses Optimistic UI + standard paginated REST calls).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables & Indexes
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.gallery_likes (
  photo_id   UUID        NOT NULL REFERENCES public.gallery_items(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (photo_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_gallery_likes_photo_id
  ON public.gallery_likes (photo_id);

CREATE INDEX IF NOT EXISTS idx_gallery_likes_user_id
  ON public.gallery_likes (user_id);

CREATE TABLE IF NOT EXISTS public.gallery_comments (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id   UUID        NOT NULL REFERENCES public.gallery_items(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content    TEXT        NOT NULL CHECK (char_length(trim(content)) > 0 AND char_length(content) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gallery_comments_photo_created
  ON public.gallery_comments (photo_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_gallery_comments_user_id
  ON public.gallery_comments (user_id);

-- ----------------------------------------------------------------------------
-- 2. Grants & Row Level Security
-- ----------------------------------------------------------------------------

ALTER TABLE public.gallery_likes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_comments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.gallery_likes    TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.gallery_comments TO authenticated;
GRANT ALL ON public.gallery_likes, public.gallery_comments TO service_role;

-- 2.1 public.gallery_likes policies
DROP POLICY IF EXISTS gallery_likes_select_authenticated ON public.gallery_likes;
CREATE POLICY gallery_likes_select_authenticated
  ON public.gallery_likes
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS gallery_likes_insert_own ON public.gallery_likes;
CREATE POLICY gallery_likes_insert_own
  ON public.gallery_likes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND auth.uid() = user_id
  );

DROP POLICY IF EXISTS gallery_likes_delete_own ON public.gallery_likes;
CREATE POLICY gallery_likes_delete_own
  ON public.gallery_likes
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 2.2 public.gallery_comments policies
DROP POLICY IF EXISTS gallery_comments_select_authenticated ON public.gallery_comments;
CREATE POLICY gallery_comments_select_authenticated
  ON public.gallery_comments
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS gallery_comments_insert_own ON public.gallery_comments;
CREATE POLICY gallery_comments_insert_own
  ON public.gallery_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND auth.uid() = user_id
  );

-- Comment author OR parent photo owner (or active staff) may delete a comment
DROP POLICY IF EXISTS gallery_comments_delete_author_or_photo_owner ON public.gallery_comments;
CREATE POLICY gallery_comments_delete_author_or_photo_owner
  ON public.gallery_comments
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1
        FROM public.gallery_items AS g
       WHERE g.id = gallery_comments.photo_id
         AND g.user_id = auth.uid()
    )
    OR public.is_active_staff()
  );

-- ----------------------------------------------------------------------------
-- 3. Egress-Friendly Batch Counts Helper for Profile Gallery Grid
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_gallery_interaction_counts(photo_ids UUID[])
RETURNS TABLE (
  photo_id       UUID,
  like_count     BIGINT,
  comment_count  BIGINT,
  is_liked_by_me BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    ids.photo_id,
    COALESCE(l.cnt, 0)::bigint AS like_count,
    COALESCE(c.cnt, 0)::bigint AS comment_count,
    COALESCE(ml.liked, false)  AS is_liked_by_me
  FROM unnest(photo_ids) AS ids(photo_id)
  LEFT JOIN (
    SELECT gl.photo_id, count(*)::bigint AS cnt
      FROM public.gallery_likes AS gl
     WHERE gl.photo_id = ANY(photo_ids)
     GROUP BY gl.photo_id
  ) AS l ON l.photo_id = ids.photo_id
  LEFT JOIN (
    SELECT gc.photo_id, count(*)::bigint AS cnt
      FROM public.gallery_comments AS gc
     WHERE gc.photo_id = ANY(photo_ids)
     GROUP BY gc.photo_id
  ) AS c ON c.photo_id = ids.photo_id
  LEFT JOIN (
    SELECT gl.photo_id, true AS liked
      FROM public.gallery_likes AS gl
     WHERE gl.photo_id = ANY(photo_ids)
       AND gl.user_id = auth.uid()
  ) AS ml ON ml.photo_id = ids.photo_id;
$$;

REVOKE ALL ON FUNCTION public.get_gallery_interaction_counts(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_gallery_interaction_counts(UUID[]) TO authenticated, service_role;
