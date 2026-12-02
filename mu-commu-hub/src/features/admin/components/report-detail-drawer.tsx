"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  LoaderCircle,
  ShieldAlert,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import {
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  updateReportStatusSchema,
  type UpdateReportStatusSchemaInput,
} from "@/lib/validation";
import { adminService, reportService } from "@/services";
import type { ReportTargetPreview } from "@/services/contracts";
import { useUiStore } from "@/stores/ui-store";
import type {
  ContentReport,
  ModerationActionType,
  ReportPriority,
  ReportStatus,
  ReportTargetType,
  UserProfile,
} from "@/types";
import { formatAdminDateTime, getInitials } from "../utils";

export interface ReportDetailDrawerProps {
  report: ContentReport | null;
  reporter: UserProfile | null;
  onClose: () => void;
  onUpdated: (updated: ContentReport) => void;
}

const VALID_ACTIONS_BY_TARGET: Record<
  ReportTargetType,
  readonly ModerationActionType[]
> = {
  event: ["none", "cancel_event", "warn_user", "suspend_user"],
  community_post: ["none", "delete_post", "warn_user", "suspend_user"],
  connect_listing: ["none", "close_listing", "warn_user", "suspend_user"],
  gallery_item: ["none", "delete_gallery_item", "warn_user", "suspend_user"],
  user: ["none", "warn_user", "suspend_user"],
  conversation: ["none", "warn_user", "suspend_user"],
};

const DESTRUCTIVE_ACTIONS: ReadonlySet<ModerationActionType> = new Set([
  "suspend_user",
  "cancel_event",
  "close_listing",
  "delete_post",
  "delete_gallery_item",
]);

