"use client";

import { useId, useMemo, useState } from "react";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import type { DailyTrendPoint, Locale } from "@/types";

export type TrendSeriesKey =
  | "totalActions"
  | "pageViews"
  | "eventsRsvps"
  | "posts"
  | "messages"
  | "listings"
  | "reports";

interface SeriesConfig {
  key: TrendSeriesKey;
  color: string;
  darkColor: string;
  getValue: (pt: DailyTrendPoint) => number;
}

const SERIES_CONFIGS: readonly SeriesConfig[] = [
  {
    key: "totalActions",
    color: "#17468C",
    darkColor: "#60A5FA",
    getValue: (pt) => pt.totalActions,
  },
  {
    key: "pageViews",
    color: "#0D9488",
    darkColor: "#2DD4BF",
    getValue: (pt) => pt.pageViews,
  },
  {
    key: "eventsRsvps",
    color: "#B88A1E",
    darkColor: "#FAC334",
    getValue: (pt) => pt.eventsCreated + pt.rsvps,
  },
  {
    key: "posts",
    color: "#059669",
    darkColor: "#34D399",
    getValue: (pt) => pt.posts,
  },
  {
    key: "messages",
    color: "#4338CA",
    darkColor: "#818CF8",
    getValue: (pt) => pt.messages,
  },
  {
    key: "listings",
    color: "#0284C7",
    darkColor: "#38BDF8",
    getValue: (pt) => pt.listings,
  },
  {
    key: "reports",
    color: "#E11D48",
    darkColor: "#FB7185",
    getValue: (pt) => pt.reports,
  },
];

const DARK_SEGMENT_COLOR_MAP: Record<string, string> = {
  "#17468C": "#3B82F6",
  "#0D9488": "#2DD4BF",
  "#4338CA": "#818CF8",
  "#B88A1E": "#FAC334",
};

function formatShortAxisDate(dateStr: string, locale: Locale): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
  }).format(date);
}

export interface MultiSeriesTrendChartProps {
  data: readonly DailyTrendPoint[];
  locale: Locale;
  seriesLabels: Record<TrendSeriesKey, string>;
  totalWindowLabel: string;
  noDataLabel: string;
}

/**
 * Zero-dependency responsive SVG multi-series area/line chart with interactive
 * series toggles and hover/touch/keyboard day inspection.
 */
