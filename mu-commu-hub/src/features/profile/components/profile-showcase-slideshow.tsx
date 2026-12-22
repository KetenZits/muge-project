"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { GalleryItem, UserProfile } from "@/types";

export interface ProfileShowcaseSlideshowProps {
  items: readonly GalleryItem[];
  profile: UserProfile;
  isOwnProfile: boolean;
  variant?: "card" | "banner";
  onSelectPhoto: (index: number) => void;
  onOpenAddPhoto?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function SlideshowSlideLayer({
  item,
  isActive,
}: {
  item: GalleryItem;
  isActive: boolean;
}) {
  const resolvedUrl = useMediaUrl(item.imageUrl);

  return (
    <div
      aria-hidden={!isActive}
      className={cn(
        "absolute inset-0 transition-opacity duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        isActive ? "z-[1] opacity-100" : "pointer-events-none z-0 opacity-0",
      )}
    >
      {resolvedUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={item.caption || "Showcase photo"}
          loading={isActive ? "eager" : "lazy"}
          decoding="async"
          className="size-full object-cover"
        />
      )}
    </div>
  );
}

/**
 * Interactive Showcase Slideshow driven by the student's posted `GalleryItem[]`.
 * - `variant="card"`: Desktop editorial 16:9 frame with crossfade, hover/focus
 *   Prev/Next arrows, Play/Pause control, caption scrim & quiet counter.
 * - `variant="banner"`: Mobile cover banner behind the overlapping avatar.
 * Automatically pauses on hover, focus, or `prefers-reduced-motion: reduce`.
 */
