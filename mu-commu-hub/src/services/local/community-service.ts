import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import { createCommunityPostSchema } from "@/lib/validation";
import type {
  CommunityListFilters,
  CommunityMemberListFilters,
  CommunityPostListFilters,
  CreateCommunityPostInput,
  ICommunityService,
  ToggleCommunityJoinResult,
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
}
