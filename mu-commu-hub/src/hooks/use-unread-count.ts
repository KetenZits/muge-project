"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { chatService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";

export interface UseUnreadCountResult {
  unreadCount: number;
  isLoading: boolean;
}

const FOCUS_REFRESH_MIN_INTERVAL_MS = 15_000;

/**
 * Computes total unread chat messages across all conversations for the active
 * student via a single lightweight `chatService.getUnreadCounts()` query (zero N+1
 * message scans and zero idle Realtime connections outside `/messages`).
 *
 * Automatically refreshes on route navigation, `dataRevision` mutations (including
 * live Realtime events delivered by `MessagesView` while on `/messages`), user
 * changes, and throttled window focus.
 */
export function useUnreadCount(): UseUnreadCountResult {
  const pathname = usePathname();
  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);

  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [focusTick, setFocusTick] = useState(0);
  const lastFocusRefreshRef = useRef(0);

  const currentUserId = currentUser?.id ?? null;

  useEffect(() => {
    if (typeof window === "undefined" || !currentUserId) return;

    const handleFocus = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < FOCUS_REFRESH_MIN_INTERVAL_MS) {
        return;
      }
      lastFocusRefreshRef.current = now;
      setFocusTick((n) => n + 1);
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!authInitialized || !currentUserId) return;
    let cancelled = false;

    void (async () => {
      const res = await chatService.getUnreadCounts();
      if (cancelled) return;

      if (res.success) {
        setUnreadCount(res.data.total);
      }
      setIsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, pathname, dataRevision, focusTick]);

  return {
    unreadCount: currentUserId ? unreadCount : 0,
    isLoading: currentUserId ? isLoading : false,
  };
}
