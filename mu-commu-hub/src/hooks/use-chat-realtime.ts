"use client";

import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { EntityId } from "@/types";

const REALTIME_DEBOUNCE_MS = 120;
const LOCAL_ECHO_TTL_MS = 6_000;

interface RealtimeSubscriber {
  onEvent: () => void;
  bumpRevision: boolean;
}

interface SharedChannelEntry {
  channel: RealtimeChannel;
  subscribers: Set<RealtimeSubscriber>;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Module-level ref-counted channel registry keyed by `mu-chat:${userId}:${scopeKey}`.
 * Prevents duplicate Supabase Realtime channels for the same user/room across sibling
 * hooks or React Strict Mode remounts, and strictly calls `supabase.removeChannel(...)`
 * as soon as the final subscriber unmounts.
 */
const sharedChannels = new Map<string, SharedChannelEntry>();

/** Monotonic suffix so rapid `convA -> convB -> convA` switches never collide during async `removeChannel`. */
let channelSeq = 0;

/**
 * Short-lived registry of messages just sent by the local client so Realtime echoes
 * (both `messages` INSERT and the DB trigger's `conversations` UPDATE) do not cause
 * a redundant 5-query reload right after the optimistic/confirmed local update.
 */
const locallySentMessageIds = new Map<EntityId, number>();
const locallySentConvUpdates = new Map<
  EntityId,
  { createdAtMs: number; expiresAt: number }
>();

function pruneLocalEchoMaps(now: number): void {
  for (const [id, expiresAt] of locallySentMessageIds) {
    if (expiresAt <= now) locallySentMessageIds.delete(id);
  }
  for (const [convId, info] of locallySentConvUpdates) {
    if (info.expiresAt <= now) locallySentConvUpdates.delete(convId);
  }
}

export function registerLocallySentMessage(
  messageId: EntityId,
  conversationId: EntityId,
  createdAt: string,
): void {
  const now = Date.now();
  pruneLocalEchoMaps(now);
  const expiresAt = now + LOCAL_ECHO_TTL_MS;
  locallySentMessageIds.set(messageId, expiresAt);
  const createdAtMs = Date.parse(createdAt);
  if (!Number.isNaN(createdAtMs)) {
    locallySentConvUpdates.set(conversationId, { createdAtMs, expiresAt });
  }
}

function isLocalMessageEcho(payload: { new?: Record<string, unknown> }): boolean {
  const id = typeof payload.new?.id === "string" ? payload.new.id : null;
  if (!id) return false;
  const now = Date.now();
  const expiresAt = locallySentMessageIds.get(id);
  if (expiresAt && expiresAt > now) {
    locallySentMessageIds.delete(id);
    return true;
  }
  return false;
}

function isLocalConversationUpdateEcho(payload: {
  new?: Record<string, unknown>;
}): boolean {
  const convId = typeof payload.new?.id === "string" ? payload.new.id : null;
  const lastAt =
    typeof payload.new?.last_message_at === "string"
      ? payload.new.last_message_at
      : null;
  if (!convId || !lastAt) return false;
  const now = Date.now();
  const expected = locallySentConvUpdates.get(convId);
  if (!expected || expected.expiresAt <= now) return false;
  const lastAtMs = Date.parse(lastAt);
  if (
    !Number.isNaN(lastAtMs) &&
    Math.abs(lastAtMs - expected.createdAtMs) <= 1_500
  ) {
    locallySentConvUpdates.delete(convId);
    return true;
  }
  return false;
}

function notifyChannelSubscribers(channelKey: string): void {
  const entry = sharedChannels.get(channelKey);
  if (!entry) return;

  if (entry.timer !== null) {
    clearTimeout(entry.timer);
  }
  entry.timer = setTimeout(() => {
    entry.timer = null;
    const liveEntry = sharedChannels.get(channelKey);
    if (!liveEntry || liveEntry.subscribers.size === 0) return;

    let shouldBumpRevision = false;
    for (const sub of liveEntry.subscribers) {
      sub.onEvent();
      if (sub.bumpRevision) {
        shouldBumpRevision = true;
      }
    }
    if (shouldBumpRevision) {
      useUiStore.getState().bumpDataRevision();
    }
  }, REALTIME_DEBOUNCE_MS);
}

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
 * Live Supabase Realtime subscription hook strictly for active Chat/Messages
 * (`public.messages` & `public.conversations`). Never used for Likes, Follows, or feeds.
 *
 * - Complete no-op when `isSupabaseMode()` is `false` (zero overhead in local Dexie mode).
 * - Deduplicates channels by `(currentUserId, activeConversationId)` via ref-counting.
 * - Debounces rapid bursts (~120ms) and tears down channels cleanly on unmount / room change
 *   via `supabase.removeChannel(channel)` (React 19 Strict Mode safe).
 */
export function useChatRealtime(options: UseChatRealtimeOptions = {}): void {
  const {
    activeConversationId = null,
    onEvent,
    bumpRevision = true,
    enabled = true,
  } = options;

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
    const scopeKey = activeConversationId
      ? `thread:${activeConversationId}`
      : "global";
    const channelName = `mu-chat:${currentUserId}:${scopeKey}`;

    const subscriber: RealtimeSubscriber = {
      onEvent: () => {
        onEventRef.current?.();
      },
      bumpRevision,
    };

    let entry = sharedChannels.get(channelName);
    if (!entry) {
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

      const uniqueTopic = `${channelName}:${++channelSeq}`;
      const channel = supabase
        .channel(uniqueTopic)
        .on("postgres_changes", messageSubscriptionConfig, (payload) => {
          if (
            isLocalMessageEcho(payload as { new?: Record<string, unknown> })
          ) {
            return;
          }
          notifyChannelSubscribers(channelName);
        })
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "conversations",
          },
          () => {
            notifyChannelSubscribers(channelName);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "conversations",
          },
          (payload) => {
            if (
              isLocalConversationUpdateEcho(
                payload as { new?: Record<string, unknown> },
              )
            ) {
              return;
            }
            notifyChannelSubscribers(channelName);
          },
        )
        .subscribe();

      entry = {
        channel,
        subscribers: new Set<RealtimeSubscriber>(),
        timer: null,
      };
      sharedChannels.set(channelName, entry);
    }

    entry.subscribers.add(subscriber);

    return () => {
      const currentEntry = sharedChannels.get(channelName);
      if (!currentEntry) return;
      currentEntry.subscribers.delete(subscriber);
      if (currentEntry.subscribers.size === 0) {
        if (currentEntry.timer !== null) {
          clearTimeout(currentEntry.timer);
          currentEntry.timer = null;
        }
        sharedChannels.delete(channelName);
        void supabase.removeChannel(currentEntry.channel);
      }
    };
  }, [activeConversationId, bumpRevision, currentUserId, enabled]);
}
