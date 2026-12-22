"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { chatService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { EntityId } from "@/types";

export interface UseUnreadCountResult {
  unreadCount: number;
  isLoading: boolean;
}

const UNREAD_TTL_MS = 15_000;
const FOCUS_REFRESH_MIN_INTERVAL_MS = 15_000;

interface UnreadCountState {
  unreadCount: number;
  isLoading: boolean;
  userId: EntityId | null;
  dataRevision: number;
  fetchedAt: number;
  reset: () => void;
}

const useUnreadCountStore = create<UnreadCountState>((set) => ({
  unreadCount: 0,
  isLoading: true,
  userId: null,
  dataRevision: -1,
  fetchedAt: 0,
  reset: () =>
    set({
      unreadCount: 0,
      isLoading: false,
      userId: null,
      dataRevision: -1,
      fetchedAt: 0,
    }),
}));

let inFlightKey: string | null = null;
let inFlightPromise: Promise<void> | null = null;
let activeListeners = 0;
let lastFocusRefreshAt = 0;

function fetchUnreadCountShared(
  userId: EntityId,
  dataRevision: number,
  options?: { force?: boolean },
): void {
  const force = options?.force ?? false;
  const state = useUnreadCountStore.getState();

  const isSameContext =
    state.userId === userId && state.dataRevision === dataRevision;
  const isFresh =
    !force &&
    isSameContext &&
    state.fetchedAt > 0 &&
    Date.now() - state.fetchedAt < UNREAD_TTL_MS;

  if (isFresh) {
    return;
  }

  const requestKey = `${userId}:${dataRevision}:${force ? "f" : "s"}`;
  if (inFlightPromise && inFlightKey === requestKey) {
    return;
  }

  if (state.userId !== userId) {
    useUnreadCountStore.setState({ isLoading: true, userId });
  }

  inFlightKey = requestKey;
  inFlightPromise = (async () => {
    try {
      const res = await chatService.getUnreadCounts();
      // Ignore stale responses if the signed-in user changed mid-flight
      if (useAuthStore.getState().currentUser?.id !== userId) {
        return;
      }
      if (res.success) {
        useUnreadCountStore.setState({
          unreadCount: res.data.total,
          isLoading: false,
          userId,
          dataRevision,
          fetchedAt: Date.now(),
        });
      } else {
        useUnreadCountStore.setState({ isLoading: false });
      }
    } finally {
      if (inFlightKey === requestKey) {
        inFlightKey = null;
        inFlightPromise = null;
      }
    }
  })();
}

function handleSharedFocusOrVisibility(): void {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    return;
  }
  const { currentUser, isInitialized } = useAuthStore.getState();
  if (!isInitialized || !currentUser?.id) return;

  const now = Date.now();
  if (now - lastFocusRefreshAt < FOCUS_REFRESH_MIN_INTERVAL_MS) return;
  lastFocusRefreshAt = now;

  fetchUnreadCountShared(currentUser.id, useUiStore.getState().dataRevision, {
    force: true,
  });
}

/**
 * Updates the shared unread badge total directly (e.g. right after `MessagesView`
 * marks a thread read) without bumping `dataRevision` and causing a second fetch loop.
 */
export function syncUnreadCountTotal(
  userId: EntityId,
  total: number,
  dataRevision?: number,
): void {
  if (useAuthStore.getState().currentUser?.id !== userId) return;
  useUnreadCountStore.setState({
    unreadCount: Math.max(0, total),
    isLoading: false,
    userId,
    dataRevision: dataRevision ?? useUiStore.getState().dataRevision,
    fetchedAt: Date.now(),
  });
}

/** Clears cached unread count state immediately on sign-out, switch, or suspension. */
export function resetUnreadCountStore(): void {
  inFlightKey = null;
  inFlightPromise = null;
  lastFocusRefreshAt = 0;
  useUnreadCountStore.getState().reset();
}

/**
 * Shared, deduplicated unread chat message badge hook.
 * Both `AppSidebar` and `MobileBottomNav` subscribe to the same Zustand store and
 * reference-counted focus listener, issuing at most ONE `getUnreadCounts()` call
 * per `dataRevision` / 15s window instead of firing duplicate queries per route change.
 */
export function useUnreadCount(): UseUnreadCountResult {
  const currentUserId = useAuthStore((s) => s.currentUser?.id ?? null);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);

  const unreadCount = useUnreadCountStore((s) => s.unreadCount);
  const isLoading = useUnreadCountStore((s) => s.isLoading);
  const storeUserId = useUnreadCountStore((s) => s.userId);

  useEffect(() => {
    if (typeof window === "undefined" || !currentUserId) return;

    activeListeners += 1;
    if (activeListeners === 1) {
      window.addEventListener("focus", handleSharedFocusOrVisibility);
      document.addEventListener(
        "visibilitychange",
        handleSharedFocusOrVisibility,
      );
    }

    return () => {
      activeListeners = Math.max(0, activeListeners - 1);
      if (activeListeners === 0) {
        window.removeEventListener("focus", handleSharedFocusOrVisibility);
        document.removeEventListener(
          "visibilitychange",
          handleSharedFocusOrVisibility,
        );
      }
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!authInitialized || !currentUserId) return;
    fetchUnreadCountShared(currentUserId, dataRevision);
  }, [authInitialized, currentUserId, dataRevision]);

  if (!currentUserId || storeUserId !== currentUserId) {
    return {
      unreadCount: 0,
      isLoading: Boolean(currentUserId && isLoading),
    };
  }

  return { unreadCount, isLoading };
}
