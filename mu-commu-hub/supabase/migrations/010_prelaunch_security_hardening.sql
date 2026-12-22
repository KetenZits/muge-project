-- ============================================================================
-- MU Connect V7 — Migration 010: Pre-Launch Security & Bug Bounty Hardening
-- ============================================================================
-- Depends on:    001..009 migrations
-- Target Engine: PostgreSQL 15+ (Supabase)
-- Safety:        100% additive & idempotent — safe to run on live databases
--                shared with `main`. NEVER drops or renames any tables or
--                columns.
-- Deployment:    Deploy the updated Next.js application FIRST (which includes
--                graceful fallback to `public.profiles` before `010` runs),
--                then run this migration in Supabase SQL Editor for zero
--                downtime.
--
-- Hardening Scope:
--   1. Campus-wide PII & role protection on `public.profiles`:
--        - Revoke direct `authenticated` SELECT on private columns (`email`,
--          `role`, `moderation_status`, `onboarded`, `preferred_locale`).
--        - Expose `public.get_my_profile()` (`SECURITY DEFINER`, strictly
--          `WHERE id = auth.uid()`) for own-profile session hydration.
--   2. Close `events.group_conversation_id` Confused Deputy exploit:
--        - Enforce ownership/uniqueness/immutability of `group_conversation_id`
--          and lock `current_participants_count` via BEFORE trigger.
--        - Restrict `cleanup_deleted_event_conversation()` to owned
--          `event_group` conversations only (never DMs or other rooms).
--        - Restrict `rpc_rsvp_event()` to the event's `event_group` and make
--          `rpc_cancel_rsvp()` remove cancelled non-host attendees from chat.
--   3. Enforce `event_rsvps` capacity & closed-event status via BEFORE trigger
--      so direct PostgREST writes cannot bypass `rpc_rsvp_event()`.
--   4. Close private `chat-media` Storage RLS reference-injection IDOR on both
--      `messages_insert_sender_participant` and `storage_chat_media_select_participant`.
--   5. Tighten `conversations` INSERT & UPDATE:
--        - Prevent arbitrary campus-wide group participant injection and self-DMs.
--        - Prevent direct spoofing of `last_message_preview` / `last_message_at`.
--        - Restrict group self-append to verified `'going'` RSVP / `'accepted'`
--          connect requests and allow self-removal on `event_group` cancel.
--   6. Guard `community_posts` (block non-owner pinning, counter spoofing, and
--      cross-community moves) and `communities` (block `member_count` & `slug`
--      spoofing).
--   7. Tighten `connect_requests` (require open + unfilled listing on insert
--      and re-submission, block `rejected -> pending` spam loops, block edits
--      on decided requests, and block deleting `accepted`/`rejected` rows).
--   8. Remove residual direct-client `OR public.is_active_staff()` Vault
--      bypasses and direct client `audit_logs`/`reports` RLS policies so all
--      staff moderation, reporting, and telemetry flow exclusively through
--      server-authenticated `/api/**` (`service_role`).
-- ============================================================================

-- Ensure `service_role` retains explicit privileges on server-managed tables
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.profiles,
     public.audit_logs,
     public.reports
  TO service_role;

-- ----------------------------------------------------------------------------
-- 1. Protect Private `public.profiles` Columns (`email`, `role`, `moderation_status`)
-- ----------------------------------------------------------------------------

REVOKE SELECT ON public.profiles FROM anon, authenticated;

