"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  LoaderCircle,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { cn } from "@/lib/utils";
import { userService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  ConnectListing,
  EntityId,
  GalleryComment,
  GalleryInteractionSummary,
  GalleryItem,
  GalleryPhotoInteractions,
  Locale,
  UserProfile,
} from "@/types";
import { ActiveOnCampusRail } from "./active-on-campus-rail";

export interface GalleryLightboxProps {
  items: readonly GalleryItem[];
  activeIndex: number | null;
  author: UserProfile;
  viewerId: EntityId | null;
  isOwnProfile: boolean;
  events: readonly CampusEvent[];
  listings: readonly ConnectListing[];
  interactionCounts?: Readonly<Record<EntityId, GalleryInteractionSummary>>;
  onInteractionSummaryChange?: (
    photoId: EntityId,
    summary: GalleryInteractionSummary,
  ) => void;
  onIndexChange: (nextIndex: number | null) => void;
  onEdit?: (item: GalleryItem) => void;
  onDeleted: (deletedId: EntityId) => void;
}

const ZOOM_STEPS = [1, 1.5, 2] as const;
const COMMENTS_PAGE_SIZE = 20;
const MAX_COMMENT_LENGTH = 500;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatRelativeTime(
  iso: string,
  locale: Locale,
  labels: {
    justNow: string;
    minutesAgoShort: string;
    hoursAgoShort: string;
    daysAgoShort: string;
  },
): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return labels.justNow;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return locale === "th"
      ? `${diffMin} ${labels.minutesAgoShort}`
      : `${diffMin}${labels.minutesAgoShort}`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return locale === "th"
      ? `${diffHours} ${labels.hoursAgoShort}`
      : `${diffHours}${labels.hoursAgoShort}`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return locale === "th"
      ? `${diffDays} ${labels.daysAgoShort}`
      : `${diffDays}${labels.daysAgoShort}`;
  }
  return formatFullDate(iso, locale);
}

