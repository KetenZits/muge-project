import { isBlobDbUri } from "@/lib/db/media-store";
import {
  apiErrorResponse,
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
  mapReportRowToDomain,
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

export async function GET() {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const admin = getSupabaseAdminClient();

    const [
      profilesRes,
      eventsRes,
      communitiesRes,
      postsRes,
      listingsRes,
      galleryRes,
      reportsRes,
    ] = await Promise.all([
      admin.from("profiles").select("*").returns<ProfileRow[]>(),
      admin.from("events").select("*").returns<EventRow[]>(),
      admin.from("communities").select("*").returns<CommunityRow[]>(),
      admin.from("community_posts").select("*").returns<CommunityPostRow[]>(),
      admin.from("connect_listings").select("*").returns<ConnectListingRow[]>(),
      admin.from("gallery_items").select("*").returns<GalleryItemRow[]>(),
      admin.from("reports").select("*").returns<ReportRow[]>(),
    ]);

    const users = (profilesRes.data ?? []).map(mapProfileRowToUserProfile);
    const events = (eventsRes.data ?? []).map(mapEventRowToDomain);
    const communities = (communitiesRes.data ?? []).map(mapCommunityRowToDomain);
    const communityPosts = (postsRes.data ?? []).map(mapCommunityPostRowToDomain);
    const connectListings = (listingsRes.data ?? []).map(
      mapConnectListingRowToDomain,
    );
    const galleryItems = (galleryRes.data ?? []).map(mapGalleryItemRowToDomain);
    const reports = (reportsRes.data ?? []).map(mapReportRowToDomain);

    const userById = new Map(users.map((u) => [u.id, u]));
    const communityById = new Map(communities.map((c) => [c.id, c]));

    const openReportsByUser = new Map<EntityId, number>();
    const totalReportsByUser = new Map<EntityId, number>();

    for (const rep of reports) {
      const subjectId =
        rep.targetType === "user" ? rep.targetId : rep.targetOwnerId;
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
        return {
          ...item,
          authorName: author?.displayName ?? item.userId,
          authorUsername: author?.username ?? item.userId,
          authorFaculty: author?.faculty ?? "",
          isLocalBlob: isBlobDbUri(item.imageUrl),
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
    return apiErrorResponse(
      "OPS_CONTENT_ERROR",
      error instanceof Error
        ? error.message
        : "Could not load campus moderation directory.",
      500,
    );
  }
}
