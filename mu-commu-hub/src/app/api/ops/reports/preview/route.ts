import type { NextRequest } from "next/server";

import { parseStorageUri } from "@/lib/media/media-adapter";
import { safeServerError } from "@/lib/security/api-guards";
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
  mapConversationRowToDomain,
  mapEventRowToDomain,
  mapGalleryItemRowToDomain,
  mapMessageRowToDomain,
  mapProfileRowToUserProfile,
  type CommunityPostRow,
  type CommunityRow,
  type ConnectListingRow,
  type ConversationRow,
  type EventRow,
  type GalleryItemRow,
  type MessageRow,
  type ProfileRow,
} from "@/lib/supabase/mappers";
import { REPORT_TARGET_TYPES } from "@/lib/validation/report";
import type { ReportTargetPreview } from "@/services/contracts";
import type { ReportTargetType } from "@/types";

const TARGET_TYPE_SET = new Set<string>(REPORT_TARGET_TYPES);

async function resolvePreviewImageUrl(
  rawUrl: string | null | undefined,
): Promise<string | null> {
  if (!rawUrl) return null;
  const parsed = parseStorageUri(rawUrl);
  if (!parsed) return rawUrl;

  try {
    const admin = getSupabaseAdminClient();
    const { data } = await admin.storage
      .from(parsed.bucket)
      .createSignedUrl(parsed.path, 900);
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const rawTargetType = request.nextUrl.searchParams.get("targetType");
    const targetId = request.nextUrl.searchParams.get("targetId")?.trim() ?? "";

    if (!rawTargetType || !TARGET_TYPE_SET.has(rawTargetType) || !targetId) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        "Valid targetType and targetId query parameters are required.",
        400,
      );
    }

    const targetType = rawTargetType as ReportTargetType;
    const admin = getSupabaseAdminClient();

    const notFoundPreview = (): ReportTargetPreview => ({
      exists: false,
      targetType,
      targetId,
      title: targetId,
      metaPairs: [],
    });

    if (targetType === "user") {
      const { data } = await admin
        .from("profiles")
        .select("*")
        .eq("id", targetId)
        .maybeSingle<ProfileRow>();
      if (!data) {
        return jsonNoStore({
          success: true,
          data: notFoundPreview(),
          meta: { timestamp: new Date().toISOString() },
        });
      }
      const user = mapProfileRowToUserProfile(data);
      const preview: ReportTargetPreview = {
        exists: true,
        targetType,
        targetId,
        title: user.displayName,
        subtitle: `@${user.username} · ${user.faculty}`,
        body: user.bio,
        status: user.moderationStatus ?? "active",
        imageUrl: await resolvePreviewImageUrl(user.avatarUrl),
        ownerId: user.id,
        ownerName: user.displayName,
        ownerUsername: user.username,
        ownerFaculty: user.faculty,
        ownerModerationStatus: user.moderationStatus ?? "active",
        metaPairs: [
          { label: "Major", value: user.major },
          { label: "Year", value: `Year ${user.year}` },
          { label: "Email", value: user.email },
        ],
        deepLink: `/profile/${encodeURIComponent(user.username)}`,
      };
      return jsonNoStore({
        success: true,
        data: preview,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    if (targetType === "event") {
      const { data } = await admin
        .from("events")
        .select("*")
        .eq("id", targetId)
        .maybeSingle<EventRow>();
      if (!data) {
        return jsonNoStore({
          success: true,
          data: notFoundPreview(),
          meta: { timestamp: new Date().toISOString() },
        });
      }
      const ev = mapEventRowToDomain(data);
      const { data: hostRow } = await admin
        .from("profiles")
        .select("*")
        .eq("id", ev.hostId)
        .maybeSingle<ProfileRow>();
      const host = hostRow ? mapProfileRowToUserProfile(hostRow) : null;

      const preview: ReportTargetPreview = {
        exists: true,
        targetType,
        targetId,
        title: ev.title,
        subtitle: `${ev.location} · ${ev.startAt.slice(0, 10)}`,
        body: ev.description,
        status: ev.status,
        imageUrl: await resolvePreviewImageUrl(ev.coverImageUrl),
        ownerId: ev.hostId,
        ownerName: host?.displayName,
        ownerUsername: host?.username,
        ownerFaculty: host?.faculty,
        ownerModerationStatus: host?.moderationStatus ?? "active",
        metaPairs: [
          { label: "Mode", value: ev.mode },
          { label: "Category", value: ev.category },
          {
            label: "Capacity",
            value:
              ev.maxParticipants !== null
                ? `${ev.currentParticipantsCount} / ${ev.maxParticipants}`
                : `${ev.currentParticipantsCount}`,
          },
        ],
        deepLink: `/home?event=${encodeURIComponent(ev.id)}`,
      };
      return jsonNoStore({
        success: true,
        data: preview,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    if (targetType === "community_post") {
      const { data } = await admin
        .from("community_posts")
        .select("*")
        .eq("id", targetId)
        .maybeSingle<CommunityPostRow>();
      if (!data) {
        return jsonNoStore({
          success: true,
          data: notFoundPreview(),
          meta: { timestamp: new Date().toISOString() },
        });
      }
      const post = mapCommunityPostRowToDomain(data);
      const [authorRes, commRes] = await Promise.all([
        admin
          .from("profiles")
          .select("*")
          .eq("id", post.authorId)
          .maybeSingle<ProfileRow>(),
        admin
          .from("communities")
          .select("*")
          .eq("id", post.communityId)
          .maybeSingle<CommunityRow>(),
      ]);
      const author = authorRes.data
        ? mapProfileRowToUserProfile(authorRes.data)
        : null;
      const community = commRes.data
        ? mapCommunityRowToDomain(commRes.data)
        : null;

      const preview: ReportTargetPreview = {
        exists: true,
        targetType,
        targetId,
        title: post.title,
        subtitle: community ? community.name : post.communityId,
        body: post.content,
        status: post.isPinned ? "pinned" : "published",
        imageUrl: await resolvePreviewImageUrl(post.imageUrls[0] ?? null),
        ownerId: post.authorId,
        ownerName: author?.displayName,
        ownerUsername: author?.username,
        ownerFaculty: author?.faculty,
        ownerModerationStatus: author?.moderationStatus ?? "active",
        metaPairs: [
          { label: "Likes", value: String(post.likeCount) },
          { label: "Comments", value: String(post.commentCount) },
          { label: "Photos", value: String(post.imageUrls.length) },
        ],
        ...(community
          ? { deepLink: `/communities/${encodeURIComponent(community.slug)}` }
          : {}),
      };
      return jsonNoStore({
        success: true,
        data: preview,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    if (targetType === "connect_listing") {
      const { data } = await admin
        .from("connect_listings")
        .select("*")
        .eq("id", targetId)
        .maybeSingle<ConnectListingRow>();
      if (!data) {
        return jsonNoStore({
          success: true,
          data: notFoundPreview(),
          meta: { timestamp: new Date().toISOString() },
        });
      }
      const listing = mapConnectListingRowToDomain(data);
      const { data: authorRow } = await admin
        .from("profiles")
        .select("*")
        .eq("id", listing.authorId)
        .maybeSingle<ProfileRow>();
      const author = authorRow ? mapProfileRowToUserProfile(authorRow) : null;

      const preview: ReportTargetPreview = {
        exists: true,
        targetType,
        targetId,
        title: listing.title,
        subtitle: `${listing.category} · ${listing.workMode}`,
        body: listing.description,
        status: listing.status,
        ownerId: listing.authorId,
        ownerName: author?.displayName,
        ownerUsername: author?.username,
        ownerFaculty: author?.faculty,
        ownerModerationStatus: author?.moderationStatus ?? "active",
        metaPairs: [
          { label: "Mode", value: listing.mode },
          {
            label: "Slots",
            value: `${listing.filledSlots} / ${listing.maxSlots}`,
          },
          ...(listing.location
            ? [{ label: "Location", value: listing.location }]
            : []),
        ],
        deepLink: `/connect?listing=${encodeURIComponent(listing.id)}`,
      };
      return jsonNoStore({
        success: true,
        data: preview,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    if (targetType === "gallery_item") {
      const { data } = await admin
        .from("gallery_items")
        .select("*")
        .eq("id", targetId)
        .maybeSingle<GalleryItemRow>();
      if (!data) {
        return jsonNoStore({
          success: true,
          data: notFoundPreview(),
          meta: { timestamp: new Date().toISOString() },
        });
      }
      const item = mapGalleryItemRowToDomain(data);
      const { data: ownerRow } = await admin
        .from("profiles")
        .select("*")
        .eq("id", item.userId)
        .maybeSingle<ProfileRow>();
      const owner = ownerRow ? mapProfileRowToUserProfile(ownerRow) : null;

      const preview: ReportTargetPreview = {
        exists: true,
        targetType,
        targetId,
        title: item.caption || item.id,
        subtitle: owner ? `@${owner.username} · ${owner.faculty}` : item.userId,
        body: item.tags.length > 0 ? `#${item.tags.join(" #")}` : undefined,
        status: "cloud_storage",
        imageUrl: await resolvePreviewImageUrl(item.imageUrl),
        ownerId: item.userId,
        ownerName: owner?.displayName,
        ownerUsername: owner?.username,
        ownerFaculty: owner?.faculty,
        ownerModerationStatus: owner?.moderationStatus ?? "active",
        metaPairs: [
          { label: "Tags", value: String(item.tags.length) },
          { label: "Created", value: item.createdAt.slice(0, 10) },
        ],
        ...(owner
          ? { deepLink: `/profile/${encodeURIComponent(owner.username)}` }
          : {}),
      };
      return jsonNoStore({
        success: true,
        data: preview,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    // conversation preview (including signed URL for private chat-media attachments!)
    const { data: convRow } = await admin
      .from("conversations")
      .select("*")
      .eq("id", targetId)
      .maybeSingle<ConversationRow>();
    if (!convRow) {
      return jsonNoStore({
        success: true,
        data: notFoundPreview(),
        meta: { timestamp: new Date().toISOString() },
      });
    }
    const conv = mapConversationRowToDomain(convRow);
    const [msgsRes, participantsRes] = await Promise.all([
      admin
        .from("messages")
        .select("*")
        .eq("conversation_id", conv.id)
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<MessageRow[]>(),
      conv.participantIds.length > 0
        ? admin
            .from("profiles")
            .select("*")
            .in("id", conv.participantIds)
            .returns<ProfileRow[]>()
        : Promise.resolve({ data: [] as ProfileRow[] }),
    ]);

    const convMsgs = (msgsRes.data ?? []).map(mapMessageRowToDomain);
    const participants = (participantsRes.data ?? []).map(
      mapProfileRowToUserProfile,
    );
    const latestMsg = convMsgs[0];
    const latestPhotoMsg = convMsgs.find((m) => Boolean(m.imageUrl));
    const latestSender = latestMsg
      ? participants.find((p) => p.id === latestMsg.senderId)
      : participants[0];

    const signedPhotoUrl = await resolvePreviewImageUrl(
      latestPhotoMsg?.imageUrl ?? null,
    );

    const preview: ReportTargetPreview = {
      exists: true,
      targetType,
      targetId,
      title: conv.title || participants.map((p) => p.displayName).join(" & "),
      subtitle: `${conv.type} · ${conv.participantIds.length} participants`,
      body: latestMsg
        ? `Latest: "${latestMsg.content || "[Photo attachment]"}"`
        : undefined,
      status: conv.type,
      ...(signedPhotoUrl ? { imageUrl: signedPhotoUrl } : {}),
      ownerId: latestSender?.id,
      ownerName: latestSender?.displayName,
      ownerUsername: latestSender?.username,
      ownerFaculty: latestSender?.faculty,
      ownerModerationStatus: latestSender?.moderationStatus ?? "active",
      metaPairs: [
        { label: "Messages", value: String(convMsgs.length) },
        { label: "Participants", value: String(conv.participantIds.length) },
      ],
      deepLink: `/messages?conversation=${encodeURIComponent(conv.id)}`,
    };
    return jsonNoStore({
      success: true,
      data: preview,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_PREVIEW_ERROR",
      "Could not resolve target content preview.",
      error,
      500,
    );
  }
}
