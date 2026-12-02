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
  createdAt: ISODateString;
  updatedAt: ISODateString;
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
