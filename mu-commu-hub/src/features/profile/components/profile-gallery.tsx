"use client";

import { Camera, Tag } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import type { GalleryItem } from "@/types";

export interface ProfileGalleryProps {
  items: readonly GalleryItem[];
  isOwnProfile: boolean;
  onOpenPhoto: (index: number) => void;
  onOpenAddPhoto: () => void;
}

function EditorialGalleryTile({
  item,
  index,
  total,
  onClick,
}: {
  item: GalleryItem;
  index: number;
  total: number;
  onClick: () => void;
}) {
  const resolvedUrl = useMediaUrl(item.imageUrl);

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
          className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      )}

      {/* Subtle Resting Bottom-Left Tag Pill (fades cleanly when hover scrim opens) */}
      {item.tags[0] && (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 z-[1] inline-flex max-w-[calc(100%-1.25rem)] items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-xs transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0">
          <Tag className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{item.tags[0]}</span>
        </span>
      )}

      {/* Smooth Hover / Focus Dark Gradient Revealing Caption & Photo Index */}
      <div className="pointer-events-none absolute inset-0 z-[2] flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/25 to-transparent p-3.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
        {item.caption && (
          <p className="line-clamp-2 text-xs leading-snug font-medium text-white">
            {item.caption}
          </p>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-200">
          <span className="truncate">
            {item.tags.length > 0
              ? item.tags
                  .slice(0, 2)
                  .map((tg) => `#${tg}`)
                  .join(" ")
              : ""}
          </span>
          <span className="shrink-0 tabular-nums text-white/90">
            {index + 1} / {total}
          </span>
        </div>
      </div>
    </button>
  );
}

export function ProfileGallery({
  items,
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
          index={idx}
          total={items.length}
          onClick={() => onOpenPhoto(idx)}
        />
      ))}
    </div>
  );
}
