import Dexie, { type EntityTable } from "dexie";
import type {
  AuditLogEntry,
  CampusEvent,
  Community,
  CommunityMember,
  CommunityPost,
  ConnectListing,
  ConnectRequest,
  ContentReport,
  Conversation,
  EntityId,
  EventParticipation,
  GalleryCommentRecord,
  GalleryItem,
  GalleryLike,
  ISODateString,
  Message,
  UserFollow,
  UserProfile,
} from "@/types";

export const V7_DB_NAME = "mu-connect-v7";

/** Binary media blob stored locally in IndexedDB (referenced as `blob-db://<id>`). */
export interface MediaBlobRecord {
  id: EntityId;
  blob: Blob;
  mimeType: string;
  width?: number;
  height?: number;
  createdAt: ISODateString;
}

/** Key-value metadata row (e.g., `seedVersion`, `seededAt`). */
export interface DbMetaRecord {
  key: string;
  value: string;
}

/** Persistent system-level settings record (e.g., `console_security`). */
export interface SystemSettingRecord {
  key: string;
  value: unknown;
  updatedAt: ISODateString;
}

export class MuConnectV7Database extends Dexie {
  users!: EntityTable<UserProfile, "id">;
  galleryItems!: EntityTable<GalleryItem, "id">;
  events!: EntityTable<CampusEvent, "id">;
  eventParticipations!: EntityTable<EventParticipation, "id">;
  communities!: EntityTable<Community, "id">;
  communityMembers!: EntityTable<CommunityMember, "id">;
  communityPosts!: EntityTable<CommunityPost, "id">;
  connectListings!: EntityTable<ConnectListing, "id">;
  connectRequests!: EntityTable<ConnectRequest, "id">;
  conversations!: EntityTable<Conversation, "id">;
  messages!: EntityTable<Message, "id">;
  mediaBlobs!: EntityTable<MediaBlobRecord, "id">;
  meta!: EntityTable<DbMetaRecord, "key">;
  auditLogs!: EntityTable<AuditLogEntry, "id">;
  reports!: EntityTable<ContentReport, "id">;
  systemSettings!: EntityTable<SystemSettingRecord, "key">;
  userFollows!: EntityTable<UserFollow, "id">;
  galleryLikes!: EntityTable<GalleryLike, "id">;
  galleryComments!: EntityTable<GalleryCommentRecord, "id">;

