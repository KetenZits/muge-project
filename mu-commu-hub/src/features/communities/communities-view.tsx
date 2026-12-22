"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  LoaderCircle,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { CardSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { COMMUNITY_CATEGORIES } from "@/lib/validation";
import { communityService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeRequest,
  isCacheFresh,
  isCacheUsableForUser,
  useDataCacheStore,
} from "@/stores/data-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  Community,
  CommunityCategory,
  EntityId,
  UserProfile,
} from "@/types";
import { CommunityCard } from "./components/community-card";
import { CommunityFilters } from "./components/community-filters";

const COMMUNITIES_URL_DEFAULTS = {
  q: "",
  category: "all",
  joined: "",
};

const VALID_CATEGORY_SET = new Set<string>(COMMUNITY_CATEGORIES);
const COMMUNITIES_PAGE_SIZE = 24;
const EMPTY_SAMPLE_MEMBERS: readonly UserProfile[] = [];

interface CommunitySocialMeta {
  sampleMembers: UserProfile[];
  facultyCount: number;
}

function matchesCommunityQuery(community: Community, query: string): boolean {
  const needle = query.trim().normalize("NFC").toLocaleLowerCase();
  if (!needle) return true;
  return [
    community.name,
    community.description,
    community.slug,
    ...community.tags,
  ].some((val) => val.normalize("NFC").toLocaleLowerCase().includes(needle));
}