GRANT SELECT (
  id,
  username,
  display_name,
  avatar_url,
  bio,
  faculty,
  major,
  year,
  interests,
  skills,
  open_to,
  social_links,
  show_follow_lists,
  created_at,
  updated_at
) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.*
    FROM public.profiles AS p
   WHERE p.id = auth.uid()
   LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Close `events.group_conversation_id` Confused Deputy + Harden RSVP RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_event_mutations()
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
     OR pg_trigger_depth() > 1
  THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.current_participants_count, 0) <> 0 THEN
      RAISE EXCEPTION 'FORBIDDEN_PARTICIPANT_COUNT_SPOOF' USING ERRCODE = '42501';
    END IF;

    IF NEW.group_conversation_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
          FROM public.conversations AS c
         WHERE c.id = NEW.group_conversation_id
           AND c.type = 'event_group'
           AND v_uid = ANY(c.participant_ids)
           AND COALESCE(array_length(c.participant_ids, 1), 0) = 1
           AND (c.reference_id IS NULL OR c.reference_id = NEW.id)
      ) OR EXISTS (
        SELECT 1
          FROM public.events AS e
         WHERE e.group_conversation_id = NEW.group_conversation_id
           AND e.id <> NEW.id
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_EVENT_CONVERSATION_LINK' USING ERRCODE = '42501';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- UPDATE guards (direct client updates at trigger depth 1)
  IF NEW.current_participants_count IS DISTINCT FROM OLD.current_participants_count THEN
    RAISE EXCEPTION 'FORBIDDEN_PARTICIPANT_COUNT_SPOOF' USING ERRCODE = '42501';
  END IF;

  IF NEW.group_conversation_id IS DISTINCT FROM OLD.group_conversation_id THEN
    IF OLD.group_conversation_id IS NOT NULL THEN
      RAISE EXCEPTION 'FORBIDDEN_EVENT_CONVERSATION_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF NEW.group_conversation_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1
          FROM public.conversations AS c
         WHERE c.id = NEW.group_conversation_id
           AND c.type = 'event_group'
           AND v_uid = ANY(c.participant_ids)
           AND COALESCE(array_length(c.participant_ids, 1), 0) = 1
           AND (c.reference_id IS NULL OR c.reference_id = NEW.id)
      ) OR EXISTS (
        SELECT 1
          FROM public.events AS e
         WHERE e.group_conversation_id = NEW.group_conversation_id
           AND e.id <> NEW.id
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_EVENT_CONVERSATION_LINK' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_event_mutations ON public.events;
CREATE TRIGGER trg_guard_event_mutations
  BEFORE INSERT OR UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_mutations();

-- Scope event-delete conversation cleanup strictly to owned `event_group` rooms
CREATE OR REPLACE FUNCTION public.cleanup_deleted_event_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.conversations
   WHERE type = 'event_group'
     AND (
       reference_id = OLD.id
       OR (
         OLD.group_conversation_id IS NOT NULL
         AND id = OLD.group_conversation_id
         AND reference_id IS NULL
         AND OLD.host_id = ANY(participant_ids)
         AND COALESCE(array_length(participant_ids, 1), 0) = 1
       )
     );

  RETURN OLD;
END;
$$;

-- Harden `rpc_rsvp_event` so it only appends attendees to the event's `event_group`
CREATE OR REPLACE FUNCTION public.rpc_rsvp_event(p_event_id UUID)
RETURNS public.event_rsvps
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid         UUID;
  v_user_status TEXT;
  v_event       public.events%ROWTYPE;
  v_existing    TEXT;
  v_going_count INT;
  v_rsvp        public.event_rsvps%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT p.moderation_status
    INTO v_user_status
    FROM public.profiles AS p
   WHERE p.id = v_uid;

  IF v_user_status IS NULL OR v_user_status = 'suspended' THEN
    RAISE EXCEPTION 'USER_SUSPENDED' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_event
    FROM public.events
   WHERE id = p_event_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_event.status <> 'upcoming' THEN
    RAISE EXCEPTION 'EVENT_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  SELECT r.status
    INTO v_existing
    FROM public.event_rsvps AS r
   WHERE r.event_id = p_event_id
     AND r.user_id = v_uid;

  IF v_existing IS DISTINCT FROM 'going' AND v_event.capacity IS NOT NULL THEN
    SELECT count(*)::int
      INTO v_going_count
      FROM public.event_rsvps AS r
     WHERE r.event_id = p_event_id
       AND r.status = 'going';

    IF v_going_count >= v_event.capacity THEN
      RAISE EXCEPTION 'EVENT_FULL' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.event_rsvps (event_id, user_id, status, joined_at)
  VALUES (p_event_id, v_uid, 'going', now())
  ON CONFLICT (event_id, user_id)
  DO UPDATE SET
    status     = 'going',
    joined_at  = now(),
    updated_at = now()
  RETURNING * INTO v_rsvp;

  -- Only append to the event's own `event_group` conversation
  IF v_event.group_conversation_id IS NOT NULL THEN
    UPDATE public.conversations
       SET participant_ids = array_append(participant_ids, v_uid),
           updated_at      = now()
     WHERE id = v_event.group_conversation_id
       AND type = 'event_group'
       AND reference_id = p_event_id
       AND NOT (v_uid = ANY(participant_ids));
  END IF;

  RETURN v_rsvp;
END;
$$;

-- Harden `rpc_cancel_rsvp` so cancelled non-host attendees are removed from the event chat
CREATE OR REPLACE FUNCTION public.rpc_cancel_rsvp(p_event_id UUID)
RETURNS public.event_rsvps
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid         UUID;
  v_user_status TEXT;
  v_event       public.events%ROWTYPE;
  v_rsvp        public.event_rsvps%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT p.moderation_status
    INTO v_user_status
    FROM public.profiles AS p
   WHERE p.id = v_uid;

  IF v_user_status IS NULL OR v_user_status = 'suspended' THEN
    RAISE EXCEPTION 'USER_SUSPENDED' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_event
    FROM public.events
   WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.event_rsvps (event_id, user_id, status, joined_at)
  VALUES (p_event_id, v_uid, 'cancelled', now())
  ON CONFLICT (event_id, user_id)
  DO UPDATE SET
    status     = 'cancelled',
    updated_at = now()
  RETURNING * INTO v_rsvp;

  -- Remove cancelled attendee from linked `event_group` chat (keep event host enrolled)
  IF v_event.group_conversation_id IS NOT NULL AND v_uid <> v_event.host_id THEN
    UPDATE public.conversations
       SET participant_ids = array_remove(participant_ids, v_uid),
           updated_at      = now()
     WHERE id = v_event.group_conversation_id
       AND type = 'event_group'
       AND reference_id = p_event_id
       AND v_uid = ANY(participant_ids);
  END IF;

  RETURN v_rsvp;
END;
$$;

-- Also verify `is_active_user()` in `rpc_mark_conversation_read`
CREATE OR REPLACE FUNCTION public.rpc_mark_conversation_read(p_conversation_id UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     UUID;
  v_updated INT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.conversations AS c
     WHERE c.id = p_conversation_id
       AND v_uid = ANY(c.participant_ids)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_ACCESS' USING ERRCODE = '42501';
  END IF;

  UPDATE public.messages
     SET read_by_ids = array_append(read_by_ids, v_uid),
         updated_at  = now()
   WHERE conversation_id = p_conversation_id
     AND NOT (v_uid = ANY(read_by_ids));

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_rsvp_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_rsvp_event(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_cancel_rsvp(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_rsvp(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_mark_conversation_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_mark_conversation_read(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Enforce `event_rsvps` Capacity & Closed-Event Status at Database Level
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_event_rsvp_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role    TEXT := COALESCE(auth.role(), '');
  v_status      TEXT;
  v_capacity    INT;
  v_going_count INT;
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
  THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.event_id IS DISTINCT FROM OLD.event_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
    THEN
      RAISE EXCEPTION 'FORBIDDEN_RSVP_IMMUTABLE_FIELD' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Lock parent event row to serialize concurrent capacity enforcement
  SELECT e.status, e.capacity
    INTO v_status, v_capacity
    FROM public.events AS e
   WHERE e.id = NEW.event_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NEW.status IN ('going', 'interested')
     AND v_status IN ('ended', 'cancelled')
  THEN
    RAISE EXCEPTION 'EVENT_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'going' THEN
    IF v_status <> 'upcoming' THEN
      RAISE EXCEPTION 'EVENT_CLOSED' USING ERRCODE = 'P0001';
    END IF;

    IF (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'going')
       AND v_capacity IS NOT NULL
    THEN
      SELECT count(*)::int
        INTO v_going_count
        FROM public.event_rsvps AS r
       WHERE r.event_id = NEW.event_id
         AND r.status = 'going'
         AND r.user_id <> NEW.user_id;

      IF v_going_count >= v_capacity THEN
        RAISE EXCEPTION 'EVENT_FULL' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_event_rsvp_integrity ON public.event_rsvps;
CREATE TRIGGER trg_guard_event_rsvp_integrity
  BEFORE INSERT OR UPDATE ON public.event_rsvps
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_rsvp_integrity();

-- ----------------------------------------------------------------------------
-- 4. Close Private `chat-media` Storage RLS Reference-Injection IDOR
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS messages_insert_sender_participant ON public.messages;
CREATE POLICY messages_insert_sender_participant
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND sender_id = auth.uid()
    AND (read_by_ids = '{}'::uuid[] OR read_by_ids = ARRAY[auth.uid()])
    AND (
      image_url IS NULL
      OR (
        image_url NOT LIKE 'storage://chat-media/%'
        AND image_url NOT LIKE '%/chat-media/%'
        AND image_url NOT LIKE '%..%'
        AND image_url NOT LIKE '%\\%'
      )
      OR (
        image_url LIKE 'storage://chat-media/' || auth.uid()::text || '/%'
        AND image_url NOT LIKE '%..%'
        AND image_url NOT LIKE '%\\%'
      )
    )
    AND EXISTS (
      SELECT 1
        FROM public.conversations AS c
       WHERE c.id = messages.conversation_id
         AND auth.uid() = ANY(c.participant_ids)
    )
  );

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
           AND m.sender_id::text = (storage.foldername(name))[1]
           AND m.image_url = 'storage://chat-media/' || name
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Tighten `conversations`: Prevent Room Injection & Metadata Spoofing
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS conversations_insert_participant ON public.conversations;
CREATE POLICY conversations_insert_participant
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND auth.uid() = ANY(participant_ids)
    AND last_message_preview IS NULL
    AND last_message_at IS NULL
    AND (
      (
        type = 'direct'
        AND reference_id IS NULL
        AND COALESCE(array_length(participant_ids, 1), 0) = 2
        AND participant_ids[1] <> participant_ids[2]
      )
      OR (
        type = 'event_group'
        AND (
          (reference_id IS NULL AND participant_ids = ARRAY[auth.uid()])
          OR (
            reference_id IS NOT NULL
            AND EXISTS (
              SELECT 1
                FROM public.events AS e
               WHERE e.id = conversations.reference_id
                 AND (
                   e.host_id = auth.uid()
                   OR EXISTS (
                     SELECT 1
                       FROM public.event_rsvps AS r
                      WHERE r.event_id = e.id
                        AND r.user_id = auth.uid()
                        AND r.status = 'going'
                   )
                 )
                 AND conversations.participant_ids <@ ARRAY[auth.uid(), e.host_id]
            )
          )
        )
      )
      OR (
        type = 'team_group'
        AND reference_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.connect_listings AS l
           WHERE l.id = conversations.reference_id
             AND (
               l.author_id = auth.uid()
               OR EXISTS (
                 SELECT 1
                   FROM public.connect_requests AS cr
                  WHERE cr.listing_id = l.id
                    AND cr.requester_id = auth.uid()
                    AND cr.status IN ('pending', 'accepted')
               )
             )
             AND conversations.participant_ids <@ ARRAY[auth.uid(), l.author_id]
        )
      )
    )
  );

CREATE OR REPLACE FUNCTION public.guard_conversation_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role       TEXT := COALESCE(auth.role(), '');
  v_uid            UUID := auth.uid();
  v_can_edit_title BOOLEAN := false;
  v_can_self_join  BOOLEAN := false;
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

  -- Block direct client spoofing of `last_message_preview` / `last_message_at`
  -- while allowing `trg_messages_sync_conversation` (`pg_trigger_depth() > 1`).
  IF pg_trigger_depth() = 1 THEN
    IF NEW.last_message_preview IS DISTINCT FROM OLD.last_message_preview
       OR NEW.last_message_at IS DISTINCT FROM OLD.last_message_at
    THEN
      RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_METADATA_SPOOF' USING ERRCODE = '42501';
    END IF;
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

  -- Protect `participant_ids`:
  --   * Direct rooms are immutable.
  --   * Group rooms only allow verified self-join (confirmed RSVP/accepted team
  --     request) or self-removal on `event_group` cancellation (`rpc_cancel_rsvp`).
  IF NEW.participant_ids IS DISTINCT FROM OLD.participant_ids THEN
    IF OLD.type = 'direct' THEN
      RAISE EXCEPTION 'FORBIDDEN_DIRECT_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'FORBIDDEN_GROUP_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
    END IF;

    IF NEW.participant_ids = array_remove(OLD.participant_ids, v_uid)
       AND OLD.type = 'event_group'
    THEN
      -- Permitted monotonic self-removal (used by `rpc_cancel_rsvp`)
      NULL;
    ELSIF OLD.participant_ids <@ NEW.participant_ids
          AND NEW.participant_ids <@ array_append(OLD.participant_ids, v_uid)
    THEN
      IF OLD.type = 'event_group' AND OLD.reference_id IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1
            FROM public.event_rsvps AS r
           WHERE r.event_id = OLD.reference_id
             AND r.user_id = v_uid
             AND r.status = 'going'
        ) INTO v_can_self_join;
      ELSIF OLD.type = 'team_group' AND OLD.reference_id IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1
            FROM public.connect_requests AS cr
           WHERE cr.listing_id = OLD.reference_id
             AND cr.requester_id = v_uid
             AND cr.status = 'accepted'
        ) INTO v_can_self_join;
      END IF;

      IF NOT v_can_self_join THEN
        RAISE EXCEPTION 'FORBIDDEN_GROUP_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
      END IF;
    ELSE
      RAISE EXCEPTION 'FORBIDDEN_GROUP_PARTICIPANT_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Only the linked event host or listing author may rename a group room directly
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

    IF NOT v_can_edit_title THEN
      RAISE EXCEPTION 'FORBIDDEN_CONVERSATION_TITLE_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Guard `community_posts` & `communities` Against Pin/Counter/Slug Spoofing
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_community_post_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role       TEXT := COALESCE(auth.role(), '');
  v_uid            UUID := auth.uid();
  v_is_community_mod BOOLEAN := false;
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
     OR pg_trigger_depth() > 1
  THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.like_count, 0) <> 0 OR COALESCE(NEW.comment_count, 0) <> 0 THEN
      RAISE EXCEPTION 'FORBIDDEN_COUNTER_SPOOF' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.community_id IS DISTINCT FROM OLD.community_id THEN
      RAISE EXCEPTION 'FORBIDDEN_COMMUNITY_REASSIGNMENT' USING ERRCODE = '42501';
    END IF;

    IF NEW.like_count IS DISTINCT FROM OLD.like_count
       OR NEW.comment_count IS DISTINCT FROM OLD.comment_count
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'FORBIDDEN_COUNTER_SPOOF' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.is_pinned = true
     AND (TG_OP = 'INSERT' OR OLD.is_pinned IS DISTINCT FROM true)
  THEN
    SELECT (
      EXISTS (
        SELECT 1
          FROM public.communities AS c
         WHERE c.id = NEW.community_id
           AND c.created_by = v_uid
      )
      OR EXISTS (
        SELECT 1
          FROM public.community_memberships AS m
         WHERE m.community_id = NEW.community_id
           AND m.user_id = v_uid
           AND m.role IN ('owner', 'moderator')
      )
    ) INTO v_is_community_mod;

    IF NOT v_is_community_mod THEN
      RAISE EXCEPTION 'FORBIDDEN_POST_PIN' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_community_post_mutations ON public.community_posts;
