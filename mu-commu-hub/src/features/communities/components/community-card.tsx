"use client";

import { memo, useState } from "react";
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
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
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
    <Avatar className="size-6 ring-2 ring-white dark:ring-[#111114]">
      {avatarSrc && (
        <AvatarImage
          src={avatarSrc}
          alt={user.displayName}
          loading="lazy"
        />
      )}
      <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
        {getInitials(user.displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

export const CommunityCard = memo(function CommunityCard({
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
      className="group flex cursor-pointer flex-col overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white transition-[border-color] duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/[0.18]"
    >
      {/* Cover Banner */}
      <div className="relative h-36 w-full shrink-0 overflow-hidden bg-[#F4F6F9] dark:bg-[#18181B]">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt={community.name}
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-[#F4F6F9] dark:bg-[#18181B]">
            <Users
              className="size-8 text-slate-400 dark:text-[#64646A]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
        )}

        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="rounded-[6px] border border-slate-900/[0.08] bg-white/92 px-2.5 py-0.5 text-xs font-medium text-slate-800 backdrop-blur-sm dark:border-white/[0.12] dark:bg-[#111114]/90 dark:text-zinc-200">
            {categoryLabel}
          </span>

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

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div className="min-w-0 space-y-2">
          <h2 className="text-base leading-snug font-medium text-slate-900 dark:text-[#FAFAFA]">
            <Link
              href={detailHref}
              lang={getTextLang(community.name)}
              onClick={(e) => e.stopPropagation()}
              className="line-clamp-1 transition-colors duration-150 group-hover:text-[#17468C] dark:group-hover:text-white"
            >
              {community.name}
            </Link>
          </h2>
          <p
            lang={getTextLang(community.description)}
            className={cn(
              THAI_SAFE_WRAP,
              "line-clamp-2 text-sm leading-relaxed font-normal text-slate-500 dark:text-[#85858B]",
            )}
          >
            {community.description}
          </p>

          {community.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {community.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded-[6px] bg-[#F4F6F9] px-2 py-0.5 text-xs font-normal text-slate-600 dark:bg-[#18181B] dark:text-zinc-300"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Social Proof Footer & 1-Click Join */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/[0.08] pt-3.5 dark:border-white/[0.08]">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            {sampleMembers.length > 0 && (
              <AvatarGroup>
                {sampleMembers.slice(0, 3).map((member) => (
                  <MemberMiniAvatar key={member.id} user={member} />
                ))}
              </AvatarGroup>
            )}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
              <span
                data-testid={`community-member-count-${community.slug}`}
                className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-zinc-200"
              >
                <Users
                  className="size-3.5 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                {community.memberCount} {t.communities.membersUnit}
              </span>

              {facultyCount > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  <GraduationCap
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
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
              "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
              isJoined
                ? "border border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] hover:bg-[#17468C] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
            )}
          >
            {isBusy ? (
              <LoaderCircle
                className="size-4 animate-spin"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : isJoined ? (
              <Check
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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
});
