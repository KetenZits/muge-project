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

  // Compute todayKey only after hydration to avoid server/client timezone mismatch
  const todayKey = useMemo(
    () => (isHydrated ? toLocalDateKey(new Date()) : ""),
    [isHydrated],
  );

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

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

  const handleCellClick = (cellDateKey: string, cellYear: number, cellMonth: number) => {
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
      className="rounded-[20px] border border-border-subtle bg-surface-card p-4 sm:p-5"
    >
      {/* Header Controls */}
      <div className="flex items-center justify-between gap-2 pb-4">
        <h2
          data-testid="calendar-month-label"
          className="min-w-0 truncate text-base font-bold tracking-tight text-ink sm:text-lg"
        >
          {monthLabel}
        </h2>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onJumpToday}
            className="inline-flex min-h-11 items-center rounded-[8px] border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white"
          >
            {t.calendar.today}
          </button>
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label={t.calendar.previousMonth}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[8px] border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:bg-canvas hover:text-ink dark:bg-[#18181B] dark:hover:bg-[#222227]"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label={t.calendar.nextMonth}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[8px] border border-border-subtle bg-surface-card text-muted-ink transition-colors hover:bg-canvas hover:text-ink dark:bg-[#18181B] dark:hover:bg-[#222227]"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 7-Column Weekday Header */}
      <div
        role="row"
        className="mb-1.5 grid grid-cols-7 gap-0.5 text-center sm:gap-1"
      >
        {weekdays.map((day, idx) => (
          <div
            key={idx}
            role="columnheader"
            className="py-1 text-[11px] font-semibold text-muted-ink sm:text-xs"
          >
            {day}
          </div>
        ))}
      </div>

      {/* 7-Column Date Grid */}
      <div
        role="grid"
        aria-label={monthLabel}
        className="grid grid-cols-7 gap-0.5 sm:gap-1"
      >
        {cells.map((cell) => {
          const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
          const isToday = todayKey !== "" && cell.dateKey === todayKey;
          const isSelected = selectedDate === cell.dateKey;
          const visibleDots = dayEvents.slice(0, 3);
          const extraCount = dayEvents.length > 3 ? dayEvents.length - 3 : 0;

          const ariaDate = formatFullDate(
            parseLocalDateKey(cell.dateKey) ?? new Date(cell.year, cell.month, cell.dayNumber, 12),
            locale,
          );
          const ariaLabel =
            dayEvents.length > 0
              ? `${ariaDate}, ${dayEvents.length} ${t.calendar.moreEventsSr}`
              : ariaDate;

          return (
            <button
              key={cell.dateKey}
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
                "relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[8px] px-0.5 py-1 text-center tabular-nums transition-colors sm:min-h-12",
                isSelected
                  ? "bg-brand-blue font-bold text-white dark:bg-white dark:text-zinc-950"
                  : isToday
                    ? "bg-brand-blue-tint/70 font-bold text-brand-blue ring-2 ring-inset ring-brand-blue/60 hover:bg-brand-blue-tint dark:bg-white/[0.10] dark:text-white dark:ring-white/45 dark:hover:bg-white/[0.16]"
                    : cell.inCurrentMonth
                      ? "font-medium text-ink hover:bg-canvas dark:hover:bg-white/[0.06]"
                      : "font-normal text-muted-ink/50 hover:bg-canvas/70 hover:text-muted-ink",
              )}
            >
              <span className="text-xs leading-none sm:text-[13px]">
                {cell.dayNumber}
              </span>

              {/* Dual-Mode Indicator Dots */}
              <span
                aria-hidden="true"
                className="flex h-2.5 items-center justify-center gap-0.5"
              >
                {visibleDots.map((ev) => (
                  <span
                    key={ev.id}
                    className={cn(
                      "size-1.5 rounded-full",
                      isSelected
                        ? ev.mode === "casual"
                          ? "bg-teal-200 dark:bg-emerald-600"
                          : "bg-indigo-200 dark:bg-zinc-600"
                        : ev.mode === "casual"
                          ? "bg-mode-casual dark:bg-emerald-400"
                          : "bg-mode-serious dark:bg-zinc-300",
                    )}
                  />
                ))}
                {extraCount > 0 && (
                  <span
                    className={cn(
                      "text-[9px] font-bold leading-none",
                      isSelected
                        ? "text-white/90 dark:text-zinc-700"
                        : "text-muted-ink",
                    )}
                  >
                    +{extraCount}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Date Active Pill */}
      {selectedDateObj && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-brand-blue/20 bg-brand-blue-tint/65 px-3 py-2 dark:border-white/[0.10] dark:bg-[#18181B]">
          <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-brand-blue dark:text-zinc-100">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {formatFullDate(selectedDateObj, locale)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectDate("")}
            className="inline-flex min-h-9 items-center gap-1 rounded-[6px] bg-surface-card px-2.5 text-xs font-semibold text-brand-blue transition-colors hover:bg-brand-blue hover:text-white dark:bg-white/[0.08] dark:text-zinc-200 dark:hover:bg-white dark:hover:text-zinc-950"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>{t.calendar.clearDate}</span>
          </button>
        </div>
      )}

      {/* Balanced Footer Summary Strip & Dual-Mode Legend */}
      <div className="mt-4 space-y-3 border-t border-border-subtle pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-ink">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-mode-casual dark:bg-emerald-400"
            />
            {t.calendar.legendCasual}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-mode-serious dark:bg-zinc-300"
            />
            {t.calendar.legendSerious}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-border-subtle pt-3">
          <div className="min-w-0">
            <p className="truncate text-xs text-muted-ink">
              {t.calendar.monthEventsLabel}
            </p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
              {monthStats.totalInMonth}
            </p>
          </div>
          <div className="min-w-0 border-l border-border-subtle pl-3">
            <p className="truncate text-xs text-muted-ink">
              {t.calendar.monthGoingLabel}
            </p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-brand-blue dark:text-[#FAFAFA]">
              {monthStats.goingInMonth}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