CREATE TRIGGER trg_guard_community_post_mutations
  BEFORE INSERT OR UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.guard_community_post_mutations();

CREATE OR REPLACE FUNCTION public.guard_community_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.role(), '');
BEGIN
  IF v_jwt_role = 'service_role'
     OR (v_jwt_role = '' AND session_user IN ('postgres', 'supabase_admin'))
     OR pg_trigger_depth() > 1
  THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.member_count, 0) <> 0 THEN
      RAISE EXCEPTION 'FORBIDDEN_COUNTER_SPOOF' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.member_count IS DISTINCT FROM OLD.member_count THEN
      RAISE EXCEPTION 'FORBIDDEN_COUNTER_SPOOF' USING ERRCODE = '42501';
    END IF;

    IF NEW.slug IS DISTINCT FROM OLD.slug THEN
      RAISE EXCEPTION 'FORBIDDEN_SLUG_CHANGE' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_community_mutations ON public.communities;
CREATE TRIGGER trg_guard_community_mutations
  BEFORE INSERT OR UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.guard_community_mutations();

-- ----------------------------------------------------------------------------
-- 7. Tighten `connect_requests` Business-Logic Guards
-- ----------------------------------------------------------------------------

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
         AND l.status = 'open'
         AND l.filled_slots < l.max_slots
    )
  );