export function ProfileShowcaseSlideshow({
  items,
  profile,
  isOwnProfile,
  variant = "card",
  onSelectPhoto,
  onOpenAddPhoto,
}: ProfileShowcaseSlideshowProps) {
  const { t } = useTranslation();
  const [rawIndex, setRawIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const count = items.length;
  const activeIndex = count > 0 ? ((rawIndex % count) + count) % count : 0;
  const activeItem = count > 0 ? items[activeIndex] : null;
  const nextIndex = count > 1 ? (activeIndex + 1) % count : null;

  // Mount only the active slide plus at most 1 preloaded next slide (never all 60)
  const mountedSlides: Array<{ item: GalleryItem; idx: number }> = [];
  if (count > 0) {
    mountedSlides.push({ item: items[activeIndex], idx: activeIndex });
    if (nextIndex !== null && nextIndex !== activeIndex) {
      mountedSlides.push({ item: items[nextIndex], idx: nextIndex });
    }
  }

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (
      count <= 1 ||
      paused ||
      isHovered ||
      isFocused ||
      prefersReducedMotion
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setRawIndex((prev) => (prev + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [count, paused, isHovered, isFocused, prefersReducedMotion]);

  const handleStep = (delta: number) => {
    if (count <= 1) return;
    setRawIndex((prev) => (prev + delta + count) % count);
  };

  // Empty Gallery State: Quiet Archival Folio Placeholder
  if (count === 0) {
    const isBanner = variant === "banner";
    return (
      <div
        data-testid={
          isBanner ? "profile-mobile-banner" : "profile-showcase-slideshow"
        }
        className={cn(
          "relative flex w-full flex-col items-center justify-center overflow-hidden bg-[#F4F6F9] text-slate-900 dark:bg-[#18181B] dark:text-[#FAFAFA]",
          isBanner
            ? "h-44 rounded-t-[16px] border-b border-slate-900/[0.08] dark:border-white/[0.08] sm:h-48"
            : "aspect-[16/9] rounded-[12px] border border-slate-900/[0.08] p-6 text-center dark:border-white/[0.08]",
        )}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-12 items-center justify-center rounded-[12px] border border-slate-900/[0.08] bg-white text-sm font-medium text-slate-700 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200">
            {getInitials(profile.displayName)}
          </div>
          <div className="space-y-1 px-4">
            <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
              {profile.displayName}
            </p>
            <p className="line-clamp-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {profile.faculty}
            </p>
          </div>
          {!isBanner && isOwnProfile && onOpenAddPhoto && (
            <button
              type="button"
              data-testid="slideshow-add-first-btn"
              onClick={onOpenAddPhoto}
              className="mt-1 inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-xs font-medium text-slate-800 transition-[background-color,transform] duration-150 hover:bg-slate-50 active:scale-[0.98] dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-100 dark:hover:bg-[#222226]"
            >
              <Plus
                className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.profile.showcaseAddFirst}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Mobile Cover Banner Mode (< lg)
  if (variant === "banner") {
    return (
      <div
        data-testid="profile-mobile-banner"
        className="relative h-44 w-full overflow-hidden rounded-t-[16px] bg-slate-950 dark:bg-[#09090B] sm:h-48"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {mountedSlides.map(({ item, idx }) => (
          <SlideshowSlideLayer
            key={item.id}
            item={item}
            isActive={idx === activeIndex}
          />
        ))}

        {/* Clickable backdrop to open Lightbox */}
        <button
          type="button"
          onClick={() => onSelectPhoto(activeIndex)}
          aria-label={t.profile.showcaseOpenPhoto}
          className="absolute inset-0 z-[2] cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
        />

        {/* Subtle Edge Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-black/25 via-transparent to-black/35"
        />

        {/* Minimal Top-Right Dot Indicators */}
        {count > 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-3 right-3 z-[4] flex items-center gap-1.5 rounded-[6px] bg-black/45 px-2 py-1"
          >
            {items.slice(0, 6).map((item, idx) => (
              <span
                key={item.id}
                className={cn(
                  "size-1.5 rounded-full transition-opacity duration-150 motion-reduce:transition-none",
                  idx === activeIndex ? "bg-white opacity-100" : "bg-white opacity-40",
                )}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Desktop Editorial 16:9 Showcase Frame
  return (
    <div
      data-testid="profile-showcase-slideshow"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      className="group relative aspect-[16/9] w-full overflow-hidden rounded-[12px] border border-slate-900/[0.08] bg-slate-950 dark:border-white/[0.08] dark:bg-[#09090B]"
    >
      {/* Crossfading Photo Slides (active + 1 preloaded next slide only) */}
      {mountedSlides.map(({ item, idx }) => (
        <SlideshowSlideLayer
          key={item.id}
          item={item}
          isActive={idx === activeIndex}
        />
      ))}

      {/* Main Click Area -> Opens Active Slide in Lightbox */}
      <button
        type="button"
        data-testid="slideshow-open-lightbox"
        onClick={() => onSelectPhoto(activeIndex)}
        aria-label={t.profile.showcaseOpenPhoto}
        className="absolute inset-0 z-[2] cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      />

      {/* Restrained Top & Bottom Scrims */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-16 bg-gradient-to-b from-black/40 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] h-24 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
      />

      {/* Top Controls: Quiet Tag (Left) + Play/Pause (Right) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[4] flex items-center justify-between gap-2">
        <div className="flex items-center">
          {activeItem?.tags[0] ? (
            <span className="inline-flex items-center rounded-[6px] bg-black/50 px-2 py-1 text-xs font-normal text-white/95">
              #{activeItem.tags[0]}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-[6px] bg-black/50 px-2 py-1 text-xs font-normal text-white/95">
              {t.profile.showcaseEmptyTitle}
            </span>
          )}
        </div>

        {count > 1 && (
          <button
            type="button"
            data-testid="slideshow-play-toggle"
            aria-pressed={paused}
            aria-label={
              paused ? t.profile.showcasePlay : t.profile.showcasePause
            }
            onClick={(e) => {
              e.stopPropagation();
              setPaused((prev) => !prev);
            }}
            className="pointer-events-auto inline-flex size-9 items-center justify-center rounded-[8px] bg-black/50 text-white/95 transition-colors duration-150 hover:bg-black/75"
          >
            {paused ? (
              <Play
                className="size-4 fill-current"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <Pause className="size-4" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Hover / Focus Prev & Next Arrows */}
      {count > 1 && (
        <>
          <button
            type="button"
            data-testid="slideshow-prev"
            aria-label={t.profile.showcasePrev}
            onClick={(e) => {
              e.stopPropagation();
              handleStep(-1);
            }}
            className="absolute top-1/2 left-3 z-[4] inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-[8px] bg-black/55 text-white opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-black/80 motion-reduce:transition-none"
          >
            <ChevronLeft
              className="size-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            data-testid="slideshow-next"
            aria-label={t.profile.showcaseNext}
            onClick={(e) => {
              e.stopPropagation();
              handleStep(1);
            }}
            className="absolute top-1/2 right-3 z-[4] inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-[8px] bg-black/55 text-white opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-black/80 motion-reduce:transition-none"
          >
            <ChevronRight
              className="size-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
        </>
      )}

      {/* Bottom Scrim Overlay: 1-Line Caption + Quiet Dots + Tabular Counter */}
      <div className="pointer-events-none absolute inset-x-4 bottom-3 z-[4] flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          {activeItem?.caption && (
            <p
              data-testid="slideshow-active-caption"
              className="line-clamp-1 text-sm font-normal text-white/95"
            >
              {activeItem.caption}
            </p>
          )}
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-3">
          {count > 1 && (
            <div className="flex items-center gap-1.5">
              {items.slice(0, 7).map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`${idx + 1} / ${count}`}
                  aria-current={idx === activeIndex ? "true" : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRawIndex(idx);
                  }}
                  className={cn(
                    "size-2 rounded-full transition-opacity duration-150 motion-reduce:transition-none",
                    idx === activeIndex
                      ? "bg-white opacity-100"
                      : "bg-white opacity-40 hover:opacity-75",
                  )}
                />
              ))}
            </div>
          )}

          <span
            data-testid="slideshow-counter"
            className="text-xs font-normal tabular-nums text-white/90"
          >
            {activeIndex + 1} / {count}
          </span>
        </div>
      </div>
    </div>
  );
}
