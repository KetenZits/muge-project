"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LoaderCircle, Lock, UserCheck, UserPlus, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { userService } from "@/services";
import type { EntityId, UserProfile } from "@/types";

export type FollowListTab = "followers" | "following";

export interface FollowListModalProps {
  open: boolean;
  activeTab: FollowListTab;
  profile: UserProfile;
  viewerId: EntityId | null;
  isOwnProfile: boolean;
  followersCount: number;
  followingCount: number;
  viewerFollowingIds: ReadonlySet<EntityId>;
  busyUserIds: ReadonlySet<EntityId>;
  onTabChange: (tab: FollowListTab) => void;
  onOpenChange: (open: boolean) => void;
  onToggleFollowUser: (targetUser: UserProfile) => void;
}

interface FollowSnapshot {
  key: string;
  isPrivate: boolean;
  followers: UserProfile[];
  following: UserProfile[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function FollowRow({
  user,
  isSelf,
  isFollowing,
  isBusy,
  onNavigate,
  onToggleFollow,
}: {
  user: UserProfile;
  isSelf: boolean;
  isFollowing: boolean;
  isBusy: boolean;
  onNavigate: () => void;
  onToggleFollow: (target: UserProfile) => void;
}) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(user.avatarUrl);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      data-testid={`follow-modal-row-${user.username}`}
      className="flex min-w-0 items-center justify-between gap-2.5 rounded-[12px] border border-transparent px-2 py-2 transition-colors hover:border-[#E5EBF2] hover:bg-slate-50/80 dark:hover:border-white/[0.08] dark:hover:bg-[#18181B]"
    >
      <Link
        href={`/profile/${encodeURIComponent(user.username)}`}
        onClick={onNavigate}
        className="flex min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-none"
      >
        <Avatar className="size-10 shrink-0 ring-1 ring-[#E5EBF2] dark:ring-white/[0.10]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-brand-blue-tint text-xs font-bold text-brand-blue dark:bg-[#18181B] dark:text-zinc-200">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-50">
            {user.displayName}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
            @{user.username}
            {user.faculty ? ` · ${user.faculty}` : ""}
            {user.year ? ` · ${t.common.yearPrefix} ${user.year}` : ""}
          </p>
        </div>
      </Link>

      {!isSelf && (
        <button
          type="button"
          data-testid={`follow-modal-toggle-${user.username}`}
          data-following={isFollowing ? "true" : "false"}
          aria-pressed={isFollowing}
          disabled={isBusy}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={() => onToggleFollow(user)}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors disabled:opacity-60",
            isFollowing
              ? hovered
                ? "border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                : "border border-[#D4E2F4] bg-[#F8FBFF] text-[#17468C] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-200"
              : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
          )}
        >
          {isBusy ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
          ) : isFollowing ? (
            <UserCheck className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <UserPlus className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isFollowing
              ? hovered
                ? t.profile.unfollow
                : t.profile.following
              : t.profile.follow}
          </span>
        </button>
      )}
    </div>
  );
}

