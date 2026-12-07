"use client";

import { useEffect, useId, useMemo, useState } from "react";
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
  dotColor: string;
  barPalette: "coral" | "blue";
  getValue: (pt: DailyTrendPoint) => number;
}

const SERIES_CONFIGS: readonly SeriesConfig[] = [
  {
    key: "totalActions",
    dotColor: "#F97316",
    barPalette: "coral",
    getValue: (pt) => pt.totalActions,
  },
  {
    key: "pageViews",
    dotColor: "#3B82F6",
    barPalette: "blue",
    getValue: (pt) => pt.pageViews,
  },
  {
    key: "eventsRsvps",
    dotColor: "#10B981",
    barPalette: "blue",
    getValue: (pt) => pt.eventsCreated + pt.rsvps,
  },
  {
    key: "posts",
    dotColor: "#A855F7",
    barPalette: "blue",
    getValue: (pt) => pt.posts,
  },
  {
    key: "messages",
    dotColor: "#38BDF8",
    barPalette: "blue",
    getValue: (pt) => pt.messages,
  },
  {
    key: "listings",
    dotColor: "#F59E0B",
    barPalette: "coral",
    getValue: (pt) => pt.listings,
  },
  {
    key: "reports",
    dotColor: "#F43F5E",
    barPalette: "coral",
    getValue: (pt) => pt.reports,
  },
];

function formatShortAxisDate(dateStr: string, locale: Locale): string {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
  }).format(date);
}

/**
 * Generates a smooth monotone-clamped cubic Bézier SVG path through points
 * so spline curves never overshoot below baseline or above the plot ceiling.
 */
function buildSmoothSplinePath(
  points: readonly { x: number; y: number }[],
  minY: number,
  maxY: number,
): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  }

  const clampY = (val: number) => Math.max(minY, Math.min(maxY, val));
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  return d;
}

// ============================================================================
// 1. HeroSplineAreaChart (CryptoLink-inspired glowing spline spotlight)
// ============================================================================

export interface HeroSplineAreaChartProps {
  data: readonly DailyTrendPoint[];
  locale: Locale;
  unitLabel: string;
}

