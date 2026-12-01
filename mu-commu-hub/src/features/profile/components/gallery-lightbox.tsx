"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Trash2, X } from "lucide-react";
import { toast } from "sonner";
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
import type { EntityId, GalleryItem, UserProfile } from "@/types";

export interface GalleryLightboxProps {
  items: readonly GalleryItem[];
  activeIndex: number | null;
  author: UserProfile;
  isOwnProfile: boolean;
  onIndexChange: (nextIndex: number | null) => void;
  onDeleted: (deletedId: EntityId) => void;
}

export function GalleryLightbox({
  items,
  activeIndex,
  author,
  isOwnProfile,
  onIndexChange,
  onDeleted,
}: GalleryLightboxProps) {
  const { t, locale } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const currentItem = isOpen ? items[activeIndex] : null;
  const resolvedUrl = useMediaUrl(currentItem?.imageUrl);

  useEffect(() => {
    if (!isOpen || activeIndex === null || items.length <= 1) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setConfirmingDelete(false);
        onIndexChange((activeIndex - 1 + items.length) % items.length);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setConfirmingDelete(false);
        onIndexChange((activeIndex + 1) % items.length);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, activeIndex, items.length, onIndexChange]);

  const handleNavigate = (delta: number) => {
    if (activeIndex === null || items.length <= 1) return;
    setConfirmingDelete(false);
    onIndexChange((activeIndex + delta + items.length) % items.length);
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
          onIndexChange(null);
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        data-testid="gallery-lightbox"
        className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl border border-border-subtle bg-surface-card p-0 shadow-2xl sm:max-w-4xl md:flex-row"
      >
        {/* Image Stage */}
        <div className="relative flex min-h-[280px] flex-1 items-center justify-center bg-slate-950 p-4 md:min-h-[480px]">
          {resolvedUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvedUrl}
              alt={currentItem?.caption || author.displayName}
              data-testid="gallery-lightbox-img"
              className="max-h-[68dvh] max-w-full rounded-lg object-contain"
            />
          )}

          {items.length > 1 && (
            <>
              <button
                type="button"
                data-testid="gallery-lightbox-prev"
                onClick={() => handleNavigate(-1)}
                aria-label={t.gallery.lightboxPrev}
                className="absolute top-1/2 left-3 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/80 text-white ring-1 ring-white/20 hover:bg-slate-800"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="gallery-lightbox-next"
                onClick={() => handleNavigate(1)}
                aria-label={t.gallery.lightboxNext}
                className="absolute top-1/2 right-3 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/80 text-white ring-1 ring-white/20 hover:bg-slate-800"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {/* Metadata Sidebar */}
        <div className="flex w-full shrink-0 flex-col justify-between border-t border-border-subtle bg-surface-card md:w-80 md:border-t-0 md:border-l">
          <div className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-2 border-b border-border-subtle pb-3">
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-bold text-ink">
                  {author.displayName}
                </DialogTitle>
                <DialogDescription className="text-xs tabular-nums text-muted-ink">
                  @{author.username}
                  {currentItem
                    ? ` · ${formatFullDate(currentItem.createdAt, locale)}`
                    : ""}
                </DialogDescription>
              </div>
              <DialogClose asChild>
                <button
                  type="button"
                  aria-label={t.gallery.lightboxClose}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-ink hover:bg-canvas hover:text-ink"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </DialogClose>
            </div>

            {currentItem?.caption && (
              <p
                data-testid="gallery-lightbox-caption"
                className="whitespace-pre-line text-sm leading-relaxed text-ink"
              >
                {currentItem.caption}
              </p>
            )}

            {currentItem && currentItem.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {currentItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Counter & Own-Profile Delete Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-canvas/60 px-5 py-3.5">
            <span className="text-xs font-semibold tabular-nums text-muted-ink">
              {isOpen && activeIndex !== null
                ? `${activeIndex + 1} / ${items.length}`
                : ""}
            </span>

            {isOwnProfile && currentItem && (
              <div className="flex items-center gap-2">
                {confirmingDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      className="inline-flex min-h-11 items-center rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-semibold text-ink hover:bg-canvas"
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
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-destructive px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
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
                  <button
                    type="button"
                    data-testid="gallery-delete-btn"
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-semibold text-destructive transition-colors hover:bg-red-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>{t.gallery.deletePhoto}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
