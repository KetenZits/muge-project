"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Compass,
  Download,
  FileSpreadsheet,
  HardDrive,
  LoaderCircle,
  MessageCircle,
  Search,
  ShieldAlert,
  Users,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { ADMIN_BASE_PATH } from "@/components/admin/admin-shell";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  AdminOverviewStats,
  AuditCategory,
  AuditLogEntry,
  CommunityCategory,
  EventCategory,
  Locale,
  ReportPriority,
  ReportReason,
  ReportTargetType,
  TopActiveUserStat,
} from "@/types";
import {
  DonutBreakdownChart,
  HorizontalBarBreakdown,
  MultiSeriesTrendChart,
} from "./components/charts";

const URL_DEFAULTS = { range: "14" };
const RANGE_OPTIONS: readonly (7 | 14 | 30)[] = [7, 14, 30];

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    <li className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#17223B]">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#EEF4FC] text-[11px] font-bold tabular-nums text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
          {rank}
        </span>
        <Avatar className="size-8 shrink-0 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-[#EEF4FC] text-[11px] font-bold text-[#17468C] dark:bg-[#17468C]/40 dark:text-[#93C5FD]">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Link
              href={`/profile/${encodeURIComponent(user.username)}`}
              className="truncate text-xs font-semibold text-slate-900 hover:text-[#17468C] hover:underline dark:text-slate-100 dark:hover:text-[#60A5FA]"
            >
              {user.displayName}
            </Link>
            {user.moderationStatus !== "active" && (
              <span
                className={cn(
                  "shrink-0 rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                  user.moderationStatus === "suspended"
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
                )}
              >
                {user.moderationStatus === "suspended"
                  ? t.admin.labels.suspendedStanding
                  : t.admin.labels.warnedStanding}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {user.faculty} · {t.common.yearPrefix} {user.year}
          </p>
        </div>
      </div>

      <span className="shrink-0 rounded-full bg-[#F1F5F9] px-2.5 py-1 text-xs font-bold tabular-nums text-slate-800 dark:bg-[#17223B] dark:text-slate-200">
        {user.actionCount}{" "}
        <span className="font-normal text-slate-500 dark:text-slate-400">
          {actionsUnit}
        </span>
      </span>
    </li>
  );
}

