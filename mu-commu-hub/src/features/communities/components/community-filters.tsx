"use client";

import { CheckCircle2, RotateCcw, Search, X } from "lucide-react";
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
      className="rounded-card border border-border-subtle bg-surface-card p-3.5 sm:p-4"
    >
      {/* Top Row: Search + Joined Toggle + Clear */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.communities.searchPlaceholder}
            aria-label={t.communities.searchPlaceholder}
            data-testid="community-search-input"
            className="min-h-11 w-full rounded-[8px] border border-border-subtle bg-canvas py-2 pr-10 pl-10 text-sm text-ink placeholder:text-muted-ink transition-colors hover:border-[var(--accent-communities)]/40 focus:border-[var(--accent-communities)] focus:bg-surface-card dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:focus:border-white/40 dark:focus:bg-[#18181B]"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t.communities.clearFilters}
              className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-ink hover:bg-surface-card hover:text-ink dark:hover:bg-white/[0.08]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="community-joined-toggle"
          aria-pressed={joinedOnly}
          onClick={onJoinedOnlyToggle}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[8px] border px-3.5 text-sm font-semibold transition-colors",
            joinedOnly
              ? "border-[var(--accent-communities)] bg-[var(--tint-communities)] text-[var(--accent-communities-text)] dark:border-white/30 dark:bg-white/[0.10] dark:text-white"
              : "border-border-subtle bg-surface-card text-muted-ink hover:border-[var(--accent-communities)]/40 hover:text-ink dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]",
          )}
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.communities.joinedOnly}</span>
          <span
            className={cn(
              "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums",
              joinedOnly
                ? "bg-[var(--accent-communities)] text-white dark:bg-white dark:text-zinc-950"
                : "bg-canvas text-ink dark:bg-white/[0.10] dark:text-zinc-200",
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
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-muted-ink transition-colors hover:text-ink dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227] sm:text-sm"
          >
            <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t.communities.clearFilters}</span>
          </button>
        )}
      </div>

      {/* Category Pills Row */}
      <div
        role="group"
        aria-label={t.communities.categoryAll}
        className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-border-subtle pt-3 pb-0.5"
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
                "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-[13px]",
                active
                  ? "border-[var(--accent-communities)] bg-[var(--accent-communities)] text-white dark:border-white dark:bg-white dark:text-zinc-950"
                  : "border-border-subtle bg-canvas text-muted-ink hover:border-[var(--accent-communities)]/40 hover:bg-surface-card hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]",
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
