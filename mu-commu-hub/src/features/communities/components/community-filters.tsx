"use client";

import { Check, RotateCcw, Search, X } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { CommunityCategory } from "@/types";

export const FILTER_COMMUNITY_CATEGORIES: readonly (
  | "all"
  | CommunityCategory
)[] = [
  "all",
  "sports",
  "gaming",
  "art_design",
  "tech_coding",
  "music_film",
  "entrepreneurship",
  "travel_food",
  "study_academic",
  "lifestyle",
  "volunteer",
  "other",
] as const;

export interface CommunityFiltersProps {
  search: string;
  category: "all" | CommunityCategory;
  joinedOnly: boolean;
  joinedCount: number;
  hasActiveFilters: boolean;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: "all" | CommunityCategory) => void;
  onJoinedOnlyToggle: () => void;
  onClearFilters: () => void;
}

export function CommunityFilters({
  search,
  category,
  joinedOnly,
  joinedCount,
  hasActiveFilters,
  onSearchChange,
  onCategoryChange,
  onJoinedOnlyToggle,
  onClearFilters,
}: CommunityFiltersProps) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t.communities.searchPlaceholder}
      data-testid="community-filters"
      className="rounded-[16px] border border-slate-900/[0.08] bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#111114] sm:p-4"
    >
      {/* Top Row: Search + Joined Toggle + Clear */}
      <div className="flex flex-wrap items-center gap-2">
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
            placeholder={t.communities.searchPlaceholder}
            aria-label={t.communities.searchPlaceholder}
            data-testid="community-search-input"
            className="h-10 w-full rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-[background-color,border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.16] dark:focus:border-white/30"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t.communities.clearFilters}
              className="absolute top-1/2 right-1 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
            >
              <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="community-joined-toggle"
          aria-pressed={joinedOnly}
          onClick={onJoinedOnlyToggle}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-2 rounded-[8px] border px-3 text-sm font-medium transition-colors duration-150",
            joinedOnly
              ? "border-[#17468C]/35 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
              : "border-slate-900/[0.10] bg-white text-slate-600 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
          )}
        >
          <Check className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{t.communities.joinedOnly}</span>
          <span
            className={cn(
              "text-xs font-normal tabular-nums",
              joinedOnly
                ? "text-[#17468C] dark:text-zinc-200"
                : "text-slate-400 dark:text-[#85858B]",
            )}
          >
            {joinedCount}
          </span>
        </button>

        {hasActiveFilters && (
          <button
            type="button"
            data-testid="clear-community-filters"
            onClick={onClearFilters}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] sm:text-sm"
          >
            <RotateCcw
              className="size-3.5 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{t.communities.clearFilters}</span>
          </button>
        )}
      </div>

      {/* Category Chips Row */}
      <div
        role="group"
        aria-label={t.communities.categoryAll}
        className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-slate-900/[0.08] pt-3 [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
      >
        {FILTER_COMMUNITY_CATEGORIES.map((cat) => {
          const active = category === cat;
          const label =
            cat === "all"
              ? t.communities.categoryAll
              : t.communities.categories[cat];

          return (
            <button
              key={cat}
              type="button"
              data-testid={`community-category-${cat}`}
              aria-pressed={active}
              onClick={() => onCategoryChange(cat)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                active
                  ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                  : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-600 hover:border-slate-900/20 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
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
