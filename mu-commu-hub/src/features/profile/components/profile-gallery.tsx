"use client";

import { useState } from "react";
import { Camera, Tag } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import type { EntityId, GalleryItem, UserProfile } from "@/types";
import { GalleryLightbox } from "./gallery-lightbox";

export interface ProfileGalleryProps {
  items: readonly GalleryItem[];
  author: UserProfile;
  isOwnProfile: boolean;
  onOpenAddPhoto: () => void;
  onItemDeleted: (deletedId: EntityId) => void;
}

function GallerySquareTile({
  item,
  onClick,
}: {
  item: GalleryItem;
  onClick: () => void;
}) {
  const resolvedUrl = useMediaUrl(item.imageUrl);

  return (
    <button
      type="button"
      data-testid={`gallery-tile-${item.id}`}
      onClick={onClick}
      className="group relative aspect-square w-full overflow-hidden rounded-xl border border-border-subtle bg-slate-100 text-left focus-visible:z-10"
    >
      {resolvedUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={item.caption || "Gallery photo"}
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
      )}

      {/* Subtle Hover Overlay */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
        {item.caption && (
          <p className="line-clamp-2 text-xs font-medium leading-snug text-white">
            {item.caption}
          </p>
        )}
        {item.tags.length > 0 && (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-200">
            <Tag className="size-3 shrink-0" aria-hidden="true" />
            {item.tags.slice(0, 2).map((tg) => `#${tg}`).join(" ")}
          </span>
        )}
      </div>
    </button>
  );
}

export function ProfileGallery({
  items,
  author,
  isOwnProfile,
  onOpenAddPhoto,
  onItemDeleted,
}: ProfileGalleryProps) {
  const { t } = useTranslation();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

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
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-blue-hover"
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
    <div className="space-y-4">
      <div
        data-testid="profile-gallery-grid"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4"
      >
        {items.map((item, idx) => (
          <GallerySquareTile
            key={item.id}
            item={item}
            onClick={() => setLightboxIndex(idx)}
          />
        ))}
      </div>

      <GalleryLightbox
        items={items}
        activeIndex={lightboxIndex}
        author={author}
        isOwnProfile={isOwnProfile}
        onIndexChange={setLightboxIndex}
        onDeleted={onItemDeleted}
      />
    </div>
  );
}
