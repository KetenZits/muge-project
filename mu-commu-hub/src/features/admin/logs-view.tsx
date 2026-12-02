"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FilterX,
  LoaderCircle,
  RefreshCw,
  ScrollText,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import { adminService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  UserProfile,
} from "@/types";
import { LogDetailDrawer } from "./components/log-detail-drawer";
import { formatIsoCompact, triggerFileDownload } from "./utils";

const PAGE_SIZE = 25;

const URL_DEFAULTS = {
  category: "all",
  severity: "all",
  actor: "all",
  q: "",
  from: "",
  to: "",
  page: "1",
  log: "",
};

const ALL_CATEGORIES: readonly AuditCategory[] = [
  "auth",
  "navigation",
  "event",
  "community",
  "connect",
  "chat",
  "profile",
  "media",
  "search",
  "report",
  "admin",
  "system",
];

const ALL_SEVERITIES: readonly AuditSeverity[] = ["info", "warn", "critical"];

function severityPillClass(severity: AuditSeverity): string {
  if (severity === "critical")
    return "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300";
  if (severity === "warn")
    return "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300";
  return "bg-blue-50 text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]";
}

function severityDotClass(severity: AuditSeverity): string {
  if (severity === "critical") return "bg-rose-600 dark:bg-rose-400";
  if (severity === "warn") return "bg-amber-500 dark:bg-amber-400";
  return "bg-[#17468C] dark:bg-[#60A5FA]";
}

