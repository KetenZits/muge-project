"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminGate } from "@/components/admin/admin-access-gate";
import { ADMIN_BASE_PATH } from "@/components/admin/admin-shell";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  isOpsCacheUsable,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  AdminOverviewStats,
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  CommunityCategory,
  EventCategory,
  Locale,
  ReportPriority,
  TopActiveUserStat,
} from "@/types";
import {
  GlowingBarFlowChart,
  HeroSplineAreaChart,
  MinimalDonutChart,
  MiniSparkline,
  SegmentedTickBar,
  SegmentedTickList,
} from "./components/charts";
import {
  AnimatedNumber,
  BentoCard,
  buildBentoStyle,
  useBentoSpotlight,
} from "./components/ops-motion";
import { getInitials, triggerFileDownload } from "./utils";

const URL_DEFAULTS = { range: "14" };
const RANGE_OPTIONS: readonly (7 | 14 | 30)[] = [7, 14, 30];
const QUICK_AUDIT_CATEGORIES: readonly ("all" | AuditCategory)[] = [
  "all",
  "event",
  "chat",
  "report",
  "admin",
  "system",
];

function parseRangeDays(raw: string): 7 | 14 | 30 {
  if (raw === "7") return 7;
  if (raw === "30") return 30;
  return 14;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatLogTimestamp(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
}

function severityDotClass(severity: AuditSeverity): string {
  if (severity === "critical") return "bg-rose-500";
  if (severity === "warn") return "bg-orange-400";
  return "bg-emerald-500";
}

function severityPillClass(severity: AuditSeverity): string {
  if (severity === "critical") {
    return "border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (severity === "warn") {
    return "border-orange-200/80 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  return "border-zinc-200/90 bg-zinc-100 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300";
}

function LeaderboardUserRow({
  user,
  rank,
  actionsUnit,
}: {
  user: TopActiveUserStat;
  rank: number;
  actionsUnit: string;
}) {
  const avatarSrc = useMediaUrl(user.avatarUrl);
  const { t } = useTranslation();

  return (
    <li className="flex items-center justify-between gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-zinc-100/80 dark:hover:bg-white/[0.04]">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="w-4 shrink-0 text-center font-mono text-[11px] font-semibold tabular-nums text-zinc-400 dark:text-zinc-500">
          {rank}
        </span>
        <Avatar className="size-7 shrink-0 ring-1 ring-zinc-200 dark:ring-white/10">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-zinc-200 text-[10px] font-bold text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Link
              href={`/profile/${encodeURIComponent(user.username)}`}
              className="truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
            >
              {user.displayName}
            </Link>
            {user.moderationStatus !== "active" && (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.2 text-[10px] font-semibold",
                  user.moderationStatus === "suspended"
                    ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                    : "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1 rounded-full",
                    user.moderationStatus === "suspended"
                      ? "bg-rose-500"
                      : "bg-orange-400",
                  )}
                />
                {user.moderationStatus === "suspended"
                  ? t.admin.labels.suspendedStanding
                  : t.admin.labels.warnedStanding}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
            {user.faculty} · {t.common.yearPrefix} {user.year}
          </p>
        </div>
      </div>

      <span className="shrink-0 rounded-lg border border-zinc-200/80 bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-800 dark:border-white/[0.07] dark:bg-[#18181D] dark:text-zinc-200">
        {user.actionCount}{" "}
        <span className="font-normal text-zinc-500 dark:text-zinc-400">
          {actionsUnit}
        </span>
      </span>
    </li>
  );
}

export function AdminOverviewView() {
  const { t, locale } = useTranslation();
  const gate = useAdminGate();
  const [urlState, setUrlState] = useUrlState(URL_DEFAULTS);
  const rangeDays = parseRangeDays(urlState.range);

  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const [stats, setStats] = useState<AdminOverviewStats | null>(() => {
    const entry = useOpsCacheStore.getState().statsByRange[rangeDays];
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : null;
  });
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>(() => {
    const entry = useOpsCacheStore.getState().recentOverviewLogs;
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : [];
  });
  const [auditFilter, setAuditFilter] = useState<"all" | AuditCategory>("all");
  const [loading, setLoading] = useState(() => {
    const entry = useOpsCacheStore.getState().statsByRange[rangeDays];
    return !isOpsCacheUsable(entry, opsUserId);
  });
  const [exportingKind, setExportingKind] = useState<"json" | "csv" | null>(
    null,
  );
  const handleReportsSpotlight = useBentoSpotlight<HTMLAnchorElement>();

  useEffect(() => {
    if (!canFetchOps) return;
    let cancelled = false;

    void (async () => {
      const store = useOpsCacheStore.getState();
      const cachedStats = store.statsByRange[rangeDays];
      const cachedLogs = store.recentOverviewLogs;

      if (isOpsCacheUsable(cachedStats, opsUserId)) {
        setStats(cachedStats.data);
        setLoading(false);
      }
      if (isOpsCacheUsable(cachedLogs, opsUserId)) {
        setRecentLogs(cachedLogs.data);
      }

      const statsFresh = isOpsCacheFresh(cachedStats, opsUserId, dataRevision);
      const logsFresh = isOpsCacheFresh(cachedLogs, opsUserId, dataRevision);
      if (statsFresh && logsFresh) {
        setLoading(false);
        return;
      }

      const [statsRes, logsRes] = await Promise.all([
        statsFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `overview-stats:${opsUserId}:${rangeDays}:${dataRevision}`,
              () => adminService.getOverviewStats(rangeDays),
            ),
        logsFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `overview-recent-logs:${opsUserId}:${dataRevision}`,
              () => adminService.listLogs({ page: 1, pageSize: 20 }),
            ),
      ]);
      if (cancelled) return;

      if (statsRes?.success) {
        setStats(statsRes.data);
        useOpsCacheStore
          .getState()
          .setOverviewStats(rangeDays, statsRes.data, opsUserId, dataRevision);
      }
      if (logsRes?.success) {
        setRecentLogs(logsRes.data.items);
        useOpsCacheStore
          .getState()
          .setRecentOverviewLogs(logsRes.data.items, opsUserId, dataRevision);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [canFetchOps, opsUserId, rangeDays, dataRevision]);

  const filteredRecentLogs = useMemo(() => {
    const list =
      auditFilter === "all"
        ? recentLogs
        : recentLogs.filter((l) => l.category === auditFilter);
    return list.slice(0, 10);
  }, [recentLogs, auditFilter]);

  const handleExport = async (format: "json" | "csv") => {
    if (exportingKind) return;
    setExportingKind(format);
    try {
      const res = await adminService.exportDataset("stats", { rangeDays });
      if (!res.success) {
        toast.error(res.error.message || t.admin.exports.error);
        return;
      }

      if (format === "json") {
        triggerFileDownload(
          res.data.json,
          `${res.data.filenameBase}.json`,
          "application/json;charset=utf-8",
        );
        toast.success(t.admin.exports.successJson);
      } else {
        triggerFileDownload(
          res.data.csv ?? res.data.json,
          `${res.data.filenameBase}.csv`,
          "text/csv;charset=utf-8",
        );
        toast.success(t.admin.exports.successCsv);
      }

      bumpDataRevision();
    } finally {
      setExportingKind(null);
    }
  };

  if (loading && !stats) {
    return <PageSkeleton cards={6} columns={3} />;
  }

  if (!stats) {
    return (
      <div className="ops-card rounded-2xl p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
        {t.admin.labels.noDataYet}
      </div>
    );
  }

  const openAndInvestigating = stats.reports.open + stats.reports.investigating;
  const flaggedUsers = stats.users.warned + stats.users.suspended;
  const warnAndCriticalLogs =
    stats.logs.bySeverity.warn + stats.logs.bySeverity.critical;
  const totalGroupChats =
    stats.chat.eventGroupConversations + stats.chat.teamGroupConversations;
  const photoSharePct =
    stats.chat.totalMessages > 0
      ? Math.round((stats.chat.photoMessages / stats.chat.totalMessages) * 100)
      : 0;

  const totalCasualAll = stats.events.casual + stats.connect.casual;
  const totalSeriousAll = stats.events.serious + stats.connect.serious;
  const dualModeTotal = Math.max(1, totalCasualAll + totalSeriousAll);
  const casualEventRatio =
    stats.events.total > 0 ? stats.events.casual / stats.events.total : 0;
  const casualConnectRatio =
    stats.connect.totalListings > 0
      ? stats.connect.casual / stats.connect.totalListings
      : 0;

  const eventCategoryItems = stats.events.byCategory.map((item) => ({
    key: item.key,
    label: t.events.categories[item.key as EventCategory] ?? item.key,
    count: item.count,
  }));

  const yearBars = [1, 2, 3, 4, 5, 6].map((yr) => {
    const match = stats.users.byYear.find((y) => y.key === `Year ${yr}`);
    return { year: yr, count: match?.count ?? 0 };
  });
  const maxYearCount = Math.max(1, ...yearBars.map((y) => y.count));

  const reportPriorityOrder: readonly ReportPriority[] = [
    "critical",
    "high",
    "medium",
    "low",
  ];

  // Sparkline series derived strictly from live dailyTrends
  const viewsSpark = stats.dailyTrends.map((d) => d.pageViews);
  const eventsSpark = stats.dailyTrends.map((d) => d.eventsCreated + d.rsvps);
  const reportsSpark = stats.dailyTrends.map((d) => d.reports);

  return (
    <div data-testid="admin-overview-dashboard" className="space-y-5">
      {/* ====================================================================
          TOP HEADER & COMMAND STRIP
         ==================================================================== */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-[#FAFAFA] sm:text-2xl">
            {t.admin.nav.overview}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{t.admin.labels.telemetrySpotlightSubtitle}</span>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              ·
            </span>
            <span className="tabular-nums">
              {t.admin.labels.lastUpdatedPrefix}:{" "}
              <strong className="font-semibold text-zinc-700 dark:text-zinc-300">
                {formatLogTimestamp(stats.generatedAt, locale)}
              </strong>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Range Pill (?range=7|14|30) */}
          <div
            role="group"
            aria-label={t.admin.range.label}
            data-testid="admin-range-switcher"
            className="inline-flex rounded-[12px] border border-zinc-200/90 bg-zinc-100/90 p-1 dark:border-white/[0.08] dark:bg-[#141419]"
          >
            {RANGE_OPTIONS.map((days) => {
              const active = rangeDays === days;
              const shortLabel =
                days === 7
                  ? t.admin.range.short7
                  : days === 30
                    ? t.admin.range.short30
                    : t.admin.range.short14;
              return (
                <button
                  key={days}
                  type="button"
                  data-testid={`admin-range-${days}`}
                  aria-pressed={active}
                  onClick={() => setUrlState({ range: String(days) })}
                  className={cn(
                    "inline-flex min-h-9 items-center justify-center rounded-[8px] px-3 text-xs font-semibold tabular-nums transition-colors",
                    active
                      ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                      : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100",
                  )}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="admin-export-json-btn"
            disabled={exportingKind !== null}
            onClick={() => {
              void handleExport("json");
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100 disabled:opacity-55 dark:border-white/[0.09] dark:bg-[#141419] dark:text-zinc-200 dark:hover:border-white/15 dark:hover:bg-[#1C1C23]"
          >
            {exportingKind === "json" ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {exportingKind === "json"
                ? t.admin.exports.exporting
                : t.admin.exports.exportJson}
            </span>
          </button>

          <button
            type="button"
            data-testid="admin-export-csv-btn"
            disabled={exportingKind !== null}
            onClick={() => {
              void handleExport("csv");
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-55 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {exportingKind === "csv" ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {exportingKind === "csv"
                ? t.admin.exports.exporting
                : t.admin.exports.exportCsv}
            </span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          CONDITIONAL SLEEK URGENT MODERATION BANNER
         ==================================================================== */}
      {stats.reports.highOrCriticalOpen > 0 && (
        <BentoCard
          as="div"
          delayIndex={0}
          outerRadius={20}
          padPx={14}
          data-testid="admin-urgent-reports-banner"
          role="status"
          className="relative flex flex-col gap-3 overflow-hidden rounded-[20px] border-rose-200/90 px-4 py-3.5 dark:border-rose-500/25 sm:flex-row sm:items-center sm:justify-between"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-40 bg-gradient-to-r from-rose-500/[0.08] to-transparent dark:from-rose-500/[0.12]"
          />
          <div className="relative flex items-start gap-3">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.alertBanner.urgentPrefix}{" "}
                <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {stats.reports.highOrCriticalOpen}
                </span>{" "}
                {t.admin.alertBanner.urgentSuffix}
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.alertBanner.description}
              </p>
            </div>
          </div>

          <Link
            href={`${ADMIN_BASE_PATH}/reports`}
            className="relative inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <span>{t.admin.alertBanner.reviewCta}</span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </BentoCard>
      )}

      {/* ====================================================================
          ROWS 1 & 2 — ASYMMETRIC BENTO METRICS & FLOW (data-testid="admin-kpi-grid")
         ==================================================================== */}
      <div
        data-testid="admin-kpi-grid"
        aria-label={t.admin.nav.overview}
        className="space-y-4"
      >
        {/* ROW 1: Hero Spotlight Spline Card (5 cols) + 3 Sparkline Cards (7 cols) */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left: Hero Platform Telemetry Card (CryptoLink My Balance) */}
          <BentoCard
            delayIndex={1}
            outerRadius={22}
            padPx={20}
            data-testid="kpi-telemetry"
            className="flex flex-col justify-between gap-4 rounded-[22px] p-5 sm:p-6 xl:col-span-5"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-blue-500"
                  />
                  {t.admin.kpis.auditTelemetry}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                  +{stats.logs.last24h} {t.admin.kpis.last24hUnit}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-4xl font-bold tracking-[-0.035em] tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber value={stats.logs.total} />
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      warnAndCriticalLogs > 0 ? "bg-orange-400" : "bg-emerald-500",
                    )}
                  />
                  {warnAndCriticalLogs} {t.admin.kpis.warnCriticalUnit}
                </span>
              </div>
            </div>

            <HeroSplineAreaChart
              data={stats.dailyTrends}
              locale={locale}
              unitLabel={t.admin.labels.actionsUnit}
            />
          </BentoCard>

          {/* Right: 3 Side-by-Side Sparkline Cards (CryptoLink My Top Coins) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:col-span-7">
            {/* Sparkline Card 1: Students & Reach */}
            <BentoCard
              delayIndex={2}
              outerRadius={22}
              padPx={20}
              data-testid="kpi-students"
              className="flex flex-col justify-between gap-3 rounded-[22px] p-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.admin.kpis.students}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-zinc-300">
                    <span className="size-1.5 rounded-full bg-blue-500" aria-hidden="true" />
                    {stats.crossFacultyMetrics.crossFacultyEventParticipationRate}%
                  </span>
                </div>

                <p className="text-3xl font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber value={stats.users.total} />
                </p>

                <div className="space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <p className="tabular-nums">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.users.byFaculty.length}
                    </strong>{" "}
                    {t.admin.kpis.facultiesUnit} ·{" "}
                    <span
                      className={cn(
                        "font-semibold",
                        flaggedUsers > 0
                          ? "text-orange-600 dark:text-orange-400"
                          : "text-emerald-600 dark:text-emerald-400",
                      )}
                    >
                      {flaggedUsers > 0
                        ? `${flaggedUsers} ${t.admin.kpis.warnedSuspendedUnit}`
                        : t.admin.kpis.allClear}
                    </span>
                  </p>
                  <p
                    data-testid="kpi-students-staff-breakdown"
                    className="tabular-nums"
                  >
                    {t.admin.rbac.staffBreakdownPrefix}:{" "}
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.users.roleBreakdown.admin} {t.admin.rbac.adminShort}
                    </strong>{" "}
                    ·{" "}
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.users.roleBreakdown.personnel}{" "}
                      {t.admin.rbac.personnelShort}
                    </strong>
                  </p>
                </div>
              </div>

              <MiniSparkline
                values={viewsSpark}
                accent="blue"
                label={t.admin.kpis.students}
              />
            </BentoCard>

            {/* Sparkline Card 2: Events & RSVPs */}
            <BentoCard
              delayIndex={3}
              outerRadius={22}
              padPx={20}
              data-testid="kpi-events"
              className="flex flex-col justify-between gap-3 rounded-[22px] p-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.admin.kpis.eventsRsvps}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    {stats.events.avgFillRate}%
                  </span>
                </div>

                <p className="text-3xl font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber value={stats.events.total} />
                </p>

                <div className="space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <p className="tabular-nums">
                    <strong
                      data-testid="kpi-events-rsvps"
                      className="font-semibold text-zinc-800 dark:text-zinc-200"
                    >
                      {stats.events.totalRsvps}
                    </strong>{" "}
                    {t.admin.kpis.goingUnit}
                  </p>
                  <p className="tabular-nums">
                    {stats.events.upcoming} {t.admin.labels.upcoming} ·{" "}
                    {stats.events.avgFillRate}% {t.admin.kpis.avgFillLabel}
                  </p>
                </div>
              </div>

              <MiniSparkline
                values={eventsSpark}
                accent="emerald"
                label={t.admin.kpis.eventsRsvps}
              />
            </BentoCard>

            {/* Sparkline Card 3: Reports & Moderation (Clickable to Queue) */}
            <Link
              href={`${ADMIN_BASE_PATH}/reports`}
              data-testid="kpi-reports"
              onPointerMove={handleReportsSpotlight}
              style={buildBentoStyle({ delayIndex: 4, outerRadius: 22, padPx: 20 })}
              className="ops-card ops-enter ops-bento-spotlight concentric-card group flex flex-col justify-between gap-3 rounded-[22px] p-5 transition-colors hover:border-zinc-300 dark:hover:border-white/15"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.admin.kpis.reportsQueue}
                  </p>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                      stats.reports.highOrCriticalOpen > 0
                        ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                        : "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-zinc-300",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        stats.reports.highOrCriticalOpen > 0
                          ? "bg-rose-500"
                          : "bg-emerald-500",
                      )}
                    />
                    {stats.reports.highOrCriticalOpen > 0
                      ? `${stats.reports.highOrCriticalOpen} ${t.reports.priorities.high}`
                      : t.admin.kpis.allClear}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <p
                    className={cn(
                      "text-3xl font-bold tracking-[-0.03em] tabular-nums",
                      openAndInvestigating > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-zinc-950 dark:text-[#FAFAFA]",
                    )}
                  >
                    <AnimatedNumber value={openAndInvestigating} />
                  </p>
                  <ArrowUpRight
                    className="size-4 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-900 dark:text-zinc-500 dark:group-hover:text-zinc-100 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </div>

                <div className="space-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <p className="truncate">{t.admin.kpis.openInvestigating}</p>
                  <p className="tabular-nums">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.reports.resolved + stats.reports.dismissed}
                    </strong>{" "}
                    {t.admin.kpis.resolvedDismissed}
                  </p>
                </div>
              </div>

              <MiniSparkline
                values={reportsSpark}
                accent="rose"
                label={t.admin.kpis.reportsQueue}
              />
            </Link>
          </div>
        </section>

        {/* ROW 2: 2x2 Campus Modules Wallet Grid (5 cols) + Glowing Activity Flow Chart (7 cols) */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left: "Campus Modules" 2x2 Nested Tile Grid + Dual-Mode SegmentedTickBar */}
          <BentoCard
            delayIndex={5}
            outerRadius={24}
            padPx={16}
            data-testid="admin-dual-mode-card"
            className="flex flex-col justify-between gap-5 rounded-[24px] p-4 xl:col-span-5"
          >
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  {t.admin.sections.campusModulesTitle}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t.admin.sections.campusModulesSubtitle}
                </p>
              </div>

              {/* 2x2 Nested Matte Tiles (Concentric: 24px - 16px = 8px) */}
              <div className="grid grid-cols-2 gap-3">
                {/* Tile 1: Communities */}
                <div
                  data-testid="kpi-communities"
                  className="ops-tile flex flex-col justify-between gap-2 rounded-[8px] p-3.5 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.12]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t.admin.kpis.communitiesPosts}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                      {t.admin.labels.activeStanding}
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                    <AnimatedNumber value={stats.communities.total} />
                  </p>
                  <p className="text-[11px] leading-snug tabular-nums text-zinc-500 dark:text-zinc-400">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.communities.totalMemberships}
                    </strong>{" "}
                    {t.admin.kpis.membershipsUnit} · {stats.communities.totalPosts}{" "}
                    {t.admin.kpis.postsUnit} ({stats.communities.pinnedPosts}{" "}
                    {t.admin.kpis.pinnedUnit})
                  </p>
                </div>

                {/* Tile 2: Connect Hub */}
                <div
                  data-testid="kpi-connect"
                  className="ops-tile flex flex-col justify-between gap-2 rounded-[8px] p-3.5 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.12]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t.admin.kpis.connectRequests}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                      {stats.connect.open}/{stats.connect.full}/{stats.connect.closed}
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                    <AnimatedNumber value={stats.connect.totalListings} />
                  </p>
                  <p className="text-[11px] leading-snug tabular-nums text-zinc-500 dark:text-zinc-400">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.connect.totalRequests}
                    </strong>{" "}
                    {t.admin.kpis.requestsUnit} ({stats.connect.acceptedRequests}{" "}
                    {t.admin.kpis.acceptedUnit} · {stats.connect.pendingRequests}{" "}
                    {t.admin.labels.pending})
                  </p>
                </div>

                {/* Tile 3: Messages */}
                <div
                  data-testid="kpi-messages"
                  className="ops-tile flex flex-col justify-between gap-2 rounded-[8px] p-3.5 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.12]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t.admin.kpis.messagesThreads}
                    </span>
                    <span className="shrink-0 text-[10px] font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
                      {photoSharePct}% img
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                    <AnimatedNumber value={stats.chat.totalMessages} />
                  </p>
                  <p className="text-[11px] leading-snug tabular-nums text-zinc-500 dark:text-zinc-400">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.chat.totalConversations}
                    </strong>{" "}
                    {t.admin.kpis.conversationsUnit} ({stats.chat.directConversations}{" "}
                    {t.admin.kpis.directUnit} / {totalGroupChats}{" "}
                    {t.admin.kpis.groupUnit})
                  </p>
                </div>

                {/* Tile 4: Media & Storage */}
                <div
                  data-testid="kpi-media"
                  className="ops-tile flex flex-col justify-between gap-2 rounded-[8px] p-3.5 transition-colors hover:border-zinc-300 dark:hover:border-white/[0.12]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {t.admin.kpis.mediaStorage}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                      {stats.media.totalMediaBlobs} blobs
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                    <AnimatedNumber
                      value={stats.media.estimatedStorageBytes}
                      format={formatBytes}
                    />
                  </p>
                  <p className="text-[11px] leading-snug tabular-nums text-zinc-500 dark:text-zinc-400">
                    <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {stats.media.totalGalleryItems}
                    </strong>{" "}
                    {t.admin.kpis.galleryItemsUnit} · {stats.chat.photoMessages}{" "}
                    {t.admin.kpis.photosUnit}
                  </p>
                </div>
              </div>
            </div>

            {/* Dual-Mode Balance using Taskplus SegmentedTickBar */}
            <div className="space-y-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {t.admin.sections.dualModeTitle}
                </span>
                <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  {Math.round((totalCasualAll / dualModeTotal) * 100)}%{" "}
                  {t.admin.labels.casualMode}
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t.admin.labels.eventsLabel}
                  </span>
                  <SegmentedTickBar
                    ratio={casualEventRatio}
                    segments={18}
                    tone="emerald"
                    remainderToneClass="bg-blue-500/35 dark:bg-blue-400/35"
                    label={t.admin.labels.eventsLabel}
                    valueText={`${stats.events.casual} / ${stats.events.serious}`}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t.admin.labels.connectLabel}
                  </span>
                  <SegmentedTickBar
                    ratio={casualConnectRatio}
                    segments={18}
                    tone="emerald"
                    remainderToneClass="bg-blue-500/35 dark:bg-blue-400/35"
                    label={t.admin.labels.connectLabel}
                    valueText={`${stats.connect.casual} / ${stats.connect.serious}`}
                  />
                </div>
              </div>
            </div>
          </BentoCard>

          {/* Right: "Activity Flow" Card (Fintrixity Cash Flow Glowing Bar Chart) */}
          <BentoCard
            delayIndex={6}
            outerRadius={24}
            padPx={20}
            className="flex flex-col justify-between gap-4 rounded-[24px] p-5 sm:p-6 xl:col-span-7"
          >
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.sections.activityFlowTitle}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.sections.activityFlowSubtitle}
              </p>
            </div>

            <GlowingBarFlowChart
              data={stats.dailyTrends}
              locale={locale}
              seriesLabels={t.admin.trendSeries}
              totalWindowLabel={t.admin.labels.totalWindowActions}
              noDataLabel={t.admin.labels.noDataYet}
            />
          </BentoCard>
        </section>
      </div>

      {/* ====================================================================
          ROW 3 — DEEP TELEMETRY, CROSS-FACULTY & SEARCH INTELLIGENCE (3 COLS)
         ==================================================================== */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card A: Cross-Faculty & Demographics */}
        <BentoCard
          delayIndex={7}
          outerRadius={22}
          padPx={16}
          data-testid="admin-cross-faculty-card"
          className="flex flex-col justify-between gap-5 rounded-[22px] p-4 sm:p-5"
        >
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.sections.crossFacultyTitle}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.sections.crossFacultySubtitle}
              </p>
            </div>

            {/* 3 Crisp Monochrome Stat Tiles */}
            <div className="grid grid-cols-3 gap-2">
              <div className="ops-tile flex flex-col justify-between rounded-[8px] p-2.5">
                <p className="text-[10px] leading-tight font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.labels.crossFacultyEventRate}
                </p>
                <p className="mt-1.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber
                    value={stats.crossFacultyMetrics.crossFacultyEventParticipationRate}
                    format={(v) => `${Math.round(v)}%`}
                  />
                </p>
              </div>
              <div className="ops-tile flex flex-col justify-between rounded-[8px] p-2.5">
                <p className="text-[10px] leading-tight font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.labels.multiFacultyCommunities}
                </p>
                <p className="mt-1.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber
                    value={stats.crossFacultyMetrics.multiFacultyCommunitiesCount}
                  />
                  <span className="text-xs font-normal text-zinc-500">
                    /{stats.communities.total}
                  </span>
                </p>
              </div>
              <div className="ops-tile flex flex-col justify-between rounded-[8px] p-2.5">
                <p className="text-[10px] leading-tight font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.labels.facultiesRepresented}
                </p>
                <p className="mt-1.5 text-lg font-bold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                  <AnimatedNumber
                    value={stats.crossFacultyMetrics.uniqueFacultiesRepresented}
                  />
                </p>
              </div>
            </div>

            {/* Faculty Distribution with SegmentedTickBar */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                {t.admin.labels.usersByFaculty}
              </h4>
              <SegmentedTickList
                items={stats.users.byFaculty.map((f) => ({
                  key: f.key,
                  label: f.key,
                  count: f.count,
                }))}
                total={stats.users.total}
                maxItems={6}
                segments={12}
                tone="blue"
                emptyLabel={t.admin.labels.noDataYet}
              />
            </div>
          </div>

          {/* Academic Year 1–6 Mini Vertical Bars */}
          <div className="space-y-2 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
              {t.admin.labels.usersByYear}
            </h4>
            <div className="grid grid-cols-6 gap-1.5">
              {yearBars.map((yb) => {
                const heightPct = Math.max(
                  12,
                  Math.round((yb.count / maxYearCount) * 100),
                );
                return (
                  <div
                    key={yb.year}
                    className="ops-tile flex flex-col items-center gap-1 rounded-[8px] px-1.5 py-2"
                  >
                    <span className="text-[11px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {yb.count}
                    </span>
                    <div className="flex h-10 w-full items-end justify-center">
                      <div
                        className="w-3.5 rounded-t bg-zinc-900 transition-[height] duration-300 dark:bg-zinc-200 motion-reduce:transition-none"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      Y{yb.year}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </BentoCard>

        {/* Card B: Behavior, Locale, Routes, Search & Event Categories */}
        <BentoCard
          delayIndex={8}
          outerRadius={22}
          padPx={20}
          className="flex flex-col justify-between gap-5 rounded-[22px] p-5"
        >
          {/* Locale Split MinimalDonutChart */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.sections.localeSplitTitle}
            </h3>
            <MinimalDonutChart
              segments={[
                {
                  key: "th",
                  label: t.admin.labels.thaiLocale,
                  value: stats.logs.localeSplit.th,
                  color: "#3B82F6",
                },
                {
                  key: "en",
                  label: t.admin.labels.englishLocale,
                  value: stats.logs.localeSplit.en,
                  color: "#F97316",
                },
              ]}
              centerValue={
                stats.logs.total > 0
                  ? `${Math.round((stats.logs.localeSplit.th / stats.logs.total) * 100)}%`
                  : "0%"
              }
              centerLabel="TH"
              emptyLabel={t.admin.labels.noDataYet}
            />
          </div>

          {/* Ranked Top Visited Routes & Top Search Queries */}
          <div className="grid grid-cols-1 gap-4 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07] sm:grid-cols-2">
            <div data-testid="admin-top-routes" className="space-y-2">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                {t.admin.sections.topRoutesTitle}
              </h4>
              {stats.logs.topRoutes.length === 0 ? (
                <p className="py-4 text-xs text-zinc-500 dark:text-zinc-400">
                  {t.admin.labels.noDataYet}
                </p>
              ) : (
                <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]">
                  {stats.logs.topRoutes.slice(0, 5).map((r) => (
                    <li
                      key={r.key}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <span className="truncate font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                        {r.key}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                        {r.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div data-testid="admin-top-searches" className="space-y-2">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                {t.admin.sections.topSearchesTitle}
              </h4>
              {stats.logs.topSearchQueries.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-zinc-500 dark:text-zinc-400">
                  <Search className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.admin.labels.noSearchesYet}</span>
                </div>
              ) : (
                <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]">
                  {stats.logs.topSearchQueries.slice(0, 5).map((q) => (
                    <li
                      key={q.key}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <span className="truncate text-zinc-700 dark:text-zinc-300">
                        “{q.key}”
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                        {q.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Events by Category via SegmentedTickList */}
          <div className="space-y-2.5 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
              {t.admin.sections.eventsByCategoryTitle}
            </h4>
            <SegmentedTickList
              items={eventCategoryItems}
              total={stats.events.total}
              maxItems={5}
              segments={12}
              tone="emerald"
              emptyLabel={t.admin.labels.noDataYet}
            />
          </div>
        </BentoCard>

        {/* Card C: Communities, Active Students, Reports Health & Severity Mix */}
        <BentoCard
          delayIndex={9}
          outerRadius={22}
          padPx={20}
          className="flex flex-col justify-between gap-4 rounded-[22px] p-5"
        >
          {/* Top Communities */}
          <div data-testid="admin-top-communities" className="space-y-2.5">
            <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.sections.topCommunitiesTitle}
            </h3>
            {stats.topCommunities.length === 0 ? (
              <p className="py-4 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.labels.noDataYet}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]">
                {stats.topCommunities.slice(0, 4).map((comm, idx) => (
                  <li
                    key={comm.id}
                    className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-4 shrink-0 text-center font-mono text-[11px] font-semibold tabular-nums text-zinc-400 dark:text-zinc-500">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/communities/${encodeURIComponent(comm.slug)}`}
                          className="block truncate text-xs font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                        >
                          {comm.name}
                        </Link>
                        <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {t.communities.categories[
                            comm.category as CommunityCategory
                          ] ?? comm.category}{" "}
                          · {comm.facultyCount} {t.admin.labels.facultiesShort}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                        {comm.memberCount}{" "}
                        <span className="font-normal text-zinc-500 dark:text-zinc-400">
                          {t.admin.labels.membersUnit}
                        </span>
                      </p>
                      <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        {comm.postCount} {t.admin.labels.postsShort}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Most Active Students Leaderboard */}
          <div
            data-testid="admin-top-users"
            className="space-y-2 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]"
          >
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
              {t.admin.sections.topActiveUsersTitle}
            </h4>
            {stats.topActiveUsers.length === 0 ? (
              <p className="py-4 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.labels.noDataYet}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]">
                {stats.topActiveUsers.slice(0, 4).map((user, idx) => (
                  <LeaderboardUserRow
                    key={user.id}
                    user={user}
                    rank={idx + 1}
                    actionsUnit={t.admin.labels.actionsUnit}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* Reports Health + Audit Severity Mix */}
          <div
            data-testid="admin-reports-summary"
            className="space-y-2.5 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                {t.admin.sections.reportsSummaryTitle}
              </h4>
              <Link
                href={`${ADMIN_BASE_PATH}/reports`}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              >
                <span>{t.admin.labels.openReportsQueue}</span>
                <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {reportPriorityOrder.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/90 bg-zinc-100/80 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      p === "critical"
                        ? "bg-rose-500"
                        : p === "high"
                          ? "bg-orange-400"
                          : p === "medium"
                            ? "bg-blue-500"
                            : "bg-zinc-400",
                    )}
                  />
                  {t.reports.priorities[p]}: {stats.reports.byPriority[p]}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {t.admin.labels.severityHeading}:
              </span>
              {(["info", "warn", "critical"] as const).map((sev) => (
                <span
                  key={sev}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                    severityPillClass(sev),
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-1.5 rounded-full", severityDotClass(sev))}
                  />
                  {t.admin.auditSeverities[sev]}: {stats.logs.bySeverity[sev]}
                </span>
              ))}
            </div>
          </div>
        </BentoCard>
      </section>

      {/* ====================================================================
          ROW 4 — FULL-WIDTH "RECENT AUDIT TRAIL" TABLE (Fintrixity Activities)
         ==================================================================== */}
      <BentoCard
        as="section"
        delayIndex={10}
        outerRadius={22}
        padPx={20}
        data-testid="admin-recent-audit-stream"
        className="overflow-hidden rounded-[22px]"
      >
        {/* Table Header Strip */}
        <div className="flex flex-col gap-3 border-b border-zinc-200/80 px-5 py-4 dark:border-white/[0.07] md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="relative flex size-2 shrink-0"
            >
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            <h3 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.sections.recentAuditTitle}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-[12px] border border-zinc-200/90 bg-zinc-100/80 p-1 dark:border-white/[0.07] dark:bg-[#18181D]">
              {QUICK_AUDIT_CATEGORIES.map((cat) => {
                const selected = auditFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAuditFilter(cat)}
                    className={cn(
                      "rounded-[8px] px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      selected
                        ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                        : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100",
                    )}
                  >
                    {cat === "all"
                      ? t.admin.labels.allFilterPill
                      : t.admin.auditCategories[cat]}
                  </button>
                );
              })}
            </div>

            <Link
              href={`${ADMIN_BASE_PATH}/logs`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
            >
              <span>{t.admin.labels.viewAllLogs}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Matte Column Header Row (Desktop >= md) */}
        <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_96px_minmax(0,1.2fr)_minmax(0,0.85fr)_130px_90px] items-center gap-3 border-b border-zinc-200/70 bg-zinc-100/70 px-5 py-2.5 text-[11px] font-semibold text-zinc-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-400 md:grid">
          <span>{t.admin.logs.colCategoryAction}</span>
          <span>{t.admin.logs.colActor}</span>
          <span>{t.admin.logs.allCategories}</span>
          <span>{t.admin.logs.colTarget}</span>
          <span>{t.admin.logs.routeLabel}</span>
          <span>{t.admin.logs.colTimestamp}</span>
          <span className="text-right">{t.admin.logs.colSeverity}</span>
        </div>

        {filteredRecentLogs.length === 0 ? (
          <p className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
            {t.admin.labels.noDataYet}
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]">
            {filteredRecentLogs.map((log) => {
              const actorDisplay =
                log.actorName ||
                (log.actorId === "system"
                  ? t.admin.labels.systemActor
                  : log.actorId || t.admin.labels.systemActor);

              return (
                <li
                  key={log.id}
                  data-testid="recent-audit-row"
                  data-action={log.action}
                  className="flex flex-col gap-2 px-5 py-3 text-xs transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.03] md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_96px_minmax(0,1.2fr)_minmax(0,0.85fr)_130px_90px] md:items-center md:gap-3"
                >
                  {/* Action */}
                  <div className="flex items-center justify-between gap-2 md:block">
                    <code className="inline-block max-w-full truncate rounded-md border border-zinc-200/80 bg-zinc-100/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-100">
                      {log.action}
                    </code>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold md:hidden",
                        severityPillClass(log.severity),
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          severityDotClass(log.severity),
                        )}
                      />
                      {t.admin.auditSeverities[log.severity]}
                    </span>
                  </div>

                  {/* Actor */}
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-[10px] font-bold text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
                      {getInitials(actorDisplay)}
                    </span>
                    <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {actorDisplay}
                    </span>
                  </div>

                  {/* Category */}
                  <div className="hidden md:block">
                    <span className="inline-block truncate rounded-md border border-zinc-200/80 bg-zinc-100/80 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-zinc-300">
                      {t.admin.auditCategories[log.category]}
                    </span>
                  </div>

                  {/* Target */}
                  <p className="truncate text-zinc-600 dark:text-zinc-400">
                    {log.targetLabel || log.targetId || "—"}
                  </p>

                  {/* Route */}
                  <p className="hidden truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-500 md:block">
                    {log.route || "—"}
                  </p>

                  {/* Timestamp */}
                  <time
                    dateTime={log.timestamp}
                    className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400"
                  >
                    {formatLogTimestamp(log.timestamp, locale)}
                  </time>

                  {/* Severity Pill (Desktop) */}
                  <div className="hidden justify-end md:flex">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                        severityPillClass(log.severity),
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          severityDotClass(log.severity),
                        )}
                      />
                      {t.admin.auditSeverities[log.severity]}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </BentoCard>
    </div>
  );
}
