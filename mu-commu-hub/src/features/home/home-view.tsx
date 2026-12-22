"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { CardSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { EVENT_CATEGORIES } from "@/lib/validation";
import { eventService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeRequest,
  isCacheFresh,
  isCacheUsableForUser,
  useDataCacheStore,
} from "@/stores/data-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ActivityMode,
  CampusEvent,
  EntityId,
  EventCategory,
  EventParticipationStatus,
  UserProfile,
} from "@/types";
import { CampusCalendar } from "./components/campus-calendar";
import { EventCard } from "./components/event-card";
import { EventFilters } from "./components/event-filters";

const EventDetailSheet = dynamic(
  () =>
    import("./components/event-detail-sheet").then((m) => m.EventDetailSheet),
  { ssr: false },
);
import {
  formatFullDate,
  parseLocalDateKey,
  toLocalDateKey,
} from "./date-utils";

const HOME_URL_DEFAULTS = {
  q: "",
  mode: "all",
  category: "all",
  date: "",
  mine: "",
  event: "",
};

const VALID_CATEGORY_SET = new Set<string>(EVENT_CATEGORIES);
const EVENTS_PAGE_SIZE = 24;
const PAST_EVENTS_PREVIEW_SIZE = 12;

function getMonthBoundsIso(year: number, month: number): {
  startIso: string;
  endIso: string;
} {
  const start = new Date(year, month, 1, 0, 0, 0, 0);
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

function getUpcomingFloorIso(now: Date = new Date()): string {
  const startOfCurrentMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
    0,
    0,
    0,
    0,
  );
  return new Date(
    Math.min(
      now.getTime() - 24 * 60 * 60 * 1000,
      startOfCurrentMonth.getTime(),
    ),
  ).toISOString();
}

function mergeEventsById(
  base: readonly CampusEvent[],
  incoming: readonly CampusEvent[],
): CampusEvent[] {
  const map = new Map<EntityId, CampusEvent>();
  for (const ev of base) map.set(ev.id, ev);
  for (const ev of incoming) map.set(ev.id, ev);
  return Array.from(map.values()).sort(
    (a, b) => Date.parse(a.startAt) - Date.parse(b.startAt),
  );
}

function matchesSearch(event: CampusEvent, host: UserProfile | undefined, query: string): boolean {
  const needle = query.trim().normalize("NFC").toLocaleLowerCase();
  if (!needle) return true;
  const fields = [
    event.title,
    event.description,
    event.location,
    event.category,
    event.facultyScope,
    host?.displayName,
    host?.faculty,
  ];
  return fields.some(
    (val) => val && val.normalize("NFC").toLocaleLowerCase().includes(needle),
  );
}

