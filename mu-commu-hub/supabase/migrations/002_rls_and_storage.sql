-- ============================================================================
-- MU Connect V7 — Migration 002: 3-Tier RBAC RLS & Storage Buckets
-- ============================================================================
-- Depends on:    001_initial_schema.sql
-- RBAC Tiers:    `user` | `personnel` | `admin`
-- Idempotency:   CREATE OR REPLACE functions, DROP POLICY IF EXISTS before
--                every policy, ON CONFLICT DO UPDATE for storage.buckets.
-- Security:      Every SECURITY DEFINER helper sets `search_path = public`.
--                `audit_logs` is strictly append-only (0 UPDATE/DELETE rules).
--                `system_settings` denies all client roles (`USING (false)`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RBAC Helper Functions (SECURITY DEFINER, STABLE, search_path = public)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.role
    FROM public.profiles AS p
   WHERE p.id = auth.uid()
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles AS p
     WHERE p.id = auth.uid()
       AND p.moderation_status <> 'suspended'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles AS p
     WHERE p.id = auth.uid()
       AND p.role IN ('admin', 'personnel')
       AND p.moderation_status <> 'suspended'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.profiles AS p
     WHERE p.id = auth.uid()
       AND p.role = 'admin'
       AND p.moderation_status <> 'suspended'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Enable Row Level Security on ALL 14 Domain Tables
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communities           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_rsvps           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connect_listings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connect_requests      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings       ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Table Policies (3-Tier RBAC: user / personnel / admin)
-- ----------------------------------------------------------------------------

-- 3.1 public.profiles
-- Sensitive column mutations (`role`, `moderation_status`, non-owner edits)
-- are additionally enforced by `guard_profile_sensitive_columns()` BEFORE UPDATE.
DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_authenticated
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND public.is_active_user())
  WITH CHECK (id = auth.uid() AND public.is_active_user());

DROP POLICY IF EXISTS profiles_update_staff_moderation ON public.profiles;
CREATE POLICY profiles_update_staff_moderation
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_staff()
    AND id <> auth.uid()
    AND (public.is_active_admin() OR role <> 'admin')
  )
  WITH CHECK (
    public.is_active_staff()
    AND id <> auth.uid()
    AND (public.is_active_admin() OR role <> 'admin')
  );

-- 3.2 public.gallery_items
DROP POLICY IF EXISTS gallery_items_select_authenticated ON public.gallery_items;
CREATE POLICY gallery_items_select_authenticated
  ON public.gallery_items
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS gallery_items_insert_own ON public.gallery_items;
CREATE POLICY gallery_items_insert_own
  ON public.gallery_items
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND user_id = auth.uid());

DROP POLICY IF EXISTS gallery_items_update_own ON public.gallery_items;
CREATE POLICY gallery_items_update_own
  ON public.gallery_items
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND user_id = auth.uid())
  WITH CHECK (public.is_active_user() AND user_id = auth.uid());

DROP POLICY IF EXISTS gallery_items_delete_own_or_staff ON public.gallery_items;
CREATE POLICY gallery_items_delete_own_or_staff
  ON public.gallery_items
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND user_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.3 public.communities
DROP POLICY IF EXISTS communities_select_authenticated ON public.communities;
CREATE POLICY communities_select_authenticated
  ON public.communities
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS communities_insert_active ON public.communities;
CREATE POLICY communities_insert_active
  ON public.communities
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND (created_by IS NULL OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS communities_update_owner_or_staff ON public.communities;
CREATE POLICY communities_update_owner_or_staff
  ON public.communities
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_active_user() AND created_by = auth.uid())
    OR public.is_active_staff()
  )
  WITH CHECK (
    (public.is_active_user() AND created_by = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS communities_delete_staff ON public.communities;
CREATE POLICY communities_delete_staff
  ON public.communities
  FOR DELETE
  TO authenticated
  USING (public.is_active_staff());

-- 3.4 public.community_memberships
DROP POLICY IF EXISTS community_memberships_select_authenticated ON public.community_memberships;
CREATE POLICY community_memberships_select_authenticated
  ON public.community_memberships
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS community_memberships_insert_own ON public.community_memberships;
CREATE POLICY community_memberships_insert_own
  ON public.community_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND user_id = auth.uid()
    AND role = 'member'
  );

DROP POLICY IF EXISTS community_memberships_update_staff ON public.community_memberships;
CREATE POLICY community_memberships_update_staff
  ON public.community_memberships
  FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS community_memberships_delete_own_or_staff ON public.community_memberships;
CREATE POLICY community_memberships_delete_own_or_staff
  ON public.community_memberships
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND user_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.5 public.community_posts
DROP POLICY IF EXISTS community_posts_select_authenticated ON public.community_posts;
CREATE POLICY community_posts_select_authenticated
  ON public.community_posts
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS community_posts_insert_own ON public.community_posts;
CREATE POLICY community_posts_insert_own
  ON public.community_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS community_posts_update_own_or_staff ON public.community_posts;
CREATE POLICY community_posts_update_own_or_staff
  ON public.community_posts
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  )
  WITH CHECK (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS community_posts_delete_own_or_staff ON public.community_posts;
CREATE POLICY community_posts_delete_own_or_staff
  ON public.community_posts
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.6 public.events
DROP POLICY IF EXISTS events_select_authenticated ON public.events;
CREATE POLICY events_select_authenticated
  ON public.events
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS events_insert_own ON public.events;
CREATE POLICY events_insert_own
  ON public.events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND host_id = auth.uid());

