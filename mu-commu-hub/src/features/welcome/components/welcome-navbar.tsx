"use client";

import Link from "next/link";
import { Globe } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { useTranslation } from "@/hooks/use-translation";

export function WelcomeNavbar() {
  const { t, locale, toggleLocale } = useTranslation();

  return (
    <header
      data-testid="welcome-navbar"
      data-hero-piece="navbar"
      className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#09090B]/90"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        {/* Brand Lockup */}
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl pr-1"
        >
          <BrandLogo size="md" />
        </Link>

        {/* Center Anchor Links (Desktop) */}
        <nav
          aria-label="Welcome sections"
          className="hidden items-center gap-1 md:flex"
        >
          <a
            href="#journey"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-white/[0.06]"
          >
            {t.welcome.nav.explore}
          </a>
          <a
            href="#pillars"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-white/[0.06]"
          >
            {t.welcome.nav.features}
          </a>
          <a
            href="#final-cta"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-white/[0.06]"
          >
            {t.welcome.nav.getStarted}
          </a>
        </nav>

        {/* Right Controls: Theme Toggle + TH/EN Toggle */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle
            variant="icon"
            data-testid="welcome-theme-toggle"
            className="rounded-full border-slate-200 dark:border-white/[0.09]"
          />

          <button
            type="button"
            data-testid="welcome-locale-toggle"
            onClick={toggleLocale}
            aria-label={t.actions.switchLanguage}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.09] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white"
          >
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{locale.toUpperCase()}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
