import type {
  ApiResponse,
  Community,
  CommunityCategory,
  CommunityMember,
  CommunityMemberRole,
  CommunityPost,
  EntityId,
  PaginatedResult,
  PaginationParams,
} from "@/types";

/** Query parameters for browsing `/communities`. */
export interface CommunityListFilters extends PaginationParams {
  category?: CommunityCategory;
  tag?: string;
  search?: string;
  /** Filter to communities joined by a specific student. */
  memberId?: EntityId;
  sortBy?: "popular" | "newest" | "name_asc";
}

/** Query parameters for a community's anti-burial discussion board. */
export interface CommunityPostListFilters extends PaginationParams {
  pinnedOnly?: boolean;
  search?: string;
  sortBy?: "pinned_first" | "newest" | "popular";
}

/** Query parameters for inspecting community members (including cross-faculty breakdown). */
export interface CommunityMemberListFilters extends PaginationParams {
  faculty?: string;
  role?: CommunityMemberRole;
}

/** Result payload returned after joining or leaving a community. */
export interface ToggleCommunityJoinResult {
  joined: boolean;
  memberCount: number;
  membership: CommunityMember | null;
}

/** Payload for creating a new cross-faculty interest community. */
export interface CreateCommunityInput {
  name: string;
  description: string;
  category: CommunityCategory;
  coverImageUrl?: string | null;
  tags: string[];
}

/** Payload for editing an existing community created by the current student. */
export type UpdateCommunityInput = CreateCommunityInput;

/** Payload for creating a structured community board post, validated by `createCommunityPostSchema`. */
export interface CreateCommunityPostInput {
  communityId: EntityId;
  title: string;
  content: string;
  imageUrls: string[];
  isPinned?: boolean;
}

/** Payload for editing an existing community discussion post authored by the current student. */
export interface UpdateCommunityPostInput {
  title: string;
  content: string;
  imageUrls: string[];
  isPinned?: boolean;
}

/**
 * Service contract for Cross-Faculty Interest Communities (`/communities` & `/communities/[slug]`).
 */
export interface ICommunityService {
  /** List interest communities with category, tag, membership, and text filters. */
  listCommunities(
    filters?: CommunityListFilters,
  ): Promise<ApiResponse<PaginatedResult<Community>>>;

  /** Retrieve a community by its URL slug. */
  getBySlug(slug: string): Promise<ApiResponse<Community | null>>;

  /** Create a new interest community owned by the current student. */
  createCommunity(
    input: CreateCommunityInput,
  ): Promise<ApiResponse<Community>>;

  /** Update an existing interest community (strictly restricted to its creator). */
  updateCommunity(
    communityId: EntityId,
    input: UpdateCommunityInput,
  ): Promise<ApiResponse<Community>>;

  /** Permanently delete an interest community (strictly restricted to its creator). */
  deleteCommunity(
    communityId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId }>>;

  /** Join or leave a community for the current student. */
  toggleJoin(
    communityId: EntityId,
  ): Promise<ApiResponse<ToggleCommunityJoinResult>>;

  /** List board posts for a community (pinned threads surfaced first by default). */
  listPosts(
    communityId: EntityId,
    filters?: CommunityPostListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityPost>>>;

  /** Publish a new discussion post to a community board. */
  createPost(
    input: CreateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>>;

  /** Update an existing community discussion post (strictly restricted to its author). */
  updatePost(
    postId: EntityId,
    input: UpdateCommunityPostInput,
  ): Promise<ApiResponse<CommunityPost>>;

  /** Permanently delete a community discussion post (strictly restricted to its author). */
  deletePost(postId: EntityId): Promise<ApiResponse<{ id: EntityId }>>;

  /** Check authoritatively whether a student is a member of a community (unbounded by member pagination). */
  isMember(
    communityId: EntityId,
    userId?: EntityId,
  ): Promise<ApiResponse<boolean>>;

  /** List community members with optional faculty and role filtering. */
  listMembers(
    communityId: EntityId,
    filters?: CommunityMemberListFilters,
  ): Promise<ApiResponse<PaginatedResult<CommunityMember>>>;

  /** Batch-fetch memberships for multiple communities in one query (prevents N+1 loops). */
  listMembersByCommunityIds(
    communityIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, CommunityMember[]>>>;
}
