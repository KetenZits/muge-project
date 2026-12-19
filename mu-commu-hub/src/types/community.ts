import type { EntityId, ISODateString } from "./common";

/** Interest-group categories aligned with Mahidol student survey priorities. */
export type CommunityCategory =
  | "sports"
  | "gaming"
  | "art_design"
  | "tech_coding"
  | "music_film"
  | "travel_food"
  | "study_academic"
  | "entrepreneurship"
  | "lifestyle"
  | "volunteer"
  | "other";

/** Role of a student within a community. */
export type CommunityMemberRole = "member" | "moderator";

/**
 * Normalized interest community record (table: `communities`).
 * Powers `/communities` and `/communities/[slug]`.
 * Unique index: `slug`.
 */
export interface Community {
  id: EntityId;
  slug: string;
  name: string;
  description: string;
  category: CommunityCategory;
  coverImageUrl: string | null;
  memberCount: number;
  tags: string[];
  /** Creator user profile ID (`null` / omitted for seeded official campus communities). */
  createdBy?: EntityId | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Normalized join table for community memberships (table: `community_members`).
 * Composite unique index: `(communityId, userId)`.
 * Foreign keys:
 * - `communityId` -> `Community.id`
 * - `userId` -> `UserProfile.id`
 */
export interface CommunityMember {
  id: EntityId;
  communityId: EntityId;
  userId: EntityId;
  role: CommunityMemberRole;
  joinedAt: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Structured community board discussion post (table: `community_posts`).
 * Supports pinning (`isPinned`) so important announcements do not get buried.
 * Foreign keys:
 * - `communityId` -> `Community.id`
 * - `authorId` -> `UserProfile.id`
 */
export interface CommunityPost {
  id: EntityId;
  communityId: EntityId;
  authorId: EntityId;
  title: string;
  content: string;
  imageUrls: string[];
  isPinned: boolean;
  likeCount: number;
  commentCount: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
