"use client";

import { memo } from "react";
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

const ConversationRow = memo(function ConversationRow({
  item,
  isSelected,
  currentUserId,
  onSelect,
}: {
  item: EnrichedConversationItem;
  isSelected: boolean;
  currentUserId: EntityId;
  onSelect: (conversationId: EntityId) => void;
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
      onClick={() => onSelect(conversation.id)}
      className={cn(
        "group relative flex min-h-[68px] w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors duration-150",
        isSelected
          ? "bg-[#F4F6F9] dark:bg-[#18181B]"
          : "bg-transparent hover:bg-[#F6F8FB] dark:hover:bg-white/[0.04]",
      )}
    >
      {/* Crisp 2px Active Indicator Bar */}
      {isSelected && (
        <span
          aria-hidden="true"
          className="absolute top-3 bottom-3 left-0 w-[2px] rounded-r bg-[#17468C] dark:bg-[#FAFAFA]"
        />
      )}

      {/* Avatar or Quiet Group Monogram Tile */}
      <div className="relative shrink-0">
        {isGroup ? (
          <div className="flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
            {conversation.type === "event_group" ? (
              <CalendarDays
                className="size-4"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <Users className="size-4" strokeWidth={1.5} aria-hidden="true" />
            )}
          </div>
        ) : (
          <Avatar className="size-10 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
            {peerAvatarSrc && (
              <AvatarImage
                src={peerAvatarSrc}
                alt={displayTitle}
                loading="lazy"
              />
            )}
            <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
              {getInitials(displayTitle)}
            </AvatarFallback>
          </Avatar>
        )}
      </div>

      {/* Balanced 2-Line Body (12px Floor for Thai Diacritics) */}
      <div className="min-w-0 flex-1 space-y-1">
        {/* Line 1: Title + Relative Timestamp */}
        <div className="flex items-baseline justify-between gap-2">
          <p
            className={cn(
              "truncate text-sm",
              isSelected || unreadCount > 0
                ? "font-medium text-slate-900 dark:text-[#FAFAFA]"
                : "font-medium text-slate-800 dark:text-zinc-200",
            )}
          >
            {displayTitle}
          </p>
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              unreadCount > 0
                ? "font-medium text-[#17468C] dark:text-[#FAFAFA]"
                : "font-normal text-slate-400 dark:text-[#85858B]",
            )}
          >
            {timestamp}
          </span>
        </div>

        {/* Line 2: Quiet 6px-Dot Group Tag + Snippet/Draft + Unread Indicator */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {isGroup && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-slate-900/[0.08] bg-white px-1.5 py-0.5 text-xs leading-none font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    conversation.type === "event_group"
                      ? "bg-[#0D9488] dark:bg-emerald-400"
                      : "bg-[#17468C] dark:bg-zinc-400",
                  )}
                />
                <span>
                  {conversation.type === "event_group"
                    ? t.messages.eventShortBadge
                    : t.messages.teamShortBadge}
                </span>
              </span>
            )}

            {hasDraft ? (
              <p
                data-testid={`conversation-draft-${conversation.id}`}
                className="truncate text-xs font-normal text-slate-600 dark:text-zinc-300"
              >
                <span className="font-medium text-[#17468C] dark:text-[#FAFAFA]">
                  {t.messages.draftPrefix}
                </span>{" "}
                {draftText.trim()}
              </p>
            ) : (
              <p
                className={cn(
                  "flex min-w-0 items-center gap-1 truncate text-xs",
                  unreadCount > 0
                    ? "font-medium text-slate-800 dark:text-zinc-200"
                    : "font-normal text-slate-500 dark:text-[#85858B]",
                )}
              >
                {isPhotoOnlyPreview && (
                  <ImageIcon
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{previewText}</span>
              </p>
            )}
          </div>

          {unreadCount > 0 &&
            (unreadCount === 1 ? (
              <span
                data-testid={`conversation-unread-${conversation.id}`}
                aria-label={`${unreadCount} ${t.messages.unreadBadgeLabel}`}
                className="inline-flex size-2 shrink-0 rounded-full bg-[#17468C] dark:bg-[#FAFAFA]"
              >
                <span className="sr-only">1</span>
              </span>
            ) : (
              <span
                data-testid={`conversation-unread-${conversation.id}`}
                aria-label={`${unreadCount} ${t.messages.unreadBadgeLabel}`}
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[6px] bg-[#17468C] px-1.5 text-xs font-medium tabular-nums text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            ))}
        </div>
      </div>
    </button>
  );
});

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
      className="flex h-full min-h-0 w-full shrink-0 flex-col bg-white dark:bg-[#111114] md:w-[320px] md:border-r md:border-slate-900/[0.08] dark:md:border-white/[0.08] lg:w-[350px] xl:w-[370px]"
    >
      {/* Compact Inbox Header */}
      <div className="shrink-0 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h1
              data-testid="messages-inbox-heading"
              className="truncate text-xl font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.nav.messages}
            </h1>
            {totalUnreadCount > 0 && (
              <span
                data-testid="messages-inbox-unread-pill"
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[6px] bg-[#17468C] px-1.5 text-xs font-medium tabular-nums text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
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
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-slate-900/[0.08] bg-white text-slate-600 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
              >
                <SquarePen
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {t.messages.newChat}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Search & Concentric Segmented Filter Controls */}
      <div className="shrink-0 space-y-2.5 border-b border-slate-900/[0.08] px-4 pb-3 dark:border-white/[0.08]">
        <div className="relative flex h-10 items-center rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] transition-[background-color,border-color] duration-150 hover:border-slate-900/20 focus-within:border-[#17468C] focus-within:bg-white dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/[0.16] dark:focus-within:border-white/30">
          <Search
            className="pointer-events-none ml-3 size-4 shrink-0 text-slate-400 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <input
            type="search"
            data-testid="messages-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.messages.searchPlaceholder}
            aria-label={t.messages.searchPlaceholder}
            className="h-full min-w-0 flex-1 bg-transparent pr-2 pl-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-[#FAFAFA] dark:placeholder:text-[#85858B]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t.actions.close}
              className="mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-[6px] text-slate-400 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
            >
              <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label={t.nav.messages}
          className="grid grid-cols-3 gap-1 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] p-1 dark:border-white/[0.08] dark:bg-[#18181B]"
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
                  "h-8 rounded-[6px] px-2 text-xs font-medium transition-colors duration-150",
                  active
                    ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                    : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Conversation Rows */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 pb-4">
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
                    className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    <SquarePen
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
                onSelect={onSelectConversation}
              />
            ))}
            {hasMoreConversations && onLoadMoreConversations && (
              <div className="pt-2 pb-1 text-center">
                <button
                  type="button"
                  data-testid="messages-load-more-conversations-btn"
                  disabled={loadingMoreConversations}
                  onClick={onLoadMoreConversations}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-white px-4 text-xs font-medium text-slate-700 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] hover:text-slate-900 disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
                >
                  {loadingMoreConversations && (
                    <Loader2
                      className="size-3.5 animate-spin"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
