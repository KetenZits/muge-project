"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { useTranslation } from "@/hooks/use-translation";
import type { ThemePreference } from "@/lib/theme-cookie";
import { cn } from "@/lib/utils";

export interface ThemeToggleProps {
  /** `"icon"` = compact 1-click Light ↔ Dark toggle; `"segmented"` = 3-way Light / Dark / System selector. */
  variant?: "icon" | "segmented";
  /** `"auto"` adapts to active theme; `"dark-surface"` is tuned for Deep Navy headers (e.g., Operations Vault). */
  surface?: "auto" | "dark-surface";
  className?: string;
  "data-testid"?: string;
}

/**
 * Hydration-safe, bilingual Light / Dark / System theme control.
 * Meets WCAG 44×44px (`min-h-11 min-w-11`) touch target floor and `prefers-reduced-motion`.
 */
export function ThemeToggle({
  variant = "icon",
  surface = "auto",
  className,
  "data-testid": testId,
}: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();
  const { t } = useTranslation();

  if (variant === "segmented") {
    const options: readonly {
      value: ThemePreference;
      label: string;
      icon: typeof Sun;
    }[] = [
      { value: "light", label: t.theme.light, icon: Sun },
      { value: "dark", label: t.theme.dark, icon: Moon },
      { value: "system", label: t.theme.system, icon: Monitor },
    ];

    return (
      <div
        role="group"
        aria-label={t.theme.appearanceTitle}
        data-testid={testId ?? "theme-segmented-control"}
        className={cn(
          "grid grid-cols-3 gap-1.5 rounded-[12px] border border-border-subtle bg-[#F8FAFC] p-1 dark:border-white/[0.08] dark:bg-[#18181B]",
          className,
        )}
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = theme === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              data-testid={`theme-option-${opt.value}`}
              onClick={() => setTheme(opt.value)}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-[#17468C] text-white shadow-2xs dark:bg-white dark:text-zinc-950"
                  : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const isDark = resolvedTheme === "dark";
  const label = isDark ? t.theme.switchToLight : t.theme.switchToDark;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-testid={testId ?? "theme-toggle-btn"}
      data-resolved-theme={resolvedTheme}
      className={cn(
        "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border transition-colors",
        surface === "dark-surface"
          ? "border-white/15 bg-white/8 text-zinc-100 hover:bg-white/15"
          : "border-[#E2E8F0] bg-white text-slate-700 hover:border-[#17468C]/35 hover:bg-[#EEF4FC] hover:text-[#17468C] dark:border-white/[0.09] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white",
        className,
      )}
    >
      {isDark ? (
        <Sun
          className="size-4.5 shrink-0 text-zinc-100 transition-transform duration-200 motion-reduce:transition-none"
          aria-hidden="true"
        />
      ) : (
        <Moon
          className="size-4.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
