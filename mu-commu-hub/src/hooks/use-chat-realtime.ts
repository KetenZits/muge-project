"use client";

import { useEffect, useId, useRef } from "react";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { EntityId } from "@/types";

const REALTIME_DEBOUNCE_MS = 120;

export interface UseChatRealtimeOptions {
  /** Optional active conversation ID for scoped live message inserts. */
  activeConversationId?: EntityId | null;
  /** Optional callback triggered (debounced ~120ms) on incoming messages or conversation updates. */
  onEvent?: () => void;
  /** Whether to bump global `uiStore.dataRevision` on events (default `true`). */
  bumpRevision?: boolean;
  /** Enable or disable the subscription cleanly (default `true`). */
  enabled?: boolean;
}

/**
 * Live Supabase Realtime subscription hook for `public.messages` & `public.conversations`.
 *
 * - Complete no-op when `isSupabaseMode()` is `false` (zero overhead in local Dexie mode).
 * - Debounces rapid bursts (~120ms) and tears down channels cleanly on unmount / user change
 *   via `supabase.removeChannel(channel)` (React 19 Strict Mode safe).
 */
export function useChatRealtime(options: UseChatRealtimeOptions = {}): void {
  const {
    activeConversationId = null,
    onEvent,
    bumpRevision = true,
    enabled = true,
  } = options;

  const instanceId = useId();
  const currentUserId = useAuthStore((s) => s.currentUser?.id ?? null);
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!isSupabaseMode() || !enabled || !currentUserId) {
      return;
    }

    const supabase = getSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const scheduleNotify = () => {
      if (disposed) return;
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        if (disposed) return;
        onEventRef.current?.();
        if (bumpRevision) {
          useUiStore.getState().bumpDataRevision();
        }
      }, REALTIME_DEBOUNCE_MS);
    };

    const scopeKey = activeConversationId
      ? `thread:${activeConversationId}`
      : "global";
    const channelName = `mu-chat:${currentUserId}:${scopeKey}:${instanceId}`;

    const messageSubscriptionConfig = activeConversationId
      ? ({
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeConversationId}`,
        } as const)
      : ({
          event: "INSERT",
          schema: "public",
          table: "messages",
        } as const);

    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", messageSubscriptionConfig, () => {
        scheduleNotify();
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
        },
        () => {
          scheduleNotify();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
        },
        () => {
          scheduleNotify();
        },
      )
      .subscribe();

    return () => {
      disposed = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [activeConversationId, bumpRevision, currentUserId, enabled, instanceId]);
}
