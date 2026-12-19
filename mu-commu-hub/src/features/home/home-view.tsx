"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { EVENT_CATEGORIES } from "@/lib/validation";
import { eventService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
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
import { EventDetailSheet } from "./components/event-detail-sheet";
import { EventFilters } from "./components/event-filters";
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
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [hostsById, setHostsById] = useState<Map<EntityId, UserProfile>>(
    () => new Map(),
  );
  const [goingEventIds, setGoingEventIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [eventsPage, setEventsPage] = useState(1);
  const [hasMoreEvents, setHasMoreEvents] = useState(false);
  const [loadingMoreEvents, setLoadingMoreEvents] = useState(false);
  const [busyEventIds, setBusyEventIds] = useState<Set<EntityId>>(
    () => new Set(),
  );
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [pastExpanded, setPastExpanded] = useState(false);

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
  const searchQuery = urlState.q;
  const goingOnly = urlState.mine === "1";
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

  const currentUserId = currentUser?.id ?? "u0";

  // Fetch events, user's active RSVPs, and host profiles strictly through Service Layer
  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    void (async () => {
      setLoadError(null);
      const [eventsRes, userEventsRes] = await Promise.all([
        eventService.listEvents({
          page: 1,
          pageSize: EVENTS_PAGE_SIZE,
          sortBy: "startAt_asc",
        }),
        eventService.listUserEvents(currentUserId, "going"),
      ]);
      if (cancelled) return;

      if (!eventsRes.success) {
        setLoadError(eventsRes.error.message);
        setLoading(false);
        return;
      }

      const loadedEvents = eventsRes.data.items;
      const goingIds = new Set(
        userEventsRes.success ? userEventsRes.data.map((e) => e.id) : [],
      );

      const hostIds = [...new Set(loadedEvents.map((e) => e.hostId))];
      const hostsRes =
        hostIds.length > 0 ? await userService.getByIds(hostIds) : null;
      if (cancelled) return;

      const hostMap = new Map<EntityId, UserProfile>(
        (hostsRes && hostsRes.success ? hostsRes.data : []).map((u) => [
          u.id,
          u,
        ]),
      );

      setEvents(loadedEvents);
      setEventsPage(1);
      setHasMoreEvents(eventsRes.data.hasMore);
      setGoingEventIds(goingIds);
      setHostsById(hostMap);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [authInitialized, currentUserId, dataRevision, retryCount]);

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

      setEvents((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...nextEvents.filter((e) => !seen.has(e.id))];
      });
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
    [t],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        section="home"
        title={t.pages.home.title}
        subtitle={t.pages.home.subtitle}
        actions={
          <button
            type="button"
            data-testid="home-create-event-btn"
            onClick={() =>
              openCreateModal("event", {
                defaultDate: selectedDate || null,
              })
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.actions.createEvent}</span>
          </button>
        }
      />

      {/* URL-Synced Dual-Mode & Category Filter Toolbar */}
      <EventFilters
        search={searchQuery}
        mode={modeFilter}
        category={categoryFilter}
        goingOnly={goingOnly}
        hasActiveFilters={hasActiveFilters}
        onSearchChange={(q) => setUrlState({ q })}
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
              className="flex flex-col items-center justify-center rounded-card border border-destructive/25 bg-surface-card p-8 text-center"
            >
              <AlertCircle
                className="mb-3 size-8 text-destructive"
                aria-hidden="true"
              />
              <h2 className="text-base font-bold text-ink">
                {t.home.loadErrorTitle}
              </h2>
              <p className="mt-1 max-w-md text-sm text-muted-ink">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setRetryCount((c) => c + 1);
                }}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id="selected-date-heading"
                    className="text-base font-bold tracking-tight text-ink sm:text-lg"
                  >
                    {t.home.eventsOnDateHeading}{" "}
                    <span className="text-brand-blue dark:text-[#FAFAFA]">
                      {formatFullDate(selectedDateObj, locale)}
                    </span>
                  </h2>
                  <span className="rounded-full bg-brand-blue-tint px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                    {eventsOnSelectedDate.length} {t.home.resultsCount}
                  </span>
                </div>

                {eventsOnSelectedDate.length > 0 ? (
                  <div className="space-y-3.5">
                    {eventsOnSelectedDate.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={(id) => setUrlState({ event: id })}
                        onToggleRsvp={(ev, status) => {
                          void handleToggleRsvp(ev, status);
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-start justify-between gap-4 rounded-[20px] border border-border-subtle bg-surface-card p-5 sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-ink">
                        {t.home.noEventsOnDateTitle}
                      </h3>
                      <p className="text-sm text-muted-ink">
                        {t.home.noEventsOnDateDescription}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal("event", { defaultDate: selectedDate })
                      }
                      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                    >
                      <CalendarPlus className="size-4" aria-hidden="true" />
                      <span>{t.home.createOnThisDay}</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Section 2: More Upcoming Events (prevents blank space) */}
              {moreUpcomingEvents.length > 0 && (
                <section
                  aria-labelledby="more-upcoming-heading"
                  className="space-y-3 border-t border-border-subtle pt-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      id="more-upcoming-heading"
                      className="text-base font-bold tracking-tight text-ink"
                    >
                      {t.home.moreUpcomingHeading}
                    </h2>
                    <span className="text-xs font-semibold tabular-nums text-muted-ink">
                      {moreUpcomingEvents.length} {t.home.resultsCount}
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {moreUpcomingEvents.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={(id) => setUrlState({ event: id })}
                        onToggleRsvp={(ev, status) => {
                          void handleToggleRsvp(ev, status);
                        }}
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
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>{t.home.clearFilters}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openCreateModal("event")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    <CalendarPlus className="size-4" aria-hidden="true" />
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
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      id="upcoming-events-heading"
                      className="text-base font-bold tracking-tight text-ink sm:text-lg"
                    >
                      {t.home.upcomingHeading}
                    </h2>
                    <span className="rounded-full bg-brand-blue-tint px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200">
                      {upcomingFiltered.length} {t.home.resultsCount}
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {upcomingFiltered.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        host={hostsById.get(event.hostId)}
                        isGoing={goingEventIds.has(event.id)}
                        isBusy={busyEventIds.has(event.id)}
                        onOpenDetail={(id) => setUrlState({ event: id })}
                        onToggleRsvp={(ev, status) => {
                          void handleToggleRsvp(ev, status);
                        }}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Subtle Collapsible Past Events Section */}
              {pastFiltered.length > 0 && (
                <section
                  aria-labelledby="past-events-heading"
                  className="space-y-3 border-t border-border-subtle pt-4"
                >
                  <button
                    type="button"
                    data-testid="toggle-past-events-btn"
                    aria-expanded={pastExpanded}
                    onClick={() => setPastExpanded((prev) => !prev)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-muted-ink transition-colors hover:border-brand-blue/35 hover:text-ink"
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
                      <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {pastExpanded && (
                    <div
                      data-testid="past-events-list"
                      className="space-y-3.5"
                    >
                      {pastFiltered.map((event) => (
                        <EventCard
                          key={event.id}
                          event={event}
                          host={hostsById.get(event.hostId)}
                          isGoing={goingEventIds.has(event.id)}
                          isBusy={busyEventIds.has(event.id)}
                          onOpenDetail={(id) => setUrlState({ event: id })}
                          onToggleRsvp={(ev, status) => {
                            void handleToggleRsvp(ev, status);
                          }}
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
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-subtle bg-surface-card px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint/40 disabled:opacity-60 dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
              >
                {loadingMoreEvents && (
                  <LoaderCircle
                    className="size-4 animate-spin"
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

      {/* URL-Synced Slide-Over Event Detail Sheet */}
      <EventDetailSheet
        eventId={selectedEventId}
        initialEvent={selectedEventObject}
        isGoing={selectedEventId ? goingEventIds.has(selectedEventId) : false}
        isRsvpBusy={selectedEventId ? busyEventIds.has(selectedEventId) : false}
        refreshKey={detailRefreshKey}
        onClose={() => setUrlState({ event: "" })}
        onToggleRsvp={handleToggleRsvp}
      />
    </div>
  );
}
