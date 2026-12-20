"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";

export interface ImageLightboxDialogProps {
  images: readonly string[];
  activeIndex: number | null;
  altPrefix: string;
  onIndexChange: (nextIndex: number | null) => void;
}

export function ImageLightboxDialog({
  images,
  activeIndex,
  altPrefix,
  onIndexChange,
}: ImageLightboxDialogProps) {
  const { t } = useTranslation();
  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < images.length;
  const currentSrc = isOpen ? images[activeIndex] : null;
  const resolvedUrl = useMediaUrl(currentSrc);

  useEffect(() => {
    if (!isOpen || activeIndex === null || images.length <= 1) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        onIndexChange((activeIndex - 1 + images.length) % images.length);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onIndexChange((activeIndex + 1) % images.length);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, activeIndex, images.length, onIndexChange]);

  const handlePrev = () => {
    if (activeIndex === null || images.length <= 1) return;
    onIndexChange((activeIndex - 1 + images.length) % images.length);
  };

  const handleNext = () => {
    if (activeIndex === null || images.length <= 1) return;
    onIndexChange((activeIndex + 1) % images.length);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onIndexChange(null);
      }}
    >
      <DialogContent
        showCloseButton={false}
        data-testid="image-lightbox-dialog"
        className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-[16px] border border-white/[0.10] bg-[#09090B] p-0 text-[#FAFAFA] sm:max-w-4xl"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="min-w-0">
            <DialogTitle className="truncate text-sm font-medium text-[#FAFAFA]">
              {altPrefix}
            </DialogTitle>
            <DialogDescription className="text-xs font-normal tabular-nums text-[#85858B]">
              {isOpen && activeIndex !== null
                ? `${activeIndex + 1} / ${images.length}`
                : t.communityDetail.lightboxTitle}
            </DialogDescription>
          </div>

          <DialogClose asChild>
            <button
              type="button"
              data-testid="lightbox-close-btn"
              aria-label={t.communityDetail.lightboxClose}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] border border-white/[0.10] bg-[#18181B] text-[#FAFAFA] transition-colors duration-150 hover:bg-[#222226]"
            >
              <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        {/* Image Stage */}
        <div className="relative flex min-h-[300px] flex-1 items-center justify-center bg-[#09090B] p-4 sm:min-h-[420px] sm:p-6">
          {resolvedUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvedUrl}
              alt={`${altPrefix} (${(activeIndex ?? 0) + 1})`}
              data-testid="lightbox-active-image"
              className="max-h-[72dvh] max-w-full rounded-[10px] object-contain"
            />
          )}

          {images.length > 1 && (
            <>
              <button
                type="button"
                data-testid="lightbox-prev-btn"
                onClick={handlePrev}
                aria-label={t.communityDetail.lightboxPrev}
                className="absolute top-1/2 left-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-[8px] border border-white/[0.12] bg-[#111114]/90 text-[#FAFAFA] transition-colors duration-150 hover:bg-[#18181B]"
              >
                <ChevronLeft
                  className="size-5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                data-testid="lightbox-next-btn"
                onClick={handleNext}
                aria-label={t.communityDetail.lightboxNext}
                className="absolute top-1/2 right-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-[8px] border border-white/[0.12] bg-[#111114]/90 text-[#FAFAFA] transition-colors duration-150 hover:bg-[#18181B]"
              >
                <ChevronRight
                  className="size-5"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
