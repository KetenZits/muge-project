import type { ActivityMode, EntityId, ISODateString } from "./common";

/** Stable domain categories for campus events (mapped to TH/EN labels in UI). */
export type EventCategory =
  | "sports"
  | "social"
  | "arts_music"
  | "gaming"
  | "club_activity"
  | "workshop"
  | "hackathon"
  | "competition"
  | "talk_seminar"
  | "career"
  | "study_session"
  | "volunteer"
  | "other";

/** Lifecycle status of a campus event. */
export type EventStatus = "upcoming" | "ongoing" | "ended" | "cancelled";

/** RSVP state for a student participating in an event. */
export type EventParticipationStatus = "going" | "interested" | "cancelled";

/**
 * Normalized campus event record (table: `campus_events`).
 * Powers `/home` (Campus Calendar & Upcoming Events) and group events in `/communities/[slug]`.
 * Foreign keys:
 * - `hostId` -> `UserProfile.id`
 * - `communityId` (optional) -> `Community.id`
 */
export interface CampusEvent {
  id: EntityId;
  title: string;
  description: string;
  mode: ActivityMode;
  category: EventCategory;
  coverImageUrl: string | null;
  startAt: ISODateString;
  endAt: ISODateString;
  location: string;
  /** `"all"` for cross-faculty open events, or a specific faculty name. */
  facultyScope: string;
  /** Maximum attendee capacity, or `null` when uncapped. */
  maxParticipants: number | null;
  currentParticipantsCount: number;
  hostId: EntityId;
  communityId?: EntityId;
  status: EventStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Normalized join table for event RSVPs (table: `event_participations`).
 * Composite unique index: `(eventId, userId)`.
 * Foreign keys:
 * - `eventId` -> `CampusEvent.id`
 * - `userId` -> `UserProfile.id`
 */
export interface EventParticipation {
  id: EntityId;
  eventId: EntityId;
  userId: EntityId;
  status: EventParticipationStatus;
  joinedAt: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
