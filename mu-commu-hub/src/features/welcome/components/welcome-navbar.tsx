"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, Globe } from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { isUserOnboarded } from "@/features/auth/onboarding-storage";
import { useTranslation } from "@/hooks/use-translation";
import { useAuthStore } from "@/stores/auth-store";

export function WelcomeNavbar() {
  const { t, locale, toggleLocale, isHydrated } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);

  const alreadyOnboarded =
    isHydrated && currentUser ? isUserOnboarded(currentUser.id) : false;

  return (
    <header
      data-testid="welcome-navbar"
      data-hero-piece="navbar"
      className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-[#1F2E4A] dark:bg-[#070D19]/90"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        {/* Brand Lockup */}
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl pr-1"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand-blue text-base font-bold tracking-tight text-white shadow-xs">
            M<span className="text-brand-yellow">·</span>
          </span>
          <span className="text-base font-bold tracking-tight text-brand-blue dark:text-[#60A5FA] sm:text-[17px]">
            MU <span className="font-semibold text-ink">Connect</span>
          </span>
        </Link>

        {/* Center Anchor Links (Desktop) */}
        <nav
          aria-label="Welcome sections"
          className="hidden items-center gap-1 md:flex"
        >
          <a
            href="#journey"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-[#17223B]"
          >
            {t.welcome.nav.explore}
          </a>
          <a
            href="#pillars"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-[#17223B]"
          >
            {t.welcome.nav.features}
          </a>
          <a
            href="#final-cta"
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-muted-ink transition-colors hover:bg-slate-100 hover:text-ink dark:hover:bg-[#17223B]"
          >
            {t.welcome.nav.getStarted}
          </a>
        </nav>

        {/* Right Controls: Theme Toggle + TH/EN Toggle + Enter Campus CTA */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle
            variant="icon"
            data-testid="welcome-theme-toggle"
            className="rounded-full border-slate-200 dark:border-[#1F2E4A]"
          />

          <button
            type="button"
            data-testid="welcome-locale-toggle"
            onClick={toggleLocale}
            aria-label={t.actions.switchLanguage}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-[#1F2E4A] dark:bg-[#0F172A] dark:hover:text-[#93C5FD]"
          >
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{locale.toUpperCase()}</span>
          </button>

          {alreadyOnboarded && (
            <Link
              href="/home"
              data-testid="welcome-open-calendar"
              className="hidden min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-[#1F2E4A] dark:bg-[#0F172A] dark:hover:text-[#93C5FD] sm:inline-flex"
            >
              <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.welcome.nav.openCalendar}</span>
            </Link>
          )}

          <Link
            href="/login"
            data-testid="welcome-cta-enter"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-blue px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-blue-hover sm:px-5 sm:text-sm"
          >
            <span>{t.welcome.nav.enterCampus}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
