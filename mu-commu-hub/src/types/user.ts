import type { EntityId, ISODateString, Locale } from "./common";

/**
 * Canonical dual-mode availability tags displayed on student profiles.
 * Localized to Thai/English in the UI layer.
 */
export type OpenToOption =
  | "hangouts"
  | "sports"
  | "hobbies"
  | "study_groups"
  | "projects"
  | "competitions"
  | "hackathons"
  | "research";

/** Optional external social handles and links on a student profile. */
export interface SocialLinks {
  instagram?: string;
  line?: string;
  github?: string;
  linkedin?: string;
  portfolio?: string;
}

/**
 * Platform access control tier for RBAC governance.
 * - `user`: standard campus student (no operations console access).
 * - `personnel`: staff/moderator (Overview, Reports, Logs, Content; cannot manage roles or console password).
 * - `admin`: full platform administrator (includes `/wingardiumleviosa/roles` & password rotation).
 */
export type UserRole = "user" | "personnel" | "admin";

/**
 * Normalized student profile record (table: `user_profiles`).
 * Primary key: `id`. Unique index: `username`, `email`.
 */
export interface UserProfile {
  id: EntityId;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  bio: string;
  faculty: string;
  major: string;
  /** Academic year (1–6, accommodating 6-year health science programs at Mahidol). */
  year: number;
  interests: string[];
  skills: string[];
  openTo: OpenToOption[];
  socialLinks: SocialLinks;
  preferredLocale?: Locale;
  /** Platform RBAC role; defaults to `'user'` when undefined. */
  role?: UserRole;
  /** Optional moderation standing; defaults to `'active'` when undefined. */
  moderationStatus?: "active" | "warned" | "suspended";
  /** Privacy preference controlling whether other students can view Followers / Following lists. Defaults to `true`. */
  showFollowLists?: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Directed student follow relationship (table: `user_follows`).
 * Composite unique key: `(followerId, followingId)` with `followerId !== followingId`.
 */
export interface UserFollow {
  id: EntityId;
  followerId: EntityId;
  followingId: EntityId;
  createdAt: ISODateString;
}

/** Aggregate follower and following counts for a profile (always accurate even when lists are private). */
export interface FollowCounts {
  followersCount: number;
  followingCount: number;
}

/** Privacy-aware response when loading a profile's Followers or Following list. */
export interface FollowListResult {
  isPrivate: boolean;
  items: UserProfile[];
  total: number;
}

/**
 * Visual profile showcase entry (table: `gallery_items`).
 * Powers the Instagram-style hobby/artwork/activity gallery on `/profile/[username]`.
 * Foreign key: `userId` -> `UserProfile.id`.
 */
export interface GalleryItem {
  id: EntityId;
  userId: EntityId;
  imageUrl: string;
  caption: string;
  tags: string[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Single like on a profile gallery photo (table: `gallery_likes`). */
export interface GalleryLike {
  id: EntityId;
  photoId: EntityId;
  userId: EntityId;
  createdAt: ISODateString;
}

/** Raw comment row on a profile gallery photo (table: `gallery_comments`). */
export interface GalleryCommentRecord {
  id: EntityId;
  photoId: EntityId;
  userId: EntityId;
  content: string;
  createdAt: ISODateString;
}

/** Hydrated gallery comment with commenter profile summary. */
export interface GalleryComment extends GalleryCommentRecord {
  author: Pick<
    UserProfile,
    "id" | "username" | "displayName" | "avatarUrl" | "faculty" | "year"
  > | null;
}

/** Compact counts summary for a profile gallery tile badge. */
export interface GalleryInteractionSummary {
  photoId: EntityId;
  likeCount: number;
  commentCount: number;
  isLikedByMe: boolean;
}

/** Paginated photo interaction payload for the Instagram-style Gallery Lightbox. */
export interface GalleryPhotoInteractions extends GalleryInteractionSummary {
  comments: GalleryComment[];
  hasMoreComments: boolean;
  nextOffset: number;
}
