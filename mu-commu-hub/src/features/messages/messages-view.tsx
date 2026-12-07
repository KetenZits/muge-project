"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RotateCcw, Send } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useChatRealtime } from "@/hooks/use-chat-realtime";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { chatService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { Conversation, EntityId, Message, UserProfile } from "@/types";
import { ChatThread } from "./components/chat-thread";
import {
  ConversationList,
  type ConversationFilter,
  type EnrichedConversationItem,
} from "./components/conversation-list";
import { NewChatModal } from "./components/new-chat-modal";
import { readChatDrafts, saveChatDraft } from "./draft-storage";

const MESSAGES_URL_DEFAULTS = {
  conversation: "",
};

export function MessagesView() {
  const { t } = useTranslation();
  const [urlState, setUrlState] = useUrlState(MESSAGES_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messagesByConvId, setMessagesByConvId] = useState<
    Record<EntityId, Message[]>
  >({});
  const [usersById, setUsersById] = useState<Map<EntityId, UserProfile>>(
    () => new Map(),
  );
  const [draftsByConvId, setDraftsByConvId] = useState<
    Record<EntityId, string>
  >({});

  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [newChatOpen, setNewChatOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [realtimeTick, setRealtimeTick] = useState(0);

  const currentUserId = currentUser?.id ?? "u0";
  const activeConversationId = urlState.conversation.trim() || null;

  const handleRealtimeChatEvent = useCallback(() => {
    setRealtimeTick((n) => n + 1);
  }, []);

  useChatRealtime({
    activeConversationId,
    enabled: authInitialized && Boolean(currentUser),
    bumpRevision: false,
    onEvent: handleRealtimeChatEvent,
  });

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      setLoadError(null);
      const convRes = await chatService.listConversations({ pageSize: 100 });
      if (cancelled) return;

      if (!convRes.success) {
        setLoadError(convRes.error.message);
        setLoading(false);
        return;
      }

      const loadedConversations = convRes.data.items;
      const msgResults = await Promise.all(
        loadedConversations.map((c) =>
          chatService.getMessages(c.id, { pageSize: 200 }),
        ),
      );
      if (cancelled) return;

      const nextMessagesMap: Record<EntityId, Message[]> = {};
      const userIdSet = new Set<EntityId>([currentUserId]);

      loadedConversations.forEach((conv, idx) => {
        conv.participantIds.forEach((pid) => userIdSet.add(pid));
        const res = msgResults[idx];
        const list = res?.success ? res.data.items : [];
        list.forEach((m) => userIdSet.add(m.senderId));
        nextMessagesMap[conv.id] = list;
      });

      const usersRes = await userService.getByIds(Array.from(userIdSet));
      if (cancelled) return;

      const nextUsersMap = new Map<EntityId, UserProfile>();
      if (currentUser) nextUsersMap.set(currentUser.id, currentUser);
      if (usersRes.success) {
        usersRes.data.forEach((u) => nextUsersMap.set(u.id, u));
      }

      // Mark active conversation read cleanly if it has unread messages
      let markedAnyRead = false;
      if (activeConversationId && nextMessagesMap[activeConversationId]) {
        const hasUnread = nextMessagesMap[activeConversationId].some(
          (m) =>
            m.senderId !== currentUserId &&
            !m.readByIds.includes(currentUserId),
        );
        if (hasUnread) {
          const readRes = await chatService.markAsRead(activeConversationId);
          if (cancelled) return;
          if (readRes.success) {
            markedAnyRead = true;
            nextMessagesMap[activeConversationId] = nextMessagesMap[
              activeConversationId
            ].map((m) =>
              m.readByIds.includes(currentUserId)
                ? m
                : { ...m, readByIds: [...m.readByIds, currentUserId] },
            );
          }
        }
      }

      setConversations(loadedConversations);
      setMessagesByConvId(nextMessagesMap);
      setUsersById(nextUsersMap);
      setDraftsByConvId(readChatDrafts(currentUserId));
      setLoading(false);

      if (markedAnyRead) {
        bumpDataRevision();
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
    dataRevision,
    retryCount,
    realtimeTick,
    bumpDataRevision,
  ]);

  const enrichedItems: EnrichedConversationItem[] = useMemo(() => {
    return conversations.map((conv) => {
      const threadMsgs = messagesByConvId[conv.id] ?? [];
      const lastMessage =
        threadMsgs.length > 0 ? threadMsgs[threadMsgs.length - 1] : undefined;
      const unreadCount = threadMsgs.filter(
        (m) =>
          m.senderId !== currentUserId && !m.readByIds.includes(currentUserId),
      ).length;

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
    usersById,
    currentUserId,
    draftsByConvId,
    t,
  ]);

  const totalUnreadCount = useMemo(
    () => enrichedItems.reduce((sum, item) => sum + item.unreadCount, 0),
    [enrichedItems],
  );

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

  const handleSelectConversation = useCallback(
    (convId: EntityId) => {
      setUrlState({ conversation: convId });
    },
    [setUrlState],
  );

  const handleBackToList = useCallback(() => {
    setUrlState({ conversation: "" });
  }, [setUrlState]);

  const handleDraftChange = useCallback(
    (convId: EntityId, text: string) => {
      const updated = saveChatDraft(currentUserId, convId, text);
      setDraftsByConvId(updated);
    },
    [currentUserId],
  );

  const handleMessageSent = useCallback(
    (message: Message) => {
      setMessagesByConvId((prev) => ({
        ...prev,
        [message.conversationId]: [
          ...(prev[message.conversationId] ?? []),
          message,
        ],
      }));
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === message.conversationId
            ? {
                ...c,
                lastMessageAt: message.createdAt,
                updatedAt: message.createdAt,
              }
            : c,
        );
        next.sort(
          (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
        );
        return next;
      });
      bumpDataRevision();
    },
    [bumpDataRevision],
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

  if (loading) {
    return (
      <div className="p-6">
        <PageSkeleton />
      </div>
    );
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
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#17468C] px-5 text-sm font-semibold text-white hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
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
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-white dark:bg-[#09090B]"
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
          onSearchChange={setSearchQuery}
          onSelectConversation={handleSelectConversation}
          onOpenNewChat={() => setNewChatOpen(true)}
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
            messages={messagesByConvId[activeConversation.id] ?? []}
            currentUserId={currentUserId}
            usersById={usersById}
            draftText={draftsByConvId[activeConversation.id] ?? ""}
            onBack={handleBackToList}
            onDraftChange={handleDraftChange}
            onMessageSent={handleMessageSent}
          />
        </div>
      ) : (
        <div
          data-testid="messages-select-prompt"
          className="hidden h-full min-w-0 flex-1 flex-col items-center justify-center bg-white p-8 text-center dark:bg-[#09090B] md:flex"
        >
          <div className="mb-4 flex size-16 items-center justify-center rounded-full border-2 border-slate-900/15 text-slate-800 dark:border-white/[0.12] dark:text-zinc-200">
            <Send className="size-7" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-50">
            {t.messages.emptyStateTitle}
          </h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500 dark:text-zinc-400">
            {t.messages.selectConversationDescription}
          </p>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#17468C] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <span>{t.messages.sendMessageCta}</span>
          </button>
        </div>
      )}

      <NewChatModal
        open={newChatOpen}
        currentUserId={currentUserId}
        onOpenChange={setNewChatOpen}
        onConversationReady={handleConversationCreated}
      />
    </div>
  );
}
