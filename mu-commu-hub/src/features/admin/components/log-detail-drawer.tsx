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
        className="ops-console flex h-dvh w-full max-w-full flex-col gap-0 border-l border-zinc-200/80 bg-[#F7F7F8] p-0 dark:border-white/[0.08] dark:bg-[#09090B] data-[side=right]:sm:max-w-xl"
      >
        {log && (
          <>
            {/* Sticky Header */}
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200/80 bg-white px-5 py-4 dark:border-white/[0.07] dark:bg-[#0D0D10] sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                      log.severity === "critical"
                        ? "border-rose-200/90 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                        : log.severity === "warn"
                          ? "border-orange-200/90 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300"
                          : "border-zinc-200/90 bg-zinc-100 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        log.severity === "critical"
                          ? "bg-rose-500"
                          : log.severity === "warn"
                            ? "bg-orange-400"
                            : "bg-emerald-500",
                      )}
                    />
                    {t.admin.auditSeverities[log.severity]}
                  </span>
                  <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
                    {t.admin.auditCategories[log.category]}
                  </span>
                </div>

                <SheetTitle className="mt-2 font-mono text-base font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  {log.action}
                </SheetTitle>
                <SheetDescription className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t.admin.logs.drawerDescription}
                </SheetDescription>
              </div>

              <SheetClose asChild>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.actions.close}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[10px] text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </SheetClose>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              {/* Structured Key-Value Card */}
              <div className="ops-card grid grid-cols-1 gap-3.5 rounded-[20px] p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.logIdLabel}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-200">
                    {log.id}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.timestampLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-200">
                    {formatAdminDateTime(log.timestamp, locale)}
                  </p>
                  <p className="truncate font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                    {log.timestamp}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.actorLabel}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {log.actorName ||
                      (log.actorId === "system"
                        ? t.admin.labels.systemActor
                        : log.actorId || t.admin.labels.systemActor)}
                  </p>
                  {(log.actorFaculty || log.actorId) && (
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {[log.actorId, log.actorFaculty].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.targetLabel}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {log.targetLabel || log.targetId || "—"}
                  </p>
                  {(log.targetType || log.targetId) && (
                    <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {[log.targetType, log.targetId].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.routeLabel}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-medium text-zinc-900 dark:text-zinc-200">
                    {log.route || "—"}
                  </p>
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {t.admin.logs.localeLabel}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold uppercase text-zinc-900 dark:text-zinc-200">
                    {log.locale || "—"}
                  </p>
                </div>
              </div>

              {/* Client Context */}
              {log.clientContext && (
                <div className="ops-card rounded-[20px] p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    <Monitor
                      className="size-4 text-zinc-500 dark:text-zinc-400"
                      aria-hidden="true"
                    />
                    <span>{t.admin.logs.clientContextHeading}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                        {t.admin.logs.viewportLabel}
                      </p>
                      <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-200">
                        {log.clientContext.viewport || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                        {t.admin.logs.userAgentLabel}
                      </p>
                      <p className="font-semibold text-zinc-900 dark:text-zinc-200">
                        {log.clientContext.userAgentShort || "—"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Obsidian JSON Payload Frame */}
              <div className="ops-card space-y-2.5 rounded-[20px] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {t.admin.logs.metadataHeading}
                  </h3>
                  <button
                    type="button"
                    data-testid="log-copy-json-btn"
                    onClick={() => {
                      void handleCopyJson();
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-zinc-950 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    {copied ? (
                      <Check
                        className="size-3.5 text-emerald-400 dark:text-emerald-600"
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
                  className="max-h-[420px] overflow-x-auto rounded-[8px] border border-zinc-800 bg-[#09090B] p-4 font-mono text-xs leading-relaxed text-zinc-200 dark:border-white/[0.08]"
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