  constructor() {
    super(V7_DB_NAME);

    this.version(1).stores({
      users: "id, &username, faculty, year",
      galleryItems: "id, userId, createdAt",
      events: "id, startAt, mode, category, hostId, communityId, status",
      eventParticipations: "id, [eventId+userId], eventId, userId, status",
      communities: "id, &slug, category",
      communityMembers: "id, [communityId+userId], communityId, userId",
      communityPosts: "id, communityId, authorId, isPinned, createdAt",
      connectListings:
        "id, mode, category, authorId, workMode, status, deadlineAt, createdAt",
      connectRequests: "id, [listingId+requesterId], listingId, requesterId, status",
      conversations: "id, type, referenceId, *participantIds, lastMessageAt",
      messages: "id, conversationId, senderId, createdAt",
      mediaBlobs: "id, createdAt",
      meta: "key",
    });

    this.version(2).stores({
      users: "id, &username, faculty, year",
      galleryItems: "id, userId, createdAt",
      events: "id, startAt, mode, category, hostId, communityId, status",
      eventParticipations: "id, [eventId+userId], eventId, userId, status",
      communities: "id, &slug, category",
      communityMembers: "id, [communityId+userId], communityId, userId",
      communityPosts: "id, communityId, authorId, isPinned, createdAt",
      connectListings:
        "id, mode, category, authorId, workMode, status, deadlineAt, createdAt",
      connectRequests: "id, [listingId+requesterId], listingId, requesterId, status",
      conversations: "id, type, referenceId, *participantIds, lastMessageAt",
      messages: "id, conversationId, senderId, createdAt",
      mediaBlobs: "id, createdAt",
      meta: "key",
      auditLogs:
        "id, timestamp, category, action, severity, actorId, targetType, targetId",
      reports:
        "id, status, priority, targetType, targetId, reporterId, targetOwnerId, reason, createdAt",
    });

    this.version(3).stores({
      users: "id, &username, faculty, year",
      galleryItems: "id, userId, createdAt",
      events: "id, startAt, mode, category, hostId, communityId, status",
      eventParticipations: "id, [eventId+userId], eventId, userId, status",
      communities: "id, &slug, category",
      communityMembers: "id, [communityId+userId], communityId, userId",
      communityPosts: "id, communityId, authorId, isPinned, createdAt",
      connectListings:
        "id, mode, category, authorId, workMode, status, deadlineAt, createdAt",
      connectRequests: "id, [listingId+requesterId], listingId, requesterId, status",
      conversations: "id, type, referenceId, *participantIds, lastMessageAt",
      messages: "id, conversationId, senderId, createdAt",
      mediaBlobs: "id, createdAt",
      meta: "key",
      auditLogs:
        "id, timestamp, category, action, severity, actorId, targetType, targetId",
      reports:
        "id, status, priority, targetType, targetId, reporterId, targetOwnerId, reason, createdAt",
      systemSettings: "key",
    });

    this.version(4).stores({
      users: "id, &username, faculty, year",
      galleryItems: "id, userId, createdAt",
      events: "id, startAt, mode, category, hostId, communityId, status",
      eventParticipations: "id, [eventId+userId], eventId, userId, status",
      communities: "id, &slug, category",
      communityMembers: "id, [communityId+userId], communityId, userId",
      communityPosts: "id, communityId, authorId, isPinned, createdAt",
      connectListings:
        "id, mode, category, authorId, workMode, status, deadlineAt, createdAt",
      connectRequests: "id, [listingId+requesterId], listingId, requesterId, status",
      conversations: "id, type, referenceId, *participantIds, lastMessageAt",
      messages: "id, conversationId, senderId, createdAt",
      mediaBlobs: "id, createdAt",
      meta: "key",
      auditLogs:
        "id, timestamp, category, action, severity, actorId, targetType, targetId",
      reports:
        "id, status, priority, targetType, targetId, reporterId, targetOwnerId, reason, createdAt",
      systemSettings: "key",
      userFollows: "id, &[followerId+followingId], followerId, followingId, createdAt",
    });

    this.version(5).stores({
      users: "id, &username, faculty, year",
      galleryItems: "id, userId, createdAt",
      events: "id, startAt, mode, category, hostId, communityId, status",
      eventParticipations: "id, [eventId+userId], eventId, userId, status",
      communities: "id, &slug, category",
      communityMembers: "id, [communityId+userId], communityId, userId",
      communityPosts: "id, communityId, authorId, isPinned, createdAt",
      connectListings:
        "id, mode, category, authorId, workMode, status, deadlineAt, createdAt",
      connectRequests: "id, [listingId+requesterId], listingId, requesterId, status",
      conversations: "id, type, referenceId, *participantIds, lastMessageAt",
      messages: "id, conversationId, senderId, createdAt",
      mediaBlobs: "id, createdAt",
      meta: "key",
      auditLogs:
        "id, timestamp, category, action, severity, actorId, targetType, targetId",
      reports:
        "id, status, priority, targetType, targetId, reporterId, targetOwnerId, reason, createdAt",
      systemSettings: "key",
      userFollows: "id, &[followerId+followingId], followerId, followingId, createdAt",
      galleryLikes: "id, &[photoId+userId], photoId, userId, createdAt",
      galleryComments: "id, photoId, [photoId+createdAt], userId, createdAt",
    });
  }
}

let dbInstance: MuConnectV7Database | null = null;

/** Returns `true` only in a browser environment where IndexedDB is available. */
export function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

/**
 * Lazily returns the singleton `mu-connect-v7` Dexie instance on the client.
 * Throws a clear error if accidentally invoked during SSR.
 */
export function getV7Db(): MuConnectV7Database {
  if (!isIndexedDbAvailable()) {
    throw new Error(
      "IndexedDB (mu-connect-v7) is only available in a browser environment.",
    );
  }
  if (!dbInstance) {
    dbInstance = new MuConnectV7Database();
  }
  return dbInstance;
}
