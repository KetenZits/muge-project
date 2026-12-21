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
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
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

const ICON_BTN =
  "inline-flex size-10 items-center justify-center rounded-[8px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]";

const FIELD =
  "w-full rounded-[8px] border border-slate-900/[0.10] bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#111114] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30";

const SECONDARY_BTN =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]";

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
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] data-[side=right]:sm:max-w-lg data-[side=right]:lg:max-w-xl"
      >
        {!listing && loading ? (
          <div className="flex flex-1 flex-col gap-4 p-6">
            <SheetTitle className="sr-only">{t.common.loading}</SheetTitle>
            <SheetDescription className="sr-only">
              {t.common.loading}
            </SheetDescription>
            <Skeleton className="h-7 w-1/2 rounded-[8px]" />
            <Skeleton className="h-8 w-5/6 rounded-[8px]" />
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-36 w-full rounded-[16px]" />
          </div>
        ) : !listing ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <SheetTitle className="text-lg font-medium text-slate-900 dark:text-[#FAFAFA]">
              {t.connect.detailNotFound}
            </SheetTitle>
            <SheetDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
              {t.connect.noListingsDescription}
            </SheetDescription>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              {t.actions.close}
            </button>
          </div>
        ) : (
          <>
            {/* Top Bar */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-900/[0.08] px-5 py-3 dark:border-white/[0.08] sm:px-6">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-mode={listing.mode}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      listing.mode === "casual"
                        ? "bg-[#0D9488] dark:bg-emerald-400"
                        : "bg-[#17468C] dark:bg-zinc-400",
                    )}
                  />
                  <span>
                    {listing.mode === "casual" ? t.modes.casual : t.modes.serious}
                  </span>
                </span>
                <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2 py-0.5 text-xs font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                  {t.connect.categories[listing.category]}
                </span>
                <span
                  className={cn(
                    "rounded-[6px] border px-2 py-0.5 text-xs font-medium",
                    isClosed
                      ? "border-slate-900/[0.08] bg-[#F4F6F9] text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]"
                      : isFull
                        ? "border-amber-600/20 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        : "border-emerald-600/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300",
                  )}
                >
                  {isClosed
                    ? t.connect.statusClosed
                    : isFull
                      ? t.connect.statusFull
                      : t.connect.statusOpen}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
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
                    className={cn(
                      ICON_BTN,
                      "hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300",
                    )}
                  >
                    <Flag className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleShare();
                  }}
                  aria-label={t.connect.shareListing}
                  className={ICON_BTN}
                >
                  <Share2 className="size-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label={t.connect.detailCloseLabel}
                    className={ICON_BTN}
                  >
                    <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </SheetClose>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
              <div className="space-y-1.5">
                <SheetTitle
                  lang={getTextLang(listing.title)}
                  className={cn(
                    THAI_SAFE_WRAP,
                    "text-xl leading-snug font-medium tracking-[-0.01em] text-slate-900 dark:text-[#FAFAFA] sm:text-2xl",
                  )}
                >
                  {listing.title}
                </SheetTitle>
                <SheetDescription className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                  {formatFullDate(listing.createdAt, locale)}
                </SheetDescription>
              </div>

              {/* Unboxed Meta Grid */}
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 border-y border-slate-900/[0.08] py-4 dark:border-white/[0.08] sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <dt className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    <Users className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    {t.events.detailCapacityLabel}
                  </dt>
                  <dd className="text-sm font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
                    {listing.filledSlots} / {listing.maxSlots} {t.connect.spotsFilled}
                  </dd>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#18181B]">
                    <div
                      className={cn(
                        "h-full w-full origin-left rounded-full transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
                        isFull
                          ? "bg-amber-600 dark:bg-amber-400"
                          : listing.mode === "casual"
                            ? "bg-[#0D9488] dark:bg-emerald-400"
                            : "bg-[#17468C] dark:bg-zinc-300",
                      )}
                      style={{ transform: `scaleX(${fillPercent / 100})` }}
                    />
                  </div>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    <Globe className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    {t.connect.workModeLabel}
                  </dt>
                  <dd className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.connect.workModes[listing.workMode]}
                  </dd>
                  {listing.location && (
                    <dd className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <MapPin className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      <span className="truncate">{listing.location}</span>
                    </dd>
                  )}
                </div>

                {listing.deadlineAt && (
                  <div className="min-w-0 space-y-1">
                    <dt className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                      <CalendarClock className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      {t.connect.deadlineLabel}
                    </dt>
                    <dd className="text-sm font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
                      {formatFullDate(listing.deadlineAt, locale)}
                    </dd>
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <dt className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    <GraduationCap className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    {t.connect.facultyReqLabel}
                  </dt>
                  <dd className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {listing.facultyRequirement &&
                    listing.facultyRequirement.toLocaleLowerCase() !== "all"
                      ? listing.facultyRequirement
                      : t.events.allFaculties}
                  </dd>
                </div>
              </dl>

              {/* Description */}
              <p
                lang={getTextLang(listing.description)}
                className={cn(
                  THAI_SAFE_WRAP,
                  "whitespace-pre-line text-sm leading-relaxed font-normal text-slate-600 dark:text-zinc-300",
                )}
              >
                {listing.description}
              </p>

              {/* Roles & Skills */}
              {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    <Briefcase
                      className="size-4 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    {t.connect.openRolesLabel}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {listing.rolesNeeded.map((role) => (
                      <span
                        key={role}
                        className="rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {listing.skillsNeeded.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                    {t.connect.skillsLabel}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {listing.skillsNeeded.map((sk) => (
                      <span
                        key={sk}
                        className="rounded-[6px] bg-[#F4F6F9] px-2.5 py-1 text-xs font-normal text-slate-600 dark:bg-[#18181B] dark:text-zinc-300"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Author / Host Row */}
              {author && (
                <div className="space-y-2 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
                  <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {t.connect.detailPostedBy}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-slate-900/[0.08] bg-[#F6F8FB] p-3 dark:border-white/[0.08] dark:bg-[#18181B]">
                    <Link
                      href={`/profile/${author.username}`}
                      className="group/host flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Avatar className="size-9 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                        {authorAvatarSrc && (
                          <AvatarImage
                            src={authorAvatarSrc}
                            alt={author.displayName}
                            loading="lazy"
                          />
                        )}
                        <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#111114] dark:text-zinc-200">
                          {getInitials(author.displayName)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 truncate text-sm font-medium text-slate-900 transition-colors duration-150 group-hover/host:text-[#17468C] dark:text-[#FAFAFA] dark:group-hover/host:text-white">
                          {author.displayName}
                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-slate-400 dark:text-[#85858B]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        </span>
                        <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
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
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
                      >
                        {messagingHost ? (
                          <LoaderCircle className="size-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                        ) : (
                          <MessageCircle
                            className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                            strokeWidth={1.5}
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
              <div className="border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
                {isOwnListing ? (
                  <div
                    data-testid="detail-own-listing-banner"
                    className="space-y-3 rounded-[16px] border border-slate-900/[0.08] bg-[#F6F8FB] p-4 dark:border-white/[0.08] dark:bg-[#18181B]"
                  >
                    <div className="flex items-start gap-3">
                      <UserCheck
                        className="mt-0.5 size-4 shrink-0 text-[#17468C] dark:text-zinc-300"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                          {t.connect.ownListingBannerTitle}
                        </p>
                        <p className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                          {t.connect.ownListingBannerDescription}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="detail-edit-listing-btn"
                        onClick={() => openEditListingModal(listing)}
                        className={SECONDARY_BTN}
                      >
                        <Pencil className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        <span>{t.creatorCrud.edit}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="detail-delete-listing-btn"
                        onClick={() => setDeleteDialogOpen(true)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-rose-600/20 bg-white px-4 text-sm font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#18181B] dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                        <span>{t.creatorCrud.delete}</span>
                      </button>
                    </div>
                  </div>
                ) : activeRequest?.status === "pending" ? (
                  <div
                    data-testid="detail-pending-request-banner"
                    className="space-y-3 rounded-[16px] border border-amber-600/20 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-500/10"
                  >
                    <div className="flex items-start gap-3">
                      <Clock
                        className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-amber-950 dark:text-amber-200">
                          {t.connect.pendingRequestBannerTitle}
                        </p>
                        {activeRequest.roleApplied && (
                          <p className="text-xs font-medium text-amber-900 dark:text-amber-300">
                            {t.connect.selectRoleLabel}: {activeRequest.roleApplied}
                          </p>
                        )}
                        <p className="text-xs leading-relaxed font-normal text-amber-900/85 dark:text-amber-200/80">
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
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-amber-600/25 bg-white px-4 text-sm font-medium text-amber-950 transition-colors duration-150 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/35 dark:bg-[#18181B] dark:text-amber-200 dark:hover:bg-amber-500/20"
                    >
                      {withdrawing && (
                        <LoaderCircle className="size-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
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
                    className="space-y-3 rounded-[16px] border border-emerald-600/20 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-300"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-emerald-950 dark:text-emerald-200">
                          {t.connect.acceptedRequestBannerTitle}
                        </p>
                        <p className="text-xs leading-relaxed font-normal text-emerald-900 dark:text-emerald-200/80">
                          {t.connect.acceptedRequestBannerDescription}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void handleMessageHost();
                      }}
                      className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      <MessageCircle className="size-4" strokeWidth={1.5} aria-hidden="true" />
                      <span>{t.connect.messageHost}</span>
                    </button>
                  </div>
                ) : isClosed || isFull ? (
                  <div
                    data-testid="detail-unavailable-banner"
                    className="flex items-start gap-3 rounded-[16px] border border-slate-900/[0.08] bg-[#F6F8FB] p-4 dark:border-white/[0.08] dark:bg-[#18181B]"
                  >
                    <Lock
                      className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                        {isClosed
                          ? t.connect.closedBannerTitle
                          : t.connect.fullBannerTitle}
                      </p>
                      <p className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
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
                    className="space-y-3.5 rounded-[16px] border border-slate-900/[0.08] bg-[#F6F8FB] p-4 dark:border-white/[0.08] dark:bg-[#18181B]"
                  >
                    <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                      {t.connect.requestFormHeading}
                    </h3>

                    {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="request-role-select"
                          className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                        >
                          {t.connect.selectRoleLabel}
                        </label>
                        <select
                          id="request-role-select"
                          data-testid="detail-request-role"
                          value={roleApplied}
                          onChange={(e) => setRoleApplied(e.target.value)}
                          className={cn(FIELD, "h-11 px-3")}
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
                        className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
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
                        className={cn(FIELD, "px-3.5 py-2.5 leading-relaxed")}
                      />
                      {formError && (
                        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                          {formError}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      data-testid="detail-send-request-btn"
                      disabled={submitting}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      {submitting ? (
                        <LoaderCircle className="size-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Send className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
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