CREATE OR REPLACE FUNCTION public.guard_connect_request_transitions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role        TEXT := COALESCE(auth.role(), '');
  v_uid             UUID := auth.uid();
  v_is_listing_host BOOLEAN := false;
  v_listing_open    BOOLEAN := false;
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

  SELECT
    (l.author_id = v_uid),
    (l.status = 'open' AND l.filled_slots < l.max_slots)
    INTO v_is_listing_host, v_listing_open
    FROM public.connect_listings AS l
   WHERE l.id = OLD.listing_id;

  IF v_uid = OLD.requester_id THEN
    -- Block editing content once a host has already accepted or rejected the request
    IF OLD.status IN ('accepted', 'rejected')
       AND (NEW.message IS DISTINCT FROM OLD.message OR NEW.role IS DISTINCT FROM OLD.role)
    THEN
      RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_CONTENT_EDIT' USING ERRCODE = '42501';
    END IF;

    -- Requester may only withdraw a pending request or re-submit a previously
    -- withdrawn request while the listing is still open & unfilled.
    -- Rejected requests cannot be spam-reopened back to pending.
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (
        (OLD.status = 'pending' AND NEW.status = 'withdrawn')
        OR (OLD.status = 'withdrawn' AND NEW.status = 'pending' AND COALESCE(v_listing_open, false))
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_CONNECT_REQUEST_STATUS' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSIF COALESCE(v_is_listing_host, false) THEN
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

-- ----------------------------------------------------------------------------
-- 8. Remove Residual Direct-Client Staff Vault Bypasses & Log/Report Forgery
-- ----------------------------------------------------------------------------

-- 8.1 `public.audit_logs`: deny ALL direct client reads & inserts.
-- Telemetry writes route via `/api/telemetry/log` (`service_role`);
-- staff reads route via Vault-verified `/api/ops/logs` & `/api/ops/stats`.
DROP POLICY IF EXISTS audit_logs_insert_active ON public.audit_logs;
DROP POLICY IF EXISTS audit_logs_select_staff ON public.audit_logs;

-- 8.2 `public.reports`: deny ALL direct client reads/writes.
-- Student submissions & own-report listing route via `/api/reports` &
-- `/api/reports/mine` (`service_role`); staff triage routes via `/api/ops/reports/*`.
DROP POLICY IF EXISTS reports_select_own ON public.reports;
DROP POLICY IF EXISTS reports_select_staff ON public.reports;
DROP POLICY IF EXISTS reports_insert_own ON public.reports;
DROP POLICY IF EXISTS reports_update_staff ON public.reports;

-- 8.3 `storage.objects`: remove direct-client staff gallery deletion
-- (staff gallery removal flows through Vault-verified `/api/ops/moderate/content`).
DROP POLICY IF EXISTS storage_gallery_delete_staff ON storage.objects;

-- 8.4 `public.gallery_items`: owner-only delete
DROP POLICY IF EXISTS gallery_items_delete_own_or_staff ON public.gallery_items;
DROP POLICY IF EXISTS gallery_items_delete_own ON public.gallery_items;
CREATE POLICY gallery_items_delete_own
  ON public.gallery_items
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND user_id = auth.uid());

