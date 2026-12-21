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
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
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
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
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
      className="flex min-h-11 items-center justify-between gap-3 rounded-[8px] px-2 py-2 transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
    >
      <span className="flex min-w-0 items-center gap-3">
        <Avatar className="size-8 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <span className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
          {user.displayName}
        </span>
      </span>
      <span className="max-w-[45%] shrink-0 truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
        {user.faculty}
      </span>
    </Link>
  );
}

function StackedAvatar({ user }: { user: UserProfile }) {
  const avatarSrc = useMediaUrl(user.avatarUrl);
  return (
    <Avatar className="size-7 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
      {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
      <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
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

  const isEnded = event?.status === "ended" || event?.status === "cancelled";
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
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] data-[side=right]:sm:max-w-lg data-[side=right]:lg:max-w-xl"
      >
        {!event && loading ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <SheetTitle className="sr-only">{t.common.loading}</SheetTitle>
            <SheetDescription className="sr-only">
              {t.common.loading}
            </SheetDescription>
            <Skeleton className="h-48 w-full rounded-[12px]" />
            <Skeleton className="h-7 w-3/4 rounded-[8px]" />
            <Skeleton className="h-24 w-full rounded-[10px]" />
            <Skeleton className="h-32 w-full rounded-[10px]" />
          </div>
        ) : !event ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <SheetTitle className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
              {t.events.detailNotFound}
            </SheetTitle>
            <SheetDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
              {t.home.noMatchingDescription}
            </SheetDescription>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              {t.actions.close}
            </button>
          </div>
        ) : (
          <>
            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {/* Cover Header */}
              <div className="relative h-52 w-full overflow-hidden bg-[#F4F6F9] dark:bg-[#18181B] sm:h-56">
                {coverSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverSrc}
                    alt={event.title}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-[#F4F6F9] dark:bg-[#18181B]">
                    <CalendarDays
                      className="size-8 text-slate-400 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </div>
                )}

                <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
                  <span
                    data-mode={event.mode}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-800 backdrop-blur-xs dark:border-white/[0.10] dark:bg-[#111114]/95 dark:text-[#FAFAFA]"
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
                      {event.mode === "casual"
                        ? t.modes.casual
                        : t.modes.serious}
                    </span>
                  </span>

                  <span
                    className={cn(
                      "rounded-[6px] border px-2.5 py-1 text-xs font-medium backdrop-blur-xs",
                      isEnded
                        ? "border-slate-900/[0.08] bg-slate-900/85 text-white dark:border-white/[0.10] dark:bg-[#18181B]/95 dark:text-zinc-300"
                        : isFull
                          ? "border-amber-600/25 bg-amber-50/95 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/20 dark:text-amber-200"
                          : "border-slate-900/[0.08] bg-white/95 text-slate-700 dark:border-white/[0.10] dark:bg-[#111114]/95 dark:text-zinc-200",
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
                    className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.08] bg-white/95 text-slate-700 backdrop-blur-xs transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:border-white/[0.10] dark:bg-[#111114]/95 dark:text-zinc-200 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    <X
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                </SheetClose>
              </div>

              {/* Detail Content */}
              <div className="space-y-6 p-5 sm:p-6">
                {/* Category & Title */}
                <div className="space-y-2">
                  <SheetDescription className="inline-flex items-center rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                    {t.events.categories[event.category]}
                  </SheetDescription>
                  <SheetTitle
                    lang={getTextLang(event.title)}
                    className={cn(
                      THAI_SAFE_WRAP,
                      "text-xl leading-snug font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-2xl",
                    )}
                  >
                    {event.title}
                  </SheetTitle>
                </div>

                {/* 2x2 Key Info Grid (Unboxed Inline Icons) */}
                <div className="grid grid-cols-1 gap-4 border-y border-slate-900/[0.08] py-4 dark:border-white/[0.08] sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <CalendarDays
                        className="size-3.5 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.events.detailDateTimeLabel}</span>
                    </p>
                    <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {formatFullDate(event.startAt, locale)}
                    </p>
                    <p className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                      {formatTimeRange(event.startAt, event.endAt, locale)}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <MapPin
                        className="size-3.5 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.events.detailLocationLabel}</span>
                    </p>
                    <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {event.location}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <GraduationCap
                        className="size-3.5 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.events.detailFacultyLabel}</span>
                    </p>
                    <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {event.facultyScope.toLocaleLowerCase() === "all"
                        ? t.events.allFaculties
                        : event.facultyScope}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <Users
                        className="size-3.5 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.events.detailCapacityLabel}</span>
                    </p>
                    <p
                      data-testid="detail-capacity-text"
                      className="text-sm font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]"
                    >
                      {event.maxParticipants !== null
                        ? `${event.currentParticipantsCount} / ${event.maxParticipants} ${t.events.spotsGoing}`
                        : `${event.currentParticipantsCount} ${t.events.spotsGoing} · ${t.events.unlimitedSpots}`}
                    </p>
                    {fillPercent !== null && (
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#18181B]">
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

                {/* Description */}
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.events.detailAboutHeading}
                  </h3>
                  <p
                    lang={getTextLang(event.description)}
                    className={cn(
                      THAI_SAFE_WRAP,
                      "whitespace-pre-line text-sm leading-[1.6] font-normal text-slate-600 dark:text-zinc-300",
                    )}
                  >
                    {event.description}
                  </p>
                </div>

                {/* Host & Related Community */}
                <div className="space-y-4 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
                  {activeDetail?.host && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-500 dark:text-[#85858B]">
                        {t.events.detailHostedBy}
                      </p>
                      <Link
                        href={`/profile/${activeDetail.host.username}`}
                        className="flex min-h-12 items-center justify-between gap-3 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 px-3 py-2 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:bg-[#222226]"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <Avatar className="size-9 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                            {hostAvatarSrc && (
                              <AvatarImage
                                src={hostAvatarSrc}
                                alt={activeDetail.host.displayName}
                              />
                            )}
                            <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#111114] dark:text-zinc-200">
                              {getInitials(activeDetail.host.displayName)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                              {activeDetail.host.displayName}
                            </span>
                            <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                              {activeDetail.host.faculty} ·{" "}
                              {t.common.yearPrefix} {activeDetail.host.year}
                            </span>
                          </span>
                        </span>
                        <ArrowUpRight
                          className="size-4 shrink-0 text-slate-400 dark:text-[#85858B]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  )}

                  {activeDetail?.community && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-500 dark:text-[#85858B]">
                        {t.events.detailCommunityLabel}
                      </p>
                      <Link
                        href={`/communities/${activeDetail.community.slug}`}
                        className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 px-3 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
                      >
                        <Users
                          className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {activeDetail.community.name}
                        </span>
                        <ArrowUpRight
                          className="size-4 shrink-0 text-slate-400 dark:text-[#85858B]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  )}
                </div>

                {/* Cross-Faculty Participants */}
                <div className="space-y-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-baseline gap-2 text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      <span>{t.events.detailParticipantsHeading}</span>
                      <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                        {event.currentParticipantsCount}
                      </span>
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
                      <Skeleton className="h-10 w-full rounded-[8px]" />
                      <Skeleton className="h-10 w-full rounded-[8px]" />
                    </div>
                  ) : activeDetail && activeDetail.participants.length > 0 ? (
                    <div
                      data-testid="detail-participants-list"
                      className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]"
                    >
                      {activeDetail.participants.map((participant) => (
                        <ParticipantRow
                          key={participant.id}
                          user={participant}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                      {t.events.detailNoParticipants}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Action Footer */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-900/[0.08] bg-white px-5 py-4 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
              <button
                type="button"
                data-testid="detail-rsvp-btn"
                disabled={isRsvpBusy || isEnded || (isFull && !isGoing)}
                onClick={() => {
                  if (!event || isEnded) return;
                  void onToggleRsvp(event, isGoing ? "cancelled" : "going");
                }}
                className={cn(
                  "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
                  isEnded
                    ? "border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-400 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]"
                    : isGoing
                      ? "border border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] hover:bg-[#17468C] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                      : isFull
                        ? "border border-amber-600/20 bg-amber-50 text-amber-800 opacity-80 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
                )}
              >
                {isRsvpBusy ? (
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
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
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
                className="inline-flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.10] dark:text-zinc-300 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <Share2
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>

              {isCreator && (
                <>
                  <button
                    type="button"
                    data-testid="detail-edit-event-btn"
                    onClick={() => openEditEventModal(event)}
                    aria-label={t.creatorCrud.edit}
                    title={t.creatorCrud.edit}
                    className="inline-flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.10] dark:text-zinc-300 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    <Pencil
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    data-testid="detail-delete-event-btn"
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label={t.creatorCrud.delete}
                    title={t.creatorCrud.delete}
                    className="inline-flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-600 transition-colors duration-150 hover:border-rose-600/25 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:text-zinc-300 dark:hover:border-rose-500/35 dark:hover:bg-rose-500/12 dark:hover:text-rose-300"
                  >
                    <Trash2
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
                  className="inline-flex size-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-transparent text-slate-500 transition-colors duration-150 hover:border-rose-600/25 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.10] dark:text-[#85858B] dark:hover:border-rose-500/35 dark:hover:bg-rose-500/12 dark:hover:text-rose-300"
                >
                  <Flag
                    className="size-4"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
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
