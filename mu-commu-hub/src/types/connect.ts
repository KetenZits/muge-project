import type { ActivityMode, EntityId, ISODateString, WorkMode } from "./common";

/** Categories tailored for casual hangouts, sports, and hobby partners. */
export type CasualConnectCategory =
  | "sports_fitness"
  | "board_games_gaming"
  | "art_creative"
  | "hangout_food"
  | "study_buddy"
  | "music_jam"
  | "travel_explore";

/** Categories tailored for serious competitions, hackathons, and project teams. */
export type SeriousConnectCategory =
  | "competition"
  | "hackathon"
  | "project"
  | "research"
  | "startup";

/** Unified category union for `/connect` listings. */
export type ConnectCategory =
  | CasualConnectCategory
  | SeriousConnectCategory
  | "other";

/** Recruitment / partner-finding lifecycle state. */
export type ConnectListingStatus = "open" | "full" | "closed";

/** Lifecycle state of a student's request to join a listing. */
export type ConnectRequestStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "withdrawn";

/**
 * Unified Dual-Mode Connect listing (table: `connect_listings`).
 * Supports both:
 * - `mode: "casual"`: sports, board games, art sessions, casual hangouts, hobby partners
 * - `mode: "serious"`: competition teams, hackathons, research, and project recruitment
 * Foreign key: `authorId` -> `UserProfile.id`.
 */
export interface ConnectListing {
  id: EntityId;
  mode: ActivityMode;
  title: string;
  description: string;
  category: ConnectCategory;
  authorId: EntityId;
  /** Open role titles (required when `mode === "serious"`). */
  rolesNeeded?: string[];
  skillsNeeded: string[];
  /** Optional faculty preference/restriction; omit or `"all"` for cross-faculty open. */
  facultyRequirement?: string;
  workMode: WorkMode;
  /** Campus spot or meeting venue (required for `"onsite"` and `"hybrid"`). */
  location?: string;
  maxSlots: number;
  filledSlots: number;
  /** ISO-8601 application/signup deadline (required when `mode === "serious"`). */
  deadlineAt?: ISODateString;
  status: ConnectListingStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Join request submitted by a student for a Connect listing (table: `connect_requests`).
 * Composite index: `(listingId, requesterId)`.
 * Foreign keys:
 * - `listingId` -> `ConnectListing.id`
 * - `requesterId` -> `UserProfile.id`
 */
export interface ConnectRequest {
  id: EntityId;
  listingId: EntityId;
  requesterId: EntityId;
  roleApplied?: string;
  message: string;
  status: ConnectRequestStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
