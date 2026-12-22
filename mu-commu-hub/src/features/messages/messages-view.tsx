"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AlertCircle, RotateCcw, Send } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { MessagesRouteSkeleton } from "@/components/shared/loading-skeleton";
import {
  registerLocallySentMessage,
  useChatRealtime,
} from "@/hooks/use-chat-realtime";
import { useTranslation } from "@/hooks/use-translation";
import { syncUnreadCountTotal } from "@/hooks/use-unread-count";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { chatService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeRequest,
  isCacheFresh,
  isCacheUsableForUser,
  useDataCacheStore,
} from "@/stores/data-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type { Conversation, EntityId, Message, UserProfile } from "@/types";
import { ChatThread } from "./components/chat-thread";
import {
  ConversationList,
  type ConversationFilter,
  type EnrichedConversationItem,
} from "./components/conversation-list";
import { readChatDrafts, saveChatDraft } from "./draft-storage";

const NewChatModal = dynamic(
  () => import("./components/new-chat-modal").then((m) => m.NewChatModal),
  { ssr: false },
);

const MESSAGES_URL_DEFAULTS = {
  conversation: "",
};

const CONVERSATIONS_PAGE_SIZE = 30;
const MESSAGES_PAGE_SIZE = 40;
const EMPTY_MESSAGES: Message[] = [];

function mergeMessagesChronologically(
  existing: readonly Message[],
  incoming: readonly Message[],
): Message[] {
  if (existing.length === 0) {
    return [...incoming].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
  }
  const byId = new Map<EntityId, Message>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
}

function buildMessagePreview(message: Message): string {
  const trimmed = message.content.trim();
  if (trimmed) return trimmed.slice(0, 160);
  if (message.imageUrl) return "[Photo]";
  return "";
}

