"use client";

import { AlertTriangle, LoaderCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "@/hooks/use-translation";

export interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  targetLabel?: string;
  isDeleting?: boolean;
  onConfirm: () => void | Promise<void>;
}

/**
 * Shared destructive confirmation dialog for creator-owned delete actions.
 * Warns clearly that deletion cannot be undone and prevents accidental taps.
 */
export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  targetLabel,
  isDeleting = false,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isDeleting) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent
        data-testid="confirm-delete-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-[calc(100%-1.5rem)] max-w-md gap-0 overflow-hidden rounded-[20px] border border-border-subtle bg-surface-card p-0 dark:border-white/[0.10] dark:bg-[#121216] sm:max-w-md"
      >
        <div className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="text-base font-bold tracking-tight text-ink sm:text-lg">
                {title}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed text-muted-ink">
                {description}
              </DialogDescription>
            </DialogHeader>
          </div>

          {targetLabel && (
            <div className="rounded-[12px] border border-border-subtle bg-canvas/80 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-[#18181B]">
              <p className="line-clamp-2 text-sm font-semibold text-ink">
                {targetLabel}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="m-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border-subtle bg-canvas/60 px-5 py-3.5 dark:border-white/[0.08] dark:bg-[#0D0D10] sm:px-6">
          <button
            type="button"
            data-testid="confirm-delete-cancel"
            disabled={isDeleting}
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227]"
          >
            {t.creatorCrud.cancel}
          </button>
          <button
            type="button"
            data-testid="confirm-delete-submit"
            disabled={isDeleting}
            onClick={() => {
              void onConfirm();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-500"
          >
            {isDeleting && (
              <LoaderCircle
                className="size-4 animate-spin"
                aria-hidden="true"
              />
            )}
            <span>
              {isDeleting
                ? t.creatorCrud.deleting
                : t.creatorCrud.confirmDeleteBtn}
            </span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