function GalleryCommentRow({
  comment,
  canDelete,
  deleting,
  onNavigateProfile,
  onDelete,
}: {
  comment: GalleryComment;
  canDelete: boolean;
  deleting: boolean;
  onNavigateProfile: () => void;
  onDelete: (commentId: EntityId) => void;
}) {
  const { t, locale } = useTranslation();
  const avatarSrc = useMediaUrl(comment.author?.avatarUrl ?? null);
  const displayName = comment.author?.displayName ?? "Student";
  const username = comment.author?.username;

  return (
    <div
      data-testid={`gallery-comment-${comment.id}`}
      className="group/comment flex items-start gap-2.5 rounded-[12px] px-1.5 py-2 transition-colors hover:bg-slate-50/90 dark:hover:bg-[#18181B]"
    >
      {username ? (
        <Link
          href={`/profile/${encodeURIComponent(username)}`}
          onClick={onNavigateProfile}
          className="shrink-0"
        >
          <Avatar className="size-8 ring-1 ring-[#E5EBF2] dark:ring-white/[0.10]">
            {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
            <AvatarFallback className="bg-brand-blue-tint text-[11px] font-bold text-brand-blue dark:bg-[#18181B] dark:text-zinc-200">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
        </Link>
      ) : (
        <Avatar className="size-8 shrink-0 ring-1 ring-[#E5EBF2] dark:ring-white/[0.10]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={displayName} />}
          <AvatarFallback className="bg-brand-blue-tint text-[11px] font-bold text-brand-blue dark:bg-[#18181B] dark:text-zinc-200">
            {getInitials(displayName)}
          </AvatarFallback>
        </Avatar>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          {username ? (
            <Link
              href={`/profile/${encodeURIComponent(username)}`}
              onClick={onNavigateProfile}
              className="truncate text-xs font-bold text-slate-900 hover:text-brand-blue hover:underline dark:text-zinc-100 dark:hover:text-white"
            >
              {displayName}
            </Link>
          ) : (
            <span className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">
              {displayName}
            </span>
          )}
          <span className="text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
            {formatRelativeTime(comment.createdAt, locale, {
              justNow: t.gallery.justNow,
              minutesAgoShort: t.gallery.minutesAgoShort,
              hoursAgoShort: t.gallery.hoursAgoShort,
              daysAgoShort: t.gallery.daysAgoShort,
            })}
          </span>
        </div>
        <p className="mt-0.5 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
          {comment.content}
        </p>
      </div>

      {canDelete && (
        <button
          type="button"
          data-testid={`gallery-comment-delete-${comment.id}`}
          aria-label={t.gallery.deleteComment}
          title={t.gallery.deleteComment}
          disabled={deleting}
          onClick={() => onDelete(comment.id)}
          className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:text-zinc-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
        >
          {deleting ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-3.5" aria-hidden="true" />
          )}
        </button>
      )}
    </div>
  );
}

/**
 * Full-viewport Instagram-Style Split-Screen Profile Gallery Lightbox.
 * - Desktop (`>= lg`): Left media stage with floating Back, Zoom (`1x` ↔ `1.5x` ↔ `2x`),
 *   and Prev/Next controls + Right `400px–420px` interaction rail (owner header, caption,
 *   tags, paginated comments with author/photo-owner delete, optimistic Heart like bar,
 *   and bottom-pinned comment composer).
 * - Mobile (`< lg`): Clean vertical stacked layout.
 */
export function GalleryLightbox({
  items,
  activeIndex,
  author,
  viewerId,
  isOwnProfile,
  events,
  listings,
  interactionCounts,
  onInteractionSummaryChange,
  onIndexChange,
  onEdit,
  onDeleted,
}: GalleryLightboxProps) {
  const { t, locale } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [zoomStepIdx, setZoomStepIdx] = useState(0);

  const [interactionsByPhotoId, setInteractionsByPhotoId] = useState<
    Record<EntityId, GalleryPhotoInteractions>
  >({});
  const [likeBusy, setLikeBusy] = useState(false);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [deletingCommentIds, setDeletingCommentIds] = useState<Set<EntityId>>(
    () => new Set(),
  );

  const isOpen =
    activeIndex !== null && activeIndex >= 0 && activeIndex < items.length;
  const currentItem = isOpen ? items[activeIndex] : null;
  const currentPhotoId = currentItem?.id ?? null;
  const resolvedUrl = useMediaUrl(currentItem?.imageUrl);
  const authorAvatarSrc = useMediaUrl(author.avatarUrl);
  const zoom = ZOOM_STEPS[zoomStepIdx];

  const loadedInteraction = currentPhotoId
    ? interactionsByPhotoId[currentPhotoId]
    : undefined;
  const gridSummary = currentPhotoId
    ? interactionCounts?.[currentPhotoId]
    : undefined;

  const likeCount = loadedInteraction?.likeCount ?? gridSummary?.likeCount ?? 0;
  const commentCount =
    loadedInteraction?.commentCount ?? gridSummary?.commentCount ?? 0;
  const isLiked =
    loadedInteraction?.isLikedByMe ?? gridSummary?.isLikedByMe ?? false;
  const comments = loadedInteraction?.comments ?? [];
  const hasMoreComments = Boolean(loadedInteraction?.hasMoreComments);
  const loadingInitialComments = Boolean(
    isOpen && currentPhotoId && !loadedInteraction,
  );

  // Fetch initial page (20 comments) + like state whenever the active photo changes
  useEffect(() => {
    if (!isOpen || !currentPhotoId) return;
    let cancelled = false;

    void (async () => {
      const res = await userService.getGalleryPhotoInteractions(
        currentPhotoId,
        { limit: COMMENTS_PAGE_SIZE, offset: 0 },
      );
      if (cancelled || !res.success) return;

      setInteractionsByPhotoId((prev) => ({
        ...prev,
        [currentPhotoId]: res.data,
      }));
      onInteractionSummaryChange?.(currentPhotoId, {
        photoId: currentPhotoId,
        likeCount: res.data.likeCount,
        commentCount: res.data.commentCount,
        isLikedByMe: res.data.isLikedByMe,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentPhotoId, onInteractionSummaryChange]);

  // Keyboard navigation & zoom (ignored while typing in the comment input)
  useEffect(() => {
    if (!isOpen || activeIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft" && items.length > 1) {
        event.preventDefault();
        setConfirmingDelete(false);
        setZoomStepIdx(0);
        setCommentDraft("");
        onIndexChange((activeIndex - 1 + items.length) % items.length);
      } else if (event.key === "ArrowRight" && items.length > 1) {
        event.preventDefault();
        setConfirmingDelete(false);
        setZoomStepIdx(0);
        setCommentDraft("");
        onIndexChange((activeIndex + 1) % items.length);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setZoomStepIdx((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1));
      } else if (event.key === "-") {
        event.preventDefault();
        setZoomStepIdx((idx) => Math.max(0, idx - 1));
      } else if (event.key === "0") {
        event.preventDefault();
        setZoomStepIdx(0);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, activeIndex, items.length, onIndexChange]);

  const handleNavigate = (delta: number) => {
    if (activeIndex === null || items.length <= 1) return;
    setConfirmingDelete(false);
    setZoomStepIdx(0);
    setCommentDraft("");
    onIndexChange((activeIndex + delta + items.length) % items.length);
  };

  const handleSharePhoto = async () => {
    try {
      if (typeof window !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
      }
      toast.success(t.gallery.sharePhotoCopied);
    } catch {
      toast.error(t.profile.shareErrorToast);
    }
  };

  const handleToggleLike = useCallback(async () => {
    if (!currentPhotoId || likeBusy) return;

    const prevLiked = isLiked;
    const prevCount = likeCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

    setLikeBusy(true);
    setInteractionsByPhotoId((prev) => {
      const existing = prev[currentPhotoId] ?? {
        photoId: currentPhotoId,
        likeCount: prevCount,
        commentCount,
        isLikedByMe: prevLiked,
        comments: [],
        hasMoreComments: false,
        nextOffset: 0,
      };
      return {
        ...prev,
        [currentPhotoId]: {
          ...existing,
          isLikedByMe: optimisticLiked,
          likeCount: optimisticCount,
        },
      };
    });
    onInteractionSummaryChange?.(currentPhotoId, {
      photoId: currentPhotoId,
      likeCount: optimisticCount,
      commentCount,
      isLikedByMe: optimisticLiked,
    });

    try {
      const res = await userService.toggleGalleryLike(currentPhotoId);
      if (!res.success) {
        // Roll back optimistic like on error
        setInteractionsByPhotoId((prev) => {
          const existing = prev[currentPhotoId];
          if (!existing) return prev;
          return {
            ...prev,
            [currentPhotoId]: {
              ...existing,
              isLikedByMe: prevLiked,
              likeCount: prevCount,
            },
          };
        });
        onInteractionSummaryChange?.(currentPhotoId, {
          photoId: currentPhotoId,
          likeCount: prevCount,
          commentCount,
          isLikedByMe: prevLiked,
        });
        toast.error(res.error.message || t.gallery.likeErrorToast);
        return;
      }

      setInteractionsByPhotoId((prev) => {
        const existing = prev[currentPhotoId];
        if (!existing) return prev;
        return {
          ...prev,
          [currentPhotoId]: {
            ...existing,
            isLikedByMe: res.data.liked,
            likeCount: res.data.likeCount,
          },
        };
      });
      onInteractionSummaryChange?.(currentPhotoId, {
        photoId: currentPhotoId,
        likeCount: res.data.likeCount,
        commentCount,
        isLikedByMe: res.data.liked,
      });
    } finally {
      setLikeBusy(false);
    }
  }, [
    currentPhotoId,
    likeBusy,
    isLiked,
    likeCount,
    commentCount,
    onInteractionSummaryChange,
    t.gallery.likeErrorToast,
  ]);

  const handleLoadMoreComments = useCallback(async () => {
    if (!currentPhotoId || !loadedInteraction || loadingMoreComments) return;
    setLoadingMoreComments(true);
    try {
      const res = await userService.getGalleryPhotoInteractions(
        currentPhotoId,
        {
          limit: COMMENTS_PAGE_SIZE,
          offset: loadedInteraction.nextOffset,
        },
      );
      if (!res.success) {
        toast.error(res.error.message || t.gallery.commentErrorToast);
        return;
      }

      setInteractionsByPhotoId((prev) => {
        const current = prev[currentPhotoId];
        if (!current) return prev;
        const existingIds = new Set(current.comments.map((c) => c.id));
        const appended = res.data.comments.filter((c) => !existingIds.has(c.id));
        return {
          ...prev,
          [currentPhotoId]: {
            ...current,
            likeCount: res.data.likeCount,
            commentCount: res.data.commentCount,
            isLikedByMe: res.data.isLikedByMe,
            comments: [...current.comments, ...appended],
            hasMoreComments: res.data.hasMoreComments,
            nextOffset: res.data.nextOffset,
          },
        };
      });
    } finally {
      setLoadingMoreComments(false);
    }
  }, [
    currentPhotoId,
    loadedInteraction,
    loadingMoreComments,
    t.gallery.commentErrorToast,
  ]);

  const handleAddComment = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!currentPhotoId || postingComment) return;
      const trimmed = commentDraft.trim();
      if (!trimmed || trimmed.length > MAX_COMMENT_LENGTH) return;

      setPostingComment(true);
      try {
        const res = await userService.addGalleryComment(
          currentPhotoId,
          trimmed,
        );
        if (!res.success) {
          toast.error(res.error.message || t.gallery.commentErrorToast);
          return;
        }

        const { comment, commentCount: nextCommentCount } = res.data;
        setCommentDraft("");
        setInteractionsByPhotoId((prev) => {
          const existing = prev[currentPhotoId] ?? {
            photoId: currentPhotoId,
            likeCount,
            commentCount: 0,
            isLikedByMe: isLiked,
            comments: [],
            hasMoreComments: false,
            nextOffset: 0,
          };
          const alreadyPresent = existing.comments.some(
            (c) => c.id === comment.id,
          );
          const nextComments = alreadyPresent
            ? existing.comments
            : [...existing.comments, comment];
          return {
            ...prev,
            [currentPhotoId]: {
              ...existing,
              commentCount: nextCommentCount,
              comments: nextComments,
              nextOffset: existing.hasMoreComments
                ? existing.nextOffset
                : nextComments.length,
            },
          };
        });
        onInteractionSummaryChange?.(currentPhotoId, {
          photoId: currentPhotoId,
          likeCount,
          commentCount: nextCommentCount,
          isLikedByMe: isLiked,
        });
      } finally {
        setPostingComment(false);
      }
    },
    [
      currentPhotoId,
      postingComment,
      commentDraft,
      likeCount,
      isLiked,
      onInteractionSummaryChange,
      t.gallery.commentErrorToast,
    ],
  );

  const handleDeleteComment = useCallback(
    async (commentId: EntityId) => {
      if (!currentPhotoId || deletingCommentIds.has(commentId)) return;
      setDeletingCommentIds((prev) => new Set(prev).add(commentId));
      try {
        const res = await userService.deleteGalleryComment(commentId);
        if (!res.success) {
          toast.error(res.error.message || t.gallery.commentDeleteErrorToast);
          return;
        }

        const nextCommentCount = res.data.commentCount;
        setInteractionsByPhotoId((prev) => {
          const existing = prev[currentPhotoId];
          if (!existing) return prev;
          const nextComments = existing.comments.filter(
            (c) => c.id !== commentId,
          );
          return {
            ...prev,
            [currentPhotoId]: {
              ...existing,
              commentCount: nextCommentCount,
              comments: nextComments,
              nextOffset: Math.max(0, existing.nextOffset - 1),
            },
          };
        });
        onInteractionSummaryChange?.(currentPhotoId, {
          photoId: currentPhotoId,
          likeCount,
          commentCount: nextCommentCount,
          isLikedByMe: isLiked,
        });
        toast.success(t.gallery.commentDeletedToast);
      } finally {
        setDeletingCommentIds((prev) => {
          const next = new Set(prev);
          next.delete(commentId);
          return next;
        });
      }
    },
    [
      currentPhotoId,
      deletingCommentIds,
      likeCount,
      isLiked,
      onInteractionSummaryChange,
      t.gallery.commentDeleteErrorToast,
      t.gallery.commentDeletedToast,
    ],
  );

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
      setZoomStepIdx(0);
      setCommentDraft("");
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

  const formattedLikeLabel =
    locale === "th"
      ? `${likeCount} ${t.gallery.likesPlural}`
      : `${likeCount} ${likeCount === 1 ? t.gallery.likesSingular : t.gallery.likesPlural}`;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setConfirmingDelete(false);
          setZoomStepIdx(0);
          setCommentDraft("");
          onIndexChange(null);
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        data-testid="gallery-lightbox"
        className="fixed inset-0 top-0 left-0 z-50 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none border-0 bg-white p-0 ring-0 dark:bg-[#09090B] sm:max-w-none lg:flex-row lg:overflow-hidden"
      >
        {/* LEFT MEDIA STAGE (Desktop Split Left, Mobile Top) */}
        <div className="relative flex min-h-[300px] shrink-0 flex-col bg-[#F8FAFC] dark:bg-[#09090B] sm:min-h-[420px] lg:min-h-0 lg:flex-1">
          {/* Top Floating Controls: Back (Left) + Zoom Controls (Right) */}
          <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[#E5EBF2]/80 bg-white/95 px-3 py-2.5 backdrop-blur-xs dark:border-white/[0.08] dark:bg-[#0D0D10]/95 lg:absolute lg:inset-x-5 lg:top-4 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none dark:lg:bg-transparent">
            <DialogClose asChild>
              <button
                type="button"
                data-testid="gallery-lightbox-close"
                aria-label={t.gallery.lightboxBack}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-[#E5EBF2] bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227]"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.gallery.lightboxBack}</span>
              </button>
            </DialogClose>

            {/* Zoom Out / Reset / Zoom In Controls */}
            <div className="inline-flex items-center gap-1 rounded-full border border-[#E5EBF2] bg-white p-1 shadow-xs dark:border-white/[0.10] dark:bg-[#141418]/95">
              <button
                type="button"
                data-testid="gallery-zoom-out"
                disabled={zoomStepIdx === 0}
                aria-label={t.gallery.zoomOut}
                onClick={() => setZoomStepIdx((idx) => Math.max(0, idx - 1))}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-[#222227]"
              >
                <ZoomOut className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="gallery-zoom-reset"
                aria-label={t.gallery.zoomReset}
                onClick={() => setZoomStepIdx(0)}
                className="inline-flex min-h-9 items-center justify-center rounded-full px-2.5 text-xs font-semibold tabular-nums text-slate-800 transition-colors hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-[#222227]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                data-testid="gallery-zoom-in"
                disabled={zoomStepIdx === ZOOM_STEPS.length - 1}
                aria-label={t.gallery.zoomIn}
                onClick={() =>
                  setZoomStepIdx((idx) =>
                    Math.min(ZOOM_STEPS.length - 1, idx + 1),
                  )
                }
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-[#222227]"
              >
                <ZoomIn className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Centered Full-Resolution Photo Stage */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-6 lg:p-12">
            {resolvedUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedUrl}
                alt={currentItem?.caption || author.displayName}
                data-testid="gallery-lightbox-img"
                data-zoom={String(zoom)}
                style={{ transform: `scale(${zoom})` }}
                className="max-h-[52dvh] max-w-full rounded-xl object-contain shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none lg:max-h-[82dvh]"
              />
            )}

            {/* Prev / Next Navigation Arrows */}
            {items.length > 1 && (
              <>
                <button
                  type="button"
                  data-testid="gallery-lightbox-prev"
                  onClick={() => handleNavigate(-1)}
                  aria-label={t.gallery.lightboxPrev}
                  className="absolute top-1/2 left-3 z-10 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5EBF2] bg-white/95 text-slate-800 shadow-sm transition-colors hover:bg-white dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227] sm:left-5"
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="gallery-lightbox-next"
                  onClick={() => handleNavigate(1)}
                  aria-label={t.gallery.lightboxNext}
                  className="absolute top-1/2 right-3 z-10 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5EBF2] bg-white/95 text-slate-800 shadow-sm transition-colors hover:bg-white dark:border-white/[0.10] dark:bg-[#141418]/95 dark:text-zinc-100 dark:hover:bg-[#222227] sm:right-5"
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* RIGHT INSTAGRAM-STYLE INTERACTION PANEL (Desktop 400px–420px, Stacked Below on Mobile) */}
        <aside className="flex w-full shrink-0 flex-col border-t border-[#E5EBF2] bg-white dark:border-white/[0.08] dark:bg-[#111114] lg:h-dvh lg:w-[400px] lg:overflow-hidden lg:border-t-0 lg:border-l xl:w-[420px]">
          {/* 1. Pinned Top Owner Header + Owner Actions */}
          <div className="shrink-0 border-b border-[#E5EBF2] px-4 py-3.5 dark:border-white/[0.08] sm:px-5">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar className="size-10 shrink-0 ring-2 ring-brand-blue-tint dark:ring-white/[0.12]">
                  {authorAvatarSrc && (
                    <AvatarImage
                      src={authorAvatarSrc}
                      alt={author.displayName}
                    />
                  )}
                  <AvatarFallback className="bg-brand-blue-tint text-xs font-bold text-brand-blue dark:text-zinc-200">
                    {getInitials(author.displayName)}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-0">
                  <DialogTitle className="truncate text-sm font-bold text-slate-900 dark:text-zinc-50">
                    {author.displayName}
                  </DialogTitle>
                  <DialogDescription className="mt-0.5 truncate text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                    @{author.username}
                    {currentItem
                      ? ` · ${formatFullDate(currentItem.createdAt, locale)}`
                      : ""}
                  </DialogDescription>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-testid="gallery-lightbox-share"
                  onClick={() => {
                    void handleSharePhoto();
                  }}
                  aria-label={t.gallery.sharePhoto}
                  title={t.gallery.sharePhoto}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-[#E5EBF2] bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
                >
                  <Share2 className="size-4" aria-hidden="true" />
                </button>

                {isOwnProfile && currentItem && !confirmingDelete && (
                  <>
                    {onEdit && (
                      <button
                        type="button"
                        data-testid="gallery-edit-btn"
                        aria-label={t.creatorCrud.edit}
                        title={t.creatorCrud.edit}
                        onClick={() => {
                          setConfirmingDelete(false);
                          setZoomStepIdx(0);
                          onIndexChange(null);
                          onEdit(currentItem);
                        }}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-slate-700 transition-colors hover:border-brand-blue/35 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="gallery-delete-btn"
                      aria-label={t.gallery.deletePhoto}
                      title={t.gallery.deletePhoto}
                      onClick={() => setConfirmingDelete(true)}
                      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-[#E5EBF2] bg-white text-destructive transition-colors hover:border-destructive/30 hover:bg-red-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-rose-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {isOwnProfile && currentItem && confirmingDelete && (
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-[12px] border border-destructive/25 bg-red-50/70 p-2.5 dark:border-rose-500/30 dark:bg-rose-500/10">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="inline-flex min-h-10 items-center rounded-full border border-[#E5EBF2] bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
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
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-destructive px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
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
              </div>
            )}
          </div>

          {/* 2. Scrollable Middle Section: Caption, Tags, Paginated Comments & Active on Campus */}
          <div className="flex-1 space-y-4 px-4 py-4 lg:overflow-y-auto sm:px-5">
            {/* Caption & Tags */}
            {(currentItem?.caption || (currentItem && currentItem.tags.length > 0)) && (
              <div className="space-y-2.5 border-b border-[#E5EBF2] pb-4 dark:border-white/[0.08]">
                {currentItem?.caption && (
                  <p
                    data-testid="gallery-lightbox-caption"
                    className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-zinc-200"
                  >
                    {currentItem.caption}
                  </p>
                )}

                {currentItem && currentItem.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {currentItem.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#E5EBF2] bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Comments List */}
            <div data-testid="gallery-comments-section" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-zinc-300">
                  {t.gallery.comments}
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-[#18181B] dark:text-zinc-400">
                  {commentCount}
                </span>
              </div>

              {loadingInitialComments ? (
                <div
                  aria-label={t.gallery.loadingComments}
                  className="space-y-2.5 py-2"
                >
                  {[0, 1].map((idx) => (
                    <div key={idx} className="flex items-start gap-2.5 py-1">
                      <div className="size-8 shrink-0 animate-pulse rounded-full bg-slate-200/80 dark:bg-white/[0.08]" />
                      <div className="flex-1 space-y-1.5 pt-0.5">
                        <div className="h-3 w-28 animate-pulse rounded bg-slate-200/80 dark:bg-white/[0.08]" />
                        <div className="h-3 w-48 animate-pulse rounded bg-slate-100 dark:bg-white/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : comments.length === 0 ? (
                <div
                  data-testid="gallery-comments-empty"
                  className="rounded-[12px] border border-dashed border-[#D8E5F5] bg-[#F8FBFF]/70 px-4 py-6 text-center dark:border-white/[0.08] dark:bg-[#18181B]/60"
                >
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                    {t.gallery.noCommentsYet}
                  </p>
                </div>
              ) : (
                <div data-testid="gallery-comments-list" className="space-y-1">
                  {comments.map((comment) => {
                    const canDelete = Boolean(
                      viewerId &&
                        currentItem &&
                        (viewerId === comment.userId ||
                          viewerId === currentItem.userId),
                    );
                    return (
                      <GalleryCommentRow
                        key={comment.id}
                        comment={comment}
                        canDelete={canDelete}
                        deleting={deletingCommentIds.has(comment.id)}
                        onNavigateProfile={() => {
                          setConfirmingDelete(false);
                          setZoomStepIdx(0);
                          onIndexChange(null);
                        }}
                        onDelete={(id) => {
                          void handleDeleteComment(id);
                        }}
                      />
                    );
                  })}

                  {hasMoreComments && (
                    <div className="pt-1.5">
                      <button
                        type="button"
                        data-testid="gallery-comments-load-more"
                        disabled={loadingMoreComments}
                        onClick={() => {
                          void handleLoadMoreComments();
                        }}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-[#D8E5F5] bg-[#F8FBFF] px-3 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
                      >
                        {loadingMoreComments && (
                          <LoaderCircle
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>{t.gallery.loadMoreComments}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Active on Campus Section */}
            <div className="border-t border-[#E5EBF2] pt-3 dark:border-white/[0.08]">
              <ActiveOnCampusRail
                variant="compact"
                events={events}
                listings={listings}
                maxItems={3}
                onItemNavigate={() => {
                  setConfirmingDelete(false);
                  setZoomStepIdx(0);
                  onIndexChange(null);
                }}
              />
            </div>
          </div>

          {/* 3. Pinned Bottom Action Bar + Comment Composer */}
          <div className="shrink-0 border-t border-[#E5EBF2] bg-white px-4 pt-2.5 pb-3.5 dark:border-white/[0.08] dark:bg-[#111114] sm:px-5">
            {/* Heart Like Bar + Counts + Slide Index */}
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  data-testid="gallery-like-btn"
                  data-liked={isLiked ? "true" : "false"}
                  aria-pressed={isLiked}
                  aria-label={isLiked ? t.gallery.unlike : t.gallery.like}
                  disabled={likeBusy}
                  onClick={() => {
                    void handleToggleLike();
                  }}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-60",
                    isLiked
                      ? "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-400"
                      : "border-[#E5EBF2] bg-[#F8FAFC] text-slate-700 hover:border-rose-200 hover:bg-rose-50/60 hover:text-rose-600 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-rose-500/35 dark:hover:text-rose-400",
                  )}
                >
                  <Heart
                    className={cn(
                      "size-4 shrink-0 transition-transform",
                      isLiked
                        ? "scale-105 fill-rose-500 text-rose-500"
                        : "text-current",
                    )}
                    aria-hidden="true"
                  />
                  <span data-testid="gallery-like-count" className="tabular-nums">
                    {formattedLikeLabel}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => commentInputRef.current?.focus()}
                  aria-label={t.gallery.comments}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-xs font-semibold tabular-nums text-slate-600 transition-colors hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  <MessageCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span data-testid="gallery-comment-count">{commentCount}</span>
                </button>
              </div>

              <span className="text-xs font-semibold tabular-nums text-slate-400 dark:text-zinc-500">
                {isOpen && activeIndex !== null
                  ? `${activeIndex + 1} / ${items.length}`
                  : ""}
              </span>
            </div>

            {/* Pinned Comment Composer */}
            <form
              data-testid="gallery-comment-form"
              onSubmit={(e) => {
                void handleAddComment(e);
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={commentInputRef}
                type="text"
                data-testid="gallery-comment-input"
                value={commentDraft}
                maxLength={MAX_COMMENT_LENGTH}
                disabled={postingComment}
                placeholder={t.gallery.addCommentPlaceholder}
                aria-label={t.gallery.addCommentPlaceholder}
                onChange={(e) => setCommentDraft(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-full border border-[#D4E2F4] bg-[#F8FBFF] px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#17468C]/15 disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus:border-white/30 dark:focus:ring-white/15"
              />
              <button
                type="submit"
                data-testid="gallery-comment-submit"
                disabled={postingComment || commentDraft.trim().length === 0}
                aria-label={t.gallery.postComment}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#17468C] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0F3672] disabled:opacity-45 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {postingComment ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Send className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{t.gallery.postComment}</span>
              </button>
            </form>

            {commentDraft.length >= 420 && (
              <p className="mt-1 text-right text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
                {commentDraft.length} / {MAX_COMMENT_LENGTH}
              </p>
            )}
          </div>
        </aside>
      </DialogContent>
    </Dialog>
  );
}
