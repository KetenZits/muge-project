"use client";

import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Palette,
  Play,
  Sparkles,
  Target,
} from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

type PreviewTab = "calendar" | "casual" | "teams";

type ParallaxStyle = CSSProperties & {
  "--px"?: string;
  "--py"?: string;
};

const TAB_ORDER: readonly PreviewTab[] = ["calendar", "casual", "teams"];

const CROSSHAIR_NODES: readonly { id: string; className: string }[] = [
  { id: "nw-1", className: "left-[9%] top-[14%]" },
  { id: "nw-2", className: "left-[16%] top-[44%]" },
  { id: "sw-1", className: "left-[8%] bottom-[34%]" },
  { id: "sw-2", className: "left-[15%] bottom-[11%]" },
  { id: "ne-1", className: "right-[9%] top-[15%]" },
  { id: "ne-2", className: "right-[16%] top-[46%]" },
  { id: "se-1", className: "right-[8%] bottom-[35%]" },
  { id: "se-2", className: "right-[15%] bottom-[11%]" },
];

const SIGNAL_CARD_CLASS =
  "flex items-center gap-2.5 rounded-[16px] border border-[#E2E8F0] bg-white/85 p-2.5 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.10)] backdrop-blur-md dark:border-white/[0.08] dark:bg-[#121216]/85 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_32px_-20px_rgba(0,0,0,0.85)]";

const SIGNAL_ICON_TILE_CLASS =
  "flex size-8 shrink-0 items-center justify-center rounded-[6px] border border-slate-200/80 bg-slate-100/80 text-brand-blue dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200";