export function HeroSplineAreaChart({
  data,
  locale,
  unitLabel,
}: HeroSplineAreaChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const uid = useId().replace(/:/g, "");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    const width = 480;
    const height = 148;
    const padX = 8;
    const padTop = 18;
    const padBottom = 14;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const values = data.map((d) => d.totalActions);
    const maxVal = Math.max(4, ...values);

    const points = data.map((pt, idx) => {
      const x =
        data.length <= 1
          ? padX + plotW / 2
          : padX + (idx / (data.length - 1)) * plotW;
      const y = padTop + plotH - (Math.max(0, pt.totalActions) / maxVal) * plotH;
      return { x, y, pt };
    });

    const linePath = buildSmoothSplinePath(points, padTop, padTop + plotH);
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : "";

    return { width, height, padX, padTop, plotW, plotH, points, linePath, areaPath };
  }, [data]);

  if (data.length === 0) return null;

  const activeIdx =
    hoveredIdx !== null && hoveredIdx < chart.points.length
      ? hoveredIdx
      : chart.points.length - 1;
  const active = chart.points[activeIdx];
  const strokeColor = isDark ? "#60A5FA" : "#2563EB";
  const areaColor = isDark ? "#3B82F6" : "#2563EB";
  const seriesKey = `${data.length}-${data[0]?.date ?? ""}-${data[data.length - 1]?.date ?? ""}`;

  return (
    <div className="space-y-2">
      {/* Subtle Live Focus Readout */}
      {active && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="font-medium tabular-nums">
            {formatShortAxisDate(active.pt.date, locale)} · {active.pt.date}
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-blue-500"
            />
            {active.pt.totalActions} {unitLabel}
          </span>
        </div>
      )}

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          role="img"
          aria-label={unitLabel}
          className="h-[136px] w-full select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={`hero-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={areaColor}
                stopOpacity={isDark ? "0.28" : "0.16"}
              />
              <stop
                offset="100%"
                stopColor={areaColor}
                stopOpacity="0"
              />
            </linearGradient>
            <filter
              id={`hero-glow-${uid}`}
              x="-10%"
              y="-30%"
              width="120%"
              height="160%"
            >
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle Baseline Rule */}
          <line
            x1={chart.padX}
            x2={chart.width - chart.padX}
            y1={chart.padTop + chart.plotH}
            y2={chart.padTop + chart.plotH}
            stroke={isDark ? "rgba(255,255,255,0.06)" : "#E4E4E7"}
            strokeWidth="1"
          />

          {/* Soft Gradient Area (gentle fade-in) */}
          {chart.areaPath && (
            <path
              key={`area-${seriesKey}`}
              d={chart.areaPath}
              fill={`url(#hero-grad-${uid})`}
              className="ops-area-fade"
            />
          )}

          {/* Luminous Smooth Spline (smooth stroke-dashoffset draw) */}
          {chart.linePath && (
            <path
              key={`line-${seriesKey}`}
              d={chart.linePath}
              pathLength={1}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter={isDark ? `url(#hero-glow-${uid})` : undefined}
              className="ops-spline-draw"
            />
          )}

          {/* Interactive Crosshair & Breathing Active Halo Dot (smooth glide) */}
          {active && (
            <>
              <g
                style={{
                  transform: `translateX(${active.x.toFixed(1)}px)`,
                  transition: "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <line
                  x1={0}
                  x2={0}
                  y1={chart.padTop}
                  y2={chart.padTop + chart.plotH}
                  stroke={
                    isDark ? "rgba(255,255,255,0.16)" : "rgba(9,9,11,0.14)"
                  }
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              </g>
              <g
                style={{
                  transform: `translate(${active.x.toFixed(1)}px, ${active.y.toFixed(1)}px)`,
                  transition: "transform 150ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <circle
                  cx={0}
                  cy={0}
                  r="8.5"
                  fill={strokeColor}
                  className="ops-halo-breathe"
                />
                <circle
                  cx={0}
                  cy={0}
                  r="4"
                  fill={isDark ? "#FAFAFA" : "#FFFFFF"}
                  stroke={strokeColor}
                  strokeWidth="2.2"
                />
              </g>
            </>
          )}

          {/* Hover / Focus Hit Slices */}
          {chart.points.map((pt, idx) => {
            const sliceW =
              chart.points.length > 1
                ? chart.plotW / (chart.points.length - 1)
                : chart.plotW;
            const x = Math.max(chart.padX, pt.x - sliceW / 2);
            return (
              <rect
                key={pt.pt.date}
                x={x}
                y={0}
                width={sliceW}
                height={chart.height}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
                className="cursor-crosshair"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ============================================================================
// 2. MiniSparkline (CryptoLink-inspired crisp sparkline card curve)
// ============================================================================

export type SparklineAccent = "blue" | "emerald" | "rose" | "amber" | "white";

const SPARKLINE_PALETTES: Record<
  SparklineAccent,
  { light: string; dark: string }
> = {
  blue: { light: "#2563EB", dark: "#60A5FA" },
  emerald: { light: "#059669", dark: "#34D399" },
  rose: { light: "#E11D48", dark: "#FB7185" },
  amber: { light: "#D97706", dark: "#FB923C" },
  white: { light: "#18181B", dark: "#FAFAFA" },
};

export interface MiniSparklineProps {
  values: readonly number[];
  accent?: SparklineAccent;
  label?: string;
  className?: string;
}

export function MiniSparkline({
  values,
  accent = "blue",
  label = "Trend sparkline",
  className,
}: MiniSparklineProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const uid = useId().replace(/:/g, "");

  const stroke = isDark
    ? SPARKLINE_PALETTES[accent].dark
    : SPARKLINE_PALETTES[accent].light;

  const { linePath, areaPath, lastPt } = useMemo(() => {
    const safe = values.length >= 2 ? values : [0, values[0] ?? 0];
    const width = 220;
    const height = 56;
    const padX = 6;
    const padTop = 8;
    const padBottom = 6;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const min = Math.min(...safe);
    const max = Math.max(...safe);
    const span = Math.max(1, max - min);

    const pts = safe.map((v, i) => ({
      x: padX + (i / (safe.length - 1)) * plotW,
      y:
        max === min
          ? padTop + plotH * 0.55
          : padTop + plotH - ((v - min) / span) * plotH,
    }));

    const line = buildSmoothSplinePath(pts, padTop, padTop + plotH);
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;
    return { linePath: line, areaPath: area, lastPt: pts[pts.length - 1] };
  }, [values]);

  return (
    <svg
      viewBox="0 0 220 56"
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
      className={cn("h-14 w-full select-none", className)}
    >
      <defs>
        <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor={stroke}
            stopOpacity={isDark ? "0.24" : "0.14"}
          />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>

      <path d={areaPath} fill={`url(#spark-${uid})`} className="ops-area-fade" />
      <path
        key={`spark-line-${values.length}`}
        d={linePath}
        pathLength={1}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="ops-spline-draw"
      />
      {lastPt && (
        <>
          <circle
            cx={lastPt.x}
            cy={lastPt.y}
            r="6"
            fill={stroke}
            className="ops-halo-breathe"
          />
          <circle
            cx={lastPt.x}
            cy={lastPt.y}
            r="3"
            fill={isDark ? "#FAFAFA" : "#FFFFFF"}
            stroke={stroke}
            strokeWidth="1.8"
          />
        </>
      )}
    </svg>
  );
}

// ============================================================================
// 3. GlowingBarFlowChart (Fintrixity-inspired Cash Flow vertical bar spotlight)
// ============================================================================

export interface GlowingBarFlowChartProps {
  data: readonly DailyTrendPoint[];
  locale: Locale;
  seriesLabels: Record<TrendSeriesKey, string>;
  totalWindowLabel: string;
  noDataLabel: string;
}

export function GlowingBarFlowChart({
  data,
  locale,
  seriesLabels,
  totalWindowLabel,
  noDataLabel,
}: GlowingBarFlowChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const uid = useId().replace(/:/g, "");
  const [selectedMetric, setSelectedMetric] =
    useState<TrendSeriesKey>("totalActions");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeConfig =
    SERIES_CONFIGS.find((s) => s.key === selectedMetric) ?? SERIES_CONFIGS[0];

  const peakIdx = useMemo(() => {
    if (data.length === 0) return 0;
    let bestIdx = data.length - 1;
    let bestVal = -1;
    data.forEach((pt, idx) => {
      const val = activeConfig.getValue(pt);
      if (val >= bestVal) {
        bestVal = val;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [data, activeConfig]);

  const metricTotal = useMemo(
    () => data.reduce((sum, pt) => sum + activeConfig.getValue(pt), 0),
    [data, activeConfig],
  );

  const chart = useMemo(() => {
    const width = 680;
    const height = 248;
    const padLeft = 36;
    const padRight = 14;
    const padTop = 22;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const rawMax = Math.max(0, ...data.map((pt) => activeConfig.getValue(pt)));
    const maxY = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4;
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      value: Math.round(maxY * r),
      y: padTop + plotH * (1 - r),
    }));

    const count = Math.max(1, data.length);
    const slotW = plotW / count;
    const barW = Math.max(
      6,
      Math.min(34, slotW * (count <= 8 ? 0.52 : count <= 15 ? 0.58 : 0.64)),
    );
    const radius = Math.min(8, barW / 2.2);

    const bars = data.map((pt, idx) => {
      const val = activeConfig.getValue(pt);
      const rawH = (Math.max(0, val) / maxY) * plotH;
      const barH = val > 0 ? Math.max(8, rawH) : 4;
      const cx = padLeft + slotW * (idx + 0.5);
      const x = cx - barW / 2;
      const y = padTop + plotH - barH;
      return { pt, idx, val, x, y, barW, barH, cx, slotX: padLeft + slotW * idx };
    });

    const labelStep = count <= 8 ? 1 : count <= 15 ? 2 : 5;
    const xTicks = bars.filter(
      (b) => b.idx === 0 || b.idx === count - 1 || b.idx % labelStep === 0,
    );

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      plotW,
      plotH,
      slotW,
      radius,
      yTicks,
      bars,
      xTicks,
    };
  }, [data, activeConfig]);

  if (data.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
        {noDataLabel}
      </p>
    );
  }

  const effectiveIdx =
    hoveredIdx !== null && hoveredIdx < data.length ? hoveredIdx : peakIdx;
  const activePoint = data[effectiveIdx];
  const activeBar = chart.bars[effectiveIdx];
  const isCoral = activeConfig.barPalette === "coral";

  return (
    <div data-testid="admin-trend-chart" className="space-y-3">
      {/* Interactive Metric Pills + Window Total */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SERIES_CONFIGS.map((s) => {
          const selected = selectedMetric === s.key;
          return (
            <button
              key={s.key}
              type="button"
              data-testid={`trend-toggle-${s.key}`}
              aria-pressed={selected}
              onClick={() => {
                setSelectedMetric(s.key);
                setHoveredIdx(null);
              }}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors",
                selected
                  ? "border-zinc-900 bg-zinc-950 text-white dark:border-white/20 dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200 bg-zinc-100/80 text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-950 dark:border-white/[0.07] dark:bg-[#18181D] dark:text-zinc-400 dark:hover:bg-[#1F1F26] dark:hover:text-zinc-100",
              )}
            >
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: s.dotColor }}
              />
              <span>{seriesLabels[s.key]}</span>
            </button>
          );
        })}

        <span className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-100 px-2.5 text-[11px] font-semibold tabular-nums text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
          {metricTotal} {totalWindowLabel}
        </span>
      </div>

      {/* Frosted Active Day Inspector Strip (Zero Clipping at All Widths) */}
      {activePoint && (
        <div
          data-testid="trend-inspector-bar"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[10px] border border-zinc-200/90 bg-zinc-50/90 px-3.5 py-2.5 text-xs backdrop-blur-md transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#18181D]/95"
        >
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{
                backgroundColor: isCoral ? "#F97316" : "#3B82F6",
              }}
            />
            <span className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
              {formatShortAxisDate(activePoint.date, locale)}
            </span>
            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              {activePoint.date}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
            <span>
              {seriesLabels.pageViews}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.pageViews}
              </strong>
            </span>
            <span>
              {seriesLabels.eventsRsvps}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.eventsCreated + activePoint.rsvps}
              </strong>
            </span>
            <span>
              {seriesLabels.posts}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.posts}
              </strong>
            </span>
            <span>
              {seriesLabels.messages}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.messages}
              </strong>
            </span>
            <span>
              {seriesLabels.listings}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.listings}
              </strong>
            </span>
            <span>
              {seriesLabels.reports}:{" "}
              <strong className="font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {activePoint.reports}
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Glowing Bar Flow SVG */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          role="img"
          aria-label={seriesLabels[selectedMetric]}
          className="h-auto w-full select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            {/* Matte Resting Bar Gradient */}
            <linearGradient id={`bar-rest-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isDark ? "#2A2A33" : "#D4D4D8"}
              />
              <stop
                offset="100%"
                stopColor={isDark ? "#18181D" : "#EFEFF1"}
              />
            </linearGradient>

            {/* Luminous Coral Spotlight Bar Gradient */}
            <linearGradient id={`bar-coral-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FED7AA" />
              <stop offset="32%" stopColor="#FB923C" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>

            {/* Luminous Electric Blue Spotlight Bar Gradient */}
            <linearGradient id={`bar-blue-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#BFDBFE" />
              <stop offset="35%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>

            {/* Subtle Ambient Bar Glow */}
            <filter
              id={`bar-glow-${uid}`}
              x="-40%"
              y="-20%"
              width="180%"
              height="140%"
            >
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle Dashed Horizontal Reference Lines */}
          {chart.yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={chart.padLeft}
                x2={chart.width - chart.padRight}
                y1={tick.y}
                y2={tick.y}
                stroke={isDark ? "rgba(255,255,255,0.06)" : "#E4E4E7"}
                strokeDasharray={tick.value === 0 ? undefined : "4 4"}
                strokeWidth="1"
              />
              <text
                x={chart.padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="10.5"
                fill={isDark ? "#71717A" : "#71717A"}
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
              x={tick.cx}
              y={chart.height - 9}
              textAnchor="middle"
              fontSize="10.5"
              fill={
                tick.idx === effectiveIdx
                  ? isDark
                    ? "#FAFAFA"
                    : "#09090B"
                  : "#71717A"
              }
              fontWeight={tick.idx === effectiveIdx ? "600" : "400"}
            >
              {formatShortAxisDate(tick.pt.date, locale)}
            </text>
          ))}

          {/* Vertical Bars (staggered rise from baseline on window/metric change) */}
          <g key={`bars-${selectedMetric}-${data.length}`}>
            {chart.bars.map((bar) => {
              const isActive = bar.idx === effectiveIdx;
              const fillId = isActive
                ? isCoral
                  ? `url(#bar-coral-${uid})`
                  : `url(#bar-blue-${uid})`
                : `url(#bar-rest-${uid})`;

              return (
                <g key={bar.pt.date}>
                  <rect
                    x={bar.x}
                    y={bar.y}
                    width={bar.barW}
                    height={bar.barH}
                    rx={chart.radius}
                    fill={fillId}
                    filter={
                      isActive && isDark ? `url(#bar-glow-${uid})` : undefined
                    }
                    style={{
                      animationDelay: `${Math.min(bar.idx, 18) * 30}ms`,
                    }}
                    className="ops-bar-rise transition-all duration-200 ease-out motion-reduce:transition-none"
                  />
                  {isActive && (
                    <circle
                      cx={bar.cx}
                      cy={Math.max(10, bar.y - 7)}
                      r="3.2"
                      fill={isCoral ? "#FB923C" : "#60A5FA"}
                      className="ops-halo-breathe"
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* Compact Value Tag Over Active Bar */}
          {activeBar && (
            <text
              x={activeBar.cx}
              y={Math.max(12, activeBar.y - 14)}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fill={isDark ? "#FAFAFA" : "#09090B"}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {activeBar.val}
            </text>
          )}

          {/* Accessible Hit Targets (1 per day, preserving E2E keyboard & hover contracts) */}
          {chart.bars.map((bar) => (
            <rect
              key={`hit-${bar.pt.date}`}
              x={bar.slotX}
              y={chart.padTop}
              width={chart.slotW}
              height={chart.plotH}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${bar.pt.date}: ${bar.val}`}
              onMouseEnter={() => setHoveredIdx(bar.idx)}
              onFocus={() => setHoveredIdx(bar.idx)}
              onClick={() => setHoveredIdx(bar.idx)}
              className="cursor-pointer outline-none"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

// ============================================================================
// 4. SegmentedTickBar (Taskplus-inspired `|||||||||||| 14/20` micro-tick meter)
// ============================================================================

export type TickBarTone = "white" | "blue" | "coral" | "emerald" | "rose";

const TICK_TONE_CLASSES: Record<TickBarTone, string> = {
  white: "bg-zinc-900 dark:bg-zinc-100",
  blue: "bg-blue-600 dark:bg-blue-400",
  coral: "bg-orange-500 dark:bg-orange-400",
  emerald: "bg-emerald-600 dark:bg-emerald-400",
  rose: "bg-rose-600 dark:bg-rose-400",
};

export interface SegmentedTickBarProps {
  /** Ratio between 0 and 1. */
  ratio: number;
  /** Number of vertical micro-ticks (default 18). */
  segments?: number;
  tone?: TickBarTone;
  /** Optional secondary color for the remaining portion (useful for Dual-Mode split). */
  remainderToneClass?: string;
  label?: string;
  valueText?: string;
  className?: string;
}

export function SegmentedTickBar({
  ratio,
  segments = 18,
  tone = "white",
  remainderToneClass,
  label,
  valueText,
  className,
}: SegmentedTickBarProps) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const filledCount =
    clamped === 0 ? 0 : Math.max(1, Math.round(clamped * segments));

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(clamped * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="flex items-center gap-[3px]"
      >
        {Array.from({ length: segments }).map((_, idx) => {
          const filled = idx < filledCount;
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={
                filled
                  ? { animationDelay: `${Math.min(idx, 20) * 18}ms` }
                  : undefined
              }
              className={cn(
                "h-3.5 w-[3px] rounded-full transition-colors duration-200 motion-reduce:transition-none",
                filled
                  ? cn(TICK_TONE_CLASSES[tone], "ops-tick-pop")
                  : (remainderToneClass ?? "bg-zinc-200 dark:bg-white/[0.1]"),
              )}
            />
          );
        })}
      </div>
      {valueText && (
        <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
          {valueText}
        </span>
      )}
    </div>
  );
}

export interface SegmentedTickItem {
  key: string;
  label: string;
  count: number;
  sublabel?: string;
}

export interface SegmentedTickListProps {
  items: readonly SegmentedTickItem[];
  total?: number;
  maxItems?: number;
  emptyLabel?: string;
  tone?: TickBarTone;
  segments?: number;
}

export function SegmentedTickList({
  items,
  total,
  maxItems,
  emptyLabel = "No data yet.",
  tone = "blue",
  segments = 16,
}: SegmentedTickListProps) {
  const visible =
    typeof maxItems === "number" ? items.slice(0, maxItems) : items;

  if (visible.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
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
        const sharePct = Math.round((item.count / denominator) * 100);
        return (
          <li
            key={item.key}
            className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
          >
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {item.label}
              {item.sublabel && (
                <span className="ml-1.5 text-[11px] font-normal text-zinc-400 dark:text-zinc-500">
                  {item.sublabel}
                </span>
              )}
            </span>

            <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
              <SegmentedTickBar
                ratio={item.count / maxCount}
                segments={segments}
                tone={tone}
                label={item.label}
              />
              <span className="min-w-[54px] text-right text-xs font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {item.count}{" "}
                <span className="font-normal text-zinc-500 dark:text-zinc-400">
                  ({sharePct}%)
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ============================================================================
// 5. MinimalDonutChart (Thin 8px stroke ring, monochrome track, dot legend)
// ============================================================================

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface MinimalDonutChartProps {
  segments: readonly DonutSegment[];
  centerValue: string;
  centerLabel: string;
  emptyLabel?: string;
}

export function MinimalDonutChart({
  segments,
  centerValue,
  centerLabel,
  emptyLabel = "No data",
}: MinimalDonutChartProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [swept, setSwept] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setSwept(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const radius = 48;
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
      <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
        {emptyLabel}
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative size-28 shrink-0">
        <svg
          viewBox="0 0 120 120"
          className="size-full -rotate-90"
          role="img"
          aria-label={`${centerLabel}: ${centerValue}`}
        >
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={isDark ? "rgba(255,255,255,0.06)" : "#ECECEF"}
            strokeWidth="8"
          />
          {computedArcs.map(({ segment, dash, offset }) =>
            dash > 0 ? (
              <circle
                key={segment.key}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={
                  swept
                    ? `${Math.max(0, dash - 3)} ${circumference}`
                    : `0 ${circumference}`
                }
                strokeDashoffset={swept ? offset : 0}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-[550ms] ease-out motion-reduce:transition-none"
              />
            ) : null,
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-base leading-tight font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
            {centerValue}
          </span>
          <span className="mt-0.5 max-w-[72px] truncate text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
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
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                  {seg.label}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                {seg.value}{" "}
                <span className="font-normal text-zinc-500 dark:text-zinc-400">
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
