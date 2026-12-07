-- ============================================================================
-- MU Connect V7 — Migration 001: Initial Relational Schema, Triggers & RPCs
-- ============================================================================
-- Target Engine: PostgreSQL 15+ (Supabase)
-- Idempotency:   Safe to re-run via IF NOT EXISTS, CREATE OR REPLACE, and
--                guarded publication/trigger statements.
-- Security:      Every SECURITY DEFINER function sets `search_path = public`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extensions & Reusable Timestamp Trigger
-- ----------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Normalized Domain Tables (14 Tables, Dependency-Safe Creation Order)
-- ----------------------------------------------------------------------------

-- 2.1 Student & Staff Profiles (1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id                UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username          TEXT        UNIQUE NOT NULL,
  display_name      TEXT        NOT NULL,
  email             TEXT        NOT NULL DEFAULT '',
  avatar_url        TEXT,
  bio               TEXT        NOT NULL DEFAULT '',
  faculty           TEXT        NOT NULL DEFAULT '',
  major             TEXT        NOT NULL DEFAULT '',
  year              INT         NOT NULL DEFAULT 1 CHECK (year BETWEEN 1 AND 8),
  interests         TEXT[]      NOT NULL DEFAULT '{}',
  skills            TEXT[]      NOT NULL DEFAULT '{}',
  open_to           TEXT[]      NOT NULL DEFAULT '{}',
  social_links      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  preferred_locale  TEXT        NOT NULL DEFAULT 'th' CHECK (preferred_locale IN ('th', 'en')),
  role              TEXT        NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'personnel', 'admin')),
  moderation_status TEXT        NOT NULL DEFAULT 'active' CHECK (moderation_status IN ('active', 'warned', 'suspended')),
  onboarded         BOOLEAN     NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_faculty
  ON public.profiles (faculty);
CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_moderation_status
  ON public.profiles (moderation_status);
CREATE INDEX IF NOT EXISTS idx_profiles_interests_gin
  ON public.profiles USING GIN (interests);
CREATE INDEX IF NOT EXISTS idx_profiles_skills_gin
  ON public.profiles USING GIN (skills);
CREATE INDEX IF NOT EXISTS idx_profiles_open_to_gin
  ON public.profiles USING GIN (open_to);

