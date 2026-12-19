"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Clock,
  Compass,
  LoaderCircle,
  Plus,
  RotateCcw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { CardSkeleton } from "@/components/shared/loading-skeleton";
import { ModeBadge } from "@/components/shared/mode-badge";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { CONNECT_CATEGORIES, WORK_MODES } from "@/lib/validation";
import { chatService, connectService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ConnectCategory,
  ConnectListing,
  ConnectRequest,
  EntityId,
  UserProfile,
  WorkMode,
} from "@/types";
import {
  ConnectFilters,
  type ConnectTab,
} from "./components/connect-filters";
import { ConnectListingCard } from "./components/listing-card";
import { ListingDetailSheet } from "./components/listing-detail-sheet";
import { PersonCard } from "./components/person-card";

const CONNECT_URL_DEFAULTS = {
  tab: "casual",
  q: "",
  category: "all",
  workMode: "all",
  faculty: "all",
  skill: "all",
  openOnly: "",
  listing: "",
};

const VALID_CATEGORY_SET = new Set<string>(CONNECT_CATEGORIES);
const VALID_WORK_MODE_SET = new Set<string>(WORK_MODES);
const LISTINGS_PAGE_SIZE = 24;
const PEOPLE_PAGE_SIZE = 24;

function norm(s: string): string {
  return s.trim().normalize("NFC").toLocaleLowerCase();
}

