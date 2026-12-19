"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Flag,
  GraduationCap,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Pencil,
  Share2,
  Sparkles,
  Target,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { ModeBadge } from "@/components/shared/mode-badge";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import {
  chatService,
  communityService,
  eventService,
  userService,
} from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  Community,
  EntityId,
  EventParticipationStatus,
  UserProfile,
} from "@/types";
import { formatFullDate, formatTimeRange } from "../date-utils";

export interface EventDetailSheetProps {
  eventId: EntityId | null;
  initialEvent?: CampusEvent | null;
  isGoing: boolean;
  isRsvpBusy: boolean;
  refreshKey: number;
  onClose: () => void;
  onToggleRsvp: (
    event: CampusEvent,
    nextStatus: EventParticipationStatus,
  ) => Promise<void>;
}

interface ResolvedDetailData {
  forEventId: EntityId;
  event: CampusEvent | null;
  host: UserProfile | null;
  community: Community | null;
  participants: UserProfile[];
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function ParticipantRow({ user }: { user: UserProfile }) {
  const avatarSrc = useMediaUrl(user.avatarUrl);
  return (
    <Link
      href={`/profile/${user.username}`}
      className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-canvas"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar size="sm">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-brand-blue-tint text-[10px] font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <span className="truncate text-sm font-medium text-ink">
          {user.displayName}
        </span>
      </span>
      <span className="max-w-[45%] shrink-0 truncate rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-muted-ink">
        {user.faculty}
      </span>
    </Link>
  );
}

function StackedAvatar({ user }: { user: UserProfile }) {
  const avatarSrc = useMediaUrl(user.avatarUrl);
  return (
    <Avatar size="sm">
      {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
      <AvatarFallback className="bg-brand-blue-tint text-[10px] font-semibold text-brand-blue">
        {getInitials(user.displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

export function EventDetailSheet({
  eventId,
  initialEvent,
  isGoing,
  isRsvpBusy,
  refreshKey,
  onClose,
  onToggleRsvp,
}: EventDetailSheetProps) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openEditEventModal = useUiStore((s) => s.openEditEventModal);
  const openReportModal = useUiStore((s) => s.openReportModal);
  const [detail, setDetail] = useState<ResolvedDetailData | null>(null);
  const [openingChat, setOpeningChat] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;

    void (async () => {
      const eventRes = await eventService.getEventById(eventId);
      if (cancelled) return;

      const resolvedEvent = eventRes.success ? eventRes.data : null;
      if (!resolvedEvent) {
        setDetail({
          forEventId: eventId,
          event: null,
          host: null,
          community: null,
          participants: [],
        });
        return;
      }

      const [participantsRes, communitiesRes] = await Promise.all([
        eventService.getParticipants(eventId, { status: "going", pageSize: 50 }),
        resolvedEvent.communityId
          ? communityService.listCommunities({ pageSize: 50 })
          : Promise.resolve(null),
      ]);
      if (cancelled) return;

      const participantIds = participantsRes.success
        ? participantsRes.data.items.map((p) => p.userId)
        : [];
      const userIdsToFetch = [
        ...new Set([resolvedEvent.hostId, ...participantIds]),
      ];
      const usersRes = await userService.getByIds(userIdsToFetch);
      if (cancelled) return;

      const userMap = new Map(
        (usersRes.success ? usersRes.data : []).map((u) => [u.id, u]),
      );

      const host = userMap.get(resolvedEvent.hostId) ?? null;
      const participants = participantIds
        .map((id) => userMap.get(id))
        .filter((u): u is UserProfile => u !== undefined);

      const community =
        resolvedEvent.communityId && communitiesRes?.success
          ? (communitiesRes.data.items.find(
              (c) => c.id === resolvedEvent.communityId,
            ) ?? null)
          : null;

      setDetail({
        forEventId: eventId,
        event: resolvedEvent,
        host,
        community,
        participants,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [eventId, refreshKey, dataRevision]);

  const activeDetail = detail?.forEventId === eventId ? detail : null;
  const event = activeDetail ? activeDetail.event : (initialEvent ?? null);
  const loading = Boolean(eventId) && !activeDetail;

  const coverSrc = useMediaUrl(event?.coverImageUrl);
  const hostAvatarSrc = useMediaUrl(activeDetail?.host?.avatarUrl);

  const isEnded =
    event?.status === "ended" || event?.status === "cancelled";
  const isFull =
    event !== null &&
    event.maxParticipants !== null &&
    event.currentParticipantsCount >= event.maxParticipants;

  const fillPercent =
    event && event.maxParticipants !== null && event.maxParticipants > 0
      ? Math.min(
          100,
          Math.round(
            (event.currentParticipantsCount / event.maxParticipants) * 100,
          ),
        )
      : null;

  const handleOpenChat = async () => {
    if (!event || openingChat) return;
    setOpeningChat(true);
    try {
      const res = await chatService.getOrCreateGroupConversation(
        "event_group",
        event.id,
        event.title,
      );
      if (res.success) {
        toast.info(t.events.eventChatReadyToast);
        onClose();
        router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
      } else {
        toast.error(res.error.message || t.events.eventChatErrorToast);
      }
    } finally {
      setOpeningChat(false);
    }
  };

  const isCreator = Boolean(
    currentUser && event && currentUser.id === event.hostId,
  );

  const handleConfirmDelete = async () => {
    if (!event || deleting) return;
    setDeleting(true);
    try {
      const res = await eventService.deleteEvent(event.id);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.eventDeleteErrorToast);
        return;
      }
      setDeleteDialogOpen(false);
      onClose();
      bumpDataRevision();
      toast.success(t.creatorCrud.eventDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  const handleShare = async () => {
    if (!event || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/home?event=${encodeURIComponent(event.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t.events.shareCopiedToast);
    } catch {
      toast.error(t.events.shareErrorToast);
    }
  };

  return (
    <Sheet
      open={Boolean(eventId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        data-testid="event-detail-sheet"
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-border-subtle bg-surface-card p-0 data-[side=right]:sm:max-w-lg data-[side=right]:lg:max-w-xl"
      >
        {!event && loading ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <SheetTitle className="sr-only">{t.common.loading}</SheetTitle>
            <SheetDescription className="sr-only">
              {t.common.loading}
            </SheetDescription>
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-7 w-3/4 rounded-lg" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        ) : !event ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <SheetTitle className="text-lg font-semibold text-ink">
              {t.events.detailNotFound}
            </SheetTitle>
            <SheetDescription className="text-sm text-muted-ink">
              {t.home.noMatchingDescription}
            </SheetDescription>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 items-center rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {t.actions.close}
            </button>
          </div>
        ) : (
          <>
            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {/* Cover Header */}
              <div className="relative h-52 w-full overflow-hidden bg-canvas sm:h-56">
                {coverSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverSrc}
                    alt={event.title}
                    className="size-full object-cover"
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
                        className="size-12 text-mode-casual/70"
                        aria-hidden="true"
                      />
                    ) : (
                      <Target
                        className="size-12 text-mode-serious/70"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                )}

                <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
                  <ModeBadge mode={event.mode} className="shadow-xs" />
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold shadow-xs",
                      isEnded
                        ? "bg-zinc-800/90 text-white"
                        : isFull
                          ? "bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200"
                          : "bg-surface-card/95 text-brand-blue dark:bg-[#111114]/95 dark:text-zinc-100",
                    )}
                  >
                    {event.status === "cancelled"
                      ? t.events.statusCancelled
                      : event.status === "ended"
                        ? t.events.statusEnded
                        : isFull
                          ? t.events.statusFull
                          : t.events.statusUpcoming}
                  </span>
                </div>

                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label={t.events.detailCloseLabel}
                    className="absolute top-3 right-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-surface-card/90 text-ink shadow-sm backdrop-blur-xs transition-colors hover:bg-surface-card"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </SheetClose>
              </div>

              {/* Detail Content */}
              <div className="space-y-6 p-5 sm:p-6">
                {/* Title & Category */}
                <div className="space-y-2">
                  <SheetDescription className="inline-flex items-center rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-muted-ink">
                    {t.events.categories[event.category]}
                  </SheetDescription>
                  <SheetTitle className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                    {event.title}
                  </SheetTitle>
                </div>

                {/* 2x2 Key Info Grid */}
                <div className="grid grid-cols-1 gap-3 border-y border-border-subtle py-4 sm:grid-cols-2">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                      <CalendarDays className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-ink">
                        {t.events.detailDateTimeLabel}
                      </p>
                      <p className="text-sm font-semibold text-ink">
                        {formatFullDate(event.startAt, locale)}
                      </p>
                      <p className="text-xs tabular-nums text-muted-ink">
                        {formatTimeRange(event.startAt, event.endAt, locale)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                      <MapPin className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-ink">
                        {t.events.detailLocationLabel}
                      </p>
                      <p className="text-sm font-semibold text-ink">
                        {event.location}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                      <GraduationCap className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-ink">
                        {t.events.detailFacultyLabel}
                      </p>
                      <p className="text-sm font-semibold text-ink">
                        {event.facultyScope.toLocaleLowerCase() === "all"
                          ? t.events.allFaculties
                          : event.facultyScope}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                      <Users className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-medium text-muted-ink">
                        {t.events.detailCapacityLabel}
                      </p>
                      <p
                        data-testid="detail-capacity-text"
                        className="text-sm font-semibold tabular-nums text-ink"
                      >
                        {event.maxParticipants !== null
                          ? `${event.currentParticipantsCount} / ${event.maxParticipants} ${t.events.spotsGoing}`
                          : `${event.currentParticipantsCount} ${t.events.spotsGoing} · ${t.events.unlimitedSpots}`}
                      </p>
                      {fillPercent !== null && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              isFull
                                ? "bg-amber-600"
                                : event.mode === "casual"
                                  ? "bg-mode-casual"
                                  : "bg-mode-serious",
                            )}
                            style={{ width: `${fillPercent}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-ink">
                    {t.events.detailAboutHeading}
                  </h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-muted-ink">
                    {event.description}
                  </p>
                </div>

                {/* Host & Related Community */}
                <div className="space-y-3 border-t border-border-subtle pt-4">
                  {activeDetail?.host && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted-ink">
                        {t.events.detailHostedBy}
                      </p>
                      <Link
                        href={`/profile/${activeDetail.host.username}`}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-canvas/80 px-3 py-2.5 transition-colors hover:bg-brand-blue-tint/50"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <Avatar size="default">
                            {hostAvatarSrc && (
                              <AvatarImage
                                src={hostAvatarSrc}
                                alt={activeDetail.host.displayName}
                              />
                            )}
                            <AvatarFallback className="bg-brand-blue-tint font-semibold text-brand-blue dark:bg-white/[0.10] dark:text-zinc-100">
                              {getInitials(activeDetail.host.displayName)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-ink">
                              {activeDetail.host.displayName}
                            </span>
                            <span className="block truncate text-xs text-muted-ink">
                              {activeDetail.host.faculty} · {t.common.yearPrefix}{" "}
                              {activeDetail.host.year}
                            </span>
                          </span>
                        </span>
                        <ArrowUpRight
                          className="size-4 shrink-0 text-muted-ink"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  )}

                  {activeDetail?.community && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted-ink">
                        {t.events.detailCommunityLabel}
                      </p>
                      <Link
                        href={`/communities/${activeDetail.community.slug}`}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-[var(--tint-communities)] px-3.5 text-sm font-semibold text-[var(--accent-communities-text)] transition-colors hover:opacity-90"
                      >
                        <Users className="size-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {activeDetail.community.name}
                        </span>
                        <ArrowUpRight
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  )}
                </div>

                {/* Cross-Faculty Participants */}
                <div className="space-y-3 border-t border-border-subtle pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink">
                      {t.events.detailParticipantsHeading} (
                      <span className="tabular-nums">
                        {event.currentParticipantsCount}
                      </span>
                      )
                    </h3>
                    {activeDetail && activeDetail.participants.length > 0 && (
                      <AvatarGroup>
                        {activeDetail.participants.slice(0, 5).map((p) => (
                          <StackedAvatar key={p.id} user={p} />
                        ))}
                      </AvatarGroup>
                    )}
                  </div>

                  {loading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-10 w-full rounded-xl" />
                      <Skeleton className="h-10 w-full rounded-xl" />
                    </div>
                  ) : activeDetail && activeDetail.participants.length > 0 ? (
                    <div
                      data-testid="detail-participants-list"
                      className="divide-y divide-border-subtle/60"
                    >
                      {activeDetail.participants.map((participant) => (
                        <ParticipantRow key={participant.id} user={participant} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-ink">
                      {t.events.detailNoParticipants}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Action Footer */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border-subtle bg-surface-card px-5 py-4 sm:px-6">
              <button
                type="button"
                data-testid="detail-rsvp-btn"
                disabled={isRsvpBusy || isEnded || (isFull && !isGoing)}
                onClick={() => {
                  if (!event || isEnded) return;
                  void onToggleRsvp(event, isGoing ? "cancelled" : "going");
                }}
                className={cn(
                  "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-colors",
                  isEnded
                    ? "border border-border-subtle bg-canvas text-muted-ink opacity-70"
                    : isGoing
                      ? "border border-brand-blue bg-brand-blue-tint text-brand-blue hover:bg-brand-blue hover:text-white dark:border-white/25 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white dark:hover:text-zinc-950"
                      : isFull
                        ? "border border-amber-200 bg-amber-50 text-amber-900 opacity-80 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                        : "bg-brand-blue text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
                )}
              >
                {isRsvpBusy ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : isGoing && !isEnded ? (
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                ) : null}
                <span>
                  {isRsvpBusy
                    ? t.events.rsvpUpdating
                    : isEnded
                      ? event.status === "cancelled"
                        ? t.events.statusCancelled
                        : t.events.statusEnded
                      : isGoing
                        ? t.events.rsvpCancel
                        : isFull
                          ? t.events.statusFull
                          : t.events.rsvpJoin}
                </span>
              </button>

              {isGoing && !isEnded && (
                <button
                  type="button"
                  data-testid="detail-event-chat-btn"
                  disabled={openingChat}
                  onClick={() => {
                    void handleOpenChat();
                  }}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-border-subtle bg-canvas px-3.5 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white"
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
                  <span>{t.events.openEventChat}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="detail-share-btn"
                onClick={() => {
                  void handleShare();
                }}
                aria-label={t.events.shareEvent}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:bg-canvas hover:text-ink"
              >
                <Share2 className="size-4" aria-hidden="true" />
              </button>

              {isCreator && (
                <>
                  <button
                    type="button"
                    data-testid="detail-edit-event-btn"
                    onClick={() => openEditEventModal(event)}
                    aria-label={t.creatorCrud.edit}
                    title={t.creatorCrud.edit}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="detail-delete-event-btn"
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label={t.creatorCrud.delete}
                    title={t.creatorCrud.delete}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </>
              )}

              {!isCreator && currentUser && (
                <button
                  type="button"
                  data-testid="detail-report-event-btn"
                  onClick={() =>
                    openReportModal({
                      targetType: "event",
                      targetId: event.id,
                      targetLabel: event.title,
                      targetOwnerId: event.hostId,
                    })
                  }
                  aria-label={t.reports.reportEvent}
                  title={t.reports.reportEvent}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                >
                  <Flag className="size-4" aria-hidden="true" />
                </button>
              )}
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
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
