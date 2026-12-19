import type { EntityId, ISODateString } from "./common";

/** Supported conversation channels in `/messages`. */
export type ConversationType = "direct" | "event_group" | "team_group";

/** Subset of conversation types representing auto-provisioned group rooms. */
export type GroupConversationType = Exclude<ConversationType, "direct">;

/**
 * Normalized conversation thread (table: `conversations`).
 * Supports 1-on-1 DMs (`direct`) and activity/team group chats (`event_group`, `team_group`).
 * Foreign keys:
 * - `referenceId` -> `CampusEvent.id` (for `event_group`) or `ConnectListing.id` (for `team_group`)
 * - `participantIds[]` -> `UserProfile.id`
 */
export interface Conversation {
  id: EntityId;
  type: ConversationType;
  /** Group display title; optional for `direct` chats where UI resolves the peer's profile. */
  title?: string;
  referenceId?: EntityId;
  participantIds: EntityId[];
  lastMessageAt: ISODateString;
  /** Compact snippet of the most recent message for fast sidebar rendering without N+1 message fetches. */
  lastMessagePreview?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Normalized chat message (table: `messages`).
 * Foreign keys:
 * - `conversationId` -> `Conversation.id`
 * - `senderId` -> `UserProfile.id`
 * - `readByIds[]` -> `UserProfile.id`
 */
export interface Message {
  id: EntityId;
  conversationId: EntityId;
  senderId: EntityId;
  content: string;
  imageUrl?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  readByIds: EntityId[];
}
