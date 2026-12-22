"use client";

import { create } from "zustand";
import type {
  CampusEvent,
  Community,
  CommunityMember,
  CommunityPost,
  ConnectListing,
  ConnectRequest,
  ConnectRequestStatus,
  Conversation,
  EntityId,
  GalleryInteractionSummary,
  GalleryItem,
  Message,
  UserProfile,
} from "@/types";

export const SWR_CACHE_TTL_MS = 45_000;

export interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  dataRevision: number;
  userId: EntityId;
}

export interface CommunitySocialMetaSnapshot {
  sampleMembers: UserProfile[];
  facultyCount: number;
}

export interface HomeCacheSnapshot {
  events: CampusEvent[];
  hostsById: Array<[EntityId, UserProfile]>;
  goingEventIds: EntityId[];
  hasMoreEvents: boolean;
}

export interface ConnectCacheSnapshot {
  listings: ConnectListing[];
  myListings: ConnectListing[];
  myRequests: ConnectRequest[];
  requestListings: ConnectListing[];
  users: UserProfile[];
  hasMoreListings: boolean;
  hasMoreUsers: boolean;
}

export interface CommunitiesCacheSnapshot {
  communities: Community[];
  joinedIds: EntityId[];
  socialMetaById: Array<[EntityId, CommunitySocialMetaSnapshot]>;
  hasMore: boolean;
}

export interface CommunityDetailCacheSnapshot {
  forSlug: string;
  community: Community | null;
  posts: CommunityPost[];
  events: CampusEvent[];
  members: Array<{ membership: CommunityMember; user: UserProfile }>;
  usersById: Array<[EntityId, UserProfile]>;
  goingEventIds: EntityId[];
  isJoined: boolean;
}

export interface ProfileCacheSnapshot {
  profile: UserProfile | null;
  galleryItems: GalleryItem[];
  galleryInteractionCounts: Record<EntityId, GalleryInteractionSummary>;
  events: CampusEvent[];
  eventHostsById: Array<[EntityId, UserProfile]>;
  viewerGoingEventIds: EntityId[];
  listings: ConnectListing[];
  viewerRequestStatusByListingId: Array<[EntityId, ConnectRequestStatus]>;
  communities: Community[];
  viewerJoinedCommunityIds: EntityId[];
  communitySocialMeta: Array<[EntityId, CommunitySocialMetaSnapshot]>;
  allDemoUsers: UserProfile[];
  followersCount: number;
  followingCount: number;
  isFollowingProfile: boolean;
  viewerFollowingIds: EntityId[];
}

export interface MessagesCacheSnapshot {
  conversations: Conversation[];
  hasMoreConversations: boolean;
  unreadByConvId: Record<EntityId, number>;
  totalUnreadFromServer: number;
  messagesByConvId: Record<EntityId, Message[]>;
  hasMoreMessagesByConvId: Record<EntityId, boolean>;
  usersById: Array<[EntityId, UserProfile]>;
}

