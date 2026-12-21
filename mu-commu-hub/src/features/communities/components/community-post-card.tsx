"use client";

import { memo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Flag, Heart, MessageCircle, Pin } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { CreatorActionMenu } from "@/components/shared/creator-action-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import { communityService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { CommunityPost, Locale, UserProfile } from "@/types";

const ImageLightboxDialog = dynamic(
  () =>
    import("./image-lightbox-dialog").then((m) => m.ImageLightboxDialog),
  { ssr: false },
);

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
        "group/img relative overflow-hidden rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] text-left focus-visible:z-10 dark:border-white/[0.08] dark:bg-[#18181B]",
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
          className="size-full object-cover transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover/img:scale-[1.02]"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-xs text-slate-400 dark:text-[#85858B]">
          …
        </div>
      )}
    </button>
  );
}

export const CommunityPostCard = memo(function CommunityPostCard({
  post,
  author,
}: CommunityPostCardProps) {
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
        "rounded-[16px] border bg-white p-5 transition-[border-color] duration-150 dark:bg-[#111114]",
        post.isPinned
          ? "border-[#17468C]/25 dark:border-white/[0.16]"
          : "border-slate-900/[0.08] dark:border-white/[0.08]",
      )}
    >
      {/* Author Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {author ? (
          <Link
            href={`/profile/${author.username}`}
            className="group flex min-w-0 items-center gap-3 rounded-[10px] transition-colors duration-150"
          >
            <Avatar className="size-9 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
              {authorAvatarSrc && (
                <AvatarImage
                  src={authorAvatarSrc}
                  alt={author.displayName}
                  loading="lazy"
                />
              )}
              <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                {getInitials(author.displayName)}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate text-sm font-medium text-slate-900 transition-colors duration-150 group-hover:text-[#17468C] dark:text-[#FAFAFA] dark:group-hover:text-white">
                  {author.displayName}
                </span>
                <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  @{author.username}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                <span>
                  {author.faculty} · {t.common.yearPrefix} {author.year}
                </span>
                <span aria-hidden="true">·</span>
                <time dateTime={post.createdAt} className="tabular-nums">
                  {timestamp}
                </time>
              </div>
            </div>
          </Link>
        ) : (
          <time
            dateTime={post.createdAt}
            className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]"
          >
            {timestamp}
          </time>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          {post.isPinned && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[#17468C]/20 bg-[#EDF3FB] px-2 py-0.5 text-xs font-medium text-[#17468C] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-zinc-200">
              <Pin
                className="size-3.5 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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
      <div className="mt-3.5 min-w-0 space-y-2">
        <h3
          lang={getTextLang(post.title)}
          className={cn(
            THAI_SAFE_WRAP,
            "text-base leading-snug font-medium text-slate-900 dark:text-[#FAFAFA]",
          )}
        >
          {post.title}
        </h3>
        {post.content.trim().length > 0 && (
          <p
            lang={getTextLang(post.content)}
            className={cn(
              THAI_SAFE_WRAP,
              "whitespace-pre-line text-sm leading-relaxed font-normal text-slate-600 dark:text-zinc-300",
            )}
          >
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
      <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-900/[0.08] pt-3 text-xs font-normal tabular-nums text-slate-500 dark:border-white/[0.08] dark:text-[#85858B]">
        <span className="inline-flex items-center gap-1.5">
          <Heart className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
          {post.likeCount} {t.communityDetail.likesUnit}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MessageCircle
            className="size-3.5"
            strokeWidth={1.5}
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
            className="ml-auto inline-flex size-9 items-center justify-center rounded-[8px] text-slate-400 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600 dark:text-[#85858B] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
          >
            <Flag className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
      </div>

      {lightboxIndex !== null && (
        <ImageLightboxDialog
          images={visibleImages}
          activeIndex={lightboxIndex}
          altPrefix={post.title}
          onIndexChange={setLightboxIndex}
        />
      )}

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
});
