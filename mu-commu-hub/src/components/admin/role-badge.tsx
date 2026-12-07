"use client";

import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

export interface RoleBadgeProps {
  role: UserRole;
  /** `"light"` adapts to active theme; `"dark"` is tuned for permanent dark surfaces. */
  surface?: "light" | "dark";
  size?: "sm" | "md";
  className?: string;
  "data-testid"?: string;
}

/**
 * Refined dot-prefixed monochrome role badge for MU Connect's 3-tier RBAC
 * (`admin`, `personnel`, `user`) styled for the Obsidian Carbon Operations Console.
 */
export function RoleBadge({
  role,
  surface = "light",
  size = "sm",
  className,
  "data-testid": testId,
}: RoleBadgeProps) {
  const { t } = useTranslation();

  const dotClass =
    role === "admin"
      ? "bg-amber-500 dark:bg-amber-400"
      : role === "personnel"
        ? "bg-blue-600 dark:bg-blue-400"
        : "bg-zinc-400 dark:bg-zinc-500";

  const surfaceClass =
    surface === "dark"
      ? "border-white/[0.1] bg-white/[0.06] text-zinc-100"
      : "border-zinc-200/90 bg-zinc-100/90 text-zinc-800 dark:border-white/[0.09] dark:bg-white/[0.06] dark:text-zinc-200";

  return (
    <span
      data-testid={testId}
      data-role={role}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold tracking-tight",
        size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]",
        surfaceClass,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          surface === "dark"
            ? role === "admin"
              ? "bg-amber-400"
              : role === "personnel"
                ? "bg-blue-400"
                : "bg-zinc-400"
            : dotClass,
        )}
      />
      <span>{t.admin.rbac.roleNames[role]}</span>
    </span>
  );
}