interface DataCacheState {
  home: CacheEntry<HomeCacheSnapshot> | null;
  connect: CacheEntry<ConnectCacheSnapshot> | null;
  communities: CacheEntry<CommunitiesCacheSnapshot> | null;
  communityDetailBySlug: Record<string, CacheEntry<CommunityDetailCacheSnapshot>>;
  profileByKey: Record<string, CacheEntry<ProfileCacheSnapshot>>;
  messages: CacheEntry<MessagesCacheSnapshot> | null;
  /** Shared cross-route lookup tables to eliminate sequential ID-resolution waterfalls */
  usersById: Record<EntityId, UserProfile>;
  userIdByUsername: Record<string, EntityId>;
  communityIdBySlug: Record<string, EntityId>;
  seedUsers: (users: readonly UserProfile[]) => void;
  seedCommunities: (communities: readonly Community[]) => void;
  setHome: (data: HomeCacheSnapshot, userId: EntityId, dataRevision: number) => void;
  setConnect: (data: ConnectCacheSnapshot, userId: EntityId, dataRevision: number) => void;
  setCommunities: (data: CommunitiesCacheSnapshot, userId: EntityId, dataRevision: number) => void;
  setCommunityDetail: (
    slug: string,
    data: CommunityDetailCacheSnapshot,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setProfile: (
    key: string,
    data: ProfileCacheSnapshot,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setMessages: (data: MessagesCacheSnapshot, userId: EntityId, dataRevision: number) => void;
  clearAll: () => void;
}

const inFlightRequests = new Map<string, Promise<unknown>>();

/**
 * Deduplicates concurrent in-flight fetches sharing the same cache key so
 * rapid route transitions or React Strict Mode double-mounts never trigger
 * redundant network/IndexedDB queries.
 */
export function dedupeRequest<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export function isCacheFresh<T>(
  entry: CacheEntry<T> | null | undefined,
  userId: EntityId,
  dataRevision: number,
  ttlMs: number = SWR_CACHE_TTL_MS,
): boolean {
  if (!entry) return false;
  if (entry.userId !== userId) return false;
  if (entry.dataRevision !== dataRevision) return false;
  return Date.now() - entry.fetchedAt < ttlMs;
}

export function isCacheUsableForUser<T>(
  entry: CacheEntry<T> | null | undefined,
  userId: EntityId,
): entry is CacheEntry<T> {
  return Boolean(entry && entry.userId === userId);
}

export function makeProfileCacheKey(viewerId: EntityId, username: string): string {
  return `${viewerId}:${username.trim().toLowerCase()}`;
}

export const useDataCacheStore = create<DataCacheState>((set) => ({
  home: null,
  connect: null,
  communities: null,
  communityDetailBySlug: {},
  profileByKey: {},
  messages: null,
  usersById: {},
  userIdByUsername: {},
  communityIdBySlug: {},

  seedUsers: (users) => {
    if (users.length === 0) return;
    set((state) => {
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const user of users) {
        nextUsers[user.id] = user;
        nextByUsername[user.username.trim().toLowerCase()] = user.id;
      }
      return { usersById: nextUsers, userIdByUsername: nextByUsername };
    });
  },

  seedCommunities: (communities) => {
    if (communities.length === 0) return;
    set((state) => {
      const nextBySlug = { ...state.communityIdBySlug };
      for (const comm of communities) {
        nextBySlug[comm.slug] = comm.id;
      }
      return { communityIdBySlug: nextBySlug };
    });
  },

  setHome: (data, userId, dataRevision) =>
    set((state) => {
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const [, user] of data.hostsById) {
        nextUsers[user.id] = user;
        nextByUsername[user.username.trim().toLowerCase()] = user.id;
      }
      return {
        home: { data, fetchedAt: Date.now(), dataRevision, userId },
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
      };
    }),

  setConnect: (data, userId, dataRevision) =>
    set((state) => {
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const user of data.users) {
        nextUsers[user.id] = user;
        nextByUsername[user.username.trim().toLowerCase()] = user.id;
      }
      return {
        connect: { data, fetchedAt: Date.now(), dataRevision, userId },
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
      };
    }),

  setCommunities: (data, userId, dataRevision) =>
    set((state) => {
      const nextBySlug = { ...state.communityIdBySlug };
      for (const comm of data.communities) {
        nextBySlug[comm.slug] = comm.id;
      }
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const [, meta] of data.socialMetaById) {
        for (const u of meta.sampleMembers) {
          nextUsers[u.id] = u;
          nextByUsername[u.username.trim().toLowerCase()] = u.id;
        }
      }
      return {
        communities: { data, fetchedAt: Date.now(), dataRevision, userId },
        communityIdBySlug: nextBySlug,
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
      };
    }),

  setCommunityDetail: (slug, data, userId, dataRevision) =>
    set((state) => {
      const nextBySlug = { ...state.communityIdBySlug };
      if (data.community) {
        nextBySlug[data.community.slug] = data.community.id;
      }
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const [, u] of data.usersById) {
        nextUsers[u.id] = u;
        nextByUsername[u.username.trim().toLowerCase()] = u.id;
      }
      return {
        communityDetailBySlug: {
          ...state.communityDetailBySlug,
          [slug]: { data, fetchedAt: Date.now(), dataRevision, userId },
        },
        communityIdBySlug: nextBySlug,
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
      };
    }),

  setProfile: (key, data, userId, dataRevision) =>
    set((state) => {
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      if (data.profile) {
        nextUsers[data.profile.id] = data.profile;
        nextByUsername[data.profile.username.trim().toLowerCase()] = data.profile.id;
      }
      for (const [, u] of data.eventHostsById) {
        nextUsers[u.id] = u;
        nextByUsername[u.username.trim().toLowerCase()] = u.id;
      }
      const nextBySlug = { ...state.communityIdBySlug };
      for (const comm of data.communities) {
        nextBySlug[comm.slug] = comm.id;
      }
      return {
        profileByKey: {
          ...state.profileByKey,
          [key]: { data, fetchedAt: Date.now(), dataRevision, userId },
        },
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
        communityIdBySlug: nextBySlug,
      };
    }),

  setMessages: (data, userId, dataRevision) =>
    set((state) => {
      const nextUsers = { ...state.usersById };
      const nextByUsername = { ...state.userIdByUsername };
      for (const [, u] of data.usersById) {
        nextUsers[u.id] = u;
        nextByUsername[u.username.trim().toLowerCase()] = u.id;
      }
      return {
        messages: { data, fetchedAt: Date.now(), dataRevision, userId },
        usersById: nextUsers,
        userIdByUsername: nextByUsername,
      };
    }),

  clearAll: () => {
    inFlightRequests.clear();
    set({
      home: null,
      connect: null,
      communities: null,
      communityDetailBySlug: {},
      profileByKey: {},
      messages: null,
      usersById: {},
      userIdByUsername: {},
      communityIdBySlug: {},
    });
  },
}));
