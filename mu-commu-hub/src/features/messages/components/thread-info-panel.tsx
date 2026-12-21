"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Flag,
  Image as ImageIcon,
  Users,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import type { Conversation, Message, UserProfile } from "@/types";

export interface ThreadInfoPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: Conversation;
  peer?: UserProfile;
  participants: readonly UserProfile[];
  messages: readonly Message[];
  referenceHref: string | null;
  referenceLabel: string;
  onOpenImage: (resolvedUrl: string) => void;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function subscribeXlMedia(callback: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(min-width: 1280px)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getXlSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(min-width: 1280px)").matches;
}

function ParticipantRow({ member }: { member: UserProfile }) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(member.avatarUrl);

  return (
    <Link
      href={`/profile/${encodeURIComponent(member.username)}`}
      className="flex min-h-12 items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
    >
      <Avatar className="size-9 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
        {avatarSrc && (
          <AvatarImage
            src={avatarSrc}
            alt={member.displayName}
            loading="lazy"
          />
        )}
        <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
          {getInitials(member.displayName)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-slate-900 dark:text-[#FAFAFA]">
          {member.displayName}
        </p>
        <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
          {member.faculty} · {t.common.yearPrefix} {member.year}
        </p>
      </div>
    </Link>
  );
}

function SharedPhotoThumb({
  imageUrl,
  alt,
  onOpen,
}: {
  imageUrl: string;
  alt: string;
  onOpen: (resolved: string) => void;
}) {
  const resolved = useMediaUrl(imageUrl);
  if (!resolved) return null;

  return (
    <button
      type="button"
      data-testid="thread-info-shared-photo"
      onClick={() => onOpen(resolved)}
      className="group aspect-square overflow-hidden rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17468C] dark:border-white/[0.08] dark:bg-[#18181B] dark:focus-visible:outline-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="size-full object-cover transition-transform duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03] motion-reduce:transition-none"
      />
    </button>
  );
}

