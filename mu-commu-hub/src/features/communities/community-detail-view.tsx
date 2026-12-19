"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Check,
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Pin,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EventCard } from "@/features/home/components/event-card";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import {
  chatService,
  communityService,
  eventService,
  userService,
} from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  Community,
  CommunityMember,
  CommunityPost,
  EntityId,
  EventParticipationStatus,
  UserProfile,
} from "@/types";
import { CommunityPostCard } from "./components/community-post-card";

type CommunityTab = "board" | "events" | "members";

const DETAIL_URL_DEFAULTS = {
  tab: "board",
  faculty: "all",
};

interface ResolvedMemberRow {
  membership: CommunityMember;
  user: UserProfile;
}

interface CommunityDetailState {
  forSlug: string;
  community: Community | null;
  posts: CommunityPost[];
  events: CampusEvent[];
  members: ResolvedMemberRow[];
  usersById: Map<EntityId, UserProfile>;
  goingEventIds: Set<EntityId>;
  isJoined: boolean;
}

function getInitials(name?: string): string {
  if (!name) return "MU";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function MemberCard({
  row,
  isSelf,
  isMessaging,
  onMessage,
}: {
  row: ResolvedMemberRow;
  isSelf: boolean;
  isMessaging: boolean;
  onMessage: (userId: EntityId) => void;
}) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(row.user.avatarUrl);
  const topTags = [...row.user.interests.slice(0, 2), ...row.user.skills.slice(0, 1)].slice(0, 3);

  return (
    <article
      data-testid={`community-member-card-${row.user.username}`}
      data-member-faculty={row.user.faculty}
      className="flex flex-col justify-between gap-4 rounded-card border border-border-subtle bg-surface-card p-4 sm:p-5"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar size="lg">
              {avatarSrc && (
                <AvatarImage src={avatarSrc} alt={row.user.displayName} />
              )}
              <AvatarFallback className="bg-[var(--tint-communities)] font-semibold text-[var(--accent-communities-text)]">
                {getInitials(row.user.displayName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-ink sm:text-[15px]">
                {row.user.displayName}
              </h3>
              <p className="truncate text-xs text-muted-ink">
                @{row.user.username}
              </p>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
              row.membership.role === "moderator"
                ? "bg-[var(--tint-communities)] text-[var(--accent-communities-text)]"
                : "bg-canvas text-muted-ink",
            )}
          >
            {row.membership.role === "moderator" && (
              <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
            )}
            {row.membership.role === "moderator"
              ? t.communityDetail.roleModerator
              : t.communityDetail.roleMember}
          </span>
        </div>

        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-ink">
          <GraduationCap className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {row.user.faculty} · {row.user.major} · {t.common.yearPrefix}{" "}
            {row.user.year}
          </span>
        </p>

        {topTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {topTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
        <Link
          href={`/profile/${row.user.username}`}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition-colors hover:border-[var(--accent-communities)]/40 hover:bg-[var(--tint-communities)]/50 hover:text-[var(--accent-communities-text)] dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227] sm:text-sm"
        >
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.communityDetail.viewProfile}</span>
        </Link>

        {!isSelf && (
          <button
            type="button"
            data-testid={`message-member-btn-${row.user.username}`}
            disabled={isMessaging}
            onClick={() => onMessage(row.user.id)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-brand-blue px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 sm:text-sm"
          >
            {isMessaging ? (
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <MessageCircle className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{t.communityDetail.messageMember}</span>
          </button>
        )}
      </div>
    </article>
  );
}

export function CommunityDetailView({ slug }: { slug: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [urlState, setUrlState] = useUrlState(DETAIL_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openCreateModal = useUiStore((s) => s.openCreateModal);
  const openEditCommunityModal = useUiStore((s) => s.openEditCommunityModal);

  const currentUserId = currentUser?.id ?? "u0";
  const currentUserAvatarSrc = useMediaUrl(currentUser?.avatarUrl);

  const [state, setState] = useState<CommunityDetailState | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);
  const [rsvpBusyIds, setRsvpBusyIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [messagingUserId, setMessagingUserId] = useState<EntityId | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingCommunity, setDeletingCommunity] = useState(false);

  const activeTab: CommunityTab =
    urlState.tab === "events" || urlState.tab === "members"
      ? urlState.tab
      : "board";
  const facultyFilter = urlState.faculty || "all";

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      const communityRes = await communityService.getBySlug(slug);
      if (cancelled) return;

      const community = communityRes.success ? communityRes.data : null;
      if (!community) {
        setState({
          forSlug: slug,
          community: null,
          posts: [],
          events: [],
          members: [],
          usersById: new Map(),
          goingEventIds: new Set(),
          isJoined: false,
        });
        return;
      }

      const [postsRes, membersRes, eventsRes, userEventsRes] = await Promise.all(
        [
          communityService.listPosts(community.id, {
            pageSize: 50,
            sortBy: "pinned_first",
          }),
          communityService.listMembers(community.id, { pageSize: 100 }),
          eventService.listEvents({
            communityId: community.id,
            pageSize: 50,
            sortBy: "startAt_asc",
          }),
          eventService.listUserEvents(currentUserId, "going"),
        ],
      );
      if (cancelled) return;

      const posts = postsRes.success ? postsRes.data.items : [];
      const memberships = membersRes.success ? membersRes.data.items : [];
      const events = eventsRes.success ? eventsRes.data.items : [];
      const goingEventIds = new Set(
        userEventsRes.success ? userEventsRes.data.map((e) => e.id) : [],
      );

      const userIds = new Set<EntityId>();
      posts.forEach((p) => userIds.add(p.authorId));
      memberships.forEach((m) => userIds.add(m.userId));
      events.forEach((e) => userIds.add(e.hostId));

      const usersRes = await userService.getByIds([...userIds]);
      if (cancelled) return;

      const usersById = new Map<EntityId, UserProfile>(
        (usersRes.success ? usersRes.data : []).map((u) => [u.id, u]),
      );

      const resolvedMembers: ResolvedMemberRow[] = memberships
        .map((membership) => {
          const user = usersById.get(membership.userId);
          return user ? { membership, user } : null;
        })
        .filter((row): row is ResolvedMemberRow => row !== null);

      const isJoined = memberships.some((m) => m.userId === currentUserId);

      setState({
        forSlug: slug,
        community,
        posts,
        events,
        members: resolvedMembers,
        usersById,
        goingEventIds,
        isJoined,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, slug, currentUserId, dataRevision]);

  const activeState = state?.forSlug === slug ? state : null;
  const coverSrc = useMediaUrl(activeState?.community?.coverImageUrl);

  const pinnedPosts = useMemo(
    () => (activeState?.posts ?? []).filter((p) => p.isPinned),
    [activeState],
  );
  const regularPosts = useMemo(
    () => (activeState?.posts ?? []).filter((p) => !p.isPinned),
    [activeState],
  );

  const upcomingEventsCount = useMemo(
    () =>
      (activeState?.events ?? []).filter(
        (ev) => ev.status !== "ended" && ev.status !== "cancelled",
      ).length,
    [activeState],
  );

  const facultyBuckets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of activeState?.members ?? []) {
      counts.set(row.user.faculty, (counts.get(row.user.faculty) ?? 0) + 1);
    }
    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  }, [activeState]);

  const filteredMembers = useMemo(() => {
    const all = activeState?.members ?? [];
    if (facultyFilter === "all") return all;
    return all.filter((row) => row.user.faculty === facultyFilter);
  }, [activeState, facultyFilter]);

  const handleToggleJoin = useCallback(async () => {
    if (!activeState?.community || joinBusy) return;
    setJoinBusy(true);
    try {
      const res = await communityService.toggleJoin(activeState.community.id);
      if (!res.success) {
        toast.error(res.error.message || t.communities.membershipErrorToast);
        return;
      }
      bumpDataRevision();
      toast.success(
        res.data.joined ? t.communities.joinedToast : t.communities.leftToast,
      );
    } finally {
      setJoinBusy(false);
    }
  }, [activeState, bumpDataRevision, joinBusy, t]);

  const handleToggleEventRsvp = useCallback(
    async (event: CampusEvent, nextStatus: EventParticipationStatus) => {
      setRsvpBusyIds((prev) => {
        const next = new Set(prev);
        next.add(event.id);
        return next;
      });
      try {
        const res = await eventService.toggleRsvp(event.id, nextStatus);
        if (!res.success) {
          if (res.error.code === "EVENT_FULL") {
            toast.error(t.events.rsvpFullToast);
          } else if (res.error.code === "EVENT_CLOSED") {
            toast.error(t.events.rsvpClosedToast);
          } else {
            toast.error(res.error.message || t.events.rsvpErrorToast);
          }
          return;
        }
        bumpDataRevision();
        toast.success(
          nextStatus === "going"
            ? t.events.rsvpJoinedToast
            : t.events.rsvpCancelledToast,
        );
      } finally {
        setRsvpBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(event.id);
          return next;
        });
      }
    },
    [bumpDataRevision, t],
  );

  const handleMessageMember = useCallback(
    async (targetUserId: EntityId) => {
      setMessagingUserId(targetUserId);
      try {
        const res = await chatService.getOrCreateDirectConversation(targetUserId);
        if (res.success) {
          toast.info(t.communityDetail.openingMessageToast);
          router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
        } else {
          toast.error(res.error.message || t.communityDetail.messageErrorToast);
        }
      } finally {
        setMessagingUserId(null);
      }
    },
    [router, t],
  );

  const handleDeleteCommunity = useCallback(async () => {
    if (!activeState?.community || deletingCommunity) return;
    setDeletingCommunity(true);
    try {
      const res = await communityService.deleteCommunity(
        activeState.community.id,
      );
      if (!res.success) {
        toast.error(
          res.error.message || t.creatorCrud.communityDeleteErrorToast,
        );
        return;
      }
      setDeleteDialogOpen(false);
      bumpDataRevision();
      toast.success(t.creatorCrud.communityDeletedToast);
      router.replace("/communities");
    } finally {
      setDeletingCommunity(false);
    }
  }, [activeState, bumpDataRevision, deletingCommunity, router, t.creatorCrud]);

  // Loading state
  if (!activeState) {
    return <PageSkeleton cards={3} columns={2} hasMedia />;
  }

  // Invalid slug guard
  if (!activeState.community) {
    return (
      <div className="space-y-4" data-testid="community-not-found">
        <Link
          href="/communities"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-muted-ink transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.communityDetail.backToDirectory}</span>
        </Link>

        <EmptyState
          icon={Users}
          title={t.communityDetail.notFoundTitle}
          description={t.communityDetail.notFoundDescription}
          action={
            <Link
              href="/communities"
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-communities)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.communityDetail.backToDirectory}</span>
            </Link>
          }
        />
      </div>
    );
  }

  const { community, isJoined, posts, events, members, usersById, goingEventIds } =
    activeState;
  const isCommunityCreator = Boolean(
    currentUser &&
      community.createdBy &&
      currentUser.id === community.createdBy,
  );

  return (
    <div className="space-y-6">
      {/* Back Link */}
      <div>
        <Link
          href="/communities"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-muted-ink transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.communityDetail.backToDirectory}</span>
        </Link>
      </div>

      {/* Community Hero Card */}
      <section
        data-testid="community-hero"
        className="overflow-hidden rounded-card border border-border-subtle bg-surface-card"
      >
        <div className="relative h-44 w-full overflow-hidden bg-canvas sm:h-52">
          {coverSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverSrc}
              alt={community.name}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center bg-gradient-to-br from-[var(--tint-communities)] to-brand-blue-tint">
              <Users
                className="size-12 text-[var(--accent-communities)]/65"
                aria-hidden="true"
              />
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-surface-card/95 px-3 py-1 text-xs font-semibold text-[var(--accent-communities-text)] shadow-xs backdrop-blur-xs">
              {t.communities.categories[community.category]}
            </span>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2">
              <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[28px]">
                {community.name}
              </h1>
              <p className="max-w-[68ch] text-sm leading-relaxed text-muted-ink sm:text-[15px]">
                {community.description}
              </p>
              {community.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {community.tags.map((tag) => (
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

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="community-detail-join-btn"
                disabled={joinBusy}
                onClick={() => {
                  void handleToggleJoin();
                }}
                className={cn(
                  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] px-4 text-sm font-semibold transition-colors",
                  isJoined
                    ? "border border-[var(--accent-communities)] bg-[var(--tint-communities)] text-[var(--accent-communities-text)] hover:bg-[var(--accent-communities)] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-zinc-100 dark:hover:bg-white dark:hover:text-zinc-950"
                    : "bg-[var(--accent-communities)] text-white hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100",
                )}
              >
                {joinBusy ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : isJoined ? (
                  <Check className="size-4 shrink-0" aria-hidden="true" />
                ) : null}
                <span>
                  {isJoined
                    ? t.communities.joinedLeaveAction
                    : t.communities.joinAction}
                </span>
              </button>

              <button
                type="button"
                data-testid="community-detail-new-post-btn"
                onClick={() =>
                  openCreateModal("post", { defaultCommunityId: community.id })
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-communities)]/40 hover:bg-[var(--tint-communities)]/60 hover:text-[var(--accent-communities-text)] dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]"
              >
                <MessageSquarePlus
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{t.communities.newPost}</span>
              </button>

              {isCommunityCreator && (
                <>
                  <button
                    type="button"
                    data-testid="community-detail-edit-btn"
                    onClick={() => openEditCommunityModal(community)}
                    aria-label={t.creatorCrud.edit}
                    title={t.creatorCrud.edit}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-surface-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
                  >
                    <Pencil className="size-4 shrink-0" aria-hidden="true" />
                    <span>{t.creatorCrud.edit}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="community-detail-delete-btn"
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label={t.creatorCrud.delete}
                    title={t.creatorCrud.delete}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200 bg-surface-card px-3.5 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#18181B] dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                    <span>{t.creatorCrud.delete}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Live Metrics Strip */}
          <div className="grid grid-cols-3 gap-3 border-t border-border-subtle pt-4">
            <div className="min-w-0">
              <p className="truncate text-xs text-muted-ink">
                {t.communityDetail.metricMembers}
              </p>
              <p
                data-testid="community-detail-member-count"
                className="mt-0.5 text-lg font-bold tabular-nums text-ink"
              >
                {community.memberCount}
              </p>
            </div>
            <div className="min-w-0 border-l border-border-subtle pl-3">
              <p className="truncate text-xs text-muted-ink">
                {t.communityDetail.metricFaculties}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-[var(--accent-communities-text)]">
                {facultyBuckets.length}
              </p>
            </div>
            <div className="min-w-0 border-l border-border-subtle pl-3">
              <p className="truncate text-xs text-muted-ink">
                {t.communityDetail.metricEvents}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-brand-blue dark:text-zinc-100">
                {upcomingEventsCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* URL-Synced Tabs Bar */}
      <div
        role="tablist"
        aria-label={community.name}
        className="flex items-center gap-1.5 overflow-x-auto border-b border-border-subtle pb-2"
      >
        {(
          [
            {
              key: "board",
              label: t.communityDetail.tabBoard,
              count: posts.length,
              icon: MessageSquarePlus,
            },
            {
              key: "events",
              label: t.communityDetail.tabEvents,
              count: events.length,
              icon: CalendarDays,
            },
            {
              key: "members",
              label: t.communityDetail.tabMembers,
              count: members.length,
              icon: Users,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-testid={`community-tab-${tab.key}`}
              aria-selected={selected}
              onClick={() => setUrlState({ tab: tab.key })}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition-colors",
                selected
                  ? "bg-[var(--tint-communities)] text-[var(--accent-communities-text)]"
                  : "text-muted-ink hover:bg-surface-card hover:text-ink",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
                  selected
                    ? "bg-[var(--accent-communities)] text-white dark:bg-white dark:text-zinc-950"
                    : "bg-surface-card text-muted-ink dark:bg-white/[0.08]",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Anti-OpenChat Discussion Board */}
      {activeTab === "board" && (
        <div role="tabpanel" className="space-y-6">
          {/* Quick Composer Prompt Bar */}
          <button
            type="button"
            data-testid="board-composer-prompt"
            onClick={() =>
              openCreateModal("post", { defaultCommunityId: community.id })
            }
            className="flex min-h-14 w-full items-center gap-3 rounded-card border border-border-subtle bg-surface-card px-4 py-3 text-left transition-colors hover:border-[var(--accent-communities)]/45 hover:bg-[var(--tint-communities)]/20"
          >
            <Avatar size="default">
              {currentUserAvatarSrc && (
                <AvatarImage
                  src={currentUserAvatarSrc}
                  alt={currentUser?.displayName ?? "Tester"}
                />
              )}
              <AvatarFallback className="bg-[var(--tint-communities)] font-semibold text-[var(--accent-communities-text)]">
                {getInitials(currentUser?.displayName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm text-muted-ink">
              {t.communityDetail.composerPromptPrefix} {community.name}...
            </span>
            <span className="hidden shrink-0 rounded-[8px] bg-[var(--accent-communities)] px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950 sm:inline-flex">
              {t.communities.newPost}
            </span>
          </button>

          {posts.length === 0 ? (
            <EmptyState
              icon={MessageSquarePlus}
              title={t.communityDetail.noPostsTitle}
              description={t.communityDetail.noPostsDescription}
              action={
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal("post", { defaultCommunityId: community.id })
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-communities)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                >
                  <MessageSquarePlus className="size-4" aria-hidden="true" />
                  <span>{t.communityDetail.writeFirstPost}</span>
                </button>
              }
            />
          ) : (
            <>
              {/* Pinned Announcements Section */}
              {pinnedPosts.length > 0 && (
                <section
                  aria-labelledby="pinned-posts-heading"
                  data-testid="pinned-posts-section"
                  className="space-y-3"
                >
                  <div className="space-y-0.5">
                    <h2
                      id="pinned-posts-heading"
                      className="flex items-center gap-2 text-sm font-bold text-[var(--accent-communities-text)] sm:text-base"
                    >
                      <Pin className="size-4 shrink-0" aria-hidden="true" />
                      <span>{t.communityDetail.pinnedSectionTitle}</span>
                    </h2>
                    <p className="text-xs text-muted-ink">
                      {t.communityDetail.pinnedSectionHint}
                    </p>
                  </div>

                  <div className="space-y-3.5">
                    {pinnedPosts.map((post) => (
                      <CommunityPostCard
                        key={post.id}
                        post={post}
                        author={usersById.get(post.authorId)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Regular Discussions */}
              {regularPosts.length > 0 && (
                <section
                  aria-labelledby="regular-posts-heading"
                  data-testid="regular-posts-section"
                  className={cn(
                    "space-y-3",
                    pinnedPosts.length > 0 && "border-t border-border-subtle pt-5",
                  )}
                >
                  <h2
                    id="regular-posts-heading"
                    className="text-sm font-bold text-ink sm:text-base"
                  >
                    {t.communityDetail.recentPostsHeading}
                  </h2>

                  <div className="space-y-3.5">
                    {regularPosts.map((post) => (
                      <CommunityPostCard
                        key={post.id}
                        post={post}
                        author={usersById.get(post.authorId)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Linked Group Events */}
      {activeTab === "events" && (
        <div
          role="tabpanel"
          data-testid="community-events-panel"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-brand-blue-tint px-3 py-1 text-xs font-semibold tabular-nums text-brand-blue dark:text-zinc-100">
              {events.length} {t.home.resultsCount}
            </span>
            <button
              type="button"
              data-testid="create-group-event-btn"
              onClick={() =>
                openCreateModal("event", { defaultCommunityId: community.id })
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.communityDetail.createGroupEvent}</span>
            </button>
          </div>

          {events.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={t.communityDetail.noEventsTitle}
              description={t.communityDetail.noEventsDescription}
              action={
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal("event", {
                      defaultCommunityId: community.id,
                    })
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  <span>{t.communityDetail.hostFirstEvent}</span>
                </button>
              }
            />
          ) : (
            <div className="space-y-3.5">
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  host={usersById.get(event.hostId)}
                  isGoing={goingEventIds.has(event.id)}
                  isBusy={rsvpBusyIds.has(event.id)}
                  onOpenDetail={(eventId) =>
                    router.push(`/home?event=${encodeURIComponent(eventId)}`)
                  }
                  onToggleRsvp={(ev, status) => {
                    void handleToggleEventRsvp(ev, status);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Cross-Faculty Members Directory */}
      {activeTab === "members" && (
        <div
          role="tabpanel"
          data-testid="community-members-panel"
          className="space-y-4"
        >
          {/* Cross-Faculty Filter Pill Bar */}
          <div
            role="group"
            aria-label={t.communityDetail.metricFaculties}
            data-testid="member-faculty-filters"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            <button
              type="button"
              data-testid="member-faculty-pill-all"
              aria-pressed={facultyFilter === "all"}
              onClick={() => setUrlState({ faculty: "all" })}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-[13px]",
                facultyFilter === "all"
                  ? "border-[var(--accent-communities)] bg-[var(--accent-communities)] text-white dark:border-white dark:bg-white dark:text-zinc-950"
                  : "border-border-subtle bg-surface-card text-muted-ink hover:border-[var(--accent-communities)]/40 hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25",
              )}
            >
              <span>{t.communityDetail.allFacultiesFilter}</span>
              <span className="tabular-nums opacity-90">({members.length})</span>
            </button>

            {facultyBuckets.map(([facultyName, count]) => {
              const active = facultyFilter === facultyName;
              return (
                <button
                  key={facultyName}
                  type="button"
                  data-testid={`member-faculty-pill-${facultyName}`}
                  aria-pressed={active}
                  onClick={() => setUrlState({ faculty: facultyName })}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-[13px]",
                    active
                      ? "border-[var(--accent-communities)] bg-[var(--accent-communities)] text-white dark:border-white dark:bg-white dark:text-zinc-950"
                      : "border-border-subtle bg-surface-card text-muted-ink hover:border-[var(--accent-communities)]/40 hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25",
                  )}
                >
                  <span>{facultyName}</span>
                  <span className="tabular-nums opacity-90">({count})</span>
                </button>
              );
            })}
          </div>

          {filteredMembers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={t.communityDetail.noMembersInFaculty}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredMembers.map((row) => (
                <MemberCard
                  key={row.membership.id}
                  row={row}
                  isSelf={row.user.id === currentUserId}
                  isMessaging={messagingUserId === row.user.id}
                  onMessage={(userId) => {
                    void handleMessageMember(userId);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {isCommunityCreator && (
        <ConfirmDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          title={t.creatorCrud.communityDeleteTitle}
          description={t.creatorCrud.communityDeleteDescription}
          targetLabel={community.name}
          isDeleting={deletingCommunity}
          onConfirm={handleDeleteCommunity}
        />
      )}
    </div>
  );
}
