"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  CalendarDays,
  CalendarPlus,
  Compass,
  Globe,
  LoaderCircle,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  Search,
  Sun,
  Users,
  X,
} from "lucide-react";
import { ModeBadge } from "@/components/shared/mode-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTheme } from "@/hooks/use-theme";
import { useTranslation } from "@/hooks/use-translation";
import {
  adminService,
  communityService,
  connectService,
  eventService,
  userService,
} from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type {
  CampusEvent,
  Community,
  ConnectListing,
  Locale,
  UserProfile,
} from "@/types";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatCompactEventDate(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function SearchPersonAvatar({ user }: { user: UserProfile }) {
  const src = useMediaUrl(user.avatarUrl);
  return (
    <Avatar className="size-8 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
      {src && <AvatarImage src={src} alt={user.displayName} />}
      <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
        {getInitials(user.displayName)}
      </AvatarFallback>
    </Avatar>
  );
}

interface SearchResultsState {
  events: CampusEvent[];
  communities: Community[];
  listings: ConnectListing[];
  people: UserProfile[];
}

const EMPTY_RESULTS: SearchResultsState = {
  events: [],
  communities: [],
  listings: [],
  people: [],
};

const ITEM_CLASS =
  "flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-[8px] px-3 py-2 text-sm font-normal text-slate-800 transition-colors duration-150 aria-selected:bg-[#F4F6F9] aria-selected:text-slate-900 data-[selected=true]:bg-[#F4F6F9] data-[selected=true]:text-slate-900 dark:text-zinc-200 dark:aria-selected:bg-[#18181B] dark:aria-selected:text-[#FAFAFA] dark:data-[selected=true]:bg-[#18181B] dark:data-[selected=true]:text-[#FAFAFA]";

const GROUP_CLASS =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-slate-500 dark:[&_[cmdk-group-heading]]:text-[#85858B]";

function GlobalSearchPaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { t, locale, toggleLocale } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedValue, setSelectedValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [highlightEvents, setHighlightEvents] = useState<CampusEvent[]>([]);
  const [highlightCommunities, setHighlightCommunities] = useState<Community[]>(
    [],
  );
  const [results, setResults] = useState<SearchResultsState>(EMPTY_RESULTS);
  const lastLoggedQueryRef = useRef<string>("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 100);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      if (!debouncedQuery) {
        const [evRes, commRes] = await Promise.all([
          eventService.listEvents({
            status: "upcoming",
            sortBy: "startAt_asc",
            pageSize: 3,
          }),
          communityService.listCommunities({
            sortBy: "popular",
            pageSize: 3,
          }),
        ]);
        if (cancelled) return;
        setHighlightEvents(evRes.success ? evRes.data.items : []);
        setHighlightCommunities(commRes.success ? commRes.data.items : []);
        setResults(EMPTY_RESULTS);
        setLoading(false);
        return;
      }

      const [evRes, commRes, listRes, userRes] = await Promise.all([
        eventService.listEvents({ search: debouncedQuery, pageSize: 4 }),
        communityService.listCommunities({
          search: debouncedQuery,
          pageSize: 4,
        }),
        connectService.listListings({ search: debouncedQuery, pageSize: 4 }),
        userService.searchUsers({ query: debouncedQuery, pageSize: 4 }),
      ]);
      if (cancelled) return;

      const nextResults: SearchResultsState = {
        events: evRes.success ? evRes.data.items : [],
        communities: commRes.success ? commRes.data.items : [],
        listings: listRes.success ? listRes.data.items : [],
        people: userRes.success ? userRes.data.items : [],
      };
      setResults(nextResults);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (trimmed.length < 2 || loading) return;
    const normalized = trimmed.toLocaleLowerCase();
    if (lastLoggedQueryRef.current === normalized) return;

    const hitCount =
      results.events.length +
      results.communities.length +
      results.listings.length +
      results.people.length;

    const timer = window.setTimeout(() => {
      lastLoggedQueryRef.current = normalized;
      void adminService
        .recordLog({
          category: "search",
          action: "search.query",
          severity: "info",
          targetType: "route",
          targetId: "global_search",
          targetLabel: trimmed,
          metadata: {
            query: trimmed,
            resultCount: hitCount,
          },
        })
        .catch(() => {});
    }, 550);

    return () => window.clearTimeout(timer);
  }, [debouncedQuery, loading, results]);

  const navigateAndClose = (href: string) => {
    const trimmed = debouncedQuery.trim();
    const normalized = trimmed.toLocaleLowerCase();
    if (trimmed.length >= 2 && lastLoggedQueryRef.current !== normalized) {
      lastLoggedQueryRef.current = normalized;
      const hitCount =
        results.events.length +
        results.communities.length +
        results.listings.length +
        results.people.length;
      void adminService
        .recordLog({
          category: "search",
          action: "search.query",
          severity: "info",
          targetType: "route",
          targetId: href,
          targetLabel: trimmed,
          metadata: {
            query: trimmed,
            resultCount: hitCount,
            selectedHref: href,
          },
        })
        .catch(() => {});
    }
    onClose();
    router.push(href);
  };

  const hasQuery = debouncedQuery.length > 0;
  const totalSearchHits =
    results.events.length +
    results.communities.length +
    results.listings.length +
    results.people.length;

  const renderedItemValues = useMemo(() => {
    if (!hasQuery) {
      return [
        "action-create-event",
        "action-create-post",
        "action-create-listing",
        "action-switch-language",
        "action-switch-theme",
        "action-open-messages",
        ...highlightEvents.map((ev) => `highlight-event-${ev.id}`),
        ...highlightCommunities.map((comm) => `highlight-comm-${comm.slug}`),
      ];
    }
    if (loading) return [];
    return [
      ...results.events.map((ev) => `event-${ev.id}`),
      ...results.communities.map((comm) => `community-${comm.slug}`),
      ...results.listings.map((listing) => `listing-${listing.id}`),
      ...results.people.map((person) => `person-${person.username}`),
    ];
  }, [hasQuery, loading, highlightEvents, highlightCommunities, results]);

  const activeCommandValue = renderedItemValues.includes(selectedValue)
    ? selectedValue
    : (renderedItemValues[0] ?? "");

  return (
    <Command
      value={activeCommandValue}
      onValueChange={setSelectedValue}
      shouldFilter={false}
      loop
      label={t.searchPalette.title}
      className="flex max-h-[80dvh] flex-col overflow-hidden bg-white dark:bg-[#111114]"
    >
      {/* Top Search Bar */}
      <div className="flex shrink-0 items-center gap-3 border-b border-slate-900/[0.08] px-4 py-2 dark:border-white/[0.08]">
        <Search
          className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <Command.Input
          autoFocus
          value={query}
          onValueChange={(next) => {
            setQuery(next);
            if (next.trim() !== debouncedQuery) {
              setLoading(true);
            }
          }}
          data-testid="search-palette-input"
          placeholder={t.searchPalette.placeholder}
          aria-label={t.searchPalette.placeholder}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#FAFAFA] dark:placeholder:text-[#85858B]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t.actions.close}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-slate-500 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
          >
            <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={t.actions.close}
          className="inline-flex h-8 shrink-0 items-center justify-center rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 text-xs font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B] dark:hover:text-[#FAFAFA]"
        >
          Esc
        </button>
      </div>

      {/* Scrollable Results List */}
      <Command.List
        data-testid="search-palette-list"
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3"
      >
        {loading && hasQuery && (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-[#85858B]">
            <LoaderCircle
              className="size-4 animate-spin"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{t.searchPalette.loading}</span>
          </div>
        )}

        {/* Empty Query: Quick Actions + Highlights */}
        {!hasQuery && (
          <>
            <Command.Group
              heading={t.searchPalette.groupQuickActions}
              className={GROUP_CLASS}
            >
              <Command.Item
                value="action-create-event"
                data-testid="search-action-create-event"
                onSelect={() => {
                  onClose();
                  openCreateModal("event");
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <CalendarPlus
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate font-normal">
                    {t.searchPalette.actionCreateEvent}
                  </span>
                </span>
              </Command.Item>

              <Command.Item
                value="action-create-post"
                data-testid="search-action-create-post"
                onSelect={() => {
                  onClose();
                  openCreateModal("post");
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <MessageSquarePlus
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate font-normal">
                    {t.searchPalette.actionCreatePost}
                  </span>
                </span>
              </Command.Item>

              <Command.Item
                value="action-create-listing"
                data-testid="search-action-create-listing"
                onSelect={() => {
                  onClose();
                  openCreateModal("listing");
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Compass
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate font-normal">
                    {t.searchPalette.actionCreateListing}
                  </span>
                </span>
              </Command.Item>

              <Command.Item
                value="action-switch-language"
                data-testid="search-action-switch-language"
                onSelect={() => {
                  toggleLocale();
                  onClose();
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Globe
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate font-normal">
                    {t.searchPalette.actionSwitchLanguage}
                  </span>
                </span>
                <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]">
                  {locale.toUpperCase()}
                </span>
              </Command.Item>

              <Command.Item
                value="action-switch-theme"
                data-testid="search-action-switch-theme"
                onSelect={() => {
                  toggleTheme();
                  onClose();
                }}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  {resolvedTheme === "dark" ? (
                    <Sun
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <Moon
                      className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate font-normal">
                    {t.searchPalette.actionSwitchTheme}
                  </span>
                </span>
                <span className="rounded-[6px] border border-slate-900/[0.08] bg-[#F4F6F9] px-2 py-0.5 text-xs font-medium text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B]">
                  {resolvedTheme === "dark" ? t.theme.dark : t.theme.light}
                </span>
              </Command.Item>

              <Command.Item
                value="action-open-messages"
                data-testid="search-action-open-messages"
                onSelect={() => navigateAndClose("/messages")}
                className={ITEM_CLASS}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <MessageCircle
                    className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="truncate font-normal">
                    {t.searchPalette.actionOpenMessages}
                  </span>
                </span>
              </Command.Item>
            </Command.Group>

            {highlightEvents.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupHighlightsEvents}
                className={GROUP_CLASS}
              >
                {highlightEvents.map((ev) => (
                  <Command.Item
                    key={ev.id}
                    value={`highlight-event-${ev.id}`}
                    data-testid={`search-highlight-event-${ev.id}`}
                    onSelect={() =>
                      navigateAndClose(`/home?event=${encodeURIComponent(ev.id)}`)
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <CalendarDays
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{ev.title}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-xs tabular-nums text-slate-500 dark:text-[#85858B] sm:inline">
                        {formatCompactEventDate(ev.startAt, locale)}
                      </span>
                      <ModeBadge mode={ev.mode} size="sm" />
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {highlightCommunities.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupHighlightsCommunities}
                className={GROUP_CLASS}
              >
                {highlightCommunities.map((comm) => (
                  <Command.Item
                    key={comm.id}
                    value={`highlight-comm-${comm.slug}`}
                    data-testid={`search-highlight-community-${comm.slug}`}
                    onSelect={() =>
                      navigateAndClose(
                        `/communities/${encodeURIComponent(comm.slug)}`,
                      )
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Users
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{comm.name}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-[#85858B]">
                      {comm.memberCount} {t.communities.membersUnit}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </>
        )}

        {/* Active Search Results Grouped Across 4 Domains */}
        {hasQuery && !loading && totalSearchHits === 0 && (
          <div
            data-testid="search-palette-empty"
            className="flex flex-col items-center justify-center px-4 py-10 text-center"
          >
            <Search
              className="mb-3 size-6 text-slate-400 dark:text-[#85858B]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
              {t.searchPalette.emptyTitle}
            </p>
            <p className="mt-1 max-w-xs text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {t.searchPalette.emptyDescription}
            </p>
          </div>
        )}

        {hasQuery && !loading && totalSearchHits > 0 && (
          <>
            {results.events.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupEvents}
                className={GROUP_CLASS}
              >
                {results.events.map((ev) => (
                  <Command.Item
                    key={ev.id}
                    value={`event-${ev.id}`}
                    data-testid={`search-result-event-${ev.id}`}
                    onSelect={() =>
                      navigateAndClose(`/home?event=${encodeURIComponent(ev.id)}`)
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <CalendarDays
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {ev.title}
                        </span>
                        <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                          {formatCompactEventDate(ev.startAt, locale)} ·{" "}
                          {ev.location}
                        </span>
                      </span>
                    </span>
                    <ModeBadge mode={ev.mode} size="sm" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results.communities.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupCommunities}
                className={GROUP_CLASS}
              >
                {results.communities.map((comm) => (
                  <Command.Item
                    key={comm.id}
                    value={`community-${comm.slug}`}
                    data-testid={`search-result-community-${comm.slug}`}
                    onSelect={() =>
                      navigateAndClose(
                        `/communities/${encodeURIComponent(comm.slug)}`,
                      )
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Users
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {comm.name}
                        </span>
                        <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                          {t.communities.categories[comm.category]}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-[#85858B]">
                      {comm.memberCount} {t.communities.membersUnit}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results.listings.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupConnect}
                className={GROUP_CLASS}
              >
                {results.listings.map((listing) => (
                  <Command.Item
                    key={listing.id}
                    value={`listing-${listing.id}`}
                    data-testid={`search-result-listing-${listing.id}`}
                    onSelect={() =>
                      navigateAndClose(
                        `/connect?listing=${encodeURIComponent(listing.id)}`,
                      )
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Compass
                        className="size-4 shrink-0 text-slate-500 dark:text-[#85858B]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {listing.title}
                        </span>
                        <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                          {t.connect.categories[listing.category]} ·{" "}
                          {listing.status === "open"
                            ? t.connect.statusOpen
                            : listing.status === "full"
                              ? t.connect.statusFull
                              : t.connect.statusClosed}
                        </span>
                      </span>
                    </span>
                    <ModeBadge mode={listing.mode} size="sm" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results.people.length > 0 && (
              <Command.Group
                heading={t.searchPalette.groupPeople}
                className={GROUP_CLASS}
              >
                {results.people.map((person) => (
                  <Command.Item
                    key={person.id}
                    value={`person-${person.username}`}
                    data-testid={`search-result-person-${person.username}`}
                    onSelect={() =>
                      navigateAndClose(
                        `/profile/${encodeURIComponent(person.username)}`,
                      )
                    }
                    className={ITEM_CLASS}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <SearchPersonAvatar user={person} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {person.displayName}
                        </span>
                        <span className="block truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                          @{person.username} · {person.faculty} ·{" "}
                          {t.common.yearPrefix} {person.year}
                        </span>
                      </span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </>
        )}
      </Command.List>

      {/* Keyboard Hints Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.08] bg-[#F4F6F9]/60 px-4 py-2 text-xs text-slate-500 dark:border-white/[0.08] dark:bg-[#18181B]/60 dark:text-[#85858B]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[6px] border border-slate-900/[0.08] bg-white px-1.5 py-0.5 font-sans text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300">
              ↑↓
            </kbd>
            {t.searchPalette.hintNavigate}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[6px] border border-slate-900/[0.08] bg-white px-1.5 py-0.5 font-sans text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300">
              ↵
            </kbd>
            {t.searchPalette.hintOpen}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded-[6px] border border-slate-900/[0.08] bg-white px-1.5 py-0.5 font-sans text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#111114] dark:text-zinc-300">
              Esc
            </kbd>
            {t.searchPalette.hintClose}
          </span>
        </div>
        <span className="font-medium text-slate-700 dark:text-zinc-300">
          MU Connect
        </span>
      </div>
    </Command>
  );
}

export function GlobalSearchPalette() {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.searchPaletteOpen);
  const setOpen = useUiStore((s) => s.setSearchPaletteOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        data-testid="search-palette"
        className="w-[calc(100%-1.5rem)] max-w-xl gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 shadow-[0_12px_32px_rgba(15,23,42,0.12)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:max-w-xl"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t.searchPalette.title}</DialogTitle>
          <DialogDescription>{t.searchPalette.placeholder}</DialogDescription>
        </DialogHeader>

        {open && <GlobalSearchPaletteBody onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
