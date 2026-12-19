"use client";

import { Check, RotateCcw, Search, X } from "lucide-react";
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
      className="rounded-[16px] border border-slate-900/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none"
    >
      {/* Top Row: Mode Segmented Control + Search + Going Toggle + Clear */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {/* Dual-Mode Concentric Segmented Control (R_outer 10px, P 4px -> R_inner 6px) */}
        <div
          role="group"
          aria-label={t.createEvent.modeLabel}
          className="flex shrink-0 items-center gap-1 overflow-x-auto rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] p-1 [scrollbar-width:none] dark:border-white/[0.08] dark:bg-[#18181B] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            data-testid="mode-filter-all"
            aria-pressed={mode === "all"}
            onClick={() => onModeChange("all")}
            className={cn(
              "inline-flex h-9 shrink-0 items-center justify-center rounded-[6px] px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:px-3 sm:text-sm",
              mode === "all"
                ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
            )}
          >
            {t.events.modeAll}
          </button>

          <button
            type="button"
            data-testid="mode-filter-casual"
            aria-pressed={mode === "casual"}
            onClick={() => onModeChange("casual")}
            className={cn(
              "inline-flex h-9 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:flex-none sm:gap-2 sm:px-3 sm:text-sm",
              mode === "casual"
                ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
            )}
          >
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
            />
            <span>{t.modes.casual}</span>
          </button>

          <button
            type="button"
            data-testid="mode-filter-serious"
            aria-pressed={mode === "serious"}
            onClick={() => onModeChange("serious")}
            className={cn(
              "inline-flex h-9 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 sm:flex-none sm:gap-2 sm:px-3 sm:text-sm",
              mode === "serious"
                ? "bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:shadow-none"
                : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                mode === "serious"
                  ? "bg-[#17468C] dark:bg-zinc-600"
                  : "bg-[#17468C] dark:bg-zinc-400",
              )}
            />
            <span>{t.modes.serious}</span>
          </button>
        </div>

        {/* Search + Going Toggle + Clear */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[140px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.events.searchPlaceholder}
              aria-label={t.events.searchPlaceholder}
              data-testid="event-search-input"
              className="h-10 w-full rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-[background-color,border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.16] dark:focus:border-white/30"
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label={t.home.clearFilters}
                className="absolute top-1/2 right-1 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
              >
                <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="going-only-toggle"
            aria-pressed={goingOnly}
            onClick={onGoingOnlyToggle}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-[8px] border px-3 text-sm font-medium transition-colors duration-150",
              goingOnly
                ? "border-[#17468C]/35 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                : "border-slate-900/[0.10] bg-white text-slate-600 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
            )}
          >
            <Check
              className="size-4 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{t.events.goingOnly}</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              data-testid="clear-event-filters"
              onClick={onClearFilters}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] sm:text-sm"
            >
              <RotateCcw
                className="size-3.5 shrink-0"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>{t.home.clearFilters}</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Chips Row */}
      <div
        role="group"
        aria-label={t.createEvent.categoryLabel}
        className="mt-3 flex items-center gap-2 overflow-x-auto border-t border-slate-900/[0.08] pt-3 pb-0.5 [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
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
                "inline-flex h-9 shrink-0 items-center rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                active
                  ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                  : "border-slate-900/[0.08] bg-[#F4F6F9]/70 text-slate-600 hover:border-slate-900/15 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-[#FAFAFA]",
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
