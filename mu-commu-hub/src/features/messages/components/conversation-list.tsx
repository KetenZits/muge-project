"use client";

import {
  CalendarDays,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Search,
  SquarePen,
  Users,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  totalUnreadCount: number;
  activeConversationId: EntityId | null;
  currentUserId: EntityId;
  filter: ConversationFilter;
  searchQuery: string;
  onFilterChange: (filter: ConversationFilter) => void;
  onSearchChange: (query: string) => void;
  onSelectConversation: (conversationId: EntityId) => void;
  onOpenNewChat: () => void;
  hasMoreConversations?: boolean;
  loadingMoreConversations?: boolean;
  onLoadMoreConversations?: () => void;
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
  const { conversation, peer, displayTitle, lastMessage, unreadCount, draftText } =
    item;
  const peerAvatarSrc = useMediaUrl(peer?.avatarUrl);

  const isGroup = conversation.type !== "direct";
  const hasDraft = draftText.trim().length > 0 && !isSelected;

  const timestamp = formatConversationTimestamp(
    lastMessage?.createdAt ?? conversation.lastMessageAt,
    locale,
    t.messages.dateYesterday,
  );

  const isPhotoOnlyPreview = lastMessage
    ? Boolean(lastMessage.imageUrl && !lastMessage.content)
    : conversation.lastMessagePreview === "[Photo]";

  const previewText = lastMessage
    ? lastMessage.content
      ? lastMessage.senderId === currentUserId
        ? `${t.messages.youPrefix}: ${lastMessage.content}`
        : lastMessage.content
      : lastMessage.imageUrl
        ? `${lastMessage.senderId === currentUserId ? `${t.messages.youPrefix}: ` : ""}${t.messages.photoPreview}`
        : t.messages.noMessagesYet
    : conversation.lastMessagePreview
      ? conversation.lastMessagePreview === "[Photo]"
        ? t.messages.photoPreview
        : conversation.lastMessagePreview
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
        "group relative flex min-h-16 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
        isSelected
          ? "bg-[#EEF4FC] dark:bg-white/[0.08]"
          : "bg-transparent hover:bg-slate-50 dark:hover:bg-white/[0.04]",
      )}
    >
      {/* Subtle Active Indicator Bar */}
      {isSelected && (
        <span
          aria-hidden="true"
          className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full bg-[#17468C] dark:bg-white"
        />
      )}

      {/* Circular Avatar or Distinct Group Icon */}
      <div className="relative shrink-0">
        {isGroup ? (
          <div
            className={cn(
              "flex size-11 items-center justify-center rounded-full",
              conversation.type === "event_group"
                ? "bg-[#E6F4F4] text-[#0F766E] dark:bg-[#18181B] dark:text-zinc-200 dark:ring-1 dark:ring-white/[0.08]"
                : "bg-[#E0E7FF] text-[#4338CA] dark:bg-[#18181B] dark:text-zinc-200 dark:ring-1 dark:ring-white/[0.08]",
            )}
          >
            {conversation.type === "event_group" ? (
              <CalendarDays className="size-5" aria-hidden="true" />
            ) : (
              <Users className="size-5" aria-hidden="true" />
            )}
          </div>
        ) : (
          <Avatar className="size-11 ring-1 ring-slate-200/80 dark:ring-white/[0.10]">
            {peerAvatarSrc && (
              <AvatarImage src={peerAvatarSrc} alt={displayTitle} />
            )}
            <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
              {getInitials(displayTitle)}
            </AvatarFallback>
          </Avatar>
        )}
      </div>

      {/* Tight 2-Line Body */}
      <div className="min-w-0 flex-1 space-y-0.5">
        {/* Line 1: Title + Relative Timestamp */}
        <div className="flex items-baseline justify-between gap-2">
          <p
            className={cn(
              "truncate text-sm",
              isSelected
                ? "font-bold text-[#17468C] dark:text-white"
                : unreadCount > 0
                  ? "font-bold text-slate-900 dark:text-zinc-50"
                  : "font-semibold text-slate-900 dark:text-zinc-200",
            )}
          >
            {displayTitle}
          </p>
          <span
            className={cn(
              "shrink-0 text-[11px] tabular-nums",
              unreadCount > 0
                ? "font-semibold text-[#17468C] dark:text-zinc-200"
                : "font-medium text-slate-400 dark:text-zinc-500",
            )}
          >
            {timestamp}
          </span>
        </div>

        {/* Line 2: Compact Group Micro-Tag (groups only) + Snippet/Draft + Unread Dot/Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {isGroup && (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center rounded-md px-1.5 py-0.2 text-[10px] font-semibold",
                  conversation.type === "event_group"
                    ? "bg-[#E6F4F4] text-[#0F766E] dark:bg-white/[0.08] dark:text-zinc-300"
                    : "bg-[#E0E7FF] text-[#4338CA] dark:bg-white/[0.08] dark:text-zinc-300",
                )}
              >
                {conversation.type === "event_group"
                  ? t.messages.eventShortBadge
                  : t.messages.teamShortBadge}
              </span>
            )}

            {hasDraft ? (
              <p
                data-testid={`conversation-draft-${conversation.id}`}
                className="truncate text-xs italic text-[#0369A1] dark:text-zinc-300"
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
                  unreadCount > 0
                    ? "font-semibold text-slate-800 dark:text-zinc-200"
                    : "text-slate-500 dark:text-zinc-400",
                )}
              >
                {isPhotoOnlyPreview && (
                  <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{previewText}</span>
              </p>
            )}
          </div>

          {unreadCount > 0 && (
            unreadCount === 1 ? (
              <span
                data-testid={`conversation-unread-${conversation.id}`}
                aria-label={`${unreadCount} ${t.messages.unreadBadgeLabel}`}
                className="inline-flex size-2.5 shrink-0 rounded-full bg-[#17468C] dark:bg-white"
              >
                <span className="sr-only">1</span>
              </span>
            ) : (
              <span
                data-testid={`conversation-unread-${conversation.id}`}
                aria-label={`${unreadCount} ${t.messages.unreadBadgeLabel}`}
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#17468C] px-1.5 text-[10px] font-bold tabular-nums text-white dark:bg-white dark:text-zinc-950"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )
          )}
        </div>
      </div>
    </button>
  );
}

export function ConversationList({
  items,
  totalCount,
  totalUnreadCount,
  activeConversationId,
  currentUserId,
  filter,
  searchQuery,
  onFilterChange,
  onSearchChange,
  onSelectConversation,
  onOpenNewChat,
  hasMoreConversations = false,
  loadingMoreConversations = false,
  onLoadMoreConversations,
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
      className="flex h-full min-h-0 w-full shrink-0 flex-col bg-white dark:bg-[#0D0D10] md:w-[320px] md:border-r md:border-[#E5EBF2] dark:md:border-white/[0.08] lg:w-[350px] xl:w-[370px]"
    >
      {/* Compact Inbox Header */}
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h1
              data-testid="messages-inbox-heading"
              className="truncate text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-50"
            >
              {t.nav.messages}
            </h1>
            {totalUnreadCount > 0 && (
              <span
                data-testid="messages-inbox-unread-pill"
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#17468C] px-1.5 text-[11px] font-bold tabular-nums text-white dark:bg-white dark:text-zinc-950"
              >
                {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
              </span>
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="messages-new-chat-btn"
                onClick={onOpenNewChat}
                aria-label={t.messages.newChat}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] border border-[#E5EBF2] bg-white text-slate-700 transition-colors hover:border-[#17468C]/35 hover:bg-slate-50 hover:text-[#17468C] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
              >
                <SquarePen className="size-[18px]" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {t.messages.newChat}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Sleek Search & Segmented Filter Controls */}
      <div className="shrink-0 space-y-2.5 px-4 pb-3">
        <div className="relative flex h-10 items-center rounded-[10px] border border-transparent bg-[#F4F6F9] transition-colors focus-within:border-[#17468C]/35 focus-within:bg-white dark:border-white/[0.08] dark:bg-[#18181B] dark:focus-within:border-white/30 dark:focus-within:bg-[#141418]">
          <Search
            className="pointer-events-none ml-3 size-4 shrink-0 text-slate-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="messages-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.messages.searchPlaceholder}
            aria-label={t.messages.searchPlaceholder}
            className="h-full min-w-0 flex-1 bg-transparent pr-2 pl-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t.actions.close}
              className="mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-[6px] text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-white/[0.08] dark:hover:text-zinc-200"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label={t.nav.messages}
          className="grid grid-cols-3 gap-1 rounded-[12px] bg-[#F4F6F9] p-1 dark:bg-[#18181B]"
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
                  "min-h-9 rounded-[8px] px-2 text-xs font-semibold transition-all",
                  active
                    ? "bg-white text-slate-900 shadow-xs dark:bg-white dark:text-zinc-950"
                    : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Conversation Rows */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {items.length === 0 ? (
          <div className="p-2">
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
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#17468C] px-5 text-sm font-semibold text-white hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <SquarePen className="size-4" aria-hidden="true" />
                    <span>{t.messages.newChat}</span>
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div data-testid="conversation-list-items" className="space-y-0.5">
            {items.map((item) => (
              <ConversationRow
                key={item.conversation.id}
                item={item}
                isSelected={activeConversationId === item.conversation.id}
                currentUserId={currentUserId}
                onSelect={() => onSelectConversation(item.conversation.id)}
              />
            ))}
            {hasMoreConversations && onLoadMoreConversations && (
              <div className="pt-2 pb-1 text-center">
                <button
                  type="button"
                  data-testid="messages-load-more-conversations-btn"
                  disabled={loadingMoreConversations}
                  onClick={onLoadMoreConversations}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-[#E5EBF2] bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/35 hover:text-[#17468C] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:text-white"
                >
                  {loadingMoreConversations && (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>
                    {loadingMoreConversations
                      ? t.common.loadingMore
                      : t.common.loadMore}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
