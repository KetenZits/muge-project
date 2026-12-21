-- ============================================================================
-- MU Connect V7 — Migration 009: Phase 10 Security & Bug Bounty Hardening
-- ============================================================================
-- Depends on:    001..008 migrations
-- Target Engine: PostgreSQL 15+ (Supabase)
-- Safety:        100% additive & idempotent — safe to run on live databases
--                shared with `main`. NEVER drops or renames existing tables
--                or columns.
--
-- Hardening Scope:
--   1. Block self-privilege escalation & protected-column mass assignment on
--      `public.profiles` (`id`, `role`, `moderation_status`, `email`) for all
--      non-`service_role` callers (`ERCODE 42501`), and remove direct browser
--      staff profile UPDATE bypasses so moderation flows strictly through the
--      Vault-authenticated `/api/ops/*` (`service_role`) backend.
--   2. Close IDOR & tampering vectors across Chat, Social, Connect & Storage:
--        - `public.messages`: block content/sender/attachment/timestamp forgery
--          on UPDATE; restrict `read_by_ids` to monotonic self-append only.
--        - `public.conversations`: block room-type/ID hijacking, DM member
--          tampering, and participant eviction on UPDATE; enforce participant
--          sanity on INSERT.
--        - `public.connect_requests`: replace overly permissive `USING (true)`
--          SELECT policy with requester/listing-author/staff scoping, and block
--          requester self-approval (`status = 'accepted'`) via BEFORE UPDATE
--          transition trigger.
--        - `public.events`, `public.connect_listings`, `public.communities`,
--          `public.community_posts`, `public.gallery_items`: enforce immutable
--          owner IDs on UPDATE, require `created_by = auth.uid()` on community
--          INSERT, and require `public.is_active_user()` on social DELETEs.
--        - `storage.objects`: eliminate wildcard `LIKE` substring matching on
--          `chat-media`, block path traversal (`..` / `\`), and enforce strict
--          image extension allowlist (`jpg`, `jpeg`, `png`, `webp`) at RLS level
--          to block `.svg` / `.html` stored XSS uploads.
--   3. Harden EVERY `SECURITY DEFINER` and domain function across migrations
--      001–007 with `SET search_path = public, pg_temp;` to prevent PostgreSQL
--      `pg_temp` search-path hijacking, and revoke `anon` execute on
--      `public.get_follow_counts(UUID)`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden `public.profiles`: Block Non-`service_role` Protected Column Edits
-- ----------------------------------------------------------------------------

-- Remove direct client-side staff UPDATE policy so staff moderation must flow
-- through the HMAC Vault-authenticated `/api/ops/moderate/user` (`service_role`).
DROP POLICY IF EXISTS profiles_update_staff_moderation ON public.profiles;

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.role(), '');
BEGIN
  -- Only `service_role` (server API routes) and direct SQL migrations run by
  -- database superusers (`postgres` / `supabase_admin` with no PostgREST JWT)
  -- may modify protected identity, role, or moderation columns.
  IF v_jwt_role <> 'service_role'
     AND NOT (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    -- Block ALL non-service_role edits to protected columns (`id`, `role`,
    -- `moderation_status`, `email`) with PostgreSQL 42501 insufficient_privilege.
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'FORBIDDEN_ID_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'FORBIDDEN_ROLE_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status THEN
      RAISE EXCEPTION 'FORBIDDEN_MODERATION_STATUS_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'FORBIDDEN_EMAIL_CHANGE' USING ERRCODE = '42501';
    END IF;

    -- Non-service_role callers may never update another user's profile row.
    IF auth.uid() IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'FORBIDDEN_CROSS_USER_PROFILE_EDIT' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- ----------------------------------------------------------------------------
-- 2. Harden Chat Rooms & Messages (`public.conversations`, `public.messages`)
-- ----------------------------------------------------------------------------

-- 2.1 Tighten `conversations` INSERT: require valid participant structure
DROP POLICY IF EXISTS conversations_insert_participant ON public.conversations;
CREATE POLICY conversations_insert_participant
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND auth.uid() = ANY(participant_ids)
    AND (
      (type = 'direct' AND COALESCE(array_length(participant_ids, 1), 0) = 2)
      OR (type IN ('event_group', 'team_group') AND COALESCE(array_length(participant_ids, 1), 0) >= 1)
    )
  );

-- 2.2 Guard `conversations` UPDATE against room hijacking & participant eviction
CREATE OR REPLACE FUNCTION public.guard_conversation_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.role(), '');
  v_uid      UUID := auth.uid();
  v_can_edit_title BOOLEAN := false;
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_IMMUTABLE_FIELD' USING ERRCODE = '42501';
  END IF;

  -- `reference_id` is immutable except one-time initial back-link from NULL -> owned event
  IF NEW.reference_id IS DISTINCT FROM OLD.reference_id THEN
    IF NOT (
      OLD.reference_id IS NULL
      AND OLD.type = 'event_group'
      AND NEW.reference_id IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.events AS e
         WHERE e.id = NEW.reference_id
           AND e.host_id = v_uid
           AND e.group_conversation_id = OLD.id
      )
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_REFERENCE_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Protect `participant_ids`: direct rooms are immutable; group rooms only allow
  -- monotonic self-append (used by `rpc_rsvp_event`), never removing members or
  -- injecting arbitrary third parties.
  IF NEW.participant_ids IS DISTINCT FROM OLD.participant_ids THEN
    IF OLD.type = 'direct' THEN
      RAISE EXCEPTION 'FORBIDDEN_DIRECT_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF v_uid IS NULL
       OR NOT (OLD.participant_ids <@ NEW.participant_ids)
       OR NOT (NEW.participant_ids <@ array_append(OLD.participant_ids, v_uid))
    THEN
      RAISE EXCEPTION 'FORBIDDEN_GROUP_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Only the linked event host, listing author, or active staff may rename a group room
  IF NEW.title IS DISTINCT FROM OLD.title THEN
    IF OLD.type = 'event_group' AND OLD.reference_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.events AS e
         WHERE e.id = OLD.reference_id
           AND e.host_id = v_uid
      ) INTO v_can_edit_title;
    ELSIF OLD.type = 'team_group' AND OLD.reference_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.connect_listings AS l
         WHERE l.id = OLD.reference_id
           AND l.author_id = v_uid
      ) INTO v_can_edit_title;
    END IF;

    IF NOT v_can_edit_title AND NOT public.is_active_staff() THEN
      RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_TITLE_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_conversation_mutations ON public.conversations;
CREATE TRIGGER trg_guard_conversation_mutations
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_mutations();

-- 2.3 Tighten `messages` INSERT so senders cannot spoof other users' `read_by_ids`
DROP POLICY IF EXISTS messages_insert_sender_participant ON public.messages;
CREATE POLICY messages_insert_sender_participant
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND sender_id = auth.uid()
    AND (read_by_ids = '{}'::uuid[] OR read_by_ids = ARRAY[auth.uid()])
    AND EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  );

-- 2.4 Guard `messages` UPDATE against content/sender/attachment/timestamp forgery
CREATE OR REPLACE FUNCTION public.guard_message_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.role(), '');
  v_uid      UUID := auth.uid();
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.image_url IS DISTINCT FROM OLD.image_url
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'FORBIDDEN_MESSAGE_EDIT' USING ERRCODE = '42501';
  END IF;

  -- Only monotonic self-append to `read_by_ids` is permitted on UPDATE
  IF NEW.read_by_ids IS DISTINCT FROM OLD.read_by_ids THEN
    IF v_uid IS NULL
       OR NOT (OLD.read_by_ids <@ NEW.read_by_ids)
       OR NOT (NEW.read_by_ids <@ array_append(OLD.read_by_ids, v_uid))
    THEN
      RAISE EXCEPTION 'FORBIDDEN_READ_RECEIPT_MUTATION' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_message_immutability ON public.messages;
CREATE TRIGGER trg_guard_message_immutability
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_immutability();

-- ----------------------------------------------------------------------------
-- 3. Harden `public.connect_requests`: Close Private Read IDOR & Self-Approval
-- ----------------------------------------------------------------------------

-- Replace `USING (true)` with requester / parent-listing-author / staff scope
DROP POLICY IF EXISTS connect_requests_select_authenticated ON public.connect_requests;
DROP POLICY IF EXISTS connect_requests_select_scoped ON public.connect_requests;
CREATE POLICY connect_requests_select_scoped
  ON public.connect_requests
  FOR SELECT
  TO authenticated
  USING (
    requester_id = auth.uid()
    OR EXISTS (
      SELECT 1
        FROM public.connect_listings AS l
       WHERE l.id = connect_requests.listing_id
         AND l.author_id = auth.uid()
    )
    OR public.is_active_staff()
  );

-- Enforce initial `status = 'pending'` and block requesting own listing on INSERT
DROP POLICY IF EXISTS connect_requests_insert_own ON public.connect_requests;
CREATE POLICY connect_requests_insert_own
  ON public.connect_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND requester_id = auth.uid()
    AND status = 'pending'
    AND EXISTS (
      SELECT 1
        FROM public.connect_listings AS l
       WHERE l.id = connect_requests.listing_id
         AND l.author_id <> auth.uid()
    )
  );

-- Block requester self-approval (`status = 'accepted'`) & immutable field tampering
CREATE OR REPLACE FUNCTION public.guard_connect_request_transitions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role       TEXT := COALESCE(auth.role(), '');
  v_uid            UUID := auth.uid();
  v_is_listing_host BOOLEAN := false;
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_IMMUTABLE_FIELD' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.connect_listings AS l
     WHERE l.id = OLD.listing_id
       AND l.author_id = v_uid
  ) INTO v_is_listing_host;

  IF v_uid = OLD.requester_id THEN
    -- Requester may only withdraw a pending request, or re-submit a withdrawn/rejected
    -- request back to pending. Requesters can NEVER self-accept or self-reject.
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (
        (OLD.status = 'pending' AND NEW.status = 'withdrawn')
        OR (OLD.status IN ('withdrawn', 'rejected') AND NEW.status = 'pending')
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_STATUS' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSIF v_is_listing_host OR public.is_active_staff() THEN
    -- Listing hosts may only approve/reject pending requests and cannot rewrite applicant text
    IF NEW.message IS DISTINCT FROM OLD.message
       OR NEW.role IS DISTINCT FROM OLD.role
    THEN
      RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_CONTENT_EDIT' USING ERRCODE = '42501';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (OLD.status = 'pending' AND NEW.status IN ('accepted', 'rejected')) THEN
        RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_STATUS' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_ACCESS' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_connect_request_transitions ON public.connect_requests;
CREATE TRIGGER trg_guard_connect_request_transitions
  BEFORE UPDATE ON public.connect_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_connect_request_transitions();

-- ----------------------------------------------------------------------------
-- 4. Harden Ownership & Active-User Checks Across Social & Content Tables
-- ----------------------------------------------------------------------------

-- 4.1 Require explicit creator ownership (`created_by = auth.uid()`) on community INSERT
DROP POLICY IF EXISTS communities_insert_active ON public.communities;
CREATE POLICY communities_insert_active
  ON public.communities
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND created_by = auth.uid()
  );

-- 4.2 Require active (non-suspended) user on social DELETE policies
DROP POLICY IF EXISTS user_follows_delete_own ON public.user_follows;
CREATE POLICY user_follows_delete_own
  ON public.user_follows
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND auth.uid() = follower_id);

DROP POLICY IF EXISTS gallery_likes_delete_own ON public.gallery_likes;
CREATE POLICY gallery_likes_delete_own
  ON public.gallery_likes
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND auth.uid() = user_id);

DROP POLICY IF EXISTS gallery_comments_delete_author_or_photo_owner ON public.gallery_comments;
CREATE POLICY gallery_comments_delete_author_or_photo_owner
  ON public.gallery_comments
  FOR DELETE
  TO authenticated
  USING (
    (
      public.is_active_user()
      AND (
        auth.uid() = user_id
        OR EXISTS (
          SELECT 1
            FROM public.gallery_items AS g
           WHERE g.id = gallery_comments.photo_id
             AND g.user_id = auth.uid()
        )
      )
    )
    OR public.is_active_staff()
  );

-- 4.3 Prevent non-service_role ownership spoofing / transfer on content UPDATEs
CREATE OR REPLACE FUNCTION public.guard_immutable_owner_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role  TEXT := COALESCE(auth.role(), '');
  v_owner_col TEXT := TG_ARGV[0];
  v_old_owner TEXT;
  v_new_owner TEXT;
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'FORBIDDEN_ID_CHANGE' USING ERRCODE = '42501';
  END IF;

  v_old_owner := to_jsonb(OLD) ->> v_owner_col;
  v_new_owner := to_jsonb(NEW) ->> v_owner_col;

  IF v_new_owner IS DISTINCT FROM v_old_owner THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER_REASSIGNMENT' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_immutable_owner ON public.events;
CREATE TRIGGER trg_events_immutable_owner
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_owner_id('host_id');

DROP TRIGGER IF EXISTS trg_connect_listings_immutable_owner ON public.connect_listings;
CREATE TRIGGER trg_connect_listings_immutable_owner
  BEFORE UPDATE ON public.connect_listings
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_owner_id('author_id');

DROP TRIGGER IF EXISTS trg_communities_immutable_owner ON public.communities;
CREATE TRIGGER trg_communities_immutable_owner
  BEFORE UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_owner_id('created_by');

DROP TRIGGER IF EXISTS trg_community_posts_immutable_owner ON public.community_posts;
CREATE TRIGGER trg_community_posts_immutable_owner
  BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_owner_id('author_id');

DROP TRIGGER IF EXISTS trg_gallery_items_immutable_owner ON public.gallery_items;
CREATE TRIGGER trg_gallery_items_immutable_owner
  BEFORE UPDATE ON public.gallery_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_owner_id('user_id');

-- ----------------------------------------------------------------------------
-- 5. Harden `storage.objects` RLS: Strict Prefix, No Traversal, No SVG, No LIKE
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS storage_public_buckets_insert_own ON storage.objects;
CREATE POLICY storage_public_buckets_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~* '\.(jpe?g|png|webp)$'
  );

DROP POLICY IF EXISTS storage_public_buckets_update_own ON storage.objects;
CREATE POLICY storage_public_buckets_update_own
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~* '\.(jpe?g|png|webp)$'
  );

DROP POLICY IF EXISTS storage_public_buckets_delete_own ON storage.objects;
CREATE POLICY storage_public_buckets_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('avatars', 'gallery', 'event-covers')
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Eliminate wildcard `LIKE '%' || name || '%'` substring matching on private `chat-media`
DROP POLICY IF EXISTS storage_chat_media_select_participant ON storage.objects;
CREATE POLICY storage_chat_media_select_participant
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1
          FROM public.messages AS m
          JOIN public.conversations AS c
            ON c.id = m.conversation_id
         WHERE auth.uid() = ANY(c.participant_ids)
           AND m.image_url IS NOT NULL
           AND (
             m.image_url = name
             OR m.image_url = 'storage://chat-media/' || name
           )
      )
    )
  );

DROP POLICY IF EXISTS storage_chat_media_insert_own ON storage.objects;
CREATE POLICY storage_chat_media_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-media'
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~* '\.(jpe?g|png|webp)$'
  );

DROP POLICY IF EXISTS storage_chat_media_delete_own ON storage.objects;
CREATE POLICY storage_chat_media_delete_own
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND public.is_active_user()
    AND name NOT LIKE '%..%'
    AND name NOT LIKE '%\\%'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 6. Harden ALL `SECURITY DEFINER` & Domain Functions (`search_path = public, pg_temp`)
-- ----------------------------------------------------------------------------

ALTER FUNCTION public.set_updated_at()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.handle_new_user()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.guard_profile_sensitive_columns()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.sync_conversation_last_message()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.sync_event_participants_count()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.sync_community_member_count()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_rsvp_event(UUID)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_cancel_rsvp(UUID)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.rpc_mark_conversation_read(UUID)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.current_user_role()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.is_active_user()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.is_active_staff()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.is_active_admin()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.hook_enforce_mahidol_email(JSONB)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.cleanup_deleted_event_conversation()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.cleanup_deleted_listing_conversation()
  SET search_path = public, pg_temp;

ALTER FUNCTION public.get_follow_counts(UUID)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.get_follow_list(UUID, TEXT)
  SET search_path = public, pg_temp;

ALTER FUNCTION public.get_gallery_interaction_counts(UUID[])
  SET search_path = public, pg_temp;

-- Revoke unauthenticated `anon` execute access from `get_follow_counts`
REVOKE EXECUTE ON FUNCTION public.get_follow_counts(UUID) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_follow_counts(UUID) TO authenticated, service_role;

-- Restrict trigger helper execution strictly from PUBLIC / anon
REVOKE ALL ON FUNCTION public.guard_conversation_mutations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_message_immutability() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_connect_request_transitions() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_immutable_owner_id() FROM PUBLIC, anon;
