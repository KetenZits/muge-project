"use client";

import { Camera, Heart, MessageCircle, Tag } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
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

function EditorialGalleryTile({
  item,
  summary,
  index,
  total,
  onClick,
}: {
  item: GalleryItem;
  summary?: GalleryInteractionSummary;
  index: number;
  total: number;
  onClick: () => void;
}) {
  const resolvedUrl = useMediaUrl(item.imageUrl);
  const likeCount = summary?.likeCount ?? 0;
  const commentCount = summary?.commentCount ?? 0;
  const isLiked = Boolean(summary?.isLikedByMe);

  return (
    <button
      type="button"
      data-testid={`gallery-tile-${item.id}`}
      onClick={onClick}
      className="group relative aspect-[4/3] w-full overflow-hidden rounded-[14px] border border-[#E5EBF2]/90 bg-slate-100 text-left transition-shadow hover:shadow-sm focus-visible:z-10 dark:border-white/[0.08] dark:bg-[#18181B]"
    >
      {resolvedUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={item.caption || "Gallery photo"}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      )}

      {/* Subtle Resting Bottom Bar: Tag Pill (Left) + Compact Like/Comment Pill (Right, always visible on touch) */}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 z-[1] flex items-center justify-between gap-1.5 transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0">
        {item.tags[0] ? (
          <span className="inline-flex min-w-0 max-w-[55%] items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs">
            <Tag className="size-2.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.tags[0]}</span>
          </span>
        ) : (
          <span />
        )}

        <span
          data-testid={`gallery-tile-counts-${item.id}`}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white ring-1 ring-white/15 backdrop-blur-xs"
        >
          <span
            data-testid={`gallery-tile-likes-${item.id}`}
            className="inline-flex items-center gap-1"
          >
            <Heart
              className={cn(
                "size-3 shrink-0",
                isLiked ? "fill-rose-500 text-rose-500" : "text-white",
              )}
              aria-hidden="true"
            />
            <span>{likeCount}</span>
          </span>
          <span
            data-testid={`gallery-tile-comments-${item.id}`}
            className="inline-flex items-center gap-1"
          >
            <MessageCircle className="size-3 shrink-0 text-white" aria-hidden="true" />
            <span>{commentCount}</span>
          </span>
        </span>
      </div>

      {/* Smooth Hover / Focus Instagram-Style Overlay Revealing Engagement, Caption & Index */}
      <div className="pointer-events-none absolute inset-0 z-[2] flex flex-col justify-between bg-gradient-to-t from-black/85 via-black/40 to-black/20 p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none sm:p-3.5">
        <div className="flex items-center justify-end">
          <span className="rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white/90 ring-1 ring-white/15 backdrop-blur-xs">
            {index + 1} / {total}
          </span>
        </div>

        <div className="flex items-center justify-center gap-4 text-sm font-bold tabular-nums text-white drop-shadow-xs">
          <span className="inline-flex items-center gap-1.5">
            <Heart
              className={cn(
                "size-4 shrink-0",
                isLiked ? "fill-rose-500 text-rose-500" : "fill-white text-white",
              )}
              aria-hidden="true"
            />
            <span>{likeCount}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle
              className="size-4 shrink-0 fill-white text-white"
              aria-hidden="true"
            />
            <span>{commentCount}</span>
          </span>
        </div>

        <div className="min-w-0">
          {item.caption && (
            <p className="line-clamp-2 text-xs leading-snug font-medium text-white">
              {item.caption}
            </p>
          )}
          {item.tags.length > 0 && (
            <p className="mt-1 truncate text-[11px] font-medium text-zinc-300">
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
}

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
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-blue px-5 text-sm font-semibold text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Camera className="size-4" aria-hidden="true" />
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
      className="grid grid-cols-2 gap-3.5 md:grid-cols-3 sm:gap-4"
    >
      {items.map((item, idx) => (
        <EditorialGalleryTile
          key={item.id}
          item={item}
          summary={interactionCounts?.[item.id]}
          index={idx}
          total={items.length}
          onClick={() => onOpenPhoto(idx)}
        />
      ))}
    </div>
  );
}
