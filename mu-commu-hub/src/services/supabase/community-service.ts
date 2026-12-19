import { deleteImage } from "@/lib/media/media-adapter";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapCommunityMembershipRowToDomain,
  mapCommunityMembershipToInsertRow,
  mapCommunityPostRowToDomain,
  mapCommunityPostToInsertRow,
  mapCommunityPostToUpdateRow,
  mapCommunityRowToDomain,
  mapCommunityToInsertRow,
  mapCommunityToUpdateRow,
  type CommunityMembershipRow,
  type CommunityPostRow,
  type CommunityRow,
} from "@/lib/supabase/mappers";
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
import {
  fail,
  matchesAnyText,
  matchesText,
  ok,
  paginate,
  zodFail,
} from "@/services/local/helpers";
import type {
  ApiResponse,
  Community,
  CommunityMember,
  CommunityPost,
  EntityId,
  PaginatedResult,
} from "@/types";
import {
  handleSupabaseError,
  recordSupabaseUserAudit,
  requireAuthenticatedUserId,
} from "./helpers";

function slugifyCommunityName(name: string): string {
  const ascii = name
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return ascii.length >= 3
    ? ascii
    : `mu-group-${Date.now().toString(36).slice(-5)}`;
}

export class SupabaseCommunityService implements ICommunityService {
  async listCommunities(
    filters?: CommunityListFilters,
  ): Promise<ApiResponse<PaginatedResult<Community>>> {
    try {
      const supabase = getSupabaseBrowserClient();

      let memberCommunityIds: string[] | null = null;
      if (filters?.memberId) {
        const { data: memberships, error: memError } = await supabase
          .from("community_memberships")
          .select("community_id")
          .eq("user_id", filters.memberId)
          .returns<{ community_id: string }[]>();

        if (memError) {
          return handleSupabaseError(memError, "Could not load communities.");
        }
        memberCommunityIds = (memberships ?? []).map((m) => m.community_id);
        if (memberCommunityIds.length === 0) {
          return ok(paginate<Community>([], filters));
        }
      }

      let queryBuilder = supabase.from("communities").select("*");
      if (memberCommunityIds) {
        queryBuilder = queryBuilder.in("id", memberCommunityIds);
      }
      if (filters?.category) {
        queryBuilder = queryBuilder.eq("category", filters.category);
      }

      const { data, error } = await queryBuilder.returns<CommunityRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load communities.");
      }

      const all = (data ?? []).map(mapCommunityRowToDomain);
      const search = filters?.search?.trim() ?? "";
      const tag = filters?.tag?.trim() ?? "";

      const filtered = all.filter((community) => {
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
      return handleSupabaseError(error, "Could not load communities.");
    }
  }

  async getBySlug(slug: string): Promise<ApiResponse<Community | null>> {
    try {
      const normalized = slug.trim().toLocaleLowerCase();
      if (!normalized) return ok(null);

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("communities")
        .select("*")
        .eq("slug", normalized)
        .maybeSingle<CommunityRow>();

      if (error) {
        return handleSupabaseError(error, "Could not load this community.");
      }
      return ok(data ? mapCommunityRowToDomain(data) : null);
    } catch (error) {
      return handleSupabaseError(error, "Could not load this community.");
    }
  }

  async createCommunity(
    input: CreateCommunityInput,
  ): Promise<ApiResponse<Community>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = createCommunitySchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const baseSlug = slugifyCommunityName(parsed.data.name);
      let slug = baseSlug;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { data: clash } = await supabase
          .from("communities")
          .select("id")
          .eq("slug", slug)
          .maybeSingle<{ id: string }>();
        if (!clash) break;
        slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const { data: createdRow, error: createError } = await supabase
        .from("communities")
        .insert(
          mapCommunityToInsertRow({
            slug,
            name: parsed.data.name,
            description: parsed.data.description,
            category: parsed.data.category,
            coverImageUrl: parsed.data.coverImageUrl ?? null,
            tags: parsed.data.tags,
            createdBy: auth.userId,
          }),
        )
        .select("*")
        .single<CommunityRow>();

      if (createError) {
        return handleSupabaseError(
          createError,
          "Could not create this community.",
        );
      }

      // Auto-enroll creator; try `'owner'` first (enabled by Migration 005) and fall back to `'member'`
      const { error: ownerJoinErr } = await supabase
        .from("community_memberships")
        .insert(
          mapCommunityMembershipToInsertRow({
            communityId: createdRow.id,
            userId: auth.userId,
            role: "owner",
          }),
        );
      if (ownerJoinErr) {
        await supabase.from("community_memberships").insert(
          mapCommunityMembershipToInsertRow({
            communityId: createdRow.id,
            userId: auth.userId,
            role: "member",
          }),
        );
      }

      const { data: refreshed } = await supabase
        .from("communities")
        .select("*")
        .eq("id", createdRow.id)
        .maybeSingle<CommunityRow>();

      const community = mapCommunityRowToDomain(
        refreshed ?? {
          ...createdRow,
          member_count: Math.max(1, createdRow.member_count),
        },
      );

      recordSupabaseUserAudit({
        category: "community",
        action: "community.create",
        severity: "info",
        actorId: auth.userId,
        targetType: "community",
        targetId: community.id,
        targetLabel: community.name,
        metadata: { category: community.category, slug: community.slug },
      });

      return ok(community);
    } catch (error) {
      return handleSupabaseError(error, "Could not create this community.");
    }
  }

  async updateCommunity(
    communityId: EntityId,
    input: UpdateCommunityInput,
  ): Promise<ApiResponse<Community>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = updateCommunitySchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("communities")
        .select("*")
        .eq("id", communityId)
        .maybeSingle<CommunityRow>();

      if (fetchError) {
        return handleSupabaseError(
          fetchError,
          "Could not find this community.",
        );
      }
      if (!existing) {
        return fail("NOT_FOUND", "Community not found.");
      }
      if (existing.created_by !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the community creator can edit this community.",
        );
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("communities")
        .update(
          mapCommunityToUpdateRow({
            name: parsed.data.name,
            description: parsed.data.description,
            category: parsed.data.category,
            coverImageUrl: parsed.data.coverImageUrl ?? null,
            tags: parsed.data.tags,
          }),
        )
        .eq("id", communityId)
        .eq("created_by", auth.userId)
        .select("*")
        .single<CommunityRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not update this community.",
        );
      }

      if (
        existing.cover_image_url &&
        existing.cover_image_url !== updatedRow.cover_image_url
      ) {
        void deleteImage(existing.cover_image_url);
      }

      const community = mapCommunityRowToDomain(updatedRow);
      recordSupabaseUserAudit({
        category: "community",
        action: "community.update",
        severity: "info",
        actorId: auth.userId,
        targetType: "community",
        targetId: community.id,
        targetLabel: community.name,
        metadata: { category: community.category },
      });

      return ok(community);
    } catch (error) {
      return handleSupabaseError(error, "Could not update this community.");
    }
  }

  async deleteCommunity(
    communityId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("communities")
        .select("*")
        .eq("id", communityId)
        .maybeSingle<CommunityRow>();

      if (fetchError) {
        return handleSupabaseError(
          fetchError,
          "Could not find this community.",
        );
      }
      if (!existing) {
        return fail("NOT_FOUND", "Community not found.");
      }
      if (existing.created_by !== auth.userId) {
        return fail(
          "FORBIDDEN",
          "Only the community creator can delete this community.",
        );
      }

      const { data: postRows } = await supabase
        .from("community_posts")
        .select("image_url, image_urls")
        .eq("community_id", communityId)
        .returns<{ image_url: string | null; image_urls: string[] | null }[]>();

      const { error: deleteError } = await supabase
        .from("communities")
        .delete()
        .eq("id", communityId)
        .eq("created_by", auth.userId);

      if (deleteError) {
        return handleSupabaseError(
          deleteError,
          "Could not delete this community.",
        );
      }

      if (existing.cover_image_url) {
        void deleteImage(existing.cover_image_url);
      }
      for (const row of postRows ?? []) {
        const urls = new Set<string>([
          ...(row.image_urls ?? []),
          ...(row.image_url ? [row.image_url] : []),
        ]);
        for (const uri of urls) {
          void deleteImage(uri);
        }
      }

      recordSupabaseUserAudit({
        category: "community",
        action: "community.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "community",
        targetId: communityId,
        targetLabel: existing.name,
      });

      return ok({ id: communityId });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete this community.");
    }
  }

  async toggleJoin(
    communityId: EntityId,
  ): Promise<ApiResponse<ToggleCommunityJoinResult>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: community, error: commError } = await supabase
        .from("communities")
        .select("id, name, member_count")
        .eq("id", communityId)
        .maybeSingle<{ id: string; name: string; member_count: number }>();

      if (commError) {
        return handleSupabaseError(
          commError,
          "Could not update community membership.",
        );
      }
      if (!community) {
        return fail("NOT_FOUND", "Community not found.");
      }

      const { data: existing, error: existError } = await supabase
        .from("community_memberships")
        .select("*")
        .eq("community_id", communityId)
        .eq("user_id", auth.userId)
        .maybeSingle<CommunityMembershipRow>();

      if (existError) {
        return handleSupabaseError(
          existError,
          "Could not update community membership.",
        );
      }

      let joined = false;
      let membership: CommunityMember | null = null;

      if (existing) {
        const { error: delError } = await supabase
          .from("community_memberships")
          .delete()
          .eq("community_id", communityId)
          .eq("user_id", auth.userId);

        if (delError) {
          return handleSupabaseError(
            delError,
            "Could not leave this community.",
          );
        }
        joined = false;
        membership = null;
      } else {
        const { data: created, error: insError } = await supabase
          .from("community_memberships")
          .insert(
            mapCommunityMembershipToInsertRow({
              communityId,
              userId: auth.userId,
              role: "member",
            }),
          )
          .select("*")
          .single<CommunityMembershipRow>();

        if (insError) {
          return handleSupabaseError(
            insError,
            "Could not join this community.",
          );
        }
        joined = true;
        membership = mapCommunityMembershipRowToDomain(created);
      }

      // Trigger `sync_community_member_count` updates `communities.member_count` atomically
      const { data: updatedCommunity } = await supabase
        .from("communities")
        .select("member_count")
        .eq("id", communityId)
        .maybeSingle<{ member_count: number }>();

      const memberCount =
        updatedCommunity?.member_count ??
        Math.max(0, community.member_count + (joined ? 1 : -1));

      recordSupabaseUserAudit({
        category: "community",
        action: joined ? "community.join" : "community.leave",
        severity: "info",
        actorId: auth.userId,
        targetType: "community",
        targetId: communityId,
        targetLabel: community.name,
        metadata: { memberCount },
      });

      return ok({ joined, memberCount, membership });
    } catch (error) {
      return handleSupabaseError(error, "Could not update community membership.");
    }
  }

  async listPosts(
    communityId: EntityId,
    filters?: CommunityPostListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityPost>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      let queryBuilder = supabase
        .from("community_posts")
        .select("*")
        .eq("community_id", communityId);

      if (filters?.pinnedOnly) {
        queryBuilder = queryBuilder.eq("is_pinned", true);
      }

      const { data, error } = await queryBuilder.returns<CommunityPostRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load community posts.");
      }

      let posts = (data ?? []).map(mapCommunityPostRowToDomain);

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
      return handleSupabaseError(error, "Could not load community posts.");
    }
  }

  async createPost(
    input: CreateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = createCommunityPostSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: community, error: commError } = await supabase
        .from("communities")
        .select("id, name")
        .eq("id", parsed.data.communityId)
        .maybeSingle<{ id: string; name: string }>();

      if (commError) {
        return handleSupabaseError(
          commError,
          "Could not publish community post.",
        );
      }
      if (!community) {
        return fail("NOT_FOUND", "Target community does not exist.");
      }

      const { data, error } = await supabase
        .from("community_posts")
        .insert(
          mapCommunityPostToInsertRow({
            communityId: parsed.data.communityId,
            authorId: auth.userId,
            title: parsed.data.title,
            content: parsed.data.content,
            imageUrls: parsed.data.imageUrls,
            isPinned: Boolean(parsed.data.isPinned),
          }),
        )
        .select("*")
        .single<CommunityPostRow>();

      if (error) {
        return handleSupabaseError(error, "Could not publish community post.");
      }

      const post = mapCommunityPostRowToDomain(data);
      recordSupabaseUserAudit({
        category: "community",
        action: "community.post.create",
        severity: "info",
        actorId: auth.userId,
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
      return handleSupabaseError(error, "Could not publish community post.");
    }
  }

  async updatePost(
    postId: EntityId,
    input: UpdateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const parsed = updateCommunityPostSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("community_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle<CommunityPostRow>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this post.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Community post not found.");
      }
      if (existing.author_id !== auth.userId) {
        return fail("FORBIDDEN", "Only the post author can edit this post.");
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from("community_posts")
        .update(
          mapCommunityPostToUpdateRow({
            title: parsed.data.title,
            content: parsed.data.content,
            imageUrls: parsed.data.imageUrls,
            isPinned: Boolean(parsed.data.isPinned),
          }),
        )
        .eq("id", postId)
        .eq("author_id", auth.userId)
        .select("*")
        .single<CommunityPostRow>();

      if (updateError) {
        return handleSupabaseError(
          updateError,
          "Could not update community post.",
        );
      }

      const prevDomain = mapCommunityPostRowToDomain(existing);
      const nextUrlsSet = new Set(parsed.data.imageUrls);
      for (const prevUrl of prevDomain.imageUrls) {
        if (!nextUrlsSet.has(prevUrl)) {
          void deleteImage(prevUrl);
        }
      }

      const post = mapCommunityPostRowToDomain(updatedRow);
      recordSupabaseUserAudit({
        category: "community",
        action: "community.post.update",
        severity: "info",
        actorId: auth.userId,
        targetType: "community_post",
        targetId: post.id,
        targetLabel: post.title,
        metadata: {
          communityId: post.communityId,
          imageCount: post.imageUrls.length,
          isPinned: post.isPinned,
        },
      });

      return ok(post);
    } catch (error) {
      return handleSupabaseError(error, "Could not update community post.");
    }
  }

  async deletePost(postId: EntityId): Promise<ApiResponse<{ id: EntityId }>> {
    try {
      const auth = await requireAuthenticatedUserId();
      if (!auth.ok) return auth.response;

      const supabase = getSupabaseBrowserClient();
      const { data: existing, error: fetchError } = await supabase
        .from("community_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle<CommunityPostRow>();

      if (fetchError) {
        return handleSupabaseError(fetchError, "Could not find this post.");
      }
      if (!existing) {
        return fail("NOT_FOUND", "Community post not found.");
      }
      if (existing.author_id !== auth.userId) {
        return fail("FORBIDDEN", "Only the post author can delete this post.");
      }

      const { error: deleteError } = await supabase
        .from("community_posts")
        .delete()
        .eq("id", postId)
        .eq("author_id", auth.userId);

      if (deleteError) {
        return handleSupabaseError(
          deleteError,
          "Could not delete community post.",
        );
      }

      const prevDomain = mapCommunityPostRowToDomain(existing);
      for (const uri of prevDomain.imageUrls) {
        void deleteImage(uri);
      }

      recordSupabaseUserAudit({
        category: "community",
        action: "community.post.delete",
        severity: "info",
        actorId: auth.userId,
        targetType: "community_post",
        targetId: postId,
        targetLabel: existing.title,
        metadata: { communityId: existing.community_id },
      });

      return ok({ id: postId });
    } catch (error) {
      return handleSupabaseError(error, "Could not delete community post.");
    }
  }

  async listMembers(
    communityId: EntityId,
    filters?: CommunityMemberListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityMember>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("community_memberships")
        .select("*")
        .eq("community_id", communityId)
        .returns<CommunityMembershipRow[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load community members.");
      }

      let members = (data ?? []).map(mapCommunityMembershipRowToDomain);

      if (filters?.role) {
        members = members.filter((m) => m.role === filters.role);
      }

      const faculty = filters?.faculty?.trim() ?? "";
      if (faculty && faculty.toLocaleLowerCase() !== "all" && members.length > 0) {
        const userIds = members.map((m) => m.userId);
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, faculty")
          .in("id", userIds)
          .returns<{ id: string; faculty: string }[]>();

        const matchingUserIds = new Set(
          (profiles ?? [])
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
      return handleSupabaseError(error, "Could not load community members.");
    }
  }
}
