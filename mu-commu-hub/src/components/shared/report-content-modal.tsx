"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Flag, LoaderCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import {
  REPORT_REASONS,
  createReportSchema,
  type CreateReportSchemaInput,
} from "@/lib/validation";
import { reportService } from "@/services";
import { useUiStore, type ReportModalTarget } from "@/stores/ui-store";
import type { ReportReason } from "@/types";

interface ReportContentFormProps {
  target: ReportModalTarget;
  onClose: () => void;
}

function ReportContentForm({ target, onClose }: ReportContentFormProps) {
  const { t } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CreateReportSchemaInput>({
    resolver: zodResolver(createReportSchema),
    defaultValues: {
      targetType: target.targetType,
      targetId: target.targetId,
      targetLabel: target.targetLabel,
      ...(target.targetOwnerId ? { targetOwnerId: target.targetOwnerId } : {}),
      reason: "spam",
      details: "",
    },
  });

  const selectedReason = useWatch({ control, name: "reason" });
  const detailsValue = useWatch({ control, name: "details" }) ?? "";
  const detailsLen = detailsValue.trim().length;

  const onSubmit = async (values: CreateReportSchemaInput) => {
    const res = await reportService.submitReport(values);
    if (!res.success) {
      if (res.error.code === "DUPLICATE_REPORT") {
        toast.info(t.reports.duplicateToast);
        onClose();
        return;
      }
      toast.error(res.error.message || t.reports.errorToast);
      return;
    }

    bumpDataRevision();
    toast.success(t.reports.submittedToast);
    onClose();
  };

  const targetTypeLabel = t.reports.targetTypes[target.targetType];

  const detailsErrorMessage = errors.details
    ? detailsLen > 1000
      ? t.reports.validationDetailsLong
      : t.reports.validationDetailsShort
    : null;

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
      noValidate
      data-testid="report-content-form"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Sticky Calm Header */}
      <DialogHeader className="shrink-0 border-b border-[#E5EBF2] bg-white px-5 pt-5 pb-4 pr-12 text-left dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400"
          >
            <ShieldAlert className="size-4.5" />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-base font-bold tracking-tight text-slate-900 dark:text-[#FAFAFA] sm:text-lg">
              {t.reports.modalTitle}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
              {t.reports.modalDescription}
            </DialogDescription>
          </div>
        </div>

        {/* Target Summary Chip */}
        <div
          data-testid="report-target-summary"
          className="mt-3 flex items-center gap-2 rounded-[10px] border border-[#E5EBF2] bg-[#F8FAFC] px-3 py-2 text-xs dark:border-white/[0.08] dark:bg-[#18181B]"
        >
          <Flag className="size-3.5 shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
          <span className="shrink-0 font-semibold text-slate-600 dark:text-zinc-400">
            {t.reports.reportingPrefix} {targetTypeLabel}:
          </span>
          <span className="min-w-0 truncate font-semibold text-slate-900 dark:text-[#FAFAFA]">
            {target.targetLabel}
          </span>
        </div>
      </DialogHeader>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
        {/* Reason Radio-Card Picker */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold tracking-tight text-slate-900 dark:text-[#FAFAFA]">
            {t.reports.reasonLabel}
          </legend>

          <div
            role="radiogroup"
            aria-label={t.reports.reasonLabel}
            className="space-y-2"
          >
            {REPORT_REASONS.map((reasonKey: ReportReason) => {
              const checked = selectedReason === reasonKey;
              const copy = t.reports.reasons[reasonKey];
              return (
                <button
                  key={reasonKey}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  data-testid={`report-reason-${reasonKey}`}
                  onClick={() =>
                    setValue("reason", reasonKey, {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                  }
                  className={cn(
                    "flex min-h-11 w-full items-start gap-3 rounded-[10px] border px-3.5 py-2.5 text-left transition-colors",
                    checked
                      ? "border-[#17468C] bg-[#EEF4FC]/70 dark:border-white/35 dark:bg-white/[0.07]"
                      : "border-[#E5EBF2] bg-white hover:border-[#C7D6EA] hover:bg-slate-50/70 dark:border-white/[0.08] dark:bg-[#111114] dark:hover:border-white/15 dark:hover:bg-[#18181B]",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                      checked
                        ? "border-[#17468C] bg-[#17468C] dark:border-white dark:bg-white"
                        : "border-slate-300 bg-white dark:border-zinc-600 dark:bg-[#09090B]",
                    )}
                  >
                    {checked && (
                      <span className="size-1.5 rounded-full bg-white dark:bg-zinc-950" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-sm leading-snug font-semibold",
                        checked
                          ? "text-[#17468C] dark:text-[#FAFAFA]"
                          : "text-slate-900 dark:text-zinc-200",
                      )}
                    >
                      {copy.label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      {copy.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Additional Details Textarea */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="report-details-input"
              className="text-xs font-bold text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.reports.detailsLabel}
            </label>
            <span
              className={cn(
                "text-[11px] font-medium tabular-nums",
                detailsLen > 0 && detailsLen < 10
                  ? "text-amber-700 dark:text-amber-300"
                  : detailsLen >= 900
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-slate-500 dark:text-zinc-400",
              )}
            >
              {detailsValue.length} / 1000
            </span>
          </div>
          <textarea
            id="report-details-input"
            rows={3}
            maxLength={1000}
            data-testid="report-details-input"
            placeholder={t.reports.detailsPlaceholder}
            {...register("details")}
            className="w-full rounded-[10px] border border-[#D8E1EC] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors hover:border-[#B6C5D8] focus:border-[#17468C] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/30"
          />
          {detailsErrorMessage ? (
            <p
              role="alert"
              data-testid="report-details-error"
              className="text-xs font-semibold text-rose-600 dark:text-rose-400"
            >
              {detailsErrorMessage}
            </p>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {t.reports.detailsMinHint}
            </p>
          )}
        </div>

        {/* Reassurance Strip */}
        <div className="flex items-start gap-2 rounded-[10px] border border-emerald-200/70 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
          <ShieldCheck
            className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p className="leading-relaxed">{t.reports.reassuranceNote}</p>
        </div>
      </div>

      {/* Sticky Action Footer */}
      <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[#E5EBF2] bg-white px-5 py-3.5 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <button
          type="button"
          data-testid="report-cancel-btn"
          onClick={onClose}
          className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[#D8E1EC] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
        >
          {t.reports.cancel}
        </button>
        <button
          type="submit"
          data-testid="report-submit-btn"
          disabled={isSubmitting}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-5 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-[#0F3672] disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 sm:flex-none"
        >
          {isSubmitting && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          <span>{isSubmitting ? t.reports.submitting : t.reports.submit}</span>
        </button>
      </footer>
    </form>
  );
}

/**
 * Global user-facing Report Content / User Modal mounted once inside `AppShell`.
 * Strictly calls `reportService` (never accesses IndexedDB directly).
 */
export function ReportContentModal() {
  const reportTarget = useUiStore((s) => s.reportTarget);
  const closeReportModal = useUiStore((s) => s.closeReportModal);

  return (
    <Dialog
      open={Boolean(reportTarget)}
      onOpenChange={(open) => {
        if (!open) closeReportModal();
      }}
    >
      <DialogContent
        data-testid="report-content-modal"
        className="z-[60] flex max-h-[90svh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-[20px] border border-[#E5EBF2] bg-[#F8FAFC] p-0 dark:border-white/[0.08] dark:bg-[#0D0D10] sm:max-w-lg"
      >
        {reportTarget && (
          <ReportContentForm
            key={`${reportTarget.targetType}-${reportTarget.targetId}`}
            target={reportTarget}
            onClose={closeReportModal}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
