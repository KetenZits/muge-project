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
import { useAdminGate } from "@/components/admin/admin-access-gate";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { useUrlState } from "@/hooks/use-url-state";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { adminService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  isOpsCacheUsable,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  UserProfile,
} from "@/types";
import { LogDetailDrawer } from "./components/log-detail-drawer";
import { BentoCard } from "./components/ops-motion";
import { formatIsoCompact, getInitials, triggerFileDownload } from "./utils";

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

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-zinc-200 bg-zinc-50 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]";

function severityPillClass(severity: AuditSeverity): string {
  if (severity === "critical") {
    return "border-rose-200/90 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (severity === "warn") {
    return "border-orange-200/90 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  return "border-zinc-200/90 bg-zinc-100 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300";
}

function severityDotClass(severity: AuditSeverity): string {
  if (severity === "critical") return "bg-rose-500";
  if (severity === "warn") return "bg-orange-400";
  return "bg-emerald-500";
}

export function AdminLogsView() {
  const { t } = useTranslation();
  const gate = useAdminGate();
  const [urlState, setUrlState, resetUrlState] = useUrlState(URL_DEFAULTS);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const pageNum = Math.max(1, Number.parseInt(urlState.page, 10) || 1);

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

  const logsCacheKey = useMemo(
    () =>
      JSON.stringify({
        ...queryFilters,
        page: pageNum,
        pageSize: PAGE_SIZE,
      }),
    [queryFilters, pageNum],
  );

  const [items, setItems] = useState<AuditLogEntry[]>(() => {
    const entry = useOpsCacheStore.getState().logsByKey[logsCacheKey];
    return isOpsCacheUsable(entry, opsUserId) ? entry.data.items : [];
  });
  const [total, setTotal] = useState(() => {
    const entry = useOpsCacheStore.getState().logsByKey[logsCacheKey];
    return isOpsCacheUsable(entry, opsUserId) ? entry.data.total : 0;
  });
  const [hasMore, setHasMore] = useState(() => {
    const entry = useOpsCacheStore.getState().logsByKey[logsCacheKey];
    return isOpsCacheUsable(entry, opsUserId) ? entry.data.hasMore : false;
  });
  const [users, setUsers] = useState<UserProfile[]>(() => {
    const entry = useOpsCacheStore.getState().usersDirectory;
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : [];
  });
  const [selectedLogFallback, setSelectedLogFallback] =
    useState<AuditLogEntry | null>(null);
  const [loading, setLoading] = useState(() => {
    const entry = useOpsCacheStore.getState().logsByKey[logsCacheKey];
    return !isOpsCacheUsable(entry, opsUserId);
  });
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
    if (!canFetchOps) return;
    let cancelled = false;
    void (async () => {
      const cachedUsers = useOpsCacheStore.getState().usersDirectory;
      if (isOpsCacheUsable(cachedUsers, opsUserId)) {
        setUsers(cachedUsers.data);
      }
      if (isOpsCacheFresh(cachedUsers, opsUserId, dataRevision, 60_000)) {
        return;
      }
      const res = await dedupeOpsRequest(
        `users-dir:${opsUserId}:${dataRevision}`,
        () =>
          userService.searchUsers({
            pageSize: 100,
            sortBy: "name_asc",
          }),
      );
      if (!cancelled && res.success) {
        setUsers(res.data.items);
        useOpsCacheStore
          .getState()
          .setUsersDirectory(res.data.items, opsUserId, dataRevision);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canFetchOps, opsUserId, dataRevision]);

  useEffect(() => {
    if (!canFetchOps) return;
    let cancelled = false;

    void (async () => {
      const cachedPage = useOpsCacheStore.getState().logsByKey[logsCacheKey];
      if (isOpsCacheUsable(cachedPage, opsUserId)) {
        setItems(cachedPage.data.items);
        setTotal(cachedPage.data.total);
        setHasMore(cachedPage.data.hasMore);
        setLoading(false);
      }
      if (isOpsCacheFresh(cachedPage, opsUserId, dataRevision)) {
        setLoading(false);
        return;
      }

      const res = await dedupeOpsRequest(
        `logs-page:${opsUserId}:${logsCacheKey}:${dataRevision}`,
        () =>
          adminService.listLogs({
            ...queryFilters,
            page: pageNum,
            pageSize: PAGE_SIZE,
          }),
      );
      if (cancelled) return;
      if (res.success) {
        setItems(res.data.items);
        setTotal(res.data.total);
        setHasMore(res.data.hasMore);
        useOpsCacheStore
          .getState()
          .setLogsPage(logsCacheKey, res.data, opsUserId, dataRevision);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [canFetchOps, opsUserId, logsCacheKey, queryFilters, pageNum, dataRevision]);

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold tracking-[-0.025em] text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.logs.pageTitle}
            </h2>
            <span
              data-testid="logs-matching-total"
              className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-zinc-800 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-200"
            >
              {total} {t.admin.logs.matchingCountSuffix}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {t.admin.logs.pageSubtitle}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="logs-refresh-btn"
            onClick={handleRefresh}
            aria-label={t.admin.refreshData}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-zinc-200/90 bg-white px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.09] dark:bg-[#141419] dark:text-zinc-200 dark:hover:bg-[#1C1C23]"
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
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-55 dark:border-white/[0.09] dark:bg-[#141419] dark:text-zinc-200 dark:hover:bg-[#1C1C23]"
          >
            {exportingKind === "json" ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download className="size-3.5 shrink-0" aria-hidden="true" />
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
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-55 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {exportingKind === "csv" ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{t.admin.logs.exportCsv}</span>
          </button>
        </div>
      </div>

      {/* Multi-Facet Carbon Filter Bar */}
      <BentoCard
        as="div"
        delayIndex={0}
        outerRadius={20}
        padPx={16}
        className="space-y-3 rounded-[20px] p-4"
      >
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-12">
          <div className="relative md:col-span-2 xl:col-span-3">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInputValue}
              onChange={(e) => setSearchDraft(e.target.value)}
              data-testid="logs-search-input"
              placeholder={t.admin.logs.searchPlaceholder}
              aria-label={t.admin.logs.searchPlaceholder}
              className={cn(INPUT_CLASS, "pr-3.5 pl-10")}
            />
          </div>

          <select
            aria-label={t.admin.logs.allCategories}
            data-testid="logs-filter-category"
            value={urlState.category}
            onChange={(e) =>
              setUrlState({ category: e.target.value, page: "1" })
            }
            className={cn(INPUT_CLASS, "px-3 xl:col-span-2")}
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
            className={cn(INPUT_CLASS, "px-3 xl:col-span-2")}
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
            className={cn(INPUT_CLASS, "px-3 xl:col-span-2")}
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

          <div className="grid grid-cols-2 gap-2 md:col-span-2 xl:col-span-3">
            <input
              type="date"
              aria-label={t.admin.logs.dateFromLabel}
              data-testid="logs-filter-from"
              value={urlState.from}
              onChange={(e) => setUrlState({ from: e.target.value, page: "1" })}
              className={cn(INPUT_CLASS, "min-w-0 px-2.5 text-xs")}
            />
            <input
              type="date"
              aria-label={t.admin.logs.dateToLabel}
              data-testid="logs-filter-to"
              value={urlState.to}
              onChange={(e) => setUrlState({ to: e.target.value, page: "1" })}
              className={cn(INPUT_CLASS, "min-w-0 px-2.5 text-xs")}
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
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/[0.06]"
            >
              <FilterX className="size-3.5" aria-hidden="true" />
              <span>{t.admin.logs.clearFilters}</span>
            </button>
          </div>
        )}
      </BentoCard>

      {/* Responsive Carbon Table + Stacked Mobile Cards */}
      <BentoCard
        as="section"
        delayIndex={1}
        outerRadius={20}
        padPx={16}
        className="overflow-hidden rounded-[20px]"
      >
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <ScrollText
              className="mb-3 size-9 text-zinc-400 dark:text-zinc-600"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.logs.emptyTitle}
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.logs.emptyDescription}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200/80 bg-zinc-100/70 text-[11px] font-semibold text-zinc-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-400">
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
                  className="divide-y divide-zinc-200/70 dark:divide-white/[0.05]"
                >
                  {items.map((log) => {
                    const actorDisplay =
                      log.actorName ||
                      (log.actorId === "system"
                        ? t.admin.labels.systemActor
                        : log.actorId || t.admin.labels.systemActor);
                    return (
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
                        className="cursor-pointer transition-colors hover:bg-zinc-50 focus-visible:bg-zinc-100 focus-visible:outline-none dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.05]"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                          {formatIsoCompact(log.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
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
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-zinc-200/80 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-zinc-300">
                              {t.admin.auditCategories[log.category]}
                            </span>
                            <code className="rounded-md border border-zinc-200/80 bg-zinc-100/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-100">
                              {log.action}
                            </code>
                          </div>
                        </td>
                        <td className="max-w-[190px] px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-100 text-[10px] font-bold text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
                              {getInitials(actorDisplay)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                                {actorDisplay}
                              </p>
                              {log.actorFaculty && (
                                <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                                  {log.actorFaculty}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[220px] px-3 py-3">
                          <p className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                            {log.targetLabel || log.targetId || "—"}
                          </p>
                          {log.targetType && (
                            <p className="truncate font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                              {log.targetType}
                            </p>
                          )}
                        </td>
                        <td className="max-w-[170px] px-4 py-3 text-right">
                          <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {log.route || "—"}
                          </p>
                          {log.locale && (
                            <span className="inline-block rounded border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.2 text-[10px] font-semibold uppercase text-zinc-600 dark:border-white/[0.07] dark:bg-[#18181D] dark:text-zinc-300">
                              {log.locale}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <ul className="divide-y divide-zinc-200/70 md:hidden dark:divide-white/[0.06]">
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
                    className="flex min-h-11 w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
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
                        <code className="rounded border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-100">
                          {log.action}
                        </code>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {formatIsoCompact(log.timestamp)}
                      </span>
                    </div>

                    <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
                      <strong className="font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                        {log.actorName ||
                          log.actorId ||
                          t.admin.labels.systemActor}
                      </strong>
                      {log.targetLabel ? ` — ${log.targetLabel}` : ""}
                    </p>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200/80 bg-zinc-50 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
              <p
                data-testid="logs-pagination-summary"
                className="text-xs font-medium tabular-nums text-zinc-600 dark:text-zinc-400"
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
                  className="inline-flex min-h-11 items-center gap-1 rounded-[8px] border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-40 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{t.admin.logs.prevPage}</span>
                </button>
                <button
                  type="button"
                  data-testid="logs-next-page"
                  disabled={!hasMore}
                  onClick={() => setUrlState({ page: String(pageNum + 1) })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-[8px] border border-zinc-200/90 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 disabled:opacity-40 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
                >
                  <span>{t.admin.logs.nextPage}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </BentoCard>

      <LogDetailDrawer
        log={activeLog}
        onClose={() => setUrlState({ log: "" })}
      />
    </div>
  );
}
