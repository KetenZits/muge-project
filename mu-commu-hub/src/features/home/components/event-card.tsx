"use client";

import { memo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { CreatorActionMenu } from "@/components/shared/creator-action-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import { chatService, eventService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  EventParticipationStatus,
  UserProfile,
} from "@/types";
import { formatShortDateChip, formatTimeRange } from "../date-utils";

export interface EventCardProps {
  event: CampusEvent;
  host?: UserProfile;
  isGoing: boolean;
  isBusy: boolean;
  onOpenDetail: (eventId: string) => void;
  onToggleRsvp: (
    event: CampusEvent,
    nextStatus: EventParticipationStatus,
  ) => void;
  onDeleted?: (eventId: string) => void;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export const EventCard = memo(function EventCard({
  event,
  host,
  isGoing,
  isBusy,
  onOpenDetail,
  onToggleRsvp,
  onDeleted,
}: EventCardProps) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const openEditEventModal = useUiStore((s) => s.openEditEventModal);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [openingChat, setOpeningChat] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const coverSrc = useMediaUrl(event.coverImageUrl);
  const hostAvatarSrc = useMediaUrl(host?.avatarUrl);

  const isCreator = Boolean(currentUser && currentUser.id === event.hostId);
  const dateChip = formatShortDateChip(event.startAt, locale);
  const timeRange = formatTimeRange(event.startAt, event.endAt, locale);
  const categoryLabel = t.events.categories[event.category];

  const isEnded = event.status === "ended" || event.status === "cancelled";
  const isFull =
    event.maxParticipants !== null &&
    event.currentParticipantsCount >= event.maxParticipants;

  const fillPercent =
    event.maxParticipants !== null && event.maxParticipants > 0
      ? Math.min(
          100,
          Math.round(
            (event.currentParticipantsCount / event.maxParticipants) * 100,
          ),
        )
      : null;

  const handleRsvpClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isBusy || isEnded) return;
    if (isGoing) {
      onToggleRsvp(event, "cancelled");
    } else if (!isFull) {
      onToggleRsvp(event, "going");
    }
  };

  const handleOpenEventChat = async (
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (openingChat) return;
    setOpeningChat(true);
    try {
      const res = await chatService.getOrCreateGroupConversation(
        "event_group",
        event.id,
        event.title,
      );
      if (res.success) {
        toast.info(t.events.eventChatReadyToast);
        router.push(
          `/messages?conversation=${encodeURIComponent(res.data.id)}`,
        );
      } else {
        toast.error(res.error.message || t.events.eventChatErrorToast);
      }
    } finally {
      setOpeningChat(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await eventService.deleteEvent(event.id);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.eventDeleteErrorToast);
        return;
      }
      setDeleteDialogOpen(false);
      onDeleted?.(event.id);
      bumpDataRevision();
      toast.success(t.creatorCrud.eventDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article
      data-testid={`event-card-${event.id}`}
      data-event-id={event.id}
      data-event-mode={event.mode}
      onClick={() => onOpenDetail(event.id)}
      className={cn(
        "group flex cursor-pointer flex-col overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[border-color] duration-150 hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none dark:hover:border-white/[0.16] sm:flex-row",
        isEnded && "opacity-75",
      )}
    >
      {/* Cover Frame */}
      <div className="relative h-44 w-full shrink-0 overflow-hidden bg-[#F4F6F9] dark:bg-[#18181B] sm:h-auto sm:w-44 md:w-48">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt={event.title}
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-[#F4F6F9] dark:bg-[#18181B]">
            <CalendarDays
              className="size-6 text-slate-400 dark:text-[#85858B]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
        )}

        {/* Quiet Dual-Mode Signature Badge */}
        <div className="absolute top-3 left-3">
          <span
            data-mode={event.mode}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-white/95 px-2 py-1 text-xs font-medium text-slate-800 backdrop-blur-xs dark:border-white/[0.10] dark:bg-[#111114]/95 dark:text-[#FAFAFA]"
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                event.mode === "casual"
                  ? "bg-[#0D9488] dark:bg-emerald-400"
                  : "bg-[#17468C] dark:bg-zinc-400",
              )}
            />
            <span>
              {event.mode === "casual" ? t.modes.casual : t.modes.serious}
            </span>
          </span>
        </div>

        {/* Archival Date Chip */}
        <div
          aria-hidden="true"
          className="absolute right-3 bottom-3 flex min-w-11 flex-col items-center rounded-[8px] border border-slate-900/[0.08] bg-white/95 px-2 py-1 text-center backdrop-blur-xs dark:border-white/[0.10] dark:bg-[#111114]/95"
        >
          <span className="text-xs leading-none font-normal text-slate-500 dark:text-[#85858B]">
            {dateChip.month}
          </span>
          <span className="mt-1 text-base leading-none font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
            {dateChip.day}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-2">
          {/* Date/Time + Category + Status + Creator Menu */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-slate-800 dark:text-zinc-200">
                <CalendarDays
                  className="size-3.5 shrink-0 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>
                  {dateChip.weekday}, {dateChip.day} {dateChip.month}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                <Clock
                  className="size-3.5 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{timeRange}</span>
              </span>
              <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                {categoryLabel}
              </span>

              {isEnded ? (
                <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]">
                  {event.status === "cancelled"
                    ? t.events.statusCancelled
                    : t.events.statusEnded}
                </span>
              ) : isFull && !isGoing ? (
                <span className="rounded-[6px] border border-amber-600/20 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                  {t.events.statusFull}
                </span>
              ) : null}
            </div>

            {isCreator && (
              <CreatorActionMenu
                testIdPrefix={`event-actions-${event.id}`}
                onEdit={() => openEditEventModal(event)}
                onDelete={() => setDeleteDialogOpen(true)}
                className="-mt-1 -mr-1"
              />
            )}
          </div>

          {/* Interactive Title */}
          <h3 className="text-base leading-snug font-medium text-slate-900 dark:text-[#FAFAFA]">
            <button
              type="button"
              lang={getTextLang(event.title)}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(event.id);
              }}
              className={cn(
                THAI_SAFE_WRAP,
                "line-clamp-2 text-left transition-colors duration-150 group-hover:text-[#17468C] dark:group-hover:text-white focus-visible:rounded-[6px]",
              )}
            >
              {event.title}
            </button>
          </h3>

          {/* Location */}
          <p className="flex items-center gap-1.5 text-[13px] leading-5 font-normal text-slate-500 dark:text-[#85858B]">
            <MapPin
              className="size-3.5 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="truncate">{event.location}</span>
          </p>

          {/* Host */}
          {host && (
            <div className="flex min-w-0 items-center gap-2 pt-0.5">
              <Avatar className="size-5 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                {hostAvatarSrc && (
                  <AvatarImage src={hostAvatarSrc} alt={host.displayName} />
                )}
                <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                  {getInitials(host.displayName)}
                </AvatarFallback>
              </Avatar>
              <span className="truncate text-xs font-medium text-slate-700 dark:text-zinc-200">
                {host.displayName}
              </span>
              <span className="hidden truncate text-xs font-normal text-slate-500 dark:text-[#85858B] sm:inline">
                · {host.faculty}
              </span>
            </div>
          )}
        </div>

        {/* Footer: Capacity Ledger + Quick Join / Going & Direct Chat */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/[0.08] pt-3 dark:border-white/[0.08]">
          <div className="min-w-0 flex-1">
            {/* Capacity Meter */}
            <div className="max-w-[220px] space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                <span className="inline-flex items-center gap-1.5">
                  <Users
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {event.maxParticipants !== null
                    ? `${event.currentParticipantsCount} / ${event.maxParticipants} ${t.events.spotsGoing}`
                    : `${event.currentParticipantsCount} ${t.events.spotsGoing} · ${t.events.unlimitedSpots}`}
                </span>
              </div>
              {fillPercent !== null && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#18181B]">
                  <div
                    className={cn(
                      "h-full w-full origin-left rounded-full transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                      isFull
                        ? "bg-amber-600 dark:bg-amber-400"
                        : event.mode === "casual"
                          ? "bg-[#0D9488] dark:bg-emerald-400"
                          : "bg-[#17468C] dark:bg-zinc-300",
                    )}
                    style={{ transform: `scaleX(${fillPercent / 100})` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 1-Click Quick Join / Going + Direct Event Chat Shortcut (Concentric 8px radius) */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isGoing && !isEnded && (
              <button
                type="button"
                data-testid={`event-chat-btn-${event.id}`}
                disabled={openingChat}
                onClick={(e) => {
                  void handleOpenEventChat(e);
                }}
                aria-label={t.events.chatShortcutAria}
                title={t.events.openEventChat}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-[background-color,border-color,color,transform] duration-150 hover:bg-[#E9EEF5] active:scale-[0.98] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
              >
                {openingChat ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <MessageCircle
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span>{t.events.chatShortcut}</span>
              </button>
            )}

            <button
              type="button"
              data-testid={`event-rsvp-btn-${event.id}`}
              disabled={isBusy || isEnded || (isFull && !isGoing)}
              onClick={handleRsvpClick}
              className={cn(
                "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
                isEnded
                  ? "border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-400 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]"
                  : isGoing
                    ? "border border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] hover:bg-[#17468C] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                    : isFull
                      ? "border border-amber-600/20 bg-amber-50 text-amber-800 opacity-80 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                      : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
              )}
            >
              {isBusy ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : isGoing && !isEnded ? (
                <Check
                  className="size-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              ) : null}
              <span>
                {isEnded
                  ? event.status === "cancelled"
                    ? t.events.statusCancelled
                    : t.events.statusEnded
                  : isGoing
                    ? t.events.rsvpGoing
                    : isFull
                      ? t.events.statusFull
                      : t.events.rsvpJoin}
              </span>
            </button>
          </div>
        </div>
      </div>

      {isCreator && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          title={t.creatorCrud.eventDeleteTitle}
          description={t.creatorCrud.eventDeleteDescription}
          targetLabel={event.title}
          isDeleting={deleting}
          onConfirm={handleConfirmDelete}
        />
      )}
    </article>
  );
});
