"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Play,
  Sparkles,
  Target,
} from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

type PreviewTab = "calendar" | "casual" | "teams";

const TAB_ORDER: readonly PreviewTab[] = ["calendar", "casual", "teams"];

export function HeroSection() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<PreviewTab>("calendar");

  const handleCyclePreview = () => {
    setActiveTab((current) => {
      const idx = TAB_ORDER.indexOf(current);
      return TAB_ORDER[(idx + 1) % TAB_ORDER.length];
    });
  };

  const previewTabs: {
    id: PreviewTab;
    label: string;
    icon: typeof CalendarDays;
    activeClass: string;
  }[] = [
    {
      id: "calendar",
      label: t.welcome.hero.tabCalendar,
      icon: CalendarDays,
      activeClass: "bg-brand-blue text-white dark:bg-white dark:text-zinc-950",
    },
    {
      id: "casual",
      label: t.welcome.hero.tabCasual,
      icon: Sparkles,
      activeClass: "bg-mode-casual text-white dark:bg-white dark:text-zinc-950",
    },
    {
      id: "teams",
      label: t.welcome.hero.tabTeams,
      icon: Target,
      activeClass: "bg-mode-serious text-white dark:bg-white dark:text-zinc-950",
    },
  ];

  return (
    <section
      id="hero"
      data-testid="welcome-beat-hero"
      data-hero-assembly-root=""
      className="relative overflow-hidden bg-[#F8FAFC] pt-12 pb-16 dark:bg-[#09090B] sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24"
    >
      {/* Receding Architectural Blueprint Perspective Floor */}
      <div
        aria-hidden="true"
        data-testid="welcome-hero-perspective-grid"
        className="welcome-perspective-stage pointer-events-none absolute inset-x-0 bottom-0 h-[55%] overflow-hidden"
      >
        <div className="welcome-perspective-floor mx-auto h-full w-[140%] -translate-x-[14%]" />
      </div>

      {/* Subtle Side Coordinate & Campus Watermarks (XL desktop) */}
      <div
        aria-hidden="true"
        data-hero-piece="coord-tl"
        className="pointer-events-none absolute inset-y-16 left-6 hidden flex-col justify-between text-[11px] font-semibold tracking-[0.2em] text-slate-400/80 dark:text-zinc-600 xl:flex"
      >
        <span>{t.welcome.hero.watermarks[0]}</span>
        <span>{t.welcome.hero.watermarks[1]}</span>
      </div>
      <div
        aria-hidden="true"
        data-hero-piece="coord-tr"
        className="pointer-events-none absolute inset-y-16 right-6 hidden flex-col justify-between text-right text-[11px] font-semibold tracking-[0.2em] text-slate-400/80 dark:text-zinc-600 xl:flex"
      >
        <span>{t.welcome.hero.watermarks[2]}</span>
        <span>{t.welcome.hero.watermarks[3]}</span>
      </div>

      <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        {/* Centered Display Headline & Dual-Mode Subtitle */}
        <div className="mx-auto max-w-3xl text-center">
          <h1
            data-testid="welcome-hero-heading"
            className="text-balance text-4xl font-bold tracking-[-0.03em] text-[#0B1F3A] dark:text-[#FAFAFA] sm:text-5xl lg:text-[64px] lg:leading-[1.06]"
          >
            <span
              data-hero-piece="headline-1"
              className="inline-block"
            >
              {t.welcome.hero.headlineLead}
            </span>{" "}
            <span
              data-hero-piece="headline-2"
              className="inline-block text-brand-blue dark:text-zinc-400"
            >
              {t.welcome.hero.headlineAccent}
            </span>
          </h1>

          <p
            data-hero-piece="subtitle"
            className="mx-auto mt-5 max-w-[62ch] text-pretty text-base leading-relaxed text-slate-600 dark:text-zinc-400 sm:text-lg"
          >
            {t.welcome.hero.subtitle}
          </p>

          {/* Primary + Secondary CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              data-testid="hero-primary-cta"
              data-hero-piece="cta-primary"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-blue px-6 text-sm font-semibold text-white shadow-[0_14px_30px_-14px_rgba(23,70,140,0.65)] transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:shadow-[0_14px_30px_-14px_rgba(255,255,255,0.2)] dark:hover:bg-zinc-200 sm:px-7 sm:text-base"
            >
              <span>{t.welcome.hero.primaryCta}</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>

            <a
              href="#journey"
              data-hero-piece="cta-secondary"
              className="inline-flex min-h-12 items-center gap-2 rounded-full border border-slate-300 bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint/60 hover:text-brand-blue dark:border-white/[0.12] dark:bg-[#141418] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#1E1E24] dark:hover:text-white sm:px-6 sm:text-base"
            >
              <span>{t.welcome.hero.secondaryCta}</span>
              <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Interactive Center Preview Stage */}
        <div className="relative mx-auto mt-12 max-w-4xl sm:mt-14">
          <div
            data-hero-piece="preview-shell"
            className="overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_28px_64px_-28px_rgba(11,31,58,0.22)] dark:border-white/[0.09] dark:bg-[#121216] dark:shadow-[0_28px_64px_-28px_rgba(0,0,0,0.8)]"
          >
            {/* Mock Workspace Window Chrome + Interactive Controls */}
            <div
              data-hero-piece="preview-topbar"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-4 py-3 dark:border-white/[0.08] dark:bg-[#16161B] sm:px-5"
            >
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-slate-300 dark:bg-zinc-700" aria-hidden="true" />
                <span className="size-2.5 rounded-full bg-slate-300 dark:bg-zinc-700" aria-hidden="true" />
                <span className="size-2.5 rounded-full bg-slate-300 dark:bg-zinc-700" aria-hidden="true" />
                <span className="ml-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-300">
                  {t.welcome.hero.previewLiveCaption}
                </span>
              </div>

              {/* Animated Play/Pulse Trigger to Cycle Views */}
              <button
                type="button"
                data-testid="hero-preview-cycle-btn"
                onClick={handleCyclePreview}
                aria-label={t.welcome.hero.previewTrigger}
                className="relative inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-blue/25 bg-brand-blue-tint px-3.5 text-xs font-semibold text-brand-blue transition-colors hover:bg-brand-blue hover:text-white dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-zinc-100 dark:hover:bg-white dark:hover:text-zinc-950"
              >
                <span className="relative flex size-5 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="welcome-pulse-ring absolute inset-0 rounded-full bg-brand-blue/35 dark:bg-white/30"
                  />
                  <Play className="relative size-3 fill-current" aria-hidden="true" />
                </span>
                <span>{t.welcome.hero.previewTrigger}</span>
              </button>
            </div>

            {/* Interactive Tab Switcher */}
            <div
              role="tablist"
              aria-label={t.welcome.hero.previewLiveCaption}
              data-hero-piece="preview-tabs"
              className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-white/[0.08] sm:px-5"
            >
              {previewTabs.map((tab) => {
                const Icon = tab.icon;
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`hero-preview-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-2 rounded-[10px] px-3.5 text-xs font-semibold transition-colors sm:text-sm",
                      isSelected
                        ? tab.activeClass
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-[#18181B] dark:text-zinc-400 dark:hover:bg-[#222227] dark:hover:text-zinc-100",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Live Preview Content Panel */}
            <div
              data-testid={`hero-preview-panel-${activeTab}`}
              className="grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-12"
            >
              {/* Left Mini Visual Snapshot */}
              <div
                data-hero-piece="preview-photo"
                className="relative overflow-hidden rounded-[12px] border border-slate-200/80 bg-slate-100 dark:border-white/[0.08] dark:bg-[#18181B] md:col-span-5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    activeTab === "calendar"
                      ? "/images/welcome/photo-students.webp"
                      : activeTab === "casual"
                        ? "/images/welcome/photo-design.webp"
                        : "/images/welcome/photo-programming.webp"
                  }
                  alt={
                    activeTab === "calendar"
                      ? t.welcome.hero.calendarTitle
                      : activeTab === "casual"
                        ? t.welcome.hero.casualTitle
                        : t.welcome.hero.teamsTitle
                  }
                  className="h-44 w-full object-cover md:h-full"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B1F3A]/85 via-[#0B1F3A]/40 to-transparent p-3.5 text-white dark:from-black/85 dark:via-black/40">
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      activeTab === "calendar"
                        ? "bg-brand-blue text-white dark:bg-white dark:text-zinc-950"
                        : activeTab === "casual"
                          ? "bg-mode-casual text-white dark:bg-[#18181B]/95 dark:text-zinc-100 dark:ring-1 dark:ring-white/15"
                          : "bg-mode-serious text-white dark:bg-white dark:text-zinc-950",
                    )}
                  >
                    {activeTab === "calendar"
                      ? t.welcome.hero.tabCalendar
                      : activeTab === "casual"
                        ? t.modes.casual
                        : t.modes.serious}
                  </span>
                </div>
              </div>

              {/* Right Structured Items */}
              <div
                data-hero-piece="preview-list"
                className="flex flex-col justify-center space-y-3 md:col-span-7"
              >
                <p className="text-sm font-bold text-[#0B1F3A] dark:text-[#FAFAFA]">
                  {activeTab === "calendar"
                    ? t.welcome.hero.calendarTitle
                    : activeTab === "casual"
                      ? t.welcome.hero.casualTitle
                      : t.welcome.hero.teamsTitle}
                </p>

                <div className="space-y-2.5">
                  <div className="rounded-[12px] border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/[0.07] dark:bg-[#18181B]">
                    <p className="text-sm font-semibold text-ink">
                      {activeTab === "calendar"
                        ? t.welcome.hero.calendarItem1
                        : activeTab === "casual"
                          ? t.welcome.hero.casualItem1
                          : t.welcome.hero.teamsItem1}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                      {activeTab === "calendar"
                        ? t.welcome.hero.calendarMeta1
                        : activeTab === "casual"
                          ? t.welcome.hero.casualMeta1
                          : t.welcome.hero.teamsMeta1}
                    </p>
                  </div>

                  <div className="rounded-[12px] border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/[0.07] dark:bg-[#18181B]">
                    <p className="text-sm font-semibold text-ink">
                      {activeTab === "calendar"
                        ? t.welcome.hero.calendarItem2
                        : activeTab === "casual"
                          ? t.welcome.hero.casualItem2
                          : t.welcome.hero.teamsItem2}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                      {activeTab === "calendar"
                        ? t.welcome.hero.calendarMeta2
                        : activeTab === "casual"
                          ? t.welcome.hero.casualMeta2
                          : t.welcome.hero.teamsMeta2}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
