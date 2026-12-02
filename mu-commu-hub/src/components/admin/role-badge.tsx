"use client";

import { ShieldCheck, User as UserIcon, UserCog } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

export interface RoleBadgeProps {
  role: UserRole;
  /** `"light"` for white cards/tables; `"dark"` for Deep Navy sidebar/vault headers. */
  surface?: "light" | "dark";
  size?: "sm" | "md";
  className?: string;
  "data-testid"?: string;
}

/** Consistent visual badge for MU Connect's 3-tier RBAC roles (`admin`, `personnel`, `user`). */
export function RoleBadge({
  role,
  surface = "light",
  size = "sm",
  className,
  "data-testid": testId,
}: RoleBadgeProps) {
  const { t } = useTranslation();

  const Icon =
    role === "admin" ? ShieldCheck : role === "personnel" ? UserCog : UserIcon;

  const toneClass =
    surface === "dark"
      ? role === "admin"
        ? "border-[#F5BA18]/40 bg-[#F5BA18]/18 text-[#FCD34D]"
        : role === "personnel"
          ? "border-sky-300/35 bg-sky-400/18 text-sky-200"
          : "border-white/15 bg-white/10 text-slate-300"
      : role === "admin"
        ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
        : role === "personnel"
          ? "border-sky-200 bg-[#EEF4FC] text-[#17468C] dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-300"
          : "border-slate-200 bg-slate-100 text-slate-600 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-300";

  return (
    <span
      data-testid={testId}
      data-role={role}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-bold tracking-tight",
        size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[10px]",
        toneClass,
        className,
      )}
    >
      <Icon
        className={cn(
          size === "md" ? "size-3.5" : "size-3",
          surface === "light" && role === "admin" && "text-amber-600 dark:text-amber-300",
        )}
        aria-hidden="true"
      />
      <span>{t.admin.rbac.roleNames[role]}</span>
    </span>
  );
}
