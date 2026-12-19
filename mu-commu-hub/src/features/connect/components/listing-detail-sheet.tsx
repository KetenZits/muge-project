"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flag,
  Globe,
  GraduationCap,
  LoaderCircle,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { ModeBadge } from "@/components/shared/mode-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatFullDate } from "@/features/home/date-utils";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { chatService, connectService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ConnectListing,
  ConnectRequest,
  EntityId,
  UserProfile,
} from "@/types";

export interface ListingDetailSheetProps {
  listingId: EntityId | null;
  initialListing?: ConnectListing | null;
  myRequest?: ConnectRequest | null;
  refreshKey: number;
  onClose: () => void;
  onRequestChanged: () => void;
}

interface ResolvedListingDetail {
  forId: EntityId;
  listing: ConnectListing | null;
  author: UserProfile | null;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function ListingDetailSheet({
  listingId,
  initialListing,
  myRequest,
  refreshKey,
  onClose,
  onRequestChanged,
}: ListingDetailSheetProps) {
  const router = useRouter();
  const { t, locale } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openEditListingModal = useUiStore((s) => s.openEditListingModal);
  const openReportModal = useUiStore((s) => s.openReportModal);

  const [detail, setDetail] = useState<ResolvedListingDetail | null>(null);
  const [roleApplied, setRoleApplied] = useState("");
  const [introMessage, setIntroMessage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [messagingHost, setMessagingHost] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!listingId) return;
    let cancelled = false;

    void (async () => {
      const listingRes = await connectService.getListingById(listingId);
      if (cancelled) return;
      const resolved = listingRes.success ? listingRes.data : null;
      if (!resolved) {
        setDetail({ forId: listingId, listing: null, author: null });
        return;
      }

      const authorRes = await userService.getByIds([resolved.authorId]);
      if (cancelled) return;
      const author = authorRes.success ? (authorRes.data[0] ?? null) : null;

      setDetail({ forId: listingId, listing: resolved, author });
      setRoleApplied(resolved.rolesNeeded?.[0] ?? "");
      setIntroMessage("");
      setFormError(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [listingId, refreshKey, dataRevision]);

  const activeDetail = detail?.forId === listingId ? detail : null;
  const listing = activeDetail ? activeDetail.listing : (initialListing ?? null);
  const author = activeDetail?.author ?? null;
  const loading = Boolean(listingId) && !activeDetail;
  const authorAvatarSrc = useMediaUrl(author?.avatarUrl);

  const isOwnListing = Boolean(
    currentUser && listing && listing.authorId === currentUser.id,
  );
  const isFull =
    listing !== null &&
    (listing.status === "full" || listing.filledSlots >= listing.maxSlots);
  const isClosed = listing !== null && listing.status === "closed";
  const fillPercent = listing
    ? Math.min(
        100,
        Math.round((listing.filledSlots / Math.max(1, listing.maxSlots)) * 100),
      )
    : 0;

  const activeRequest =
    myRequest &&
    (myRequest.status === "pending" || myRequest.status === "accepted")
      ? myRequest
      : null;

  const handleMessageHost = async () => {
    if (!listing || isOwnListing || messagingHost) return;
    setMessagingHost(true);
    try {
      const res = await chatService.getOrCreateDirectConversation(
        listing.authorId,
      );
      if (res.success) {
        toast.info(t.connect.openingChatToast);
        onClose();
        router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
      } else {
        toast.error(res.error.message || t.connect.chatErrorToast);
      }
    } finally {
      setMessagingHost(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!listing || deleting) return;
    setDeleting(true);
    try {
      const res = await connectService.deleteListing(listing.id);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.listingDeleteErrorToast);
        return;
      }
      setDeleteDialogOpen(false);
      onClose();
      bumpDataRevision();
      toast.success(t.creatorCrud.listingDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  const handleShare = async () => {
    if (!listing || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/connect?listing=${encodeURIComponent(listing.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t.connect.shareCopiedToast);
    } catch {
      toast.error(t.connect.shareErrorToast);
    }
  };

  const handleSendRequest = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!listing || submitting) return;

    const trimmed = introMessage.trim();
    if (trimmed.length < 5) {
      setFormError(t.connect.requestMessageShortError);
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const res = await connectService.requestToJoin({
        listingId: listing.id,
        ...(roleApplied.trim() ? { roleApplied: roleApplied.trim() } : {}),
        message: trimmed,
      });

      if (!res.success) {
        setFormError(res.error.message || t.connect.requestErrorToast);
        toast.error(res.error.message || t.connect.requestErrorToast);
        return;
      }

      setIntroMessage("");
      bumpDataRevision();
      onRequestChanged();
      toast.success(t.connect.requestSentToast);
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!activeRequest || activeRequest.status !== "pending" || withdrawing) {
      return;
    }
    setWithdrawing(true);
    try {
      const res = await connectService.withdrawRequest(activeRequest.id);
      if (!res.success) {
        toast.error(res.error.message || t.connect.requestWithdrawErrorToast);
        return;
      }
      bumpDataRevision();
      onRequestChanged();
      toast.success(t.connect.requestWithdrawnToast);
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <Sheet
      open={Boolean(listingId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        data-testid="listing-detail-sheet"
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-border-subtle bg-surface-card p-0 sm:max-w-lg lg:max-w-xl"
      >
        {!listing && loading ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <SheetTitle className="sr-only">{t.common.loading}</SheetTitle>
            <SheetDescription className="sr-only">
              {t.common.loading}
            </SheetDescription>
            <Skeleton className="h-7 w-1/2 rounded-lg" />
            <Skeleton className="h-8 w-5/6 rounded-lg" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : !listing ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <SheetTitle className="text-lg font-semibold text-ink">
              {t.connect.detailNotFound}
            </SheetTitle>
            <SheetDescription className="text-sm text-muted-ink">
              {t.connect.noListingsDescription}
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
            {/* Top Bar */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-5 py-3.5 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <ModeBadge mode={listing.mode} size="sm" />
                <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-semibold text-muted-ink">
                  {t.connect.categories[listing.category]}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    isClosed
                      ? "bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-zinc-300"
                      : isFull
                        ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                        : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
                  )}
                >
                  {isClosed
                    ? t.connect.statusClosed
                    : isFull
                      ? t.connect.statusFull
                      : t.connect.statusOpen}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {!isOwnListing && (
                  <button
                    type="button"
                    data-testid="detail-report-listing-btn"
                    onClick={() =>
                      openReportModal({
                        targetType: "connect_listing",
                        targetId: listing.id,
                        targetLabel: listing.title,
                        targetOwnerId: listing.authorId,
                      })
                    }
                    aria-label={t.reports.reportListing}
                    title={t.reports.reportListing}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Flag className="size-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleShare();
                  }}
                  aria-label={t.connect.shareListing}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-canvas hover:text-ink"
                >
                  <Share2 className="size-4" aria-hidden="true" />
                </button>
                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label={t.connect.detailCloseLabel}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-ink transition-colors hover:bg-canvas hover:text-ink"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </SheetClose>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
              <div className="space-y-1.5">
                <SheetTitle className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                  {listing.title}
                </SheetTitle>
                <SheetDescription className="text-xs tabular-nums text-muted-ink">
                  {formatFullDate(listing.createdAt, locale)}
                </SheetDescription>
              </div>

              {/* Structured Meta Grid */}
              <div className="grid grid-cols-1 gap-3 border-y border-border-subtle py-4 sm:grid-cols-2">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-connect)] text-[var(--accent-connect-text)]">
                    <Users className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs font-medium text-muted-ink">
                      {t.connect.spotsFilled}
                    </p>
                    <p className="text-sm font-semibold tabular-nums text-ink">
                      {listing.filledSlots} / {listing.maxSlots}
                    </p>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          isFull
                            ? "bg-amber-600"
                            : listing.mode === "casual"
                              ? "bg-mode-casual"
                              : "bg-mode-serious",
                        )}
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-connect)] text-[var(--accent-connect-text)]">
                    <Globe className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-ink">
                      {t.connect.workModeLabel}
                    </p>
                    <p className="text-sm font-semibold text-ink">
                      {t.connect.workModes[listing.workMode]}
                    </p>
                    {listing.location && (
                      <p className="flex items-center gap-1 text-xs text-muted-ink">
                        <MapPin className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{listing.location}</span>
                      </p>
                    )}
                  </div>
                </div>

                {listing.deadlineAt && (
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mode-serious-tint text-mode-serious-text">
                      <CalendarClock className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-ink">
                        {t.connect.deadlineLabel}
                      </p>
                      <p className="text-sm font-semibold text-ink">
                        {formatFullDate(listing.deadlineAt, locale)}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-connect)] text-[var(--accent-connect-text)]">
                    <GraduationCap className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-ink">
                      {t.connect.facultyReqLabel}
                    </p>
                    <p className="text-sm font-semibold text-ink">
                      {listing.facultyRequirement &&
                      listing.facultyRequirement.toLocaleLowerCase() !== "all"
                        ? listing.facultyRequirement
                        : t.events.allFaculties}
                    </p>
                  </div>
                </div>
              </div>

              {/* Description */}
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-ink">
                {listing.description}
              </p>

              {/* Roles & Skills */}
              {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <Briefcase
                      className="size-4 text-mode-serious dark:text-zinc-300"
                      aria-hidden="true"
                    />
                    {t.connect.openRolesLabel}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {listing.rolesNeeded.map((role) => (
                      <span
                        key={role}
                        className="rounded-full border border-mode-serious-border bg-mode-serious-tint/70 px-3 py-1 text-xs font-semibold text-mode-serious-text"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {listing.skillsNeeded.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-ink">
                    {t.connect.skillsLabel}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {listing.skillsNeeded.map((sk) => (
                      <span
                        key={sk}
                        className="rounded-full bg-canvas px-3 py-1 text-xs font-medium text-muted-ink"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Author / Host Card */}
              {author && (
                <div className="space-y-2 border-t border-border-subtle pt-4">
                  <p className="text-xs font-semibold text-muted-ink">
                    {t.connect.detailPostedBy}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-canvas/80 p-3 dark:border dark:border-white/[0.06] dark:bg-[#18181B]">
                    <Link
                      href={`/profile/${author.username}`}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Avatar size="default">
                        {authorAvatarSrc && (
                          <AvatarImage
                            src={authorAvatarSrc}
                            alt={author.displayName}
                          />
                        )}
                        <AvatarFallback className="bg-[var(--tint-connect)] font-semibold text-[var(--accent-connect-text)]">
                          {getInitials(author.displayName)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 truncate text-sm font-semibold text-ink hover:text-[var(--accent-connect-text)]">
                          {author.displayName}
                          <ArrowUpRight className="size-3.5 shrink-0 text-muted-ink" />
                        </span>
                        <span className="block truncate text-xs text-muted-ink">
                          {author.faculty} · {t.common.yearPrefix} {author.year}
                        </span>
                      </span>
                    </Link>

                    {!isOwnListing && (
                      <button
                        type="button"
                        data-testid="detail-message-host-btn"
                        disabled={messagingHost}
                        onClick={() => {
                          void handleMessageHost();
                        }}
                        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-surface-card px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#111114] dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
                      >
                        {messagingHost ? (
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
                        <span>{t.connect.messageHost}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Interactive Request / Status Box */}
              <div className="border-t border-border-subtle pt-4">
                {isOwnListing ? (
                  <div
                    data-testid="detail-own-listing-banner"
                    className="space-y-3 rounded-[16px] border border-brand-blue/25 bg-brand-blue-tint/65 p-4 dark:border-white/[0.12] dark:bg-white/[0.05]"
                  >
                    <div className="flex items-start gap-3">
                      <UserCheck
                        className="mt-0.5 size-5 shrink-0 text-brand-blue dark:text-zinc-200"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-brand-blue dark:text-white">
                          {t.connect.ownListingBannerTitle}
                        </p>
                        <p className="text-xs leading-relaxed text-ink/80">
                          {t.connect.ownListingBannerDescription}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="detail-edit-listing-btn"
                        onClick={() => openEditListingModal(listing)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-brand-blue/30 bg-surface-card px-4 text-xs font-semibold text-brand-blue transition-colors hover:bg-brand-blue hover:text-white dark:border-white/[0.14] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:bg-white dark:hover:text-zinc-950 sm:text-sm"
                      >
                        <Pencil className="size-4 shrink-0" aria-hidden="true" />
                        <span>{t.creatorCrud.edit}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="detail-delete-listing-btn"
                        onClick={() => setDeleteDialogOpen(true)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-surface-card px-4 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#18181B] dark:text-rose-400 dark:hover:bg-rose-500/15 sm:text-sm"
                      >
                        <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                        <span>{t.creatorCrud.delete}</span>
                      </button>
                    </div>
                  </div>
                ) : activeRequest?.status === "pending" ? (
                  <div
                    data-testid="detail-pending-request-banner"
                    className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/35 dark:bg-amber-500/12"
                  >
                    <div className="flex items-start gap-2.5">
                      <Clock
                        className="mt-0.5 size-5 shrink-0 text-amber-800 dark:text-amber-300"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                          {t.connect.pendingRequestBannerTitle}
                        </p>
                        {activeRequest.roleApplied && (
                          <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                            {t.connect.selectRoleLabel}:{" "}
                            {activeRequest.roleApplied}
                          </p>
                        )}
                        <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/85">
                          “{activeRequest.message}”
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="detail-withdraw-request-btn"
                      disabled={withdrawing}
                      onClick={() => {
                        void handleWithdraw();
                      }}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-amber-300 bg-surface-card px-4 text-sm font-semibold text-amber-950 transition-colors hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/40 dark:bg-[#18181B] dark:text-amber-200 dark:hover:bg-amber-500/20"
                    >
                      {withdrawing && (
                        <LoaderCircle
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {withdrawing
                          ? t.connect.withdrawingRequest
                          : t.connect.withdrawRequest}
                      </span>
                    </button>
                  </div>
                ) : activeRequest?.status === "accepted" ? (
                  <div
                    data-testid="detail-accepted-request-banner"
                    className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/35 dark:bg-emerald-500/12"
                  >
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="mt-0.5 size-5 shrink-0 text-emerald-700 dark:text-emerald-300"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                          {t.connect.acceptedRequestBannerTitle}
                        </p>
                        <p className="text-xs leading-relaxed text-emerald-900 dark:text-emerald-200/85">
                          {t.connect.acceptedRequestBannerDescription}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void handleMessageHost();
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      <span>{t.connect.messageHost}</span>
                    </button>
                  </div>
                ) : isClosed || isFull ? (
                  <div
                    data-testid="detail-unavailable-banner"
                    className="flex items-start gap-3 rounded-2xl border border-border-subtle bg-canvas p-4"
                  >
                    <Lock
                      className="mt-0.5 size-5 shrink-0 text-muted-ink"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink">
                        {isClosed
                          ? t.connect.closedBannerTitle
                          : t.connect.fullBannerTitle}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-ink">
                        {isClosed
                          ? t.connect.closedBannerDescription
                          : t.connect.fullBannerDescription}
                      </p>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      void handleSendRequest(e);
                    }}
                    data-testid="detail-request-form"
                    className="space-y-3.5 rounded-[16px] border border-border-subtle bg-canvas/70 p-4 dark:border-white/[0.08] dark:bg-[#18181B]/70"
                  >
                    <h3 className="text-sm font-bold text-ink">
                      {t.connect.requestFormHeading}
                    </h3>

                    {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="request-role-select"
                          className="block text-xs font-semibold text-ink"
                        >
                          {t.connect.selectRoleLabel}
                        </label>
                        <select
                          id="request-role-select"
                          data-testid="detail-request-role"
                          value={roleApplied}
                          onChange={(e) => setRoleApplied(e.target.value)}
                          className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#111114] dark:focus:border-white/40"
                        >
                          {listing.rolesNeeded.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                          <option value="">{t.connect.selectRoleOptional}</option>
                        </select>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="request-intro-input"
                        className="block text-xs font-semibold text-ink"
                      >
                        {t.connect.introMessageLabel}
                      </label>
                      <textarea
                        id="request-intro-input"
                        rows={3}
                        maxLength={500}
                        data-testid="detail-request-message"
                        value={introMessage}
                        onChange={(e) => {
                          setIntroMessage(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder={t.connect.introMessagePlaceholder}
                        className="w-full rounded-[8px] border border-input bg-surface-card px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#111114] dark:focus:border-white/40"
                      />
                      {formError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-destructive"
                        >
                          {formError}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      data-testid="detail-send-request-btn"
                      disabled={submitting}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                    >
                      {submitting ? (
                        <LoaderCircle
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Send className="size-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {submitting
                          ? t.connect.sendingRequest
                          : t.connect.sendRequest}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </div>

            {isOwnListing && (
              <ConfirmDeleteDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                title={t.creatorCrud.listingDeleteTitle}
                description={t.creatorCrud.listingDeleteDescription}
                targetLabel={listing.title}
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
