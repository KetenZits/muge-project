import * as React from "react";
import {
  SECTION_STYLES,
  type AppSectionKey,
} from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  section?: AppSectionKey;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Standardized V7 page header used across all 5 core app destinations.
 * Keeps heading scale balanced for both English (Inter) and Thai (Kanit).
 */
export function PageHeader({
  title,
  subtitle,
  section = "home",
  badge,
  actions,
  className,
}: PageHeaderProps) {
  const sectionStyle = SECTION_STYLES[section];

  return (
    <header
      className={cn(
        "mb-6 flex flex-col gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "size-3 shrink-0 rounded-full",
              sectionStyle.dotClass,
            )}
          />
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[28px]">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p className="max-w-[65ch] text-sm leading-relaxed text-muted-ink sm:text-[15px]">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