function ThreadInfoBody({
  conversation,
  peer,
  participants,
  messages,
  referenceHref,
  referenceLabel,
  onOpenImage,
}: Omit<ThreadInfoPanelProps, "open" | "onOpenChange">) {
  const { t } = useTranslation();
  const openReportModal = useUiStore((s) => s.openReportModal);
  const peerAvatarSrc = useMediaUrl(peer?.avatarUrl);
  const isGroup = conversation.type !== "direct";
  const reportLabel =
    (!isGroup && peer?.displayName) ||
    conversation.title ||
    t.messages.eventGroupBadge;

  const sharedPhotoMessages = messages.filter(
    (m): m is Message & { imageUrl: string } => Boolean(m.imageUrl),
  );

  return (
    <div className="flex flex-1 flex-col justify-between gap-6">
      <div className="space-y-6">
        {/* Identity / Group Summary */}
        {!isGroup && peer ? (
          <div className="flex flex-col items-center text-center">
            <Avatar className="size-16 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
              {peerAvatarSrc && (
                <AvatarImage
                  src={peerAvatarSrc}
                  alt={peer.displayName}
                  loading="lazy"
                />
              )}
              <AvatarFallback className="bg-[#EEF3FA] text-base font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                {getInitials(peer.displayName)}
              </AvatarFallback>
            </Avatar>
            <h3 className="mt-3 text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
              {peer.displayName}
            </h3>
            <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
              @{peer.username}
            </p>
            <p className="mt-1.5 text-xs font-normal text-slate-600 dark:text-zinc-300">
              {peer.faculty} · {peer.major} · {t.common.yearPrefix} {peer.year}
            </p>
            {peer.bio && (
              <p
                lang={getTextLang(peer.bio)}
                className={cn(
                  THAI_SAFE_WRAP,
                  "mt-2.5 line-clamp-3 text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]",
                )}
              >
                {peer.bio}
              </p>
            )}
            <Link
              href={`/profile/${encodeURIComponent(peer.username)}`}
              data-testid="thread-info-profile-link"
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <span>{t.messages.viewFullProfile}</span>
              <ArrowUpRight
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col items-center text-center">
              <div className="flex size-12 items-center justify-center rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                {conversation.type === "event_group" ? (
                  <CalendarDays
                    className="size-5"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <Users
                    className="size-5"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
              </div>
              <h3 className="mt-3 text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                {conversation.title || t.messages.eventGroupBadge}
              </h3>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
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
              </p>
            </div>

            {referenceHref && (
              <Link
                href={referenceHref}
                className="flex h-10 items-center justify-between gap-2 rounded-[10px] border border-slate-900/[0.10] bg-[#F6F8FB] px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#EDF3FB] hover:text-[#17468C] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
              >
                <span>{referenceLabel}</span>
                <ArrowUpRight
                  className="size-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </Link>
            )}
          </div>
        )}

        {/* Group Participants List */}
        {isGroup && (
          <div className="space-y-2 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.messages.membersLabel}
              </p>
              <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                {participants.length}
              </span>
            </div>
            <div
              data-testid="thread-info-participants"
              className="-mx-2 space-y-0.5"
            >
              {participants.map((member) => (
                <ParticipantRow key={member.id} member={member} />
              ))}
            </div>
          </div>
        )}

        {/* Shared Photos Grid */}
        <div className="space-y-2.5 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-[#FAFAFA]">
              <ImageIcon
                className="size-3.5 text-slate-500 dark:text-[#85858B]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.messages.sharedPhotos}</span>
            </p>
            <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
              {sharedPhotoMessages.length}
            </span>
          </div>

          {sharedPhotoMessages.length === 0 ? (
            <p className="text-xs font-normal text-slate-400 dark:text-[#85858B]">
              {t.messages.noSharedPhotos}
            </p>
          ) : (
            <div
              data-testid="thread-info-shared-photos"
              className="grid grid-cols-3 gap-1.5"
            >
              {sharedPhotoMessages.map((msg) => (
                <SharedPhotoThumb
                  key={msg.id}
                  imageUrl={msg.imageUrl}
                  alt={msg.content || t.messages.lightboxTitle}
                  onOpen={onOpenImage}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Subtle Report Action & Privacy Note */}
      <div className="space-y-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
        <button
          type="button"
          data-testid="thread-info-report-btn"
          onClick={() =>
            openReportModal({
              targetType: "conversation",
              targetId: conversation.id,
              targetLabel: reportLabel,
              ...(peer ? { targetOwnerId: peer.id } : {}),
            })
          }
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-3.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:border-rose-600/25 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-rose-500/35 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
        >
          <Flag
            className="size-3.5 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.reports.reportConversation}</span>
        </button>

        <p className="text-center text-xs leading-relaxed font-normal text-slate-400 dark:text-[#85858B]">
          {t.messages.infoDemoFooter}
        </p>
      </div>
    </div>
  );
}

/**
 * Toggleable Conversation Info Panel.
 * - Desktop `>= 1280px` (`xl:`): inline collapsible right sidebar (`300px`).
 * - Below `1280px`: Radix `Sheet` slide-over drawer so the chat stays spacious.
 */
export function ThreadInfoPanel({
  open,
  onOpenChange,
  conversation,
  peer,
  participants,
  messages,
  referenceHref,
  referenceLabel,
  onOpenImage,
}: ThreadInfoPanelProps) {
  const { t } = useTranslation();
  const isXlDesktop = useSyncExternalStore(
    subscribeXlMedia,
    getXlSnapshot,
    () => false,
  );

  if (!open) return null;

  if (isXlDesktop) {
    return (
      <aside
        data-testid="thread-info-panel"
        aria-label={t.messages.threadInfo}
        className="flex h-full min-h-0 w-[300px] shrink-0 flex-col border-l border-slate-900/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111114]"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-900/[0.08] px-5 dark:border-white/[0.08]">
          <h2 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.messages.threadInfo}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t.actions.close}
            className="inline-flex size-9 items-center justify-center rounded-[8px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
          >
            <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          <ThreadInfoBody
            conversation={conversation}
            peer={peer}
            participants={participants}
            messages={messages}
            referenceHref={referenceHref}
            referenceLabel={referenceLabel}
            onOpenImage={onOpenImage}
          />
        </div>
      </aside>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="thread-info-panel"
        className="flex h-full w-full max-w-[340px] flex-col gap-0 border-l border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114]"
      >
        <SheetHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08]">
          <SheetTitle className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.messages.threadInfo}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {t.messages.threadInfo}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
          <ThreadInfoBody
            conversation={conversation}
            peer={peer}
            participants={participants}
            messages={messages}
            referenceHref={referenceHref}
            referenceLabel={referenceLabel}
            onOpenImage={onOpenImage}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
