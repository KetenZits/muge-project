"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  CalendarDays,
  Globe,
  Sparkles,
  Target,
} from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";

gsap.registerPlugin(ScrollTrigger);

export const PRELOADER_STORAGE_KEY = "mu-connect-v7-preloader-seen";

function markPreloaderSeen(): void {
  try {
    window.sessionStorage.setItem(PRELOADER_STORAGE_KEY, "1");
  } catch {
    // Ignore storage restrictions in private browsing modes
  }
}

function clearPreloaderAttribute(): void {
  if (typeof document === "undefined") return;
  delete document.documentElement.dataset.muPreloader;
}

export interface WelcomePreloaderProps {
  onComplete?: () => void;
}

const MINI_CALENDAR_DOTS: readonly ("none" | "blue" | "teal" | "indigo" | "gold")[] = [
  "none",
  "teal",
  "none",
  "blue",
  "none",
  "none",
  "indigo",
  "teal",
  "none",
  "gold",
  "blue",
  "none",
  "none",
  "indigo",
  "teal",
];

/**
 * First-visit Deconstructed-to-Assembled Hero Preloader for `/`.
 * - Activated synchronously before Frame 0 via inline `<head>` bootstrap script
 *   and CSS `[data-mu-preloader="active"]` gate (ZERO Hero FOUC, ZERO hydration warnings).
 * - Renders identical initial DOM on SSR and client; unmounts cleanly after handoff.
 * - Zero progress bar, zero percentage counter, zero Skip button.
 */
