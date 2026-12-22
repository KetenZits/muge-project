import type { Locale } from "@/types";

export interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  year: number;
  month: number;
  inCurrentMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function intlLocale(locale: Locale): string {
  return locale === "th" ? "th-TH" : "en-US";
}

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();
const weekdayShortsCache = new Map<Locale, readonly string[]>();

function getCachedDateTimeFormat(
  locale: Locale,
  variant: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}:${variant}`;
  let formatter = dateFormatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(intlLocale(locale), options);
    dateFormatterCache.set(key, formatter);
  }
  return formatter;
}

/** Formats a Date or ISO timestamp into a local `YYYY-MM-DD` key (timezone-safe for UTC+7). */
export function toLocalDateKey(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Parses a `YYYY-MM-DD` date key safely into local noon to avoid DST/offset boundary shifts. */
export function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/** Builds a clean Monday-first 5- or 6-row monthly grid. */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();
  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const totalSlots = startOffset + daysInMonth <= 35 ? 35 : 42;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i, 12, 0, 0);
    cells.push({
      dateKey: toLocalDateKey(cellDate),
      dayNumber: cellDate.getDate(),
      year: cellDate.getFullYear(),
      month: cellDate.getMonth(),
      inCurrentMonth: cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function formatMonthYear(
  year: number,
  monthIndex: number,
  locale: Locale,
): string {
  const date = new Date(year, monthIndex, 15, 12, 0, 0);
  return getCachedDateTimeFormat(locale, "monthYear", {
    month: "long",
    year: "numeric",
  }).format(date);
}

/** Returns Monday–Sunday localized short weekday labels. */
export function formatWeekdayShorts(locale: Locale): readonly string[] {
  const cached = weekdayShortsCache.get(locale);
  if (cached) return cached;
  const fmt = getCachedDateTimeFormat(locale, "weekdayShort", {
    weekday: "short",
  });
  // 2026-01-05 is a Monday
  const labels = Array.from({ length: 7 }, (_, i) =>
    fmt.format(new Date(2026, 0, 5 + i, 12, 0, 0)),
  );
  weekdayShortsCache.set(locale, labels);
  return labels;
}

export function formatFullDate(input: Date | string, locale: Locale): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "";
  return getCachedDateTimeFormat(locale, "fullDate", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatShortDateChip(
  iso: string,
  locale: Locale,
): { day: string; month: string; weekday: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { day: "--", month: "---", weekday: "" };
  }
  return {
    day: String(date.getDate()),
    month: getCachedDateTimeFormat(locale, "monthShort", {
      month: "short",
    }).format(date),
    weekday: getCachedDateTimeFormat(locale, "weekdayShort", {
      weekday: "short",
    }).format(date),
  };
}

export function formatTimeRange(
  startAt: string,
  endAt: string,
  locale: Locale,
): string {
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "";

  const fmt = getCachedDateTimeFormat(locale, "time24h", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const startStr = fmt.format(start);
  const endStr = fmt.format(end);
  return locale === "th"
    ? `${startStr}–${endStr} น.`
    : `${startStr} – ${endStr}`;
}

/** Formats a Date into `YYYY-MM-DDTHH:mm` for `<input type="datetime-local">`. */
export function toDateTimeLocalValue(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Converts `<input type="datetime-local">` value into an ISO-8601 UTC string (or `""` if invalid). */
export function fromDateTimeLocalValue(value: string): string {
  if (!value.trim()) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

/** Builds default future start/end ISO strings (17:00–19:00 on target date or tomorrow). */
export function getDefaultEventDateRange(defaultDateKey?: string | null): {
  startAt: string;
  endAt: string;
} {
  const now = new Date();
  let target = defaultDateKey ? parseLocalDateKey(defaultDateKey) : null;

  if (target) {
    target.setHours(17, 0, 0, 0);
    // If chosen date at 17:00 is already in the past, push to next full hour + 1h
    if (target.getTime() <= now.getTime()) {
      target = new Date(now.getTime() + 60 * 60 * 1000);
      target.setMinutes(0, 0, 0);
    }
  } else {
    target = new Date(now);
    target.setDate(target.getDate() + 1);
    target.setHours(17, 0, 0, 0);
  }

  const end = new Date(target.getTime() + 2 * 60 * 60 * 1000);
  return {
    startAt: target.toISOString(),
    endAt: end.toISOString(),
  };
}
