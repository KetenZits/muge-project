import { deleteImageBlob, isBlobDbUri } from "@/lib/db/media-store";
import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import {
  createCommunityPostSchema,
  createCommunitySchema,
  updateCommunityPostSchema,
  updateCommunitySchema,
} from "@/lib/validation";
import type {
  CommunityListFilters,
  CommunityMemberListFilters,
  CommunityPostListFilters,
  CreateCommunityInput,
  CreateCommunityPostInput,
  ICommunityService,
  ToggleCommunityJoinResult,
  UpdateCommunityInput,
  UpdateCommunityPostInput,
} from "@/services/contracts";
import type {
  ApiResponse,
  Community,
  CommunityMember,
  CommunityPost,
  EntityId,
  PaginatedResult,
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

function slugifyCommunityName(name: string): string {
  const ascii = name
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return ascii.length >= 3 ? ascii : `mu-group-${Date.now().toString(36).slice(-5)}`;
}

export class LocalCommunityService implements ICommunityService {
  async listCommunities(
    filters?: CommunityListFilters,
  ): Promise<ApiResponse<PaginatedResult<Community>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const all = await db.communities.toArray();

      let memberCommunityIds: Set<EntityId> | null = null;
      if (filters?.memberId) {
        const memberships = await db.communityMembers
          .where("userId")
          .equals(filters.memberId)
          .toArray();
        memberCommunityIds = new Set(memberships.map((m) => m.communityId));
      }

      const search = filters?.search?.trim() ?? "";
      const tag = filters?.tag?.trim() ?? "";

      const filtered = all.filter((community) => {
        if (memberCommunityIds && !memberCommunityIds.has(community.id)) {
          return false;
        }
        if (filters?.category && community.category !== filters.category) {
          return false;
        }
        if (tag && !community.tags.some((t) => matchesText(t, tag))) {
          return false;
        }
        if (
          search &&
          !matchesAnyText(
            [
              community.name,
              community.description,
              community.slug,
              ...community.tags,
            ],
            search,
          )
        ) {
          return false;
        }
        return true;
      });

      const sortBy = filters?.sortBy ?? "popular";
      const sorted = [...filtered].sort((a, b) => {
        if (sortBy === "name_asc") {
          return a.name.localeCompare(b.name);
        }
        if (sortBy === "newest") {
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        return b.memberCount - a.memberCount || a.name.localeCompare(b.name);
      });

      return ok(paginate(sorted, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load communities.");
    }
  }

  async getBySlug(slug: string): Promise<ApiResponse<Community | null>> {
    try {
      await ensureSeeded();
      const normalized = slug.trim().toLocaleLowerCase();
      if (!normalized) return ok(null);

      const db = getV7Db();
      const found =
        (await db.communities.where("slug").equals(normalized).first()) ?? null;
      return ok(found);
    } catch (error) {
      return handleServiceError(error, "Could not load this community.");
    }
  }

  async createCommunity(
    input: CreateCommunityInput,
  ): Promise<ApiResponse<Community>> {
    try {
      await ensureSeeded();

      const parsed = createCommunitySchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();
      const communityId = generateId("comm");

      const baseSlug = slugifyCommunityName(parsed.data.name);
      let slug = baseSlug;
      let attempt = 0;
      while (await db.communities.where("slug").equals(slug).first()) {
        attempt += 1;
        slug = `${baseSlug}-${attempt + 1}`;
      }

      const community: Community = {
        id: communityId,
        slug,
        name: parsed.data.name,
        description: parsed.data.description,
        category: parsed.data.category,
        coverImageUrl: parsed.data.coverImageUrl ?? null,
        memberCount: 1,
        tags: parsed.data.tags,
        createdBy: userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const ownerMembership: CommunityMember = {
        id: generateId("cm"),
        communityId,
        userId,
        role: "moderator",
        joinedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.transaction(
        "rw",
        [db.communities, db.communityMembers],
        async () => {
          await db.communities.put(community);
          await db.communityMembers.put(ownerMembership);
        },
      );

      recordAuditLogSafe({
        category: "community",
        action: "community.create",
        severity: "info",
        actorId: userId,
        targetType: "community",
        targetId: community.id,
        targetLabel: community.name,
        metadata: { category: community.category, slug: community.slug },
      });

      return ok(community);
    } catch (error) {
      return handleServiceError(error, "Could not create this community.");
    }
  }

  async updateCommunity(
    communityId: EntityId,
    input: UpdateCommunityInput,
  ): Promise<ApiResponse<Community>> {
    try {
      await ensureSeeded();

      const parsed = updateCommunitySchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let updated: Community | null = null;
      let previousCoverToDelete: string | null = null;
      let failure: ApiResponse<Community> | null = null;

      await db.transaction("rw", db.communities, async () => {
        const existing = await db.communities.get(communityId);
        if (!existing) {
          failure = fail("NOT_FOUND", "Community not found.");
          return;
        }
        if (existing.createdBy !== userId) {
          failure = fail(
            "FORBIDDEN",
            "Only the community creator can edit this community.",
          );
          return;
        }

        const nextCover = parsed.data.coverImageUrl ?? null;
        if (
          existing.coverImageUrl &&
          existing.coverImageUrl !== nextCover &&
          isBlobDbUri(existing.coverImageUrl)
        ) {
          previousCoverToDelete = existing.coverImageUrl;
        }

        const nextCommunity: Community = {
          ...existing,
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          coverImageUrl: nextCover,
          tags: parsed.data.tags,
          updatedAt: nowIso,
        };

        await db.communities.put(nextCommunity);
        updated = nextCommunity;
      });

      if (failure) return failure;
      if (!updated) {
        return fail("UNKNOWN_ERROR", "Could not update this community.");
      }

      if (previousCoverToDelete) {
        await deleteImageBlob(previousCoverToDelete);
      }

      const finalCommunity: Community = updated;
      recordAuditLogSafe({
        category: "community",
        action: "community.update",
        severity: "info",
        actorId: userId,
        targetType: "community",
        targetId: finalCommunity.id,
        targetLabel: finalCommunity.name,
        metadata: { category: finalCommunity.category },
      });

      return ok(finalCommunity);
    } catch (error) {
      return handleServiceError(error, "Could not update this community.");
    }
  }

  async deleteCommunity(
    communityId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let deletedName = communityId;
      const blobsToDelete: string[] = [];
      let failure: ApiResponse<{ id: EntityId }> | null = null;

      await db.transaction(
        "rw",
        [db.communities, db.communityMembers, db.communityPosts, db.events],
        async () => {
          const existing = await db.communities.get(communityId);
          if (!existing) {
            failure = fail("NOT_FOUND", "Community not found.");
            return;
          }
          if (existing.createdBy !== userId) {
            failure = fail(
              "FORBIDDEN",
              "Only the community creator can delete this community.",
            );
            return;
          }

          deletedName = existing.name;
          if (existing.coverImageUrl && isBlobDbUri(existing.coverImageUrl)) {
            blobsToDelete.push(existing.coverImageUrl);
          }

          const posts = await db.communityPosts
            .where("communityId")
            .equals(communityId)
            .toArray();
          for (const post of posts) {
            for (const uri of post.imageUrls) {
              if (isBlobDbUri(uri)) blobsToDelete.push(uri);
            }
          }

          await db.communityPosts
            .where("communityId")
            .equals(communityId)
            .delete();
          await db.communityMembers
            .where("communityId")
            .equals(communityId)
            .delete();

          // Mirror PostgreSQL `events.community_id ON DELETE SET NULL`
          const linkedEvents = await db.events
            .where("communityId")
            .equals(communityId)
            .toArray();
          for (const ev of linkedEvents) {
            await db.events.update(ev.id, {
              communityId: undefined,
              updatedAt: nowIso,
            });
          }

          await db.communities.delete(communityId);
        },
      );

      if (failure) return failure;

      for (const uri of blobsToDelete) {
        await deleteImageBlob(uri);
      }

      recordAuditLogSafe({
        category: "community",
        action: "community.delete",
        severity: "info",
        actorId: userId,
        targetType: "community",
        targetId: communityId,
        targetLabel: deletedName,
      });

      return ok({ id: communityId });
    } catch (error) {
      return handleServiceError(error, "Could not delete this community.");
    }
  }

  async toggleJoin(
    communityId: EntityId,
  ): Promise<ApiResponse<ToggleCommunityJoinResult>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let result: ToggleCommunityJoinResult | null = null;
      let failure: ApiResponse<ToggleCommunityJoinResult> | null = null;
      let communityName: string | undefined;

      await db.transaction(
        "rw",
        [db.communities, db.communityMembers],
        async () => {
          const community = await db.communities.get(communityId);
          if (!community) {
            failure = fail("NOT_FOUND", "Community not found.");
            return;
          }
          communityName = community.name;

          const existing = await db.communityMembers
            .where("[communityId+userId]")
            .equals([communityId, userId])
            .first();

          let joined = false;
          let membership: CommunityMember | null = null;

          if (existing) {
            await db.communityMembers.delete(existing.id);
            joined = false;
            membership = null;
          } else {
            const created: CommunityMember = {
              id: generateId("cm"),
              communityId,
              userId,
              role: "member",
              joinedAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            await db.communityMembers.put(created);
            joined = true;
            membership = created;
          }

          const memberCount = await db.communityMembers
            .where("communityId")
            .equals(communityId)
            .count();

          await db.communities.update(communityId, {
            memberCount,
            updatedAt: nowIso,
          });

          result = {
            joined,
            memberCount,
            membership,
          };
        },
      );

      if (failure) return failure;
      if (!result) {
        return fail("UNKNOWN_ERROR", "Could not update community membership.");
      }
      const finalJoinResult: ToggleCommunityJoinResult = result;
      recordAuditLogSafe({
        category: "community",
        action: finalJoinResult.joined ? "community.join" : "community.leave",
        severity: "info",
        actorId: userId,
        targetType: "community",
        targetId: communityId,
        targetLabel: communityName ?? communityId,
        metadata: { memberCount: finalJoinResult.memberCount },
      });
      return ok(finalJoinResult);
    } catch (error) {
      return handleServiceError(error, "Could not update community membership.");
    }
  }

  async listPosts(
    communityId: EntityId,
    filters?: CommunityPostListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityPost>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      let posts = await db.communityPosts
        .where("communityId")
        .equals(communityId)
        .toArray();

      if (filters?.pinnedOnly) {
        posts = posts.filter((post) => post.isPinned);
      }

      const search = filters?.search?.trim() ?? "";
      if (search) {
        posts = posts.filter((post) =>
          matchesAnyText([post.title, post.content], search),
        );
      }

      const sortBy = filters?.sortBy ?? "pinned_first";
      posts.sort((a, b) => {
        if (sortBy === "pinned_first" && a.isPinned !== b.isPinned) {
          return a.isPinned ? -1 : 1;
        }
        if (sortBy === "popular") {
          return (
            b.likeCount - a.likeCount ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt)
          );
        }
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

      return ok(paginate(posts, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load community posts.");
    }
  }

  async createPost(
    input: CreateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>> {
    try {
      await ensureSeeded();

      const parsed = createCommunityPostSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const community = await db.communities.get(parsed.data.communityId);
      if (!community) {
        return fail("NOT_FOUND", "Target community does not exist.");
      }

      const nowIso = new Date().toISOString();
      const post: CommunityPost = {
        id: generateId("cp"),
        communityId: parsed.data.communityId,
        authorId: getActiveDemoUserId(),
        title: parsed.data.title,
        content: parsed.data.content,
        imageUrls: parsed.data.imageUrls,
        isPinned: Boolean(parsed.data.isPinned),
        likeCount: 0,
        commentCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.communityPosts.put(post);
      recordAuditLogSafe({
        category: "community",
        action: "community.post.create",
        severity: "info",
        actorId: post.authorId,
        targetType: "community_post",
        targetId: post.id,
        targetLabel: post.title,
        metadata: {
          communityId: post.communityId,
          communityName: community.name,
          imageCount: post.imageUrls.length,
          isPinned: post.isPinned,
        },
      });
      return ok(post);
    } catch (error) {
      return handleServiceError(error, "Could not publish community post.");
    }
  }

  async updatePost(
    postId: EntityId,
    input: UpdateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>> {
    try {
      await ensureSeeded();

      const parsed = updateCommunityPostSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const userId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      let updated: CommunityPost | null = null;
      const removedBlobs: string[] = [];
      let failure: ApiResponse<CommunityPost> | null = null;

      await db.transaction("rw", db.communityPosts, async () => {
        const existing = await db.communityPosts.get(postId);
        if (!existing) {
          failure = fail("NOT_FOUND", "Community post not found.");
          return;
        }
        if (existing.authorId !== userId) {
          failure = fail(
            "FORBIDDEN",
            "Only the post author can edit this post.",
          );
          return;
        }

        const nextUrlsSet = new Set(parsed.data.imageUrls);
        for (const prevUrl of existing.imageUrls) {
          if (!nextUrlsSet.has(prevUrl) && isBlobDbUri(prevUrl)) {
            removedBlobs.push(prevUrl);
          }
        }

        const nextPost: CommunityPost = {
          ...existing,
          title: parsed.data.title,
          content: parsed.data.content,
          imageUrls: parsed.data.imageUrls,
          isPinned: Boolean(parsed.data.isPinned),
          updatedAt: nowIso,
        };

        await db.communityPosts.put(nextPost);
        updated = nextPost;
      });

      if (failure) return failure;
      if (!updated) {
        return fail("UNKNOWN_ERROR", "Could not update community post.");
      }

      for (const uri of removedBlobs) {
        await deleteImageBlob(uri);
      }

      const finalPost: CommunityPost = updated;
      recordAuditLogSafe({
        category: "community",
        action: "community.post.update",
        severity: "info",
        actorId: userId,
        targetType: "community_post",
        targetId: finalPost.id,
        targetLabel: finalPost.title,
        metadata: {
          communityId: finalPost.communityId,
          imageCount: finalPost.imageUrls.length,
          isPinned: finalPost.isPinned,
        },
      });

      return ok(finalPost);
    } catch (error) {
      return handleServiceError(error, "Could not update community post.");
    }
  }

  async deletePost(postId: EntityId): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const userId = getActiveDemoUserId();

      const existing = await db.communityPosts.get(postId);
      if (!existing) {
        return fail("NOT_FOUND", "Community post not found.");
      }
      if (existing.authorId !== userId) {
        return fail(
          "FORBIDDEN",
          "Only the post author can delete this post.",
        );
      }

      await db.communityPosts.delete(postId);
      for (const uri of existing.imageUrls) {
        if (isBlobDbUri(uri)) {
          await deleteImageBlob(uri);
        }
      }

      recordAuditLogSafe({
        category: "community",
        action: "community.post.delete",
        severity: "info",
        actorId: userId,
        targetType: "community_post",
        targetId: postId,
        targetLabel: existing.title,
        metadata: { communityId: existing.communityId },
      });

      return ok({ id: postId });
    } catch (error) {
      return handleServiceError(error, "Could not delete community post.");
    }
  }

  async listMembers(
    communityId: EntityId,
    filters?: CommunityMemberListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityMember>>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      let members = await db.communityMembers
        .where("communityId")
        .equals(communityId)
        .toArray();

      if (filters?.role) {
        members = members.filter((m) => m.role === filters.role);
      }

      const faculty = filters?.faculty?.trim() ?? "";
      if (faculty && faculty.toLocaleLowerCase() !== "all") {
        const userIds = members.map((m) => m.userId);
        const users = await db.users.where("id").anyOf(userIds).toArray();
        const matchingUserIds = new Set(
          users
            .filter((u) => matchesText(u.faculty, faculty))
            .map((u) => u.id),
        );
        members = members.filter((m) => matchingUserIds.has(m.userId));
      }

      members.sort((a, b) => {
        if (a.role !== b.role) {
          return a.role === "moderator" ? -1 : 1;
        }
        return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
      });

      return ok(paginate(members, filters));
    } catch (error) {
      return handleServiceError(error, "Could not load community members.");
    }
  }

  async isMember(
    communityId: EntityId,
    userId?: EntityId,
  ): Promise<ApiResponse<boolean>> {
    try {
      await ensureSeeded();
      const targetUserId = userId ?? getActiveDemoUserId();
      if (!targetUserId) return ok(false);

      const db = getV7Db();
      const count = await db.communityMembers
        .where("communityId")
        .equals(communityId)
        .filter((m) => m.userId === targetUserId)
        .count();

      return ok(count > 0);
    } catch (error) {
      return handleServiceError(error, "Could not verify community membership.");
    }
  }

  async listMembersByCommunityIds(
    communityIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, CommunityMember[]>>> {
    try {
      await ensureSeeded();
      const uniqueIds = [...new Set(communityIds.filter(Boolean))];
      const grouped: Record<EntityId, CommunityMember[]> = {};
      for (const id of uniqueIds) {
        grouped[id] = [];
      }
      if (uniqueIds.length === 0) return ok(grouped);

      const db = getV7Db();
      const rows = await db.communityMembers
        .where("communityId")
        .anyOf(uniqueIds)
        .toArray();

      for (const member of rows) {
        const list = grouped[member.communityId];
        if (list) list.push(member);
      }

      for (const id of uniqueIds) {
        grouped[id].sort((a, b) => {
          if (a.role !== b.role) {
            return a.role === "moderator" ? -1 : 1;
          }
          return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
        });
      }

      return ok(grouped);
    } catch (error) {
      return handleServiceError(error, "Could not load community members.");
    }
  }
}