-- 2.2 Profile Visual Gallery Items
CREATE TABLE IF NOT EXISTS public.gallery_items (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  image_url  TEXT        NOT NULL,
  caption    TEXT        NOT NULL DEFAULT '',
  tags       TEXT[]      NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gallery_items_user_created
  ON public.gallery_items (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gallery_items_tags_gin
  ON public.gallery_items USING GIN (tags);

-- 2.3 Cross-Faculty Interest Communities
CREATE TABLE IF NOT EXISTS public.communities (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT        UNIQUE NOT NULL,
  name            TEXT        NOT NULL,
  description     TEXT        NOT NULL DEFAULT '',
  category        TEXT        NOT NULL CHECK (
    category IN (
      'sports',
      'gaming',
      'art_design',
      'tech_coding',
      'music_film',
      'travel_food',
      'study_academic',
      'entrepreneurship',
      'lifestyle',
      'volunteer',
      'other'
    )
  ),
  cover_image_url TEXT,
  member_count    INT         NOT NULL DEFAULT 0 CHECK (member_count >= 0),
  tags            TEXT[]      NOT NULL DEFAULT '{}',
  created_by      UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_communities_category
  ON public.communities (category);
CREATE INDEX IF NOT EXISTS idx_communities_member_count
  ON public.communities (member_count DESC);
CREATE INDEX IF NOT EXISTS idx_communities_tags_gin
  ON public.communities USING GIN (tags);

-- 2.4 Community Memberships (Composite PK + Unique Row ID)
CREATE TABLE IF NOT EXISTS public.community_memberships (
  id           UUID        NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  community_id UUID        NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role         TEXT        NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'owner')),
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_community_memberships_user_id
  ON public.community_memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_community_memberships_community_role
  ON public.community_memberships (community_id, role);

-- 2.5 Community Anti-Burial Discussion Board Posts
CREATE TABLE IF NOT EXISTS public.community_posts (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id  UUID        NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  author_id     UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title         TEXT        NOT NULL DEFAULT '',
  content       TEXT        NOT NULL,
  tags          TEXT[]      NOT NULL DEFAULT '{}',
  image_url     TEXT,
  image_urls    TEXT[]      NOT NULL DEFAULT '{}',
  is_pinned     BOOLEAN     NOT NULL DEFAULT false,
  like_count    INT         NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  comment_count INT         NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_board
  ON public.community_posts (community_id, is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_author_id
  ON public.community_posts (author_id);

-- 2.6 Direct & Group Conversations (created before events for group_conversation_id FK)
CREATE TABLE IF NOT EXISTS public.conversations (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type                 TEXT        NOT NULL CHECK (type IN ('direct', 'event_group', 'team_group')),
  title                TEXT,
  reference_id         UUID,
  participant_ids      UUID[]      NOT NULL DEFAULT '{}',
  last_message_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_message_preview TEXT        NOT NULL DEFAULT '',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_participant_ids_gin
  ON public.conversations USING GIN (participant_ids);
CREATE INDEX IF NOT EXISTS idx_conversations_type_reference
  ON public.conversations (type, reference_id);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message_at
  ON public.conversations (last_message_at DESC);

-- 2.7 Chat Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID        NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id       UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body            TEXT        NOT NULL DEFAULT '',
  image_url       TEXT,
  read_by_ids     UUID[]      NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_messages_body_or_image CHECK (
    length(trim(body)) > 0 OR image_url IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id
  ON public.messages (sender_id);

-- 2.8 Campus Events (Dual-Mode: Casual & Serious)
CREATE TABLE IF NOT EXISTS public.events (
  id                         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  title                      TEXT        NOT NULL,
  description                TEXT        NOT NULL DEFAULT '',
  mode                       TEXT        NOT NULL CHECK (mode IN ('casual', 'serious')),
  category                   TEXT        NOT NULL CHECK (
    category IN (
      'sports',
      'social',
      'arts_music',
      'gaming',
      'club_activity',
      'workshop',
      'hackathon',
      'competition',
      'talk_seminar',
      'career',
      'study_session',
      'volunteer',
      'other'
    )
  ),
  location                   TEXT        NOT NULL,
  faculty_scope              TEXT        NOT NULL DEFAULT 'all',
  start_at                   TIMESTAMPTZ NOT NULL,
  end_at                     TIMESTAMPTZ NOT NULL,
  capacity                   INT         CHECK (capacity IS NULL OR capacity > 0),
  current_participants_count INT         NOT NULL DEFAULT 0 CHECK (current_participants_count >= 0),
  status                     TEXT        NOT NULL DEFAULT 'upcoming' CHECK (
    status IN ('upcoming', 'ongoing', 'ended', 'cancelled')
  ),
  cover_image_url            TEXT,
  tags                       TEXT[]      NOT NULL DEFAULT '{}',
  host_id                    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  community_id               UUID        REFERENCES public.communities(id) ON DELETE SET NULL,
  group_conversation_id      UUID        REFERENCES public.conversations(id) ON DELETE SET NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_events_end_after_start CHECK (end_at >= start_at)
);

CREATE INDEX IF NOT EXISTS idx_events_start_at
  ON public.events (start_at ASC);
CREATE INDEX IF NOT EXISTS idx_events_mode_status_start
  ON public.events (mode, status, start_at ASC);
CREATE INDEX IF NOT EXISTS idx_events_category
  ON public.events (category);
CREATE INDEX IF NOT EXISTS idx_events_host_id
  ON public.events (host_id);
CREATE INDEX IF NOT EXISTS idx_events_community_id
  ON public.events (community_id);

-- 2.9 Event RSVPs (Composite PK + Unique Row ID)
CREATE TABLE IF NOT EXISTS public.event_rsvps (
  id         UUID        NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  event_id   UUID        NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status     TEXT        NOT NULL DEFAULT 'going' CHECK (status IN ('going', 'interested', 'cancelled')),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_rsvps_user_status
  ON public.event_rsvps (user_id, status);
CREATE INDEX IF NOT EXISTS idx_event_rsvps_event_status
  ON public.event_rsvps (event_id, status);

-- 2.10 Dual-Mode Connect Listings (Casual Partners & Serious Teams)
CREATE TABLE IF NOT EXISTS public.connect_listings (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id           UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode                TEXT        NOT NULL CHECK (mode IN ('casual', 'serious')),
  category            TEXT        NOT NULL CHECK (
    category IN (
      'sports_fitness',
      'board_games_gaming',
      'art_creative',
      'hangout_food',
      'study_buddy',
      'music_jam',
      'travel_explore',
      'competition',
      'hackathon',
      'project',
      'research',
      'startup',
      'other'
    )
  ),
  title               TEXT        NOT NULL,
  description         TEXT        NOT NULL DEFAULT '',
  work_mode           TEXT        NOT NULL CHECK (work_mode IN ('onsite', 'online', 'hybrid')),
  location            TEXT        NOT NULL DEFAULT '',
  max_slots           INT         NOT NULL CHECK (max_slots > 0),
  filled_slots        INT         NOT NULL DEFAULT 1 CHECK (filled_slots >= 0),
  roles_needed        TEXT[]      NOT NULL DEFAULT '{}',
  skills              TEXT[]      NOT NULL DEFAULT '{}',
  faculty_requirement TEXT,
  deadline_at         TIMESTAMPTZ,
  status              TEXT        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'full', 'closed')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_connect_listings_slots CHECK (filled_slots <= max_slots)
);

CREATE INDEX IF NOT EXISTS idx_connect_listings_mode_status
  ON public.connect_listings (mode, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_connect_listings_author_id
  ON public.connect_listings (author_id);
CREATE INDEX IF NOT EXISTS idx_connect_listings_deadline_at
  ON public.connect_listings (deadline_at);
CREATE INDEX IF NOT EXISTS idx_connect_listings_skills_gin
  ON public.connect_listings USING GIN (skills);

-- 2.11 Connect Join Requests
CREATE TABLE IF NOT EXISTS public.connect_requests (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id   UUID        NOT NULL REFERENCES public.connect_listings(id) ON DELETE CASCADE,
  requester_id UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role         TEXT        NOT NULL DEFAULT '',
  message      TEXT        NOT NULL DEFAULT '',
  status       TEXT        NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'rejected', 'withdrawn')
  ),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (listing_id, requester_id)
);

CREATE INDEX IF NOT EXISTS idx_connect_requests_listing_status
  ON public.connect_requests (listing_id, status);
CREATE INDEX IF NOT EXISTS idx_connect_requests_requester_status
  ON public.connect_requests (requester_id, status);

-- 2.12 Safety & Content Moderation Reports
CREATE TABLE IF NOT EXISTS public.reports (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id       UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type       TEXT        NOT NULL CHECK (
    target_type IN (
      'user',
      'event',
      'community_post',
      'connect_listing',
      'conversation',
      'gallery_item'
    )
  ),
  target_id         TEXT        NOT NULL,
  target_label      TEXT        NOT NULL,
  target_owner_id   UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason            TEXT        NOT NULL CHECK (
    reason IN (
      'spam',
      'harassment',
      'inappropriate_content',
      'misleading_info',
      'scam_or_commercial',
      'impersonation',
      'other'
    )
  ),
  details           TEXT        NOT NULL,
  priority          TEXT        NOT NULL DEFAULT 'medium' CHECK (
    priority IN ('low', 'medium', 'high', 'critical')
  ),
  status            TEXT        NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'investigating', 'resolved', 'dismissed')
  ),
  resolution_action TEXT        CHECK (
    resolution_action IS NULL OR resolution_action IN (
      'none',
      'warn_user',
      'suspend_user',
      'cancel_event',
      'close_listing',
      'delete_post',
      'delete_gallery_item'
    )
  ),
  admin_note        TEXT,
  reviewed_by_id    UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent duplicate active reports from the same reporter against the same target
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_unique_active_per_reporter
  ON public.reports (reporter_id, target_type, target_id)
  WHERE status IN ('open', 'investigating');

CREATE INDEX IF NOT EXISTS idx_reports_status_priority_created
  ON public.reports (status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_target
  ON public.reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_id
  ON public.reports (reporter_id);

-- 2.13 Immutable Platform Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  timestamp      TIMESTAMPTZ NOT NULL DEFAULT now(),
  category       TEXT        NOT NULL CHECK (
    category IN (
      'auth',
      'navigation',
      'event',
      'community',
      'connect',
      'chat',
      'profile',
      'media',
      'search',
      'report',
      'admin',
      'system'
    )
  ),
  action         TEXT        NOT NULL,
  severity       TEXT        NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'critical')),
  actor_id       UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name     TEXT,
  actor_faculty  TEXT,
  target_type    TEXT        CHECK (
    target_type IS NULL OR target_type IN (
      'user',
      'event',
      'community',
      'community_post',
      'connect_listing',
      'connect_request',
      'conversation',
      'message',
      'gallery_item',
      'report',
      'route',
      'system'
    )
  ),
  target_id      TEXT,
  target_label   TEXT,
  route          TEXT,
  locale         TEXT        CHECK (locale IS NULL OR locale IN ('th', 'en')),
  metadata       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  client_context JSONB       NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp_desc
  ON public.audit_logs (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_category
  ON public.audit_logs (category);
CREATE INDEX IF NOT EXISTS idx_audit_logs_severity
  ON public.audit_logs (severity);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target
  ON public.audit_logs (target_type, target_id);

-- 2.14 Server-Only System Settings (Vault passcode hash, security policy, etc.)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key           TEXT        PRIMARY KEY,
  value         JSONB       NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by_id UUID        REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 3. Attach `set_updated_at` Triggers to All Mutable Tables
-- ----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_gallery_items_updated_at ON public.gallery_items;
CREATE TRIGGER trg_gallery_items_updated_at
  BEFORE UPDATE ON public.gallery_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_communities_updated_at ON public.communities;
CREATE TRIGGER trg_communities_updated_at
  BEFORE UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_community_memberships_updated_at ON public.community_memberships;
CREATE TRIGGER trg_community_memberships_updated_at
  BEFORE UPDATE ON public.community_memberships
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_community_posts_updated_at ON public.community_posts;
CREATE TRIGGER trg_community_posts_updated_at
  BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_messages_updated_at ON public.messages;
CREATE TRIGGER trg_messages_updated_at
  BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_events_updated_at ON public.events;
CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_event_rsvps_updated_at ON public.event_rsvps;
CREATE TRIGGER trg_event_rsvps_updated_at
  BEFORE UPDATE ON public.event_rsvps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_connect_listings_updated_at ON public.connect_listings;
CREATE TRIGGER trg_connect_listings_updated_at
  BEFORE UPDATE ON public.connect_listings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_connect_requests_updated_at ON public.connect_requests;
CREATE TRIGGER trg_connect_requests_updated_at
  BEFORE UPDATE ON public.connect_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_system_settings_updated_at ON public.system_settings;
CREATE TRIGGER trg_system_settings_updated_at
  BEFORE UPDATE ON public.system_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Domain & Security Triggers (All SECURITY DEFINER with search_path=public)
-- ----------------------------------------------------------------------------

-- 4.1 Auto-create public.profiles row when a new auth.users record is inserted
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_handle   TEXT;
  v_base_handle  TEXT;
  v_username     TEXT;
  v_display_name TEXT;
  v_avatar_url   TEXT;
BEGIN
  v_raw_handle := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'student'
  );

  v_base_handle := lower(regexp_replace(v_raw_handle, '[^a-zA-Z0-9._-]', '', 'g'));
  v_base_handle := trim(both '._-' from v_base_handle);

  IF length(v_base_handle) < 3 THEN
    v_base_handle := 'student';
  END IF;

  v_base_handle := left(v_base_handle, 24);
  v_username := v_base_handle;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) THEN
    v_username := left(v_base_handle, 17) || '_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) LOOP
    v_username := left(v_base_handle, 15) || '_' || encode(gen_random_bytes(4), 'hex');
  END LOOP;

  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    v_username
  );

  v_avatar_url := NULLIF(trim(NEW.raw_user_meta_data ->> 'avatar_url'), '');

  INSERT INTO public.profiles (
    id,
    username,
    display_name,
    email,
    avatar_url,
    role,
    moderation_status,
    onboarded
  )
  VALUES (
    NEW.id,
    v_username,
    v_display_name,
    COALESCE(NEW.email, ''),
    v_avatar_url,
    'user',
    'active',
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4.2 Column-level privilege escalation & moderation guard on public.profiles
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
    -- Role assignments are strictly routed through server-side `/api/ops/roles` with service_role.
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

      -- Staff cannot modify their own moderation standing via client update
      IF v_actor_id = OLD.id THEN
        RAISE EXCEPTION 'FORBIDDEN_SELF_MODERATION' USING ERRCODE = '42501';
      END IF;

      -- Personnel cannot warn or suspend an admin account
      IF v_actor_role = 'personnel' AND OLD.role = 'admin' THEN
        RAISE EXCEPTION 'FORBIDDEN_MODERATE_ADMIN' USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Non-owner staff updates may ONLY touch `moderation_status` (and `updated_at`),
    -- never another user's identity or personal profile attributes.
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
        NEW.onboarded         IS DISTINCT FROM OLD.onboarded
      ) THEN
        RAISE EXCEPTION 'FORBIDDEN_PROFILE_FIELD_EDIT' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- 4.3 Keep conversations.last_message_at & last_message_preview synchronized
CREATE OR REPLACE FUNCTION public.sync_conversation_last_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preview TEXT;
BEGIN
  IF length(trim(COALESCE(NEW.body, ''))) > 0 THEN
    v_preview := left(trim(NEW.body), 160);
  ELSIF NEW.image_url IS NOT NULL THEN
    v_preview := '[Photo]';
  ELSE
    v_preview := '';
  END IF;

  UPDATE public.conversations
     SET last_message_at      = GREATEST(last_message_at, NEW.created_at),
         last_message_preview = v_preview,
         updated_at           = now()
   WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_sync_conversation ON public.messages;
CREATE TRIGGER trg_messages_sync_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.sync_conversation_last_message();

-- 4.4 Keep events.current_participants_count synchronized with 'going' RSVPs
CREATE OR REPLACE FUNCTION public.sync_event_participants_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id UUID;
BEGIN
  v_event_id := COALESCE(NEW.event_id, OLD.event_id);

  UPDATE public.events AS e
     SET current_participants_count = (
       SELECT count(*)::int
         FROM public.event_rsvps AS r
        WHERE r.event_id = v_event_id
          AND r.status = 'going'
     )
   WHERE e.id = v_event_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_event_rsvps_sync_count ON public.event_rsvps;
CREATE TRIGGER trg_event_rsvps_sync_count
  AFTER INSERT OR UPDATE OR DELETE ON public.event_rsvps
  FOR EACH ROW EXECUTE FUNCTION public.sync_event_participants_count();

-- 4.5 Keep communities.member_count synchronized with memberships
CREATE OR REPLACE FUNCTION public.sync_community_member_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_community_id UUID;
BEGIN
  v_community_id := COALESCE(NEW.community_id, OLD.community_id);

  UPDATE public.communities AS c
     SET member_count = (
       SELECT count(*)::int
         FROM public.community_memberships AS m
        WHERE m.community_id = v_community_id
     )
   WHERE c.id = v_community_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_community_memberships_sync_count ON public.community_memberships;
CREATE TRIGGER trg_community_memberships_sync_count
  AFTER INSERT OR DELETE ON public.community_memberships
  FOR EACH ROW EXECUTE FUNCTION public.sync_community_member_count();

-- ----------------------------------------------------------------------------
-- 5. Atomic RPC Functions (SECURITY DEFINER + SET search_path = public)
-- ----------------------------------------------------------------------------

-- 5.1 Atomic RSVP with row-level event lock, capacity check & group chat sync
CREATE OR REPLACE FUNCTION public.rpc_rsvp_event(p_event_id UUID)
RETURNS public.event_rsvps
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  -- Lock event row to serialize concurrent capacity checks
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

  -- Atomically enroll the attendee into the linked event group chat if present
  IF v_event.group_conversation_id IS NOT NULL THEN
    UPDATE public.conversations
       SET participant_ids = array_append(participant_ids, v_uid),
           updated_at      = now()
     WHERE id = v_event.group_conversation_id
       AND NOT (v_uid = ANY(participant_ids));
  END IF;

  RETURN v_rsvp;
END;
$$;

-- 5.2 Atomic RSVP Cancellation
CREATE OR REPLACE FUNCTION public.rpc_cancel_rsvp(p_event_id UUID)
RETURNS public.event_rsvps
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid         UUID;
  v_user_status TEXT;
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

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.event_rsvps (event_id, user_id, status, joined_at)
  VALUES (p_event_id, v_uid, 'cancelled', now())
  ON CONFLICT (event_id, user_id)
  DO UPDATE SET
    status     = 'cancelled',
    updated_at = now()
  RETURNING * INTO v_rsvp;

  RETURN v_rsvp;
END;
$$;

-- 5.3 Atomic Mark-Conversation-Read
CREATE OR REPLACE FUNCTION public.rpc_mark_conversation_read(p_conversation_id UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid     UUID;
  v_updated INT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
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

-- Restrict RPC execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.rpc_rsvp_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_rsvp_event(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_cancel_rsvp(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_rsvp(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_mark_conversation_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_mark_conversation_read(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Supabase Realtime Publication (Idempotent)
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'conversations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    END IF;
  END IF;
END;
$$;
