"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Download,
  FileSpreadsheet,
  FilterX,
  LoaderCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminGate } from "@/components/admin/admin-access-gate";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from "@/lib/validation";
import { adminService, reportService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  isOpsCacheUsable,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ContentReport,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  UserProfile,
} from "@/types";
import {
  AnimatedNumber,
  BentoCard,
  buildBentoStyle,
  useBentoSpotlight,
} from "./components/ops-motion";
import { ReportDetailDrawer } from "./components/report-detail-drawer";
import { formatAdminDateTime, triggerFileDownload } from "./utils";

const URL_DEFAULTS = {
  status: "all",
  priority: "all",
  targetType: "all",
  reason: "all",
  q: "",
  report: "",
};

const STATUS_SORT_ORDER: Record<ReportStatus, number> = {
  open: 0,
  investigating: 1,
  resolved: 2,
  dismissed: 3,
};

const PRIORITY_SORT_ORDER: Record<ReportPriority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-zinc-200 bg-zinc-50 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]";

function priorityDot(priority: ReportPriority): string {
  if (priority === "critical") return "bg-rose-500";
  if (priority === "high") return "bg-orange-400";
  if (priority === "medium") return "bg-blue-500";
  return "bg-zinc-400 dark:bg-zinc-500";
}

function priorityTone(priority: ReportPriority): string {
  if (priority === "critical") {
    return "border-rose-200/90 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (priority === "high") {
    return "border-orange-200/90 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  if (priority === "medium") {
    return "border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300";
  }
  return "border-zinc-200/90 bg-zinc-100 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300";
}

function statusDot(status: ReportStatus): string {
  if (status === "open") return "bg-rose-500";
  if (status === "investigating") return "bg-orange-400";
  if (status === "resolved") return "bg-emerald-500";
  return "bg-zinc-400 dark:bg-zinc-500";
}

