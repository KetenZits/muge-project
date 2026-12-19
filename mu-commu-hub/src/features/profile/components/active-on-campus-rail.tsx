"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Compass,
  Sparkles,
  Users,
} from "lucide-react";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { CampusEvent, ConnectListing, Locale } from "@/types";
import type { ProfileTab } from "./profile-header";

export interface ActiveOnCampusRailProps {
  events: readonly CampusEvent[];
  listings: readonly ConnectListing[];
  variant?: "sidebar" | "compact";
  maxItems?: number;
  onSelectTab?: (tab: ProfileTab) => void;
  onItemNavigate?: () => void;
}

type CampusRailItem =
  | {
      kind: "event";
      id: string;
      href: string;
      title: string;
      subtitle: string;
      coverUrl?: string | null;
      badge: string;
      tone: "blue";
    }
  | {
      kind: "listing";
      id: string;
      href: string;
      title: string;
      subtitle: string;
      badge: string;
      tone: "casual" | "serious";
    };

function formatCompactEventDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function EventThumb({
  coverUrl,
  alt,
}: {
  coverUrl?: string | null;
  alt: string;
}) {
  const resolved = useMediaUrl(coverUrl);
  if (resolved) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="size-12 shrink-0 rounded-[6px] border border-[#E5EBF2] object-cover dark:border-white/[0.08]"
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-[6px] bg-brand-blue-tint text-brand-blue dark:text-zinc-200"
    >
      <CalendarDays className="size-5" />
    </div>
  );
}

/**
 * Compact "Active on Campus" sidebar / mobile carousel / lightbox rail
 * surfacing the student's upcoming Events and open Connect Listings.
 */