DROP POLICY IF EXISTS events_update_host_or_staff ON public.events;
CREATE POLICY events_update_host_or_staff
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_active_user() AND host_id = auth.uid())
    OR public.is_active_staff()
  )
  WITH CHECK (
    (public.is_active_user() AND host_id = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS events_delete_host_or_staff ON public.events;
CREATE POLICY events_delete_host_or_staff
  ON public.events
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND host_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.7 public.event_rsvps
DROP POLICY IF EXISTS event_rsvps_select_authenticated ON public.event_rsvps;
CREATE POLICY event_rsvps_select_authenticated
  ON public.event_rsvps
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS event_rsvps_insert_own ON public.event_rsvps;
CREATE POLICY event_rsvps_insert_own
  ON public.event_rsvps
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND user_id = auth.uid());

DROP POLICY IF EXISTS event_rsvps_update_own_or_staff ON public.event_rsvps;
CREATE POLICY event_rsvps_update_own_or_staff
  ON public.event_rsvps
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_active_user() AND user_id = auth.uid())
    OR public.is_active_staff()
  )
  WITH CHECK (
    (public.is_active_user() AND user_id = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS event_rsvps_delete_own_or_staff ON public.event_rsvps;
CREATE POLICY event_rsvps_delete_own_or_staff
  ON public.event_rsvps
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND user_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.8 public.connect_listings
DROP POLICY IF EXISTS connect_listings_select_authenticated ON public.connect_listings;
CREATE POLICY connect_listings_select_authenticated
  ON public.connect_listings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS connect_listings_insert_own ON public.connect_listings;
CREATE POLICY connect_listings_insert_own
  ON public.connect_listings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS connect_listings_update_author_or_staff ON public.connect_listings;
CREATE POLICY connect_listings_update_author_or_staff
  ON public.connect_listings
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  )
  WITH CHECK (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS connect_listings_delete_author_or_staff ON public.connect_listings;
CREATE POLICY connect_listings_delete_author_or_staff
  ON public.connect_listings
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND author_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.9 public.connect_requests
DROP POLICY IF EXISTS connect_requests_select_authenticated ON public.connect_requests;
CREATE POLICY connect_requests_select_authenticated
  ON public.connect_requests
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS connect_requests_insert_own ON public.connect_requests;
CREATE POLICY connect_requests_insert_own
  ON public.connect_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND requester_id = auth.uid());

DROP POLICY IF EXISTS connect_requests_update_requester_host_or_staff ON public.connect_requests;
CREATE POLICY connect_requests_update_requester_host_or_staff
  ON public.connect_requests
  FOR UPDATE
  TO authenticated
  USING (
    (
      public.is_active_user()
      AND (
        requester_id = auth.uid()
        OR EXISTS (
          SELECT 1
            FROM public.connect_listings AS l
           WHERE l.id = connect_requests.listing_id
             AND l.author_id = auth.uid()
        )
      )
    )
    OR public.is_active_staff()
  )
  WITH CHECK (
    (
      public.is_active_user()
      AND (
        requester_id = auth.uid()
        OR EXISTS (
          SELECT 1
            FROM public.connect_listings AS l
           WHERE l.id = connect_requests.listing_id
             AND l.author_id = auth.uid()
        )
      )
    )
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS connect_requests_delete_own_or_staff ON public.connect_requests;
CREATE POLICY connect_requests_delete_own_or_staff
  ON public.connect_requests
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND requester_id = auth.uid())
    OR public.is_active_staff()
  );

-- 3.10 public.conversations (Strictly Participant-Scoped)
DROP POLICY IF EXISTS conversations_select_participant ON public.conversations;
CREATE POLICY conversations_select_participant
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = ANY(participant_ids));

DROP POLICY IF EXISTS conversations_insert_participant ON public.conversations;
CREATE POLICY conversations_insert_participant
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND auth.uid() = ANY(participant_ids));

