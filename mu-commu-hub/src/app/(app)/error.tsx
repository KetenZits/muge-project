"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarDays, RotateCcw } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { isSupabaseMode } from "@/lib/config/data-mode";

export default function AppRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useTranslation();

  useEffect(() => {
    console.error("MU Connect V7 route error:", error);
  }, [error]);

  return (
    <div
      data-testid="app-error-boundary"
      className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-card border border-border-subtle bg-surface-card px-6 py-12 text-center shadow-2xs"
    >
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-7" aria-hidden="true" />
      </div>

      <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {t.errorBoundary.title}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-ink">
        {isSupabaseMode()
          ? t.errorBoundary.cloudDescription
          : t.errorBoundary.description}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          <span>{t.errorBoundary.tryAgain}</span>
        </button>

        <Link
          href="/home"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-card"
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          <span>{t.errorBoundary.backToCalendar}</span>
        </Link>
      </div>
    </div>
  );
}
