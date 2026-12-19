"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, GraduationCap, LoaderCircle, Users } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { CreatorActionMenu } from "@/components/shared/creator-action-menu";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarImage,
} from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { communityService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { Community, UserProfile } from "@/types";

export interface CommunityCardProps {
  community: Community;
  sampleMembers: readonly UserProfile[];
  facultyCount: number;
  isJoined: boolean;
  isBusy: boolean;
  onToggleJoin: (community: Community) => void;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function MemberMiniAvatar({ user }: { user: UserProfile }) {
  const avatarSrc = useMediaUrl(user.avatarUrl);
  return (
    <Avatar size="sm">
      {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
      <AvatarFallback className="bg-[var(--tint-communities)] text-[10px] font-semibold text-[var(--accent-communities-text)]">
        {getInitials(user.displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

export function CommunityCard({
  community,
  sampleMembers,
  facultyCount,
  isJoined,
  isBusy,
  onToggleJoin,
}: CommunityCardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const openEditCommunityModal = useUiStore((s) => s.openEditCommunityModal);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const coverSrc = useMediaUrl(community.coverImageUrl);
  const categoryLabel = t.communities.categories[community.category];
  const detailHref = `/communities/${community.slug}`;

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isCreator = Boolean(
    currentUser && community.createdBy && currentUser.id === community.createdBy,
  );

  const handleCardClick = () => {
    router.push(detailHref);
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await communityService.deleteCommunity(community.id);
      if (!res.success) {
        toast.error(
          res.error.message || t.creatorCrud.communityDeleteErrorToast,
        );
        return;
      }
      setDeleteDialogOpen(false);
      bumpDataRevision();
      toast.success(t.creatorCrud.communityDeletedToast);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <article
      data-testid={`community-card-${community.slug}`}
      data-community-id={community.id}
      data-community-category={community.category}
      onClick={handleCardClick}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-card border border-border-subtle bg-surface-card transition-all duration-200 hover:border-[var(--accent-communities)]/45 hover:shadow-md"
    >
      {/* Cover Banner */}
      <div className="relative h-36 w-full shrink-0 overflow-hidden bg-canvas">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt={community.name}
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-[var(--tint-communities)] to-brand-blue-tint">
            <Users
              className="size-10 text-[var(--accent-communities)]/65"
              aria-hidden="true"
            />
          </div>
        )}

        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="rounded-full bg-surface-card/95 px-3 py-1 text-xs font-semibold text-[var(--accent-communities-text)] shadow-xs backdrop-blur-xs">
            {categoryLabel}
          </span>

          <div className="flex items-center gap-1.5">
            {isJoined && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-communities)] px-2.5 py-1 text-xs font-semibold text-white shadow-xs dark:bg-white dark:text-zinc-950">
                <Check className="size-3" aria-hidden="true" />
                {t.communities.joinedBadge}
              </span>
            )}
            {isCreator && (
              <CreatorActionMenu
                testIdPrefix={`community-actions-${community.id}`}
                variant="overlay"
                onEdit={() => openEditCommunityModal(community)}
                onDelete={() => setDeleteDialogOpen(true)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div className="space-y-2">
          <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
            <Link
              href={detailHref}
              onClick={(e) => e.stopPropagation()}
              className="line-clamp-1 transition-colors group-hover:text-[var(--accent-communities-text)]"
            >
              {community.name}
            </Link>
          </h2>
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-ink">
            {community.description}
          </p>

          {community.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {community.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Social Proof Footer & 1-Click Join */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            {sampleMembers.length > 0 && (
              <AvatarGroup>
                {sampleMembers.slice(0, 3).map((member) => (
                  <MemberMiniAvatar key={member.id} user={member} />
                ))}
              </AvatarGroup>
            )}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium tabular-nums text-muted-ink">
              <span
                data-testid={`community-member-count-${community.slug}`}
                className="inline-flex items-center gap-1 font-semibold text-ink"
              >
                <Users className="size-3.5 text-muted-ink" aria-hidden="true" />
                {community.memberCount} {t.communities.membersUnit}
              </span>

              {facultyCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tint-communities)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-communities-text)]">
                  <GraduationCap className="size-3 shrink-0" aria-hidden="true" />
                  {facultyCount} {t.communities.facultiesUnit}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid={`community-join-btn-${community.slug}`}
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation();
              onToggleJoin(community);
            }}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold transition-colors",
              isJoined
                ? "border border-[var(--accent-communities)] bg-[var(--tint-communities)] text-[var(--accent-communities-text)] hover:bg-[var(--accent-communities)] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-zinc-100 dark:hover:bg-white dark:hover:text-zinc-950"
                : "bg-[var(--accent-communities)] text-white hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100",
            )}
          >
            {isBusy ? (
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
            ) : isJoined ? (
              <Check className="size-4 shrink-0" aria-hidden="true" />
            ) : null}
            <span>
              {isJoined
                ? t.communities.joinedBadge
                : t.communities.joinAction}
            </span>
          </button>
        </div>
      </div>

      {isCreator && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          title={t.creatorCrud.communityDeleteTitle}
          description={t.creatorCrud.communityDeleteDescription}
          targetLabel={community.name}
          isDeleting={deleting}
          onConfirm={handleConfirmDelete}
        />
      )}
    </article>
  );
}