export function HomeView() {
  const { t, locale } = useTranslation();
  const [urlState, setUrlState] = useUrlState(HOME_URL_DEFAULTS);

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  const currentUserId = currentUser?.id ?? "u0";

  const [initialCache] = useState(() => {
    const entry = useDataCacheStore.getState().home;
    return isCacheUsableForUser(entry, currentUserId) ? entry.data : null;
  });

  const [events, setEvents] = useState<CampusEvent[]>(
    () => initialCache?.events ?? [],
  );
  const [hostsById, setHostsById] = useState<Map<EntityId, UserProfile>>(
    () => new Map(initialCache?.hostsById ?? []),
  );
  const [goingEventIds, setGoingEventIds] = useState<Set<EntityId>>(
    () => new Set(initialCache?.goingEventIds ?? []),
  );
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [eventsPage, setEventsPage] = useState(1);
  const [hasMoreEvents, setHasMoreEvents] = useState(
    () => initialCache?.hasMoreEvents ?? false,
  );
  const [loadingMoreEvents, setLoadingMoreEvents] = useState(false);
  const [busyEventIds, setBusyEventIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [pastExpanded, setPastExpanded] = useState(false);
  const [searchDraft, setSearchDraft] = useState<string | null>(null);

  // Validated URL filter values
  const modeFilter: "all" | ActivityMode =
    urlState.mode === "casual" || urlState.mode === "serious"
      ? urlState.mode
      : "all";
  const categoryFilter: "all" | EventCategory = VALID_CATEGORY_SET.has(
    urlState.category,
  )
    ? (urlState.category as EventCategory)
    : "all";
  const searchQuery = searchDraft ?? urlState.q;
  const goingOnly = urlState.mine === "1";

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
  const selectedDateObj = urlState.date
    ? parseLocalDateKey(urlState.date)
    : null;
  const selectedDate = selectedDateObj ? urlState.date : "";
  const selectedEventId = urlState.event || null;

  // Calendar visible month (follows selectedDate automatically unless manually paged)
  const [manualMonth, setManualMonth] = useState<{
    forDate: string;
    year: number;
    month: number;
  } | null>(null);

  const fallbackNow = useMemo(() => new Date(), []);
  const viewYear =
    manualMonth && manualMonth.forDate === selectedDate
      ? manualMonth.year
      : selectedDateObj
        ? selectedDateObj.getFullYear()
        : fallbackNow.getFullYear();
  const viewMonth =
    manualMonth && manualMonth.forDate === selectedDate
      ? manualMonth.month
      : selectedDateObj
        ? selectedDateObj.getMonth()
        : fallbackNow.getMonth();

  // Fetch events, user's active RSVPs, and missing host profiles with SWR cache + in-flight deduplication
  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      const cacheStore = useDataCacheStore.getState();
      const cached = cacheStore.home;
      if (
        retryCount === 0 &&
        isCacheFresh(cached, currentUserId, dataRevision) &&
        cached
      ) {
        setEvents(cached.data.events);
        setHostsById(new Map(cached.data.hostsById));
        setGoingEventIds(new Set(cached.data.goingEventIds));
        setHasMoreEvents(cached.data.hasMoreEvents);
        setEventsPage(1);
        setLoading(false);
        return;
      }

      if (isCacheUsableForUser(cached, currentUserId)) {
        setEvents(cached.data.events);
        setHostsById(new Map(cached.data.hostsById));
        setGoingEventIds(new Set(cached.data.goingEventIds));
        setHasMoreEvents(cached.data.hasMoreEvents);
        setLoading(false);
      }

      setLoadError(null);
      const dedupeKey = `home:${currentUserId}:${dataRevision}:${retryCount}`;
      const result = await dedupeRequest(dedupeKey, async () => {
        const now = new Date();
        const nowIso = now.toISOString();
        const upcomingFloorIso = getUpcomingFloorIso(now);

        // Query upcoming + current-month events with a lower bound so Page 1 is
        // never starved by >24 historical past events, alongside a bounded recent-past slice.
        const [upcomingRes, recentPastRes, userEventsRes] = await Promise.all([
          eventService.listEvents({
            page: 1,
            pageSize: EVENTS_PAGE_SIZE,
            sortBy: "startAt_asc",
            startFrom: upcomingFloorIso,
          }),
          eventService.listEvents({
            page: 1,
            pageSize: PAST_EVENTS_PREVIEW_SIZE,
            sortBy: "startAt_desc",
            startTo: nowIso,
          }),
          eventService.listUserEvents(currentUserId, "going"),
        ]);

        if (!upcomingRes.success) {
          return { error: upcomingRes.error.message } as const;
        }

        const loadedEvents = mergeEventsById(
          upcomingRes.data.items,
          recentPastRes.success ? recentPastRes.data.items : [],
        );
        const goingIds = userEventsRes.success
          ? userEventsRes.data.map((e) => e.id)
          : [];

        // Reuse cached user profiles where available and only fetch missing host IDs
        const sharedUsers = useDataCacheStore.getState().usersById;
        const uniqueHostIds = [...new Set(loadedEvents.map((e) => e.hostId))];
        const missingHostIds = uniqueHostIds.filter((id) => !sharedUsers[id]);
        const hostsRes =
          missingHostIds.length > 0
            ? await userService.getByIds(missingHostIds)
            : null;

        const hostEntries: Array<[EntityId, UserProfile]> = [];
        for (const id of uniqueHostIds) {
          const cachedUser = sharedUsers[id];
          if (cachedUser) hostEntries.push([id, cachedUser]);
        }
        if (hostsRes && hostsRes.success) {
          for (const u of hostsRes.data) {
            hostEntries.push([u.id, u]);
          }
        }

        const snapshot = {
          events: loadedEvents,
          hostsById: hostEntries,
          goingEventIds: goingIds,
          hasMoreEvents: upcomingRes.data.hasMore,
        };
        useDataCacheStore
          .getState()
          .setHome(snapshot, currentUserId, dataRevision);

        return { snapshot } as const;
      });

      if (cancelled) return;

      if (result.error !== undefined) {
        setLoadError(result.error);
        setLoading(false);
        return;
      }

      setEvents(result.snapshot.events);
      setEventsPage(1);
      setHasMoreEvents(result.snapshot.hasMoreEvents);
      setGoingEventIds(new Set(result.snapshot.goingEventIds));
      setHostsById(new Map(result.snapshot.hostsById));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, retryCount]);

  // Fetch events for any newly paged calendar month so dots & date agenda stay complete
  useEffect(() => {
    if (!authInitialized) return;
    const isInitialMonth =
      viewYear === fallbackNow.getFullYear() &&
      viewMonth === fallbackNow.getMonth();
    if (isInitialMonth) return;

    let cancelled = false;
    const { startIso, endIso } = getMonthBoundsIso(viewYear, viewMonth);

    void (async () => {
      const monthRes = await dedupeRequest(
        `home-month:${currentUserId}:${viewYear}-${viewMonth}:${dataRevision}`,
        () =>
          eventService.listEvents({
            page: 1,
            pageSize: 50,
            sortBy: "startAt_asc",
            startFrom: startIso,
            startTo: endIso,
          }),
      );
      if (cancelled || !monthRes.success || monthRes.data.items.length === 0) {
        return;
      }

      const monthEvents = monthRes.data.items;
      setEvents((prev) => mergeEventsById(prev, monthEvents));

      const sharedUsers = useDataCacheStore.getState().usersById;
      const missingHostIds = [
        ...new Set(monthEvents.map((e) => e.hostId)),
      ].filter((id) => !sharedUsers[id]);
      if (missingHostIds.length > 0) {
        const hostsRes = await userService.getByIds(missingHostIds);
        if (!cancelled && hostsRes.success && hostsRes.data.length > 0) {
          setHostsById((prev) => {
            const next = new Map(prev);
            for (const u of hostsRes.data) next.set(u.id, u);
            return next;
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, fallbackNow, viewYear, viewMonth]);

  // Filter events for the Calendar dots & list (everything except selectedDate)
  const baseFilteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (modeFilter !== "all" && event.mode !== modeFilter) return false;
      if (categoryFilter !== "all" && event.category !== categoryFilter) {
        return false;
      }
      if (goingOnly && !goingEventIds.has(event.id)) return false;
      if (!matchesSearch(event, hostsById.get(event.hostId), searchQuery)) {
        return false;
      }
      return true;
    });
  }, [
    events,
    modeFilter,
    categoryFilter,
    goingOnly,
    goingEventIds,
    hostsById,
    searchQuery,
  ]);

  const upcomingFiltered = useMemo(
    () =>
      baseFilteredEvents.filter(
        (ev) => ev.status !== "ended" && ev.status !== "cancelled",
      ),
    [baseFilteredEvents],
  );

  const pastFiltered = useMemo(
    () =>
      baseFilteredEvents
        .filter((ev) => ev.status === "ended" || ev.status === "cancelled")
        .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)),
    [baseFilteredEvents],
  );

  const eventsOnSelectedDate = useMemo(() => {
    if (!selectedDate) return [];
    return baseFilteredEvents.filter(
      (ev) => toLocalDateKey(ev.startAt) === selectedDate,
    );
  }, [baseFilteredEvents, selectedDate]);

  const moreUpcomingEvents = useMemo(() => {
    if (!selectedDate) return [];
    return upcomingFiltered.filter(
      (ev) => toLocalDateKey(ev.startAt) !== selectedDate,
    );
  }, [upcomingFiltered, selectedDate]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      modeFilter !== "all" ||
      categoryFilter !== "all" ||
      goingOnly ||
      selectedDate,
  );

  const selectedEventObject = useMemo(
    () =>
      selectedEventId
        ? (events.find((e) => e.id === selectedEventId) ?? null)
        : null,
    [events, selectedEventId],
  );

  const handleClearFilters = useCallback(() => {
    setSearchDraft(null);
    setUrlState({
      q: "",
      mode: "all",
      category: "all",
      date: "",
      mine: "",
    });
  }, [setUrlState]);

  const handleLoadMoreEvents = useCallback(async () => {
    if (loadingMoreEvents || !hasMoreEvents) return;
    setLoadingMoreEvents(true);
    try {
      const nextPage = eventsPage + 1;
      const res = await eventService.listEvents({
        page: nextPage,
        pageSize: EVENTS_PAGE_SIZE,
        sortBy: "startAt_asc",
        startFrom: getUpcomingFloorIso(),
      });
      if (!res.success) return;

      const nextEvents = res.data.items;
      const missingHostIds = [
        ...new Set(
          nextEvents
            .map((ev) => ev.hostId)
            .filter((id) => !hostsById.has(id)),
        ),
      ];
      if (missingHostIds.length > 0) {
        const hostsRes = await userService.getByIds(missingHostIds);
        if (hostsRes.success) {
          setHostsById((prev) => {
            const next = new Map(prev);
            hostsRes.data.forEach((u) => next.set(u.id, u));
            return next;
          });
        }
      }

      setEvents((prev) => mergeEventsById(prev, nextEvents));
      setEventsPage(nextPage);
      setHasMoreEvents(res.data.hasMore);
    } finally {
      setLoadingMoreEvents(false);
    }
  }, [eventsPage, hasMoreEvents, hostsById, loadingMoreEvents]);

  const handleToggleRsvp = useCallback(
    async (event: CampusEvent, nextStatus: EventParticipationStatus) => {
      setBusyEventIds((prev) => {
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

        // Refresh updated event record so count stays strictly synced with IndexedDB
        const updatedRes = await eventService.getEventById(event.id);
        if (updatedRes.success && updatedRes.data) {
          const freshEvent = updatedRes.data;
          setEvents((prev) =>
            prev.map((item) => (item.id === freshEvent.id ? freshEvent : item)),
          );
        }

        setGoingEventIds((prev) => {
          const next = new Set(prev);
          if (nextStatus === "going") {
            next.add(event.id);
          } else {
            next.delete(event.id);
          }
          return next;
        });

        setDetailRefreshKey((k) => k + 1);
        bumpDataRevision();
        toast.success(
          nextStatus === "going"
            ? t.events.rsvpJoinedToast
            : t.events.rsvpCancelledToast,
        );
      } finally {
        setBusyEventIds((prev) => {
          const next = new Set(prev);
          next.delete(event.id);
          return next;
        });
      }
    },
    [bumpDataRevision, t],
  );

  const handleOpenEventDetail = useCallback(
    (id: EntityId) => {
      setUrlState({ event: id });
    },
    [setUrlState],
  );

  const handleEventCardRsvp = useCallback(
    (ev: CampusEvent, status: EventParticipationStatus) => {
      void handleToggleRsvp(ev, status);
    },
    [handleToggleRsvp],
  );

  return (
    <div className="space-y-5">
      {/* Editorial Folio Page Header */}
      <header className="flex flex-col gap-4 border-b border-slate-900/[0.08] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl leading-[1.15] font-medium tracking-[-0.015em] text-slate-900 dark:text-[#FAFAFA] sm:text-[28px]">
            {t.pages.home.title}
          </h1>
          <p className="max-w-2xl text-sm leading-[1.6] font-normal text-slate-500 dark:text-[#85858B]">
            {t.pages.home.subtitle}
          </p>
        </div>

        <button
          type="button"
          data-testid="home-create-event-btn"
          onClick={() =>
            openCreateModal("event", {
              defaultDate: selectedDate || null,
            })
          }
          className="inline-flex h-10 w-fit shrink-0 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          <CalendarPlus
            className="size-4 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{t.createEvent.modalTitle}</span>
        </button>
      </header>

      {/* URL-Synced Dual-Mode & Category Filter Toolbar */}
      <EventFilters
        search={searchQuery}
        mode={modeFilter}
        category={categoryFilter}
        goingOnly={goingOnly}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={(q) => setSearchDraft(q)}
        onModeChange={(mode) => setUrlState({ mode })}
        onCategoryChange={(category) => setUrlState({ category })}
        onGoingOnlyToggle={() =>
          setUrlState({ mine: goingOnly ? "" : "1" })
        }
        onClearFilters={handleClearFilters}
      />

      {/* Responsive Split: Sticky Calendar Left (5 cols) + Upcoming Events Right (7 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:sticky lg:top-20 lg:col-span-5">
          <CampusCalendar
            events={baseFilteredEvents}
            goingEventIds={goingEventIds}
            selectedDate={selectedDate}
            onSelectDate={(date) => setUrlState({ date })}
            viewYear={viewYear}
            viewMonth={viewMonth}
            onChangeMonth={(year, month) =>
              setManualMonth({ forDate: selectedDate, year, month })
            }
            onJumpToday={() => {
              const now = new Date();
              setManualMonth({
                forDate: "",
                year: now.getFullYear(),
                month: now.getMonth(),
              });
              setUrlState({ date: "" });
            }}
          />
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-7">
          {loading ? (
            <div className="space-y-4">
              <CardSkeleton hasMedia lines={2} />
              <CardSkeleton hasMedia lines={2} />
              <CardSkeleton hasMedia lines={2} />
            </div>
          ) : loadError ? (
            <section
              role="alert"
              className="flex flex-col items-center justify-center rounded-[16px] border border-destructive/25 bg-white p-8 text-center dark:bg-[#111114]"
            >
              <AlertCircle
                className="mb-3 size-6 text-destructive"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <h2 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.home.loadErrorTitle}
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
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                <RotateCcw
                  className="size-4"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.home.retry}</span>
              </button>
            </section>
          ) : selectedDate && selectedDateObj ? (
            <>
              {/* Section 1: Events on Selected Date */}
              <section
                aria-labelledby="selected-date-heading"
                data-testid="selected-date-section"
                className="space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    id="selected-date-heading"
                    className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]"
                  >
                    {t.home.eventsOnDateHeading}{" "}
                    <span className="text-[#17468C] dark:text-[#FAFAFA]">
                      {formatFullDate(selectedDateObj, locale)}
                    </span>
                  </h2>
                  <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                    {eventsOnSelectedDate.length} {t.home.resultsCount}
                  </span>
                </div>

                {eventsOnSelectedDate.length > 0 ? (
                  <div className="space-y-4">
                    {eventsOnSelectedDate.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={handleOpenEventDetail}
                        onToggleRsvp={handleEventCardRsvp}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-start justify-between gap-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                        {t.home.noEventsOnDateTitle}
                      </h3>
                      <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                        {t.home.noEventsOnDateDescription}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal("event", { defaultDate: selectedDate })
                      }
                      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      <CalendarPlus
                        className="size-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.home.createOnThisDay}</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Section 2: More Upcoming Events */}
              {moreUpcomingEvents.length > 0 && (
                <section
                  aria-labelledby="more-upcoming-heading"
                  className="space-y-3 border-t border-slate-900/[0.08] pt-5 dark:border-white/[0.08]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      id="more-upcoming-heading"
                      className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]"
                    >
                      {t.home.moreUpcomingHeading}
                    </h2>
                    <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                      {moreUpcomingEvents.length} {t.home.resultsCount}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {moreUpcomingEvents.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={handleOpenEventDetail}
                        onToggleRsvp={handleEventCardRsvp}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : upcomingFiltered.length === 0 && pastFiltered.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={t.home.noMatchingTitle}
              description={t.home.noMatchingDescription}
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    <RotateCcw
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.home.clearFilters}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openCreateModal("event")}
                    className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    <CalendarPlus
                      className="size-4"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.actions.createEvent}</span>
                  </button>
                )
              }
            />
          ) : (
            <>
              {/* Upcoming Events List */}
              {upcomingFiltered.length > 0 && (
                <section
                  aria-labelledby="upcoming-events-heading"
                  data-testid="upcoming-events-section"
                  className="space-y-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      id="upcoming-events-heading"
                      className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]"
                    >
                      {t.home.upcomingHeading}
                    </h2>
                    <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                      {upcomingFiltered.length} {t.home.resultsCount}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {upcomingFiltered.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={handleOpenEventDetail}
                        onToggleRsvp={handleEventCardRsvp}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Subtle Collapsible Past Events Section */}
              {pastFiltered.length > 0 && (
                <section
                  aria-labelledby="past-events-heading"
                  className="space-y-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]"
                >
                  <button
                    type="button"
                    data-testid="toggle-past-events-btn"
                    aria-expanded={pastExpanded}
                    onClick={() => setPastExpanded((prev) => !prev)}
                    className="flex h-11 w-full items-center justify-between gap-2 rounded-[10px] border border-slate-900/[0.08] bg-white px-4 text-sm font-medium text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
                  >
                    <span id="past-events-heading">
                      {pastExpanded
                        ? t.home.hidePastEvents
                        : t.home.showPastEvents}{" "}
                      (
                      <span className="tabular-nums">{pastFiltered.length}</span>
                      )
                    </span>
                    {pastExpanded ? (
                      <ChevronUp
                        className="size-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronDown
                        className="size-4 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {pastExpanded && (
                    <div
                      data-testid="past-events-list"
                      className="space-y-4"
                    >
                      {pastFiltered.map((event) => (
                        <EventCard
                          key={event.id}
                          event={event}
                          host={hostsById.get(event.hostId)}
                          isGoing={goingEventIds.has(event.id)}
                          isBusy={busyEventIds.has(event.id)}
                          onOpenDetail={handleOpenEventDetail}
                          onToggleRsvp={handleEventCardRsvp}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          {hasMoreEvents && !loading && !loadError && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                data-testid="home-load-more-btn"
                disabled={loadingMoreEvents}
                onClick={() => {
                  void handleLoadMoreEvents();
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-white px-5 text-sm font-medium text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[background-color,border-color,transform] duration-150 hover:border-slate-900/20 hover:bg-[#F4F6F9] active:scale-[0.98] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:shadow-none dark:hover:border-white/20 dark:hover:bg-[#222226]"
              >
                {loadingMoreEvents && (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span>
                  {loadingMoreEvents ? t.common.loadingMore : t.common.loadMore}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* URL-Synced Slide-Over Event Detail Sheet (lazy-loaded on demand) */}
      {selectedEventId && (
        <EventDetailSheet
          eventId={selectedEventId}
          initialEvent={selectedEventObject}
          isGoing={goingEventIds.has(selectedEventId)}
          isRsvpBusy={busyEventIds.has(selectedEventId)}
          refreshKey={detailRefreshKey}
          onClose={() => setUrlState({ event: "" })}
          onToggleRsvp={handleToggleRsvp}
        />
      )}
    </div>
  );
}