export function AdminOverviewView() {
  const { t, locale } = useTranslation();
  const [urlState, setUrlState] = useUrlState(URL_DEFAULTS);
  const rangeDays = parseRangeDays(urlState.range);

  const isInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingKind, setExportingKind] = useState<"json" | "csv" | null>(
    null,
  );

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;

    void (async () => {
      const [statsRes, logsRes] = await Promise.all([
        adminService.getOverviewStats(rangeDays),
        adminService.listLogs({ page: 1, pageSize: 10 }),
      ]);
      if (cancelled) return;

      if (statsRes.success) {
        setStats(statsRes.data);
      }
      if (logsRes.success) {
        setRecentLogs(logsRes.data.items);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isInitialized, rangeDays, dataRevision]);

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
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-slate-600 dark:border-[#1F2E4A] dark:bg-[#0F172A] dark:text-slate-300">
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
  const casualEventPct =
    stats.events.total > 0
      ? Math.round((stats.events.casual / stats.events.total) * 100)
      : 0;
  const casualConnectPct =
    stats.connect.totalListings > 0
      ? Math.round((stats.connect.casual / stats.connect.totalListings) * 100)
      : 0;

  const eventCategoryItems = stats.events.byCategory.map((item) => {
    const label =
      t.events.categories[item.key as EventCategory] ?? item.key;
    return { key: item.key, label, count: item.count };
  });

  const logsByCategoryItems = (
    Object.entries(stats.logs.byCategory) as [AuditCategory, number][]
  )
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, count]) => ({
      key: cat,
      label: t.admin.auditCategories[cat] ?? cat,
      count,
    }));

  const yearBars = [1, 2, 3, 4, 5, 6].map((yr) => {
    const match = stats.users.byYear.find((y) => y.key === `Year ${yr}`);
    return { year: yr, count: match?.count ?? 0 };
  });
  const maxYearCount = Math.max(1, ...yearBars.map((y) => y.count));

  const reportReasonEntries = (
    Object.entries(stats.reports.byReason) as [ReportReason, number][]
  )
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const reportTargetEntries = (
    Object.entries(stats.reports.byTargetType) as [ReportTargetType, number][]
  )
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  const reportPriorityOrder: readonly ReportPriority[] = [
    "critical",
    "high",
    "medium",
    "low",
  ];

  return (
    <div data-testid="admin-overview-dashboard" className="space-y-6">
      {/* ====================================================================
          TOP COMMAND BAR: Range Switcher (?range=7|14|30) + Export JSON / CSV
         ==================================================================== */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t.admin.range.label}
            data-testid="admin-range-switcher"
            className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 dark:border-[#1F2E4A] dark:bg-[#17223B]"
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
                    "inline-flex min-h-9 items-center justify-center rounded-lg px-3.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[#17468C] text-white shadow-2xs dark:bg-[#2563EB]"
                      : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E2D4D] dark:hover:text-slate-100",
                  )}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t.admin.labels.lastUpdatedPrefix}:{" "}
            <strong className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {formatLogTimestamp(stats.generatedAt, locale)}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="admin-export-json-btn"
            disabled={exportingKind !== null}
            onClick={() => {
              void handleExport("json");
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/40 hover:bg-[#EEF4FC] hover:text-[#17468C] disabled:opacity-60 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
          >
            {exportingKind === "json" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4 shrink-0" aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#17468C] px-4 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0F3672] disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            {exportingKind === "csv" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="size-4 shrink-0" aria-hidden="true" />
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
          CONDITIONAL URGENT MODERATION ALERT BANNER
         ==================================================================== */}
      {stats.reports.highOrCriticalOpen > 0 && (
        <div
          data-testid="admin-urgent-reports-banner"
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 px-5 py-4 dark:border-rose-500/35 dark:bg-rose-500/15 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-rose-950 dark:text-rose-200">
                {t.admin.alertBanner.urgentPrefix}{" "}
                <span className="tabular-nums">
                  {stats.reports.highOrCriticalOpen}
                </span>{" "}
                {t.admin.alertBanner.urgentSuffix}
              </p>
              <p className="mt-0.5 text-xs text-rose-900/80 dark:text-rose-200/80">
                {t.admin.alertBanner.description}
              </p>
            </div>
          </div>

          <Link
            href={`${ADMIN_BASE_PATH}/reports`}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
          >
            <span>{t.admin.alertBanner.reviewCta}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* ====================================================================
          SECTION 1: 8-CARD EXECUTIVE KPI GRID
         ==================================================================== */}
      <section
        aria-label={t.admin.nav.overview}
        data-testid="admin-kpi-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* 1. Students / Users */}
        <article
          data-testid="kpi-students"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.students}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FC] text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
              <Users className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.users.total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.users.byFaculty.length}
            </span>{" "}
            {t.admin.kpis.facultiesUnit} ·{" "}
            <span
              className={cn(
                "font-semibold tabular-nums",
                flaggedUsers > 0
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-emerald-700 dark:text-emerald-300",
              )}
            >
              {flaggedUsers > 0
                ? `${flaggedUsers} ${t.admin.kpis.warnedSuspendedUnit}`
                : t.admin.kpis.allClear}
            </span>
          </p>
          <p
            data-testid="kpi-students-staff-breakdown"
            className="mt-1 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
          >
            {t.admin.rbac.staffBreakdownPrefix}:{" "}
            <span className="font-semibold text-indigo-700 dark:text-indigo-300">
              {stats.users.roleBreakdown.admin} {t.admin.rbac.adminShort}
            </span>{" "}
            ·{" "}
            <span className="font-semibold text-[#17468C] dark:text-[#60A5FA]">
              {stats.users.roleBreakdown.personnel} {t.admin.rbac.personnelShort}
            </span>
          </p>
        </article>

        {/* 2. Events & RSVPs */}
        <article
          data-testid="kpi-events"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.eventsRsvps}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
              <CalendarDays className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.events.total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span
              data-testid="kpi-events-rsvps"
              className="font-semibold tabular-nums text-slate-700 dark:text-slate-200"
            >
              {stats.events.totalRsvps}
            </span>{" "}
            {t.admin.kpis.goingUnit} ·{" "}
            <span className="font-semibold tabular-nums text-teal-700 dark:text-teal-300">
              {stats.events.avgFillRate}%
            </span>{" "}
            {t.admin.kpis.avgFillLabel}
          </p>
        </article>

        {/* 3. Communities & Posts */}
        <article
          data-testid="kpi-communities"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.communitiesPosts}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <UsersRound className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.communities.total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.communities.totalMemberships}
            </span>{" "}
            {t.admin.kpis.membershipsUnit} ·{" "}
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.communities.totalPosts}
            </span>{" "}
            {t.admin.kpis.postsUnit} ({stats.communities.pinnedPosts}{" "}
            {t.admin.kpis.pinnedUnit})
          </p>
        </article>

        {/* 4. Connect & Requests */}
        <article
          data-testid="kpi-connect"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.connectRequests}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Compass className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.connect.totalListings}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.connect.open}/{stats.connect.full}/{stats.connect.closed}
            </span>{" "}
            ·{" "}
            <span className="font-semibold tabular-nums text-indigo-700 dark:text-indigo-300">
              {stats.connect.totalRequests}
            </span>{" "}
            {t.admin.kpis.requestsUnit} ({stats.connect.acceptedRequests}{" "}
            {t.admin.kpis.acceptedUnit})
          </p>
        </article>

        {/* 5. Messages & Threads */}
        <article
          data-testid="kpi-messages"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.messagesThreads}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
              <MessageCircle className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.chat.totalMessages}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.chat.totalConversations}
            </span>{" "}
            {t.admin.kpis.conversationsUnit} ({stats.chat.directConversations}{" "}
            {t.admin.kpis.directUnit} / {totalGroupChats}{" "}
            {t.admin.kpis.groupUnit}) · {stats.chat.photoMessages}{" "}
            {t.admin.kpis.photosUnit}
          </p>
        </article>

        {/* 6. Reports Queue */}
        <article
          data-testid="kpi-reports"
          className={cn(
            "rounded-2xl border bg-white p-5 dark:bg-[#0F172A]",
            openAndInvestigating > 0
              ? "border-rose-200 bg-rose-50/30 dark:border-rose-500/35 dark:bg-rose-500/[0.08]"
              : "border-[#E2E8F0] dark:border-[#1F2E4A]",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.reportsQueue}
            </p>
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl",
                openAndInvestigating > 0
                  ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                  : "bg-slate-100 text-slate-600 dark:bg-[#17223B] dark:text-slate-400",
              )}
            >
              <ShieldAlert className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p
            className={cn(
              "mt-3 text-3xl font-bold tracking-tight tabular-nums",
              openAndInvestigating > 0
                ? "text-rose-700 dark:text-rose-300"
                : "text-slate-900 dark:text-slate-100",
            )}
          >
            {openAndInvestigating}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t.admin.kpis.openInvestigating} ·{" "}
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.reports.resolved + stats.reports.dismissed}
            </span>{" "}
            {t.admin.kpis.resolvedDismissed}
          </p>
        </article>

        {/* 7. Audit Telemetry */}
        <article
          data-testid="kpi-telemetry"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.auditTelemetry}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Activity className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {stats.logs.total}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.logs.last24h}
            </span>{" "}
            {t.admin.kpis.last24hUnit} ·{" "}
            <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">
              {warnAndCriticalLogs}
            </span>{" "}
            {t.admin.kpis.warnCriticalUnit}
          </p>
        </article>

        {/* 8. Media & Storage */}
        <article
          data-testid="kpi-media"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.kpis.mediaStorage}
            </p>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
              <HardDrive className="size-4.5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {formatBytes(stats.media.estimatedStorageBytes)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.media.totalGalleryItems}
            </span>{" "}
            {t.admin.kpis.galleryItemsUnit} ·{" "}
            <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {stats.media.totalMediaBlobs}
            </span>{" "}
            {t.admin.kpis.blobsStoredUnit}
          </p>
        </article>
      </section>

      {/* ====================================================================
          SECTION 2: PLATFORM ACTIVITY TREND (MultiSeriesTrendChart)
         ==================================================================== */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-6">
        <div className="mb-4">
          <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.admin.sections.activityTrendTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.admin.sections.activityTrendSubtitle}
          </p>
        </div>

        <MultiSeriesTrendChart
          data={stats.dailyTrends}
          locale={locale}
          seriesLabels={t.admin.trendSeries}
          totalWindowLabel={t.admin.labels.totalWindowActions}
          noDataLabel={t.admin.labels.noDataYet}
        />
      </section>

      {/* ====================================================================
          SECTION 3: DUAL-MODE & CROSS-FACULTY INTELLIGENCE
         ==================================================================== */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Dual-Mode Balance + Event Status + Connect Funnel */}
        <div
          data-testid="admin-dual-mode-card"
          className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-6 lg:col-span-5"
        >
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.dualModeTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.admin.sections.dualModeSubtitle}
            </p>
          </div>

          <DonutBreakdownChart
            segments={[
              {
                key: "casual",
                label: t.admin.labels.casualMode,
                value: totalCasualAll,
                color: "#0D9488",
              },
              {
                key: "serious",
                label: t.admin.labels.seriousMode,
                value: totalSeriousAll,
                color: "#4338CA",
              },
            ]}
            centerValue={`${totalCasualAll + totalSeriousAll}`}
            centerLabel={`${t.admin.labels.eventsLabel} + ${t.admin.labels.connectLabel}`}
            emptyLabel={t.admin.labels.noDataYet}
          />

          {/* Per-domain Casual vs Serious split bars */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {t.admin.labels.eventsLabel}
                </span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  <strong className="text-teal-700 dark:text-teal-300">
                    {stats.events.casual}
                  </strong>{" "}
                  /{" "}
                  <strong className="text-indigo-700 dark:text-indigo-300">
                    {stats.events.serious}
                  </strong>
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-950">
                <div
                  className="h-full bg-[#0D9488] transition-[width] duration-300 dark:bg-teal-400 motion-reduce:transition-none"
                  style={{ width: `${casualEventPct}%` }}
                />
                <div
                  className="h-full bg-[#4338CA] transition-[width] duration-300 dark:bg-indigo-400 motion-reduce:transition-none"
                  style={{ width: `${100 - casualEventPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {t.admin.labels.connectLabel}
                </span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  <strong className="text-teal-700 dark:text-teal-300">
                    {stats.connect.casual}
                  </strong>{" "}
                  /{" "}
                  <strong className="text-indigo-700 dark:text-indigo-300">
                    {stats.connect.serious}
                  </strong>
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-950">
                <div
                  className="h-full bg-[#0D9488] transition-[width] duration-300 dark:bg-teal-400 motion-reduce:transition-none"
                  style={{ width: `${casualConnectPct}%` }}
                />
                <div
                  className="h-full bg-[#4338CA] transition-[width] duration-300 dark:bg-indigo-400 motion-reduce:transition-none"
                  style={{ width: `${100 - casualConnectPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Event Status Distribution */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.labels.eventStatusHeading}
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  key: "upcoming",
                  label: t.admin.labels.upcoming,
                  value: stats.events.upcoming,
                  tone: "bg-blue-50 text-[#17468C] dark:bg-[#17468C]/30 dark:text-[#93C5FD]",
                },
                {
                  key: "ongoing",
                  label: t.admin.labels.ongoing,
                  value: stats.events.ongoing,
                  tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                },
                {
                  key: "ended",
                  label: t.admin.labels.ended,
                  value: stats.events.ended,
                  tone: "bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300",
                },
                {
                  key: "cancelled",
                  label: t.admin.labels.cancelled,
                  value: stats.events.cancelled,
                  tone: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
                },
              ].map((st) => (
                <div
                  key={st.key}
                  className={cn("rounded-xl px-2.5 py-2 text-center", st.tone)}
                >
                  <p className="text-base font-bold tabular-nums">{st.value}</p>
                  <p className="truncate text-[11px] font-medium opacity-85">
                    {st.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Connect Request Funnel */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.labels.connectFunnelHeading}
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  key: "pending",
                  label: t.admin.labels.pending,
                  value: stats.connect.pendingRequests,
                  tone: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
                },
                {
                  key: "accepted",
                  label: t.admin.labels.accepted,
                  value: stats.connect.acceptedRequests,
                  tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                },
                {
                  key: "rejected",
                  label: t.admin.labels.rejected,
                  value: stats.connect.rejectedRequests,
                  tone: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
                },
                {
                  key: "withdrawn",
                  label: t.admin.labels.withdrawn,
                  value: stats.connect.withdrawnRequests,
                  tone: "bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300",
                },
              ].map((st) => (
                <div
                  key={st.key}
                  className={cn("rounded-xl px-2.5 py-2 text-center", st.tone)}
                >
                  <p className="text-base font-bold tabular-nums">{st.value}</p>
                  <p className="truncate text-[11px] font-medium opacity-85">
                    {st.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Cross-Faculty Reach + Faculty & Year Demographics */}
        <div
          data-testid="admin-cross-faculty-card"
          className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-6 lg:col-span-7"
        >
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.crossFacultyTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.admin.sections.crossFacultySubtitle}
            </p>
          </div>

          {/* 3 Cross-Faculty Highlight Tiles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1F2E4A] dark:bg-[#17223B]">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.admin.labels.crossFacultyEventRate}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#17468C] dark:text-[#60A5FA]">
                {stats.crossFacultyMetrics.crossFacultyEventParticipationRate}%
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {stats.crossFacultyMetrics.crossFacultyEventsCount} /{" "}
                {stats.events.total} {t.admin.labels.eventsLabel}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1F2E4A] dark:bg-[#17223B]">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.admin.labels.multiFacultyCommunities}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-300">
                {stats.crossFacultyMetrics.multiFacultyCommunitiesCount}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                / {stats.communities.total} {t.nav.communities}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1F2E4A] dark:bg-[#17223B]">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.admin.labels.facultiesRepresented}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#A5812D] dark:text-[#FAC334]">
                {stats.crossFacultyMetrics.uniqueFacultiesRepresented}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {t.admin.kpis.facultiesUnit}
              </p>
            </div>
          </div>

          {/* Students by Faculty */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.labels.usersByFaculty}
            </h3>
            <HorizontalBarBreakdown
              items={stats.users.byFaculty.map((f) => ({
                key: f.key,
                label: f.key,
                count: f.count,
              }))}
              total={stats.users.total}
              maxItems={7}
              emptyLabel={t.admin.labels.noDataYet}
              barColorClass="bg-[#17468C] dark:bg-[#3B82F6]"
            />
          </div>

          {/* Compact Students by Academic Year (1–6) Mini-Bars */}
          <div className="space-y-2.5 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.labels.usersByYear}
            </h3>
            <div className="grid grid-cols-6 gap-2">
              {yearBars.map((yb) => {
                const heightPct = Math.max(
                  10,
                  Math.round((yb.count / maxYearCount) * 100),
                );
                return (
                  <div
                    key={yb.year}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-2.5 dark:border-[#1F2E4A] dark:bg-[#17223B]"
                  >
                    <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {yb.count}
                    </span>
                    <div className="flex h-12 w-full items-end justify-center">
                      <div
                        className="w-5 rounded-t-md bg-[#17468C]/85 transition-[height] duration-300 dark:bg-[#3B82F6] motion-reduce:transition-none"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t.common.yearPrefix} {yb.year}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 4: DOMAIN BREAKDOWNS (3 COLUMNS)
         ==================================================================== */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Events by Category */}
        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
          <h2 className="mb-4 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.admin.sections.eventsByCategoryTitle}
          </h2>
          <HorizontalBarBreakdown
            items={eventCategoryItems}
            total={stats.events.total}
            maxItems={7}
            emptyLabel={t.admin.labels.noDataYet}
            barColorClass="bg-teal-600 dark:bg-teal-400"
          />
        </article>

        {/* Top Communities */}
        <article
          data-testid="admin-top-communities"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <h2 className="mb-4 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.admin.sections.topCommunitiesTitle}
          </h2>
          {stats.topCommunities.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.labels.noDataYet}
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {stats.topCommunities.slice(0, 6).map((comm, idx) => (
                <li
                  key={comm.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] font-bold tabular-nums text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <Link
                        href={`/communities/${encodeURIComponent(comm.slug)}`}
                        className="block truncate text-xs font-semibold text-slate-900 hover:text-[#17468C] hover:underline dark:text-slate-100 dark:hover:text-[#60A5FA]"
                      >
                        {comm.name}
                      </Link>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {t.communities.categories[
                          comm.category as CommunityCategory
                        ] ?? comm.category}{" "}
                        · {comm.facultyCount} {t.admin.labels.facultiesShort}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {comm.memberCount}{" "}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {t.admin.labels.membersUnit}
                      </span>
                    </p>
                    <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {comm.postCount} {t.admin.labels.postsShort}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Messaging & Media Breakdown */}
        <article className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
          <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.admin.sections.messagingMediaTitle}
          </h2>

          <DonutBreakdownChart
            segments={[
              {
                key: "direct",
                label: t.admin.labels.directChats,
                value: stats.chat.directConversations,
                color: "#17468C",
              },
              {
                key: "event_group",
                label: t.admin.labels.eventGroupChats,
                value: stats.chat.eventGroupConversations,
                color: "#0D9488",
              },
              {
                key: "team_group",
                label: t.admin.labels.teamGroupChats,
                value: stats.chat.teamGroupConversations,
                color: "#4338CA",
              },
            ]}
            centerValue={String(stats.chat.totalConversations)}
            centerLabel={t.admin.kpis.conversationsUnit}
            emptyLabel={t.admin.labels.noDataYet}
          />

          <div className="space-y-2.5 border-t border-[#E2E8F0] pt-4 text-xs dark:border-[#1F2E4A]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">
                {t.admin.labels.photoMessageShare}
              </span>
              <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {stats.chat.photoMessages} / {stats.chat.totalMessages} (
                {photoSharePct}%)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">
                {t.admin.labels.storageFootprint}
              </span>
              <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(stats.media.estimatedStorageBytes)} (
                {stats.media.totalMediaBlobs} {t.admin.kpis.blobsStoredUnit})
              </span>
            </div>
          </div>
        </article>
      </section>

      {/* ====================================================================
          SECTION 5: TELEMETRY, BEHAVIOR & SEARCH INTELLIGENCE
         ==================================================================== */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Logs by Category + Severity Mix + Locale Split */}
        <div className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-6 lg:col-span-5">
          <div className="space-y-3">
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.logsBreakdownTitle}
            </h2>
            <HorizontalBarBreakdown
              items={logsByCategoryItems}
              total={stats.logs.total}
              maxItems={8}
              emptyLabel={t.admin.labels.noDataYet}
              barColorClass="bg-slate-800 dark:bg-sky-400"
            />
          </div>

          <div className="space-y-2 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.labels.severityHeading}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-[#17223B] dark:text-slate-200">
                <span className="size-2 rounded-full bg-slate-500 dark:bg-slate-400" />
                {t.admin.auditSeverities.info}: {stats.logs.bySeverity.info}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold tabular-nums text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                <span className="size-2 rounded-full bg-amber-500" />
                {t.admin.auditSeverities.warn}: {stats.logs.bySeverity.warn}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold tabular-nums text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                <span className="size-2 rounded-full bg-rose-600 dark:bg-rose-400" />
                {t.admin.auditSeverities.critical}:{" "}
                {stats.logs.bySeverity.critical}
              </span>
            </div>
          </div>

          <div className="space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#1F2E4A]">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t.admin.sections.localeSplitTitle}
            </h3>
            <DonutBreakdownChart
              segments={[
                {
                  key: "th",
                  label: t.admin.labels.thaiLocale,
                  value: stats.logs.localeSplit.th,
                  color: "#17468C",
                },
                {
                  key: "en",
                  label: t.admin.labels.englishLocale,
                  value: stats.logs.localeSplit.en,
                  color: "#B88A1E",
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
        </div>

        {/* Right: Top Visited Routes + Top Search Queries */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
          {/* Top Visited Routes */}
          <article
            data-testid="admin-top-routes"
            className="flex flex-col rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
          >
            <h2 className="mb-3 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.topRoutesTitle}
            </h2>
            {stats.logs.topRoutes.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.admin.labels.noDataYet}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-slate-500 dark:border-[#1F2E4A] dark:text-slate-400">
                      <th className="pb-2">{t.admin.labels.routeColumn}</th>
                      <th className="pb-2 text-right">
                        {t.admin.labels.visitsColumn}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
                    {stats.logs.topRoutes.map((r) => (
                      <tr key={r.key}>
                        <td className="max-w-[180px] truncate py-2.5 pr-2 font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200">
                          {r.key}
                        </td>
                        <td className="py-2.5 text-right font-bold tabular-nums text-[#17468C] dark:text-[#60A5FA]">
                          {r.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {/* Top Search Queries */}
          <article
            data-testid="admin-top-searches"
            className="flex flex-col rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
          >
            <h2 className="mb-3 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.topSearchesTitle}
            </h2>
            {stats.logs.topSearchQueries.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                <Search
                  className="mb-2 size-6 text-slate-300 dark:text-slate-600"
                  aria-hidden="true"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.admin.labels.noSearchesYet}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-slate-500 dark:border-[#1F2E4A] dark:text-slate-400">
                      <th className="pb-2">{t.admin.labels.queryColumn}</th>
                      <th className="pb-2 text-right">
                        {t.admin.labels.hitsColumn}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
                    {stats.logs.topSearchQueries.map((q) => (
                      <tr key={q.key}>
                        <td className="max-w-[170px] truncate py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-200">
                          “{q.key}”
                        </td>
                        <td className="py-2.5 text-right font-bold tabular-nums text-teal-700 dark:text-teal-300">
                          {q.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </div>
      </section>

      {/* ====================================================================
          SECTION 6: MODERATION SUMMARY, TOP STUDENTS & LIVE RECENT AUDIT TRAIL
         ==================================================================== */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Reports Summary + Top Active Students */}
        <div className="space-y-5 lg:col-span-5">
          {/* Reports Summary Card */}
          <article
            data-testid="admin-reports-summary"
            className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t.admin.sections.reportsSummaryTitle}
              </h2>
              <Link
                href={`${ADMIN_BASE_PATH}/reports`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#17468C] hover:underline dark:text-[#60A5FA]"
              >
                <span>{t.admin.labels.openReportsQueue}</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>

            {/* By Status */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  key: "open",
                  label: t.reports.statuses.open,
                  value: stats.reports.open,
                  tone: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
                },
                {
                  key: "investigating",
                  label: t.reports.statuses.investigating,
                  value: stats.reports.investigating,
                  tone: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
                },
                {
                  key: "resolved",
                  label: t.reports.statuses.resolved,
                  value: stats.reports.resolved,
                  tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                },
                {
                  key: "dismissed",
                  label: t.reports.statuses.dismissed,
                  value: stats.reports.dismissed,
                  tone: "bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300",
                },
              ].map((st) => (
                <div
                  key={st.key}
                  className={cn("rounded-xl px-2 py-2 text-center", st.tone)}
                >
                  <p className="text-base font-bold tabular-nums">{st.value}</p>
                  <p className="truncate text-[11px] font-medium">{st.label}</p>
                </div>
              ))}
            </div>

            {/* By Priority */}
            <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3 dark:border-[#1F2E4A]">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t.admin.labels.byPriority}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {reportPriorityOrder.map((p) => (
                  <span
                    key={p}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
                      p === "critical"
                        ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                        : p === "high"
                          ? "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300"
                          : p === "medium"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300",
                    )}
                  >
                    {t.reports.priorities[p]}: {stats.reports.byPriority[p]}
                  </span>
                ))}
              </div>
            </div>

            {/* By Reason & Target Type */}
            <div className="grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-3 dark:border-[#1F2E4A] sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {t.admin.labels.byReason}
                </p>
                <ul className="space-y-1 text-xs">
                  {reportReasonEntries.slice(0, 4).map(([reason, count]) => (
                    <li
                      key={reason}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {t.reports.reasons[reason].label}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {t.admin.labels.byTarget}
                </p>
                <ul className="space-y-1 text-xs">
                  {reportTargetEntries.slice(0, 4).map(([target, count]) => (
                    <li
                      key={target}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {t.reports.targetTypes[target]}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </article>

          {/* Top Active Students Leaderboard */}
          <article
            data-testid="admin-top-users"
            className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
          >
            <h2 className="mb-3 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.sections.topActiveUsersTitle}
            </h2>
            {stats.topActiveUsers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t.admin.labels.noDataYet}
              </p>
            ) : (
              <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
                {stats.topActiveUsers.slice(0, 6).map((user, idx) => (
                  <LeaderboardUserRow
                    key={user.id}
                    user={user}
                    rank={idx + 1}
                    actionsUnit={t.admin.labels.actionsUnit}
                  />
                ))}
              </ul>
            )}
          </article>
        </div>

        {/* Right Column: Live Recent Audit Log Stream */}
        <article
          data-testid="admin-recent-audit-stream"
          className="flex flex-col rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-6 lg:col-span-7"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-emerald-500"
              />
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t.admin.sections.recentAuditTitle}
              </h2>
            </div>
            <Link
              href={`${ADMIN_BASE_PATH}/logs`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#17468C] hover:underline dark:text-[#60A5FA]"
            >
              <span>{t.admin.labels.viewAllLogs}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          {recentLogs.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.labels.noDataYet}
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {recentLogs.map((log) => (
                <li
                  key={log.id}
                  data-testid="recent-audit-row"
                  data-action={log.action}
                  className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          log.severity === "critical"
                            ? "bg-rose-600 dark:bg-rose-400"
                            : log.severity === "warn"
                              ? "bg-amber-500"
                              : "bg-emerald-500",
                        )}
                      />
                      <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                        {t.admin.auditCategories[log.category]}
                      </span>
                      <code className="rounded bg-[#EEF4FC] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
                        {log.action}
                      </code>
                    </div>

                    <p className="truncate text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {log.actorName ||
                          (log.actorId === "system"
                            ? t.admin.labels.systemActor
                            : log.actorId || t.admin.labels.systemActor)}
                      </span>
                      {log.actorFaculty && (
                        <span className="text-slate-500 dark:text-slate-400">
                          {" "}
                          · {log.actorFaculty}
                        </span>
                      )}
                      {log.targetLabel && (
                        <span className="text-slate-600 dark:text-slate-400">
                          {" "}
                          — {log.targetLabel}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 sm:flex-col sm:items-end sm:gap-0.5">
                    <time
                      dateTime={log.timestamp}
                      className="font-medium tabular-nums text-slate-600 dark:text-slate-300"
                    >
                      {formatLogTimestamp(log.timestamp, locale)}
                    </time>
                    {log.route && (
                      <span className="max-w-[180px] truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                        {log.route}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
