"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Pencil,
  Share2,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatFullDate } from "@/features/home/date-utils";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { userService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  ConnectListing,
  EntityId,
  GalleryItem,
  UserProfile,
} from "@/types";
import { ActiveOnCampusRail } from "./active-on-campus-rail";

export interface GalleryLightboxProps {
  items: readonly GalleryItem[];
  activeIndex: number | null;
  author: UserProfile;
  isOwnProfile: boolean;
  events: readonly CampusEvent[];
  listings: readonly ConnectListing[];
  onIndexChange: (nextIndex: number | null) => void;
  onEdit?: (item: GalleryItem) => void;
  onDeleted: (deletedId: EntityId) => void;
}

const ZOOM_STEPS = [1, 1.5, 2] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Full-viewport Light-Mode Split-Screen Editorial Lightbox.
 * - Desktop (`>= lg`): Left ~70% `#F8FAFC` media stage with floating Back,
 *   Zoom (`1x` ↔ `1.5x` ↔ `2x`), and Prev/Next controls + Right `360px–390px`
 *   clean white details rail (author, date, caption, tags, Share, own-profile
 *   2-step Delete, and compact Active on Campus links).
 * - Mobile (`< lg`): Clean scrollable vertical stack.
 */
export function GalleryLightbox({
  items,
  activeIndex,
  author,
  isOwnProfile,
  events,
  listings,
  onIndexChange,
  onEdit,
  onDeleted,
}: GalleryLightboxProps) {
  const { t, locale } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [zoomStepIdx, setZoomStepIdx] = useState(0);

  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const currentItem = isOpen ? items[activeIndex] : null;
  const resolvedUrl = useMediaUrl(currentItem?.imageUrl);
  const authorAvatarSrc = useMediaUrl(author.avatarUrl);
  const zoom = ZOOM_STEPS[zoomStepIdx];

  useEffect(() => {
    if (!isOpen || activeIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && items.length > 1) {
        event.preventDefault();
        setConfirmingDelete(false);
        setZoomStepIdx(0);
        onIndexChange((activeIndex - 1 + items.length) % items.length);
      } else if (event.key === "ArrowRight" && items.length > 1) {
        event.preventDefault();
        setConfirmingDelete(false);
        setZoomStepIdx(0);
        onIndexChange((activeIndex + 1) % items.length);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setZoomStepIdx((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1));
      } else if (event.key === "-") {
        event.preventDefault();
        setZoomStepIdx((idx) => Math.max(0, idx - 1));
      } else if (event.key === "0") {
        event.preventDefault();
        setZoomStepIdx(0);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, activeIndex, items.length, onIndexChange]);

  const handleNavigate = (delta: number) => {
    if (activeIndex === null || items.length <= 1) return;
    setConfirmingDelete(false);
    setZoomStepIdx(0);
    onIndexChange((activeIndex + delta + items.length) % items.length);
  };

  const handleSharePhoto = async () => {
    try {
      if (typeof window !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
      }
      toast.success(t.gallery.sharePhotoCopied);
    } catch {
      toast.error(t.profile.shareErrorToast);
    }
  };

  const handleDelete = async () => {
    if (!currentItem || deleting) return;
    setDeleting(true);
    try {
      const res = await userService.deleteGalleryItem(currentItem.id);
      if (!res.success) {
        toast.error(res.error.message || t.gallery.deleteErrorToast);
        return;
      }
      setConfirmingDelete(false);
      setZoomStepIdx(0);
      onDeleted(currentItem.id);
      bumpDataRevision();
      toast.success(t.gallery.deletedToast);
      if (items.length <= 1) {
        onIndexChange(null);
      } else if (activeIndex !== null) {
        onIndexChange(Math.min(activeIndex, items.length - 2));
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setConfirmingDelete(false);
          setZoomStepIdx(0);
          onIndexChange(null);
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        data-testid="gallery-lightbox"
        className="fixed inset-0 top-0 left-0 z-50 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none border-0 bg-white p-0 ring-0 dark:bg-[#09090B] sm:max-w-none lg:flex-row lg:overflow-hidden"
      >
        {/* LEFT MEDIA STAGE (~70% Desktop, Top Block on Mobile) */}
        <div className="relative flex min-h-[340px] flex-col bg-[#F8FAFC] dark:bg-[#09090B] sm:min-h-[440px] lg:min-h-0 lg:flex-1">
          {/* Top Floating Controls: Back (Left) + Zoom Controls (Right) */}
          <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[#E5EBF2]/80 bg-white/95 px-3 py-2.5 backdrop-blur-xs dark:border-white/[0.08] dark:bg-[#0D0D10]/95 lg:absolute lg:inset-x-5 lg:top-4 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none dark:lg:bg-transparent">
            <DialogClose asChild>
              <button
                type="button"
                data-testid="gallery-lightbox-close"
                aria-label={t.gallery.lightboxBack}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-[#E5EBF2] bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227]"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.gallery.lightboxBack}</span>
              </button>
            </DialogClose>

            {/* Zoom Out / Reset / Zoom In Controls */}
            <div className="inline-flex items-center gap-1 rounded-full border border-[#E5EBF2] bg-white p-1 shadow-xs dark:border-white/[0.10] dark:bg-[#141418]/95">
              <button
                type="button"
                data-testid="gallery-zoom-out"
                disabled={zoomStepIdx === 0}
                aria-label={t.gallery.zoomOut}
                onClick={() => setZoomStepIdx((idx) => Math.max(0, idx - 1))}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-[#222227]"
              >
                <ZoomOut className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="gallery-zoom-reset"
                aria-label={t.gallery.zoomReset}
                onClick={() => setZoomStepIdx(0)}
                className="inline-flex min-h-9 items-center justify-center rounded-full px-2.5 text-xs font-semibold tabular-nums text-slate-800 transition-colors hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-[#222227]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                data-testid="gallery-zoom-in"
                disabled={zoomStepIdx === ZOOM_STEPS.length - 1}
                aria-label={t.gallery.zoomIn}
                onClick={() =>
                  setZoomStepIdx((idx) =>
                    Math.min(ZOOM_STEPS.length - 1, idx + 1),
                  )
                }
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-[#222227]"
              >
                <ZoomIn className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Centered Full-Resolution Photo Stage */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-6 lg:p-12">
            {resolvedUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedUrl}
                alt={currentItem?.caption || author.displayName}
                data-testid="gallery-lightbox-img"
                data-zoom={String(zoom)}
                style={{ transform: `scale(${zoom})` }}
                className="max-h-[58dvh] max-w-full rounded-xl object-contain shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none lg:max-h-[82dvh]"
              />
            )}

            {/* Prev / Next Navigation Arrows */}
            {items.length > 1 && (
              <>
                <button
                  type="button"
                  data-testid="gallery-lightbox-prev"
                  onClick={() => handleNavigate(-1)}
                  aria-label={t.gallery.lightboxPrev}
                  className="absolute top-1/2 left-3 z-10 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5EBF2] bg-white/95 text-slate-800 shadow-sm transition-colors hover:bg-white dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227] sm:left-5"
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="gallery-lightbox-next"
                  onClick={() => handleNavigate(1)}
                  aria-label={t.gallery.lightboxNext}
                  className="absolute top-1/2 right-3 z-10 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5EBF2] bg-white/95 text-slate-800 shadow-sm transition-colors hover:bg-white dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227] sm:right-5"
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* RIGHT DETAILS RAIL (Desktop 360px–390px, Vertical Block Below on Mobile) */}
        <aside className="flex w-full shrink-0 flex-col justify-between border-t border-[#E5EBF2] bg-white p-5 dark:border-white/[0.08] dark:bg-[#111114] sm:p-6 lg:w-[360px] lg:overflow-y-auto lg:border-t-0 lg:border-l xl:w-[390px]">
          <div className="space-y-5">
            {/* Author Row + Posted Date */}
            <div className="flex items-start justify-between gap-3 border-b border-[#E5EBF2] pb-4 dark:border-white/[0.08]">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar className="size-11 shrink-0 ring-2 ring-brand-blue-tint dark:ring-white/[0.12]">
                  {authorAvatarSrc && (
                    <AvatarImage
                      src={authorAvatarSrc}
                      alt={author.displayName}
                    />
                  )}
                  <AvatarFallback className="bg-brand-blue-tint text-xs font-bold text-brand-blue dark:text-zinc-200">
                    {getInitials(author.displayName)}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-0">
                  <DialogTitle className="truncate text-sm font-bold text-slate-900 dark:text-zinc-50">
                    {author.displayName}
                  </DialogTitle>
                  <DialogDescription className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                    {currentItem
                      ? `${t.gallery.postedOn} ${formatFullDate(currentItem.createdAt, locale)}`
                      : `@${author.username}`}
                  </DialogDescription>
                </div>
              </div>
            </div>

            {/* Caption */}
            {currentItem?.caption && (
              <p
                data-testid="gallery-lightbox-caption"
                className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-zinc-200"
              >
                {currentItem.caption}
              </p>
            )}

            {/* Tag Pills */}
            {currentItem && currentItem.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {currentItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[#E5EBF2] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-slate-700 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {/* Action Row: Share + Slide Counter + Own-Profile 2-Step Delete */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#E5EBF2] py-3 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="gallery-lightbox-share"
                  onClick={() => {
                    void handleSharePhoto();
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E5EBF2] bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
                >
                  <Share2 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.gallery.sharePhoto}</span>
                </button>

                <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-zinc-400">
                  {isOpen && activeIndex !== null
                    ? `${activeIndex + 1} / ${items.length}`
                    : ""}
                </span>
              </div>

              {isOwnProfile && currentItem && (
                <div className="flex items-center gap-1.5">
                  {confirmingDelete ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="inline-flex min-h-11 items-center rounded-full border border-[#E5EBF2] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
                      >
                        {t.gallery.cancelDelete}
                      </button>
                      <button
                        type="button"
                        data-testid="gallery-confirm-delete-btn"
                        disabled={deleting}
                        onClick={() => {
                          void handleDelete();
                        }}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-destructive px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                      >
                        {deleting && (
                          <LoaderCircle
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {deleting
                            ? t.gallery.deletingPhoto
                            : t.gallery.confirmDelete}
                        </span>
                      </button>
                    </>
                  ) : (
                    <>
                      {onEdit && (
                        <button
                          type="button"
                          data-testid="gallery-edit-btn"
                          onClick={() => {
                            setConfirmingDelete(false);
                            setZoomStepIdx(0);
                            onIndexChange(null);
                            onEdit(currentItem);
                          }}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E5EBF2] bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
                        >
                          <Pencil className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>{t.creatorCrud.edit}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="gallery-delete-btn"
                        onClick={() => setConfirmingDelete(true)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E5EBF2] bg-white px-3 text-xs font-semibold text-destructive transition-colors hover:border-destructive/30 hover:bg-red-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-rose-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.gallery.deletePhoto}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Compact Active on Campus Section */}
          <div className="mt-5 pt-2">
            <ActiveOnCampusRail
              variant="compact"
              events={events}
              listings={listings}
              maxItems={3}
              onItemNavigate={() => {
                setConfirmingDelete(false);
                setZoomStepIdx(0);
                onIndexChange(null);
              }}
            />
          </div>
        </aside>
      </DialogContent>
    </Dialog>
  );
}