export function WelcomePreloader({ onComplete }: WelcomePreloaderProps) {
  const { t, locale } = useTranslation();

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const guidesRef = useRef<SVGSVGElement | null>(null);
  const navPieceRef = useRef<HTMLDivElement | null>(null);
  const chipsPieceRef = useRef<HTMLDivElement | null>(null);
  const headAPieceRef = useRef<HTMLSpanElement | null>(null);
  const headBPieceRef = useRef<HTMLSpanElement | null>(null);
  const headSparkRef = useRef<HTMLSpanElement | null>(null);
  const frameShellRef = useRef<HTMLDivElement | null>(null);
  const lockCornersRef = useRef<HTMLDivElement | null>(null);
  const pulseRingRef = useRef<HTMLSpanElement | null>(null);
  const emblemPieceRef = useRef<HTMLDivElement | null>(null);
  const calendarPieceRef = useRef<HTMLDivElement | null>(null);
  const casualPieceRef = useRef<HTMLDivElement | null>(null);
  const seriousPieceRef = useRef<HTMLDivElement | null>(null);

  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const isReduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const forceReplay =
      new URLSearchParams(window.location.search).get("preloader") === "1";

    let alreadySeen = false;
    try {
      alreadySeen = window.sessionStorage.getItem(PRELOADER_STORAGE_KEY) === "1";
    } catch {
      alreadySeen = false;
    }

    const shouldRun =
      !isReduced &&
      window.location.pathname === "/" &&
      (forceReplay || !alreadySeen);

    // Bypass immediately when not active (repeat visits, reduced motion, other routes)
    if (!shouldRun) {
      clearPreloaderAttribute();
      const rafId = window.requestAnimationFrame(() => {
        setIsDone(true);
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    // Ensure attribute is active (already set pre-paint by <head> script; also covers Strict Mode & client nav)
    html.dataset.muPreloader = "active";

    const overlay = overlayRef.current;
    if (!overlay) {
      clearPreloaderAttribute();
      return;
    }

    let finished = false;
    const finalize = () => {
      if (finished) return;
      finished = true;
      markPreloaderSeen();
      clearPreloaderAttribute();
      setIsDone(true);
      window.requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });
      onComplete?.();
    };

    // Fail-safe unlock timer so the page can never stay locked under any edge case
    const failsafeTimer = window.setTimeout(finalize, 4200);

    const pieces = [
      navPieceRef.current,
      chipsPieceRef.current,
      headAPieceRef.current,
      headBPieceRef.current,
      calendarPieceRef.current,
      casualPieceRef.current,
      seriousPieceRef.current,
    ].filter((el): el is HTMLElement => Boolean(el));

    const ctx = gsap.context(() => {
      if (frameShellRef.current) {
        gsap.set(frameShellRef.current, {
          borderColor: "rgba(203, 213, 225, 0.35)",
          backgroundColor: "rgba(255, 255, 255, 0.28)",
          boxShadow: "0 0 0 0 rgba(23, 70, 140, 0)",
        });
      }
      if (lockCornersRef.current) {
        gsap.set(lockCornersRef.current, { opacity: 0, scale: 0.96 });
      }
      if (pulseRingRef.current) {
        gsap.set(pulseRingRef.current, { scale: 0.6, opacity: 0 });
      }
      if (headSparkRef.current) {
        gsap.set(headSparkRef.current, { scale: 0, opacity: 0 });
      }

      const tl = gsap.timeline({
        onComplete: finalize,
      });

      // -----------------------------------------------------------------------
      // Act 1 (0.00s - 0.35s): Deconstructed Blueprint Breath
      // Pieces start already scattered via Frame-0 CSS classes; subtle settle.
      // -----------------------------------------------------------------------
      tl.to(
        pieces,
        {
          y: "+=6",
          duration: 0.34,
          ease: "sine.inOut",
          stagger: { amount: 0.1, from: "edges" },
        },
        0,
      );

      // -----------------------------------------------------------------------
      // Act 2 (0.35s - 1.45s): Magnetic Assembly & Lock-In
      // -----------------------------------------------------------------------
      // Blueprint alignment pulse radiates from center M· emblem
      if (pulseRingRef.current) {
        tl.fromTo(
          pulseRingRef.current,
          { scale: 0.7, opacity: 0.75 },
          { scale: 2.8, opacity: 0, duration: 0.65, ease: "power2.out" },
          0.34,
        );
      }
      if (emblemPieceRef.current) {
        tl.to(
          emblemPieceRef.current,
          { scale: 1, duration: 0.45, ease: "back.out(1.8)" },
          0.34,
        );
      }

      // 1) Navbar pill snaps into top bar
      if (navPieceRef.current) {
        tl.to(
          navPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.62,
            ease: "power4.inOut",
          },
          0.36,
        );
      }

      // 2) Coordinate & dual-mode chips snap cleanly above headline
      if (chipsPieceRef.current) {
        tl.to(
          chipsPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.64,
            ease: "power4.inOut",
          },
          0.44,
        );
      }

      // 3) Split headline fragments pull together into tight centered lockup
      if (headAPieceRef.current) {
        tl.to(
          headAPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.66,
            ease: "back.out(1.2)",
          },
          0.52,
        );
      }
      if (headBPieceRef.current) {
        tl.to(
          headBPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.66,
            ease: "back.out(1.2)",
          },
          0.58,
        );
      }
      if (headSparkRef.current) {
        tl.to(
          headSparkRef.current,
          {
            scale: 1,
            opacity: 1,
            duration: 0.3,
            ease: "back.out(2.4)",
          },
          1.08,
        );
      }

      // 4) Mini Calendar, Casual Badminton & Serious Hackathon cards converge into Preview Frame
      if (calendarPieceRef.current) {
        tl.to(
          calendarPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.72,
            ease: "back.out(1.18)",
          },
          0.66,
        );
      }
      if (casualPieceRef.current) {
        tl.to(
          casualPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.7,
            ease: "back.out(1.18)",
          },
          0.74,
        );
      }
      if (seriousPieceRef.current) {
        tl.to(
          seriousPieceRef.current,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            duration: 0.7,
            ease: "back.out(1.18)",
          },
          0.8,
        );
      }

      // Blueprint guide lines vanish as pieces lock into the solid preview frame
      if (guidesRef.current) {
        tl.to(
          guidesRef.current,
          { opacity: 0, duration: 0.36, ease: "power2.out" },
          1.08,
        );
      }
      if (frameShellRef.current) {
        tl.to(
          frameShellRef.current,
          {
            borderColor: "rgba(226, 232, 240, 0.95)",
            backgroundColor: "rgba(255, 255, 255, 0.96)",
            boxShadow: "0 28px 64px -28px rgba(11, 31, 58, 0.22)",
            duration: 0.32,
            ease: "power2.out",
          },
          1.18,
        );
      }
      // Golden/blue corner registration lock flash
      if (lockCornersRef.current) {
        tl.to(
          lockCornersRef.current,
          { opacity: 1, scale: 1, duration: 0.18, ease: "power2.out" },
          1.28,
        ).to(
          lockCornersRef.current,
          { opacity: 0.35, duration: 0.16, ease: "power2.inOut" },
          1.46,
        );
      }

      // -----------------------------------------------------------------------
      // Act 3 (1.50s - 1.96s): Seamless Materialize Handoff into Real Hero
      // -----------------------------------------------------------------------
      tl.call(
        () => {
          document.documentElement.dataset.muPreloader = "revealing";
        },
        undefined,
        1.5,
      );

      tl.to(
        overlay,
        {
          opacity: 0,
          scale: 1.015,
          duration: 0.45,
          ease: "power2.out",
        },
        1.51,
      );
    }, overlay);

    return () => {
      window.clearTimeout(failsafeTimer);
      ctx.revert();
      clearPreloaderAttribute();
    };
  }, [onComplete]);

  if (isDone) {
    return null;
  }

  return (
    <div
      ref={overlayRef}
      role="status"
      aria-live="polite"
      aria-label={t.welcome.preloader.ariaLabel}
      data-welcome-preloader=""
      data-testid="welcome-preloader"
      className="welcome-blueprint-grid fixed inset-0 z-[100] flex-col items-center justify-between overflow-hidden bg-[#F8FAFC] text-ink"
    >
      {/* Subtle University Blue Radial Depth Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 64% 52% at 50% 48%, rgba(23, 70, 140, 0.1), transparent 74%)",
        }}
      />

      {/* Corner Blueprint Registration Crosshairs (+) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 left-4 select-none font-mono text-sm text-slate-400/80 sm:top-6 sm:left-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-4 right-4 select-none font-mono text-sm text-slate-400/80 sm:top-6 sm:right-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-4 select-none font-mono text-sm text-slate-400/80 sm:bottom-6 sm:left-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-4 bottom-4 select-none font-mono text-sm text-slate-400/80 sm:right-6 sm:bottom-6"
      >
        +
      </span>

      {/* Centered Responsive Blueprint Assembly Stage */}
      <div className="relative z-10 mx-auto flex h-full w-full max-w-5xl flex-col items-center justify-between px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        {/* Faint Dashed SVG Blueprint Guide Lines Converging Toward Center */}
        <svg
          ref={guidesRef}
          aria-hidden="true"
          viewBox="0 0 1000 680"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
          fill="none"
        >
          <path
            d="M 120 90 Q 340 210 500 340 M 880 110 Q 680 220 500 340 M 140 580 Q 340 460 500 340 M 860 570 Q 670 460 500 340"
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeDasharray="6 6"
            opacity="0.55"
          />
          <circle
            cx="500"
            cy="340"
            r="145"
            stroke="#17468C"
            strokeWidth="1"
            strokeDasharray="4 6"
            opacity="0.25"
          />
        </svg>

        {/* Piece 1: Floating Navbar Pill Fragment */}
        <div
          ref={navPieceRef}
          data-testid="preloader-piece-nav"
          className="preloader-piece-nav flex w-full max-w-4xl items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 shadow-[0_14px_32px_-18px_rgba(11,31,58,0.22)] backdrop-blur-sm sm:px-5"
        >
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-brand-blue text-sm font-bold text-white">
              M<span className="text-brand-yellow">·</span>
            </span>
            <span className="text-sm font-bold tracking-tight text-brand-blue sm:text-base">
              MU <span className="font-semibold text-ink">Connect</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-ink">
              <Globe className="size-3 text-slate-500" aria-hidden="true" />
              {locale.toUpperCase()}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-blue px-3 py-1.5 text-[11px] font-semibold text-white sm:px-3.5 sm:text-xs">
              {t.welcome.nav.enterCampus}
              <ArrowRight className="size-3" aria-hidden="true" />
            </span>
          </div>
        </div>

        {/* Center Hero Assembly Composition */}
        <div className="my-auto flex w-full max-w-4xl flex-col items-center py-4">
          {/* Piece 2: Coordinate & Dual-Mode Chips */}
          <div
            ref={chipsPieceRef}
            data-testid="preloader-piece-chips"
            className="preloader-piece-chips mb-4 flex flex-wrap items-center justify-center gap-2 sm:mb-5"
          >
            <span className="rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold tracking-[0.12em] text-slate-600 shadow-2xs">
              {t.welcome.preloader.chipSalaya}
            </span>
            <span className="hidden rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold tracking-[0.12em] text-slate-600 shadow-2xs sm:inline-flex">
              {t.welcome.preloader.chipFaculties}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-mode-casual-border bg-mode-casual-tint px-2.5 py-1 text-[11px] font-semibold text-mode-casual-text">
              <Sparkles className="size-3" aria-hidden="true" />
              {t.modes.casual}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-mode-serious-border bg-mode-serious-tint px-2.5 py-1 text-[11px] font-semibold text-mode-serious-text">
              <Target className="size-3" aria-hidden="true" />
              {t.modes.serious}
            </span>
          </div>

          {/* Piece 3: Split Hero Headline Fragments */}
          <div
            data-testid="preloader-piece-headline"
            className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 text-center text-3xl font-bold tracking-[-0.03em] sm:text-5xl lg:text-[58px] lg:leading-[1.08]"
          >
            <span
              ref={headAPieceRef}
              className="preloader-piece-head-a inline-block text-[#0B1F3A]"
            >
              {t.welcome.hero.headlineLead}
            </span>
            <span
              ref={headBPieceRef}
              className="preloader-piece-head-b relative inline-flex items-center gap-1.5 text-brand-blue"
            >
              <span>{t.welcome.hero.headlineAccent}</span>
              <span
                ref={headSparkRef}
                aria-hidden="true"
                className="inline-block size-2.5 rounded-full bg-brand-yellow shadow-[0_0_12px_rgba(250,195,52,0.85)] sm:size-3"
              />
            </span>
          </div>

          {/* Structured Hero Preview Frame Receiving Pieces 4, 5, 6 & Central Emblem 7 */}
          <div
            ref={frameShellRef}
            className="relative mt-6 w-full rounded-2xl border p-3.5 sm:mt-8 sm:p-5"
          >
            {/* Corner Lock-In Registration Brackets */}
            <div
              ref={lockCornersRef}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1 rounded-[18px] border-2 border-brand-blue/35 ring-2 ring-brand-yellow/35"
            />

            {/* Piece 7: Central Anchor Emblem (M·) + Expanding Alignment Pulse */}
            <div className="mb-3.5 flex items-center justify-center sm:mb-4">
              <div
                ref={emblemPieceRef}
                data-testid="preloader-piece-emblem"
                className="preloader-piece-emblem relative flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 shadow-sm"
              >
                <span
                  ref={pulseRingRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-brand-blue/50"
                />
                <span className="flex size-7 items-center justify-center rounded-lg bg-brand-blue text-xs font-bold text-white">
                  M<span className="text-brand-yellow">·</span>
                </span>
                <span className="text-xs font-semibold text-[#0B1F3A]">
                  {t.welcome.hero.previewLiveCaption}
                </span>
              </div>
            </div>

            {/* Converging Mini Cards Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:gap-4">
              {/* Piece 4: Mini Calendar Fragment */}
              <div
                ref={calendarPieceRef}
                data-testid="preloader-piece-calendar"
                className="preloader-piece-calendar rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_18px_36px_-20px_rgba(11,31,58,0.22)] sm:col-span-5"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A]">
                    <CalendarDays
                      className="size-3.5 text-brand-blue"
                      aria-hidden="true"
                    />
                    {t.welcome.preloader.calendarTitle}
                  </span>
                  <span className="h-1.5 w-8 rounded-full bg-brand-blue/20" />
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {MINI_CALENDAR_DOTS.map((dot, idx) => (
                    <div
                      key={idx}
                      className="flex h-7 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-100"
                    >
                      {dot !== "none" && (
                        <span
                          className={
                            dot === "blue"
                              ? "size-2 rounded-full bg-brand-blue"
                              : dot === "teal"
                                ? "size-2 rounded-full bg-mode-casual"
                                : dot === "indigo"
                                  ? "size-2 rounded-full bg-mode-serious"
                                  : "size-2 rounded-full bg-brand-yellow"
                          }
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Column: Piece 5 (Casual) + Piece 6 (Serious) */}
              <div className="flex flex-col justify-between gap-3 sm:col-span-7">
                {/* Piece 5: Casual Badminton Card */}
                <div
                  ref={casualPieceRef}
                  data-testid="preloader-piece-casual"
                  className="preloader-piece-casual flex items-center justify-between gap-3 rounded-2xl border border-mode-casual-border/80 bg-white p-3.5 shadow-[0_18px_36px_-20px_rgba(13,148,136,0.24)]"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-mode-casual-tint px-2 py-0.5 text-[10px] font-bold text-mode-casual-text">
                      <Sparkles className="size-2.5" aria-hidden="true" />
                      {t.modes.casual}
                    </span>
                    <p className="truncate text-sm font-bold text-[#0B1F3A]">
                      {t.welcome.preloader.casualTitle}
                    </p>
                    <p className="truncate text-xs text-slate-600">
                      {t.welcome.preloader.casualMeta}
                    </p>
                  </div>
                  <div className="flex shrink-0 -space-x-1.5" aria-hidden="true">
                    <span className="size-6 rounded-full border-2 border-white bg-mode-casual" />
                    <span className="size-6 rounded-full border-2 border-white bg-brand-blue" />
                    <span className="size-6 rounded-full border-2 border-white bg-brand-yellow" />
                  </div>
                </div>

                {/* Piece 6: Serious Hackathon Team Card */}
                <div
                  ref={seriousPieceRef}
                  data-testid="preloader-piece-serious"
                  className="preloader-piece-serious flex items-center justify-between gap-3 rounded-2xl border border-mode-serious-border/80 bg-white p-3.5 shadow-[0_18px_36px_-20px_rgba(67,56,202,0.22)]"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-mode-serious-tint px-2 py-0.5 text-[10px] font-bold text-mode-serious-text">
                      <Target className="size-2.5" aria-hidden="true" />
                      {t.modes.serious}
                    </span>
                    <p className="truncate text-sm font-bold text-[#0B1F3A]">
                      {t.welcome.preloader.seriousTitle}
                    </p>
                    <p className="truncate text-xs text-slate-600">
                      {t.welcome.preloader.seriousMeta}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-blue-tint px-2.5 py-1 text-[11px] font-bold text-brand-blue">
                    ICT + MUIC
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle Bottom Spacer keeping visual balance */}
        <div aria-hidden="true" className="h-2 shrink-0" />
      </div>
    </div>
  );
}
