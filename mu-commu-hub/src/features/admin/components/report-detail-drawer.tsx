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
import { sanitizeNextPath } from "@/lib/security/redirect";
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

const FIELD_CLASS =
  "h-11 w-full rounded-[8px] border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-950 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:focus:border-white/25 dark:focus:bg-[#1F1F26]";

function priorityDot(priority: ReportPriority): string {
  if (priority === "critical") return "bg-rose-500";
  if (priority === "high") return "bg-orange-400";
  if (priority === "medium") return "bg-blue-500";
  return "bg-zinc-400";
}

function priorityBadgeTone(priority: ReportPriority): string {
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
  return "bg-zinc-400";
}

function statusBadgeTone(status: ReportStatus): string {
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

function PreviewImage({ src, alt }: { src: string; alt: string }) {
  const resolved = useMediaUrl(src);
  if (!resolved) return null;
  return (
    <div className="ops-tile overflow-hidden rounded-[8px]">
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
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200/80 bg-white px-5 py-4 dark:border-white/[0.07] dark:bg-[#0D0D10] sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                priorityBadgeTone(report.priority),
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  priorityDot(report.priority),
                )}
              />
              {t.reports.priorities[report.priority]}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                statusBadgeTone(report.status),
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-1.5 rounded-full", statusDot(report.status))}
              />
              {t.reports.statuses[report.status]}
            </span>
            <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
              {report.id}
            </span>
          </div>
          <SheetTitle className="mt-2 text-base font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] sm:text-lg">
            {t.admin.reports.drawerTitle}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {t.admin.reports.drawerDescription}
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

      {/* Scrollable Review Body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
        {/* 1. Reporter & Submitted Details */}
        <section className="ops-card space-y-3 rounded-[20px] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.reports.reporterHeading}
            </h3>
            <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
              {t.reports.reasons[report.reason].label}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Avatar className="size-9 shrink-0 ring-1 ring-zinc-200 dark:ring-white/10">
              {reporterAvatarSrc && (
                <AvatarImage
                  src={reporterAvatarSrc}
                  alt={reporter?.displayName ?? report.reporterId}
                />
              )}
              <AvatarFallback className="bg-zinc-200 text-xs font-bold text-zinc-800 dark:bg-white/10 dark:text-zinc-200">
                {getInitials(reporter?.displayName ?? report.reporterId)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {reporter ? reporter.displayName : report.reporterId}
              </p>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                {reporter
                  ? `@${reporter.username} · ${reporter.faculty}`
                  : report.reporterId}
              </p>
            </div>
          </div>

          <div className="ops-tile rounded-[8px] p-3">
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {t.admin.reports.reportDetailsHeading}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
              “{report.details}”
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>
              {t.admin.reports.createdLabel}:{" "}
              <strong className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                {formatAdminDateTime(report.createdAt, locale)}
              </strong>
            </span>
            <span>
              {t.admin.reports.updatedLabel}:{" "}
              <strong className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                {formatAdminDateTime(report.updatedAt, locale)}
              </strong>
            </span>
          </div>
        </section>

        {/* 2. Live Target Content Preview */}
        <section
          data-testid="report-live-target-preview"
          className="ops-card space-y-3 rounded-[20px] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.reports.livePreviewHeading}
            </h3>
            <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300">
              {t.reports.targetTypes[report.targetType]}
            </span>
          </div>

          {previewLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-3/4 rounded-md" />
              <Skeleton className="h-16 w-full rounded-[8px]" />
            </div>
          ) : !preview || !preview.exists ? (
            <div
              data-testid="report-target-removed"
              className="ops-tile flex items-start gap-2.5 rounded-[8px] p-3.5 text-xs text-zinc-600 dark:text-zinc-300"
            >
              <UserX
                className="mt-0.5 size-4 shrink-0 text-zinc-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {t.admin.reports.targetRemovedTitle}
                </p>
                <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                  {t.admin.reports.targetRemovedDescription}
                </p>
              </div>
            </div>
          ) : (
            <div className="ops-tile space-y-3 rounded-[8px] p-3.5">
              {preview.imageUrl && (
                <PreviewImage src={preview.imageUrl} alt={preview.title} />
              )}

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {preview.title}
                  </p>
                  {preview.status && (
                    <span
                      data-testid="report-preview-live-status"
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase",
                        preview.status === "cancelled" ||
                          preview.status === "closed" ||
                          preview.status === "suspended"
                          ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                          : preview.status === "warned"
                            ? "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
                      )}
                    >
                      {preview.status}
                    </span>
                  )}
                </div>
                {preview.subtitle && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {preview.subtitle}
                  </p>
                )}
              </div>

              {preview.body && (
                <p className="line-clamp-4 whitespace-pre-line rounded-lg bg-white/80 p-2.5 text-xs leading-relaxed text-zinc-700 dark:bg-[#121216] dark:text-zinc-300">
                  {preview.body}
                </p>
              )}

              {preview.metaPairs.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {preview.metaPairs.map((pair) => (
                    <span
                      key={pair.label}
                      className="rounded-lg border border-zinc-200/80 bg-white px-2 py-1 text-[11px] text-zinc-600 dark:border-white/[0.07] dark:bg-[#121216] dark:text-zinc-400"
                    >
                      <span>{pair.label}:</span>{" "}
                      <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {pair.value}
                      </strong>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-2.5 text-xs dark:border-white/[0.07]">
                {preview.ownerName ? (
                  <span className="truncate text-zinc-600 dark:text-zinc-300">
                    {preview.ownerName}
                    {preview.ownerFaculty ? ` · ${preview.ownerFaculty}` : ""}
                    {preview.ownerModerationStatus &&
                      preview.ownerModerationStatus !== "active" && (
                        <strong className="ml-1.5 text-orange-600 uppercase dark:text-orange-400">
                          [{preview.ownerModerationStatus}]
                        </strong>
                      )}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    {preview.targetId}
                  </span>
                )}

                {preview.deepLink &&
                  sanitizeNextPath(preview.deepLink, "") !== "" && (
                    <Link
                      href={sanitizeNextPath(preview.deepLink, "/home")}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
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
          className="ops-card space-y-4 rounded-[20px] p-4"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert
              className="size-4 text-zinc-700 dark:text-zinc-300"
              aria-hidden="true"
            />
            <h3 className="text-xs font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.reports.decisionHeading}
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="mod-status"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t.admin.reports.statusLabel}
              </label>
              <select
                id="mod-status"
                data-testid="report-decision-status"
                {...register("status")}
                className={FIELD_CLASS}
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
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t.admin.reports.priorityLabel}
              </label>
              <select
                id="mod-priority"
                data-testid="report-decision-priority"
                {...register("priority")}
                className={FIELD_CLASS}
              >
                {REPORT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t.reports.priorities[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mod-action"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
              className={FIELD_CLASS}
            >
              {allowedActions.map((act) => (
                <option key={act} value={act}>
                  {t.reports.moderationActions[act]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mod-note"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              {t.admin.reports.adminNoteLabel}
              {requiresNote && (
                <span className="ml-1 text-rose-500">*</span>
              )}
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
              className="w-full rounded-[8px] border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]"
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

          {isDestructive && (
            <label
              data-testid="report-destructive-box"
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[8px] border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-950 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200"
            >
              <input
                type="checkbox"
                data-testid="report-destructive-confirm"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-rose-600"
              />
              <span className="space-y-0.5">
                <span className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle
                    className="size-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  {t.admin.reports.confirmDestructivePrefix}:{" "}
                  {t.reports.moderationActions[watchedAction]}
                </span>
                <span className="block opacity-85">
                  {t.admin.reports.confirmDestructiveHint}
                </span>
              </span>
            </label>
          )}
        </form>
      </div>

      {/* Sticky Drawer Footer */}
      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-200/80 bg-white px-5 py-3.5 dark:border-white/[0.07] dark:bg-[#0D0D10] sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-zinc-200/90 bg-white px-4 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
        >
          {t.actions.close}
        </button>
        <button
          type="submit"
          form="report-moderation-form"
          data-testid="report-decision-submit"
          disabled={isSubmitting || (isDestructive && !confirmChecked)}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-5 text-sm font-semibold transition-colors disabled:opacity-45",
            isDestructive
              ? "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
              : "bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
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
        className="ops-console flex h-dvh w-full max-w-full flex-col gap-0 border-l border-zinc-200/80 bg-[#F7F7F8] p-0 dark:border-white/[0.08] dark:bg-[#09090B] data-[side=right]:sm:max-w-xl"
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
