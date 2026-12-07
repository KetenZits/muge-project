"use client";

import { useCallback, useEffect, useState } from "react";
import { useChatRealtime } from "@/hooks/use-chat-realtime";
import { chatService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";

export interface UseUnreadCountResult {
  unreadCount: number;
  isLoading: boolean;
}

/**
 * Computes total unread chat messages across all conversations for the active
 * student strictly via `chatService`. Automatically re-evaluates whenever
 * `currentUser?.id` or `uiStore.dataRevision` changes (sending, reading,
 * switching demo users, or resetting demo data).
 */
export function useUnreadCount(): UseUnreadCountResult {
  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);

  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [realtimeTick, setRealtimeTick] = useState(0);

  const currentUserId = currentUser?.id ?? null;

  const handleRealtimeEvent = useCallback(() => {
    setRealtimeTick((n) => n + 1);
  }, []);

  useChatRealtime({
    enabled: authInitialized && Boolean(currentUserId),
    bumpRevision: false,
    onEvent: handleRealtimeEvent,
  });

  useEffect(() => {
    if (!authInitialized || !currentUserId) return;
    let cancelled = false;

    void (async () => {
      const convRes = await chatService.listConversations({ pageSize: 100 });
      if (cancelled) return;

      if (!convRes.success) {
        setIsLoading(false);
        return;
      }

      const conversations = convRes.data.items;
      if (conversations.length === 0) {
        setUnreadCount(0);
        setIsLoading(false);
        return;
      }

      const msgResults = await Promise.all(
        conversations.map((conv) =>
          chatService.getMessages(conv.id, { pageSize: 200 }),
        ),
      );
      if (cancelled) return;

      let total = 0;
      for (const res of msgResults) {
        if (!res.success) continue;
        for (const msg of res.data.items) {
          if (
            msg.senderId !== currentUserId &&
            !msg.readByIds.includes(currentUserId)
          ) {
            total += 1;
          }
        }
      }

      setUnreadCount(total);
      setIsLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, realtimeTick]);

  return { unreadCount, isLoading };
}
