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
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { COMMUNITY_CATEGORIES } from "@/lib/validation";
import { communityService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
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

  const [communities, setCommunities] = useState<Community[]>([]);
  const [joinedIds, setJoinedIds] = useState<Set<EntityId>>(() => new Set());
  const [socialMetaById, setSocialMetaById] = useState<
    Map<EntityId, CommunitySocialMeta>
  >(() => new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<EntityId>>(() => new Set());

  const currentUserId = currentUser?.id ?? "u0";

  const categoryFilter: "all" | CommunityCategory = VALID_CATEGORY_SET.has(
    urlState.category,
  )
    ? (urlState.category as CommunityCategory)
    : "all";
  const searchQuery = urlState.q;
  const joinedOnly = urlState.joined === "1";

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      setLoadError(null);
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
      if (cancelled) return;

      if (!allRes.success) {
        setLoadError(allRes.error.message);
        setLoading(false);
        return;
      }

      const loadedCommunities = allRes.data.items;
      const myJoinedSet = new Set(
        joinedRes.success ? joinedRes.data.items.map((c) => c.id) : [],
      );

      // Single batched membership query across all loaded communities (eliminates N+1)
      const membersMapRes =
        loadedCommunities.length > 0
          ? await communityService.listMembersByCommunityIds(
              loadedCommunities.map((c) => c.id),
            )
          : null;
      if (cancelled) return;

      const membersByCommunityId =
        membersMapRes && membersMapRes.success ? membersMapRes.data : {};

      const allUserIds = new Set<EntityId>();
      for (const comm of loadedCommunities) {
        for (const m of membersByCommunityId[comm.id] ?? []) {
          allUserIds.add(m.userId);
        }
      }

      const usersRes =
        allUserIds.size > 0
          ? await userService.getByIds([...allUserIds])
          : null;
      if (cancelled) return;

      const userById = new Map<EntityId, UserProfile>(
        (usersRes && usersRes.success ? usersRes.data : []).map((u) => [
          u.id,
          u,
        ]),
      );

      const metaMap = new Map<EntityId, CommunitySocialMeta>();
      for (const comm of loadedCommunities) {
        const members = membersByCommunityId[comm.id] ?? [];
        const resolvedUsers = members
          .map((m) => userById.get(m.userId))
          .filter((u): u is UserProfile => u !== undefined);
        const faculties = new Set(resolvedUsers.map((u) => u.faculty));
        metaMap.set(comm.id, {
          sampleMembers: resolvedUsers.slice(0, 3),
          facultyCount: faculties.size,
        });
      }

      setCommunities(loadedCommunities);
      setPage(1);
      setHasMore(allRes.data.hasMore);
      setJoinedIds(myJoinedSet);
      setSocialMetaById(metaMap);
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

  return (
    <div className="space-y-5">
      <PageHeader
        section="communities"
        title={t.pages.communities.title}
        subtitle={t.pages.communities.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="communities-create-btn"
              onClick={() => openCreateModal("community")}
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-communities)]/45 hover:bg-[var(--tint-communities)]/45 hover:text-[var(--accent-communities-text)] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
            >
              <Plus className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.creatorCrud.communityCreateCta}</span>
            </button>
            <button
              type="button"
              data-testid="communities-new-post-btn"
              onClick={() => openCreateModal("post")}
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-communities)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
            >
              <MessageSquarePlus className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.communities.newPost}</span>
            </button>
          </div>
        }
      />

      <CommunityFilters
        search={searchQuery}
        category={categoryFilter}
        joinedOnly={joinedOnly}
        joinedCount={joinedIds.size}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={(q) => setUrlState({ q })}
        onCategoryChange={(category) => setUrlState({ category })}
        onJoinedOnlyToggle={() =>
          setUrlState({ joined: joinedOnly ? "" : "1" })
        }
        onClearFilters={handleClearFilters}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
          <CardSkeleton hasMedia lines={2} />
        </div>
      ) : loadError ? (
        <section
          role="alert"
          className="flex flex-col items-center justify-center rounded-card border border-destructive/25 bg-surface-card p-8 text-center"
        >
          <AlertCircle
            className="mb-3 size-8 text-destructive"
            aria-hidden="true"
          />
          <h2 className="text-base font-bold text-ink">
            {t.communities.loadErrorTitle}
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-ink">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRetryCount((c) => c + 1);
            }}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-communities)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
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
                className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-communities)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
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
            <span className="rounded-full bg-[var(--tint-communities)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--accent-communities-text)]">
              {filteredCommunities.length} {t.communities.resultsCount}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {filteredCommunities.map((community) => {
              const meta = socialMetaById.get(community.id);
              return (
                <CommunityCard
                  key={community.id}
                  community={community}
                  sampleMembers={meta?.sampleMembers ?? []}
                  facultyCount={meta?.facultyCount ?? 0}
                  isJoined={joinedIds.has(community.id)}
                  isBusy={busyIds.has(community.id)}
                  onToggleJoin={(comm) => {
                    void handleToggleJoin(comm);
                  }}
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
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-subtle bg-surface-card px-5 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-communities)]/45 hover:bg-[var(--tint-communities)]/40 disabled:opacity-60 dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
              >
                {loadingMore && (
                  <LoaderCircle
                    className="size-4 animate-spin"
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
