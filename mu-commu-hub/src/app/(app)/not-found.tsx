"use client";

import Link from "next/link";
import { CalendarDays, Compass } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";

export default function AppRouteNotFound() {
  const { t } = useTranslation();

  return (
    <div
      data-testid="app-not-found"
      className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-card border border-border-subtle bg-surface-card px-6 py-12 text-center shadow-2xs"
    >
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-blue-tint text-brand-blue dark:bg-white/[0.08] dark:text-zinc-100">
        <Compass className="size-7" aria-hidden="true" />
      </div>

      <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {t.errorBoundary.notFoundTitle}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-ink">
        {t.errorBoundary.notFoundDescription}
      </p>

      <div className="mt-6">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          <span>{t.errorBoundary.backToCalendar}</span>
        </Link>
      </div>
    </div>
  );
}
