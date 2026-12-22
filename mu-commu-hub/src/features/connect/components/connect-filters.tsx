"use client";

import {
  Check,
  FolderKanban,
  RotateCcw,
  Search,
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

  const tabs = [
    {
      key: "casual" as const,
      label: t.connect.tabCasual,
      count: tabCounts.casual,
      dotClass: "bg-[#0D9488] dark:bg-emerald-400",
      icon: null,
    },
    {
      key: "serious" as const,
      label: t.connect.tabSerious,
      count: tabCounts.serious,
      dotClass: "bg-[#17468C] dark:bg-zinc-400",
      icon: null,
    },
    {
      key: "people" as const,
      label: t.connect.tabPeople,
      count: tabCounts.people,
      dotClass: null,
      icon: Users,
    },
    {
      key: "mine" as const,
      label: t.connect.tabMine,
      count: tabCounts.mine,
      dotClass: null,
      icon: FolderKanban,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Archival Underline Tab Bar */}
      <div
        role="tablist"
        aria-label={t.pages.connect.title}
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-900/[0.08] [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab, index) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              id={`connect-tab-${tab.key}`}
              type="button"
              role="tab"
              tabIndex={selected ? 0 : -1}
              data-testid={`connect-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`connect-panel-${tab.key}`}
              onClick={() => onTabChange(tab.key)}
              onKeyDown={(e) => {
                let nextIndex: number | null = null;
                if (e.key === "ArrowRight") {
                  nextIndex = (index + 1) % tabs.length;
                } else if (e.key === "ArrowLeft") {
                  nextIndex = (index - 1 + tabs.length) % tabs.length;
                } else if (e.key === "Home") {
                  nextIndex = 0;
                } else if (e.key === "End") {
                  nextIndex = tabs.length - 1;
                }
                if (nextIndex !== null) {
                  e.preventDefault();
                  const nextKey = tabs[nextIndex].key;
                  onTabChange(nextKey);
                  document.getElementById(`connect-tab-${nextKey}`)?.focus();
                }
              }}
              className={cn(
                "relative inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 sm:px-3.5",
                selected
                  ? "border-[#17468C] text-slate-900 dark:border-[#FAFAFA] dark:text-[#FAFAFA]"
                  : "border-transparent text-slate-500 hover:text-slate-900 dark:text-[#85858B] dark:hover:text-[#FAFAFA]",
              )}
            >
              {tab.dotClass && (
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 shrink-0 rounded-full", tab.dotClass)}
                />
              )}
              {Icon && (
                <Icon
                  className="size-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              )}
              <span>{tab.label}</span>
              <span
                className={cn(
                  "text-xs font-normal tabular-nums",
                  selected
                    ? "text-[#17468C] dark:text-zinc-300"
                    : "text-slate-400 dark:text-[#64646A]",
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
          className="rounded-[16px] border border-slate-900/[0.08] bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#111114] sm:p-4"
        >
          {/* Row 1: Search + Compact Selectors + Open Only + Clear */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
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
                className="h-10 w-full rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-[background-color,border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.16] dark:focus:border-white/30"
              />
              {search.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label={t.connect.clearFilters}
                  className="absolute top-1/2 right-1 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
                >
                  <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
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
                  className="h-10 max-w-full rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-white/[0.16] dark:focus:border-white/30 sm:max-w-[260px]"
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
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] sm:text-sm"
                  >
                    <RotateCcw
                      className="size-3.5 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
                  className="h-10 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-900 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-white/[0.16] dark:focus:border-white/30 sm:text-sm"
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
                  className="h-10 max-w-[165px] rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-900 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-white/[0.16] dark:focus:border-white/30 sm:max-w-[190px] sm:text-sm"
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
                    "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150 sm:text-sm",
                    openOnly
                      ? "border-[#17468C]/35 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                      : "border-slate-900/[0.10] bg-white text-slate-600 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
                  )}
                >
                  <Check
                    className="size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t.connect.openOnly}</span>
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    data-testid="connect-clear-filters"
                    onClick={onClearFilters}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA] sm:text-sm"
                  >
                    <RotateCcw
                      className="size-3.5 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.connect.clearFilters}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Row 2: Mode Category Chips (casual/serious) OR Quick Interest/Skill Chips (people) */}
          {activeTab === "people" ? (
            availableSkills.length > 0 && (
              <div
                role="group"
                aria-label={t.connect.skillAll}
                className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-slate-900/[0.08] pt-3 [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
              >
                <button
                  type="button"
                  aria-pressed={skill === "all"}
                  onClick={() => onSkillChange("all")}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                    skill === "all"
                      ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                      : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-600 hover:border-slate-900/20 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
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
                        "inline-flex h-9 shrink-0 items-center rounded-[8px] border px-3 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                        active
                          ? "border-slate-900 bg-slate-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                          : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-600 hover:border-slate-900/20 hover:bg-white hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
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
              className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-slate-900/[0.08] pt-3 [scrollbar-width:none] dark:border-white/[0.08] [&::-webkit-scrollbar]:hidden"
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
          )}
        </section>
      )}
    </div>
  );
}
