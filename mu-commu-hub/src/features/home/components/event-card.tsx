"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  Clock,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { CreatorActionMenu } from "@/components/shared/creator-action-menu";
import { ModeBadge } from "@/components/shared/mode-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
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

export function EventCard({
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
        router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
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
        "group flex cursor-pointer flex-col overflow-hidden rounded-[20px] border border-border-subtle bg-surface-card transition-all duration-200 hover:border-brand-blue/35 hover:shadow-md dark:hover:border-white/20 sm:flex-row",
        isEnded && "opacity-80",
      )}
    >
      {/* Thumbnail */}
      <div className="relative h-44 w-full shrink-0 overflow-hidden bg-canvas sm:h-auto sm:w-44 md:w-48">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt={event.title}
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className={cn(
              "flex size-full items-center justify-center",
              event.mode === "casual"
                ? "bg-gradient-to-br from-mode-casual-tint to-brand-blue-tint"
                : "bg-gradient-to-br from-mode-serious-tint to-brand-blue-tint",
            )}
          >
            {event.mode === "casual" ? (
              <Sparkles
                className="size-9 text-mode-casual/70"
                aria-hidden="true"
              />
            ) : (
              <Target
                className="size-9 text-mode-serious/70"
                aria-hidden="true"
              />
            )}
          </div>
        )}

        {/* Overlaid Mode Badge */}
        <div className="absolute top-3 left-3">
          <ModeBadge mode={event.mode} size="sm" className="shadow-xs" />
        </div>

        {/* Overlaid Date Chip */}
        <div
          aria-hidden="true"
          className="absolute right-3 bottom-3 flex min-w-11 flex-col items-center rounded-[8px] bg-surface-card/95 px-2 py-1 text-center shadow-xs backdrop-blur-xs dark:border dark:border-white/[0.10] dark:bg-[#111114]/95"
        >
          <span className="text-[10px] font-bold uppercase leading-none text-brand-blue dark:text-zinc-400">
            {dateChip.month}
          </span>
          <span className="mt-0.5 text-base font-bold leading-none tabular-nums text-ink">
            {dateChip.day}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-2">
          {/* Date/Time + Category + Status Pills + Creator Actions */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-brand-blue dark:text-zinc-200">
                <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {dateChip.weekday}, {dateChip.day} {dateChip.month}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums text-muted-ink">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{timeRange}</span>
              </span>
              <span className="rounded-full bg-canvas px-2.5 py-0.5 font-medium text-muted-ink">
                {categoryLabel}
              </span>

              {isEnded ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600 dark:bg-[#18181B] dark:text-zinc-400">
                  {event.status === "cancelled"
                    ? t.events.statusCancelled
                    : t.events.statusEnded}
                </span>
              ) : isGoing ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-blue-tint px-2.5 py-0.5 font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-white">
                  <Check className="size-3" aria-hidden="true" />
                  {t.events.rsvpGoing}
                </span>
              ) : isFull ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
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

          {/* Interactive Title Button (Keyboard Accessible Card Trigger) */}
          <h3 className="text-base font-bold tracking-tight text-ink sm:text-[17px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(event.id);
              }}
              className="line-clamp-2 text-left transition-colors group-hover:text-brand-blue dark:group-hover:text-white focus-visible:rounded-md"
            >
              {event.title}
            </button>
          </h3>

          {/* Location */}
          <p className="flex items-center gap-1.5 text-xs text-muted-ink sm:text-[13px]">
            <MapPin className="size-3.5 shrink-0 text-muted-ink" aria-hidden="true" />
            <span className="truncate">{event.location}</span>
          </p>
        </div>

        {/* Footer: Host + Capacity Bar + Quick RSVP */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border-subtle pt-3">
          <div className="min-w-0 flex-1 space-y-2">
            {/* Host Identity */}
            {host && (
              <div className="flex min-w-0 items-center gap-2">
                <Avatar size="sm">
                  {hostAvatarSrc && (
                    <AvatarImage src={hostAvatarSrc} alt={host.displayName} />
                  )}
                  <AvatarFallback className="bg-brand-blue-tint text-[10px] font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
                    {getInitials(host.displayName)}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate text-xs font-medium text-ink">
                  {host.displayName}
                </span>
                <span className="hidden truncate rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted-ink sm:inline-block">
                  {host.faculty}
                </span>
              </div>
            )}

            {/* Capacity Meter */}
            <div className="max-w-[220px] space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs tabular-nums text-muted-ink">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Users className="size-3.5 shrink-0" aria-hidden="true" />
                  {event.maxParticipants !== null
                    ? `${event.currentParticipantsCount} / ${event.maxParticipants} ${t.events.spotsGoing}`
                    : `${event.currentParticipantsCount} ${t.events.spotsGoing} · ${t.events.unlimitedSpots}`}
                </span>
              </div>
              {fillPercent !== null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas dark:bg-[#18181B]">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      isFull
                        ? "bg-amber-600"
                        : event.mode === "casual"
                          ? "bg-mode-casual dark:bg-emerald-400"
                          : "bg-mode-serious dark:bg-zinc-200",
                    )}
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 1-Click Quick Join / Going + Direct Event Chat Shortcut */}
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
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[#D4E2F4] bg-[#F0F6FF] px-3 text-sm font-semibold text-[#17468C] transition-colors hover:border-[#17468C] hover:bg-[#17468C] hover:text-white disabled:opacity-60 dark:border-white/[0.14] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/30 dark:hover:bg-white dark:hover:text-zinc-950"
              >
                {openingChat ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <MessageCircle
                    className="size-4 shrink-0"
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
                "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold transition-colors",
                isEnded
                  ? "border border-border-subtle bg-canvas text-muted-ink opacity-70"
                  : isGoing
                    ? "border border-brand-blue bg-brand-blue-tint text-brand-blue hover:bg-brand-blue hover:text-white dark:border-white/25 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white dark:hover:text-zinc-950"
                    : isFull
                      ? "border border-amber-200 bg-amber-50 text-amber-900 opacity-80 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                      : "bg-brand-blue text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
              )}
            >
              {isBusy ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : isGoing && !isEnded ? (
                <Check className="size-4 shrink-0" aria-hidden="true" />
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
}
