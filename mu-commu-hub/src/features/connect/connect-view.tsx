"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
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
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { getTextLang, THAI_SAFE_WRAP } from "@/lib/thai-text";
import { cn } from "@/lib/utils";
import { CONNECT_CATEGORIES, WORK_MODES } from "@/lib/validation";
import { chatService, connectService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeRequest,
  isCacheFresh,
  isCacheUsableForUser,
  useDataCacheStore,
} from "@/stores/data-cache-store";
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
import { PersonCard } from "./components/person-card";

const ListingDetailSheet = dynamic(
  () =>
    import("./components/listing-detail-sheet").then(
      (m) => m.ListingDetailSheet,
    ),
  { ssr: false },
);

const EMPTY_INTERESTS: readonly string[] = [];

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

  const [initialCache] = useState(() => {
    const entry = useDataCacheStore.getState().connect;
    return isCacheUsableForUser(entry, currentUserId) ? entry.data : null;
  });

  const [listings, setListings] = useState<ConnectListing[]>(
    () => initialCache?.listings ?? [],
  );
  const [myListings, setMyListings] = useState<ConnectListing[]>(
    () => initialCache?.myListings ?? [],
  );
  const [myRequests, setMyRequests] = useState<ConnectRequest[]>(
    () => initialCache?.myRequests ?? [],
  );
  const [requestListings, setRequestListings] = useState<ConnectListing[]>(
    () => initialCache?.requestListings ?? [],
  );
  const [users, setUsers] = useState<UserProfile[]>(
    () => initialCache?.users ?? [],
  );
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [listingsPage, setListingsPage] = useState(1);
  const [hasMoreListings, setHasMoreListings] = useState(
    () => initialCache?.hasMoreListings ?? false,
  );
  const [loadingMoreListings, setLoadingMoreListings] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [hasMoreUsers, setHasMoreUsers] = useState(
    () => initialCache?.hasMoreUsers ?? false,
  );
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [withdrawingId, setWithdrawingId] = useState<EntityId | null>(null);
  const [messagingUserId, setMessagingUserId] = useState<EntityId | null>(null);
  const [searchDraft, setSearchDraft] = useState<string | null>(null);

  const activeTab: ConnectTab =
    urlState.tab === "serious" ||
    urlState.tab === "people" ||
    urlState.tab === "mine"
      ? urlState.tab
      : "casual";
  const searchQuery = searchDraft ?? urlState.q;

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
      const cached = useDataCacheStore.getState().connect;
      if (
        retryCount === 0 &&
        isCacheFresh(cached, currentUserId, dataRevision) &&
        cached
      ) {
        setListings(cached.data.listings);
        setMyListings(cached.data.myListings);
        setMyRequests(cached.data.myRequests);
        setRequestListings(cached.data.requestListings ?? []);
        setUsers(cached.data.users);
        setHasMoreListings(cached.data.hasMoreListings);
        setHasMoreUsers(cached.data.hasMoreUsers);
        setListingsPage(1);
        setUsersPage(1);
        setLoading(false);
        return;
      }

      if (isCacheUsableForUser(cached, currentUserId)) {
        setListings(cached.data.listings);
        setMyListings(cached.data.myListings);
        setMyRequests(cached.data.myRequests);
        setRequestListings(cached.data.requestListings ?? []);
        setUsers(cached.data.users);
        setHasMoreListings(cached.data.hasMoreListings);
        setHasMoreUsers(cached.data.hasMoreUsers);
        setLoading(false);
      }

      setLoadError(null);
      const dedupeKey = `connect:${currentUserId}:${dataRevision}:${retryCount}`;
      const result = await dedupeRequest(dedupeKey, async () => {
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

        if (!allListingsRes.success) {
          return { error: allListingsRes.error.message } as const;
        }

        const loadedListings = allListingsRes.data.items;
        const loadedMyListings = myListingsRes.success
          ? myListingsRes.data.items
          : [];
        const loadedMyRequests = myRequestsRes.success
          ? myRequestsRes.data.items
          : [];
        const loadedUsers = usersRes.success ? usersRes.data.items : [];
        const existingUserIds = new Set(loadedUsers.map((u) => u.id));
        const sharedUsers = useDataCacheStore.getState().usersById;
        const mergedUsers = [...loadedUsers];
        const missingAuthorIds: EntityId[] = [];
        for (const l of loadedListings) {
          if (existingUserIds.has(l.authorId)) continue;
          existingUserIds.add(l.authorId);
          const cachedAuthor = sharedUsers[l.authorId];
          if (cachedAuthor) {
            mergedUsers.push(cachedAuthor);
          } else {
            missingAuthorIds.push(l.authorId);
          }
        }

        // Resolve any listing titles referenced by "My Join Requests" that aren't on Page 1
        // so raw database UUIDs are never displayed in the UI.
        const knownListingIds = new Set<EntityId>([
          ...loadedListings.map((l) => l.id),
          ...loadedMyListings.map((l) => l.id),
        ]);
        const missingRequestListingIds = [
          ...new Set(
            loadedMyRequests
              .map((req) => req.listingId)
              .filter((id) => !knownListingIds.has(id)),
          ),
        ];

        const [extraRes, resolvedRequestListingResults] = await Promise.all([
          missingAuthorIds.length > 0
            ? userService.getByIds(missingAuthorIds)
            : Promise.resolve(null),
          missingRequestListingIds.length > 0
            ? Promise.all(
                missingRequestListingIds.map((id) =>
                  connectService.getListingById(id),
                ),
              )
            : Promise.resolve([]),
        ]);

        if (extraRes && extraRes.success) {
          mergedUsers.push(...extraRes.data);
        }

        const resolvedRequestListings: ConnectListing[] = [];
        for (const res of resolvedRequestListingResults) {
          if (res.success && res.data) {
            resolvedRequestListings.push(res.data);
          }
        }

        const snapshot = {
          listings: loadedListings,
          myListings: loadedMyListings,
          myRequests: loadedMyRequests,
          requestListings: resolvedRequestListings,
          users: mergedUsers,
          hasMoreListings: allListingsRes.data.hasMore,
          hasMoreUsers: usersRes.success ? usersRes.data.hasMore : false,
        };
        useDataCacheStore
          .getState()
          .setConnect(snapshot, currentUserId, dataRevision);
        return { snapshot } as const;
      });
      if (cancelled) return;

      if (result.error !== undefined) {
        setLoadError(result.error);
        setLoading(false);
        return;
      }

      setListings(result.snapshot.listings);
      setListingsPage(1);
      setHasMoreListings(result.snapshot.hasMoreListings);
      setMyListings(result.snapshot.myListings);
      setMyRequests(result.snapshot.myRequests);
      setRequestListings(result.snapshot.requestListings);
      setUsers(result.snapshot.users);
      setUsersPage(1);
      setHasMoreUsers(result.snapshot.hasMoreUsers);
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

  const listingsById = useMemo(() => {
    const map = new Map<EntityId, ConnectListing>();
    for (const l of requestListings) map.set(l.id, l);
    for (const l of myListings) map.set(l.id, l);
    for (const l of listings) map.set(l.id, l);
    return map;
  }, [listings, myListings, requestListings]);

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
    setSearchDraft(null);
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
      setSearchDraft(null);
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

  const handleOpenListingDetail = useCallback(
    (id: EntityId) => {
      setUrlState({ listing: id });
    },
    [setUrlState],
  );

  const handleMessagePeerSync = useCallback(
    (uid: EntityId) => {
      void handleMessagePeer(uid);
    },
    [handleMessagePeer],
  );

  const viewerInterests = currentUser?.interests ?? EMPTY_INTERESTS;

  const createButtonLabel =
    activeTab === "serious"
      ? t.connect.recruitTeam
      : activeTab === "casual"
        ? t.connect.postHangout
        : t.connect.postToConnect;

  return (
    <div className="space-y-5">
      {/* Editorial Folio Page Header */}
      <header className="flex flex-col gap-4 border-b border-slate-900/[0.08] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl leading-[1.15] font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA] sm:text-[28px]">
            {t.pages.connect.title}
          </h1>
          <p className="max-w-2xl text-sm leading-[1.6] font-normal text-slate-500 dark:text-[#85858B]">
            {t.pages.connect.subtitle}
          </p>
        </div>

        <button
          type="button"
          data-testid="connect-create-listing-btn"
          onClick={() =>
            openCreateModal("listing", {
              defaultListingMode:
                activeTab === "serious" ? "serious" : "casual",
            })
          }
          className="inline-flex h-10 w-fit shrink-0 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          <Plus className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{createButtonLabel}</span>
        </button>
      </header>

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
        onSearchChange={(q) => setSearchDraft(q)}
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
          className="flex flex-col items-center justify-center rounded-[16px] border border-red-500/25 bg-white p-8 text-center dark:bg-[#111114]"
        >
          <AlertCircle
            className="mb-3 size-7 text-red-600 dark:text-red-400"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.connect.loadErrorTitle}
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
            <span>{t.connect.retry}</span>
          </button>
        </section>
      ) : activeTab === "casual" || activeTab === "serious" ? (
        <div
          role="tabpanel"
          id={`connect-panel-${activeTab}`}
          aria-labelledby={`connect-tab-${activeTab}`}
        >
          {filteredListings.length === 0 ? (
          <EmptyState
            icon={Compass}
            title={t.connect.noListingsTitle}
            description={t.connect.noListingsDescription}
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
                  <span>{t.connect.clearFilters}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal("listing", { defaultListingMode: activeTab })
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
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
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                {filteredListings.length} {t.connect.resultsCount}
              </p>
            </div>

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
                    onOpenDetail={handleOpenListingDetail}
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
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#18181B]"
                >
                  {loadingMoreListings && (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      strokeWidth={1.5}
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
          )}
        </div>
      ) : activeTab === "people" ? (
        <div
          role="tabpanel"
          id="connect-panel-people"
          aria-labelledby="connect-tab-people"
        >
          {filteredPeers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t.connect.noPeopleTitle}
            description={t.connect.noPeopleDescription}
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
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                {filteredPeers.length} {t.connect.peopleCount}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredPeers.map((person) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  viewerInterests={viewerInterests}
                  isMessaging={messagingUserId === person.id}
                  onMessage={handleMessagePeerSync}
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
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-white/[0.18] dark:hover:bg-[#18181B]"
                >
                  {loadingMoreUsers && (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      strokeWidth={1.5}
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
          )}
        </div>
      ) : (
        /* Tab 4: My Posts & Requests */
        <div
          role="tabpanel"
          id="connect-panel-mine"
          aria-labelledby="connect-tab-mine"
          data-testid="connect-mine-panel"
          className="space-y-8"
        >
          {/* Section 1: Listings I Posted */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.connect.myListingsHeading}
              </h2>
              <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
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
                    className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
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
                    onOpenDetail={handleOpenListingDetail}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Section 2: My Join Requests */}
          <section className="space-y-3 border-t border-slate-900/[0.08] pt-6 dark:border-white/[0.08]">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.connect.myRequestsHeading}
              </h2>
              <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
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
                      className="flex flex-col justify-between gap-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-[#111114] sm:flex-row sm:items-center sm:p-5"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {target && (
                            <span
                              data-mode={target.mode}
                              className="inline-flex items-center gap-1.5 rounded-[6px] border border-slate-900/[0.08] bg-[#F6F8FB] px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200"
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  target.mode === "casual"
                                    ? "bg-[#0D9488] dark:bg-emerald-400"
                                    : "bg-[#17468C] dark:bg-zinc-400",
                                )}
                              />
                              <span>
                                {target.mode === "casual"
                                  ? t.modes.casual
                                  : t.modes.serious}
                              </span>
                            </span>
                          )}
                          <span
                            className={cn(
                              "rounded-[6px] border px-2 py-0.5 text-xs font-medium",
                              req.status === "pending"
                                ? "border-amber-600/20 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                                : req.status === "accepted"
                                  ? "border-emerald-600/20 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                                  : "border-slate-900/[0.08] bg-[#F4F6F9] text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]",
                            )}
                          >
                            {statusLabel}
                          </span>
                          {req.roleApplied && (
                            <span className="rounded-[6px] bg-[#F4F6F9] px-2 py-0.5 text-xs font-normal text-slate-600 dark:bg-[#18181B] dark:text-zinc-300">
                              {req.roleApplied}
                            </span>
                          )}
                        </div>

                        <h3 className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-base">
                          {target?.title ?? t.connect.noListingsTitle}
                        </h3>
                        <p
                          lang={getTextLang(req.message)}
                          className={cn(
                            THAI_SAFE_WRAP,
                            "line-clamp-2 text-xs font-normal text-slate-500 dark:text-[#85858B] sm:text-sm",
                          )}
                        >
                          “{req.message}”
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setUrlState({ listing: req.listingId })
                          }
                          className="inline-flex h-10 items-center rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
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
                            className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-amber-600/25 bg-amber-50 px-3.5 text-sm font-medium text-amber-900 transition-colors duration-150 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                          >
                            {withdrawingId === req.id && (
                              <LoaderCircle
                                className="size-4 animate-spin"
                                strokeWidth={1.5}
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

      {/* URL-Synced Listing Detail & Join Request Sheet (lazy-loaded on demand) */}
      {selectedListingId && (
        <ListingDetailSheet
          listingId={selectedListingId}
          initialListing={listingsById.get(selectedListingId) ?? null}
          myRequest={myRequestByListingId.get(selectedListingId) ?? null}
          refreshKey={detailRefreshKey}
          onClose={() => setUrlState({ listing: "" })}
          onRequestChanged={() => setDetailRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