export function CommunitiesView() {
  const { t } = useTranslation();
  const [urlState, setUrlState] = useUrlState(COMMUNITIES_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  const currentUserId = currentUser?.id ?? "u0";

  const [initialCache] = useState(() => {
    const entry = useDataCacheStore.getState().communities;
    return isCacheUsableForUser(entry, currentUserId) ? entry.data : null;
  });

  const [communities, setCommunities] = useState<Community[]>(
    () => initialCache?.communities ?? [],
  );
  const [joinedIds, setJoinedIds] = useState<Set<EntityId>>(
    () => new Set(initialCache?.joinedIds ?? []),
  );
  const [socialMetaById, setSocialMetaById] = useState<
    Map<EntityId, CommunitySocialMeta>
  >(() => new Map(initialCache?.socialMetaById ?? []));
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(() => initialCache?.hasMore ?? false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<EntityId>>(() => new Set());
  const [searchDraft, setSearchDraft] = useState<string | null>(null);

  const categoryFilter: "all" | CommunityCategory = VALID_CATEGORY_SET.has(
    urlState.category,
  )
    ? (urlState.category as CommunityCategory)
    : "all";
  const searchQuery = searchDraft ?? urlState.q;
  const joinedOnly = urlState.joined === "1";

  useEffect(() => {
    if (searchDraft === null) return;
    const timer = window.setTimeout(() => {
      if (searchDraft !== urlState.q) {
        setUrlState({ q: searchDraft });
      }
      setSearchDraft(null);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchDraft, setUrlState, urlState.q]);

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      const cached = useDataCacheStore.getState().communities;
      if (
        retryCount === 0 &&
        isCacheFresh(cached, currentUserId, dataRevision) &&
        cached
      ) {
        setCommunities(cached.data.communities);
        setJoinedIds(new Set(cached.data.joinedIds));
        setSocialMetaById(new Map(cached.data.socialMetaById));
        setHasMore(cached.data.hasMore);
        setPage(1);
        setLoading(false);
        return;
      }

      if (isCacheUsableForUser(cached, currentUserId)) {
        setCommunities(cached.data.communities);
        setJoinedIds(new Set(cached.data.joinedIds));
        setSocialMetaById(new Map(cached.data.socialMetaById));
        setHasMore(cached.data.hasMore);
        setLoading(false);
      }

      setLoadError(null);
      const dedupeKey = `communities:${currentUserId}:${dataRevision}:${retryCount}`;
      const result = await dedupeRequest(dedupeKey, async () => {
        const [allRes, joinedRes] = await Promise.all([
          communityService.listCommunities({
            page: 1,
            pageSize: COMMUNITIES_PAGE_SIZE,
            sortBy: "popular",
          }),
          communityService.listCommunities({
            memberId: currentUserId,
            pageSize: 50,
          }),
        ]);

        if (!allRes.success) {
          return { error: allRes.error.message } as const;
        }

        const loadedCommunities = allRes.data.items;
        const myJoinedIds = joinedRes.success
          ? joinedRes.data.items.map((c) => c.id)
          : [];

        // Single batched membership query across all loaded communities (eliminates N+1)
        const membersMapRes =
          loadedCommunities.length > 0
            ? await communityService.listMembersByCommunityIds(
                loadedCommunities.map((c) => c.id),
              )
            : null;

        const membersByCommunityId =
          membersMapRes && membersMapRes.success ? membersMapRes.data : {};

        const sharedUsers = useDataCacheStore.getState().usersById;
        const allUserIds = new Set<EntityId>();
        for (const comm of loadedCommunities) {
          for (const m of membersByCommunityId[comm.id] ?? []) {
            allUserIds.add(m.userId);
          }
        }
        const missingUserIds = [...allUserIds].filter((id) => !sharedUsers[id]);

        const usersRes =
          missingUserIds.length > 0
            ? await userService.getByIds(missingUserIds)
            : null;

        const userById = new Map<EntityId, UserProfile>();
        for (const id of allUserIds) {
          if (sharedUsers[id]) userById.set(id, sharedUsers[id]);
        }
        if (usersRes && usersRes.success) {
          for (const u of usersRes.data) userById.set(u.id, u);
        }

        const metaEntries: Array<[EntityId, CommunitySocialMeta]> = [];
        for (const comm of loadedCommunities) {
          const members = membersByCommunityId[comm.id] ?? [];
          const resolvedUsers = members
            .map((m) => userById.get(m.userId))
            .filter((u): u is UserProfile => u !== undefined);
          const faculties = new Set(resolvedUsers.map((u) => u.faculty));
          metaEntries.push([
            comm.id,
            {
              sampleMembers: resolvedUsers.slice(0, 3),
              facultyCount: faculties.size,
            },
          ]);
        }

        const snapshot = {
          communities: loadedCommunities,
          joinedIds: myJoinedIds,
          socialMetaById: metaEntries,
          hasMore: allRes.data.hasMore,
        };
        useDataCacheStore
          .getState()
          .setCommunities(snapshot, currentUserId, dataRevision);
        return { snapshot } as const;
      });
      if (cancelled) return;

      if (result.error !== undefined) {
        setLoadError(result.error);
        setLoading(false);
        return;
      }

      setCommunities(result.snapshot.communities);
      setPage(1);
      setHasMore(result.snapshot.hasMore);
      setJoinedIds(new Set(result.snapshot.joinedIds));
      setSocialMetaById(new Map(result.snapshot.socialMetaById));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, retryCount]);

  const filteredCommunities = useMemo(() => {
    return communities.filter((community) => {
      if (categoryFilter !== "all" && community.category !== categoryFilter) {
        return false;
      }
      if (joinedOnly && !joinedIds.has(community.id)) {
        return false;
      }
      if (!matchesCommunityQuery(community, searchQuery)) {
        return false;
      }
      return true;
    });
  }, [communities, categoryFilter, joinedOnly, joinedIds, searchQuery]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || categoryFilter !== "all" || joinedOnly,
  );

  const handleClearFilters = useCallback(() => {
    setSearchDraft(null);
    setUrlState({ q: "", category: "all", joined: "" });
  }, [setUrlState]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await communityService.listCommunities({
        page: nextPage,
        pageSize: COMMUNITIES_PAGE_SIZE,
        sortBy: "popular",
      });
      if (!res.success) return;

      const nextItems = res.data.items;
      const membersMapRes =
        nextItems.length > 0
          ? await communityService.listMembersByCommunityIds(
              nextItems.map((c) => c.id),
            )
          : null;
      const membersByComm =
        membersMapRes && membersMapRes.success ? membersMapRes.data : {};

      const userIds = new Set<EntityId>();
      for (const comm of nextItems) {
        for (const m of membersByComm[comm.id] ?? []) {
          userIds.add(m.userId);
        }
      }
      const usersRes =
        userIds.size > 0 ? await userService.getByIds([...userIds]) : null;
      const userById = new Map<EntityId, UserProfile>(
        (usersRes && usersRes.success ? usersRes.data : []).map((u) => [
          u.id,
          u,
        ]),
      );

      setCommunities((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...nextItems.filter((c) => !seen.has(c.id))];
      });
      setSocialMetaById((prev) => {
        const next = new Map(prev);
        for (const comm of nextItems) {
          const resolved = (membersByComm[comm.id] ?? [])
            .map((m) => userById.get(m.userId))
            .filter((u): u is UserProfile => u !== undefined);
          next.set(comm.id, {
            sampleMembers: resolved.slice(0, 3),
            facultyCount: new Set(resolved.map((u) => u.faculty)).size,
          });
        }
        return next;
      });
      setPage(nextPage);
      setHasMore(res.data.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, page]);

  const handleToggleJoin = useCallback(
    async (community: Community) => {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.add(community.id);
        return next;
      });

      try {
        const res = await communityService.toggleJoin(community.id);
        if (!res.success) {
          toast.error(res.error.message || t.communities.membershipErrorToast);
          return;
        }

        const { joined, memberCount } = res.data;
        setCommunities((prev) =>
          prev.map((c) =>
            c.id === community.id ? { ...c, memberCount } : c,
          ),
        );
        setJoinedIds((prev) => {
          const next = new Set(prev);
          if (joined) {
            next.add(community.id);
          } else {
            next.delete(community.id);
          }
          return next;
        });

        bumpDataRevision();
        toast.success(
          joined ? t.communities.joinedToast : t.communities.leftToast,
        );
      } finally {
        setBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(community.id);
          return next;
        });
      }
    },
    [bumpDataRevision, t],
  );

  const handleToggleJoinSync = useCallback(
    (comm: Community) => {
      void handleToggleJoin(comm);
    },
    [handleToggleJoin],
  );

  return (
    <div className="space-y-5">
      {/* Editorial Folio Page Header */}
      <header className="flex flex-col gap-4 border-b border-slate-900/[0.08] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl leading-[1.15] font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA] sm:text-[28px]">
            {t.pages.communities.title}
          </h1>
          <p className="max-w-2xl text-sm leading-[1.6] font-normal text-slate-500 dark:text-[#85858B]">
            {t.pages.communities.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="communities-create-btn"
            onClick={() => openCreateModal("community")}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
          >
            <Plus className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{t.creatorCrud.communityCreateCta}</span>
          </button>
          <button
            type="button"
            data-testid="communities-new-post-btn"
            onClick={() => openCreateModal("post")}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <MessageSquarePlus
              className="size-4 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{t.communities.newPost}</span>
          </button>
        </div>
      </header>

      <CommunityFilters
        search={searchQuery}
        category={categoryFilter}
        joinedOnly={joinedOnly}
        joinedCount={joinedIds.size}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={(q) => setSearchDraft(q)}
        onCategoryChange={(category) => setUrlState({ category })}
        onJoinedOnlyToggle={() =>
          setUrlState({ joined: joinedOnly ? "" : "1" })
        }
        onClearFilters={handleClearFilters}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
        </div>
      ) : loadError ? (
        <section
          role="alert"
          className="flex flex-col items-center justify-center rounded-[16px] border border-red-500/25 bg-white p-8 text-center dark:bg-[#111114]"
        >
          <AlertCircle
            className="mb-3 size-7 text-red-600 dark:text-red-400"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.communities.loadErrorTitle}
          </h2>
          <p className="mt-1 max-w-md text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRetryCount((c) => c + 1);
            }}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <RotateCcw className="size-4" strokeWidth={1.5} aria-hidden="true" />
            <span>{t.communities.retry}</span>
          </button>
        </section>
      ) : filteredCommunities.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t.communities.noMatchingTitle}
          description={t.communities.noMatchingDescription}
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                <RotateCcw
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.communities.clearFilters}</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <section
          aria-label={t.pages.communities.title}
          data-testid="communities-grid"
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
              {filteredCommunities.length} {t.communities.resultsCount}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredCommunities.map((community) => {
              const meta = socialMetaById.get(community.id);
              return (
                <CommunityCard
                  key={community.id}
                  community={community}
                  sampleMembers={meta?.sampleMembers ?? EMPTY_SAMPLE_MEMBERS}
                  facultyCount={meta?.facultyCount ?? 0}
                  isJoined={joinedIds.has(community.id)}
                  isBusy={busyIds.has(community.id)}
                  onToggleJoin={handleToggleJoinSync}
                />
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                data-testid="communities-load-more-btn"
                disabled={loadingMore}
                onClick={() => {
                  void handleLoadMore();
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#18181B]"
              >
                {loadingMore && (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span>
                  {loadingMore ? t.common.loadingMore : t.common.loadMore}
                </span>
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
