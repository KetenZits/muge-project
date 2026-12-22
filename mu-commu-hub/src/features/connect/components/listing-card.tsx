"use client";

import { memo, useState } from "react";
import {
  Briefcase,
  CalendarClock,
  Check,
  Clock,
  Globe,
  MapPin,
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
import { connectService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ConnectListing,
  ConnectRequestStatus,
  Locale,
  UserProfile,
} from "@/types";

export interface ConnectListingCardProps {
  listing: ConnectListing;
  author?: UserProfile;
  isOwnListing?: boolean;
  myRequestStatus?: ConnectRequestStatus | null;
  onOpenDetail: (listingId: string) => void;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

const deadlineFormatterCache = new Map<Locale, Intl.DateTimeFormat>();

function formatDeadline(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  let fmt = deadlineFormatterCache.get(locale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
      day: "numeric",
      month: "short",
    });
    deadlineFormatterCache.set(locale, fmt);
  }
  return fmt.format(date);
}

export const ConnectListingCard = memo(function ConnectListingCard({
  listing,
  author,
  isOwnListing = false,
  myRequestStatus = null,
  onOpenDetail,
}: ConnectListingCardProps) {
  const { t, locale } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const openEditListingModal = useUiStore((s) => s.openEditListingModal);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const authorAvatarSrc = useMediaUrl(author?.avatarUrl);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isCreator = Boolean(
    currentUser && currentUser.id === listing.authorId,
  );

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await connectService.deleteListing(listing.id);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.listingDeleteErrorToast);
        return;
      }
      setDeleteDialogOpen(false);
      bumpDataRevision();
      toast.success(t.creatorCrud.listingDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  const isUnavailable = listing.status !== "open";
  const isFull =
    listing.status === "full" || listing.filledSlots >= listing.maxSlots;
  const isClosed = listing.status === "closed";
  const fillPercent = Math.min(
    100,
    Math.round((listing.filledSlots / Math.max(1, listing.maxSlots)) * 100),
  );

  const visibleSkills = listing.skillsNeeded.slice(0, 4);
  const extraSkillCount = Math.max(0, listing.skillsNeeded.length - 4);

  const ctaLabel = isOwnListing
    ? t.connect.viewDetails
    : myRequestStatus === "pending"
      ? t.connect.badgePending
      : myRequestStatus === "accepted"
        ? t.connect.badgeAccepted
        : isClosed
          ? t.connect.statusClosed
          : isFull
            ? t.connect.statusFull
            : t.connect.requestAction;

  return (
    <article
      data-testid={`listing-card-${listing.id}`}
      data-listing-id={listing.id}
      data-listing-mode={listing.mode}
      data-listing-status={listing.status}
      onClick={() => onOpenDetail(listing.id)}
      className={cn(
        "group flex cursor-pointer flex-col justify-between gap-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 transition-[border-color,background-color] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/[0.18]",
        isUnavailable && "opacity-80",
      )}
    >
      <div className="space-y-3">
        {/* Top Row: Quiet 6px-Dot Mode Chip + Category + Status */}
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                {listing.mode === "casual"
                  ? t.modes.casual
                  : t.modes.serious}
              </span>
            </span>

            <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2 py-0.5 text-xs font-normal text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
              {t.connect.categories[listing.category]}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isOwnListing && (
              <span className="rounded-[6px] border border-[#17468C]/20 bg-[#EDF3FB] px-2 py-0.5 text-xs font-medium text-[#17468C] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-zinc-200">
                {t.connect.badgeYourPost}
              </span>
            )}
            {myRequestStatus === "pending" && (
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-amber-600/20 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                <Clock className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                {t.connect.badgePending}
              </span>
            )}
            {myRequestStatus === "accepted" && (
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-emerald-600/20 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Check className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                {t.connect.badgeAccepted}
              </span>
            )}
            {isClosed ? (
              <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]">
                {t.connect.statusClosed}
              </span>
            ) : isFull ? (
              <span className="rounded-[6px] border border-amber-600/20 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                {t.connect.statusFull}
              </span>
            ) : (
              !isOwnListing &&
              !myRequestStatus && (
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-white px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
                  />
                  {t.connect.statusOpen}
                </span>
              )
            )}
            {isCreator && (
              <CreatorActionMenu
                testIdPrefix={`listing-actions-${listing.id}`}
                onEdit={() => openEditListingModal(listing)}
                onDelete={() => setDeleteDialogOpen(true)}
                className="-mr-1.5"
              />
            )}
          </div>
        </div>

        {/* Title & 2-Line Description */}
        <div className="min-w-0 space-y-1.5">
          <h3 className="text-base leading-snug font-medium text-slate-900 dark:text-[#FAFAFA]">
            <button
              type="button"
              lang={getTextLang(listing.title)}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(listing.id);
              }}
              className={cn(
                THAI_SAFE_WRAP,
                "line-clamp-2 text-left transition-colors duration-150 group-hover:text-[#17468C] dark:group-hover:text-white focus-visible:rounded-[6px]",
              )}
            >
              {listing.title}
            </button>
          </h3>
          <p
            lang={getTextLang(listing.description)}
            className={cn(
              THAI_SAFE_WRAP,
              "line-clamp-2 text-sm leading-relaxed font-normal text-slate-500 dark:text-[#85858B]",
            )}
          >
            {listing.description}
          </p>
        </div>

        {/* Mode-Specific Highlights */}
        {listing.mode === "serious" ? (
          <div className="space-y-2.5 rounded-[10px] border border-slate-900/[0.08] bg-[#F6F8FB] p-3 dark:border-white/[0.08] dark:bg-[#18181B]">
            {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-zinc-400">
                  <Briefcase
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t.connect.openRolesLabel}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {listing.rolesNeeded.map((role) => (
                    <span
                      key={role}
                      className="rounded-[6px] border border-slate-900/[0.08] bg-white px-2.5 py-0.5 text-xs font-medium text-slate-800 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-200"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
              <span className="inline-flex items-center gap-1.5">
                <Globe
                  className="size-3.5 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                {t.connect.workModes[listing.workMode]}
              </span>
              {listing.deadlineAt && (
                <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-slate-700 dark:text-zinc-200">
                  <CalendarClock
                    className="size-3.5 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {t.connect.deadlineLabel}:{" "}
                  {formatDeadline(listing.deadlineAt, locale)}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-300">
              <Globe
                className="size-3.5 shrink-0 text-slate-400 dark:text-[#85858B]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              {t.connect.workModes[listing.workMode]}
            </span>
            {listing.location && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin
                  className="size-3.5 shrink-0 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="truncate">{listing.location}</span>
              </span>
            )}
          </div>
        )}

        {/* Skills / Tags Strip */}
        {visibleSkills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {visibleSkills.map((sk) => (
              <span
                key={sk}
                className="rounded-[6px] bg-[#F4F6F9] px-2.5 py-0.5 text-xs font-normal text-slate-600 dark:bg-[#18181B] dark:text-zinc-300"
              >
                {sk}
              </span>
            ))}
            {extraSkillCount > 0 && (
              <span className="rounded-[6px] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium tabular-nums text-slate-500 dark:bg-[#18181B] dark:text-[#85858B]">
                +{extraSkillCount}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Slots + Author + CTA Footer */}
      <div className="space-y-3 border-t border-slate-900/[0.08] pt-3.5 dark:border-white/[0.08]">
        {/* Slot Progress Bar (GPU scaleX) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
            <span className="inline-flex items-center gap-1.5">
              <Users
                className="size-3.5 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              {listing.filledSlots} / {listing.maxSlots} {t.connect.spotsFilled}
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[#F4F6F9] dark:bg-[#18181B]">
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

        {/* Author + Action Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {author ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <Avatar className="size-7 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
                {authorAvatarSrc && (
                  <AvatarImage
                    src={authorAvatarSrc}
                    alt={author.displayName}
                    loading="lazy"
                  />
                )}
                <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                  {getInitials(author.displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-900 dark:text-[#FAFAFA]">
                  {author.displayName}
                </p>
                <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  {author.faculty} · {t.common.yearPrefix} {author.year}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1" />
          )}

          <button
            type="button"
            data-testid={`listing-cta-${listing.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetail(listing.id);
            }}
            className={cn(
              "inline-flex h-10 shrink-0 items-center justify-center rounded-[8px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
              isOwnListing || myRequestStatus || isUnavailable
                ? "border border-slate-900/[0.10] bg-[#F4F6F9] text-slate-800 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
                : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
            )}
          >
            {ctaLabel}
          </button>
        </div>
      </div>

      {isCreator && (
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
    </article>
  );
});
