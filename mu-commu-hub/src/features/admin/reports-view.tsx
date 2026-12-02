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
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from "@/lib/validation";
import { adminService, reportService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  ContentReport,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  UserProfile,
} from "@/types";
import { formatAdminDateTime, triggerFileDownload } from "./utils";
import { ReportDetailDrawer } from "./components/report-detail-drawer";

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

function priorityTone(priority: ReportPriority): string {
  if (priority === "critical") {
    return "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/35";
  }
  if (priority === "high") {
    return "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35";
  }
  if (priority === "medium") {
    return "bg-blue-50 text-[#17468C] border-blue-200 dark:bg-[#17468C]/35 dark:text-[#93C5FD] dark:border-[#3B82F6]/35";
  }
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#17223B] dark:text-slate-300 dark:border-[#2A3B5C]";
}

function statusTone(status: ReportStatus): string {
  if (status === "open") {
    return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/35";
  }
  if (status === "investigating") {
    return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35";
  }
  if (status === "resolved") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35";
  }
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#17223B] dark:text-slate-300 dark:border-[#2A3B5C]";
}

export function AdminReportsView() {
  const { t, locale } = useTranslation();
  const [urlState, setUrlState, resetUrlState] = useUrlState(URL_DEFAULTS);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [allReports, setAllReports] = useState<ContentReport[]>([]);
  const [userMap, setUserMap] = useState<Map<string, UserProfile>>(new Map());
  const [loading, setLoading] = useState(true);
  const [exportingKind, setExportingKind] = useState<"json" | "csv" | null>(
    null,
  );
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInputValue = searchDraft ?? urlState.q;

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
    if (!isInitialized) return;
    let cancelled = false;

    void (async () => {
      const [reportsRes, usersRes] = await Promise.all([
        reportService.listReports(),
        userService.searchUsers({ pageSize: 100 }),
      ]);
      if (cancelled) return;

      if (reportsRes.success) {
        setAllReports(reportsRes.data);
      }
      if (usersRes.success) {
        setUserMap(new Map(usersRes.data.items.map((u) => [u.id, u])));
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isInitialized, dataRevision]);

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
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.admin.reports.pageTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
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
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/40 hover:bg-[#EEF4FC] hover:text-[#17468C] disabled:opacity-60 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
          >
            {exportingKind === "json" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4 shrink-0" aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#17468C] px-4 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#0F3672] disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            {exportingKind === "csv" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{t.admin.reports.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Clickable Summary KPI Filter Pills */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            key: "open",
            label: t.admin.reports.summaryOpen,
            value: counts.open,
            tone: "border-rose-200 bg-rose-50/70 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300",
            activeRing: "ring-2 ring-rose-500",
          },
          {
            key: "investigating",
            label: t.admin.reports.summaryInvestigating,
            value: counts.investigating,
            tone: "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
            activeRing: "ring-2 ring-amber-500",
          },
          {
            key: "urgent_open",
            label: t.admin.reports.summaryUrgent,
            value: counts.urgent,
            tone: "border-orange-200 bg-orange-50/70 text-orange-900 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300",
            activeRing: "ring-2 ring-orange-500",
          },
          {
            key: "closed_all",
            label: t.admin.reports.summaryResolved,
            value: counts.closed,
            tone: "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
            activeRing: "ring-2 ring-emerald-500",
          },
        ].map((pill) => {
          const isSelected = urlState.status === pill.key;
          return (
            <button
              key={pill.key}
              type="button"
              data-testid={`reports-summary-${pill.key}`}
              aria-pressed={isSelected}
              onClick={() =>
                setUrlState({
                  status: isSelected ? "all" : pill.key,
                })
              }
              className={cn(
                "flex min-h-11 flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all",
                pill.tone,
                isSelected && pill.activeRing,
              )}
            >
              <span className="text-xs font-semibold opacity-85">
                {pill.label}
              </span>
              <span className="mt-1 text-2xl font-bold tabular-nums">
                {pill.value}
              </span>
            </button>
          );
        })}
      </div>

      {/* Multi-Facet Filter Toolbar */}
      <div className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInputValue}
              onChange={(e) => setSearchDraft(e.target.value)}
              data-testid="reports-search-input"
              placeholder={t.admin.reports.searchPlaceholder}
              aria-label={t.admin.reports.searchPlaceholder}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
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
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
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
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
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
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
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
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
          >
            <option value="all">{t.admin.reports.allReasons}</option>
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {t.reports.reasons[r].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span data-testid="reports-matching-count" className="font-semibold tabular-nums">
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
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] dark:text-[#60A5FA] dark:hover:bg-[#17468C]/35"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              <span>{t.admin.reports.clearFilters}</span>
            </button>
          )}
        </div>
      </div>

      {/* Queue List */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        {filteredReports.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <ShieldCheck
              className="mb-3 size-10 text-emerald-500"
              aria-hidden="true"
            />
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.admin.reports.emptyTitle}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {t.admin.reports.emptyDescription}
            </p>
          </div>
        ) : (
          <ul data-testid="reports-queue-list" className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
            {filteredReports.map((rep) => {
              const reporter = userMap.get(rep.reporterId);
              return (
                <li key={rep.id}>
                  <button
                    type="button"
                    data-testid={`report-row-${rep.id}`}
                    data-status={rep.status}
                    onClick={() => setUrlState({ report: rep.id })}
                    className="flex min-h-11 w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#17223B]"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                            priorityTone(rep.priority),
                          )}
                        >
                          {t.reports.priorities[rep.priority]}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                            statusTone(rep.status),
                          )}
                        >
                          {t.reports.statuses[rep.status]}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                          {t.reports.targetTypes[rep.targetType]}
                        </span>
                        <span className="rounded-full bg-[#EEF4FC] px-2.5 py-0.5 text-[11px] font-semibold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
                          {t.reports.reasons[rep.reason].label}
                        </span>
                      </div>

                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {rep.targetLabel}
                      </p>

                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {rep.details}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {t.admin.reports.reporterHeading}:{" "}
                          <strong className="font-semibold text-slate-700 dark:text-slate-200">
                            {reporter ? reporter.displayName : rep.reporterId}
                          </strong>
                        </span>
                        <time
                          dateTime={rep.createdAt}
                          className="tabular-nums text-slate-400 dark:text-slate-500"
                        >
                          {formatAdminDateTime(rep.createdAt, locale)}
                        </time>
                        {rep.resolutionAction &&
                          rep.resolutionAction !== "none" && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                              {t.reports.moderationActions[rep.resolutionAction]}
                            </span>
                          )}
                      </div>
                    </div>

                    <ChevronRight
                      className="mt-1 size-5 shrink-0 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ReportDetailDrawer
        report={activeReport}
        reporter={activeReport ? (userMap.get(activeReport.reporterId) ?? null) : null}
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