-- 8.5 `public.gallery_comments`: author or photo-owner delete only
DROP POLICY IF EXISTS gallery_comments_delete_author_or_photo_owner ON public.gallery_comments;
CREATE POLICY gallery_comments_delete_author_or_photo_owner
  ON public.gallery_comments
  FOR DELETE
  TO authenticated
  USING (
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
  );

-- 8.6 `public.communities`: creator-only update & delete
DROP POLICY IF EXISTS communities_update_owner_or_staff ON public.communities;
DROP POLICY IF EXISTS communities_update_owner ON public.communities;
CREATE POLICY communities_update_owner
  ON public.communities
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND created_by = auth.uid())
  WITH CHECK (public.is_active_user() AND created_by = auth.uid());

DROP POLICY IF EXISTS communities_delete_staff ON public.communities;
DROP POLICY IF EXISTS communities_delete_owner_or_staff ON public.communities;
DROP POLICY IF EXISTS communities_delete_owner ON public.communities;
CREATE POLICY communities_delete_owner
  ON public.communities
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND created_by = auth.uid());

-- 8.7 `public.community_memberships`: self-leave only; remove direct staff update
DROP POLICY IF EXISTS community_memberships_update_staff ON public.community_memberships;
DROP POLICY IF EXISTS community_memberships_delete_own_or_staff ON public.community_memberships;
DROP POLICY IF EXISTS community_memberships_delete_own ON public.community_memberships;
CREATE POLICY community_memberships_delete_own
  ON public.community_memberships
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND user_id = auth.uid());