export function ConnectView() {
  const router = useRouter();
  const { t } = useTranslation();
  const [urlState, setUrlState] = useUrlState(CONNECT_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  const currentUserId = currentUser?.id ?? "u0";

  const [listings, setListings] = useState<ConnectListing[]>([]);
  const [myListings, setMyListings] = useState<ConnectListing[]>([]);
  const [myRequests, setMyRequests] = useState<ConnectRequest[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [listingsPage, setListingsPage] = useState(1);
  const [hasMoreListings, setHasMoreListings] = useState(false);
  const [loadingMoreListings, setLoadingMoreListings] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [withdrawingId, setWithdrawingId] = useState<EntityId | null>(null);
  const [messagingUserId, setMessagingUserId] = useState<EntityId | null>(null);

  const activeTab: ConnectTab =
    urlState.tab === "serious" ||
    urlState.tab === "people" ||
    urlState.tab === "mine"
      ? urlState.tab
      : "casual";
  const searchQuery = urlState.q;
  const categoryFilter: "all" | ConnectCategory = VALID_CATEGORY_SET.has(
    urlState.category,
  )
    ? (urlState.category as ConnectCategory)
    : "all";
  const workModeFilter: "all" | WorkMode = VALID_WORK_MODE_SET.has(
    urlState.workMode,
  )
    ? (urlState.workMode as WorkMode)
    : "all";
  const facultyFilter = urlState.faculty || "all";
  const skillFilter = urlState.skill || "all";
  const openOnly = urlState.openOnly === "1";
  const selectedListingId = urlState.listing || null;

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      setLoadError(null);
      const [allListingsRes, myListingsRes, myRequestsRes, usersRes] =
        await Promise.all([
          connectService.listListings({
            page: 1,
            pageSize: LISTINGS_PAGE_SIZE,
            sortBy: "newest",
          }),
          connectService.getMyListings({ pageSize: 30 }),
          connectService.getMyRequests({ pageSize: 30 }),
          userService.searchUsers({
            page: 1,
            pageSize: PEOPLE_PAGE_SIZE,
            sortBy: "relevance",
          }),
        ]);
      if (cancelled) return;

      if (!allListingsRes.success) {
        setLoadError(allListingsRes.error.message);
        setLoading(false);
        return;
      }

      const loadedListings = allListingsRes.data.items;
      const loadedUsers = usersRes.success ? usersRes.data.items : [];
      const existingUserIds = new Set(loadedUsers.map((u) => u.id));
      const missingAuthorIds = [
        ...new Set(
          loadedListings
            .map((l) => l.authorId)
            .filter((id) => !existingUserIds.has(id)),
        ),
      ];
      let mergedUsers = loadedUsers;
      if (missingAuthorIds.length > 0) {
        const extraRes = await userService.getByIds(missingAuthorIds);
        if (cancelled) return;
        if (extraRes.success) {
          mergedUsers = [...loadedUsers, ...extraRes.data];
        }
      }

      setListings(loadedListings);
      setListingsPage(1);
      setHasMoreListings(allListingsRes.data.hasMore);
      setMyListings(myListingsRes.success ? myListingsRes.data.items : []);
      setMyRequests(myRequestsRes.success ? myRequestsRes.data.items : []);
      setUsers(mergedUsers);
      setUsersPage(1);
      setHasMoreUsers(usersRes.success ? usersRes.data.hasMore : false);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, retryCount]);

  const usersById = useMemo(
    () => new Map<EntityId, UserProfile>(users.map((u) => [u.id, u])),
    [users],
  );

  const listingsById = useMemo(
    () => new Map<EntityId, ConnectListing>(listings.map((l) => [l.id, l])),
    [listings],
  );

  const handleLoadMoreListings = useCallback(async () => {
    if (loadingMoreListings || !hasMoreListings) return;
    setLoadingMoreListings(true);
    try {
      const nextPage = listingsPage + 1;
      const res = await connectService.listListings({
        page: nextPage,
        pageSize: LISTINGS_PAGE_SIZE,
        sortBy: "newest",
      });
      if (!res.success) return;

      const nextItems = res.data.items;
      const missingAuthorIds = [
        ...new Set(
          nextItems
            .map((l) => l.authorId)
            .filter((id) => !usersById.has(id)),
        ),
      ];
      if (missingAuthorIds.length > 0) {
        const extraRes = await userService.getByIds(missingAuthorIds);
        if (extraRes.success) {
          setUsers((prev) => {
            const seen = new Set(prev.map((u) => u.id));
            return [...prev, ...extraRes.data.filter((u) => !seen.has(u.id))];
          });
        }
      }

      setListings((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        return [...prev, ...nextItems.filter((l) => !seen.has(l.id))];
      });
      setListingsPage(nextPage);
      setHasMoreListings(res.data.hasMore);
    } finally {
      setLoadingMoreListings(false);
    }
  }, [hasMoreListings, listingsPage, loadingMoreListings, usersById]);

  const handleLoadMoreUsers = useCallback(async () => {
    if (loadingMoreUsers || !hasMoreUsers) return;
    setLoadingMoreUsers(true);
    try {
      const nextPage = usersPage + 1;
      const res = await userService.searchUsers({
        page: nextPage,
        pageSize: PEOPLE_PAGE_SIZE,
        sortBy: "relevance",
      });
      if (!res.success) return;

      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        return [...prev, ...res.data.items.filter((u) => !seen.has(u.id))];
      });
      setUsersPage(nextPage);
      setHasMoreUsers(res.data.hasMore);
    } finally {
      setLoadingMoreUsers(false);
    }
  }, [hasMoreUsers, loadingMoreUsers, usersPage]);

  // Latest active request (pending/accepted preferred over withdrawn) per listing
  const myRequestByListingId = useMemo(() => {
    const map = new Map<EntityId, ConnectRequest>();
    for (const req of myRequests) {
      const existing = map.get(req.listingId);
      if (
        !existing ||
        req.status === "pending" ||
        req.status === "accepted"
      ) {
        map.set(req.listingId, req);
      }
    }
    return map;
  }, [myRequests]);

  const peers = useMemo(
    () => users.filter((u) => u.id !== currentUserId),
    [users, currentUserId],
  );

  const faculties = useMemo(
    () => [...new Set(peers.map((u) => u.faculty))].sort(),
    [peers],
  );

  const availableSkills = useMemo(() => {
    const set = new Set<string>();
    if (activeTab === "people") {
      peers.forEach((u) => {
        u.interests.forEach((i) => set.add(i));
        u.skills.forEach((s) => set.add(s));
      });
    } else {
      listings
        .filter((l) => l.mode === activeTab)
        .forEach((l) => l.skillsNeeded.forEach((s) => set.add(s)));
    }
    return [...set].sort();
  }, [activeTab, listings, peers]);

  const filteredListings = useMemo(() => {
    if (activeTab !== "casual" && activeTab !== "serious") return [];
    const q = norm(searchQuery);
    const sk = norm(skillFilter);

    const matched = listings.filter((listing) => {
      if (listing.mode !== activeTab) return false;
      if (categoryFilter !== "all" && listing.category !== categoryFilter) {
        return false;
      }
      if (workModeFilter !== "all" && listing.workMode !== workModeFilter) {
        return false;
      }
      if (openOnly && listing.status !== "open") return false;
      if (
        skillFilter !== "all" &&
        ![...listing.skillsNeeded, ...(listing.rolesNeeded ?? [])].some((s) =>
          norm(s).includes(sk),
        )
      ) {
        return false;
      }
      if (q) {
        const author = usersById.get(listing.authorId);
        const fields = [
          listing.title,
          listing.description,
          listing.location,
          listing.facultyRequirement,
          ...listing.skillsNeeded,
          ...(listing.rolesNeeded ?? []),
          author?.displayName,
          author?.faculty,
        ];
        if (!fields.some((f) => f && norm(f).includes(q))) return false;
      }
      return true;
    });

    // Open listings first, then newest first
    return matched.sort((a, b) => {
      const aOpen = a.status === "open" ? 0 : 1;
      const bOpen = b.status === "open" ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [
    activeTab,
    listings,
    categoryFilter,
    workModeFilter,
    openOnly,
    skillFilter,
    searchQuery,
    usersById,
  ]);

  const filteredPeers = useMemo(() => {
    const q = norm(searchQuery);
    const sk = norm(skillFilter);

    return peers.filter((person) => {
      if (facultyFilter !== "all" && person.faculty !== facultyFilter) {
        return false;
      }
      if (
        skillFilter !== "all" &&
        ![...person.interests, ...person.skills].some((item) =>
          norm(item).includes(sk),
        )
      ) {
        return false;
      }
      if (q) {
        const fields = [
          person.displayName,
          person.username,
          person.bio,
          person.faculty,
          person.major,
          ...person.interests,
          ...person.skills,
        ];
        if (!fields.some((f) => norm(f).includes(q))) return false;
      }
      return true;
    });
  }, [peers, facultyFilter, skillFilter, searchQuery]);

  const tabCounts = useMemo(
    () => ({
      casual: listings.filter((l) => l.mode === "casual").length,
      serious: listings.filter((l) => l.mode === "serious").length,
      people: peers.length,
      mine:
        myListings.length +
        myRequests.filter((r) => r.status === "pending").length,
    }),
    [listings, peers.length, myListings.length, myRequests],
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      categoryFilter !== "all" ||
      workModeFilter !== "all" ||
      facultyFilter !== "all" ||
      skillFilter !== "all" ||
      openOnly,
  );

  const handleClearFilters = useCallback(() => {
    setUrlState({
      q: "",
      category: "all",
      workMode: "all",
      faculty: "all",
      skill: "all",
      openOnly: "",
    });
  }, [setUrlState]);

  const handleTabChange = useCallback(
    (tab: ConnectTab) => {
      setUrlState({
        tab,
        category: "all",
        workMode: "all",
        faculty: "all",
        skill: "all",
        openOnly: "",
      });
    },
    [setUrlState],
  );

  const handleWithdrawRequest = useCallback(
    async (requestId: EntityId) => {
      setWithdrawingId(requestId);
      try {
        const res = await connectService.withdrawRequest(requestId);
        if (!res.success) {
          toast.error(res.error.message || t.connect.requestWithdrawErrorToast);
          return;
        }
        bumpDataRevision();
        setDetailRefreshKey((k) => k + 1);
        toast.success(t.connect.requestWithdrawnToast);
      } finally {
        setWithdrawingId(null);
      }
    },
    [bumpDataRevision, t],
  );

  const handleMessagePeer = useCallback(
    async (targetUserId: EntityId) => {
      setMessagingUserId(targetUserId);
      try {
        const res = await chatService.getOrCreateDirectConversation(targetUserId);
        if (res.success) {
          toast.info(t.connect.openingChatToast);
          router.push(`/messages?conversation=${encodeURIComponent(res.data.id)}`);
        } else {
          toast.error(res.error.message || t.connect.chatErrorToast);
        }
      } finally {
        setMessagingUserId(null);
      }
    },
    [router, t],
  );

  const createButtonLabel =
    activeTab === "serious"
      ? t.connect.recruitTeam
      : activeTab === "casual"
        ? t.connect.postHangout
        : t.connect.postToConnect;

  return (
    <div className="space-y-5">
      <PageHeader
        section="connect"
        title={t.pages.connect.title}
        subtitle={t.pages.connect.subtitle}
        actions={
          <button
            type="button"
            data-testid="connect-create-listing-btn"
            onClick={() =>
              openCreateModal("listing", {
                defaultListingMode:
                  activeTab === "serious" ? "serious" : "casual",
              })
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            <span>{createButtonLabel}</span>
          </button>
        }
      />

      <ConnectFilters
        activeTab={activeTab}
        tabCounts={tabCounts}
        search={searchQuery}
        category={categoryFilter}
        workMode={workModeFilter}
        faculty={facultyFilter}
        skill={skillFilter}
        openOnly={openOnly}
        faculties={faculties}
        availableSkills={availableSkills}
        hasActiveFilters={hasActiveFilters}
        onTabChange={handleTabChange}
        onSearchChange={(q) => setUrlState({ q })}
        onCategoryChange={(category) => setUrlState({ category })}
        onWorkModeChange={(workMode) => setUrlState({ workMode })}
        onFacultyChange={(faculty) => setUrlState({ faculty })}
        onSkillChange={(skill) => setUrlState({ skill })}
        onOpenOnlyToggle={() =>
          setUrlState({ openOnly: openOnly ? "" : "1" })
        }
        onClearFilters={handleClearFilters}
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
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
            {t.connect.loadErrorTitle}
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-ink">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRetryCount((c) => c + 1);
            }}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>{t.connect.retry}</span>
          </button>
        </section>
      ) : activeTab === "casual" || activeTab === "serious" ? (
        filteredListings.length === 0 ? (
          <EmptyState
            icon={Compass}
            title={t.connect.noListingsTitle}
            description={t.connect.noListingsDescription}
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>{t.connect.clearFilters}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal("listing", { defaultListingMode: activeTab })
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{createButtonLabel}</span>
                </button>
              )
            }
          />
        ) : (
          <section
            aria-label={
              activeTab === "serious"
                ? t.connect.tabSerious
                : t.connect.tabCasual
            }
            data-testid="connect-listings-grid"
            className="space-y-3"
          >
            <span className="inline-flex rounded-full bg-[var(--tint-connect)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--accent-connect-text)]">
              {filteredListings.length} {t.connect.resultsCount}
            </span>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredListings.map((listing) => {
                const req = myRequestByListingId.get(listing.id);
                const activeReqStatus =
                  req &&
                  (req.status === "pending" || req.status === "accepted")
                    ? req.status
                    : null;
                return (
                  <ConnectListingCard
                    key={listing.id}
                    listing={listing}
                    author={usersById.get(listing.authorId)}
                    isOwnListing={listing.authorId === currentUserId}
                    myRequestStatus={activeReqStatus}
                    onOpenDetail={(id) => setUrlState({ listing: id })}
                  />
                );
              })}
            </div>

            {hasMoreListings && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  data-testid="connect-listings-load-more-btn"
                  disabled={loadingMoreListings}
                  onClick={() => {
                    void handleLoadMoreListings();
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-subtle bg-surface-card px-5 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-connect)]/45 hover:bg-[var(--tint-connect)]/40 disabled:opacity-60 dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
                >
                  {loadingMoreListings && (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {loadingMoreListings
                      ? t.common.loadingMore
                      : t.common.loadMore}
                  </span>
                </button>
              </div>
            )}
          </section>
        )
      ) : activeTab === "people" ? (
        filteredPeers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t.connect.noPeopleTitle}
            description={t.connect.noPeopleDescription}
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>{t.connect.clearFilters}</span>
                </button>
              ) : undefined
            }
          />
        ) : (
          <section
            aria-label={t.connect.tabPeople}
            data-testid="connect-people-grid"
            className="space-y-3"
          >
            <span className="inline-flex rounded-full bg-[var(--tint-connect)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--accent-connect-text)]">
              {filteredPeers.length} {t.connect.peopleCount}
            </span>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredPeers.map((person) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  viewerInterests={currentUser?.interests ?? []}
                  isMessaging={messagingUserId === person.id}
                  onMessage={(uid) => {
                    void handleMessagePeer(uid);
                  }}
                />
              ))}
            </div>

            {hasMoreUsers && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  data-testid="connect-people-load-more-btn"
                  disabled={loadingMoreUsers}
                  onClick={() => {
                    void handleLoadMoreUsers();
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-subtle bg-surface-card px-5 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-connect)]/45 hover:bg-[var(--tint-connect)]/40 disabled:opacity-60 dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
                >
                  {loadingMoreUsers && (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {loadingMoreUsers
                      ? t.common.loadingMore
                      : t.common.loadMore}
                  </span>
                </button>
              </div>
            )}
          </section>
        )
      ) : (
        /* Tab 4: My Posts & Requests */
        <div
          role="tabpanel"
          data-testid="connect-mine-panel"
          className="space-y-8"
        >
          {/* Section 1: Listings I Posted */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
                {t.connect.myListingsHeading}
              </h2>
              <span className="rounded-full bg-brand-blue-tint px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-blue dark:text-zinc-100">
                {myListings.length}
              </span>
            </div>

            {myListings.length === 0 ? (
              <EmptyState
                icon={Compass}
                title={t.connect.myListingsEmptyTitle}
                description={t.connect.myListingsEmptyDescription}
                action={
                  <button
                    type="button"
                    onClick={() => openCreateModal("listing")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent-connect)] px-4 text-sm font-semibold text-white transition-colors hover:opacity-90 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t.connect.postToConnect}</span>
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {myListings.map((listing) => (
                  <ConnectListingCard
                    key={listing.id}
                    listing={listing}
                    author={usersById.get(listing.authorId)}
                    isOwnListing
                    onOpenDetail={(id) => setUrlState({ listing: id })}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Section 2: My Join Requests */}
          <section className="space-y-3 border-t border-border-subtle pt-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
                {t.connect.myRequestsHeading}
              </h2>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                {myRequests.length}
              </span>
            </div>

            {myRequests.length === 0 ? (
              <EmptyState
                icon={Clock}
                title={t.connect.myRequestsEmptyTitle}
                description={t.connect.myRequestsEmptyDescription}
              />
            ) : (
              <div className="space-y-3">
                {myRequests.map((req) => {
                  const target = listingsById.get(req.listingId);
                  const statusLabel =
                    req.status === "pending"
                      ? t.connect.badgePending
                      : req.status === "accepted"
                        ? t.connect.badgeAccepted
                        : req.status === "rejected"
                          ? t.connect.badgeRejected
                          : t.connect.badgeWithdrawn;

                  return (
                    <article
                      key={req.id}
                      data-testid={`my-request-card-${req.listingId}`}
                      data-request-status={req.status}
                      className="flex flex-col justify-between gap-4 rounded-card border border-border-subtle bg-surface-card p-4 sm:flex-row sm:items-center sm:p-5"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {target && <ModeBadge mode={target.mode} size="sm" />}
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                              req.status === "pending"
                                ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                                : req.status === "accepted"
                                  ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300"
                                  : "bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-zinc-300",
                            )}
                          >
                            {statusLabel}
                          </span>
                          {req.roleApplied && (
                            <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted-ink">
                              {req.roleApplied}
                            </span>
                          )}
                        </div>

                        <h3 className="truncate text-sm font-bold text-ink sm:text-base">
                          {target?.title ?? req.listingId}
                        </h3>
                        <p className="line-clamp-2 text-xs text-muted-ink sm:text-sm">
                          “{req.message}”
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setUrlState({ listing: req.listingId })
                          }
                          className="inline-flex min-h-11 items-center rounded-[8px] border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink transition-colors hover:border-[var(--accent-connect)]/40 hover:bg-[var(--tint-connect)]/50 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227] sm:text-sm"
                        >
                          {t.connect.viewDetails}
                        </button>

                        {req.status === "pending" && (
                          <button
                            type="button"
                            data-testid={`withdraw-request-btn-${req.listingId}`}
                            disabled={withdrawingId === req.id}
                            onClick={() => {
                              void handleWithdrawRequest(req.id);
                            }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100 disabled:opacity-60 sm:text-sm dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                          >
                            {withdrawingId === req.id && (
                              <LoaderCircle
                                className="size-4 animate-spin"
                                aria-hidden="true"
                              />
                            )}
                            <span>{t.connect.withdrawRequest}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* URL-Synced Listing Detail & Join Request Sheet */}
      <ListingDetailSheet
        listingId={selectedListingId}
        initialListing={
          selectedListingId ? (listingsById.get(selectedListingId) ?? null) : null
        }
        myRequest={
          selectedListingId
            ? (myRequestByListingId.get(selectedListingId) ?? null)
            : null
        }
        refreshKey={detailRefreshKey}
        onClose={() => setUrlState({ listing: "" })}
        onRequestChanged={() => setDetailRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
