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
      className="flex min-h-12 items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.05]"
    >
      <Avatar className="size-9 shrink-0 ring-1 ring-slate-200/80 dark:ring-white/[0.10]">
        {avatarSrc && <AvatarImage src={avatarSrc} alt={member.displayName} />}
        <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
          {getInitials(member.displayName)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">
          {member.displayName}
        </p>
        <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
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
      className="group aspect-square overflow-hidden rounded-[10px] border border-[#E5EBF2] bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17468C] dark:border-white/[0.08] dark:bg-[#18181B] dark:focus-visible:outline-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="size-full object-cover transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none"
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
            <Avatar className="size-16 ring-2 ring-[#EEF4FC] dark:ring-white/[0.12]">
              {peerAvatarSrc && (
                <AvatarImage src={peerAvatarSrc} alt={peer.displayName} />
              )}
              <AvatarFallback className="bg-[#EEF4FC] text-base font-bold text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                {getInitials(peer.displayName)}
              </AvatarFallback>
            </Avatar>
            <h3 className="mt-3 text-base font-bold tracking-tight text-slate-900 dark:text-zinc-50">
              {peer.displayName}
            </h3>
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              @{peer.username}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-300">
              {peer.faculty} · {peer.major} · {t.common.yearPrefix} {peer.year}
            </p>
            {peer.bio && (
              <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                {peer.bio}
              </p>
            )}
            <Link
              href={`/profile/${encodeURIComponent(peer.username)}`}
              data-testid="thread-info-profile-link"
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#17468C] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <span>{t.messages.viewFullProfile}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col items-center text-center">
              <div
                className={cn(
                  "flex size-14 items-center justify-center rounded-2xl",
                  conversation.type === "event_group"
                    ? "bg-[#E6F4F4] text-[#0F766E] dark:bg-[#18181B] dark:text-zinc-200 dark:ring-1 dark:ring-white/[0.08]"
                    : "bg-[#E0E7FF] text-[#4338CA] dark:bg-[#18181B] dark:text-zinc-200 dark:ring-1 dark:ring-white/[0.08]",
                )}
              >
                {conversation.type === "event_group" ? (
                  <CalendarDays className="size-6" aria-hidden="true" />
                ) : (
                  <Users className="size-6" aria-hidden="true" />
                )}
              </div>
              <h3 className="mt-3 text-base font-bold tracking-tight text-slate-900 dark:text-zinc-50">
                {conversation.title || t.messages.eventGroupBadge}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {conversation.participantIds.length} {t.messages.participantsUnit}
              </p>
            </div>

            {referenceHref && (
              <Link
                href={referenceHref}
                className="flex min-h-11 items-center justify-between gap-2 rounded-[10px] border border-[#E5EBF2] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#17468C]/35 hover:bg-[#EEF4FC]/60 hover:text-[#17468C] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
              >
                <span>{referenceLabel}</span>
                <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        {/* Group Participants List */}
        {isGroup && (
          <div className="space-y-2 border-t border-[#E5EBF2] pt-4 dark:border-white/[0.08]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                {t.messages.membersLabel}
              </p>
              <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-zinc-400">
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
        <div className="space-y-2.5 border-t border-[#E5EBF2] pt-4 dark:border-white/[0.08]">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-zinc-100">
              <ImageIcon className="size-3.5 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
              <span>{t.messages.sharedPhotos}</span>
            </p>
            <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-zinc-400">
              {sharedPhotoMessages.length}
            </span>
          </div>

          {sharedPhotoMessages.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-zinc-500">{t.messages.noSharedPhotos}</p>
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

      {/* Subtle Report Action & Honest Local Demo Footer Note */}
      <div className="space-y-3 border-t border-[#E5EBF2] pt-4 dark:border-white/[0.08]">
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
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-[#E5EBF2] bg-white px-3.5 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
        >
          <Flag className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t.reports.reportConversation}</span>
        </button>

        <p className="text-center text-[11px] leading-relaxed text-slate-400 dark:text-zinc-500">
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
        className="flex h-full min-h-0 w-[300px] shrink-0 flex-col border-l border-[#E5EBF2] bg-white dark:border-white/[0.08] dark:bg-[#0D0D10]"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#E5EBF2] px-5 dark:border-white/[0.08]">
          <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
            {t.messages.threadInfo}
          </h2>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t.actions.close}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-[#18181B] dark:hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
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
        className="flex h-full w-full max-w-[340px] flex-col gap-0 bg-white p-0 dark:bg-[#111114]"
      >
        <SheetHeader className="shrink-0 border-b border-[#E5EBF2] px-5 py-4 pr-14 dark:border-white/[0.08]">
          <SheetTitle className="text-sm font-bold text-slate-900 dark:text-zinc-100">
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
