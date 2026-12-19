"use client";

import { useState } from "react";
import Link from "next/link";
import { Flag, Heart, MessageCircle, Pin } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { CreatorActionMenu } from "@/components/shared/creator-action-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { communityService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { CommunityPost, Locale, UserProfile } from "@/types";
import { ImageLightboxDialog } from "./image-lightbox-dialog";

export interface CommunityPostCardProps {
  post: CommunityPost;
  author?: UserProfile;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatPostTimestamp(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function PostImageTile({
  src,
  alt,
  spanFull,
  onClick,
}: {
  src: string;
  alt: string;
  spanFull?: boolean;
  onClick: () => void;
}) {
  const resolvedUrl = useMediaUrl(src);

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="post-image-thumb"
      className={cn(
        "group/img relative overflow-hidden rounded-[8px] border border-border-subtle bg-canvas text-left focus-visible:z-10",
        spanFull ? "col-span-2 aspect-[16/9] max-h-80" : "aspect-[4/3]",
      )}
    >
      {resolvedUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-300 group-hover/img:scale-[1.03]"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-xs text-muted-ink">
          ...
        </div>
      )}
    </button>
  );
}

export function CommunityPostCard({ post, author }: CommunityPostCardProps) {
  const { t, locale } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const openEditPostModal = useUiStore((s) => s.openEditPostModal);
  const openReportModal = useUiStore((s) => s.openReportModal);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const authorAvatarSrc = useMediaUrl(author?.avatarUrl);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isCreator = Boolean(currentUser && currentUser.id === post.authorId);
  const visibleImages = post.imageUrls.slice(0, 4);
  const timestamp = formatPostTimestamp(post.createdAt, locale);

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await communityService.deletePost(post.id);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.postDeleteErrorToast);
        return;
      }
      setDeleteDialogOpen(false);
      bumpDataRevision();
      toast.success(t.creatorCrud.postDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article
      data-testid={`community-post-${post.id}`}
      data-pinned={post.isPinned ? "true" : "false"}
      className={cn(
        "rounded-card border bg-surface-card p-5 transition-colors",
        post.isPinned
          ? "border-[var(--accent-communities)]/35 bg-[var(--tint-communities)]/25 dark:border-white/[0.16] dark:bg-white/[0.04]"
          : "border-border-subtle",
      )}
    >
      {/* Author Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {author ? (
          <Link
            href={`/profile/${author.username}`}
            className="group flex min-w-0 items-center gap-3 rounded-xl transition-colors"
          >
            <Avatar size="default">
              {authorAvatarSrc && (
                <AvatarImage src={authorAvatarSrc} alt={author.displayName} />
              )}
              <AvatarFallback className="bg-[var(--tint-communities)] text-xs font-semibold text-[var(--accent-communities-text)]">
                {getInitials(author.displayName)}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate text-sm font-semibold text-ink group-hover:text-[var(--accent-communities-text)]">
                  {author.displayName}
                </span>
                <span className="text-xs text-muted-ink">@{author.username}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-ink">
                <span className="inline-flex items-center rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted-ink">
                  {author.faculty} · {t.common.yearPrefix} {author.year}
                </span>
                <time
                  dateTime={post.createdAt}
                  className="tabular-nums text-muted-ink"
                >
                  {timestamp}
                </time>
              </div>
            </div>
          </Link>
        ) : (
          <time
            dateTime={post.createdAt}
            className="text-xs tabular-nums text-muted-ink"
          >
            {timestamp}
          </time>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          {post.isPinned && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--tint-communities)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-communities-text)]">
              <Pin className="size-3 shrink-0" aria-hidden="true" />
              {t.communityDetail.pinnedBadge}
            </span>
          )}
          {isCreator && (
            <CreatorActionMenu
              testIdPrefix={`post-actions-${post.id}`}
              onEdit={() => openEditPostModal(post)}
              onDelete={() => setDeleteDialogOpen(true)}
            />
          )}
        </div>
      </div>

      {/* Post Title & Content */}
      <div className="mt-3.5 space-y-2">
        <h3 className="text-base font-bold tracking-tight text-ink sm:text-[17px]">
          {post.title}
        </h3>
        {post.content.trim().length > 0 && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted-ink">
            {post.content}
          </p>
        )}
      </div>

      {/* Responsive Image Grid (1–4 images) */}
      {visibleImages.length > 0 && (
        <div
          className={cn(
            "mt-4 grid gap-2",
            visibleImages.length === 1 ? "grid-cols-1" : "grid-cols-2",
          )}
        >
          {visibleImages.map((imgUrl, idx) => (
            <PostImageTile
              key={`${post.id}-img-${idx}`}
              src={imgUrl}
              alt={`${post.title} (${idx + 1})`}
              spanFull={
                visibleImages.length === 1 ||
                (visibleImages.length === 3 && idx === 2)
              }
              onClick={() => setLightboxIndex(idx)}
            />
          ))}
        </div>
      )}

      {/* Subtle Metadata Footer */}
      <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-border-subtle pt-3 text-xs font-medium tabular-nums text-muted-ink">
        <span className="inline-flex items-center gap-1.5">
          <Heart className="size-3.5 text-muted-ink" aria-hidden="true" />
          {post.likeCount} {t.communityDetail.likesUnit}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MessageCircle
            className="size-3.5 text-muted-ink"
            aria-hidden="true"
          />
          {post.commentCount} {t.communityDetail.commentsUnit}
        </span>

        {!isCreator && currentUser && (
          <button
            type="button"
            data-testid={`report-post-${post.id}`}
            onClick={() =>
              openReportModal({
                targetType: "community_post",
                targetId: post.id,
                targetLabel: post.title,
                targetOwnerId: post.authorId,
              })
            }
            aria-label={t.reports.reportPost}
            title={t.reports.reportPost}
            className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-[8px] text-muted-ink transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
          >
            <Flag className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <ImageLightboxDialog
        images={visibleImages}
        activeIndex={lightboxIndex}
        altPrefix={post.title}
        onIndexChange={setLightboxIndex}
      />

      {isCreator && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          title={t.creatorCrud.postDeleteTitle}
          description={t.creatorCrud.postDeleteDescription}
          targetLabel={post.title}
          isDeleting={deleting}
          onConfirm={handleConfirmDelete}
        />
      )}
    </article>
  );
}
