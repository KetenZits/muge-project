import type { NextRequest } from "next/server";

import { isBlobDbUri } from "@/lib/media/image-validation";
import { safeServerError } from "@/lib/security/api-guards";
import {
  jsonNoStore,
  requireOpsSession,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapCommunityPostRowToDomain,
  mapCommunityRowToDomain,
  mapConnectListingRowToDomain,
  mapEventRowToDomain,
  mapGalleryItemRowToDomain,
  mapProfileRowToUserProfile,
  type CommunityPostRow,
  type CommunityRow,
  type ConnectListingRow,
  type EventRow,
  type GalleryItemRow,
  type ProfileRow,
  type ReportRow,
} from "@/lib/supabase/mappers";
import type {
  AdminModerationContentSnapshot,
  AdminModerationEventRow,
  AdminModerationGalleryRow,
  AdminModerationListingRow,
  AdminModerationPostRow,
  AdminModerationUserRow,
} from "@/services/contracts";
import type { EntityId } from "@/types";

const PROFILE_CONTENT_COLUMNS =
  "id, username, display_name, email, avatar_url, bio, faculty, major, year, interests, skills, open_to, social_links, preferred_locale, role, moderation_status, show_follow_lists, created_at, updated_at";

export async function GET(request: NextRequest) {
  const scope = request.nextUrl.searchParams.get("scope");
  const guard = await requireOpsSession(
    scope === "users" ? { requireAdmin: true } : undefined,
  );
  if (!guard.ok) return guard.response;

  try {
    const admin = getSupabaseAdminClient();

    // Fast path for Role Management (`/wingardiumleviosa/roles`): query ONLY `profiles` (1 table instead of 7)
    if (scope === "users") {
      const { data, error } = await admin
        .from("profiles")
        .select(PROFILE_CONTENT_COLUMNS)
        .order("display_name", { ascending: true })
        .returns<ProfileRow[]>();

      if (error) {
        return safeServerError(
          "OPS_CONTENT_ERROR",
          "Could not load campus user directory.",
          error,
          500,
        );
      }

      const userRows: AdminModerationUserRow[] = (data ?? []).map((row) => ({
        ...mapProfileRowToUserProfile(row),
        openReportsCount: 0,
        totalReportsCount: 0,
      }));

      return jsonNoStore({
        success: true,
        data: userRows,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    const [
      profilesRes,
      eventsRes,
      communitiesRes,
      postsRes,
      listingsRes,
      galleryRes,
      reportsRes,
    ] = await Promise.all([
      admin
        .from("profiles")
        .select(PROFILE_CONTENT_COLUMNS)
        .returns<ProfileRow[]>(),
      admin
        .from("events")
        .select(
          "id, title, description, mode, category, location, faculty_scope, start_at, end_at, capacity, current_participants_count, status, cover_image_url, tags, host_id, community_id, group_conversation_id, created_at, updated_at",
        )
        .returns<EventRow[]>(),
      admin
        .from("communities")
        .select("id, slug, name, description, category, cover_image_url, member_count, tags, created_by, created_at, updated_at")
        .returns<CommunityRow[]>(),
      admin
        .from("community_posts")
        .select(
          "id, community_id, author_id, title, content, tags, image_url, image_urls, is_pinned, like_count, comment_count, created_at, updated_at",
        )
        .returns<CommunityPostRow[]>(),
      admin
        .from("connect_listings")
        .select(
          "id, author_id, mode, category, title, description, work_mode, location, max_slots, filled_slots, roles_needed, skills, faculty_requirement, deadline_at, status, created_at, updated_at",
        )
        .returns<ConnectListingRow[]>(),
      admin
        .from("gallery_items")
        .select("id, user_id, image_url, caption, tags, created_at, updated_at")
        .returns<GalleryItemRow[]>(),
      admin
        .from("reports")
        .select("status, target_type, target_id, target_owner_id")
        .returns<
          Pick<
            ReportRow,
            "status" | "target_type" | "target_id" | "target_owner_id"
          >[]
        >(),
    ]);

    const users = (profilesRes.data ?? []).map(mapProfileRowToUserProfile);
    const events = (eventsRes.data ?? []).map(mapEventRowToDomain);
    const communities = (communitiesRes.data ?? []).map(mapCommunityRowToDomain);
    const communityPosts = (postsRes.data ?? []).map(mapCommunityPostRowToDomain);
    const connectListings = (listingsRes.data ?? []).map(
      mapConnectListingRowToDomain,
    );
    const galleryItems = (galleryRes.data ?? []).map(mapGalleryItemRowToDomain);
    const reports = reportsRes.data ?? [];

    const userById = new Map(users.map((u) => [u.id, u]));
    const communityById = new Map(communities.map((c) => [c.id, c]));

    const openReportsByUser = new Map<EntityId, number>();
    const totalReportsByUser = new Map<EntityId, number>();

    for (const rep of reports) {
      const subjectId =
        rep.target_type === "user" ? rep.target_id : rep.target_owner_id;
      if (!subjectId) continue;
      totalReportsByUser.set(
        subjectId,
        (totalReportsByUser.get(subjectId) ?? 0) + 1,
      );
      if (rep.status === "open" || rep.status === "investigating") {
        openReportsByUser.set(
          subjectId,
          (openReportsByUser.get(subjectId) ?? 0) + 1,
        );
      }
    }

    const userRows: AdminModerationUserRow[] = [...users]
      .map((u) => ({
        ...u,
        openReportsCount: openReportsByUser.get(u.id) ?? 0,
        totalReportsCount: totalReportsByUser.get(u.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.openReportsCount - a.openReportsCount ||
          a.displayName.localeCompare(b.displayName),
      );

    const eventRows: AdminModerationEventRow[] = [...events]
      .map((ev) => {
        const host = userById.get(ev.hostId);
        const comm = ev.communityId
          ? communityById.get(ev.communityId)
          : undefined;
        return {
          ...ev,
          hostName: host?.displayName ?? ev.hostId,
          hostFaculty: host?.faculty ?? "",
          ...(comm ? { communityName: comm.name } : {}),
        };
      })
      .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));

    const postRows: AdminModerationPostRow[] = [...communityPosts]
      .map((post) => {
        const author = userById.get(post.authorId);
        const comm = communityById.get(post.communityId);
        return {
          ...post,
          communityName: comm?.name ?? post.communityId,
          communitySlug: comm?.slug ?? "",
          authorName: author?.displayName ?? post.authorId,
          authorUsername: author?.username ?? post.authorId,
          authorFaculty: author?.faculty ?? "",
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const listingRows: AdminModerationListingRow[] = [...connectListings]
      .map((listing) => {
        const author = userById.get(listing.authorId);
        return {
          ...listing,
          authorName: author?.displayName ?? listing.authorId,
          authorUsername: author?.username ?? listing.authorId,
          authorFaculty: author?.faculty ?? "",
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const galleryRows: AdminModerationGalleryRow[] = [...galleryItems]
      .map((item) => {
        const author = userById.get(item.userId);
        const isManagedUpload =
          isBlobDbUri(item.imageUrl) ||
          item.imageUrl.startsWith("storage://") ||
          item.imageUrl.includes("/storage/v1/object/");
        return {
          ...item,
          authorName: author?.displayName ?? item.userId,
          authorUsername: author?.username ?? item.userId,
          authorFaculty: author?.faculty ?? "",
          isLocalBlob: isManagedUpload,
        };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const snapshot: AdminModerationContentSnapshot = {
      users: userRows,
      events: eventRows,
      posts: postRows,
      listings: listingRows,
      gallery: galleryRows,
    };

    return jsonNoStore({
      success: true,
      data: snapshot,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_CONTENT_ERROR",
      "Could not load campus moderation directory.",
      error,
      500,
    );
  }
}
