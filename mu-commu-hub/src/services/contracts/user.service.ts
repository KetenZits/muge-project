import type {
  ApiResponse,
  EntityId,
  FollowCounts,
  FollowListResult,
  GalleryComment,
  GalleryInteractionSummary,
  GalleryItem,
  GalleryPhotoInteractions,
  Locale,
  OpenToOption,
  PaginatedResult,
  PaginationParams,
  SocialLinks,
  UserProfile,
} from "@/types";

/** Query parameters for cross-faculty student discovery on `/connect`. */
export interface UserSearchFilters extends PaginationParams {
  query?: string;
  faculty?: string;
  major?: string;
  year?: number;
  interest?: string;
  skill?: string;
  openTo?: OpenToOption;
  sortBy?: "relevance" | "name_asc" | "newest";
}

/** Editable profile payload validated by `updateProfileSchema`. */
export interface UpdateProfileInput {
  displayName?: string;
  bio?: string;
  faculty?: string;
  major?: string;
  year?: number;
  avatarUrl?: string | null;
  interests?: string[];
  skills?: string[];
  openTo?: OpenToOption[];
  socialLinks?: SocialLinks;
  preferredLocale?: Locale;
  onboarded?: boolean;
  showFollowLists?: boolean;
}

/** Payload for adding a photo to a student's visual profile gallery. */
export interface AddGalleryItemInput {
  imageUrl: string;
  caption: string;
  tags: string[];
}

/** Payload for editing a photo item owned by the current student. */
export interface UpdateGalleryItemInput {
  imageUrl?: string;
  caption: string;
  tags: string[];
}

/**
 * Service contract for Student Profiles & Instagram-style Visual Gallery.
 * Implemented by Local Dexie adapter in Phase 2 and Real Backend adapter in Phase 6.
 */
export interface IUserService {
  /** Retrieve the currently active student profile, or `null` when signed out. */
  getCurrentUser(): Promise<ApiResponse<UserProfile | null>>;

  /** Fetch a public student profile by unique `@username`. */
  getByUsername(username: string): Promise<ApiResponse<UserProfile | null>>;

  /** Batch-resolve profiles by foreign-key IDs to prevent N+1 lookups. */
  getByIds(ids: EntityId[]): Promise<ApiResponse<UserProfile[]>>;

  /** Search and filter students across faculties, interests, skills, and availability. */
  searchUsers(
    filters?: UserSearchFilters,
  ): Promise<ApiResponse<PaginatedResult<UserProfile>>>;

  /** Update the current student's profile details or onboarding fields. */
  updateProfile(input: UpdateProfileInput): Promise<ApiResponse<UserProfile>>;

  /** List visual gallery items for a student profile ordered newest-first. */
  getGallery(
    userId: EntityId,
    pagination?: PaginationParams,
  ): Promise<ApiResponse<PaginatedResult<GalleryItem>>>;

  /** Add a new photo item to the current student's profile gallery. */
  addGalleryItem(input: AddGalleryItemInput): Promise<ApiResponse<GalleryItem>>;

  /** Update an existing photo item owned by the current student. */
  updateGalleryItem(
    itemId: EntityId,
    input: UpdateGalleryItemInput,
  ): Promise<ApiResponse<GalleryItem>>;

  /** Delete an existing photo item owned by the current student. */
  deleteGalleryItem(itemId: EntityId): Promise<ApiResponse<{ id: EntityId }>>;

  /** Follow another student profile as the currently authenticated student. */
  followUser(targetUserId: EntityId): Promise<ApiResponse<{ following: true }>>;

  /** Unfollow a student profile as the currently authenticated student. */
  unfollowUser(
    targetUserId: EntityId,
  ): Promise<ApiResponse<{ following: false }>>;

  /** Check whether the currently authenticated student follows `targetUserId`. */
  isFollowing(targetUserId: EntityId): Promise<ApiResponse<boolean>>;

  /** Fetch aggregate follower and following counts for a user (accurate even when lists are private). */
  getFollowCounts(userId: EntityId): Promise<ApiResponse<FollowCounts>>;

  /** Fetch a user's Followers list, respecting their `showFollowLists` privacy preference. */
  getFollowers(userId: EntityId): Promise<ApiResponse<FollowListResult>>;

  /** Fetch a user's Following list, respecting their `showFollowLists` privacy preference. */
  getFollowing(userId: EntityId): Promise<ApiResponse<FollowListResult>>;

  /** Fetch the IDs followed by `userId` (used for fast follow-button state in modals). */
  getFollowingIds(userId: EntityId): Promise<ApiResponse<EntityId[]>>;

  /** Batch-load compact like & comment counts for gallery grid tiles. */
  getGalleryInteractionCounts(
    photoIds: EntityId[],
  ): Promise<ApiResponse<Record<EntityId, GalleryInteractionSummary>>>;

  /** Toggle the current student's like on a gallery photo and return the updated count. */
  toggleGalleryLike(
    photoId: EntityId,
  ): Promise<ApiResponse<{ liked: boolean; likeCount: number }>>;

  /** Load like count, viewer like state, and paginated comments (20 per page) for a photo. */
  getGalleryPhotoInteractions(
    photoId: EntityId,
    options?: { limit?: number; offset?: number },
  ): Promise<ApiResponse<GalleryPhotoInteractions>>;

  /** Post a new comment (max 500 chars) on a profile gallery photo. */
  addGalleryComment(
    photoId: EntityId,
    content: string,
  ): Promise<ApiResponse<{ comment: GalleryComment; commentCount: number }>>;

  /** Delete a gallery comment (allowed for the comment author or parent photo owner). */
  deleteGalleryComment(
    commentId: EntityId,
  ): Promise<ApiResponse<{ id: EntityId; photoId: EntityId; commentCount: number }>>;
}
