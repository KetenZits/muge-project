"use client";

import { useState } from "react";
import { Check, Copy, Monitor, X } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { AuditLogEntry } from "@/types";
import { formatAdminDateTime } from "../utils";

export interface LogDetailDrawerProps {
  log: AuditLogEntry | null;
  onClose: () => void;
}

export function LogDetailDrawer({ log, onClose }: LogDetailDrawerProps) {
  const { t, locale } = useTranslation();
  const [copied, setCopied] = useState(false);

  const formattedJson = log ? JSON.stringify(log, null, 2) : "";

  const handleCopyJson = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      toast.success(t.admin.logs.copiedToast);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.success(t.admin.logs.copiedToast);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <Sheet
      open={Boolean(log)}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        data-testid="log-detail-drawer"
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-[#E2E8F0] bg-[#F4F7FB] p-0 data-[side=right]:sm:max-w-xl dark:border-[#1F2E4A] dark:bg-[#070D19]"
      >
        {log && (
          <>
            {/* Sticky Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4 sm:px-6 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      log.severity === "critical"
                        ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                        : log.severity === "warn"
                          ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                          : "bg-blue-50 text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        log.severity === "critical"
                          ? "bg-rose-600 dark:bg-rose-400"
                          : log.severity === "warn"
                            ? "bg-amber-500 dark:bg-amber-400"
                            : "bg-[#17468C] dark:bg-[#60A5FA]",
                      )}
                    />
                    {t.admin.auditSeverities[log.severity]}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                    {t.admin.auditCategories[log.category]}
                  </span>
                </div>

                <SheetTitle className="mt-2 font-mono text-base font-bold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
                  {log.action}
                </SheetTitle>
                <SheetDescription className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.admin.logs.drawerDescription}
                </SheetDescription>
              </div>

              <SheetClose asChild>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.actions.close}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#17223B] dark:hover:text-[#F1F5F9]"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </SheetClose>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              {/* Structured Key-Value Cards */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:grid-cols-2 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.logIdLabel}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {log.id}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.timestampLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {formatAdminDateTime(log.timestamp, locale)}
                  </p>
                  <p className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    {log.timestamp}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.actorLabel}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {log.actorName ||
                      (log.actorId === "system"
                        ? t.admin.labels.systemActor
                        : log.actorId || t.admin.labels.systemActor)}
                  </p>
                  {(log.actorFaculty || log.actorId) && (
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {[log.actorId, log.actorFaculty].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.targetLabel}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {log.targetLabel || log.targetId || "—"}
                  </p>
                  {(log.targetType || log.targetId) && (
                    <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {[log.targetType, log.targetId].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.routeLabel}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                    {log.route || "—"}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    {t.admin.logs.localeLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold uppercase text-slate-800 dark:text-slate-200">
                    {log.locale || "—"}
                  </p>
                </div>
              </div>

              {/* Client Context */}
              {log.clientContext && (
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-[#F1F5F9]">
                    <Monitor
                      className="size-4 text-slate-500 dark:text-slate-400"
                      aria-hidden="true"
                    />
                    <span>{t.admin.logs.clientContextHeading}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {t.admin.logs.viewportLabel}
                      </p>
                      <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {log.clientContext.viewport || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {t.admin.logs.userAgentLabel}
                      </p>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {log.clientContext.userAgentShort || "—"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Raw Formatted JSON Payload Viewer */}
              <div className="space-y-2.5 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-[#F1F5F9]">
                    {t.admin.logs.metadataHeading}
                  </h3>
                  <button
                    type="button"
                    data-testid="log-copy-json-btn"
                    onClick={() => {
                      void handleCopyJson();
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/40 hover:bg-[#EEF4FC] hover:text-[#17468C] dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
                  >
                    {copied ? (
                      <Check
                        className="size-3.5 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copied ? t.admin.logs.copiedJson : t.admin.logs.copyJson}
                    </span>
                  </button>
                </div>

                <pre
                  data-testid="log-json-payload"
                  className="max-h-[420px] overflow-x-auto rounded-xl bg-[#0B1F3A] p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border dark:border-[#1F2E4A] dark:bg-[#070D19]"
                >
                  {formattedJson}
                </pre>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