export function HeroSection() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<PreviewTab>("calendar");
  const heroRef = useRef<HTMLElement | null>(null);

  const handlePointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    el.style.setProperty("--hx", nx.toFixed(3));
    el.style.setProperty("--hy", ny.toFixed(3));
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = heroRef.current;
    if (!el) return;
    el.style.setProperty("--hx", "0");
    el.style.setProperty("--hy", "0");
  }, []);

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
      ref={heroRef}
      data-testid="welcome-beat-hero"
      data-hero-assembly-root=""
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative overflow-hidden bg-[#F8FAFC] pt-12 pb-16 dark:bg-[#09090B] sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24"
    >
      {/* Layer 1: Atmospheric Horizon Glow & Radial Architectural Arcs */}
      <div
        aria-hidden="true"
        data-hero-ambient=""
        data-testid="welcome-hero-atmosphere"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none transition-opacity duration-700 ease-out"
      >
        {/* Subtle Horizon Dome Glow along 3D floor fade band */}
        <div className="hero-horizon-glow absolute inset-x-[-10%] top-[30%] h-[42%]" />

        {/* Soft Vertical Spotlight grounding the Interactive Preview Card */}
        <div className="hero-preview-spotlight absolute top-[34%] left-1/2 h-[64%] w-[640px] max-w-[92%] -translate-x-1/2 rounded-full blur-3xl" />

        {/* Symmetrical Concentric Architectural Orbital Arcs */}
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 size-full text-[#17468C] dark:text-white"
          fill="none"
        >
          <circle
            cx="720"
            cy="520"
            r="560"
            stroke="currentColor"
            strokeOpacity="0.085"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
          <circle
            cx="720"
            cy="520"
            r="390"
            stroke="currentColor"
            strokeOpacity="0.06"
            strokeWidth="1"
          />
        </svg>

        {/* Subtle Curved Dotted Connectors linking Flanking Signals toward Workspace (xl+) */}
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="absolute inset-0 hidden size-full text-[#17468C] dark:text-white xl:block"
          fill="none"
        >
          <defs>
            <linearGradient id="hero-conn-left" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hero-conn-right" x1="100%" y1="0%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 250 220 C 330 220, 370 290, 445 335"
            stroke="url(#hero-conn-left)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <path
            d="M 240 715 C 310 705, 345 660, 400 635"
            stroke="url(#hero-conn-left)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <path
            d="M 1190 235 C 1110 235, 1070 295, 995 340"
            stroke="url(#hero-conn-right)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <path
            d="M 1200 695 C 1130 685, 1095 650, 1040 625"
            stroke="url(#hero-conn-right)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        </svg>

        {/* Architectural + Crosshair Intersection Markers (lg+) */}
        <div className="hidden lg:block">
          {CROSSHAIR_NODES.map((node) => (
            <span
              key={node.id}
              className={cn(
                "absolute font-mono text-[10px] leading-none text-slate-400/55 dark:text-zinc-600/80",
                node.className,
              )}
            >
              +
            </span>
          ))}
        </div>
      </div>

      {/* Layer 2: Receding Architectural Blueprint Perspective Floor + Traveling Light Beams */}
      <div
        aria-hidden="true"
        data-testid="welcome-hero-perspective-grid"
        className="welcome-perspective-stage pointer-events-none absolute inset-x-0 bottom-0 h-[55%] overflow-hidden"
      >
        <div className="welcome-perspective-floor relative mx-auto h-full w-[140%] -translate-x-[14%] overflow-hidden">
          <div
            data-hero-ambient=""
            className="absolute inset-0 transition-opacity duration-700 ease-out"
          >
            <span className="hero-floor-beam-v hero-beam-1 left-[26%]" />
            <span className="hero-floor-beam-v hero-beam-2 left-[50%]" />
            <span className="hero-floor-beam-v hero-beam-3 left-[74%]" />
            <span className="hero-floor-beam-h hero-beam-4 top-[30%]" />
          </div>
        </div>
      </div>

      {/* Layer 3: Subtle Floating Monochrome "Campus Signal" Micro-Cards (xl+ Desktop Only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] hidden overflow-hidden select-none xl:block"
      >
        {/* Top-Left: Live Team Match Signal */}
        <div
          data-hero-signal=""
          data-testid="hero-signal-team"
          style={{ "--px": "9px", "--py": "5px" } as ParallaxStyle}
          className="hero-signal-parallax absolute top-[19%] left-[1.5%] w-[212px] min-[1440px]:left-[2.5%] min-[1440px]:w-[244px] 2xl:left-[6%] 2xl:w-[252px]"
        >
          <div className={cn(SIGNAL_CARD_CLASS, "hero-signal-float-a")}>
            <span className={SIGNAL_ICON_TILE_CLASS}>
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400/75 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight text-slate-900 dark:text-[#FAFAFA]">
                {t.welcome.hero.signals.teamMatchTitle}
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-500 dark:text-zinc-400">
                {t.welcome.hero.signals.teamMatchMeta}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom-Left: Casual Activity Signal */}
        <div
          data-hero-signal=""
          data-testid="hero-signal-activity"
          style={{ "--px": "5px", "--py": "3.5px" } as ParallaxStyle}
          className="hero-signal-parallax absolute bottom-[17%] left-2.5 w-[170px] min-[1400px]:left-[2%] min-[1400px]:w-[214px] 2xl:left-[5.5%] 2xl:w-[238px]"
        >
          <div className={cn(SIGNAL_CARD_CLASS, "hero-signal-float-b")}>
            <span className={SIGNAL_ICON_TILE_CLASS}>
              <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight text-slate-900 dark:text-[#FAFAFA]">
                {t.welcome.hero.signals.casualActivityTitle}
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-500 dark:text-zinc-400">
                {t.welcome.hero.signals.casualActivityMeta}
              </p>
            </div>
          </div>
        </div>

        {/* Top-Right: Cross-Faculty Hobby Signal */}
        <div
          data-hero-signal=""
          data-testid="hero-signal-hobby"
          style={{ "--px": "8px", "--py": "5px" } as ParallaxStyle}
          className="hero-signal-parallax absolute top-[21%] right-[1.5%] w-[212px] min-[1440px]:right-[3%] min-[1440px]:w-[228px] 2xl:right-[6%] 2xl:w-[240px]"
        >
          <div className={cn(SIGNAL_CARD_CLASS, "hero-signal-float-c")}>
            <span className={SIGNAL_ICON_TILE_CLASS}>
              <Palette className="size-3.5 shrink-0" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight text-slate-900 dark:text-[#FAFAFA]">
                {t.welcome.hero.signals.hobbyTitle}
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-500 dark:text-zinc-400">
                {t.welcome.hero.signals.hobbyMeta}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Live Campus Pulse Card */}
        <div
          data-hero-signal=""
          data-testid="hero-signal-pulse"
          style={{ "--px": "5px", "--py": "3.5px" } as ParallaxStyle}
          className="hero-signal-parallax absolute right-2.5 bottom-[19%] w-[170px] min-[1400px]:right-[1.8%] min-[1400px]:w-[224px] 2xl:right-[5.5%] 2xl:w-[244px]"
        >
          <div className={cn(SIGNAL_CARD_CLASS, "hero-signal-float-d")}>
            <div className="flex shrink-0 -space-x-1.5">
              {(["IC", "EG", "MU"] as const).map((code) => (
                <span
                  key={code}
                  className="inline-flex size-5.5 items-center justify-center rounded-full border border-white bg-slate-100 text-[8.5px] font-bold tracking-tight text-slate-700 dark:border-[#121216] dark:bg-[#1E1E24] dark:text-zinc-200"
                >
                  {code}
                </span>
              ))}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold leading-tight text-slate-900 dark:text-[#FAFAFA]">
                {t.welcome.hero.signals.campusPulseTitle}
              </p>
              <p className="mt-0.5 truncate text-[10px] leading-tight text-slate-500 dark:text-zinc-400">
                {t.welcome.hero.signals.campusPulseMeta}
              </p>
            </div>
          </div>
        </div>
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
