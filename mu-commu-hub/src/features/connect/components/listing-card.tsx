"use client";

import { useState } from "react";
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
import { ModeBadge } from "@/components/shared/mode-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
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

function formatDeadline(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function ConnectListingCard({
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
        "group flex cursor-pointer flex-col justify-between gap-4 rounded-card border border-border-subtle bg-surface-card p-5 transition-all duration-200 hover:border-[var(--accent-connect)]/40 hover:shadow-md",
        isUnavailable && "opacity-85",
      )}
    >
      <div className="space-y-3">
        {/* Top Row: ModeBadge + Category + Status */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <ModeBadge mode={listing.mode} size="sm" />
            <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink">
              {t.connect.categories[listing.category]}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isOwnListing && (
              <span className="rounded-full bg-brand-blue-tint px-2.5 py-0.5 text-xs font-semibold text-brand-blue dark:text-zinc-100">
                {t.connect.badgeYourPost}
              </span>
            )}
            {myRequestStatus === "pending" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                <Clock className="size-3" aria-hidden="true" />
                {t.connect.badgePending}
              </span>
            )}
            {myRequestStatus === "accepted" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300">
                <Check className="size-3" aria-hidden="true" />
                {t.connect.badgeAccepted}
              </span>
            )}
            {isClosed ? (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-white/[0.08] dark:text-zinc-300">
                {t.connect.statusClosed}
              </span>
            ) : isFull ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                {t.connect.statusFull}
              </span>
            ) : (
              !isOwnListing &&
              !myRequestStatus && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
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
        <div className="space-y-1.5">
          <h3 className="text-base font-bold tracking-tight text-ink sm:text-[17px]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(listing.id);
              }}
              className="line-clamp-2 text-left transition-colors group-hover:text-[var(--accent-connect-text)] focus-visible:rounded-md"
            >
              {listing.title}
            </button>
          </h3>
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-ink">
            {listing.description}
          </p>
        </div>

        {/* Mode-Specific Highlights */}
        {listing.mode === "serious" ? (
          <div className="space-y-2 rounded-[10px] bg-canvas/75 p-3 dark:border dark:border-white/[0.06] dark:bg-[#18181B]">
            {listing.rolesNeeded && listing.rolesNeeded.length > 0 && (
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-mode-serious-text">
                  <Briefcase className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.connect.openRolesLabel}</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {listing.rolesNeeded.map((role) => (
                    <span
                      key={role}
                      className="rounded-full border border-mode-serious-border bg-mode-serious-tint/70 px-2.5 py-0.5 text-xs font-semibold text-mode-serious-text"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-ink">
              <span className="inline-flex items-center gap-1 font-medium">
                <Globe className="size-3.5 shrink-0" aria-hidden="true" />
                {t.connect.workModes[listing.workMode]}
              </span>
              {listing.deadlineAt && (
                <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-ink">
                  <CalendarClock className="size-3.5 shrink-0 text-mode-serious dark:text-zinc-300" aria-hidden="true" />
                  {t.connect.deadlineLabel}:{" "}
                  {formatDeadline(listing.deadlineAt, locale)}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-ink">
            <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2.5 py-1 font-medium text-ink dark:bg-[#18181B]">
              <Globe className="size-3.5 shrink-0 text-mode-casual dark:text-emerald-400" aria-hidden="true" />
              {t.connect.workModes[listing.workMode]}
            </span>
            {listing.location && (
              <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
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
                className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink"
              >
                {sk}
              </span>
            ))}
            {extraSkillCount > 0 && (
              <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-ink">
                +{extraSkillCount}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Slots + Author + CTA Footer */}
      <div className="space-y-3 border-t border-border-subtle pt-3.5">
        {/* Slot Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs tabular-nums text-muted-ink">
            <span className="inline-flex items-center gap-1 font-medium">
              <Users className="size-3.5 shrink-0" aria-hidden="true" />
              {listing.filledSlots} / {listing.maxSlots} {t.connect.spotsFilled}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className={cn(
                "h-full rounded-full transition-all",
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

        {/* Author + Action Button */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {author ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Avatar size="sm">
                {authorAvatarSrc && (
                  <AvatarImage src={authorAvatarSrc} alt={author.displayName} />
                )}
                <AvatarFallback className="bg-[var(--tint-connect)] text-[10px] font-semibold text-[var(--accent-connect-text)]">
                  {getInitials(author.displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">
                  {author.displayName}
                </p>
                <p className="truncate text-[11px] text-muted-ink">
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
              "inline-flex min-h-11 shrink-0 items-center justify-center rounded-[8px] px-4 text-xs font-semibold transition-colors sm:text-sm",
              isOwnListing || myRequestStatus || isUnavailable
                ? "border border-border-subtle bg-canvas text-ink hover:border-[var(--accent-connect)]/40 hover:bg-[var(--tint-connect)]/50 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]"
                : listing.mode === "casual"
                  ? "bg-mode-casual text-white hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                  : "bg-mode-serious text-white hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100",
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
}
