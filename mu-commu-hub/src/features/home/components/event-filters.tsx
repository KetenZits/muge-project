"use client";

import { CheckCircle2, RotateCcw, Search, Sparkles, Target, X } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { ActivityMode, EventCategory } from "@/types";

export const FILTER_EVENT_CATEGORIES: readonly ("all" | EventCategory)[] = [
  "all",
  "sports",
  "gaming",
  "arts_music",
  "social",
  "workshop",
  "hackathon",
  "competition",
  "study_session",
  "club_activity",
  "volunteer",
  "other",
] as const;

export interface EventFiltersProps {
  search: string;
  mode: "all" | ActivityMode;
  category: "all" | EventCategory;
  goingOnly: boolean;
  hasActiveFilters: boolean;
  onSearchChange: (value: string) => void;
  onModeChange: (value: "all" | ActivityMode) => void;
  onCategoryChange: (value: "all" | EventCategory) => void;
  onGoingOnlyToggle: () => void;
  onClearFilters: () => void;
}

export function EventFilters({
  search,
  mode,
  category,
  goingOnly,
  hasActiveFilters,
  onSearchChange,
  onModeChange,
  onCategoryChange,
  onGoingOnlyToggle,
  onClearFilters,
}: EventFiltersProps) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t.events.searchPlaceholder}
      data-testid="event-filters"
      className="rounded-[20px] border border-border-subtle bg-surface-card p-3.5 sm:p-4"
    >
      {/* Top Row: Mode Segmented Control + Search + Going Toggle + Clear */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {/* Dual-Mode Segmented Control */}
        <div
          role="group"
          aria-label={t.createEvent.modeLabel}
          className="grid shrink-0 grid-cols-3 gap-1 rounded-[12px] border border-border-subtle bg-canvas p-1 dark:bg-[#18181B]"
        >
          <button
            type="button"
            data-testid="mode-filter-all"
            aria-pressed={mode === "all"}
            onClick={() => onModeChange("all")}
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-[8px] px-2.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm",
              mode === "all"
                ? "bg-surface-card text-brand-blue shadow-xs dark:bg-white dark:text-zinc-950"
                : "text-muted-ink hover:text-ink",
            )}
          >
            <span className="truncate">{t.events.modeAll}</span>
          </button>

          <button
            type="button"
            data-testid="mode-filter-casual"
            aria-pressed={mode === "casual"}
            onClick={() => onModeChange("casual")}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm",
              mode === "casual"
                ? "bg-mode-casual-tint text-mode-casual-text shadow-xs dark:bg-white dark:text-zinc-950"
                : "text-muted-ink hover:text-ink",
            )}
          >
            <Sparkles className="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
            <span className="truncate">{t.modes.casual}</span>
          </button>

          <button
            type="button"
            data-testid="mode-filter-serious"
            aria-pressed={mode === "serious"}
            onClick={() => onModeChange("serious")}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm",
              mode === "serious"
                ? "bg-mode-serious-tint text-mode-serious-text shadow-xs dark:bg-white dark:text-zinc-950"
                : "text-muted-ink hover:text-ink",
            )}
          >
            <Target className="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
            <span className="truncate">{t.modes.serious}</span>
          </button>
        </div>

        {/* Search + Going Toggle + Clear */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.events.searchPlaceholder}
              aria-label={t.events.searchPlaceholder}
              data-testid="event-search-input"
              className="min-h-11 w-full rounded-[10px] border border-border-subtle bg-canvas py-2 pr-10 pl-10 text-sm text-ink placeholder:text-muted-ink transition-colors hover:border-brand-blue/35 focus:border-brand-blue focus:bg-surface-card dark:bg-[#18181B] dark:hover:border-white/20 dark:focus:border-white/30"
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label={t.home.clearFilters}
                className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-ink hover:bg-surface-card hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="going-only-toggle"
            aria-pressed={goingOnly}
            onClick={onGoingOnlyToggle}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[10px] border px-3.5 text-sm font-semibold transition-colors",
              goingOnly
                ? "border-brand-blue bg-brand-blue-tint text-brand-blue dark:border-white/30 dark:bg-white/[0.10] dark:text-white"
                : "border-border-subtle bg-surface-card text-muted-ink hover:border-brand-blue/35 hover:text-ink dark:bg-[#18181B] dark:hover:border-white/20",
            )}
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.events.goingOnly}</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              data-testid="clear-event-filters"
              onClick={onClearFilters}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[10px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-muted-ink transition-colors hover:text-ink dark:bg-[#18181B] sm:text-sm"
            >
              <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.home.clearFilters}</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Pills Row */}
      <div
        role="group"
        aria-label={t.createEvent.categoryLabel}
        className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-border-subtle pt-3 pb-0.5"
      >
        {FILTER_EVENT_CATEGORIES.map((cat) => {
          const active = category === cat;
          const label =
            cat === "all" ? t.events.categoryAll : t.events.categories[cat];

          return (
            <button
              key={cat}
              type="button"
              data-testid={`category-pill-${cat}`}
              aria-pressed={active}
              onClick={() => onCategoryChange(cat)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-[13px]",
                active
                  ? "border-brand-blue bg-brand-blue text-white dark:border-white dark:bg-white dark:text-zinc-950"
                  : "border-border-subtle bg-canvas text-muted-ink hover:border-brand-blue/35 hover:bg-surface-card hover:text-ink dark:bg-[#18181B] dark:hover:border-white/20",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
