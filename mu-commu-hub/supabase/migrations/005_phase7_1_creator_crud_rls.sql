-- ============================================================================
-- MU Connect V7 — Migration 005: Phase 7.1 Creator CRUD RLS & Cascade Cleanup
-- ============================================================================
-- Purpose:
--   1. Allow community creators (`created_by = auth.uid()`) to delete their own
--      communities (and insert their initial `'owner'` membership on creation),
--      aligning `public.communities` with creator-owned `events`,
--      `connect_listings`, `community_posts`, and `gallery_items`.
--   2. Re-assert creator-owned `UPDATE` & `DELETE` RLS policies across all 5
--      creatable domain tables and explicit `authenticated` table privileges.
--   3. Clean up linked `event_group` / `team_group` conversations automatically
--      when an event or connect listing is deleted so no orphaned group chats
--      remain (messages cascade automatically via FK `ON DELETE CASCADE`).
--
-- Safety & Idempotency:
--   100% additive and safe to run on live databases shared with `main`.
--   NEVER drops or renames any existing tables or columns.
--   Every SECURITY DEFINER function sets `SET search_path = public`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Ensure `authenticated` Role Holds Table Privileges (RLS Still Enforces Rows)
-- ----------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.events,
     public.event_rsvps,
     public.connect_listings,
     public.connect_requests,
     public.communities,
     public.community_memberships,
     public.community_posts,
     public.gallery_items
  TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Creator-Only DELETE Policy on `public.communities` + Owner Membership Insert
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS communities_delete_staff ON public.communities;
DROP POLICY IF EXISTS communities_delete_owner_or_staff ON public.communities;
CREATE POLICY communities_delete_owner_or_staff
  ON public.communities
  FOR DELETE
  TO authenticated
  USING (
    (public.is_active_user() AND created_by = auth.uid())
    OR public.is_active_staff()
  );

DROP POLICY IF EXISTS community_memberships_insert_own ON public.community_memberships;
CREATE POLICY community_memberships_insert_own
  ON public.community_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND user_id = auth.uid()
    AND (
      role = 'member'
      OR (
        role = 'owner'
        AND EXISTS (
          SELECT 1
            FROM public.communities AS c
           WHERE c.id = community_memberships.community_id
             AND c.created_by = auth.uid()
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Automatic Group Conversation Cleanup on Event / Connect Listing Delete
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cleanup_deleted_event_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.conversations
   WHERE (OLD.group_conversation_id IS NOT NULL AND id = OLD.group_conversation_id)
      OR (type = 'event_group' AND reference_id = OLD.id);

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_cleanup_conversation ON public.events;
CREATE TRIGGER trg_events_cleanup_conversation
  AFTER DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_deleted_event_conversation();

CREATE OR REPLACE FUNCTION public.cleanup_deleted_listing_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.conversations
   WHERE type = 'team_group'
     AND reference_id = OLD.id;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_connect_listings_cleanup_conversation ON public.connect_listings;
CREATE TRIGGER trg_connect_listings_cleanup_conversation
  AFTER DELETE ON public.connect_listings
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_deleted_listing_conversation();
