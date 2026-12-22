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

const COMMUNITY_COLUMNS =
  "id, slug, name, description, category, cover_image_url, member_count, tags, created_by, created_at, updated_at";

const COMMUNITY_POST_COLUMNS =
  "id, community_id, author_id, title, content, tags, image_url, image_urls, is_pinned, like_count, comment_count, created_at, updated_at";

const COMMUNITY_MEMBERSHIP_COLUMNS =
  "id, community_id, user_id, role, joined_at, created_at, updated_at";

const MAX_COMMUNITY_SCAN_LIMIT = 200;

export class SupabaseCommunityService implements ICommunityService {
  async listCommunities(
    filters?: CommunityListFilters,
  ): Promise<ApiResponse<PaginatedResult<Community>>> {
    try {
      const supabase = getSupabaseBrowserClient();
      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );
      const sortBy = filters?.sortBy ?? "popular";
      const search = filters?.search?.trim() ?? "";
      const tag = filters?.tag?.trim() ?? "";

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
          return ok(paginate<Community>([], { page, pageSize }));
        }
      }

      const hasFuzzyClientFilter = Boolean(search || tag);

      const buildQuery = (withCount: boolean) => {
        let qb = supabase
          .from("communities")
          .select(COMMUNITY_COLUMNS, withCount ? { count: "exact" } : undefined);
        if (memberCommunityIds) qb = qb.in("id", memberCommunityIds);
        if (filters?.category) qb = qb.eq("category", filters.category);
        if (sortBy === "name_asc") {
          qb = qb.order("name", { ascending: true });
        } else if (sortBy === "newest") {
          qb = qb.order("created_at", { ascending: false });
        } else {
          qb = qb
            .order("member_count", { ascending: false })
            .order("name", { ascending: true });
        }
        return qb;
      };

      if (!hasFuzzyClientFilter) {
        const offset = (page - 1) * pageSize;
        const { data, count, error } = await buildQuery(true)
          .range(offset, offset + pageSize - 1)
          .returns<CommunityRow[]>();

        if (error) {
          return handleSupabaseError(error, "Could not load communities.");
        }

        const items = (data ?? []).map(mapCommunityRowToDomain);
        const total = count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      const { data, error } = await buildQuery(false)
        .limit(MAX_COMMUNITY_SCAN_LIMIT)
        .returns<CommunityRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load communities.");
      }

      const all = (data ?? []).map(mapCommunityRowToDomain);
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

      return ok(paginate(filtered, { page, pageSize }));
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
        .select(COMMUNITY_COLUMNS)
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
        .select(COMMUNITY_COLUMNS)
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
        .select(COMMUNITY_COLUMNS)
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
        .select("id, name, created_by, cover_image_url")
        .eq("id", communityId)
        .maybeSingle<
          Pick<CommunityRow, "id" | "name" | "created_by" | "cover_image_url">
        >();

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
        .select(COMMUNITY_COLUMNS)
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
        .select("id, name, created_by, cover_image_url")
        .eq("id", communityId)
        .maybeSingle<
          Pick<CommunityRow, "id" | "name" | "created_by" | "cover_image_url">
        >();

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
        .select(COMMUNITY_MEMBERSHIP_COLUMNS)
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
          .select(COMMUNITY_MEMBERSHIP_COLUMNS)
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
      const page = Math.max(1, Math.floor(filters?.page ?? 1));
      const pageSize = Math.max(
        1,
        Math.min(100, Math.floor(filters?.pageSize ?? 24)),
      );
      const search = filters?.search?.trim() ?? "";
      const sortBy = filters?.sortBy ?? "pinned_first";

      const buildPostsQuery = (withCount: boolean) => {
        let qb = supabase
          .from("community_posts")
          .select(
            COMMUNITY_POST_COLUMNS,
            withCount ? { count: "exact" } : undefined,
          )
          .eq("community_id", communityId);

        if (filters?.pinnedOnly) {
          qb = qb.eq("is_pinned", true);
        }

        if (sortBy === "popular") {
          return qb
            .order("like_count", { ascending: false })
            .order("created_at", { ascending: false });
        }
        if (sortBy === "newest") {
          return qb.order("created_at", { ascending: false });
        }
        return qb
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false });
      };

      if (!search) {
        const offset = (page - 1) * pageSize;
        const { data, count, error } = await buildPostsQuery(true)
          .range(offset, offset + pageSize - 1)
          .returns<CommunityPostRow[]>();
        if (error) {
          return handleSupabaseError(error, "Could not load community posts.");
        }

        const items = (data ?? []).map(mapCommunityPostRowToDomain);
        const total = count ?? offset + items.length;
        return ok({
          items,
          total,
          page,
          pageSize,
          hasMore: offset + items.length < total,
        });
      }

      const { data, error } = await buildPostsQuery(false)
        .limit(MAX_COMMUNITY_SCAN_LIMIT)
        .returns<CommunityPostRow[]>();
      if (error) {
        return handleSupabaseError(error, "Could not load community posts.");
      }

      const posts = (data ?? [])
        .map(mapCommunityPostRowToDomain)
        .filter((post) => matchesAnyText([post.title, post.content], search));

      return ok(paginate(posts, { page, pageSize }));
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
        .select(COMMUNITY_POST_COLUMNS)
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
        .select(COMMUNITY_POST_COLUMNS)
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
        .select(COMMUNITY_POST_COLUMNS)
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
        .select(COMMUNITY_POST_COLUMNS)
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
      let queryBuilder = supabase
        .from("community_memberships")
        .select(COMMUNITY_MEMBERSHIP_COLUMNS)
        .eq("community_id", communityId)
        .order("joined_at", { ascending: true });

      if (filters?.role) {
        queryBuilder = queryBuilder.eq("role", filters.role);
      }

      const { data, error } = await queryBuilder
        .limit(MAX_COMMUNITY_SCAN_LIMIT)
        .returns<CommunityMembershipRow[]>();

      if (error) {
        return handleSupabaseError(error, "Could not load community members.");
      }

      let members = (data ?? []).map(mapCommunityMembershipRowToDomain);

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

  async isMember(
    communityId: EntityId,
    userId?: EntityId,
  ): Promise<ApiResponse<boolean>> {
    try {
      let targetUserId = userId;
      if (!targetUserId) {
        const auth = await requireAuthenticatedUserId();
        if (!auth.ok) return ok(false);
        targetUserId = auth.userId;
      }

      const supabase = getSupabaseBrowserClient();
      const { count, error } = await supabase
        .from("community_memberships")
        .select("id", { count: "exact", head: true })
        .eq("community_id", communityId)
        .eq("user_id", targetUserId);

      if (error) {
        return handleSupabaseError(error, "Could not verify community membership.");
      }
      return ok((count ?? 0) > 0);
    } catch (error) {
      return handleSupabaseError(error, "Could not verify community membership.");
    }
  }

  async listMembersByCommunityIds(
    communityIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, CommunityMember[]>>> {
    try {
      const uniqueIds = [...new Set(communityIds.filter(Boolean))];
      const grouped: Record<EntityId, CommunityMember[]> = {};
      for (const id of uniqueIds) {
        grouped[id] = [];
      }
      if (uniqueIds.length === 0) return ok(grouped);

      // Bound per-community sample to 8 rows (sufficient for 3–4 mini-avatars +
      // faculty diversity badge) and execute in small parallel batches so we never
      // hit PostgREST's 1,000-row cap or trigger HTTP 414 profile `.in()` fan-out.
      const MEMBERS_SAMPLE_PER_COMMUNITY = 8;
      const BATCH_SIZE = 8;
      const supabase = getSupabaseBrowserClient();

      for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
        const batch = uniqueIds.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map((communityId) =>
            supabase
              .from("community_memberships")
              .select(COMMUNITY_MEMBERSHIP_COLUMNS)
              .eq("community_id", communityId)
              .order("joined_at", { ascending: true })
              .limit(MEMBERS_SAMPLE_PER_COMMUNITY)
              .returns<CommunityMembershipRow[]>(),
          ),
        );

        for (let idx = 0; idx < batch.length; idx += 1) {
          const communityId = batch[idx];
          const res = results[idx];
          if (res.error) {
            return handleSupabaseError(
              res.error,
              "Could not load community members.",
            );
          }

          const mapped = (res.data ?? []).map(mapCommunityMembershipRowToDomain);
          mapped.sort((a, b) => {
            if (a.role !== b.role) {
              return a.role === "moderator" ? -1 : 1;
            }
            return Date.parse(a.joinedAt) - Date.parse(b.joinedAt);
          });
          grouped[communityId] = mapped;
        }
      }

      return ok(grouped);
    } catch (error) {
      return handleSupabaseError(error, "Could not load community members.");
    }
  }
}