function priorityBadgeTone(priority: ReportPriority): string {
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

function statusBadgeTone(status: ReportStatus): string {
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

function PreviewImage({ src, alt }: { src: string; alt: string }) {
  const resolved = useMediaUrl(src);
  if (!resolved) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-slate-100 dark:border-[#1F2E4A] dark:bg-[#17223B]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        className="max-h-44 w-full object-cover"
      />
    </div>
  );
}

function ReportDetailFormBody({
  report,
  reporter,
  onClose,
  onUpdated,
}: {
  report: ContentReport;
  reporter: UserProfile | null;
  onClose: () => void;
  onUpdated: (updated: ContentReport) => void;
}) {
  const { t, locale } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const reporterAvatarSrc = useMediaUrl(reporter?.avatarUrl);

  const [preview, setPreview] = useState<ReportTargetPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewTick, setPreviewTick] = useState(0);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setPreviewLoading(true);
      const res = await adminService.resolveReportTargetPreview(
        report.targetType,
        report.targetId,
      );
      if (cancelled) return;
      setPreview(res.success ? res.data : null);
      setPreviewLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [report.targetType, report.targetId, previewTick]);

  const allowedActions = VALID_ACTIONS_BY_TARGET[report.targetType];

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { isSubmitting },
  } = useForm<UpdateReportStatusSchemaInput>({
    resolver: zodResolver(updateReportStatusSchema),
    defaultValues: {
      status: report.status,
      priority: report.priority,
      resolutionAction:
        report.resolutionAction &&
        allowedActions.includes(report.resolutionAction)
          ? report.resolutionAction
          : "none",
      adminNote: report.adminNote ?? "",
    },
  });

  const watchedStatus = useWatch({ control, name: "status" });
  const watchedAction = (useWatch({ control, name: "resolutionAction" }) ??
    "none") as ModerationActionType;

  const isDestructive = DESTRUCTIVE_ACTIONS.has(watchedAction);
  const requiresNote =
    watchedAction !== "none" ||
    watchedStatus === "resolved" ||
    watchedStatus === "dismissed";

  const onSubmit = async (values: UpdateReportStatusSchemaInput) => {
    const trimmedNote = (values.adminNote ?? "").trim();
    if (requiresNote && trimmedNote.length < 4) {
      setNoteError(t.admin.reports.adminNoteRequiredError);
      return;
    }
    if (isDestructive && !confirmChecked) {
      return;
    }

    setNoteError(null);
    const res = await reportService.updateReport(report.id, {
      status: values.status,
      priority: values.priority,
      resolutionAction: values.resolutionAction ?? "none",
      adminNote: trimmedNote || undefined,
    });

    if (!res.success) {
      toast.error(res.error.message || t.admin.reports.decisionErrorToast);
      return;
    }

    setConfirmChecked(false);
    setPreviewTick((prev) => prev + 1);
    bumpDataRevision();
    onUpdated(res.data);
    toast.success(t.admin.reports.decisionSavedToast);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Sticky Drawer Header */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-4 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                priorityBadgeTone(report.priority),
              )}
            >
              {t.reports.priorities[report.priority]}
            </span>
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                statusBadgeTone(report.status),
              )}
            >
              {t.reports.statuses[report.status]}
            </span>
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
              {report.id}
            </span>
          </div>
          <SheetTitle className="mt-2 text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg">
            {t.admin.reports.drawerTitle}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.admin.reports.drawerDescription}
          </SheetDescription>
        </div>

        <SheetClose asChild>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#17223B] dark:hover:text-slate-100"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </SheetClose>
      </div>

      {/* Scrollable Review Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {/* 1. Reporter & Submitted Details */}
        <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.reports.reporterHeading}
            </h3>
            <span className="rounded-full bg-[#EEF4FC] px-2.5 py-0.5 text-[11px] font-semibold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
              {t.reports.reasons[report.reason].label}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Avatar className="size-10 shrink-0 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
              {reporterAvatarSrc && (
                <AvatarImage
                  src={reporterAvatarSrc}
                  alt={reporter?.displayName ?? report.reporterId}
                />
              )}
              <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#17468C]/40 dark:text-[#93C5FD]">
                {getInitials(reporter?.displayName ?? report.reporterId)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {reporter ? reporter.displayName : report.reporterId}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {reporter
                  ? `@${reporter.username} · ${reporter.faculty}`
                  : report.reporterId}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1F2E4A] dark:bg-[#17223B]">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {t.admin.reports.reportDetailsHeading}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              “{report.details}”
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              {t.admin.reports.createdLabel}:{" "}
              <strong className="tabular-nums text-slate-700 dark:text-slate-200">
                {formatAdminDateTime(report.createdAt, locale)}
              </strong>
            </span>
            <span>
              {t.admin.reports.updatedLabel}:{" "}
              <strong className="tabular-nums text-slate-700 dark:text-slate-200">
                {formatAdminDateTime(report.updatedAt, locale)}
              </strong>
            </span>
          </div>
        </section>

        {/* 2. Live Target Content Preview */}
        <section
          data-testid="report-live-target-preview"
          className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.reports.livePreviewHeading}
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
              {t.reports.targetTypes[report.targetType]}
            </span>
          </div>

          {previewLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-3/4 rounded-md" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : !preview || !preview.exists ? (
            <div
              data-testid="report-target-removed"
              className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-300"
            >
              <UserX className="mt-0.5 size-4 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  {t.admin.reports.targetRemovedTitle}
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  {t.admin.reports.targetRemovedDescription}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {preview.imageUrl && (
                <PreviewImage src={preview.imageUrl} alt={preview.title} />
              )}

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {preview.title}
                  </p>
                  {preview.status && (
                    <span
                      data-testid="report-preview-live-status"
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                        preview.status === "cancelled" ||
                          preview.status === "closed" ||
                          preview.status === "suspended"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                          : preview.status === "warned"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                            : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                      )}
                    >
                      {preview.status}
                    </span>
                  )}
                </div>
                {preview.subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {preview.subtitle}
                  </p>
                )}
              </div>

              {preview.body && (
                <p className="line-clamp-4 whitespace-pre-line rounded-xl bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-700 dark:bg-[#17223B] dark:text-slate-300">
                  {preview.body}
                </p>
              )}

              {preview.metaPairs.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {preview.metaPairs.map((pair) => (
                    <span
                      key={pair.label}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] text-slate-600 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-300"
                    >
                      <span className="text-slate-400 dark:text-slate-500">
                        {pair.label}:
                      </span>{" "}
                      <strong className="font-semibold text-slate-800 dark:text-slate-100">
                        {pair.value}
                      </strong>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] pt-2.5 text-xs dark:border-[#1F2E4A]">
                {preview.ownerName ? (
                  <span className="truncate text-slate-600 dark:text-slate-300">
                    {preview.ownerName}
                    {preview.ownerFaculty ? ` · ${preview.ownerFaculty}` : ""}
                    {preview.ownerModerationStatus &&
                      preview.ownerModerationStatus !== "active" && (
                        <strong className="ml-1.5 text-amber-700 uppercase dark:text-amber-300">
                          [{preview.ownerModerationStatus}]
                        </strong>
                      )}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {preview.targetId}
                  </span>
                )}

                {preview.deepLink && (
                  <Link
                    href={preview.deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#17468C] hover:underline dark:text-[#60A5FA]"
                  >
                    <span>{t.admin.reports.openInApp}</span>
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 3. Moderation Decision Form */}
        <form
          id="report-moderation-form"
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
          noValidate
          data-testid="report-decision-form"
          className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-[#17468C] dark:text-[#60A5FA]" aria-hidden="true" />
            <h3 className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.reports.decisionHeading}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="mod-status"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t.admin.reports.statusLabel}
              </label>
              <select
                id="mod-status"
                data-testid="report-decision-status"
                {...register("status")}
                className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-900 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
              >
                {REPORT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t.reports.statuses[st]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mod-priority"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t.admin.reports.priorityLabel}
              </label>
              <select
                id="mod-priority"
                data-testid="report-decision-priority"
                {...register("priority")}
                className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-900 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
              >
                {REPORT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t.reports.priorities[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dynamically Filtered Moderation Action */}
          <div className="space-y-1.5">
            <label
              htmlFor="mod-action"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t.admin.reports.actionLabel}
            </label>
            <select
              id="mod-action"
              data-testid="report-decision-action"
              value={watchedAction}
              onChange={(e) => {
                setValue(
                  "resolutionAction",
                  e.target.value as ModerationActionType,
                  { shouldDirty: true },
                );
                setConfirmChecked(false);
              }}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-900 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
            >
              {allowedActions.map((act) => (
                <option key={act} value={act}>
                  {t.reports.moderationActions[act]}
                </option>
              ))}
            </select>
          </div>

          {/* Admin Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="mod-note"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t.admin.reports.adminNoteLabel}
              {requiresNote && <span className="ml-1 text-rose-600 dark:text-rose-400">*</span>}
            </label>
            <textarea
              id="mod-note"
              rows={3}
              maxLength={1000}
              data-testid="report-decision-note"
              placeholder={t.admin.reports.adminNotePlaceholder}
              {...register("adminNote", {
                onChange: () => {
                  if (noteError) setNoteError(null);
                },
              })}
              className="w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
            />
            {noteError && (
              <p
                role="alert"
                data-testid="report-decision-note-error"
                className="text-xs font-semibold text-rose-600 dark:text-rose-400"
              >
                {noteError}
              </p>
            )}
          </div>

          {/* 2-Step Destructive Safety Check */}
          {isDestructive && (
            <label
              data-testid="report-destructive-box"
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-950 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <input
                type="checkbox"
                data-testid="report-destructive-confirm"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-rose-600"
              />
              <span className="space-y-0.5">
                <span className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle
                    className="size-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  {t.admin.reports.confirmDestructivePrefix}:{" "}
                  {t.reports.moderationActions[watchedAction]}
                </span>
                <span className="block text-rose-900/80 dark:text-rose-200/80">
                  {t.admin.reports.confirmDestructiveHint}
                </span>
              </span>
            </label>
          )}
        </form>
      </div>

      {/* Sticky Drawer Footer */}
      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[#E2E8F0] bg-white px-5 py-3.5 dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D8E1EC] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
        >
          {t.actions.close}
        </button>
        <button
          type="submit"
          form="report-moderation-form"
          data-testid="report-decision-submit"
          disabled={isSubmitting || (isDestructive && !confirmChecked)}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-2xs transition-colors disabled:opacity-50",
            isDestructive
              ? "bg-rose-600 hover:bg-rose-700"
              : "bg-[#17468C] hover:bg-[#0F3672] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]",
          )}
        >
          {isSubmitting ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isSubmitting
              ? t.admin.reports.applyingDecision
              : t.admin.reports.applyDecision}
          </span>
        </button>
      </footer>
    </div>
  );
}

export function ReportDetailDrawer({
  report,
  reporter,
  onClose,
  onUpdated,
}: ReportDetailDrawerProps) {
  return (
    <Sheet
      open={Boolean(report)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        data-testid="report-detail-drawer"
        className="flex h-dvh w-full max-w-full flex-col gap-0 border-l border-[#E2E8F0] bg-[#F4F7FB] p-0 dark:border-[#1F2E4A] dark:bg-[#070D19] data-[side=right]:sm:max-w-xl"
      >
        {report && (
          <ReportDetailFormBody
            key={`${report.id}-${report.updatedAt}`}
            report={report}
            reporter={reporter}
            onClose={onClose}
            onUpdated={onUpdated}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