-- 8.8 `public.community_posts`: author-only update & delete
DROP POLICY IF EXISTS community_posts_update_own_or_staff ON public.community_posts;
DROP POLICY IF EXISTS community_posts_update_own ON public.community_posts;
CREATE POLICY community_posts_update_own
  ON public.community_posts
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND author_id = auth.uid())
  WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS community_posts_delete_own_or_staff ON public.community_posts;
DROP POLICY IF EXISTS community_posts_delete_own ON public.community_posts;
CREATE POLICY community_posts_delete_own
  ON public.community_posts
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND author_id = auth.uid());

-- 8.9 `public.events`: host-only update & delete
DROP POLICY IF EXISTS events_update_host_or_staff ON public.events;
DROP POLICY IF EXISTS events_update_host ON public.events;
CREATE POLICY events_update_host
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND host_id = auth.uid())
  WITH CHECK (public.is_active_user() AND host_id = auth.uid());

DROP POLICY IF EXISTS events_delete_host_or_staff ON public.events;
DROP POLICY IF EXISTS events_delete_host ON public.events;
CREATE POLICY events_delete_host
  ON public.events
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND host_id = auth.uid());

-- 8.10 `public.event_rsvps`: owner-only update & delete
DROP POLICY IF EXISTS event_rsvps_update_own_or_staff ON public.event_rsvps;
DROP POLICY IF EXISTS event_rsvps_update_own ON public.event_rsvps;
CREATE POLICY event_rsvps_update_own
  ON public.event_rsvps
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND user_id = auth.uid())
  WITH CHECK (public.is_active_user() AND user_id = auth.uid());

