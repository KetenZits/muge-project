import { deleteImageBlob, isBlobDbUri } from "@/lib/db/media-store";
import { sanitizeSocialLinks } from "@/lib/security/url-sanitizer";
import { getV7Db } from "@/lib/db/v7-db";
import { DEFAULT_DEMO_USER_ID, getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import {
  addGalleryCommentSchema,
  addGalleryItemSchema,
  patchProfileSchema,
  updateGalleryItemSchema,
  updateProfileSchema,
} from "@/lib/validation";
import type {
  AddGalleryItemInput,
  IUserService,
  UpdateGalleryItemInput,
  UpdateProfileInput,
  UserSearchFilters,
} from "@/services/contracts";
import type {
  ApiResponse,
  EntityId,
  FollowCounts,
  FollowListResult,
  GalleryComment,
  GalleryCommentRecord,
  GalleryInteractionSummary,
  GalleryItem,
  GalleryLike,
  GalleryPhotoInteractions,
  PaginatedResult,
  PaginationParams,
  UserFollow,
  UserProfile,
} from "@/types";
import { recordAuditLogSafe } from "./audit-writer";
import {
  fail,
  generateId,
  handleServiceError,
  matchesAnyText,
  matchesText,
  ok,
  paginate,
  zodFail,
} from "./helpers";

function computeRelevanceScore(
  candidate: UserProfile,
  viewer: UserProfile | null,
): number {
  if (!viewer) return 0;
  let score = 0;
  const viewerInterests = new Set(
    viewer.interests.map((item) => item.toLocaleLowerCase()),
  );
  const viewerSkills = new Set(
    viewer.skills.map((item) => item.toLocaleLowerCase()),
  );
  const viewerOpenTo = new Set(viewer.openTo);

  for (const interest of candidate.interests) {
    if (viewerInterests.has(interest.toLocaleLowerCase())) score += 3;
  }
  for (const skill of candidate.skills) {
    if (viewerSkills.has(skill.toLocaleLowerCase())) score += 2;
  }
  for (const open of candidate.openTo) {
    if (viewerOpenTo.has(open)) score += 1;
  }
  if (candidate.faculty !== viewer.faculty) {
    // Light boost for cross-faculty discovery, aligned with Mahidol survey goals
    score += 1;
  }
  return score;
}

export class LocalUserService implements IUserService {
  async getCurrentUser(): Promise<ApiResponse<UserProfile | null>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const activeId = getActiveDemoUserId();
      const user =
        (await db.users.get(activeId)) ??
        (await db.users.get(DEFAULT_DEMO_USER_ID)) ??
        null;
      return ok(user);
    } catch (error) {
      return handleServiceError(error, "Could not load the current user profile.");
    }
  }

  async getByUsername(
    username: string,
  ): Promise<ApiResponse<UserProfile | null>> {
    try {
      await ensureSeeded();
      const normalized = username.trim().replace(/^@/, "").toLocaleLowerCase();
      if (!normalized) return ok(null);

      const db = getV7Db();
      const exact = await db.users.where("username").equals(normalized).first();
      if (exact) return ok(exact);

      const all = await db.users.toArray();
      const found =
        all.find((u) => u.username.toLocaleLowerCase() === normalized) ?? null;
      return ok(found);
    } catch (error) {
      return handleServiceError(error, "Could not load this student profile.");
    }
  }

  async getByIds(ids: EntityId[]): Promise<ApiResponse<UserProfile[]>> {
    try {
      await ensureSeeded();
      const uniqueIds = [...new Set(ids.filter(Boolean))];
      if (uniqueIds.length === 0) return ok([]);

      const db = getV7Db();
      const rows = await db.users.where("id").anyOf(uniqueIds).toArray();
      const byId = new Map(rows.map((u) => [u.id, u]));
      const ordered = uniqueIds
        .map((id) => byId.get(id))
        .filter((u): u is UserProfile => u !== undefined);
      return ok(ordered);
    } catch (error) {
      return handleServiceError(error, "Could not load student profiles.");
    }
  }

  async searchUsers(
    filters?: UserSearchFilters,
  ): Promise<ApiResponse<PaginatedResult<UserProfile>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const [allUsers, viewer] = await Promise.all([
        db.users.toArray(),
        db.users.get(getActiveDemoUserId()),
      ]);

      const query = filters?.query?.trim() ?? "";
      const faculty = filters?.faculty?.trim() ?? "";
      const major = filters?.major?.trim() ?? "";
      const interest = filters?.interest?.trim() ?? "";
      const skill = filters?.skill?.trim() ?? "";
      const openTo = filters?.openTo;
      const year = filters?.year;

      const filtered = allUsers.filter((user) => {
        if (
          query &&
          !matchesAnyText(
            [
              user.displayName,
              user.username,
              user.bio,
              user.faculty,
              user.major,
              ...user.interests,
              ...user.skills,
            ],
            query,
          )
        ) {
          return false;
        }
        if (faculty && faculty !== "all" && !matchesText(user.faculty, faculty)) {
          return false;
        }
        if (major && !matchesText(user.major, major)) {
          return false;
        }
        if (typeof year === "number" && user.year !== year) {
          return false;
        }
        if (
          interest &&
          !user.interests.some((item) => matchesText(item, interest))
        ) {
          return false;
        }
        if (skill && !user.skills.some((item) => matchesText(item, skill))) {
          return false;
        }
        if (openTo && !user.openTo.includes(openTo)) {
          return false;
        }
        return true;
      });

      const sortBy = filters?.sortBy ?? "relevance";
      const sorted = [...filtered].sort((a, b) => {
        if (sortBy === "name_asc") {
          return a.displayName.localeCompare(b.displayName);
        }
        if (sortBy === "newest") {
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        const diff =
          computeRelevanceScore(b, viewer ?? null) -
          computeRelevanceScore(a, viewer ?? null);
        return diff !== 0 ? diff : a.displayName.localeCompare(b.displayName);
      });

      return ok(paginate(sorted, filters));
    } catch (error) {
      return handleServiceError(error, "Could not search students.");
    }
  }

  async updateProfile(
    input: UpdateProfileInput,
  ): Promise<ApiResponse<UserProfile>> {
    try {
      await ensureSeeded();

      const parsedPatch = patchProfileSchema.safeParse(input);
      if (!parsedPatch.success) {
        return zodFail(parsedPatch.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();

      let updatedProfile: UserProfile | null = null;
      let previousAvatarToDelete: string | null = null;
      let validationFailure: ApiResponse<UserProfile> | null = null;

      await db.transaction("rw", db.users, async () => {
        const existing = await db.users.get(userId);
        if (!existing) {
          return;
        }

        const mergedEditable = {
          displayName: parsedPatch.data.displayName ?? existing.displayName,
          bio: parsedPatch.data.bio ?? existing.bio,
          faculty: parsedPatch.data.faculty ?? existing.faculty,
          major: parsedPatch.data.major ?? existing.major,
          year: parsedPatch.data.year ?? existing.year,
          avatarUrl:
            parsedPatch.data.avatarUrl !== undefined
              ? parsedPatch.data.avatarUrl
              : existing.avatarUrl,
          interests: parsedPatch.data.interests ?? existing.interests,
          skills: parsedPatch.data.skills ?? existing.skills,
          openTo: parsedPatch.data.openTo ?? existing.openTo,
          socialLinks:
            parsedPatch.data.socialLinks !== undefined
              ? { ...existing.socialLinks, ...parsedPatch.data.socialLinks }
              : existing.socialLinks,
          preferredLocale:
            parsedPatch.data.preferredLocale ?? existing.preferredLocale,
          showFollowLists:
            parsedPatch.data.showFollowLists !== undefined
              ? parsedPatch.data.showFollowLists
              : (existing.showFollowLists ?? true),
        };

        const fullCheck = updateProfileSchema.safeParse(mergedEditable);
        if (!fullCheck.success) {
          validationFailure = zodFail(fullCheck.error);
          return;
        }

        const { onboarded: _onboarded, ...cleanProfileData } = fullCheck.data;
        void _onboarded;

        const nextAvatarUrl =
          cleanProfileData.avatarUrl !== undefined
            ? cleanProfileData.avatarUrl
            : existing.avatarUrl;
        if (
          existing.avatarUrl &&
          existing.avatarUrl !== nextAvatarUrl &&
          isBlobDbUri(existing.avatarUrl)
        ) {
          previousAvatarToDelete = existing.avatarUrl;
        }

        const next: UserProfile = {
          ...existing,
          ...cleanProfileData,
          avatarUrl: nextAvatarUrl,
          socialLinks: sanitizeSocialLinks(
            cleanProfileData.socialLinks ?? existing.socialLinks,
          ),
          showFollowLists:
            cleanProfileData.showFollowLists ?? existing.showFollowLists ?? true,
          updatedAt: new Date().toISOString(),
        };

        await db.users.put(next);
        updatedProfile = next;
      });

      if (validationFailure) return validationFailure;
      if (!updatedProfile) {
        return fail("NOT_FOUND", "Current user profile could not be found.");
      }
      if (previousAvatarToDelete) {
        void deleteImageBlob(previousAvatarToDelete);
      }
      const finalProfile: UserProfile = updatedProfile;
      recordAuditLogSafe({
        category: "profile",
        action: "profile.update",
        severity: "info",
        actorId: userId,
        actorName: finalProfile.displayName,
        actorFaculty: finalProfile.faculty,
        targetType: "user",
        targetId: finalProfile.id,
        targetLabel: finalProfile.displayName,
        metadata: {
          updatedFields: Object.keys(parsedPatch.data),
        },
      });
      return ok(finalProfile);
    } catch (error) {
      return handleServiceError(error, "Could not update your profile.");
    }
  }

  async getGallery(
    userId: EntityId,
    pagination?: PaginationParams,
  ): Promise<ApiResponse<PaginatedResult<GalleryItem>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const rows = await db.galleryItems
        .where("userId")
        .equals(userId)
        .toArray();

      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return ok(paginate(rows, pagination));
    } catch (error) {
      return handleServiceError(error, "Could not load gallery items.");
    }
  }

  async addGalleryItem(
    input: AddGalleryItemInput,
  ): Promise<ApiResponse<GalleryItem>> {
    try {
      await ensureSeeded();

      const parsed = addGalleryItemSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const nowIso = new Date().toISOString();
      const item: GalleryItem = {
        id: generateId("gal"),
        userId: getActiveDemoUserId(),
        imageUrl: parsed.data.imageUrl,
        caption: parsed.data.caption,
        tags: parsed.data.tags,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.galleryItems.put(item);
      recordAuditLogSafe({
        category: "media",
        action: "profile.gallery.add",
        severity: "info",
        actorId: item.userId,
        targetType: "gallery_item",
        targetId: item.id,
        targetLabel: item.caption || item.id,
        metadata: {
          tagsCount: item.tags.length,
          isBlob: isBlobDbUri(item.imageUrl),
        },
      });
      return ok(item);
    } catch (error) {
      return handleServiceError(error, "Could not add gallery photo.");
    }
  }

  async updateGalleryItem(
    itemId: EntityId,
    input: UpdateGalleryItemInput,
  ): Promise<ApiResponse<GalleryItem>> {
    try {
      await ensureSeeded();

      const parsed = updateGalleryItemSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const existing = await db.galleryItems.get(itemId);
      if (!existing) {
        return fail("NOT_FOUND", "Gallery item not found.");
      }
      if (existing.userId !== userId) {
        return fail(
          "FORBIDDEN",
          "You can only edit your own gallery photos.",
        );
      }

      const nextImageUrl = parsed.data.imageUrl ?? existing.imageUrl;
      const previousToDelete =
        existing.imageUrl !== nextImageUrl && isBlobDbUri(existing.imageUrl)
          ? existing.imageUrl
          : null;

      const updated: GalleryItem = {
        ...existing,
        imageUrl: nextImageUrl,
        caption: parsed.data.caption,
        tags: parsed.data.tags,
        updatedAt: new Date().toISOString(),
      };

      await db.galleryItems.put(updated);
      if (previousToDelete) {
        await deleteImageBlob(previousToDelete);
      }

      recordAuditLogSafe({
        category: "media",
        action: "profile.gallery.update",
        severity: "info",
        actorId: userId,
        targetType: "gallery_item",
        targetId: updated.id,
        targetLabel: updated.caption || updated.id,
        metadata: { tagsCount: updated.tags.length },
      });

      return ok(updated);
    } catch (error) {
      return handleServiceError(error, "Could not update gallery photo.");
    }
  }

  async deleteGalleryItem(
    itemId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const existing = await db.galleryItems.get(itemId);
      if (!existing) {
        return fail("NOT_FOUND", "Gallery item not found.");
      }
      if (existing.userId !== userId) {
        return fail("FORBIDDEN", "You can only delete your own gallery photos.");
      }

      await db.transaction(
        "rw",
        [db.galleryItems, db.galleryLikes, db.galleryComments],
        async () => {
          await db.galleryItems.delete(itemId);
          await db.galleryLikes.where("photoId").equals(itemId).delete();
          await db.galleryComments.where("photoId").equals(itemId).delete();
        },
      );
      if (isBlobDbUri(existing.imageUrl)) {
        await deleteImageBlob(existing.imageUrl);
      }
      recordAuditLogSafe({
        category: "media",
        action: "profile.gallery.delete",
        severity: "info",
        actorId: userId,
        targetType: "gallery_item",
        targetId: itemId,
        targetLabel: existing.caption || itemId,
      });
      return ok({ id: itemId });
    } catch (error) {
      return handleServiceError(error, "Could not delete gallery photo.");
    }
  }

  async followUser(
    targetUserId: EntityId,
  ): Promise<ApiResponse<{ following: true }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const followerId = getActiveDemoUserId();

      if (!targetUserId || targetUserId === followerId) {
        return fail("INVALID_INPUT", "You cannot follow yourself.");
      }

      const target = await db.users.get(targetUserId);
      if (!target) {
        return fail("NOT_FOUND", "Student profile not found.");
      }

      const existing = await db.userFollows
        .where("[followerId+followingId]")
        .equals([followerId, targetUserId])
        .first();

      if (!existing) {
        const record: UserFollow = {
          id: `uf_${followerId}_${targetUserId}`,
          followerId,
          followingId: targetUserId,
          createdAt: new Date().toISOString(),
        };
        await db.userFollows.put(record);
        recordAuditLogSafe({
          category: "profile",
          action: "profile.follow",
          severity: "info",
          actorId: followerId,
          targetType: "user",
          targetId: targetUserId,
          targetLabel: target.displayName,
        });
      }

      return ok({ following: true });
    } catch (error) {
      return handleServiceError(error, "Could not follow this student.");
    }
  }

  async unfollowUser(
    targetUserId: EntityId,
  ): Promise<ApiResponse<{ following: false }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const followerId = getActiveDemoUserId();

      if (!targetUserId || targetUserId === followerId) {
        return ok({ following: false });
      }

      const existing = await db.userFollows
        .where("[followerId+followingId]")
        .equals([followerId, targetUserId])
        .first();

      if (existing) {
        await db.userFollows.delete(existing.id);
        const target = await db.users.get(targetUserId);
        recordAuditLogSafe({
          category: "profile",
          action: "profile.unfollow",
          severity: "info",
          actorId: followerId,
          targetType: "user",
          targetId: targetUserId,
          targetLabel: target?.displayName ?? targetUserId,
        });
      }

      return ok({ following: false });
    } catch (error) {
      return handleServiceError(error, "Could not unfollow this student.");
    }
  }

  async isFollowing(targetUserId: EntityId): Promise<ApiResponse<boolean>> {
    try {
      await ensureSeeded();
      const followerId = getActiveDemoUserId();
      if (!targetUserId || targetUserId === followerId) {
        return ok(false);
      }

      const db = getV7Db();
      const existing = await db.userFollows
        .where("[followerId+followingId]")
        .equals([followerId, targetUserId])
        .first();

      return ok(Boolean(existing));
    } catch (error) {
      return handleServiceError(error, "Could not check follow status.");
    }
  }

  async getFollowCounts(userId: EntityId): Promise<ApiResponse<FollowCounts>> {
    try {
      await ensureSeeded();
      if (!userId) {
        return ok({ followersCount: 0, followingCount: 0 });
      }

      const db = getV7Db();
      const [followersCount, followingCount] = await Promise.all([
        db.userFollows.where("followingId").equals(userId).count(),
        db.userFollows.where("followerId").equals(userId).count(),
      ]);

      return ok({ followersCount, followingCount });
    } catch (error) {
      return handleServiceError(error, "Could not load follow counts.");
    }
  }

  async getFollowers(userId: EntityId): Promise<ApiResponse<FollowListResult>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const viewerId = getActiveDemoUserId();
      const target = await db.users.get(userId);
      if (!target) {
        return ok({ isPrivate: false, items: [], total: 0 });
      }

      if (target.showFollowLists === false && viewerId !== userId) {
        return ok({ isPrivate: true, items: [], total: 0 });
      }

      const rows = await db.userFollows
        .where("followingId")
        .equals(userId)
        .toArray();
      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const ids = rows.map((row) => row.followerId);
      const usersRes = await this.getByIds(ids);
      if (!usersRes.success) return usersRes;

      return ok({
        isPrivate: false,
        items: usersRes.data,
        total: usersRes.data.length,
      });
    } catch (error) {
      return handleServiceError(error, "Could not load followers list.");
    }
  }

  async getFollowing(userId: EntityId): Promise<ApiResponse<FollowListResult>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const viewerId = getActiveDemoUserId();
      const target = await db.users.get(userId);
      if (!target) {
        return ok({ isPrivate: false, items: [], total: 0 });
      }

      if (target.showFollowLists === false && viewerId !== userId) {
        return ok({ isPrivate: true, items: [], total: 0 });
      }

      const rows = await db.userFollows
        .where("followerId")
        .equals(userId)
        .toArray();
      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      const ids = rows.map((row) => row.followingId);
      const usersRes = await this.getByIds(ids);
      if (!usersRes.success) return usersRes;

      return ok({
        isPrivate: false,
        items: usersRes.data,
        total: usersRes.data.length,
      });
    } catch (error) {
      return handleServiceError(error, "Could not load following list.");
    }
  }

  async getFollowingIds(userId: EntityId): Promise<ApiResponse<EntityId[]>> {
    try {
      await ensureSeeded();
      if (!userId) return ok([]);

      const db = getV7Db();
      const viewerId = getActiveDemoUserId();
      if (viewerId !== userId) {
        const target = await db.users.get(userId);
        if (target?.showFollowLists === false) {
          return ok([]);
        }
      }

      const rows = await db.userFollows
        .where("followerId")
        .equals(userId)
        .toArray();
      return ok(rows.map((row) => row.followingId));
    } catch (error) {
      return handleServiceError(error, "Could not load following IDs.");
    }
  }

  async getGalleryInteractionCounts(
    photoIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, GalleryInteractionSummary>>> {
    try {
      await ensureSeeded();
      const uniqueIds = [...new Set(photoIds.filter(Boolean))];
      const result: Record<EntityId, GalleryInteractionSummary> = {};
      if (uniqueIds.length === 0) return ok(result);

      const db = getV7Db();
      const viewerId = getActiveDemoUserId();

      const [likes, comments] = await Promise.all([
        db.galleryLikes.where("photoId").anyOf(uniqueIds).toArray(),
        db.galleryComments.where("photoId").anyOf(uniqueIds).toArray(),
      ]);

      for (const id of uniqueIds) {
        result[id] = {
          photoId: id,
          likeCount: 0,
          commentCount: 0,
          isLikedByMe: false,
        };
      }

      for (const like of likes) {
        const entry = result[like.photoId];
        if (!entry) continue;
        entry.likeCount += 1;
        if (like.userId === viewerId) {
          entry.isLikedByMe = true;
        }
      }

      for (const comment of comments) {
        const entry = result[comment.photoId];
        if (!entry) continue;
        entry.commentCount += 1;
      }

      return ok(result);
    } catch (error) {
      return handleServiceError(
        error,
        "Could not load gallery interaction counts.",
      );
    }
  }

  async toggleGalleryLike(
    photoId: EntityId,
  ): Promise<ApiResponse<{ liked: boolean; likeCount: number }>> {
    try {
      await ensureSeeded();
      if (!photoId) {
        return fail("INVALID_INPUT", "Photo ID is required.");
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const photo = await db.galleryItems.get(photoId);
      if (!photo) {
        return fail("NOT_FOUND", "Gallery photo not found.");
      }

      const existing = await db.galleryLikes
        .where("[photoId+userId]")
        .equals([photoId, userId])
        .first();

      let liked: boolean;
      if (existing) {
        await db.galleryLikes.delete(existing.id);
        liked = false;
      } else {
        const record: GalleryLike = {
          id: `gl_${photoId}_${userId}`,
          photoId,
          userId,
          createdAt: new Date().toISOString(),
        };
        await db.galleryLikes.put(record);
        liked = true;
      }

      const likeCount = await db.galleryLikes
        .where("photoId")
        .equals(photoId)
        .count();

      recordAuditLogSafe({
        category: "media",
        action: liked ? "profile.gallery.like" : "profile.gallery.unlike",
        severity: "info",
        actorId: userId,
        targetType: "gallery_item",
        targetId: photoId,
        targetLabel: photo.caption || photoId,
        metadata: { likeCount },
      });

      return ok({ liked, likeCount });
    } catch (error) {
      return handleServiceError(error, "Could not update photo like.");
    }
  }

  async getGalleryPhotoInteractions(
    photoId: EntityId,
    options?: { limit?: number; offset?: number },
  ): Promise<ApiResponse<GalleryPhotoInteractions>> {
    try {
      await ensureSeeded();
      const limit = Math.max(1, Math.min(50, options?.limit ?? 20));
      const offset = Math.max(0, options?.offset ?? 0);

      const db = getV7Db();
      const viewerId = getActiveDemoUserId();

      const [likes, rawComments] = await Promise.all([
        db.galleryLikes.where("photoId").equals(photoId).toArray(),
        db.galleryComments.where("photoId").equals(photoId).toArray(),
      ]);

      rawComments.sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
      );

      const pageSlice = rawComments.slice(offset, offset + limit);
      const authorIds = [...new Set(pageSlice.map((c) => c.userId))];
      const authorsRes = await this.getByIds(authorIds);
      const authorById = new Map<EntityId, UserProfile>();
      if (authorsRes.success) {
        for (const u of authorsRes.data) {
          authorById.set(u.id, u);
        }
      }

      const comments: GalleryComment[] = pageSlice.map((row) => {
        const author = authorById.get(row.userId);
        return {
          ...row,
          author: author
            ? {
                id: author.id,
                username: author.username,
                displayName: author.displayName,
                avatarUrl: author.avatarUrl,
                faculty: author.faculty,
                year: author.year,
              }
            : null,
        };
      });

      const nextOffset = offset + comments.length;
      return ok({
        photoId,
        likeCount: likes.length,
        commentCount: rawComments.length,
        isLikedByMe: likes.some((l) => l.userId === viewerId),
        comments,
        hasMoreComments: nextOffset < rawComments.length,
        nextOffset,
      });
    } catch (error) {
      return handleServiceError(
        error,
        "Could not load photo likes and comments.",
      );
    }
  }

  async addGalleryComment(
    photoId: EntityId,
    content: string,
  ): Promise<ApiResponse<{ comment: GalleryComment; commentCount: number }>> {
    try {
      await ensureSeeded();
      const parsed = addGalleryCommentSchema.safeParse({ content });
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const [photo, author] = await Promise.all([
        db.galleryItems.get(photoId),
        db.users.get(userId),
      ]);

      if (!photo) {
        return fail("NOT_FOUND", "Gallery photo not found.");
      }

      const record: GalleryCommentRecord = {
        id: generateId("gc"),
        photoId,
        userId,
        content: parsed.data.content,
        createdAt: new Date().toISOString(),
      };
      await db.galleryComments.put(record);

      const commentCount = await db.galleryComments
        .where("photoId")
        .equals(photoId)
        .count();

      const hydrated: GalleryComment = {
        ...record,
        author: author
          ? {
              id: author.id,
              username: author.username,
              displayName: author.displayName,
              avatarUrl: author.avatarUrl,
              faculty: author.faculty,
              year: author.year,
            }
          : null,
      };

      recordAuditLogSafe({
        category: "media",
        action: "profile.gallery.comment.add",
        severity: "info",
        actorId: userId,
        actorName: author?.displayName,
        actorFaculty: author?.faculty,
        targetType: "gallery_item",
        targetId: photoId,
        targetLabel: photo.caption || photoId,
        metadata: { commentId: record.id, commentCount },
      });

      return ok({ comment: hydrated, commentCount });
    } catch (error) {
      return handleServiceError(error, "Could not post comment.");
    }
  }

  async deleteGalleryComment(
    commentId: EntityId,
  ): Promise<
    ApiResponse<{ id: EntityId; photoId: EntityId; commentCount: number }>
  > {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const existing = await db.galleryComments.get(commentId);
      if (!existing) {
        return fail("NOT_FOUND", "Comment not found.");
      }

      const photo = await db.galleryItems.get(existing.photoId);
      const isCommentAuthor = existing.userId === userId;
      const isPhotoOwner = Boolean(photo && photo.userId === userId);

      if (!isCommentAuthor && !isPhotoOwner) {
        return fail(
          "FORBIDDEN",
          "You can only delete your own comments or comments on your photos.",
        );
      }

      await db.galleryComments.delete(commentId);
      const commentCount = await db.galleryComments
        .where("photoId")
        .equals(existing.photoId)
        .count();

      recordAuditLogSafe({
        category: "media",
        action: "profile.gallery.comment.delete",
        severity: "info",
        actorId: userId,
        targetType: "gallery_item",
        targetId: existing.photoId,
        targetLabel: photo?.caption || existing.photoId,
        metadata: { commentId, commentCount },
      });

      return ok({
        id: commentId,
        photoId: existing.photoId,
        commentCount,
      });
    } catch (error) {
      return handleServiceError(error, "Could not delete comment.");
    }
  }
}
