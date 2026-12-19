"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

export interface CreatorActionMenuProps {
  /** Stable prefix used for E2E selectors (`${testIdPrefix}-trigger`, `-edit`, `-delete`). */
  testIdPrefix: string;
  onEdit: () => void;
  onDelete: () => void;
  /** Optional accessible label describing the target item. */
  ariaLabel?: string;
  /** Visual variant: `"card"` for standard card headers, `"overlay"` over cover photos. */
  variant?: "card" | "overlay";
  className?: string;
}

/**
 * Creator-only `...` overflow dropdown menu for Edit & Delete actions.
 * Strictly stops click/pointer propagation so interacting with the trigger or
 * menu items never triggers parent card navigation or detail drawers.
 */
export function CreatorActionMenu({
  testIdPrefix,
  onEdit,
  onDelete,
  ariaLabel,
  variant = "card",
  className,
}: CreatorActionMenuProps) {
  const { t } = useTranslation();

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      className={cn("inline-flex shrink-0", className)}
    >
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            data-testid={`${testIdPrefix}-trigger`}
            aria-label={ariaLabel ?? t.creatorCrud.moreActions}
            title={ariaLabel ?? t.creatorCrud.moreActions}
            onClick={(e) => {
              e.stopPropagation();
            }}
            className={cn(
              "inline-flex min-h-9 min-w-9 items-center justify-center rounded-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 dark:focus-visible:ring-white/30",
              variant === "overlay"
                ? "border border-white/20 bg-surface-card/90 text-ink shadow-xs backdrop-blur-xs hover:bg-surface-card dark:bg-[#111114]/90 dark:text-zinc-100 dark:hover:bg-[#1C1C22]"
                : "border border-transparent text-muted-ink hover:border-border-subtle hover:bg-canvas hover:text-ink dark:hover:border-white/[0.10] dark:hover:bg-[#18181B] dark:hover:text-white",
            )}
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            onClick={(e) => {
              e.stopPropagation();
            }}
            onPointerDownOutside={(e) => {
              // Prevent dismissing the menu from clicking through into a card link
              e.stopPropagation();
            }}
            className="z-50 w-44 rounded-[14px] border border-border-subtle bg-surface-card p-1.5 shadow-lg dark:border-white/[0.10] dark:bg-[#141418]"
          >
            <DropdownMenu.Item
              data-testid={`${testIdPrefix}-edit`}
              onSelect={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[9px] px-3 text-sm font-medium text-ink outline-none transition-colors hover:bg-brand-blue-tint hover:text-brand-blue focus:bg-brand-blue-tint focus:text-brand-blue dark:text-zinc-100 dark:hover:bg-white/[0.08] dark:hover:text-white dark:focus:bg-white/[0.08] dark:focus:text-white"
            >
              <Pencil className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.creatorCrud.edit}</span>
            </DropdownMenu.Item>

            <DropdownMenu.Separator className="my-1 h-px bg-border-subtle" />

            <DropdownMenu.Item
              data-testid={`${testIdPrefix}-delete`}
              onSelect={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[9px] px-3 text-sm font-medium text-rose-600 outline-none transition-colors hover:bg-rose-50 focus:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15 dark:focus:bg-rose-500/15"
            >
              <Trash2 className="size-4 shrink-0" aria-hidden="true" />
              <span>{t.creatorCrud.delete}</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