DROP POLICY IF EXISTS event_rsvps_delete_own_or_staff ON public.event_rsvps;
DROP POLICY IF EXISTS event_rsvps_delete_own ON public.event_rsvps;
CREATE POLICY event_rsvps_delete_own
  ON public.event_rsvps
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND user_id = auth.uid());

-- 8.11 `public.connect_listings`: author-only update & delete
DROP POLICY IF EXISTS connect_listings_update_author_or_staff ON public.connect_listings;
DROP POLICY IF EXISTS connect_listings_update_author ON public.connect_listings;
CREATE POLICY connect_listings_update_author
  ON public.connect_listings
  FOR UPDATE
  TO authenticated
  USING (public.is_active_user() AND author_id = auth.uid())
  WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS connect_listings_delete_author_or_staff ON public.connect_listings;
DROP POLICY IF EXISTS connect_listings_delete_author ON public.connect_listings;
CREATE POLICY connect_listings_delete_author
  ON public.connect_listings
  FOR DELETE
  TO authenticated
  USING (public.is_active_user() AND author_id = auth.uid());

-- 8.12 `public.connect_requests`: requester/listing-author scoped only (no staff bypass;
-- requesters cannot delete accepted or rejected requests)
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
  );

DROP POLICY IF EXISTS connect_requests_update_requester_host_or_staff ON public.connect_requests;
DROP POLICY IF EXISTS connect_requests_update_requester_or_host ON public.connect_requests;
CREATE POLICY connect_requests_update_requester_or_host
  ON public.connect_requests
  FOR UPDATE
  TO authenticated
  USING (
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
  WITH CHECK (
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
  );

DROP POLICY IF EXISTS connect_requests_delete_own_or_staff ON public.connect_requests;
DROP POLICY IF EXISTS connect_requests_delete_own_pending ON public.connect_requests;
CREATE POLICY connect_requests_delete_own_pending
  ON public.connect_requests
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_user()
    AND requester_id = auth.uid()
    AND status IN ('pending', 'withdrawn')
  );
