"use client";

import { Sparkles, Target } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { ActivityMode } from "@/types";

export interface ModeBadgeProps {
  mode: ActivityMode;
  size?: "sm" | "md";
  showIcon?: boolean;
  className?: string;
}

/**
 * Dual-mode semantic pill badge distinguishing Casual hangouts from Serious teams/projects.
 * Uses high-contrast accessible color pairs + distinct icons (never color alone).
 */
export function ModeBadge({
  mode,
  size = "md",
  showIcon = true,
  className,
}: ModeBadgeProps) {
  const { t } = useTranslation();
  const isCasual = mode === "casual";
  const Icon = isCasual ? Sparkles : Target;
  const label = isCasual ? t.modes.casual : t.modes.serious;

  return (
    <span
      data-mode={mode}
      className={cn(
        "inline-flex items-center rounded-full border font-semibold whitespace-nowrap",
        size === "sm"
          ? "gap-1.5 px-2.5 py-0.5 text-xs"
          : "gap-1.5 px-3 py-1 text-xs sm:text-[13px]",
        isCasual
          ? "border-mode-casual-border bg-mode-casual-tint text-mode-casual-text dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200"
          : "border-mode-serious-border bg-mode-serious-tint text-mode-serious-text dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "hidden size-1.5 shrink-0 rounded-full dark:inline-block",
          isCasual ? "bg-emerald-400" : "bg-zinc-200",
        )}
      />
      {showIcon && (
        <Icon
          className={cn(
            size === "sm" ? "size-3" : "size-3.5",
            "shrink-0 dark:text-zinc-400",
          )}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}
