"use client";

import {
  CheckCircle2,
  FolderKanban,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import {
  CASUAL_CONNECT_CATEGORIES,
  SERIOUS_CONNECT_CATEGORIES,
  WORK_MODES,
} from "@/lib/validation";
import type { ConnectCategory, WorkMode } from "@/types";

export type ConnectTab = "casual" | "serious" | "people" | "mine";

export interface ConnectFiltersProps {
  activeTab: ConnectTab;
  tabCounts: {
    casual: number;
    serious: number;
    people: number;
    mine: number;
  };
  search: string;
  category: "all" | ConnectCategory;
  workMode: "all" | WorkMode;
  faculty: string;
  skill: string;
  openOnly: boolean;
  faculties: readonly string[];
  availableSkills: readonly string[];
  hasActiveFilters: boolean;
  onTabChange: (tab: ConnectTab) => void;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: "all" | ConnectCategory) => void;
  onWorkModeChange: (value: "all" | WorkMode) => void;
  onFacultyChange: (value: string) => void;
  onSkillChange: (value: string) => void;
  onOpenOnlyToggle: () => void;
  onClearFilters: () => void;
}

export function ConnectFilters({
  activeTab,
  tabCounts,
  search,
  category,
  workMode,
  faculty,
  skill,
  openOnly,
  faculties,
  availableSkills,
  hasActiveFilters,
  onTabChange,
  onSearchChange,
  onCategoryChange,
  onWorkModeChange,
  onFacultyChange,
  onSkillChange,
  onOpenOnlyToggle,
  onClearFilters,
}: ConnectFiltersProps) {
  const { t } = useTranslation();

  const modeCategories: readonly ("all" | ConnectCategory)[] =
    activeTab === "serious"
      ? ["all", ...SERIOUS_CONNECT_CATEGORIES, "other"]
      : ["all", ...CASUAL_CONNECT_CATEGORIES, "other"];

  return (
    <div className="space-y-3">
      {/* Primary Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label={t.pages.connect.title}
        className="flex items-center gap-1.5 overflow-x-auto border-b border-border-subtle pb-2"
      >
        {(
          [
            {
              key: "casual",
              label: t.connect.tabCasual,
              count: tabCounts.casual,
              icon: Sparkles,
              activeClass:
                "bg-mode-casual-tint text-mode-casual-text dark:bg-white/[0.10] dark:text-white",
              badgeActiveClass:
                "bg-mode-casual text-white dark:bg-white dark:text-zinc-950",
              dotClass: "bg-mode-casual dark:bg-emerald-400",
            },
            {
              key: "serious",
              label: t.connect.tabSerious,
              count: tabCounts.serious,
              icon: Target,
              activeClass:
                "bg-mode-serious-tint text-mode-serious-text dark:bg-white/[0.10] dark:text-white",
              badgeActiveClass:
                "bg-mode-serious text-white dark:bg-white dark:text-zinc-950",
              dotClass: "bg-mode-serious dark:bg-zinc-300",
            },
            {
              key: "people",
              label: t.connect.tabPeople,
              count: tabCounts.people,
              icon: Users,
              activeClass:
                "bg-[var(--tint-connect)] text-[var(--accent-connect-text)] dark:bg-white/[0.10] dark:text-white",
              badgeActiveClass:
                "bg-[var(--accent-connect)] text-white dark:bg-white dark:text-zinc-950",
              dotClass: "bg-[var(--accent-connect)] dark:bg-zinc-400",
            },
            {
              key: "mine",
              label: t.connect.tabMine,
              count: tabCounts.mine,
              icon: FolderKanban,
              activeClass:
                "bg-brand-blue-tint text-brand-blue dark:bg-white/[0.10] dark:text-white",
              badgeActiveClass:
                "bg-brand-blue text-white dark:bg-white dark:text-zinc-950",
              dotClass: "bg-brand-blue dark:bg-white",
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-testid={`connect-tab-${tab.key}`}
              aria-selected={selected}
              onClick={() => onTabChange(tab.key)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4",
                selected
                  ? tab.activeClass
                  : "text-muted-ink hover:bg-surface-card hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", tab.dotClass)}
              />
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
                  selected
                    ? tab.badgeActiveClass
                    : "bg-surface-card text-muted-ink dark:bg-white/[0.08]",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Adaptive Filter Controls (casual, serious, people) */}
      {activeTab !== "mine" && (
        <section
          aria-label={t.pages.connect.title}
          data-testid="connect-filters"
          className="rounded-card border border-border-subtle bg-surface-card p-3.5 sm:p-4"
        >
          {/* Row 1: Search + Compact Selectors + Clear */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative min-w-[180px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  activeTab === "people"
                    ? t.connect.searchPeoplePlaceholder
                    : t.connect.searchListingsPlaceholder
                }
                aria-label={
                  activeTab === "people"
                    ? t.connect.searchPeoplePlaceholder
                    : t.connect.searchListingsPlaceholder
                }
                data-testid="connect-search-input"
                className="min-h-11 w-full rounded-[8px] border border-border-subtle bg-canvas py-2 pr-10 pl-10 text-sm text-ink placeholder:text-muted-ink transition-colors hover:border-[var(--accent-connect)]/40 focus:border-[var(--accent-connect)] focus:bg-surface-card dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:focus:border-white/40 dark:focus:bg-[#18181B]"
              />
              {search.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label={t.connect.clearFilters}
                  className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-ink hover:bg-surface-card hover:text-ink dark:hover:bg-white/[0.08]"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {activeTab === "people" ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={faculty}
                  onChange={(e) => onFacultyChange(e.target.value)}
                  aria-label={t.connect.facultyAll}
                  data-testid="people-faculty-select"
                  className="min-h-11 max-w-full rounded-[8px] border border-border-subtle bg-canvas px-3 text-sm font-medium text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.10] dark:bg-[#18181B] dark:focus:border-white/40 sm:max-w-[260px]"
                >
                  <option value="all">{t.connect.facultyAll}</option>
                  {faculties.map((fac) => (
                    <option key={fac} value={fac}>
                      {fac}
                    </option>
                  ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    data-testid="connect-clear-filters"
                    onClick={onClearFilters}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-muted-ink hover:text-ink dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227] sm:text-sm"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>{t.connect.clearFilters}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={workMode}
                  onChange={(e) =>
                    onWorkModeChange(e.target.value as "all" | WorkMode)
                  }
                  aria-label={t.connect.workModeLabel}
                  data-testid="connect-workmode-select"
                  className="min-h-11 rounded-[8px] border border-border-subtle bg-canvas px-3 text-sm font-medium text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.10] dark:bg-[#18181B] dark:focus:border-white/40"
                >
                  <option value="all">{t.connect.workModeAll}</option>
                  {WORK_MODES.map((wm) => (
                    <option key={wm} value={wm}>
                      {t.connect.workModes[wm]}
                    </option>
                  ))}
                </select>

                <select
                  value={skill}
                  onChange={(e) => onSkillChange(e.target.value)}
                  aria-label={t.connect.skillAll}
                  data-testid="connect-skill-select"
                  className="min-h-11 max-w-[190px] rounded-[8px] border border-border-subtle bg-canvas px-3 text-sm font-medium text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.10] dark:bg-[#18181B] dark:focus:border-white/40"
                >
                  <option value="all">{t.connect.skillAll}</option>
                  {availableSkills.map((sk) => (
                    <option key={sk} value={sk}>
                      {sk}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  data-testid="connect-open-only-toggle"
                  aria-pressed={openOnly}
                  onClick={onOpenOnlyToggle}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors sm:text-sm",
                    openOnly
                      ? "border-[var(--accent-connect)] bg-[var(--tint-connect)] text-[var(--accent-connect-text)] dark:border-white/30 dark:bg-white/[0.10] dark:text-white"
                      : "border-border-subtle bg-surface-card text-muted-ink hover:border-[var(--accent-connect)]/40 hover:text-ink dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]",
                  )}
                >
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t.connect.openOnly}</span>
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    data-testid="connect-clear-filters"
                    onClick={onClearFilters}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-muted-ink hover:text-ink dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227] sm:text-sm"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>{t.connect.clearFilters}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Row 2: Mode Category Pills (casual/serious) OR Quick Interest/Skill Pills (people) */}
          {activeTab === "people" ? (
            availableSkills.length > 0 && (
              <div
                role="group"
                aria-label={t.connect.skillAll}
                className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-border-subtle pt-3 pb-0.5"
              >
                <button
                  type="button"
                  aria-pressed={skill === "all"}
                  onClick={() => onSkillChange("all")}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors",
                    skill === "all"
                      ? "border-[var(--accent-connect)] bg-[var(--accent-connect)] text-white dark:border-white dark:bg-white dark:text-zinc-950"
                      : "border-border-subtle bg-canvas text-muted-ink hover:border-[var(--accent-connect)]/40 hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25",
                  )}
                >
                  {t.connect.skillAll}
                </button>
                {availableSkills.slice(0, 12).map((tag) => {
                  const active = skill === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSkillChange(active ? "all" : tag)}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors",
                        active
                          ? "border-[var(--accent-connect)] bg-[var(--accent-connect)] text-white dark:border-white dark:bg-white dark:text-zinc-950"
                          : "border-border-subtle bg-canvas text-muted-ink hover:border-[var(--accent-connect)]/40 hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25",
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div
              role="group"
              aria-label={t.connect.categoryAll}
              className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-border-subtle pt-3 pb-0.5"
            >
              {modeCategories.map((cat) => {
                const active = category === cat;
                const label =
                  cat === "all"
                    ? t.connect.categoryAll
                    : t.connect.categories[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`connect-category-${cat}`}
                    aria-pressed={active}
                    onClick={() => onCategoryChange(cat)}
                    className={cn(
                      "inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-[13px]",
                      active
                        ? activeTab === "serious"
                          ? "border-mode-serious bg-mode-serious text-white dark:border-white dark:bg-white dark:text-zinc-950"
                          : "border-mode-casual bg-mode-casual text-white dark:border-white dark:bg-white dark:text-zinc-950"
                        : "border-border-subtle bg-canvas text-muted-ink hover:border-[var(--accent-connect)]/40 hover:bg-surface-card hover:text-ink dark:border-white/[0.08] dark:bg-[#18181B] dark:hover:border-white/25 dark:hover:bg-[#222227]",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
