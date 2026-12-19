-- ============================================================================
-- MU Connect V7 — Phase 8: Performance & Supabase Free-Tier Query Indexes
-- File: supabase/migrations/008_phase8_performance_indexes.sql
--
-- Additive & idempotent migration (`CREATE INDEX IF NOT EXISTS` only).
-- Never drops or renames existing tables, columns, or indexes.
-- Accelerates bounded pagination (`.range()`), batched `.in()` lookups,
-- unread count scans, creator ownership lookups, and chat scrollback history.
-- ============================================================================

-- 1. Events: feed sorting, upcoming chronological scans, creator & event-chat lookups
CREATE INDEX IF NOT EXISTS idx_events_start_at
  ON public.events (start_at ASC);

CREATE INDEX IF NOT EXISTS idx_events_host_id
  ON public.events (host_id);

CREATE INDEX IF NOT EXISTS idx_events_created_at_desc
  ON public.events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_group_conversation_id
  ON public.events (group_conversation_id)
  WHERE group_conversation_id IS NOT NULL;

-- 2. Event RSVPs: ordered attendee lists & per-event status scans
CREATE INDEX IF NOT EXISTS idx_event_rsvps_event_joined
  ON public.event_rsvps (event_id, joined_at ASC);

-- 3. Connect Listings & Requests: newest feed sort, creator & category filtering
CREATE INDEX IF NOT EXISTS idx_connect_listings_created_at_desc
  ON public.connect_listings (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_connect_listings_author_id
  ON public.connect_listings (author_id);

CREATE INDEX IF NOT EXISTS idx_connect_listings_category
  ON public.connect_listings (category);

CREATE INDEX IF NOT EXISTS idx_connect_requests_created_at_desc
  ON public.connect_requests (created_at DESC);

-- 4. Communities & Memberships: newest sort, creator CRUD, batched member list ordering
CREATE INDEX IF NOT EXISTS idx_communities_created_at_desc
  ON public.communities (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_communities_created_by
  ON public.communities (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_community_memberships_community_joined
  ON public.community_memberships (community_id, joined_at ASC);

-- 5. Chat Messages: bounded 40-message scrollback pagination & unread count containment scans
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_read_by_ids_gin
  ON public.messages USING GIN (read_by_ids);

-- 6. Profiles & Gallery: directory pagination, academic year filter, and gallery grid queries
CREATE INDEX IF NOT EXISTS idx_profiles_created_at_desc
  ON public.profiles (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_year
  ON public.profiles (year);

CREATE INDEX IF NOT EXISTS idx_gallery_items_user_created
  ON public.gallery_items (user_id, created_at DESC);
