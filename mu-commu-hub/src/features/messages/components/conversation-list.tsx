"use client";

import {
  CalendarDays,
  Compass,
  Image as ImageIcon,
  MessageCircle,
  Search,
  SquarePen,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { Conversation, EntityId, Message, UserProfile } from "@/types";
import { formatConversationTimestamp } from "../draft-storage";

export type ConversationFilter = "all" | "direct" | "groups";

export interface EnrichedConversationItem {
  conversation: Conversation;
  peer?: UserProfile;
  displayTitle: string;
  subtitle: string;
  lastMessage?: Message;
  unreadCount: number;
  draftText: string;
}

export interface ConversationListProps {
  items: readonly EnrichedConversationItem[];
  totalCount: number;
  activeConversationId: EntityId | null;
  currentUserId: EntityId;
  filter: ConversationFilter;
  searchQuery: string;
  onFilterChange: (filter: ConversationFilter) => void;
  onSearchChange: (query: string) => void;
  onSelectConversation: (conversationId: EntityId) => void;
  onOpenNewChat: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function ConversationRow({
  item,
  isSelected,
  currentUserId,
  onSelect,
}: {
  item: EnrichedConversationItem;
  isSelected: boolean;
  currentUserId: EntityId;
  onSelect: () => void;
}) {
  const { t, locale } = useTranslation();
  const { conversation, peer, displayTitle, subtitle, lastMessage, unreadCount, draftText } =
    item;
  const peerAvatarSrc = useMediaUrl(peer?.avatarUrl);

  const isGroup = conversation.type !== "direct";
  const hasDraft = draftText.trim().length > 0 && !isSelected;

  const timestamp = formatConversationTimestamp(
    lastMessage?.createdAt ?? conversation.lastMessageAt,
    locale,
    t.messages.dateYesterday,
  );

  const previewText = lastMessage
    ? lastMessage.content
      ? lastMessage.senderId === currentUserId
        ? `${t.messages.youPrefix}: ${lastMessage.content}`
        : lastMessage.content
      : lastMessage.imageUrl
        ? `${lastMessage.senderId === currentUserId ? `${t.messages.youPrefix}: ` : ""}${t.messages.photoPreview}`
        : t.messages.noMessagesYet
    : t.messages.noMessagesYet;

  return (
    <button
      type="button"
      data-testid={`conversation-row-${conversation.id}`}
      data-conversation-type={conversation.type}
      data-unread-count={unreadCount}
      aria-current={isSelected ? "true" : undefined}
      onClick={onSelect}
      className={cn(
        "flex min-h-[76px] w-full items-start gap-3 border-b border-border-subtle/70 px-3.5 py-3 text-left transition-colors",
        isSelected
          ? "bg-[var(--tint-messages)]/90"
          : "bg-surface-card hover:bg-canvas/90",
      )}
    >
      {/* Avatar or Group Icon */}
      <div className="relative shrink-0 pt-0.5">
        {isGroup ? (
          <div
            className={cn(
              "flex size-11 items-center justify-center rounded-2xl",
              conversation.type === "event_group"
                ? "bg-brand-blue-tint text-brand-blue"
                : "bg-[var(--tint-connect)] text-[var(--accent-connect)]",
            )}
          >
            {conversation.type === "event_group" ? (
              <CalendarDays className="size-5" aria-hidden="true" />
            ) : (
              <Compass className="size-5" aria-hidden="true" />
            )}
          </div>
        ) : (
          <Avatar className="size-11 ring-1 ring-border-subtle">
            {peerAvatarSrc && (
              <AvatarImage src={peerAvatarSrc} alt={displayTitle} />
            )}
            <AvatarFallback className="bg-[var(--tint-messages)] text-xs font-bold text-[var(--accent-messages-text)]">
              {getInitials(displayTitle)}
            </AvatarFallback>
          </Avatar>
        )}
      </div>

      {/* Main Content */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <p
            className={cn(
              "truncate text-sm text-ink",
              unreadCount > 0 ? "font-bold" : "font-semibold",
            )}
          >
            {displayTitle}
          </p>
          <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-ink">
            {timestamp}
          </span>
        </div>

        {/* Subtle Group Tag or Peer Faculty Tag */}
        <div className="flex items-center gap-1.5">
          {isGroup ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                conversation.type === "event_group"
                  ? "bg-brand-blue-tint text-brand-blue"
                  : "bg-[var(--tint-connect)] text-[var(--accent-connect-text)]",
              )}
            >
              {conversation.type === "event_group"
                ? t.messages.eventGroupBadge
                : t.messages.teamGroupBadge}
            </span>
          ) : null}
          <span className="truncate text-[11px] text-muted-ink">{subtitle}</span>
        </div>

        {/* Last Message Snippet or Unsent Draft + Unread Badge */}
        <div className="flex items-center justify-between gap-2">
          {hasDraft ? (
            <p
              data-testid={`conversation-draft-${conversation.id}`}
              className="truncate text-xs italic text-[var(--accent-messages)]"
            >
              <span className="font-semibold not-italic">
                {t.messages.draftPrefix}
              </span>{" "}
              {draftText.trim()}
            </p>
          ) : (
            <p
              className={cn(
                "flex min-w-0 items-center gap-1 truncate text-xs",
                unreadCount > 0 ? "font-semibold text-ink" : "text-muted-ink",
              )}
            >
              {lastMessage?.imageUrl && !lastMessage.content && (
                <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{previewText}</span>
            </p>
          )}

          {unreadCount > 0 && (
            <span
              data-testid={`conversation-unread-${conversation.id}`}
              aria-label={`${unreadCount} ${t.messages.unreadBadgeLabel}`}
              className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-messages)] px-1.5 text-[11px] font-bold tabular-nums text-white"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

export function ConversationList({
  items,
  totalCount,
  activeConversationId,
  currentUserId,
  filter,
  searchQuery,
  onFilterChange,
  onSearchChange,
  onSelectConversation,
  onOpenNewChat,
}: ConversationListProps) {
  const { t } = useTranslation();

  const filterTabs: { id: ConversationFilter; label: string }[] = [
    { id: "all", label: t.messages.filterAll },
    { id: "direct", label: t.messages.filterDirect },
    { id: "groups", label: t.messages.filterGroups },
  ];

  return (
    <aside
      data-testid="conversation-list-pane"
      className="flex h-full min-h-0 flex-col border-border-subtle bg-surface-card md:border-r"
    >
      {/* Top Controls */}
      <div className="shrink-0 space-y-3 border-b border-border-subtle p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight text-ink">
            {t.nav.messages}
          </h2>
          <button
            type="button"
            data-testid="messages-new-chat-btn"
            onClick={onOpenNewChat}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent-messages)] px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <SquarePen className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.messages.newChat}</span>
          </button>
        </div>

        {/* Search Conversations */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-ink"
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="messages-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.messages.searchPlaceholder}
            aria-label={t.messages.searchPlaceholder}
            className="min-h-11 w-full rounded-xl border border-input bg-canvas/80 pr-9 pl-9 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-messages)] focus:bg-surface-card"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t.actions.close}
              className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-ink hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Filter Segmented Pills */}
        <div
          role="tablist"
          aria-label={t.nav.messages}
          className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`messages-filter-${tab.id}`}
                onClick={() => onFilterChange(tab.id)}
                className={cn(
                  "min-h-11 rounded-lg px-2 text-xs font-semibold transition-colors",
                  active
                    ? "bg-surface-card text-[var(--accent-messages-text)] shadow-xs"
                    : "text-muted-ink hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Conversation Rows */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={MessageCircle}
              title={
                totalCount === 0
                  ? t.messages.emptyInboxTitle
                  : t.messages.noSearchResultsTitle
              }
              description={
                totalCount === 0
                  ? t.messages.emptyInboxDescription
                  : t.messages.noSearchResultsDescription
              }
              action={
                totalCount === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenNewChat}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-messages)] px-4 text-sm font-semibold text-white hover:opacity-90"
                  >
                    <SquarePen className="size-4" aria-hidden="true" />
                    <span>{t.messages.newChat}</span>
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div data-testid="conversation-list-items">
            {items.map((item) => (
              <ConversationRow
                key={item.conversation.id}
                item={item}
                isSelected={activeConversationId === item.conversation.id}
                currentUserId={currentUserId}
                onSelect={() => onSelectConversation(item.conversation.id)}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
