"use client";

import { memo } from "react";
import { Camera, Heart, MessageCircle } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import type {
  EntityId,
  GalleryInteractionSummary,
  GalleryItem,
} from "@/types";

export interface ProfileGalleryProps {
  items: readonly GalleryItem[];
  interactionCounts?: Readonly<Record<EntityId, GalleryInteractionSummary>>;
  isOwnProfile: boolean;
  onOpenPhoto: (index: number) => void;
  onOpenAddPhoto: () => void;
}

const EditorialGalleryTile = memo(function EditorialGalleryTile({
  item,
  summary,
  index,
  total,
  onOpenPhoto,
}: {
  item: GalleryItem;
  summary?: GalleryInteractionSummary;
  index: number;
  total: number;
  onOpenPhoto: (index: number) => void;
}) {
  const resolvedUrl = useMediaUrl(item.imageUrl);
  const likeCount = summary?.likeCount ?? 0;
  const commentCount = summary?.commentCount ?? 0;
  const isLiked = Boolean(summary?.isLikedByMe);

  return (
    <button
      type="button"
      data-testid={`gallery-tile-${item.id}`}
      onClick={() => onOpenPhoto(index)}
      className="group relative aspect-[4/3] w-full overflow-hidden rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] text-left focus-visible:z-10 dark:border-white/[0.08] dark:bg-[#18181B]"
    >
      {resolvedUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={item.caption || "Gallery photo"}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      )}

      {/* Resting Contact-Sheet Edge Scrim: Clean Metadata Without Pill Clutter */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-3 pt-8 pb-2.5 text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.45)] transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0">
        {item.tags[0] ? (
          <span className="min-w-0 truncate text-xs font-normal text-white/90">
            #{item.tags[0]}
          </span>
        ) : (
          <span />
        )}

        <span
          data-testid={`gallery-tile-counts-${item.id}`}
          className="inline-flex shrink-0 items-center gap-2.5 text-xs font-medium tabular-nums text-white/95"
        >
          <span
            data-testid={`gallery-tile-likes-${item.id}`}
            className="inline-flex items-center gap-1"
          >
            <Heart
              className={cn(
                "size-3.5 shrink-0",
                isLiked ? "fill-rose-500 text-rose-500" : "text-white/90",
              )}
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{likeCount}</span>
          </span>
          <span
            data-testid={`gallery-tile-comments-${item.id}`}
            className="inline-flex items-center gap-1"
          >
            <MessageCircle
              className="size-3.5 shrink-0 text-white/90"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{commentCount}</span>
          </span>
        </span>
      </div>

      {/* Hover / Focus Editorial Overlay Revealing Engagement, Caption & Index */}
      <div className="pointer-events-none absolute inset-0 z-[2] flex flex-col justify-between bg-black/55 p-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
        <div className="flex items-center justify-end">
          <span className="text-xs font-normal tabular-nums text-white/80">
            {index + 1} / {total}
          </span>
        </div>

        <div className="flex items-center justify-center gap-4 text-sm font-medium tabular-nums text-white">
          <span className="inline-flex items-center gap-1.5">
            <Heart
              className={cn(
                "size-4 shrink-0",
                isLiked
                  ? "fill-rose-500 text-rose-500"
                  : "fill-white text-white",
              )}
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{likeCount}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle
              className="size-4 shrink-0 fill-white text-white"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{commentCount}</span>
          </span>
        </div>

        <div className="min-w-0">
          {item.caption && (
            <p
              lang={getTextLang(item.caption)}
              className={cn(
                THAI_SAFE_WRAP,
                "line-clamp-2 text-xs leading-snug font-normal text-white/95",
              )}
            >
              {item.caption}
            </p>
          )}
          {item.tags.length > 0 && (
            <p className="mt-1 truncate text-xs font-normal text-white/70">
              {item.tags
                .slice(0, 2)
                .map((tg) => `#${tg}`)
                .join(" ")}
            </p>
          )}
        </div>
      </div>
    </button>
  );
});

export function ProfileGallery({
  items,
  interactionCounts,
  isOwnProfile,
  onOpenPhoto,
  onOpenAddPhoto,
}: ProfileGalleryProps) {
  const { t } = useTranslation();

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Camera}
        title={isOwnProfile ? t.gallery.emptyOwnTitle : t.gallery.emptyPeerTitle}
        description={
          isOwnProfile
            ? t.gallery.emptyOwnDescription
            : t.gallery.emptyPeerDescription
        }
        action={
          isOwnProfile ? (
            <button
              type="button"
              onClick={onOpenAddPhoto}
              className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <Camera className="size-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{t.gallery.addPhotoCta}</span>
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div
      data-testid="profile-gallery-grid"
      className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3"
    >
      {items.map((item, idx) => (
        <EditorialGalleryTile
          key={item.id}
          item={item}
          summary={interactionCounts?.[item.id]}
          index={idx}
          total={items.length}
          onOpenPhoto={onOpenPhoto}
        />
      ))}
    </div>
  );
}