function statusTone(status: ReportStatus): string {
  if (status === "open") {
    return "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (status === "investigating") {
    return "border-orange-200/90 bg-orange-50/70 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  if (status === "resolved") {
    return "border-emerald-200/90 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  return "border-zinc-200/90 bg-zinc-100 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-400";
}

export function AdminReportsView() {
  const { t, locale } = useTranslation();
  const gate = useAdminGate();
  const [urlState, setUrlState, resetUrlState] = useUrlState(URL_DEFAULTS);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const [allReports, setAllReports] = useState<ContentReport[]>(() => {
    const entry = useOpsCacheStore.getState().reports;
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : [];
  });
  const [userMap, setUserMap] = useState<Map<string, UserProfile>>(() => {
    const entry = useOpsCacheStore.getState().usersDirectory;
    return isOpsCacheUsable(entry, opsUserId)
      ? new Map(entry.data.map((u) => [u.id, u]))
      : new Map();
  });
  const [loading, setLoading] = useState(() => {
    const entry = useOpsCacheStore.getState().reports;
    return !isOpsCacheUsable(entry, opsUserId);
  });
  const [exportingKind, setExportingKind] = useState<"json" | "csv" | null>(
    null,
  );
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInputValue = searchDraft ?? urlState.q;
  const handlePillSpotlight = useBentoSpotlight<HTMLButtonElement>();

  useEffect(() => {
    if (searchDraft === null) return;
    const timer = window.setTimeout(() => {
      if (searchDraft !== urlState.q) {
        setUrlState({ q: searchDraft });
      }
      setSearchDraft(null);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchDraft, urlState.q, setUrlState]);

  useEffect(() => {
    if (!canFetchOps) return;
    let cancelled = false;

    void (async () => {
      const store = useOpsCacheStore.getState();
      const cachedReports = store.reports;
      const cachedUsers = store.usersDirectory;

      if (isOpsCacheUsable(cachedReports, opsUserId)) {
        setAllReports(cachedReports.data);
        setLoading(false);
      }
      if (isOpsCacheUsable(cachedUsers, opsUserId)) {
        setUserMap(new Map(cachedUsers.data.map((u) => [u.id, u])));
      }

      const reportsFresh = isOpsCacheFresh(
        cachedReports,
        opsUserId,
        dataRevision,
      );
      const usersFresh = isOpsCacheFresh(
        cachedUsers,
        opsUserId,
        dataRevision,
        60_000,
      );

      if (reportsFresh && usersFresh) {
        setLoading(false);
        return;
      }

      const [reportsRes, usersRes] = await Promise.all([
        reportsFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `reports-list:${opsUserId}:${dataRevision}`,
              () => reportService.listReports(),
            ),
        usersFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `users-dir:${opsUserId}:${dataRevision}`,
              () => userService.searchUsers({ pageSize: 100, sortBy: "name_asc" }),
            ),
      ]);
      if (cancelled) return;

      if (reportsRes?.success) {
        setAllReports(reportsRes.data);
        useOpsCacheStore
          .getState()
          .setReports(reportsRes.data, opsUserId, dataRevision);
      }
      if (usersRes?.success) {
        setUserMap(new Map(usersRes.data.items.map((u) => [u.id, u])));
        useOpsCacheStore
          .getState()
          .setUsersDirectory(usersRes.data.items, opsUserId, dataRevision);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [canFetchOps, opsUserId, dataRevision]);

  const counts = useMemo(() => {
    let open = 0;
    let investigating = 0;
    let urgent = 0;
    let closed = 0;
    for (const r of allReports) {
      if (r.status === "open") open++;
      else if (r.status === "investigating") investigating++;
      else closed++;

      if (
        (r.status === "open" || r.status === "investigating") &&
        (r.priority === "high" || r.priority === "critical")
      ) {
        urgent++;
      }
    }
    return { open, investigating, urgent, closed };
  }, [allReports]);

  const filteredReports = useMemo(() => {
    const q = urlState.q.trim().toLocaleLowerCase();
    const list = allReports.filter((rep) => {
      if (urlState.status !== "all") {
        if (urlState.status === "urgent_open") {
          const active =
            rep.status === "open" || rep.status === "investigating";
          const highCrit =
            rep.priority === "high" || rep.priority === "critical";
          if (!active || !highCrit) return false;
        } else if (urlState.status === "closed_all") {
          if (rep.status !== "resolved" && rep.status !== "dismissed") {
            return false;
          }
        } else if (rep.status !== urlState.status) {
          return false;
        }
      }
      if (urlState.priority !== "all" && rep.priority !== urlState.priority) {
        return false;
      }
      if (
        urlState.targetType !== "all" &&
        rep.targetType !== urlState.targetType
      ) {
        return false;
      }
      if (urlState.reason !== "all" && rep.reason !== urlState.reason) {
        return false;
      }
      if (q) {
        const reporter = userMap.get(rep.reporterId);
        const hay = [
          rep.id,
          rep.targetId,
          rep.targetLabel,
          rep.details,
          rep.adminNote ?? "",
          rep.reporterId,
          reporter?.displayName ?? "",
          reporter?.username ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const stDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
      if (stDiff !== 0) return stDiff;
      const prDiff =
        PRIORITY_SORT_ORDER[a.priority] - PRIORITY_SORT_ORDER[b.priority];
      if (prDiff !== 0) return prDiff;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [allReports, urlState, userMap]);

  const activeReport = useMemo(
    () => allReports.find((r) => r.id === urlState.report) ?? null,
    [allReports, urlState.report],
  );

  const hasFilters =
    urlState.status !== "all" ||
    urlState.priority !== "all" ||
    urlState.targetType !== "all" ||
    urlState.reason !== "all" ||
    urlState.q.trim().length > 0;

  const handleExport = async (format: "json" | "csv") => {
    if (exportingKind) return;
    setExportingKind(format);
    try {
      const reportFilters = {
        status:
          urlState.status === "open" ||
          urlState.status === "investigating" ||
          urlState.status === "resolved" ||
          urlState.status === "dismissed"
            ? (urlState.status as ReportStatus)
            : ("all" as const),
        priority:
          urlState.priority !== "all"
            ? (urlState.priority as ReportPriority)
            : ("all" as const),
        targetType:
          urlState.targetType !== "all"
            ? (urlState.targetType as ReportTargetType)
            : ("all" as const),
        reason:
          urlState.reason !== "all"
            ? (urlState.reason as ReportReason)
            : ("all" as const),
        ...(urlState.q.trim() ? { q: urlState.q.trim() } : {}),
      };

      const res = await adminService.exportDataset("reports", {
        reportFilters,
      });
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
        toast.success(t.admin.reports.exportSuccessJson);
      } else {
        triggerFileDownload(
          res.data.csv ?? res.data.json,
          `${res.data.filenameBase}.csv`,
          "text/csv;charset=utf-8",
        );
        toast.success(t.admin.reports.exportSuccessCsv);
      }
      bumpDataRevision();
    } finally {
      setExportingKind(null);
    }
  };

  if (loading && allReports.length === 0) {
    return <PageSkeleton cards={4} columns={2} />;
  }

  return (
    <div data-testid="admin-reports-view" className="space-y-5">
      {/* Header + Export Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-[#FAFAFA]">
            {t.admin.reports.pageTitle}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {t.admin.reports.pageSubtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="reports-export-json-btn"
            disabled={exportingKind !== null}
            onClick={() => {
              void handleExport("json");
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-55 dark:border-white/[0.09] dark:bg-[#141419] dark:text-zinc-200 dark:hover:bg-[#1C1C23]"
          >
            {exportingKind === "json" ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{t.admin.reports.exportJson}</span>
          </button>

          <button
            type="button"
            data-testid="reports-export-csv-btn"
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
            <span>{t.admin.reports.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Matte Carbon Summary Filter Pills */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            key: "open",
            label: t.admin.reports.summaryOpen,
            value: counts.open,
            dot: "bg-rose-500",
          },
          {
            key: "investigating",
            label: t.admin.reports.summaryInvestigating,
            value: counts.investigating,
            dot: "bg-orange-400",
          },
          {
            key: "urgent_open",
            label: t.admin.reports.summaryUrgent,
            value: counts.urgent,
            dot: "bg-rose-500",
          },
          {
            key: "closed_all",
            label: t.admin.reports.summaryResolved,
            value: counts.closed,
            dot: "bg-emerald-500",
          },
        ].map((pill, idx) => {
          const isSelected = urlState.status === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              data-testid={`reports-summary-${pill.key}`}
              aria-pressed={isSelected}
              onPointerMove={handlePillSpotlight}
              style={buildBentoStyle({ delayIndex: idx, outerRadius: 20, padPx: 16 })}
              onClick={() =>
                setUrlState({
                  status: isSelected ? "all" : pill.key,
                })
              }
              className={cn(
                "ops-card ops-enter ops-bento-spotlight concentric-card flex min-h-11 flex-col items-start justify-between rounded-[20px] p-4 text-left transition-all",
                isSelected
                  ? "ring-2 ring-zinc-900 dark:ring-white/80"
                  : "hover:border-zinc-300 dark:hover:border-white/15",
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 rounded-full", pill.dot)}
                />
                {pill.label}
              </span>
              <span className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                <AnimatedNumber value={pill.value} />
              </span>
            </button>
          );
        })}
      </div>

      {/* Multi-Facet Carbon Filter Toolbar */}
      <BentoCard
        as="div"
        delayIndex={4}
        outerRadius={20}
        padPx={16}
        className="space-y-3 rounded-[20px] p-4"
      >
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInputValue}
              onChange={(e) => setSearchDraft(e.target.value)}
              data-testid="reports-search-input"
              placeholder={t.admin.reports.searchPlaceholder}
              aria-label={t.admin.reports.searchPlaceholder}
              className={cn(INPUT_CLASS, "pr-3.5 pl-10")}
            />
          </div>

          <select
            aria-label={t.admin.reports.filterStatus}
            data-testid="reports-filter-status"
            value={
              urlState.status === "urgent_open" ||
              urlState.status === "closed_all"
                ? "all"
                : urlState.status
            }
            onChange={(e) => setUrlState({ status: e.target.value })}
            className={cn(INPUT_CLASS, "px-3")}
          >
            <option value="all">{t.admin.reports.allStatuses}</option>
            {REPORT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t.reports.statuses[st]}
              </option>
            ))}
          </select>

          <select
            aria-label={t.admin.reports.filterPriority}
            data-testid="reports-filter-priority"
            value={urlState.priority}
            onChange={(e) => setUrlState({ priority: e.target.value })}
            className={cn(INPUT_CLASS, "px-3")}
          >
            <option value="all">{t.admin.reports.allPriorities}</option>
            {REPORT_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t.reports.priorities[p]}
              </option>
            ))}
          </select>

          <select
            aria-label={t.admin.reports.filterTargetType}
            data-testid="reports-filter-target"
            value={urlState.targetType}
            onChange={(e) => setUrlState({ targetType: e.target.value })}
            className={cn(INPUT_CLASS, "px-3")}
          >
            <option value="all">{t.admin.reports.allTargetTypes}</option>
            {REPORT_TARGET_TYPES.map((tt) => (
              <option key={tt} value={tt}>
                {t.reports.targetTypes[tt]}
              </option>
            ))}
          </select>

          <select
            aria-label={t.admin.reports.filterReason}
            data-testid="reports-filter-reason"
            value={urlState.reason}
            onChange={(e) => setUrlState({ reason: e.target.value })}
            className={cn(INPUT_CLASS, "px-3")}
          >
            <option value="all">{t.admin.reports.allReasons}</option>
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {t.reports.reasons[r].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span
            data-testid="reports-matching-count"
            className="font-semibold tabular-nums"
          >
            {filteredReports.length} {t.admin.reports.matchingCountSuffix}
          </span>
          {hasFilters && (
            <button
              type="button"
              data-testid="reports-clear-filters"
              onClick={() => {
                setSearchDraft(null);
                resetUrlState();
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/[0.06]"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              <span>{t.admin.reports.clearFilters}</span>
            </button>
          )}
        </div>
      </BentoCard>

      {/* Queue List */}
      <BentoCard
        as="section"
        delayIndex={5}
        outerRadius={20}
        padPx={16}
        className="overflow-hidden rounded-[20px]"
      >
        {filteredReports.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <ShieldCheck
              className="mb-3 size-9 text-emerald-500"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.reports.emptyTitle}
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.reports.emptyDescription}
            </p>
          </div>
        ) : (
          <ul
            data-testid="reports-queue-list"
            className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]"
          >
            {filteredReports.map((rep) => {
              const reporter = userMap.get(rep.reporterId);
              return (
                <li key={rep.id}>
                  <button
                    type="button"
                    data-testid={`report-row-${rep.id}`}
                    data-status={rep.status}
                    onClick={() => setUrlState({ report: rep.id })}
                    className="flex min-h-11 w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            priorityTone(rep.priority),
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 rounded-full",
                              priorityDot(rep.priority),
                            )}
                          />
                          {t.reports.priorities[rep.priority]}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            statusTone(rep.status),
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 rounded-full",
                              statusDot(rep.status),
                            )}
                          />
                          {t.reports.statuses[rep.status]}
                        </span>
                        <span className="rounded-full border border-zinc-200/80 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-white/[0.07] dark:bg-[#18181D] dark:text-zinc-300">
                          {t.reports.targetTypes[rep.targetType]}
                        </span>
                        <span className="rounded-full border border-zinc-200/80 bg-zinc-100/70 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-zinc-300">
                          {t.reports.reasons[rep.reason].label}
                        </span>
                      </div>

                      <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                        {rep.targetLabel}
                      </p>

                      <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {rep.details}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span>
                          {t.admin.reports.reporterHeading}:{" "}
                          <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {reporter ? reporter.displayName : rep.reporterId}
                          </strong>
                        </span>
                        <time
                          dateTime={rep.createdAt}
                          className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500"
                        >
                          {formatAdminDateTime(rep.createdAt, locale)}
                        </time>
                        {rep.resolutionAction &&
                          rep.resolutionAction !== "none" && (
                            <span className="rounded-md border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 font-semibold text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
                              {t.reports.moderationActions[rep.resolutionAction]}
                            </span>
                          )}
                      </div>
                    </div>

                    <ChevronRight
                      className="mt-1 size-4.5 shrink-0 text-zinc-400 dark:text-zinc-500"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </BentoCard>

      <ReportDetailDrawer
        report={activeReport}
        reporter={
          activeReport ? (userMap.get(activeReport.reporterId) ?? null) : null
        }
        onClose={() => setUrlState({ report: "" })}
        onUpdated={(updated) => {
          setAllReports((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item)),
          );
        }}
      />
    </div>
  );
}
