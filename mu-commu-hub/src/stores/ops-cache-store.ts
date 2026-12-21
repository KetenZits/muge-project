"use client";

import { create } from "zustand";
import type {
  AdminModerationContentSnapshot,
  AdminModerationUserRow,
  AdminSidebarCounts,
} from "@/services/contracts";
import type {
  AdminOverviewStats,
  AuditLogEntry,
  ContentReport,
  EntityId,
  PaginatedResult,
  UserProfile,
} from "@/types";

export const OPS_SWR_TTL_MS = 35_000;
const MAX_CACHED_LOG_PAGES = 12;

export interface OpsCacheEntry<T> {
  data: T;
  fetchedAt: number;
  dataRevision: number;
  userId: EntityId;
}

interface OpsCacheState {
  sidebarCounts: OpsCacheEntry<AdminSidebarCounts> | null;
  statsByRange: Partial<Record<7 | 14 | 30, OpsCacheEntry<AdminOverviewStats>>>;
  recentOverviewLogs: OpsCacheEntry<AuditLogEntry[]> | null;
  reports: OpsCacheEntry<ContentReport[]> | null;
  usersDirectory: OpsCacheEntry<UserProfile[]> | null;
  logsByKey: Record<string, OpsCacheEntry<PaginatedResult<AuditLogEntry>>>;
  contentSnapshot: OpsCacheEntry<AdminModerationContentSnapshot> | null;
  rolesUsers: OpsCacheEntry<AdminModerationUserRow[]> | null;
  rolesSecurityLogs: OpsCacheEntry<AuditLogEntry[]> | null;

  setSidebarCounts: (
    data: AdminSidebarCounts,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setOverviewStats: (
    rangeDays: 7 | 14 | 30,
    data: AdminOverviewStats,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setRecentOverviewLogs: (
    data: AuditLogEntry[],
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setReports: (
    data: ContentReport[],
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setUsersDirectory: (
    data: UserProfile[],
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setLogsPage: (
    key: string,
    data: PaginatedResult<AuditLogEntry>,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setContentSnapshot: (
    data: AdminModerationContentSnapshot,
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setRolesUsers: (
    data: AdminModerationUserRow[],
    userId: EntityId,
    dataRevision: number,
  ) => void;
  setRolesSecurityLogs: (
    data: AuditLogEntry[],
    userId: EntityId,
    dataRevision: number,
  ) => void;
  /** Strictly clears all sensitive Operations Console data from memory. */
  clearAll: () => void;
}

const inFlightOpsRequests = new Map<string, Promise<unknown>>();

export function dedupeOpsRequest<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const existing = inFlightOpsRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fetcher().finally(() => {
    inFlightOpsRequests.delete(key);
  });
  inFlightOpsRequests.set(key, promise);
  return promise;
}

export function isOpsCacheFresh<T>(
  entry: OpsCacheEntry<T> | null | undefined,
  userId: EntityId,
  dataRevision: number,
  ttlMs: number = OPS_SWR_TTL_MS,
): boolean {
  if (!entry) return false;
  if (entry.userId !== userId) return false;
  if (entry.dataRevision !== dataRevision) return false;
  return Date.now() - entry.fetchedAt < ttlMs;
}

export function isOpsCacheUsable<T>(
  entry: OpsCacheEntry<T> | null | undefined,
  userId: EntityId,
): entry is OpsCacheEntry<T> {
  return Boolean(entry && entry.userId === userId);
}

/**
 * Strictly in-memory (NEVER persisted to localStorage/sessionStorage) SWR cache
 * for Operations Console views (`/wingardiumleviosa/*`).
 * Cleared immediately on `lockConsole()`, `signOut()`, `switchDemoUser()`, and `resetDemoData()`.
 */
export const useOpsCacheStore = create<OpsCacheState>((set) => ({
  sidebarCounts: null,
  statsByRange: {},
  recentOverviewLogs: null,
  reports: null,
  usersDirectory: null,
  logsByKey: {},
  contentSnapshot: null,
  rolesUsers: null,
  rolesSecurityLogs: null,

  setSidebarCounts: (data, userId, dataRevision) =>
    set({
      sidebarCounts: { data, fetchedAt: Date.now(), dataRevision, userId },
    }),

  setOverviewStats: (rangeDays, data, userId, dataRevision) =>
    set((state) => {
      const now = Date.now();
      return {
        statsByRange: {
          ...state.statsByRange,
          [rangeDays]: { data, fetchedAt: now, dataRevision, userId },
        },
        sidebarCounts: {
          data: {
            activeReports: data.reports.open + data.reports.investigating,
            urgentReports: data.reports.highOrCriticalOpen,
            logs24h: data.logs.last24h,
          },
          fetchedAt: now,
          dataRevision,
          userId,
        },
      };
    }),

  setRecentOverviewLogs: (data, userId, dataRevision) =>
    set({
      recentOverviewLogs: {
        data,
        fetchedAt: Date.now(),
        dataRevision,
        userId,
      },
    }),

  setReports: (data, userId, dataRevision) =>
    set({
      reports: { data, fetchedAt: Date.now(), dataRevision, userId },
    }),

  setUsersDirectory: (data, userId, dataRevision) =>
    set({
      usersDirectory: { data, fetchedAt: Date.now(), dataRevision, userId },
    }),

  setLogsPage: (key, data, userId, dataRevision) =>
    set((state) => {
      const next = { ...state.logsByKey };
      const keys = Object.keys(next);
      if (keys.length >= MAX_CACHED_LOG_PAGES && !(key in next)) {
        // Evict oldest entry
        let oldestKey = keys[0];
        let oldestTs = next[oldestKey]?.fetchedAt ?? Number.MAX_SAFE_INTEGER;
        for (const k of keys) {
          const ts = next[k]?.fetchedAt ?? Number.MAX_SAFE_INTEGER;
          if (ts < oldestTs) {
            oldestTs = ts;
            oldestKey = k;
          }
        }
        if (oldestKey) delete next[oldestKey];
      }
      next[key] = { data, fetchedAt: Date.now(), dataRevision, userId };
      return { logsByKey: next };
    }),

  setContentSnapshot: (data, userId, dataRevision) =>
    set({
      contentSnapshot: { data, fetchedAt: Date.now(), dataRevision, userId },
      rolesUsers: {
        data: data.users,
        fetchedAt: Date.now(),
        dataRevision,
        userId,
      },
      usersDirectory: {
        data: data.users,
        fetchedAt: Date.now(),
        dataRevision,
        userId,
      },
    }),

  setRolesUsers: (data, userId, dataRevision) =>
    set({
      rolesUsers: { data, fetchedAt: Date.now(), dataRevision, userId },
      usersDirectory: { data, fetchedAt: Date.now(), dataRevision, userId },
    }),

  setRolesSecurityLogs: (data, userId, dataRevision) =>
    set({
      rolesSecurityLogs: {
        data,
        fetchedAt: Date.now(),
        dataRevision,
        userId,
      },
    }),

  clearAll: () => {
    inFlightOpsRequests.clear();
    set({
      sidebarCounts: null,
      statsByRange: {},
      recentOverviewLogs: null,
      reports: null,
      usersDirectory: null,
      logsByKey: {},
      contentSnapshot: null,
      rolesUsers: null,
      rolesSecurityLogs: null,
    });
  },
}));
