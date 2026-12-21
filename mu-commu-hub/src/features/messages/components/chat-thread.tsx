"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronUp,
  Info,
  Loader2,
  MessageCircle,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { Conversation, EntityId, Message, UserProfile } from "@/types";
import {
  formatDateDividerLabel,
  formatMessageTime,
  getCalendarDayKey,
} from "../draft-storage";
import { MessageComposer } from "./message-composer";
import { ThreadInfoPanel } from "./thread-info-panel";

export interface ChatThreadProps {
  conversation: Conversation;
  messages: readonly Message[];
  currentUserId: EntityId;
  usersById: ReadonlyMap<EntityId, UserProfile>;
  draftText: string;
  hasMoreOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  onBack: () => void;
  onDraftChange: (conversationId: EntityId, text: string) => void;
  onMessageSent: (message: Message) => void;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Returns true if a message consists solely of 1–3 emojis (with optional spaces),
 * allowing modern messenger-style large emoji rendering.
 */
function isEmojiOnlyMessage(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 24) return false;
  const compact = trimmed.replace(/\s+/g, "");
  const stripped = compact.replace(
    /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)/gu,
    "",
  );
  if (stripped.length > 0) return false;
  const matches = compact.match(
    /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)/gu,
  );
  return Boolean(matches && matches.length >= 1 && matches.length <= 3);
}