export function FollowListModal({
  open,
  activeTab,
  profile,
  viewerId,
  isOwnProfile,
  followersCount,
  followingCount,
  viewerFollowingIds,
  busyUserIds,
  onTabChange,
  onOpenChange,
  onToggleFollowUser,
}: FollowListModalProps) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState<FollowSnapshot | null>(null);

  const isKnownPrivate = !isOwnProfile && profile.showFollowLists === false;
  const requestKey = `${profile.id}:${followersCount}:${followingCount}:${isOwnProfile ? "own" : "peer"}`;
  const hasCurrentSnapshot = snapshot?.key === requestKey;
  const loading = open && !isKnownPrivate && !hasCurrentSnapshot;
  const isPrivate =
    isKnownPrivate || (hasCurrentSnapshot && Boolean(snapshot?.isPrivate));

  useEffect(() => {
    if (!open || isKnownPrivate) return;
    let cancelled = false;

    void (async () => {
      const [followersRes, followingRes] = await Promise.all([
        userService.getFollowers(profile.id),
        userService.getFollowing(profile.id),
      ]);
      if (cancelled) return;

      const privateLocked =
        (followersRes.success && followersRes.data.isPrivate) ||
        (followingRes.success && followingRes.data.isPrivate);

      setSnapshot({
        key: requestKey,
        isPrivate: privateLocked,
        followers:
          followersRes.success && !followersRes.data.isPrivate
            ? followersRes.data.items
            : [],
        following:
          followingRes.success && !followingRes.data.isPrivate
            ? followingRes.data.items
            : [],
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [open, isKnownPrivate, profile.id, requestKey]);

  const displayedItems = hasCurrentSnapshot
    ? activeTab === "followers"
      ? snapshot.followers
      : snapshot.following
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="follow-list-modal"
        className="w-[calc(100%-1.5rem)] max-w-[460px] grid-cols-[minmax(0,1fr)] gap-4 overflow-hidden rounded-[20px] border border-[#E5EBF2] bg-white p-4 text-slate-900 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.22)] dark:border-white/[0.08] dark:bg-[#121216] dark:text-zinc-50 dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)] sm:max-w-[460px] sm:p-5"
      >
        <DialogHeader className="min-w-0 pr-9 text-left">
          <DialogTitle className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-zinc-50">
            {profile.displayName}
          </DialogTitle>
          <DialogDescription className="truncate text-xs text-slate-500 dark:text-zinc-400">
            @{profile.username} · {t.profile.followModalDescription}
          </DialogDescription>
        </DialogHeader>

        {/* Concentric Segmented Tabs (R_outer 14px, P 4px -> R_inner 10px) */}
        <div
          role="tablist"
          aria-label={t.profile.followModalTitle}
          className="grid min-w-0 grid-cols-2 gap-1 rounded-[14px] border border-[#D8E5F5] bg-[#EEF4FC] p-1 dark:border-white/[0.06] dark:bg-[#18181B]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "followers"}
            data-testid="follow-modal-tab-followers"
            onClick={() => onTabChange("followers")}
            className={cn(
              "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition-all sm:px-3 sm:text-sm",
              activeTab === "followers"
                ? "bg-white text-[#17468C] shadow-[0_2px_8px_-2px_rgba(23,70,140,0.16)] dark:bg-white dark:text-zinc-950 dark:shadow-none"
                : "text-slate-600 hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-200",
            )}
          >
            <span className="truncate">{t.profile.statFollowers}</span>
            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-black/15 dark:text-inherit">
              {followersCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "following"}
            data-testid="follow-modal-tab-following"
            onClick={() => onTabChange("following")}
            className={cn(
              "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition-all sm:px-3 sm:text-sm",
              activeTab === "following"
                ? "bg-white text-[#17468C] shadow-[0_2px_8px_-2px_rgba(23,70,140,0.16)] dark:bg-white dark:text-zinc-950 dark:shadow-none"
                : "text-slate-600 hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-200",
            )}
          >
            <span className="truncate">{t.profile.statFollowing}</span>
            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-black/15 dark:text-inherit">
              {followingCount}
            </span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="max-h-[360px] min-h-[200px] min-w-0 overflow-x-hidden overflow-y-auto pr-0.5">
          {isPrivate ? (
            <div
              data-testid="follow-modal-private-state"
              className="flex flex-col items-center justify-center rounded-[14px] border border-[#E5EBF2] bg-[#F8FBFF] px-5 py-10 text-center dark:border-white/[0.08] dark:bg-[#18181B]"
            >
              <div className="mb-3 flex size-12 items-center justify-center rounded-full border border-[#D4E2F4] bg-white text-[#17468C] dark:border-white/[0.10] dark:bg-[#121216] dark:text-zinc-200">
                <Lock className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-50">
                {t.profile.followListsPrivateTitle}
              </p>
              <p className="mt-1.5 max-w-[300px] text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                {t.profile.followListsPrivateDescription}
              </p>
            </div>
          ) : loading ? (
            <div
              aria-label={t.profile.loadingFollowList}
              className="space-y-2.5 py-2"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 rounded-[12px] px-2.5 py-2"
                >
                  <div className="size-10 shrink-0 animate-pulse rounded-full bg-slate-200/80 dark:bg-white/[0.08]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200/80 dark:bg-white/[0.08]" />
                    <div className="h-3 w-44 animate-pulse rounded bg-slate-100 dark:bg-white/[0.05]" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayedItems.length === 0 ? (
            <div
              data-testid="follow-modal-empty-state"
              className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#D8E5F5] bg-slate-50/50 px-5 py-10 text-center dark:border-white/[0.08] dark:bg-[#18181B]/60"
            >
              <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-white text-slate-500 shadow-2xs dark:bg-[#121216] dark:text-zinc-400">
                <Users className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {activeTab === "followers"
                  ? t.profile.noFollowersYet
                  : t.profile.noFollowingYet}
              </p>
              <p className="mt-1 max-w-[280px] text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                {activeTab === "followers"
                  ? t.profile.noFollowersYetDescription
                  : t.profile.noFollowingYetDescription}
              </p>
            </div>
          ) : (
            <div data-testid="follow-modal-list" className="space-y-1">
              {displayedItems.map((student) => (
                <FollowRow
                  key={student.id}
                  user={student}
                  isSelf={Boolean(viewerId && student.id === viewerId)}
                  isFollowing={viewerFollowingIds.has(student.id)}
                  isBusy={busyUserIds.has(student.id)}
                  onNavigate={() => onOpenChange(false)}
                  onToggleFollow={onToggleFollowUser}
                />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