DROP POLICY IF EXISTS conversations_update_participant ON public.conversations;
CREATE POLICY conversations_update_participant
  ON public.conversations
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND auth.uid() = ANY(participant_ids))
  WITH CHECK (public.is_active_user() AND auth.uid() = ANY(participant_ids));

-- 3.11 public.messages (Strictly Conversation-Participant-Scoped)
DROP POLICY IF EXISTS messages_select_participant ON public.messages;
CREATE POLICY messages_select_participant
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  );

DROP POLICY IF EXISTS messages_insert_sender_participant ON public.messages;
CREATE POLICY messages_insert_sender_participant
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  );

DROP POLICY IF EXISTS messages_update_participant ON public.messages;
CREATE POLICY messages_update_participant
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user()
    AND EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  )
  WITH CHECK (
    public.is_active_user()
    AND EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  );

-- 3.12 public.reports (Own Submit/Read for Users; Full Queue Read/Triage for Staff)
DROP POLICY IF EXISTS reports_select_own ON public.reports;
CREATE POLICY reports_select_own
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_select_staff ON public.reports;
CREATE POLICY reports_select_staff
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS reports_insert_own ON public.reports;
CREATE POLICY reports_insert_own
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND reporter_id = auth.uid()
    AND status = 'open'
    AND reviewed_by_id IS NULL
    AND resolution_action IS NULL
  );

DROP POLICY IF EXISTS reports_update_staff ON public.reports;
CREATE POLICY reports_update_staff
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

-- 3.13 public.audit_logs (Strictly Append-Only; Staff Read; ZERO UPDATE/DELETE)
DROP POLICY IF EXISTS audit_logs_insert_active ON public.audit_logs;
CREATE POLICY audit_logs_insert_active
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND (actor_id IS NULL OR actor_id = auth.uid())
  );

DROP POLICY IF EXISTS audit_logs_select_staff ON public.audit_logs;
CREATE POLICY audit_logs_select_staff
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

-- Intentionally NO UPDATE or DELETE policies on public.audit_logs.

-- 3.14 public.system_settings (Zero Client Access — Service Role Only)
DROP POLICY IF EXISTS system_settings_deny_all_clients ON public.system_settings;
CREATE POLICY system_settings_deny_all_clients
  ON public.system_settings
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- ----------------------------------------------------------------------------
-- 4. Storage Buckets & Path-Scoped Storage RLS (`<bucket>/<auth.uid()>/<file>`)
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'avatars',
    'avatars',
    true,
    4194304,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'gallery',
    'gallery',
    true,
    8388608,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'event-covers',
    'event-covers',
    true,
    8388608,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'chat-media',
    'chat-media',
    false,
    8388608,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read for campus public image buckets (`avatars`, `gallery`, `event-covers`)
DROP POLICY IF EXISTS storage_public_buckets_select ON storage.objects;
CREATE POLICY storage_public_buckets_select
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id IN ('avatars', 'gallery', 'event-covers'));

-- Owner-scoped upload for public image buckets (`<bucket>/<auth.uid()>/<filename>`)
DROP POLICY IF EXISTS storage_public_buckets_insert_own ON storage.objects;
CREATE POLICY storage_public_buckets_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Owner-scoped update for public image buckets
DROP POLICY IF EXISTS storage_public_buckets_update_own ON storage.objects;
CREATE POLICY storage_public_buckets_update_own
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Owner-scoped delete for public image buckets
DROP POLICY IF EXISTS storage_public_buckets_delete_own ON storage.objects;
CREATE POLICY storage_public_buckets_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Active staff delete permission on `gallery` for content moderation
DROP POLICY IF EXISTS storage_gallery_delete_staff ON storage.objects;
CREATE POLICY storage_gallery_delete_staff
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'gallery'
    AND public.is_active_staff()
  );

-- Private `chat-media`: authenticated read strictly for uploader or conversation participant
DROP POLICY IF EXISTS storage_chat_media_select_participant ON storage.objects;
CREATE POLICY storage_chat_media_select_participant
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1
          FROM public.messages AS m
          JOIN public.conversations AS c
            ON c.id = m.conversation_id
         WHERE auth.uid() = ANY(c.participant_ids)
           AND m.image_url IS NOT NULL
           AND (m.image_url = name OR m.image_url LIKE '%' || name || '%')
      )
    )
  );

-- Private `chat-media`: owner-scoped upload
DROP POLICY IF EXISTS storage_chat_media_insert_own ON storage.objects;
CREATE POLICY storage_chat_media_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-media'
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Private `chat-media`: owner-scoped delete
DROP POLICY IF EXISTS storage_chat_media_delete_own ON storage.objects;
CREATE POLICY storage_chat_media_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
