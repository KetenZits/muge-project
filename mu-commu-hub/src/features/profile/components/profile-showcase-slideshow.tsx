"use client";

import { useEffect, useState } from "react";
import {
  Camera,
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
        "absolute inset-0 transition-opacity duration-500 ease-out motion-reduce:transition-none",
        isActive ? "z-[1] opacity-100" : "pointer-events-none z-0 opacity-0",
      )}
    >
      {resolvedUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={item.caption || "Showcase photo"}
          className="size-full object-cover"
        />
      )}
    </div>
  );
}

/**
 * Interactive auto-playing Showcase Slideshow driven by the student's posted
 * `GalleryItem[]` photos.
 * - `variant="card"`: Desktop editorial 16:10 showcase card with crossfade,
 *   hover/focus Prev/Next arrows, Play/Pause control, caption scrim & dots.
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

  // Empty Gallery State: Architectural Navy Blueprint Monogram Card
  if (count === 0) {
    const isBanner = variant === "banner";
    return (
      <div
        data-testid={
          isBanner ? "profile-mobile-banner" : "profile-showcase-slideshow"
        }
        className={cn(
          "relative flex w-full flex-col items-center justify-center overflow-hidden bg-[#0B1F3A] text-white dark:bg-[#09090B]",
          isBanner
            ? "h-44 rounded-t-[20px] sm:h-52"
            : "aspect-[16/10] rounded-[12px] border border-[#E5EBF2]/80 p-6 text-center dark:border-white/[0.08]",
        )}
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      >
        <div className="relative z-10 flex flex-col items-center gap-2.5 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-base font-bold tracking-tight text-white shadow-xs backdrop-blur-xs">
            {getInitials(profile.displayName)}
          </div>
          <div className="space-y-0.5 px-4">
            <p className="text-sm font-bold tracking-tight text-white">
              {profile.displayName}
            </p>
            <p className="line-clamp-1 text-xs text-zinc-300">
              {profile.faculty}
            </p>
          </div>
          {!isBanner && isOwnProfile && onOpenAddPhoto && (
            <button
              type="button"
              data-testid="slideshow-add-first-btn"
              onClick={onOpenAddPhoto}
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#0B1F3A] shadow-sm transition-colors hover:bg-blue-50 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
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
        className="relative h-44 w-full overflow-hidden rounded-t-[20px] bg-[#0B1F3A] dark:bg-[#09090B] sm:h-52"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {items.map((item, idx) => (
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

        {/* Subtle Top & Bottom Scrims */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-black/35 via-transparent to-black/45"
        />

        {/* Minimal Top-Right Dot Indicators */}
        {count > 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-3.5 right-3.5 z-[4] flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1.5 backdrop-blur-xs"
          >
            {items.slice(0, 6).map((item, idx) => (
              <span
                key={item.id}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none",
                  idx === activeIndex
                    ? "w-4 bg-white"
                    : "w-1.5 bg-white/50",
                )}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Desktop Editorial 16:10 Card Mode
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
      className="group relative aspect-[16/10] w-full overflow-hidden rounded-[12px] border border-[#E5EBF2]/90 bg-[#0B1F3A] shadow-2xs dark:border-white/[0.08] dark:bg-[#09090B]"
    >
      {/* Crossfading Photo Slides */}
      {items.map((item, idx) => (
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
        className="absolute inset-0 z-[2] cursor-pointer focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-white"
      />

      {/* Subtle Top & Bottom Gradient Scrims */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-20 bg-gradient-to-b from-black/45 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent"
      />

      {/* Top Controls: Tag Pill (Left) + Play/Pause (Right) */}
      <div className="pointer-events-none absolute inset-x-3.5 top-3.5 z-[4] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {activeItem?.tags[0] ? (
            <span className="inline-flex items-center rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs">
              #{activeItem.tags[0]}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs">
              <Camera className="size-3 shrink-0" aria-hidden="true" />
              <span>{t.profile.showcaseEmptyTitle}</span>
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
            className="pointer-events-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20 backdrop-blur-xs transition-colors hover:bg-black/80"
          >
            {paused ? (
              <Play className="size-4 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="size-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Hover / Focus Prev & Next Chevrons */}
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
            className="absolute top-1/2 left-3 z-[4] inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white opacity-0 ring-1 ring-white/20 backdrop-blur-xs transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-black/85 motion-reduce:transition-none"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="slideshow-next"
            aria-label={t.profile.showcaseNext}
            onClick={(e) => {
              e.stopPropagation();
              handleStep(1);
            }}
            className="absolute top-1/2 right-3 z-[4] inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white opacity-0 ring-1 ring-white/20 backdrop-blur-xs transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-black/85 motion-reduce:transition-none"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Bottom Scrim Overlay: 1-Line Caption + Counter + Interactive Progress Dots */}
      <div className="pointer-events-none absolute inset-x-4 bottom-3.5 z-[4] flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          {activeItem?.caption && (
            <p
              data-testid="slideshow-active-caption"
              className="line-clamp-1 text-sm font-medium text-white drop-shadow-xs"
            >
              {activeItem.caption}
            </p>
          )}
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-2.5">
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
                    "h-2 rounded-full transition-all duration-300 motion-reduce:transition-none",
                    idx === activeIndex
                      ? "w-5 bg-white"
                      : "w-2 bg-white/50 hover:bg-white/80",
                  )}
                />
              ))}
            </div>
          )}

          <span
            data-testid="slideshow-counter"
            className="rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white ring-1 ring-white/15 backdrop-blur-xs"
          >
            {activeIndex + 1} / {count}
          </span>
        </div>
      </div>
    </div>
  );
}
