"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Compass,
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

export interface ChatThreadProps {
  conversation: Conversation;
  messages: readonly Message[];
  currentUserId: EntityId;
  usersById: ReadonlyMap<EntityId, UserProfile>;
  draftText: string;
  onBack: () => void;
  onDraftChange: (conversationId: EntityId, text: string) => void;
  onMessageSent: (message: Message) => void;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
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
    <Avatar className={cn(sizeClass, "shrink-0 ring-1 ring-border-subtle")}>
      {src && <AvatarImage src={src} alt={user?.displayName ?? "Student"} />}
      <AvatarFallback className="bg-[var(--tint-messages)] text-[11px] font-bold text-[var(--accent-messages-text)]">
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
      className="group block overflow-hidden rounded-xl border border-black/10 bg-black/5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        className="max-h-60 w-auto max-w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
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
  onBack,
  onDraftChange,
  onMessageSent,
}: ChatThreadProps) {
  const { t, locale } = useTranslation();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [lightboxImageSrc, setLightboxImageSrc] = useState<string | null>(null);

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

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "end",
    });
  }, [conversation.id, messages.length]);

  return (
    <section
      data-testid="chat-thread-pane"
      data-conversation-id={conversation.id}
      className="flex h-full min-h-0 min-w-0 flex-col bg-surface-card"
    >
      {/* Thread Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface-card px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Mobile Back Button */}
          <button
            type="button"
            data-testid="chat-back-btn"
            onClick={onBack}
            aria-label={t.messages.backToList}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-canvas hover:text-ink md:hidden"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>

          {isGroup ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-xl",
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
              <div className="min-w-0">
                <h2
                  data-testid="chat-thread-title"
                  className="truncate text-sm font-bold text-ink sm:text-base"
                >
                  {headerTitle}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <Popover.Root>
                    <Popover.Trigger asChild>
                      <button
                        type="button"
                        data-testid="chat-members-trigger"
                        className="inline-flex min-h-7 items-center gap-1 rounded-full bg-canvas px-2 text-xs font-semibold text-muted-ink transition-colors hover:bg-[var(--tint-messages)] hover:text-[var(--accent-messages-text)]"
                      >
                        <Users className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {conversation.participantIds.length}{" "}
                          {t.messages.participantsUnit}
                        </span>
                      </button>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Content
                        align="start"
                        sideOffset={8}
                        data-testid="chat-members-popover"
                        className="z-50 w-72 rounded-2xl border border-border-subtle bg-surface-card p-3 shadow-lg"
                      >
                        <p className="mb-2 text-xs font-bold text-muted-ink">
                          {t.messages.membersLabel} (
                          {conversation.participantIds.length})
                        </p>
                        <div className="max-h-60 space-y-1 overflow-y-auto">
                          {participants.map((member) => (
                            <Link
                              key={member.id}
                              href={`/profile/${encodeURIComponent(member.username)}`}
                              className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-canvas"
                            >
                              <UserMiniAvatar user={member} sizeClass="size-8" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-ink">
                                  {member.displayName}
                                </p>
                                <p className="truncate text-[11px] text-muted-ink">
                                  {member.faculty} · {t.common.yearPrefix}{" "}
                                  {member.year}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      </Popover.Content>
                    </Popover.Portal>
                  </Popover.Root>
                </div>
              </div>
            </div>
          ) : peer ? (
            <Link
              href={`/profile/${encodeURIComponent(peer.username)}`}
              data-testid="chat-peer-profile-link"
              className="group flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl pr-2 transition-colors hover:bg-canvas/70"
            >
              <UserMiniAvatar user={peer} sizeClass="size-10" />
              <div className="min-w-0">
                <p
                  data-testid="chat-thread-title"
                  className="truncate text-sm font-bold text-ink group-hover:text-brand-blue sm:text-base"
                >
                  {peer.displayName}
                </p>
                <p className="truncate text-xs text-muted-ink">
                  {peer.faculty} · {t.common.yearPrefix} {peer.year}
                </p>
              </div>
            </Link>
          ) : (
            <div className="min-w-0">
              <h2
                data-testid="chat-thread-title"
                className="truncate text-sm font-bold text-ink sm:text-base"
              >
                {headerTitle}
              </h2>
            </div>
          )}
        </div>

        {/* Right Header Actions: View Event / View Listing + Local Demo Badge */}
        <div className="flex shrink-0 items-center gap-2">
          {referenceHref && (
            <Link
              href={referenceHref}
              data-testid="chat-reference-link"
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition-colors hover:border-[var(--accent-messages)]/40 hover:bg-[var(--tint-messages)] hover:text-[var(--accent-messages-text)]"
            >
              <span className="max-w-[110px] truncate sm:max-w-none">
                {referenceLabel}
              </span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}

          <span className="hidden rounded-full bg-[var(--tint-messages)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-messages-text)] xl:inline-flex">
            {t.messages.localDemoBadge}
          </span>
        </div>
      </header>

      {/* Scrollable Message Timeline */}
      <div
        data-testid="chat-messages-timeline"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#F8FAFD] px-3 py-4 sm:px-5"
      >
        <p className="text-center text-[11px] text-muted-ink">
          {t.messages.localDemoNotice}
        </p>

        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--tint-messages)] text-[var(--accent-messages)]">
              <MessageCircle className="size-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-ink">
              {t.messages.noMessagesYet}
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isOwn = msg.senderId === currentUserId;
            const sender = usersById.get(msg.senderId);
            const dayKey = getCalendarDayKey(msg.createdAt);
            const prevDayKey =
              idx > 0 ? getCalendarDayKey(messages[idx - 1].createdAt) : null;
            const showDateDivider = dayKey !== prevDayKey;
            const prevSenderSame =
              idx > 0 &&
              !showDateDivider &&
              messages[idx - 1].senderId === msg.senderId;

            return (
              <Fragment key={msg.id}>
                {showDateDivider && (
                  <div className="flex justify-center py-1.5">
                    <span className="rounded-full border border-border-subtle bg-surface-card px-3 py-0.5 text-[11px] font-semibold text-muted-ink">
                      {formatDateDividerLabel(
                        msg.createdAt,
                        locale,
                        t.messages.dateToday,
                        t.messages.dateYesterday,
                      )}
                    </span>
                  </div>
                )}

                <div
                  data-testid={`chat-message-${msg.id}`}
                  data-sender-own={isOwn ? "true" : "false"}
                  className={cn(
                    "flex items-end gap-2",
                    isOwn ? "justify-end" : "justify-start",
                  )}
                >
                  {/* Group chat sender avatar */}
                  {!isOwn && isGroup && (
                    <div className="w-8 shrink-0">
                      {!prevSenderSame && (
                        <Link
                          href={
                            sender
                              ? `/profile/${encodeURIComponent(sender.username)}`
                              : "#"
                          }
                          aria-label={sender?.displayName ?? "Student"}
                        >
                          <UserMiniAvatar user={sender} sizeClass="size-8" />
                        </Link>
                      )}
                    </div>
                  )}

                  <div
                    className={cn(
                      "flex max-w-[82%] flex-col gap-1 sm:max-w-[72%]",
                      isOwn ? "items-end" : "items-start",
                    )}
                  >
                    {/* Sender Name & Faculty in Group Chats */}
                    {!isOwn && isGroup && !prevSenderSame && sender && (
                      <div className="flex flex-wrap items-baseline gap-1.5 px-1">
                        <Link
                          href={`/profile/${encodeURIComponent(sender.username)}`}
                          className="text-xs font-semibold text-ink hover:text-brand-blue"
                        >
                          {sender.displayName}
                        </Link>
                        <span className="text-[11px] text-muted-ink">
                          {sender.faculty}
                        </span>
                      </div>
                    )}

                    {/* Message Bubble */}
                    <div
                      className={cn(
                        "space-y-2 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-2xs",
                        isOwn
                          ? "rounded-br-md bg-brand-blue text-white"
                          : "rounded-bl-md border border-border-subtle bg-surface-card text-ink",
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

                    {/* Timestamp */}
                    <span className="px-1 text-[11px] tabular-nums text-muted-ink">
                      {formatMessageTime(msg.createdAt, locale)}
                    </span>
                  </div>
                </div>
              </Fragment>
            );
          })
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer keyed per conversation + user so draft initializes cleanly */}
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
          className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-card border border-border-subtle bg-slate-950 p-3 text-white sm:max-w-3xl"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{t.messages.lightboxTitle}</DialogTitle>
            <DialogDescription>{t.messages.lightboxTitle}</DialogDescription>
          </DialogHeader>
          {lightboxImageSrc && (
            <div className="flex max-h-[82dvh] items-center justify-center overflow-hidden rounded-xl bg-black">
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
  );
}