export function AdminLogsView() {
  const { t } = useTranslation();
  const [urlState, setUrlState, resetUrlState] = useUrlState(URL_DEFAULTS);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const pageNum = Math.max(1, Number.parseInt(urlState.page, 10) || 1);

  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedLogFallback, setSelectedLogFallback] =
    useState<AuditLogEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingKind, setExportingKind] = useState<"json" | "csv" | null>(
    null,
  );
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInputValue = searchDraft ?? urlState.q;

  useEffect(() => {
    if (searchDraft === null) return;
    const timer = window.setTimeout(() => {
      if (searchDraft !== urlState.q) {
        setUrlState({ q: searchDraft, page: "1" });
      }
      setSearchDraft(null);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchDraft, urlState.q, setUrlState]);

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;
    void (async () => {
      const res = await userService.searchUsers({
        pageSize: 100,
        sortBy: "name_asc",
      });
      if (!cancelled && res.success) {
        setUsers(res.data.items);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isInitialized]);

  const queryFilters = useMemo(() => {
    const fromIso = urlState.from
      ? new Date(`${urlState.from}T00:00:00`).toISOString()
      : undefined;
    const toIso = urlState.to
      ? new Date(`${urlState.to}T23:59:59.999`).toISOString()
      : undefined;

    return {
      category:
        urlState.category !== "all"
          ? (urlState.category as AuditCategory)
          : ("all" as const),
      severity:
        urlState.severity !== "all"
          ? (urlState.severity as AuditSeverity)
          : ("all" as const),
      actorId: urlState.actor !== "all" ? urlState.actor : ("all" as const),
      ...(urlState.q.trim() ? { q: urlState.q.trim() } : {}),
      ...(fromIso ? { from: fromIso } : {}),
      ...(toIso ? { to: toIso } : {}),
    };
  }, [
    urlState.category,
    urlState.severity,
    urlState.actor,
    urlState.q,
    urlState.from,
    urlState.to,
  ]);

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;

    void (async () => {
      const res = await adminService.listLogs({
        ...queryFilters,
        page: pageNum,
        pageSize: PAGE_SIZE,
      });
      if (cancelled) return;
      if (res.success) {
        setItems(res.data.items);
        setTotal(res.data.total);
        setHasMore(res.data.hasMore);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [isInitialized, queryFilters, pageNum, dataRevision]);

  const activeLog = useMemo(() => {
    if (!urlState.log) return null;
    return (
      items.find((entry) => entry.id === urlState.log) ??
      (selectedLogFallback?.id === urlState.log ? selectedLogFallback : null)
    );
  }, [items, urlState.log, selectedLogFallback]);

  const hasFilters =
    urlState.category !== "all" ||
    urlState.severity !== "all" ||
    urlState.actor !== "all" ||
    urlState.q.trim().length > 0 ||
    urlState.from.length > 0 ||
    urlState.to.length > 0;

  const handleRefresh = () => {
    setRefreshing(true);
    bumpDataRevision();
    window.setTimeout(() => setRefreshing(false), 450);
  };

  const handleExport = async (format: "json" | "csv") => {
    if (exportingKind) return;
    setExportingKind(format);
    try {
      const res = await adminService.exportDataset("logs", {
        logFilters: queryFilters,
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
        toast.success(t.admin.logs.exportSuccessJson);
      } else {
        triggerFileDownload(
          res.data.csv ?? res.data.json,
          `${res.data.filenameBase}.csv`,
          "text/csv;charset=utf-8",
        );
        toast.success(t.admin.logs.exportSuccessCsv);
      }
      bumpDataRevision();
    } finally {
      setExportingKind(null);
    }
  };

  const startIdx = total === 0 ? 0 : (pageNum - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(total, (pageNum - 1) * PAGE_SIZE + items.length);

  if (loading && items.length === 0) {
    return <PageSkeleton cards={4} columns={2} />;
  }

  return (
    <div data-testid="admin-logs-view" className="space-y-5">
      {/* Header & Export Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
              {t.admin.logs.pageTitle}
            </h2>
            <span
              data-testid="logs-matching-total"
              className="rounded-full bg-[#EEF4FC] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]"
            >
              {total} {t.admin.logs.matchingCountSuffix}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.admin.logs.pageSubtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="logs-refresh-btn"
            onClick={handleRefresh}
            aria-label={t.admin.refreshData}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[#D8E1EC] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
          >
            <RefreshCw
              className={cn(
                "size-4",
                refreshing && "animate-spin motion-reduce:animate-none",
              )}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            data-testid="logs-export-json-btn"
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
            <span>{t.admin.logs.exportJson}</span>
          </button>

          <button
            type="button"
            data-testid="logs-export-csv-btn"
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
            <span>{t.admin.logs.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Multi-Facet Filter Bar */}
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
              data-testid="logs-search-input"
              placeholder={t.admin.logs.searchPlaceholder}
              aria-label={t.admin.logs.searchPlaceholder}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
            />
          </div>

          <select
            aria-label={t.admin.logs.allCategories}
            data-testid="logs-filter-category"
            value={urlState.category}
            onChange={(e) =>
              setUrlState({ category: e.target.value, page: "1" })
            }
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
          >
            <option value="all">{t.admin.logs.allCategories}</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t.admin.auditCategories[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label={t.admin.logs.allSeverities}
            data-testid="logs-filter-severity"
            value={urlState.severity}
            onChange={(e) =>
              setUrlState({ severity: e.target.value, page: "1" })
            }
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
          >
            <option value="all">{t.admin.logs.allSeverities}</option>
            {ALL_SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>
                {t.admin.auditSeverities[sev]}
              </option>
            ))}
          </select>

          <select
            aria-label={t.admin.logs.allActors}
            data-testid="logs-filter-actor"
            value={urlState.actor}
            onChange={(e) => setUrlState({ actor: e.target.value, page: "1" })}
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
          >
            <option value="all">{t.admin.logs.allActors}</option>
            <option value="system">{t.admin.labels.systemActor}</option>
            <option value="anonymous">anonymous</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} (@{u.username})
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label={t.admin.logs.dateFromLabel}
              data-testid="logs-filter-from"
              value={urlState.from}
              onChange={(e) => setUrlState({ from: e.target.value, page: "1" })}
              className="h-11 w-full min-w-0 rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-2.5 text-xs text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
            />
            <input
              type="date"
              aria-label={t.admin.logs.dateToLabel}
              data-testid="logs-filter-to"
              value={urlState.to}
              onChange={(e) => setUrlState({ to: e.target.value, page: "1" })}
              className="h-11 w-full min-w-0 rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-2.5 text-xs text-slate-800 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
            />
          </div>
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="logs-clear-filters"
              onClick={() => {
                setSearchDraft(null);
                resetUrlState();
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] dark:text-[#60A5FA] dark:hover:bg-[#17468C]/35"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              <span>{t.admin.logs.clearFilters}</span>
            </button>
          </div>
        )}
      </div>

      {/* Responsive Table (Desktop >= md) + Stacked Cards (Mobile < md) */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <ScrollText
              className="mb-3 size-10 text-slate-300 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
              {t.admin.logs.emptyTitle}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {t.admin.logs.emptyDescription}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-slate-500 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{t.admin.logs.colTimestamp}</th>
                    <th className="px-3 py-3">{t.admin.logs.colSeverity}</th>
                    <th className="px-3 py-3">
                      {t.admin.logs.colCategoryAction}
                    </th>
                    <th className="px-3 py-3">{t.admin.logs.colActor}</th>
                    <th className="px-3 py-3">{t.admin.logs.colTarget}</th>
                    <th className="px-4 py-3 text-right">
                      {t.admin.logs.colRouteLocale}
                    </th>
                  </tr>
                </thead>
                <tbody
                  data-testid="logs-table-body"
                  className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]"
                >
                  {items.map((log) => (
                    <tr
                      key={log.id}
                      data-testid="log-table-row"
                      data-log-id={log.id}
                      data-action={log.action}
                      tabIndex={0}
                      onClick={() => {
                        setSelectedLogFallback(log);
                        setUrlState({ log: log.id });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedLogFallback(log);
                          setUrlState({ log: log.id });
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-[#F8FAFC] focus-visible:bg-[#EEF4FC]/60 focus-visible:outline-none dark:hover:bg-[#17223B]/70 dark:focus-visible:bg-[#17468C]/35"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                        {formatIsoCompact(log.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold",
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
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                            {t.admin.auditCategories[log.category]}
                          </span>
                          <code className="rounded bg-[#EEF4FC] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
                            {log.action}
                          </code>
                        </div>
                      </td>
                      <td className="max-w-[180px] px-3 py-3">
                        <p className="truncate font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          {log.actorName ||
                            (log.actorId === "system"
                              ? t.admin.labels.systemActor
                              : log.actorId || t.admin.labels.systemActor)}
                        </p>
                        {log.actorFaculty && (
                          <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {log.actorFaculty}
                          </p>
                        )}
                      </td>
                      <td className="max-w-[220px] px-3 py-3">
                        <p className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {log.targetLabel || log.targetId || "—"}
                        </p>
                        {log.targetType && (
                          <p className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                            {log.targetType}
                          </p>
                        )}
                      </td>
                      <td className="max-w-[170px] px-4 py-3 text-right">
                        <p className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {log.route || "—"}
                        </p>
                        {log.locale && (
                          <span className="inline-block rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-bold uppercase text-slate-600 dark:bg-[#17223B] dark:text-slate-300">
                            {log.locale}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <ul className="divide-y divide-[#EEF2F7] md:hidden dark:divide-[#1F2E4A]">
              {items.map((log) => (
                <li key={`mob-${log.id}`}>
                  <button
                    type="button"
                    data-testid="log-mobile-row"
                    data-log-id={log.id}
                    onClick={() => {
                      setSelectedLogFallback(log);
                      setUrlState({ log: log.id });
                    }}
                    className="flex min-h-11 w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors hover:bg-[#F8FAFC] dark:hover:bg-[#17223B]/70"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            severityPillClass(log.severity),
                          )}
                        >
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              severityDotClass(log.severity),
                            )}
                          />
                          {t.admin.auditSeverities[log.severity]}
                        </span>
                        <code className="rounded bg-[#EEF4FC] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
                          {log.action}
                        </code>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                        {formatIsoCompact(log.timestamp)}
                      </span>
                    </div>

                    <p className="truncate text-xs text-slate-700 dark:text-slate-300">
                      <strong className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                        {log.actorName || log.actorId || t.admin.labels.systemActor}
                      </strong>
                      {log.targetLabel ? ` — ${log.targetLabel}` : ""}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                      <span className="truncate font-mono">
                        {log.route || "—"}
                      </span>
                      {log.locale && (
                        <span className="shrink-0 uppercase">{log.locale}</span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 dark:border-[#1F2E4A] dark:bg-[#17223B]/70">
              <p
                data-testid="logs-pagination-summary"
                className="text-xs font-medium tabular-nums text-slate-600 dark:text-slate-400"
              >
                {t.admin.logs.showingPrefix} {startIdx}–{endIdx}{" "}
                {t.admin.logs.ofWord} {total}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="logs-prev-page"
                  disabled={pageNum <= 1}
                  onClick={() => setUrlState({ page: String(pageNum - 1) })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{t.admin.logs.prevPage}</span>
                </button>
                <button
                  type="button"
                  data-testid="logs-next-page"
                  disabled={!hasMore}
                  onClick={() => setUrlState({ page: String(pageNum + 1) })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
                >
                  <span>{t.admin.logs.nextPage}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <LogDetailDrawer
        log={activeLog}
        onClose={() => setUrlState({ log: "" })}
      />
    </div>
  );
}