export function MultiSeriesTrendChart({
  data,
  locale,
  seriesLabels,
  totalWindowLabel,
  noDataLabel,
}: MultiSeriesTrendChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const gradId = useId();
  const [activeKeys, setActiveKeys] = useState<TrendSeriesKey[]>([
    "totalActions",
    "pageViews",
    "eventsRsvps",
    "messages",
  ]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const seriesColor = (s: SeriesConfig) => (isDark ? s.darkColor : s.color);

  const activeSeries = useMemo(
    () => SERIES_CONFIGS.filter((s) => activeKeys.includes(s.key)),
    [activeKeys],
  );

  const toggleSeries = (key: TrendSeriesKey) => {
    setActiveKeys((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key];
    });
  };

  const totalActionsInWindow = useMemo(
    () => data.reduce((sum, d) => sum + d.totalActions, 0),
    [data],
  );

  const chart = useMemo(() => {
    const width = 820;
    const height = 250;
    const padLeft = 40;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let rawMax = 0;
    for (const pt of data) {
      for (const s of activeSeries) {
        const v = s.getValue(pt);
        if (v > rawMax) rawMax = v;
      }
    }
    const maxY = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4;
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: Math.round(maxY * ratio),
      y: padTop + plotH * (1 - ratio),
    }));

    const count = data.length;
    const xFor = (idx: number) =>
      count <= 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (count - 1)) * plotW;
    const yFor = (val: number) =>
      padTop + plotH - (Math.max(0, val) / maxY) * plotH;

    const lines = activeSeries.map((s) => {
      const points = data.map((pt, idx) => ({
        x: xFor(idx),
        y: yFor(s.getValue(pt)),
        val: s.getValue(pt),
      }));
      const linePath = points
        .map(
          (p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
        )
        .join(" ");
      const areaPath =
        points.length > 0
          ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
          : "";
      return { series: s, points, linePath, areaPath };
    });

    const labelStep = count <= 8 ? 1 : count <= 15 ? 2 : 5;
    const xTicks = data
      .map((pt, idx) => ({
        idx,
        x: xFor(idx),
        label: formatShortAxisDate(pt.date, locale),
      }))
      .filter(
        (t) =>
          t.idx === 0 || t.idx === count - 1 || t.idx % labelStep === 0,
      );

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      yTicks,
      xTicks,
      lines,
      xFor,
    };
  }, [data, activeSeries, locale]);

  if (data.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        {noDataLabel}
      </p>
    );
  }

  const effectiveIdx =
    focusedIndex !== null && focusedIndex < data.length
      ? focusedIndex
      : data.length - 1;
  const activePoint = data[effectiveIdx];

  return (
    <div data-testid="admin-trend-chart" className="space-y-4">
      {/* Interactive Metric Toggle Pills + Window Total */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {SERIES_CONFIGS.map((s) => {
            const selected = activeKeys.includes(s.key);
            const swatch = seriesColor(s);
            return (
              <button
                key={s.key}
                type="button"
                data-testid={`trend-toggle-${s.key}`}
                aria-pressed={selected}
                onClick={() => toggleSeries(s.key)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                  selected
                    ? "border-slate-300 bg-slate-900 text-white dark:border-[#3B82F6]/45 dark:bg-[#1E2D4D] dark:text-slate-100"
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-400 dark:hover:bg-[#1E2D4D] dark:hover:text-slate-100",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: swatch }}
                />
                <span>{seriesLabels[s.key]}</span>
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center rounded-full bg-[#EEF4FC] px-3 py-1 text-xs font-semibold tabular-nums text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
          {totalActionsInWindow} {totalWindowLabel}
        </span>
      </div>

      {/* Selected / Hovered Day Inspector Strip (Zero Clipping on Any Screen Width) */}
      {activePoint && (
        <div
          data-testid="trend-inspector-bar"
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs dark:border-[#1F2E4A] dark:bg-[#17223B]"
        >
          <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatShortAxisDate(activePoint.date, locale)} ({activePoint.date})
          </span>
          {activeSeries.map((s) => (
            <span
              key={s.key}
              className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: seriesColor(s) }}
              />
              <span className="text-slate-500 dark:text-slate-400">
                {seriesLabels[s.key]}:
              </span>
              <strong className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {s.getValue(activePoint)}
              </strong>
            </span>
          ))}
        </div>
      )}

      {/* Responsive SVG Plot */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          role="img"
          aria-label={seriesLabels.totalActions}
          className="h-auto w-full select-none"
          onMouseLeave={() => setFocusedIndex(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isDark ? "#3B82F6" : "#17468C"}
                stopOpacity={isDark ? "0.28" : "0.18"}
              />
              <stop
                offset="100%"
                stopColor={isDark ? "#3B82F6" : "#17468C"}
                stopOpacity="0.01"
              />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y Labels */}
          {chart.yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={chart.padLeft}
                x2={chart.width - chart.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke={isDark ? "#1F2E4A" : "#E2E8F0"}
                strokeDasharray={tick.value === 0 ? undefined : "4 4"}
                strokeWidth="1"
              />
              <text
                x={chart.padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="11"
                fill={isDark ? "#94A3B8" : "#64748B"}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {tick.value}
              </text>
            </g>
          ))}

          {/* X-Axis Labels */}
          {chart.xTicks.map((tick) => (
            <text
              key={tick.idx}
              x={tick.x}
              y={chart.height - 10}
              textAnchor="middle"
              fontSize="11"
              fill={isDark ? "#94A3B8" : "#64748B"}
            >
              {tick.label}
            </text>
          ))}

          {/* Primary Series Area Fill */}
          {chart.lines[0] && (
            <path d={chart.lines[0].areaPath} fill={`url(#${gradId})`} />
          )}

          {/* Series Lines */}
          {chart.lines.map(({ series, linePath }) => (
            <path
              key={series.key}
              d={linePath}
              fill="none"
              stroke={seriesColor(series)}
              strokeWidth={series.key === "totalActions" ? 2.4 : 1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Active Crosshair Vertical Line */}
          <line
            x1={chart.xFor(effectiveIdx)}
            x2={chart.xFor(effectiveIdx)}
            y1={chart.padTop}
            y2={chart.padTop + chart.plotH}
            stroke={isDark ? "#475569" : "#94A3B8"}
            strokeDasharray="3 3"
            strokeWidth="1.2"
          />

          {/* Active Data Dots */}
          {chart.lines.map(({ series, points }) => {
            const pt = points[effectiveIdx];
            if (!pt) return null;
            return (
              <circle
                key={`dot-${series.key}`}
                cx={pt.x}
                cy={pt.y}
                r={series.key === "totalActions" ? 4.5 : 3.5}
                fill={isDark ? "#0F172A" : "#FFFFFF"}
                stroke={seriesColor(series)}
                strokeWidth="2.2"
              />
            );
          })}

          {/* Interactive Column Hit Targets for Hover/Click/Keyboard */}
          {data.map((pt, idx) => {
            const sliceW =
              data.length > 1 ? chart.plotW / (data.length - 1) : chart.plotW;
            const x = Math.max(chart.padLeft, chart.xFor(idx) - sliceW / 2);
            return (
              <rect
                key={pt.date}
                x={x}
                y={chart.padTop}
                width={sliceW}
                height={chart.plotH}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${pt.date}: ${pt.totalActions}`}
                onMouseEnter={() => setFocusedIndex(idx)}
                onFocus={() => setFocusedIndex(idx)}
                onClick={() => setFocusedIndex(idx)}
                className="cursor-pointer outline-none"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface DonutBreakdownChartProps {
  segments: readonly DonutSegment[];
  centerValue: string;
  centerLabel: string;
  emptyLabel?: string;
}

/**
 * Clean zero-dependency SVG donut breakdown with center KPI & accessible legend.
 */
export function DonutBreakdownChart({
  segments,
  centerValue,
  centerLabel,
  emptyLabel = "No data",
}: DonutBreakdownChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const resolveSegColor = (c: string) =>
    isDark ? (DARK_SEGMENT_COLOR_MAP[c.toUpperCase()] ?? c) : c;
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  const computedArcs = segments.reduce<
    { segment: DonutSegment; dash: number; offset: number }[]
  >((acc, seg) => {
    const val = Math.max(0, seg.value);
    const ratio = total > 0 ? val / total : 0;
    const dash = ratio * circumference;
    const prevSum = acc.reduce((s, item) => s + item.dash, 0);
    acc.push({ segment: seg, dash, offset: -prevSum });
    return acc;
  }, []);

  if (total === 0) {
    return (
      <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        {emptyLabel}
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative size-32 shrink-0">
        <svg
          viewBox="0 0 132 132"
          className="size-full -rotate-90"
          role="img"
          aria-label={`${centerLabel}: ${centerValue}`}
        >
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke={isDark ? "#17223B" : "#EEF2F7"}
            strokeWidth="15"
          />
          {computedArcs.map(({ segment, dash, offset }) =>
            dash > 0 ? (
              <circle
                key={segment.key}
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={resolveSegColor(segment.color)}
                strokeWidth="15"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-300 motion-reduce:transition-none"
              />
            ) : null,
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg leading-tight font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {centerValue}
          </span>
          <span className="mt-0.5 max-w-[78px] truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {centerLabel}
          </span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <li
              key={seg.key}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: resolveSegColor(seg.color) }}
                />
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {seg.label}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {seg.value}{" "}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  ({pct}%)
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface HorizontalBarItem {
  key: string;
  label: string;
  count: number;
  sublabel?: string;
  color?: string;
}

export interface HorizontalBarBreakdownProps {
  items: readonly HorizontalBarItem[];
  total?: number;
  maxItems?: number;
  emptyLabel?: string;
  barColorClass?: string;
}

/**
 * Clean animated-width horizontal bar breakdown list with counts and % share.
 */
export function HorizontalBarBreakdown({
  items,
  total,
  maxItems,
  emptyLabel = "No data yet.",
  barColorClass = "bg-[#17468C] dark:bg-[#3B82F6]",
}: HorizontalBarBreakdownProps) {
  const visible =
    typeof maxItems === "number" ? items.slice(0, maxItems) : items;

  if (visible.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        {emptyLabel}
      </p>
    );
  }

  const maxCount = Math.max(1, ...visible.map((i) => i.count));
  const denominator =
    total !== undefined && total > 0
      ? total
      : Math.max(
          1,
          items.reduce((sum, i) => sum + i.count, 0),
        );

  return (
    <ul className="space-y-2.5">
      {visible.map((item) => {
        const widthPct = Math.max(4, Math.round((item.count / maxCount) * 100));
        const sharePct = Math.round((item.count / denominator) * 100);
        return (
          <li key={item.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-300">
                {item.label}
                {item.sublabel && (
                  <span className="ml-1.5 text-[11px] font-normal text-slate-400 dark:text-slate-500">
                    {item.sublabel}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {item.count}{" "}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  ({sharePct}%)
                </span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2F7] dark:bg-[#17223B]">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none",
                  !item.color && barColorClass,
                )}
                style={{
                  width: `${widthPct}%`,
                  ...(item.color ? { backgroundColor: item.color } : {}),
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