function UserMiniAvatar({
  user,
  sizeClass = "size-8",
}: {
  user?: UserProfile;
  sizeClass?: string;
}) {
  const src = useMediaUrl(user?.avatarUrl);
  return (
    <Avatar
      className={cn(
        sizeClass,
        "shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]",
      )}
    >
      {src && (
        <AvatarImage
          src={src}
          alt={user?.displayName ?? "Student"}
          loading="lazy"
        />
      )}
      <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
        {getInitials(user?.displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

function MessageAttachmentImage({
  imageUrl,
  alt,
  onOpen,
}: {
  imageUrl: string;
  alt: string;
  onOpen: (resolvedUrl: string) => void;
}) {
  const resolved = useMediaUrl(imageUrl);
  if (!resolved) return null;

  return (
    <button
      type="button"
      data-testid="chat-message-image-thumb"
      onClick={() => onOpen(resolved)}
      className="group block max-w-[260px] overflow-hidden rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17468C] dark:border-white/[0.08] dark:bg-[#18181B] dark:focus-visible:outline-white sm:max-w-[320px]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="max-h-64 w-auto max-w-full object-cover transition-transform duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02] motion-reduce:transition-none"
      />
    </button>
  );
}

export function ChatThread({
  conversation,
  messages,
  currentUserId,
  usersById,
  draftText,
  hasMoreOlder = false,
  loadingOlder = false,
  onLoadOlder,
  onBack,
  onDraftChange,
  onMessageSent,
}: ChatThreadProps) {
  const { t, locale } = useTranslation();
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollRestoreRef = useRef<{
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const [lightboxImageSrc, setLightboxImageSrc] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const isGroup = conversation.type !== "direct";
  const peerId = !isGroup
    ? conversation.participantIds.find((id) => id !== currentUserId)
    : undefined;
  const peer = peerId ? usersById.get(peerId) : undefined;

  const participants = conversation.participantIds
    .map((id) => usersById.get(id))
    .filter((u): u is UserProfile => Boolean(u));

  const headerTitle = isGroup
    ? conversation.title || t.messages.eventGroupBadge
    : peer?.displayName || t.nav.messages;

  const referenceHref =
    conversation.type === "event_group" && conversation.referenceId
      ? `/home?event=${encodeURIComponent(conversation.referenceId)}`
      : conversation.type === "team_group" && conversation.referenceId
        ? `/connect?listing=${encodeURIComponent(conversation.referenceId)}`
        : null;

  const referenceLabel =
    conversation.type === "event_group"
      ? t.messages.viewEvent
      : t.messages.viewListing;

  // Pre-compute smart consecutive sender grouping (same sender within 5 min on same day)
  const groupedMessages = useMemo(() => {
    return messages.map((msg, idx) => {
      const prev = idx > 0 ? messages[idx - 1] : null;
      const next = idx < messages.length - 1 ? messages[idx + 1] : null;

      const dayKey = getCalendarDayKey(msg.createdAt);
      const prevDayKey = prev ? getCalendarDayKey(prev.createdAt) : null;
      const nextDayKey = next ? getCalendarDayKey(next.createdAt) : null;

      const showDateDivider = dayKey !== prevDayKey;
      const currMs = Date.parse(msg.createdAt);
      const prevMs = prev ? Date.parse(prev.createdAt) : Number.NaN;
      const nextMs = next ? Date.parse(next.createdAt) : Number.NaN;

      const sameAsPrev =
        Boolean(prev) &&
        !showDateDivider &&
        prev!.senderId === msg.senderId &&
        Number.isFinite(currMs) &&
        Number.isFinite(prevMs) &&
        Math.abs(currMs - prevMs) <= GROUP_WINDOW_MS;

      const sameAsNext =
        Boolean(next) &&
        dayKey === nextDayKey &&
        next!.senderId === msg.senderId &&
        Number.isFinite(currMs) &&
        Number.isFinite(nextMs) &&
        Math.abs(nextMs - currMs) <= GROUP_WINDOW_MS;

      return {
        msg,
        showDateDivider,
        isGroupStart: !sameAsPrev,
        isGroupEnd: !sameAsNext,
      };
    });
  }, [messages]);

  const firstMessageId = messages.length > 0 ? messages[0]?.id ?? null : null;
  const lastMessageId =
    messages.length > 0 ? messages[messages.length - 1]?.id ?? null : null;

  // Preserve visual scroll anchor when prepending older messages
  useLayoutEffect(() => {
    const pending = pendingScrollRestoreRef.current;
    const container = timelineRef.current;
    if (!pending || !container) return;
    pendingScrollRestoreRef.current = null;
    const delta = container.scrollHeight - pending.scrollHeight;
    if (delta > 0) {
      container.scrollTop = pending.scrollTop + delta;
    }
  }, [firstMessageId, messages.length]);

  // Only auto-scroll to bottom when opening a conversation or receiving/sending a new bottom message
  useEffect(() => {
    if (!lastMessageId) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "end",
    });
  }, [conversation.id, lastMessageId]);

  const handleLoadOlderClick = () => {
    if (!onLoadOlder || loadingOlder) return;
    const container = timelineRef.current;
    if (container) {
      pendingScrollRestoreRef.current = {
        scrollHeight: container.scrollHeight,
        scrollTop: container.scrollTop,
      };
    }
    onLoadOlder();
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-white dark:bg-[#09090B]">
      <section
        data-testid="chat-thread-pane"
        data-conversation-id={conversation.id}
        className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-white dark:bg-[#09090B]"
      >
        {/* Clean Minimal 64px Thread Header */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-900/[0.08] bg-white px-3 dark:border-white/[0.08] dark:bg-[#111114] sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Mobile Full-Screen Back Arrow (< 768px) */}
            <button
              type="button"
              data-testid="chat-back-btn"
              onClick={onBack}
              aria-label={t.messages.backToList}
              className="-ml-1 inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA] md:hidden"
            >
              <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>

            {isGroup ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                  {conversation.type === "event_group" ? (
                    <CalendarDays
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <Users
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <h2
                    data-testid="chat-thread-title"
                    className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-[15px]"
                  >
                    {headerTitle}
                  </h2>
                  <button
                    type="button"
                    data-testid="chat-members-trigger"
                    onClick={() => setInfoOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-normal tabular-nums text-slate-500 transition-colors duration-150 hover:text-[#17468C] dark:text-[#85858B] dark:hover:text-[#FAFAFA]"
                  >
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
                      {conversation.participantIds.length}{" "}
                      {t.messages.participantsUnit}
                    </span>
                  </button>
                </div>
              </div>
            ) : peer ? (
              <Link
                href={`/profile/${encodeURIComponent(peer.username)}`}
                data-testid="chat-peer-profile-link"
                className="group flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] pr-2 transition-colors duration-150 hover:bg-[#F6F8FB] dark:hover:bg-white/[0.04]"
              >
                <UserMiniAvatar user={peer} sizeClass="size-10" />
                <div className="min-w-0">
                  <p
                    data-testid="chat-thread-title"
                    className="truncate text-sm font-medium text-slate-900 transition-colors duration-150 group-hover:text-[#17468C] dark:text-[#FAFAFA] dark:group-hover:text-white sm:text-[15px]"
                  >
                    {peer.displayName}
                  </p>
                  <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {peer.faculty} · {t.common.yearPrefix} {peer.year}
                  </p>
                </div>
              </Link>
            ) : (
              <div className="min-w-0">
                <h2
                  data-testid="chat-thread-title"
                  className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-[15px]"
                >
                  {headerTitle}
                </h2>
              </div>
            )}
          </div>

          {/* Right Header Actions: Event/Listing Link (groups) + Info (i) Toggle */}
          <div className="flex shrink-0 items-center gap-1.5">
            {referenceHref && (
              <Link
                href={referenceHref}
                data-testid="chat-reference-link"
                aria-label={referenceLabel}
                className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
              >
                <span className="hidden sm:inline">{referenceLabel}</span>
                <ArrowUpRight
                  className="size-3.5 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
            )}

            <button
              type="button"
              data-testid="chat-info-toggle-btn"
              aria-label={t.messages.threadInfo}
              aria-pressed={infoOpen}
              onClick={() => setInfoOpen((prev) => !prev)}
              className={cn(
                "inline-flex size-9 shrink-0 items-center justify-center rounded-[8px] border transition-colors duration-150",
                infoOpen
                  ? "border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] dark:border-white/25 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                  : "border-transparent text-slate-500 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]",
              )}
            >
              <Info className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Crisp Scrollable Message Timeline */}
        <div
          ref={timelineRef}
          data-testid="chat-messages-timeline"
          className="min-h-0 flex-1 overflow-y-auto bg-white px-4 py-5 dark:bg-[#09090B] sm:px-6"
        >
          {groupedMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 py-12 text-center">
              <div className="flex size-11 items-center justify-center rounded-[12px] border border-slate-900/[0.08] bg-[#F6F8FB] text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B]">
                <MessageCircle
                  className="size-5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.messages.noMessagesYet}
              </p>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-4xl flex-col">
              {hasMoreOlder && onLoadOlder && (
                <div className="mb-4 flex justify-center">
                  <button
                    type="button"
                    data-testid="chat-load-older-btn"
                    disabled={loadingOlder}
                    onClick={handleLoadOlderClick}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] hover:text-slate-900 disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    {loadingOlder ? (
                      <Loader2
                        className="size-3.5 animate-spin"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronUp
                        className="size-3.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {loadingOlder
                        ? t.messages.loadingOlderMessages
                        : t.messages.loadOlderMessages}
                    </span>
                  </button>
                </div>
              )}
              {groupedMessages.map(
                ({ msg, showDateDivider, isGroupStart, isGroupEnd }, idx) => {
                  const isOwn = msg.senderId === currentUserId;
                  const sender = usersById.get(msg.senderId);
                  const emojiOnly =
                    !msg.imageUrl &&
                    Boolean(msg.content) &&
                    isEmojiOnlyMessage(msg.content);
                  const imageOnly = Boolean(msg.imageUrl) && !msg.content;
                  const readByOther = msg.readByIds.some(
                    (id) => id !== currentUserId,
                  );

                  const bubbleRadius = isOwn
                    ? isGroupStart && isGroupEnd
                      ? "rounded-[12px] rounded-br-[4px]"
                      : isGroupStart
                        ? "rounded-[12px] rounded-br-[4px]"
                        : isGroupEnd
                          ? "rounded-[12px] rounded-tr-[4px]"
                          : "rounded-[12px] rounded-r-[4px]"
                    : isGroupStart && isGroupEnd
                      ? "rounded-[12px] rounded-tl-[4px]"
                      : isGroupStart
                        ? "rounded-[12px] rounded-tl-[4px]"
                        : isGroupEnd
                          ? "rounded-[12px] rounded-tl-[4px]"
                          : "rounded-[12px] rounded-l-[4px]";

                  return (
                    <Fragment key={msg.id}>
                      {showDateDivider && (
                        <div
                          data-testid="chat-date-divider"
                          className={cn(
                            "flex items-center gap-3",
                            idx === 0 ? "pb-4" : "py-5",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="h-px flex-1 bg-slate-900/[0.06] dark:bg-white/[0.06]"
                          />
                          <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2.5 py-0.5 text-xs font-normal tabular-nums text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B]">
                            {formatDateDividerLabel(
                              msg.createdAt,
                              locale,
                              t.messages.dateToday,
                              t.messages.dateYesterday,
                            )}
                          </span>
                          <span
                            aria-hidden="true"
                            className="h-px flex-1 bg-slate-900/[0.06] dark:bg-white/[0.06]"
                          />
                        </div>
                      )}

                      <div
                        data-testid={`chat-message-${msg.id}`}
                        data-sender-own={isOwn ? "true" : "false"}
                        data-group-start={isGroupStart ? "true" : "false"}
                        data-group-end={isGroupEnd ? "true" : "false"}
                        className={cn(
                          "flex items-start gap-2.5",
                          isOwn ? "justify-end" : "justify-start",
                          !showDateDivider &&
                            idx > 0 &&
                            (isGroupStart ? "mt-4" : "mt-1"),
                        )}
                      >
                        {/* Incoming Avatar Slot (top-aligned once beside sender name / first bubble) */}
                        {!isOwn && (
                          <div className="mt-0.5 w-8 shrink-0">
                            {isGroupStart && (
                              <Link
                                href={
                                  sender
                                    ? `/profile/${encodeURIComponent(sender.username)}`
                                    : "#"
                                }
                                aria-label={sender?.displayName ?? "Student"}
                              >
                                <UserMiniAvatar
                                  user={sender}
                                  sizeClass="size-8"
                                />
                              </Link>
                            )}
                          </div>
                        )}

                        <div
                          className={cn(
                            "flex max-w-[80%] flex-col sm:max-w-[70%]",
                            isOwn ? "items-end" : "items-start",
                          )}
                        >
                          {/* Group Chat Sender Name + Faculty (once at start of group, 12px floor) */}
                          {!isOwn && isGroup && isGroupStart && sender && (
                            <div className="mb-1 flex flex-wrap items-baseline gap-1.5 px-1">
                              <Link
                                href={`/profile/${encodeURIComponent(sender.username)}`}
                                className="text-xs font-medium text-slate-900 transition-colors duration-150 hover:text-[#17468C] dark:text-[#FAFAFA] dark:hover:text-white"
                              >
                                {sender.displayName}
                              </Link>
                              <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                                {sender.faculty}
                              </span>
                            </div>
                          )}

                          {/* Bubble Content */}
                          {emojiOnly ? (
                            <p
                              title={formatMessageTime(msg.createdAt, locale)}
                              className="px-1 py-0.5 text-3xl leading-none select-text"
                            >
                              {msg.content}
                            </p>
                          ) : imageOnly && msg.imageUrl ? (
                            <div title={formatMessageTime(msg.createdAt, locale)}>
                              <MessageAttachmentImage
                                imageUrl={msg.imageUrl}
                                alt={t.messages.lightboxTitle}
                                onOpen={(url) => setLightboxImageSrc(url)}
                              />
                            </div>
                          ) : (
                            <div
                              title={formatMessageTime(msg.createdAt, locale)}
                              className={cn(
                                "space-y-2 px-3.5 py-2.5 text-sm leading-relaxed font-normal",
                                bubbleRadius,
                                isOwn
                                  ? "bg-[#17468C] text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
                                  : "bg-[#F4F6F9] text-slate-900 dark:border dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA]",
                              )}
                            >
                              {msg.imageUrl && (
                                <MessageAttachmentImage
                                  imageUrl={msg.imageUrl}
                                  alt={msg.content || t.messages.lightboxTitle}
                                  onOpen={(url) => setLightboxImageSrc(url)}
                                />
                              )}

                              {msg.content && (
                                <p className="whitespace-pre-wrap break-words">
                                  {msg.content}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Compact Timestamp + Read Receipt (12px floor for Thai clarity) */}
                          {isGroupEnd && (
                            <div
                              className={cn(
                                "mt-1 flex items-center gap-1 px-1 text-xs font-normal tabular-nums text-slate-400 dark:text-[#85858B]",
                                isOwn ? "justify-end" : "justify-start",
                              )}
                            >
                              <span>
                                {formatMessageTime(msg.createdAt, locale)}
                              </span>
                              {isOwn &&
                                (readByOther ? (
                                  <CheckCheck
                                    className="size-3.5 text-[#17468C] dark:text-zinc-300"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Check
                                    className="size-3.5 text-slate-400 dark:text-[#85858B]"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                  />
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </Fragment>
                  );
                },
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Unified Single-Bar Message Composer */}
        <MessageComposer
          key={`${conversation.id}-${currentUserId}`}
          conversationId={conversation.id}
          initialDraft={draftText}
          onDraftChange={onDraftChange}
          onMessageSent={onMessageSent}
        />

        {/* Fullscreen Image Attachment Lightbox */}
        <Dialog
          open={Boolean(lightboxImageSrc)}
          onOpenChange={(open) => {
            if (!open) setLightboxImageSrc(null);
          }}
        >
          <DialogContent
            data-testid="chat-image-lightbox"
            className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-[16px] border border-white/[0.10] bg-[#09090B] p-3 text-[#FAFAFA] sm:max-w-3xl"
          >
            <DialogHeader className="sr-only">
              <DialogTitle>{t.messages.lightboxTitle}</DialogTitle>
              <DialogDescription>{t.messages.lightboxTitle}</DialogDescription>
            </DialogHeader>
            {lightboxImageSrc && (
              <div className="flex max-h-[82dvh] items-center justify-center overflow-hidden rounded-[10px] bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightboxImageSrc}
                  alt={t.messages.lightboxTitle}
                  data-testid="chat-lightbox-img"
                  className="max-h-[80dvh] w-auto max-w-full object-contain"
                />
              </div>
            )}
          </DialogContent>
        </Dialog>
      </section>

      {/* Toggleable Thread Info Panel (xl inline right panel / < xl Sheet drawer) */}
      <ThreadInfoPanel
        open={infoOpen}
        onOpenChange={setInfoOpen}
        conversation={conversation}
        peer={peer}
        participants={participants}
        messages={messages}
        referenceHref={referenceHref}
        referenceLabel={referenceLabel}
        onOpenImage={(url) => setLightboxImageSrc(url)}
      />
    </div>
  );
}
