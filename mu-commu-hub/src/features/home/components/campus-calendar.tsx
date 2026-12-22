"use client";

import { useMemo } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { CampusEvent, EntityId } from "@/types";
import {
  buildMonthGrid,
  formatFullDate,
  formatMonthYear,
  formatWeekdayShorts,
  parseLocalDateKey,
  toLocalDateKey,
} from "../date-utils";

export interface CampusCalendarProps {
  events: readonly CampusEvent[];
  goingEventIds: ReadonlySet<EntityId>;
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  viewYear: number;
  viewMonth: number;
  onChangeMonth: (year: number, month: number) => void;
  onJumpToday: () => void;
}

export function CampusCalendar({
  events,
  goingEventIds,
  selectedDate,
  onSelectDate,
  viewYear,
  viewMonth,
  onChangeMonth,
  onJumpToday,
}: CampusCalendarProps) {
  const { t, locale, isHydrated } = useTranslation();

  const todayKey = useMemo(
    () => (isHydrated ? toLocalDateKey(new Date()) : ""),
    [isHydrated],
  );

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const weeks = useMemo(() => {
    const rows: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  const weekdays = useMemo(() => formatWeekdayShorts(locale), [locale]);
  const monthLabel = useMemo(
    () => formatMonthYear(viewYear, viewMonth, locale),
    [viewYear, viewMonth, locale],
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CampusEvent[]>();
    for (const event of events) {
      const key = toLocalDateKey(event.startAt);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(event);
      map.set(key, list);
    }
    return map;
  }, [events]);

  const monthStats = useMemo(() => {
    let totalInMonth = 0;
    let goingInMonth = 0;
    for (const event of events) {
      const d = new Date(event.startAt);
      if (d.getFullYear() === viewYear && d.getMonth() === viewMonth) {
        totalInMonth += 1;
        if (goingEventIds.has(event.id)) {
          goingInMonth += 1;
        }
      }
    }
    return { totalInMonth, goingInMonth };
  }, [events, goingEventIds, viewYear, viewMonth]);

  const selectedDateObj = selectedDate ? parseLocalDateKey(selectedDate) : null;

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      onChangeMonth(viewYear - 1, 11);
    } else {
      onChangeMonth(viewYear, viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      onChangeMonth(viewYear + 1, 0);
    } else {
      onChangeMonth(viewYear, viewMonth + 1);
    }
  };

  const handleCellClick = (
    cellDateKey: string,
    cellYear: number,
    cellMonth: number,
  ) => {
    if (selectedDate === cellDateKey) {
      onSelectDate("");
      return;
    }
    if (cellYear !== viewYear || cellMonth !== viewMonth) {
      onChangeMonth(cellYear, cellMonth);
    }
    onSelectDate(cellDateKey);
  };

  return (
    <section
      aria-label={t.pages.home.title}
      data-testid="campus-calendar"
      className="rounded-[16px] border border-slate-900/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-5"
    >
      {/* Header Controls */}
      <div className="flex items-center justify-between gap-2 pb-4">
        <h2
          data-testid="calendar-month-label"
          className="min-w-0 truncate text-base font-medium text-slate-900 dark:text-[#FAFAFA] sm:text-lg"
        >
          {monthLabel}
        </h2>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onJumpToday}
            className="inline-flex h-9 items-center rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-[#E9EEF5] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
          >
            {t.calendar.today}
          </button>
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label={t.calendar.previousMonth}
            className="inline-flex size-9 items-center justify-center rounded-[8px] border border-slate-900/[0.08] bg-white text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
          >
            <ChevronLeft
              className="size-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label={t.calendar.nextMonth}
            className="inline-flex size-9 items-center justify-center rounded-[8px] border border-slate-900/[0.08] bg-white text-slate-600 transition-colors duration-150 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
          >
            <ChevronRight
              className="size-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* 7-Column ARIA Calendar Grid (Weekday Header Row + Weekly Rows) */}
      <div role="grid" aria-label={monthLabel}>
        <div
          role="row"
          className="mb-1 grid grid-cols-7 gap-1 text-center"
        >
          {weekdays.map((day, idx) => (
            <div
              key={idx}
              role="columnheader"
              className="py-1 text-xs font-medium text-slate-500 dark:text-[#85858B]"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="space-y-1">
          {weeks.map((week, weekIndex) => (
            <div
              key={week[0]?.dateKey ?? weekIndex}
              role="row"
              className="grid grid-cols-7 gap-1"
            >
              {week.map((cell) => {
                const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                const isToday = todayKey !== "" && cell.dateKey === todayKey;
                const isSelected = selectedDate === cell.dateKey;
                const visibleDots = dayEvents.slice(0, 3);

                const ariaDate = formatFullDate(
                  parseLocalDateKey(cell.dateKey) ??
                    new Date(cell.year, cell.month, cell.dayNumber, 12),
                  locale,
                );
                const ariaLabel =
                  dayEvents.length > 0
                    ? `${ariaDate}, ${dayEvents.length} ${t.calendar.moreEventsSr}`
                    : ariaDate;

                return (
                  <div
                    key={cell.dateKey}
                    role="gridcell"
                    aria-selected={isSelected}
                  >
                    <button
                      type="button"
                      data-date={cell.dateKey}
                      data-event-count={dayEvents.length}
                      data-selected={isSelected ? "true" : "false"}
                      aria-label={ariaLabel}
                      aria-pressed={isSelected}
                      onClick={() =>
                        handleCellClick(cell.dateKey, cell.year, cell.month)
                      }
                      className={cn(
                        "relative flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-[8px] px-1 py-1 text-center tabular-nums transition-colors duration-150 sm:min-h-12",
                        isSelected
                          ? "bg-[#17468C] font-medium text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
                          : isToday
                            ? "bg-[#EDF3FB] font-medium text-[#17468C] ring-1 ring-inset ring-[#17468C]/35 hover:bg-[#E2ECF9] dark:bg-white/[0.08] dark:text-[#FAFAFA] dark:ring-white/30 dark:hover:bg-white/[0.12]"
                            : cell.inCurrentMonth
                              ? "font-normal text-slate-800 hover:bg-[#F4F6F9] dark:text-zinc-200 dark:hover:bg-[#18181B]"
                              : "font-normal text-slate-400/70 hover:bg-[#F4F6F9]/60 hover:text-slate-600 dark:text-zinc-600 dark:hover:bg-[#18181B]/60 dark:hover:text-zinc-400",
                      )}
                    >
                      <span className="text-[13px] leading-none">
                        {cell.dayNumber}
                      </span>

                      {/* Dual-Mode Signature 6px Indicator Dots */}
                      <span
                        aria-hidden="true"
                        className="flex h-2 items-center justify-center gap-1"
                      >
                        {visibleDots.map((ev) => (
                          <span
                            key={ev.id}
                            className={cn(
                              "size-1.5 rounded-full",
                              isSelected
                                ? ev.mode === "casual"
                                  ? "bg-teal-200 dark:bg-emerald-600"
                                  : "bg-white/75 dark:bg-zinc-500"
                                : ev.mode === "casual"
                                  ? "bg-[#0D9488] dark:bg-emerald-400"
                                  : "bg-[#17468C] dark:bg-zinc-400",
                            )}
                          />
                        ))}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Selected Date Active Bar */}
      {selectedDateObj && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] px-3 py-2 dark:border-white/[0.08] dark:bg-[#18181B]">
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-900 dark:text-[#FAFAFA]">
            <CalendarDays
              className="size-4 shrink-0 text-[#17468C] dark:text-[#FAFAFA]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="truncate">
              {formatFullDate(selectedDateObj, locale)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectDate("")}
            className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-slate-900/[0.08] bg-white px-2 text-xs font-medium text-slate-700 transition-colors duration-150 hover:text-slate-900 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:text-[#FAFAFA]"
          >
            <X className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{t.calendar.clearDate}</span>
          </button>
        </div>
      )}

      {/* Footer Dual-Mode Legend & Hairline Ledger */}
      <div className="mt-4 space-y-3 border-t border-slate-900/[0.08] pt-4 dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-normal text-slate-500 dark:text-[#85858B]">
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[#0D9488] dark:bg-emerald-400"
            />
            {t.calendar.legendCasual}
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[#17468C] dark:bg-zinc-400"
            />
            {t.calendar.legendSerious}
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x divide-slate-900/[0.08] border-t border-slate-900/[0.08] pt-3 dark:divide-white/[0.08] dark:border-white/[0.08]">
          <div className="min-w-0 pr-3">
            <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {t.calendar.monthEventsLabel}
            </p>
            <p className="mt-1 text-xl leading-none font-medium tabular-nums text-slate-900 dark:text-[#FAFAFA]">
              {monthStats.totalInMonth}
            </p>
          </div>
          <div className="min-w-0 pl-4">
            <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {t.calendar.monthGoingLabel}
            </p>
            <p className="mt-1 text-xl leading-none font-medium tabular-nums text-[#17468C] dark:text-[#FAFAFA]">
              {monthStats.goingInMonth}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