export function ActiveOnCampusRail({
  events,
  listings,
  variant = "sidebar",
  maxItems = 4,
  onSelectTab,
  onItemNavigate,
}: ActiveOnCampusRailProps) {
  const { t, locale } = useTranslation();

  const openListings = listings.filter((l) => l.status === "open");
  const displayListings = openListings.length > 0 ? openListings : listings;

  const combined: CampusRailItem[] = [];
  const maxEvents = displayListings.length > 0 ? Math.ceil(maxItems / 2) : maxItems;
  const maxListings = maxItems - Math.min(events.length, maxEvents);

  for (const ev of events.slice(0, maxEvents)) {
    const dateLabel = formatCompactEventDate(ev.startAt, locale);
    const subtitleParts = [
      dateLabel,
      ev.location,
    ].filter(Boolean);
    combined.push({
      kind: "event",
      id: `event-${ev.id}`,
      href: `/home?event=${encodeURIComponent(ev.id)}`,
      title: ev.title,
      subtitle: subtitleParts.join(" · "),
      coverUrl: ev.coverImageUrl,
      badge: t.profile.eventKindLabel,
      tone: "blue",
    });
  }

  for (const listing of displayListings.slice(0, maxListings)) {
    const isCasual = listing.mode === "casual";
    const spotsText = `${listing.filledSlots}/${listing.maxSlots} ${t.connect.spotsFilled}`;
    combined.push({
      kind: "listing",
      id: `listing-${listing.id}`,
      href: `/connect?listing=${encodeURIComponent(listing.id)}`,
      title: listing.title,
      subtitle: [spotsText, listing.location].filter(Boolean).join(" · "),
      badge: isCasual ? t.modes.casual : t.modes.serious,
      tone: isCasual ? "casual" : "serious",
    });
  }

  // Fill remaining slots from leftover events if listings didn't fill maxItems
  if (combined.length < maxItems && events.length > maxEvents) {
    for (const ev of events.slice(maxEvents, maxEvents + (maxItems - combined.length))) {
      const dateLabel = formatCompactEventDate(ev.startAt, locale);
      combined.push({
        kind: "event",
        id: `event-${ev.id}`,
        href: `/home?event=${encodeURIComponent(ev.id)}`,
        title: ev.title,
        subtitle: [dateLabel, ev.location].filter(Boolean).join(" · "),
        coverUrl: ev.coverImageUrl,
        badge: t.profile.eventKindLabel,
        tone: "blue",
      });
    }
  }

  const isCompact = variant === "compact";
  const viewAllTab: ProfileTab = events.length > 0 ? "events" : "listings";

  return (
    <section
      data-testid={
        isCompact ? "lightbox-active-on-campus" : "active-on-campus-rail"
      }
      aria-label={t.profile.activeOnCampusTitle}
      className={cn(
        isCompact
          ? "space-y-2.5"
          : "rounded-[20px] border border-[#E5EBF2] bg-white p-4 dark:border-white/[0.08] dark:bg-[#111114] sm:p-5",
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          className={cn(
            "font-bold tracking-tight text-slate-900 dark:text-zinc-100",
            isCompact
              ? "text-xs uppercase tracking-wide text-slate-500 dark:text-zinc-400"
              : "text-sm sm:text-[15px]",
          )}
        >
          {t.profile.activeOnCampusTitle}
        </h2>

        {!isCompact && onSelectTab && combined.length > 0 && (
          <button
            type="button"
            data-testid="active-on-campus-view-all"
            onClick={() => onSelectTab(viewAllTab)}
            className="inline-flex min-h-9 items-center gap-1 rounded-[8px] px-2 text-xs font-semibold text-brand-blue transition-colors hover:bg-brand-blue-tint dark:text-zinc-300 dark:hover:text-white"
          >
            <span>{t.profile.viewAll}</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>

      {combined.length === 0 ? (
        <p className="text-xs leading-relaxed text-muted-ink">
          {t.profile.activeOnCampusEmpty}
        </p>
      ) : (
        <div
          className={cn(
            isCompact
              ? "space-y-2"
              : "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 lg:flex-col lg:gap-2.5 lg:overflow-visible lg:pb-0",
          )}
        >
          {combined.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              data-testid={`active-campus-item-${item.id}`}
              onClick={onItemNavigate}
              className={cn(
                "group flex min-h-14 items-center gap-3 rounded-[8px] border border-[#E5EBF2] bg-[#FAFBFD] p-2.5 transition-all hover:border-brand-blue/35 hover:bg-white hover:shadow-2xs dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:bg-[#222227]",
                !isCompact && "w-[260px] shrink-0 snap-start lg:w-full",
              )}
            >
              {item.kind === "event" ? (
                <EventThumb coverUrl={item.coverUrl} alt={item.title} />
              ) : (
                <div
                  aria-hidden="true"
                  className={cn(
                    "flex size-12 shrink-0 items-center justify-center rounded-[6px]",
                    item.tone === "casual"
                      ? "bg-[#CCFBF1]/75 text-[#0D9488] dark:bg-emerald-500/12 dark:text-emerald-300"
                      : "bg-[#E0E7FF]/80 text-[#4338CA] dark:bg-white/[0.08] dark:text-zinc-200",
                  )}
                >
                  {item.tone === "casual" ? (
                    <Sparkles className="size-5" />
                  ) : (
                    <Compass className="size-5" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      item.tone === "blue"
                        ? "bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-200"
                        : item.tone === "casual"
                          ? "bg-[#CCFBF1]/70 text-[#115E59] dark:bg-emerald-500/12 dark:text-emerald-300"
                          : "bg-[#E0E7FF]/75 text-[#312E81] dark:bg-white/[0.08] dark:text-zinc-200",
                    )}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="truncate text-xs font-semibold text-slate-900 group-hover:text-brand-blue dark:text-zinc-100 dark:group-hover:text-white sm:text-[13px]">
                  {item.title}
                </p>
                <p className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                  {item.kind === "listing" && (
                    <Users className="size-3 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{item.subtitle}</span>
                </p>
              </div>

              <ArrowUpRight
                className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-blue dark:text-zinc-500 dark:group-hover:text-white motion-reduce:transition-none"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
