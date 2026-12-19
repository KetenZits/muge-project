"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Compass,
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
  compact,
}: {
  coverUrl?: string | null;
  alt: string;
  compact: boolean;
}) {
  const resolved = useMediaUrl(coverUrl);
  const sizeClass = compact ? "size-10" : "size-12";
  if (resolved) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={resolved}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={cn(
          sizeClass,
          "shrink-0 rounded-[6px] border border-slate-900/[0.08] object-cover dark:border-white/[0.08]",
        )}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn(
        sizeClass,
        "flex shrink-0 items-center justify-center rounded-[6px] border border-slate-900/[0.08] bg-white text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B]",
      )}
    >
      <CalendarDays className="size-4" strokeWidth={1.5} />
    </div>
  );
}

/**
 * Compact "Active on campus" sidebar / mobile carousel / lightbox rail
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
  const maxEvents =
    displayListings.length > 0 ? Math.ceil(maxItems / 2) : maxItems;
  const maxListings = maxItems - Math.min(events.length, maxEvents);

  for (const ev of events.slice(0, maxEvents)) {
    const dateLabel = formatCompactEventDate(ev.startAt, locale);
    const subtitleParts = [dateLabel, ev.location].filter(Boolean);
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

  if (combined.length < maxItems && events.length > maxEvents) {
    for (const ev of events.slice(
      maxEvents,
      maxEvents + (maxItems - combined.length),
    )) {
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
          ? "space-y-2"
          : "rounded-[16px] border border-slate-900/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none",
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          className={cn(
            "font-medium",
            isCompact
              ? "text-xs text-slate-500 dark:text-[#85858B]"
              : "text-sm text-slate-900 dark:text-[#FAFAFA]",
          )}
        >
          {t.profile.activeOnCampusTitle}
        </h2>

        {!isCompact && onSelectTab && combined.length > 0 && (
          <button
            type="button"
            data-testid="active-on-campus-view-all"
            onClick={() => onSelectTab(viewAllTab)}
            className="inline-flex h-8 items-center gap-1 rounded-[8px] px-2 text-xs font-medium text-[#17468C] transition-colors duration-150 hover:bg-[#F4F6F9] dark:text-zinc-300 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
          >
            <span>{t.profile.viewAll}</span>
            <ArrowUpRight
              className="size-3.5 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {combined.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-[#85858B]">
          {t.profile.activeOnCampusEmpty}
        </p>
      ) : (
        <div
          className={cn(
            isCompact
              ? "space-y-2"
              : "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 lg:flex-col lg:gap-2 lg:overflow-visible lg:pb-0",
          )}
        >
          {combined.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              data-testid={`active-campus-item-${item.id}`}
              onClick={onItemNavigate}
              className={cn(
                "group flex min-h-14 items-center gap-3 rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9]/55 p-2 transition-[background-color,border-color] duration-150 hover:border-slate-900/15 hover:bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/[0.16] dark:hover:bg-[#222226]",
                !isCompact && "w-[260px] shrink-0 snap-start lg:w-full",
              )}
            >
              {item.kind === "event" ? (
                <EventThumb
                  coverUrl={item.coverUrl}
                  alt={item.title}
                  compact={isCompact}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className={cn(
                    isCompact ? "size-10" : "size-12",
                    "flex shrink-0 items-center justify-center rounded-[6px] border border-slate-900/[0.08] bg-white text-slate-500 dark:border-white/[0.08] dark:bg-[#111114] dark:text-[#85858B]",
                  )}
                >
                  <Compass className="size-4" strokeWidth={1.5} />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      item.tone === "casual"
                        ? "bg-[#0D9488] dark:bg-emerald-400"
                        : "bg-[#17468C] dark:bg-zinc-400",
                    )}
                  />
                  <span className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {item.badge}
                  </span>
                </div>
                <p className="truncate text-[13px] leading-5 font-medium text-slate-900 transition-colors duration-150 group-hover:text-[#17468C] dark:text-[#FAFAFA] dark:group-hover:text-white">
                  {item.title}
                </p>
                <p className="flex items-center gap-1 truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  {item.kind === "listing" && (
                    <Users
                      className="size-3 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate tabular-nums">{item.subtitle}</span>
                </p>
              </div>

              <ArrowUpRight
                className="size-4 shrink-0 text-slate-400 transition-colors duration-150 group-hover:text-slate-900 dark:text-zinc-500 dark:group-hover:text-[#FAFAFA]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