export function MessagesView() {
  const { t } = useTranslation();
  const [urlState, setUrlState] = useUrlState(MESSAGES_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const currentUserId = currentUser?.id ?? "u0";
  const activeConversationId = urlState.conversation.trim() || null;

  const [initialCache] = useState(() => {
    const entry = useDataCacheStore.getState().messages;
    return isCacheUsableForUser(entry, currentUserId) ? entry.data : null;
  });

  const [conversations, setConversations] = useState<Conversation[]>(
    () => initialCache?.conversations ?? [],
  );
  const [conversationsPage, setConversationsPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(
    () => initialCache?.hasMoreConversations ?? false,
  );
  const [loadingMoreConversations, setLoadingMoreConversations] =
    useState(false);

  const [messagesByConvId, setMessagesByConvId] = useState<
    Record<EntityId, Message[]>
  >(() => initialCache?.messagesByConvId ?? {});
  const [hasMoreMessagesByConvId, setHasMoreMessagesByConvId] = useState<
    Record<EntityId, boolean>
  >(() => initialCache?.hasMoreMessagesByConvId ?? {});
  const [loadingOlderConvId, setLoadingOlderConvId] = useState<EntityId | null>(
    null,
  );
  const [unreadByConvId, setUnreadByConvId] = useState<
    Record<EntityId, number>
  >(() => initialCache?.unreadByConvId ?? {});
  const [totalUnreadFromServer, setTotalUnreadFromServer] = useState(
    () => initialCache?.totalUnreadFromServer ?? 0,
  );

  const [usersById, setUsersById] = useState<Map<EntityId, UserProfile>>(
    () => new Map(initialCache?.usersById ?? []),
  );
  const [draftsByConvId, setDraftsByConvId] = useState<
    Record<EntityId, string>
  >({});
  const latestDraftsRef = useRef<Record<EntityId, string>>({});
  const draftsDirtyRef = useRef(false);

  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [newChatOpen, setNewChatOpen] = useState(false);

  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  // Single active Realtime channel for `/messages`: bumping `dataRevision` refreshes both this view and sidebar unread badge
  useChatRealtime({
    activeConversationId,
    enabled: authInitialized && Boolean(currentUser),
    bumpRevision: true,
  });

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      const cached = useDataCacheStore.getState().messages;
      const activeMissingFromCachedList = Boolean(
        activeConversationId &&
          !cached?.data.conversations.some((c) => c.id === activeConversationId),
      );
      const activeNeedsFetch = Boolean(
        activeConversationId &&
          (activeMissingFromCachedList ||
            !cached?.data.messagesByConvId[activeConversationId] ||
            (cached.data.unreadByConvId[activeConversationId] ?? 0) > 0),
      );
      if (
        retryCount === 0 &&
        conversationsPage === 1 &&
        !activeNeedsFetch &&
        isCacheFresh(cached, currentUserId, dataRevision) &&
        cached
      ) {
        setConversations(cached.data.conversations);
        setHasMoreConversations(cached.data.hasMoreConversations);
        setUnreadByConvId(cached.data.unreadByConvId);
        setTotalUnreadFromServer(cached.data.totalUnreadFromServer);
        setMessagesByConvId((prev) => ({
          ...cached.data.messagesByConvId,
          ...prev,
        }));
        setHasMoreMessagesByConvId((prev) => ({
          ...cached.data.hasMoreMessagesByConvId,
          ...prev,
        }));
        setUsersById(new Map(cached.data.usersById));
        const storedDrafts = readChatDrafts(currentUserId);
        latestDraftsRef.current = storedDrafts;
        draftsDirtyRef.current = false;
        setDraftsByConvId(storedDrafts);
        setLoading(false);
        return;
      }

      if (isCacheUsableForUser(cached, currentUserId)) {
        setConversations(cached.data.conversations);
        setHasMoreConversations(cached.data.hasMoreConversations);
        setUnreadByConvId(cached.data.unreadByConvId);
        setTotalUnreadFromServer(cached.data.totalUnreadFromServer);
        setUsersById(new Map(cached.data.usersById));
        setLoading(false);
      }

      setLoadError(null);
      const effectiveConvPageSize = Math.min(
        100,
        conversationsPage * CONVERSATIONS_PAGE_SIZE,
      );

      const dedupeKey = `messages:${currentUserId}:${activeConversationId ?? "inbox"}:${conversationsPage}:${dataRevision}:${retryCount}`;
      const result = await dedupeRequest(dedupeKey, async () => {
        // Zero N+1: fetch bounded conversations, lightweight unread counts, and ONLY the active thread's recent messages
        const [convRes, unreadRes, activeMsgRes] = await Promise.all([
          chatService.listConversations({
            page: 1,
            pageSize: effectiveConvPageSize,
          }),
          chatService.getUnreadCounts(),
          activeConversationId
            ? chatService.getMessages(activeConversationId, {
                pageSize: MESSAGES_PAGE_SIZE,
              })
            : Promise.resolve(null),
        ]);

        if (!convRes.success) {
          return { error: convRes.error.message } as const;
        }

        let loadedConversations = convRes.data.items;
        // Deep-link resilience: if `?conversation=<id>` is valid but older than Page 1 (30 threads), fetch it directly
        if (
          activeConversationId &&
          !loadedConversations.some((c) => c.id === activeConversationId)
        ) {
          const singleConvRes =
            await chatService.getConversationById(activeConversationId);
          if (singleConvRes.success && singleConvRes.data) {
            loadedConversations = [singleConvRes.data, ...loadedConversations];
          }
        }
        const nextUnreadMap: Record<EntityId, number> = unreadRes.success
          ? { ...unreadRes.data.byConversationId }
          : {};
        let nextTotalUnread = unreadRes.success ? unreadRes.data.total : 0;

        let activeMessages =
          activeMsgRes && activeMsgRes.success ? activeMsgRes.data.items : null;
        const activeHasMore =
          activeMsgRes && activeMsgRes.success
            ? activeMsgRes.data.hasMore
            : false;

        const sharedUsers = useDataCacheStore.getState().usersById;
        const userIdSet = new Set<EntityId>([currentUserId]);
        loadedConversations.forEach((conv) => {
          conv.participantIds.forEach((pid) => userIdSet.add(pid));
        });
        activeMessages?.forEach((m) => userIdSet.add(m.senderId));

        const missingUserIds = Array.from(userIdSet).filter(
          (id) => id !== currentUser?.id && !sharedUsers[id],
        );

        const unreadInActive = activeConversationId
          ? (nextUnreadMap[activeConversationId] ?? 0)
          : 0;
        const hasUnreadLoaded = Boolean(
          activeMessages?.some(
            (m) =>
              m.senderId !== currentUserId &&
              !m.readByIds.includes(currentUserId),
          ),
        );
        const shouldMarkRead = Boolean(
          activeConversationId &&
            activeMessages &&
            (unreadInActive > 0 || hasUnreadLoaded),
        );

        // Parallelize missing profile fetches and markAsRead (eliminates sequential waterfall)
        const [usersRes, readRes] = await Promise.all([
          missingUserIds.length > 0
            ? userService.getByIds(missingUserIds)
            : Promise.resolve(null),
          shouldMarkRead && activeConversationId
            ? chatService.markAsRead(activeConversationId)
            : Promise.resolve(null),
        ]);

        const nextUsersMap = new Map<EntityId, UserProfile>();
        if (currentUser) nextUsersMap.set(currentUser.id, currentUser);
        for (const id of userIdSet) {
          if (sharedUsers[id]) nextUsersMap.set(id, sharedUsers[id]);
        }
        if (usersRes && usersRes.success) {
          usersRes.data.forEach((u) => nextUsersMap.set(u.id, u));
        }

        let markedAnyRead = false;
        if (
          shouldMarkRead &&
          activeConversationId &&
          activeMessages &&
          readRes &&
          readRes.success
        ) {
          markedAnyRead = true;
          activeMessages = activeMessages.map((m) =>
            m.readByIds.includes(currentUserId)
              ? m
              : { ...m, readByIds: [...m.readByIds, currentUserId] },
          );
          nextTotalUnread = Math.max(0, nextTotalUnread - unreadInActive);
          delete nextUnreadMap[activeConversationId];
        }

        return {
          loadedConversations,
          hasMoreConversations: convRes.data.hasMore,
          nextUnreadMap,
          nextTotalUnread,
          activeMessages,
          activeHasMore,
          nextUsersMap,
          markedAnyRead,
        } as const;
      });
      if (cancelled) return;

      if (result.error !== undefined) {
        setLoadError(result.error);
        setLoading(false);
        return;
      }

      setConversations(result.loadedConversations);
      setHasMoreConversations(result.hasMoreConversations);
      setUnreadByConvId(result.nextUnreadMap);
      setTotalUnreadFromServer(result.nextTotalUnread);

      const prevCached = useDataCacheStore.getState().messages?.data;
      const nextMessagesByConv: Record<EntityId, Message[]> = {
        ...(prevCached?.messagesByConvId ?? {}),
      };
      const nextHasMoreByConv: Record<EntityId, boolean> = {
        ...(prevCached?.hasMoreMessagesByConvId ?? {}),
      };

      if (activeConversationId && result.activeMessages) {
        const loadedSlice = result.activeMessages;
        nextMessagesByConv[activeConversationId] = mergeMessagesChronologically(
          nextMessagesByConv[activeConversationId] ?? [],
          loadedSlice,
        );
        if (nextHasMoreByConv[activeConversationId] !== false) {
          nextHasMoreByConv[activeConversationId] = result.activeHasMore;
        }

        setMessagesByConvId((prev) => ({
          ...prev,
          [activeConversationId]: mergeMessagesChronologically(
            prev[activeConversationId] ?? [],
            loadedSlice,
          ),
        }));
        setHasMoreMessagesByConvId((prev) => {
          if (prev[activeConversationId] === false) return prev;
          return {
            ...prev,
            [activeConversationId]: result.activeHasMore,
          };
        });
      }

      useDataCacheStore.getState().setMessages(
        {
          conversations: result.loadedConversations,
          hasMoreConversations: result.hasMoreConversations,
          unreadByConvId: result.nextUnreadMap,
          totalUnreadFromServer: result.nextTotalUnread,
          messagesByConvId: nextMessagesByConv,
          hasMoreMessagesByConvId: nextHasMoreByConv,
          usersById: Array.from(result.nextUsersMap.entries()),
        },
        currentUserId,
        dataRevision,
      );

      setUsersById(result.nextUsersMap);
      const loadedDrafts = readChatDrafts(currentUserId);
      latestDraftsRef.current = loadedDrafts;
      draftsDirtyRef.current = false;
      setDraftsByConvId(loadedDrafts);
      setLoading(false);

      // Update sidebar/mobile unread badge directly without bumping `dataRevision` (prevents 2x reload loop)
      if (result.markedAnyRead) {
        syncUnreadCountTotal(
          currentUserId,
          result.nextTotalUnread,
          dataRevision,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authInitialized,
    currentUser,
    currentUserId,
    activeConversationId,
    conversationsPage,
    dataRevision,
    retryCount,
  ]);

  const enrichedItems: EnrichedConversationItem[] = useMemo(() => {
    return conversations.map((conv) => {
      const threadMsgs = messagesByConvId[conv.id] ?? [];
      const lastMessage =
        threadMsgs.length > 0 ? threadMsgs[threadMsgs.length - 1] : undefined;
      const unreadCount = unreadByConvId[conv.id] ?? 0;

      const isGroup = conv.type !== "direct";
      const peerId = !isGroup
        ? conv.participantIds.find((id) => id !== currentUserId)
        : undefined;
      const peer = peerId ? usersById.get(peerId) : undefined;

      const displayTitle = isGroup
        ? conv.title ||
          (conv.type === "event_group"
            ? t.messages.eventGroupBadge
            : t.messages.teamGroupBadge)
        : peer?.displayName || `@${peerId ?? "student"}`;

      const subtitle = isGroup
        ? `${conv.participantIds.length} ${t.messages.participantsUnit}`
        : peer
          ? `${peer.faculty} · ${t.common.yearPrefix} ${peer.year}`
          : "";

      return {
        conversation: conv,
        peer,
        displayTitle,
        subtitle,
        lastMessage,
        unreadCount,
        draftText: draftsByConvId[conv.id] ?? "",
      };
    });
  }, [
    conversations,
    messagesByConvId,
    unreadByConvId,
    usersById,
    currentUserId,
    draftsByConvId,
    t,
  ]);

  const totalUnreadCount = useMemo(() => {
    const visibleSum = enrichedItems.reduce(
      (sum, item) => sum + item.unreadCount,
      0,
    );
    return Math.max(visibleSum, totalUnreadFromServer);
  }, [enrichedItems, totalUnreadFromServer]);

  const filteredItems = useMemo(() => {
    const needle = searchQuery.trim().normalize("NFC").toLocaleLowerCase();
    return enrichedItems.filter((item) => {
      if (filter === "direct" && item.conversation.type !== "direct") {
        return false;
      }
      if (filter === "groups" && item.conversation.type === "direct") {
        return false;
      }
      if (!needle) return true;
      const searchableFields = [
        item.displayTitle,
        item.subtitle,
        item.peer?.username ?? "",
        item.lastMessage?.content ?? "",
        item.conversation.lastMessagePreview ?? "",
        item.draftText,
      ];
      return searchableFields.some((val) =>
        val.normalize("NFC").toLocaleLowerCase().includes(needle),
      );
    });
  }, [enrichedItems, filter, searchQuery]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const flushPendingDrafts = useCallback(() => {
    if (!draftsDirtyRef.current) return;
    draftsDirtyRef.current = false;
    setDraftsByConvId(latestDraftsRef.current);
  }, []);

  const handleSelectConversation = useCallback(
    (convId: EntityId) => {
      flushPendingDrafts();
      setUrlState({ conversation: convId });
    },
    [flushPendingDrafts, setUrlState],
  );

  const handleBackToList = useCallback(() => {
    flushPendingDrafts();
    setUrlState({ conversation: "" });
  }, [flushPendingDrafts, setUrlState]);

  const handleSearchChange = useCallback(
    (query: string) => {
      flushPendingDrafts();
      setSearchQuery(query);
    },
    [flushPendingDrafts],
  );

  const handleOpenNewChat = useCallback(() => {
    setNewChatOpen(true);
  }, []);

  const handleDraftChange = useCallback(
    (convId: EntityId, text: string) => {
      const updated = saveChatDraft(currentUserId, convId, text);
      latestDraftsRef.current = updated;
      if (text === "") {
        draftsDirtyRef.current = false;
        setDraftsByConvId(updated);
      } else {
        draftsDirtyRef.current = true;
      }
    },
    [currentUserId],
  );

  const handleLoadOlderMessages = useCallback(async () => {
    if (!activeConversationId || loadingOlderConvId === activeConversationId) {
      return;
    }
    const existing = messagesByConvId[activeConversationId] ?? [];
    const oldest = existing[0];
    if (!oldest) return;

    setLoadingOlderConvId(activeConversationId);
    try {
      const res = await chatService.getMessages(activeConversationId, {
        pageSize: MESSAGES_PAGE_SIZE,
        before: oldest.createdAt,
      });
      if (!res.success) return;

      const olderItems = res.data.items;
      setMessagesByConvId((prev) => ({
        ...prev,
        [activeConversationId]: mergeMessagesChronologically(
          olderItems,
          prev[activeConversationId] ?? [],
        ),
      }));
      setHasMoreMessagesByConvId((prev) => ({
        ...prev,
        [activeConversationId]: res.data.hasMore,
      }));

      // Fetch any sender profiles we don't already have cached
      const missingSenderIds = Array.from(
        new Set(
          olderItems
            .map((m) => m.senderId)
            .filter((senderId) => !usersById.has(senderId)),
        ),
      );
      if (missingSenderIds.length > 0) {
        const usersRes = await userService.getByIds(missingSenderIds);
        if (usersRes.success && usersRes.data.length > 0) {
          setUsersById((prev) => {
            const next = new Map(prev);
            usersRes.data.forEach((u) => next.set(u.id, u));
            return next;
          });
        }
      }
    } finally {
      setLoadingOlderConvId(null);
    }
  }, [activeConversationId, loadingOlderConvId, messagesByConvId, usersById]);

  const handleLoadMoreConversations = useCallback(async () => {
    if (loadingMoreConversations || !hasMoreConversations) return;
    setLoadingMoreConversations(true);
    try {
      const nextPage = conversationsPage + 1;
      const res = await chatService.listConversations({
        page: nextPage,
        pageSize: CONVERSATIONS_PAGE_SIZE,
      });
      if (!res.success) return;

      const nextItems = res.data.items;
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const merged = [...prev];
        for (const conv of nextItems) {
          if (!seen.has(conv.id)) {
            seen.add(conv.id);
            merged.push(conv);
          }
        }
        return merged;
      });
      setConversationsPage(nextPage);
      setHasMoreConversations(res.data.hasMore);

      const missingParticipantIds = Array.from(
        new Set(
          nextItems
            .flatMap((c) => c.participantIds)
            .filter((pid) => !usersById.has(pid)),
        ),
      );
      if (missingParticipantIds.length > 0) {
        const usersRes = await userService.getByIds(missingParticipantIds);
        if (usersRes.success && usersRes.data.length > 0) {
          setUsersById((prev) => {
            const next = new Map(prev);
            usersRes.data.forEach((u) => next.set(u.id, u));
            return next;
          });
        }
      }
    } finally {
      setLoadingMoreConversations(false);
    }
  }, [
    conversationsPage,
    hasMoreConversations,
    loadingMoreConversations,
    usersById,
  ]);

  const handleMessageSent = useCallback(
    (message: Message) => {
      // Suppress Realtime self-echo so sending a message never triggers a redundant full reload
      registerLocallySentMessage(
        message.id,
        message.conversationId,
        message.createdAt,
      );

      setMessagesByConvId((prev) => ({
        ...prev,
        [message.conversationId]: mergeMessagesChronologically(
          prev[message.conversationId] ?? [],
          [message],
        ),
      }));
      const preview = buildMessagePreview(message);
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === message.conversationId
            ? {
                ...c,
                lastMessageAt: message.createdAt,
                lastMessagePreview: preview || c.lastMessagePreview,
                updatedAt: message.createdAt,
              }
            : c,
        );
        next.sort(
          (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
        );
        return next;
      });

      // Keep the SWR messages cache immediately warm without bumping `dataRevision`
      const cachedEntry = useDataCacheStore.getState().messages;
      if (cachedEntry && cachedEntry.userId === currentUserId) {
        const prevData = cachedEntry.data;
        const nextConversations = prevData.conversations
          .map((c) =>
            c.id === message.conversationId
              ? {
                  ...c,
                  lastMessageAt: message.createdAt,
                  lastMessagePreview: preview || c.lastMessagePreview,
                  updatedAt: message.createdAt,
                }
              : c,
          )
          .sort(
            (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
          );
        useDataCacheStore.getState().setMessages(
          {
            ...prevData,
            conversations: nextConversations,
            messagesByConvId: {
              ...prevData.messagesByConvId,
              [message.conversationId]: mergeMessagesChronologically(
                prevData.messagesByConvId[message.conversationId] ?? [],
                [message],
              ),
            },
          },
          currentUserId,
          dataRevision,
        );
      }
    },
    [currentUserId, dataRevision],
  );

  const handleConversationCreated = useCallback(
    (conversation: Conversation) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversation.id);
        const next = exists ? prev : [conversation, ...prev];
        return [...next].sort(
          (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
        );
      });
      setUrlState({ conversation: conversation.id });
      bumpDataRevision();
    },
    [setUrlState, bumpDataRevision],
  );

  const handleLoadOlderSync = useCallback(() => {
    void handleLoadOlderMessages();
  }, [handleLoadOlderMessages]);

  const handleLoadMoreConversationsSync = useCallback(() => {
    void handleLoadMoreConversations();
  }, [handleLoadMoreConversations]);

  if (loading) {
    return <MessagesRouteSkeleton />;
  }

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          icon={AlertCircle}
          title={t.messages.loadErrorTitle}
          description={loadError}
          action={
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRetryCount((c) => c + 1);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <RotateCcw
                className="size-4"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.messages.retry}</span>
            </button>
          }
        />
      </div>
    );
  }

  const hasActiveThread = Boolean(activeConversation);

  return (
    <div
      data-testid="messages-workspace"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-[#F6F8FB] dark:bg-[#09090B]"
    >
      {/* Left Edge-to-Edge Inbox Rail (hidden on mobile when a thread overlay is open) */}
      <div
        className={cn(
          "h-full min-h-0 w-full shrink-0 md:w-auto",
          hasActiveThread ? "hidden md:flex" : "flex",
        )}
      >
        <ConversationList
          items={filteredItems}
          totalCount={conversations.length}
          totalUnreadCount={totalUnreadCount}
          activeConversationId={activeConversation?.id ?? null}
          currentUserId={currentUserId}
          filter={filter}
          searchQuery={searchQuery}
          onFilterChange={setFilter}
          onSearchChange={handleSearchChange}
          onSelectConversation={handleSelectConversation}
          onOpenNewChat={handleOpenNewChat}
          hasMoreConversations={hasMoreConversations}
          loadingMoreConversations={loadingMoreConversations}
          onLoadMoreConversations={handleLoadMoreConversationsSync}
        />
      </div>

      {/* Right Full-Bleed Thread Canvas (or True Full-Screen Mobile Overlay on < 768px) */}
      {activeConversation ? (
        <div
          data-testid="chat-thread-container"
          className="fixed inset-0 z-[45] flex h-dvh w-full flex-col bg-white dark:bg-[#09090B] md:static md:inset-auto md:z-auto md:h-full md:min-h-0 md:min-w-0 md:flex-1"
        >
          <ChatThread
            key={activeConversation.id}
            conversation={activeConversation}
            messages={messagesByConvId[activeConversation.id] ?? EMPTY_MESSAGES}
            currentUserId={currentUserId}
            usersById={usersById}
            draftText={draftsByConvId[activeConversation.id] ?? ""}
            hasMoreOlder={Boolean(
              hasMoreMessagesByConvId[activeConversation.id],
            )}
            loadingOlder={loadingOlderConvId === activeConversation.id}
            onLoadOlder={handleLoadOlderSync}
            onBack={handleBackToList}
            onDraftChange={handleDraftChange}
            onMessageSent={handleMessageSent}
          />
        </div>
      ) : (
        <div
          data-testid="messages-select-prompt"
          className="hidden h-full min-w-0 flex-1 flex-col items-center justify-center bg-[#F6F8FB] p-8 text-center dark:bg-[#09090B] md:flex"
        >
          <div className="mb-4 flex size-12 items-center justify-center rounded-[12px] border border-slate-900/[0.08] bg-white text-slate-600 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300">
            <Send className="size-5" strokeWidth={1.5} aria-hidden="true" />
          </div>
          <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.messages.emptyStateTitle}
          </h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
            {t.messages.selectConversationDescription}
          </p>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <span>{t.messages.sendMessageCta}</span>
          </button>
        </div>
      )}

      {newChatOpen && (
        <NewChatModal
          open={newChatOpen}
          currentUserId={currentUserId}
          onOpenChange={setNewChatOpen}
          onConversationReady={handleConversationCreated}
        />
      )}
    </div>
  );
}
