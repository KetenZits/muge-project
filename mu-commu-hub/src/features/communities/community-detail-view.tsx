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
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import {
  chatService,
  communityService,
  eventService,
  userService,
} from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeRequest,
  isCacheFresh,
  isCacheUsableForUser,
  useDataCacheStore,
} from "@/stores/data-cache-store";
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
  const topTags = [
    ...row.user.interests.slice(0, 2),
    ...row.user.skills.slice(0, 1),
  ].slice(0, 3);

  return (
    <article
      data-testid={`community-member-card-${row.user.username}`}
      data-member-faculty={row.user.faculty}
      className="flex flex-col justify-between gap-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-4 transition-[border-color] duration-200 hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/[0.18] sm:p-5"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="size-10 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
              {avatarSrc && (
                <AvatarImage
                  src={avatarSrc}
                  alt={row.user.displayName}
                  loading="lazy"
                />
              )}
              <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                {getInitials(row.user.displayName)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-[15px]">
                {row.user.displayName}
              </h3>
              <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                @{row.user.username}
              </p>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-[6px] border px-2 py-0.5 text-xs font-medium",
              row.membership.role === "moderator"
                ? "border-[#17468C]/20 bg-[#EDF3FB] text-[#17468C] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-zinc-200"
                : "border-slate-900/[0.08] bg-[#F4F6F9] text-slate-600 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-400",
            )}
          >
            {row.membership.role === "moderator" && (
              <ShieldCheck
                className="size-3.5 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            {row.membership.role === "moderator"
              ? t.communityDetail.roleModerator
              : t.communityDetail.roleMember}
          </span>
        </div>

        <p className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-[#85858B]">
          <GraduationCap
            className="size-3.5 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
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
                className="rounded-[6px] bg-[#F4F6F9] px-2 py-0.5 text-xs font-normal text-slate-600 dark:bg-[#18181B] dark:text-zinc-300"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-900/[0.08] pt-3 dark:border-white/[0.08]">
        <Link
          href={`/profile/${row.user.username}`}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
        >
          <UserRound
            className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.communityDetail.viewProfile}</span>
        </Link>

        {!isSelf && (
          <button
            type="button"
            data-testid={`message-member-btn-${row.user.username}`}
            disabled={isMessaging}
            onClick={() => onMessage(row.user.id)}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-[#17468C] px-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            {isMessaging ? (
              <LoaderCircle
                className="size-4 animate-spin"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <MessageCircle
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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

  const [state, setState] = useState<CommunityDetailState | null>(() => {
    const entry = useDataCacheStore.getState().communityDetailBySlug[slug];
    if (!isCacheUsableForUser(entry, currentUserId)) return null;
    return {
      forSlug: entry.data.forSlug,
      community: entry.data.community,
      posts: entry.data.posts,
      events: entry.data.events,
      members: entry.data.members,
      usersById: new Map(entry.data.usersById),
      goingEventIds: new Set(entry.data.goingEventIds),
      isJoined: entry.data.isJoined,
    };
  });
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
      const cacheStore = useDataCacheStore.getState();
      const cached = cacheStore.communityDetailBySlug[slug];
      if (isCacheFresh(cached, currentUserId, dataRevision) && cached) {
        setState({
          forSlug: cached.data.forSlug,
          community: cached.data.community,
          posts: cached.data.posts,
          events: cached.data.events,
          members: cached.data.members,
          usersById: new Map(cached.data.usersById),
          goingEventIds: new Set(cached.data.goingEventIds),
          isJoined: cached.data.isJoined,
        });
        return;
      }

      if (isCacheUsableForUser(cached, currentUserId)) {
        setState({
          forSlug: cached.data.forSlug,
          community: cached.data.community,
          posts: cached.data.posts,
          events: cached.data.events,
          members: cached.data.members,
          usersById: new Map(cached.data.usersById),
          goingEventIds: new Set(cached.data.goingEventIds),
          isJoined: cached.data.isJoined,
        });
      }

      const dedupeKey = `community-detail:${slug}:${currentUserId}:${dataRevision}`;
      const snapshot = await dedupeRequest(dedupeKey, async () => {
        const knownCommunityId =
          useDataCacheStore.getState().communityIdBySlug[slug] ?? null;

        // If we already know the community ID from directory cache, fire all 6 queries in parallel
        const [
          communityRes,
          prefetchedPosts,
          prefetchedMembers,
          prefetchedEvents,
          prefetchedIsMember,
          prefetchedUserEvents,
        ] = await Promise.all([
          communityService.getBySlug(slug),
          knownCommunityId
            ? communityService.listPosts(knownCommunityId, {
                pageSize: 50,
                sortBy: "pinned_first",
              })
            : Promise.resolve(null),
          knownCommunityId
            ? communityService.listMembers(knownCommunityId, { pageSize: 100 })
            : Promise.resolve(null),
          knownCommunityId
            ? eventService.listEvents({
                communityId: knownCommunityId,
                pageSize: 50,
                sortBy: "startAt_asc",
              })
            : Promise.resolve(null),
          knownCommunityId
            ? communityService.isMember(knownCommunityId, currentUserId)
            : Promise.resolve(null),
          eventService.listUserEvents(currentUserId, "going"),
        ]);

        const community = communityRes.success ? communityRes.data : null;
        if (!community) {
          return {
            forSlug: slug,
            community: null,
            posts: [] as CommunityPost[],
            events: [] as CampusEvent[],
            members: [] as ResolvedMemberRow[],
            usersById: [] as Array<[EntityId, UserProfile]>,
            goingEventIds: [] as EntityId[],
            isJoined: false,
          };
        }

        const matchedPrefetch = knownCommunityId === community.id;
        const [postsRes, membersRes, eventsRes, isMemberRes] = matchedPrefetch
          ? [
              prefetchedPosts!,
              prefetchedMembers!,
              prefetchedEvents!,
              prefetchedIsMember!,
            ]
          : await Promise.all([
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
              communityService.isMember(community.id, currentUserId),
            ]);

        const posts = postsRes.success ? postsRes.data.items : [];
        const memberships = membersRes.success ? membersRes.data.items : [];
        const events = eventsRes.success ? eventsRes.data.items : [];
        const goingIds = prefetchedUserEvents.success
          ? prefetchedUserEvents.data.map((e) => e.id)
          : [];

        const sharedUsers = useDataCacheStore.getState().usersById;
        const userIds = new Set<EntityId>();
        posts.forEach((p) => userIds.add(p.authorId));
        memberships.forEach((m) => userIds.add(m.userId));
        events.forEach((e) => userIds.add(e.hostId));
        const missingIds = [...userIds].filter((id) => !sharedUsers[id]);

        const usersRes =
          missingIds.length > 0 ? await userService.getByIds(missingIds) : null;

        const usersMap = new Map<EntityId, UserProfile>();
        for (const id of userIds) {
          if (sharedUsers[id]) usersMap.set(id, sharedUsers[id]);
        }
        if (usersRes && usersRes.success) {
          usersRes.data.forEach((u) => usersMap.set(u.id, u));
        }

        const resolvedMembers: ResolvedMemberRow[] = memberships
          .map((membership) => {
            const user = usersMap.get(membership.userId);
            return user ? { membership, user } : null;
          })
          .filter((row): row is ResolvedMemberRow => row !== null);

        // Use authoritative single-row `isMember` check so member #101+ never shows as not-joined
        const isJoined = isMemberRes.success
          ? isMemberRes.data
          : memberships.some((m) => m.userId === currentUserId);

        const nextSnapshot = {
          forSlug: slug,
          community,
          posts,
          events,
          members: resolvedMembers,
          usersById: Array.from(usersMap.entries()),
          goingEventIds: goingIds,
          isJoined,
        };
        useDataCacheStore
          .getState()
          .setCommunityDetail(slug, nextSnapshot, currentUserId, dataRevision);
        return nextSnapshot;
      });
      if (cancelled) return;

      setState({
        forSlug: snapshot.forSlug,
        community: snapshot.community,
        posts: snapshot.posts,
        events: snapshot.events,
        members: snapshot.members,
        usersById: new Map(snapshot.usersById),
        goingEventIds: new Set(snapshot.goingEventIds),
        isJoined: snapshot.isJoined,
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
          className="inline-flex h-10 items-center gap-2 rounded-[8px] px-2 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]"
        >
          <ArrowLeft
            className="size-4 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.communityDetail.backToDirectory}</span>
        </Link>

        <EmptyState
          icon={Users}
          title={t.communityDetail.notFoundTitle}
          description={t.communityDetail.notFoundDescription}
          action={
            <Link
              href="/communities"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <ArrowLeft
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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
    <div className="space-y-5">
      {/* Back Link */}
      <div>
        <Link
          href="/communities"
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] px-1 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]"
        >
          <ArrowLeft
            className="size-4 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.communityDetail.backToDirectory}</span>
        </Link>
      </div>

      {/* Community Hero Folio */}
      <section
        data-testid="community-hero"
        className="overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111114]"
      >
        <div className="relative h-44 w-full overflow-hidden bg-[#F4F6F9] dark:bg-[#18181B] sm:h-52">
          {coverSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverSrc}
              alt={community.name}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center bg-[#F4F6F9] dark:bg-[#18181B]">
              <Users
                className="size-10 text-slate-400 dark:text-[#64646A]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </div>
          )}

          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
            <span className="rounded-[6px] border border-slate-900/[0.08] bg-white/92 px-2.5 py-0.5 text-xs font-medium text-slate-800 backdrop-blur-sm dark:border-white/[0.12] dark:bg-[#111114]/90 dark:text-zinc-200">
              {t.communities.categories[community.category]}
            </span>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2">
              <h1
                lang={getTextLang(community.name)}
                className={cn(
                  THAI_SAFE_WRAP,
                  "text-2xl leading-[1.15] font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA] sm:text-[28px]",
                )}
              >
                {community.name}
              </h1>
              <p
                lang={getTextLang(community.description)}
                className={cn(
                  THAI_SAFE_WRAP,
                  "max-w-[68ch] text-sm leading-relaxed font-normal text-slate-500 dark:text-[#85858B] sm:text-[15px]",
                )}
              >
                {community.description}
              </p>
              {community.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {community.tags.map((tag) => (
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

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="community-detail-join-btn"
                disabled={joinBusy}
                onClick={() => {
                  void handleToggleJoin();
                }}
                className={cn(
                  "inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
                  isJoined
                    ? "border border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] hover:bg-[#17468C] hover:text-white dark:border-white/20 dark:bg-white/[0.08] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                    : "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200",
                )}
              >
                {joinBusy ? (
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
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]",
                  isJoined
                    ? "bg-[#17468C] text-white hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    : "border border-slate-900/[0.10] bg-white text-slate-800 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
                )}
              >
                <MessageSquarePlus
                  className="size-4 shrink-0"
                  strokeWidth={1.5}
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
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-slate-900/[0.10] bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
                  >
                    <Pencil
                      className="size-4 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.creatorCrud.edit}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="community-detail-delete-btn"
                    onClick={() => setDeleteDialogOpen(true)}
                    aria-label={t.creatorCrud.delete}
                    title={t.creatorCrud.delete}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-rose-600/20 bg-white px-3.5 text-sm font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#18181B] dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    <Trash2
                      className="size-4 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.creatorCrud.delete}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Archival Hairline Metrics Ledger */}
          <div className="grid grid-cols-3 gap-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
            <div className="min-w-0">
              <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.communityDetail.metricMembers}
              </p>
              <p
                data-testid="community-detail-member-count"
                className="mt-0.5 text-xl font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]"
              >
                {community.memberCount}
              </p>
            </div>
            <div className="min-w-0 border-l border-slate-900/[0.08] pl-3 dark:border-white/[0.08]">
              <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.communityDetail.metricFaculties}
              </p>
              <p className="mt-0.5 text-xl font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
                {facultyBuckets.length}
              </p>
            </div>
            <div className="min-w-0 border-l border-slate-900/[0.08] pl-3 dark:border-white/[0.08]">
              <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.communityDetail.metricEvents}
              </p>
              <p className="mt-0.5 text-xl font-medium tabular-nums text-[#17468C] dark:text-[#FAFAFA]">
                {upcomingEventsCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* URL-Synced Archival Underline Tabs */}
      <div
        role="tablist"
        aria-label={community.name}
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-900/[0.08] [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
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
                "inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                selected
                  ? "border-[#17468C] text-slate-900 dark:border-[#FAFAFA] dark:text-[#FAFAFA]"
                  : "border-transparent text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
              )}
            >
              <Icon
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-xs font-normal tabular-nums",
                  selected
                    ? "text-[#17468C] dark:text-zinc-300"
                    : "text-slate-400 dark:text-[#64646A]",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Discussion Board */}
      {activeTab === "board" && (
        <div role="tabpanel" className="space-y-6">
          {/* Quick Composer Prompt Bar */}
          <button
            type="button"
            data-testid="board-composer-prompt"
            onClick={() =>
              openCreateModal("post", { defaultCommunityId: community.id })
            }
            className="flex min-h-14 w-full items-center gap-3 rounded-[16px] border border-slate-900/[0.08] bg-white px-4 py-3 text-left transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F6F8FB] dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/[0.18] dark:hover:bg-[#18181B]"
          >
            <Avatar className="size-8 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
              {currentUserAvatarSrc && (
                <AvatarImage
                  src={currentUserAvatarSrc}
                  alt={currentUser?.displayName ?? "Tester"}
                />
              )}
              <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
                {getInitials(currentUser?.displayName)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm font-normal text-slate-500 dark:text-[#85858B]">
              {t.communityDetail.composerPromptPrefix} {community.name}…
            </span>
            <span className="hidden shrink-0 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 sm:inline-flex">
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
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <MessageSquarePlus
                    className="size-4"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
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
                      className="flex items-center gap-1.5 text-[15px] font-medium text-slate-900 dark:text-[#FAFAFA]"
                    >
                      <Pin
                        className="size-4 shrink-0 text-[#17468C] dark:text-zinc-300"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.communityDetail.pinnedSectionTitle}</span>
                    </h2>
                    <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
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
                    pinnedPosts.length > 0 &&
                      "border-t border-slate-900/[0.08] pt-5 dark:border-white/[0.08]",
                  )}
                >
                  <h2
                    id="regular-posts-heading"
                    className="text-[15px] font-medium text-slate-900 dark:text-[#FAFAFA]"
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
            <p className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
              {events.length} {t.home.resultsCount}
            </p>
            <button
              type="button"
              data-testid="create-group-event-btn"
              onClick={() =>
                openCreateModal("event", { defaultCommunityId: community.id })
              }
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <CalendarPlus
                className="size-4 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <CalendarPlus
                    className="size-4"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t.communityDetail.hostFirstEvent}</span>
                </button>
              }
            />
          ) : (
            <div className="space-y-4">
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
          {/* Cross-Faculty Filter Chips */}
          <div
            role="group"
            aria-label={t.communityDetail.metricFaculties}
            data-testid="member-faculty-filters"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              data-testid="member-faculty-pill-all"
              aria-pressed={facultyFilter === "all"}
              onClick={() => setUrlState({ faculty: "all" })}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                facultyFilter === "all"
                  ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                  : "border-slate-900/[0.08] bg-white text-slate-600 hover:border-slate-900/20 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:text-[#FAFAFA]",
              )}
            >
              <span>{t.communityDetail.allFacultiesFilter}</span>
              <span className="tabular-nums opacity-75">({members.length})</span>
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
                    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                      : "border-slate-900/[0.08] bg-white text-slate-600 hover:border-slate-900/20 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:text-[#FAFAFA]",
                  )}
                >
                  <span>{facultyName}</span>
                  <span className="tabular-nums opacity-75">({count})</span>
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
