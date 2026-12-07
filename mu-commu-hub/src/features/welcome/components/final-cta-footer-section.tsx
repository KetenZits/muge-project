"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { useTranslation } from "@/hooks/use-translation";
import { usePrefersReducedMotion } from "../use-reduced-motion";

gsap.registerPlugin(ScrollTrigger);

const WAVE_PATH =
  "M 0 9 Q 25 2, 50 9 T 100 9 T 150 9 T 200 9 T 250 9 T 300 9 T 350 9 T 400 9";

export function FinalCtaFooterSection() {
  const { t } = useTranslation();
  const prefersReducedMotion = usePrefersReducedMotion();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const circleRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const waveRevealRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const circle = circleRef.current;
    const content = contentRef.current;
    const waveReveal = waveRevealRef.current;
    if (!stage || !circle || !content || !waveReveal) return;

    const resetToVisible = () => {
      gsap.set(circle, { clipPath: "circle(150% at 50% 50%)" });
      gsap.set(content, { opacity: 1, y: 0 });
      gsap.set(waveReveal, { clipPath: "inset(0 0% 0 0)" });
    };

    if (prefersReducedMotion) {
      resetToVisible();
      return;
    }

    const mm = gsap.matchMedia();

    // Desktop (>= 768px): Dramatic Pinned Rising Circle Scrub from Footer Center
    mm.add("(min-width: 768px)", () => {
      gsap.set(circle, { clipPath: "circle(0% at 50% 106%)" });
      gsap.set(content, { opacity: 0, y: 28 });
      gsap.set(waveReveal, { clipPath: "inset(0 100% 0 0)" });

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: stage,
          start: "top top",
          end: "+=1400",
          scrub: 1,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });

      // Stage 1: Circle rises from footer bottom center
      tl.to(
        circle,
        {
          clipPath: "circle(18% at 50% 94%)",
          duration: 0.22,
          ease: "power1.out",
        },
        0,
      );

      // Stage 2: Circle expands cleanly to fill the framed rounded inset
      tl.to(
        circle,
        {
          clipPath: "circle(145% at 50% 50%)",
          duration: 0.46,
          ease: "power2.inOut",
        },
        0.22,
      );

      // Stage 3: Heroic CTA headline, wave underline, and Start button lift in
      tl.to(
        content,
        {
          opacity: 1,
          y: 0,
          duration: 0.36,
          ease: "power3.out",
        },
        0.48,
      );

      tl.to(
        waveReveal,
        {
          clipPath: "inset(0 0% 0 0)",
          duration: 0.32,
          ease: "power2.out",
        },
        0.58,
      );

      return () => {
        resetToVisible();
      };
    });

    // Mobile (< 768px): Smooth non-pinned circle expansion without trapping touch scroll
    mm.add("(max-width: 767px)", () => {
      gsap.set(circle, { clipPath: "circle(14% at 50% 102%)" });
      gsap.set(content, { opacity: 0, y: 20 });
      gsap.set(waveReveal, { clipPath: "inset(0 100% 0 0)" });

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: stage,
          start: "top 82%",
          end: "center 45%",
          scrub: 1,
        },
      });

      tl.to(
        circle,
        {
          clipPath: "circle(145% at 50% 50%)",
          duration: 0.65,
          ease: "power2.out",
        },
        0,
      );

      tl.to(
        content,
        {
          opacity: 1,
          y: 0,
          duration: 0.4,
          ease: "power2.out",
        },
        0.35,
      );

      tl.to(
        waveReveal,
        {
          clipPath: "inset(0 0% 0 0)",
          duration: 0.35,
          ease: "power2.out",
        },
        0.45,
      );

      return () => {
        resetToVisible();
      };
    });

    return () => {
      mm.revert();
    };
  }, [prefersReducedMotion]);

  return (
    <div
      id="final-cta"
      data-testid="welcome-beat-final-cta"
      className="w-full overflow-x-clip bg-[#0B1F3A] text-white dark:bg-[#09090B]"
    >
      {/* Rising Circle Framed Viewport Stage */}
      <section
        ref={stageRef}
        aria-label={t.welcome.finalCta.headlineAccent}
        className="relative h-[86svh] min-h-[520px] w-full overflow-hidden bg-[#0B1F3A] dark:bg-[#09090B] md:h-[100svh] md:min-h-[600px]"
      >
        {/* Framed Inset Container preserving clean border on all 4 edges */}
        <div
          data-testid="final-cta-frame"
          className="absolute inset-4 overflow-hidden rounded-[28px] sm:inset-6 sm:rounded-[40px] lg:inset-10 lg:rounded-[48px]"
        >
          {/* Expanding Circle Surface */}
          <div
            ref={circleRef}
            data-testid="final-cta-circle"
            className="relative flex size-full flex-col items-center justify-center bg-gradient-to-br from-[#17468C] via-[#133C7A] to-[#0F3166] px-6 py-12 text-center dark:border dark:border-white/[0.08] dark:from-[#16161B] dark:via-[#121216] dark:to-[#0C0C0F] sm:px-10"
            style={{
              clipPath: prefersReducedMotion
                ? "circle(150% at 50% 50%)"
                : undefined,
            }}
          >
            {/* Subtle Blueprint Grid Texture */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-20 dark:opacity-15"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)",
                backgroundSize: "52px 52px",
              }}
            />

            {/* Soft Warm Gold Ambient Radial Highlight (light mode) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 dark:hidden"
              style={{
                background:
                  "radial-gradient(ellipse 65% 48% at 50% 14%, rgba(250, 195, 52, 0.2), transparent 72%)",
              }}
            />

            {/* Centered Heroic CTA Content */}
            <div
              ref={contentRef}
              data-testid="final-cta-content"
              className="relative z-10 mx-auto flex max-w-4xl flex-col items-center"
            >
              <h2
                data-testid="final-cta-heading"
                className="text-balance text-3xl font-bold leading-[1.15] tracking-[-0.03em] text-white sm:text-5xl lg:text-[62px]"
              >
                {t.welcome.finalCta.headlineLead}{" "}
                <span
                  data-testid="final-cta-accent"
                  className="relative mt-1 inline-block font-accent text-[1.08em] font-bold italic tracking-[-0.01em] text-brand-yellow dark:text-white sm:mt-0"
                >
                  <span>{t.welcome.finalCta.headlineAccent}</span>

                  {/* Two-Stage Animated Wavy Underline (draws in + gently flows) */}
                  <span
                    ref={waveRevealRef}
                    data-testid="final-cta-wave"
                    aria-hidden="true"
                    className="pointer-events-none mt-0.5 block h-3.5 w-full overflow-hidden sm:h-4"
                  >
                    <svg
                      viewBox="0 0 400 18"
                      preserveAspectRatio="none"
                      className="welcome-wave-loop block h-full w-[200%]"
                      fill="none"
                    >
                      <path
                        d={WAVE_PATH}
                        className="stroke-[#FAC334] dark:stroke-white/75"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </span>
              </h2>

              <p className="mt-6 max-w-xl text-pretty text-sm leading-relaxed text-blue-100/90 dark:text-zinc-400 sm:text-base lg:text-lg">
                {t.welcome.finalCta.subtitle}
              </p>

              <div className="mt-9">
                <Link
                  href="/login"
                  data-testid="final-cta-start-btn"
                  className="group inline-flex h-14 min-h-12 items-center gap-2.5 rounded-full bg-brand-yellow px-9 text-base font-bold text-[#0B1F3A] shadow-[0_20px_44px_-16px_rgba(250,195,52,0.55)] ring-4 ring-brand-yellow/25 transition-all hover:bg-[#fbcc4d] hover:ring-brand-yellow/45 dark:bg-white dark:text-zinc-950 dark:shadow-none dark:ring-white/15 dark:hover:bg-zinc-200 dark:hover:ring-white/25 sm:text-lg"
                >
                  <span>{t.welcome.finalCta.ctaButton}</span>
                  <ArrowRight
                    className="size-5 shrink-0 transition-transform duration-200 group-hover:translate-x-1.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Minimal Footer Bar Below Stage */}
      <footer
        data-testid="welcome-footer"
        className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-6 lg:px-8"
      >
        <div className="flex flex-col justify-between gap-6 border-t border-white/15 pt-8 dark:border-white/[0.08] sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <BrandLogo
                size="sm"
                wordmarkClassName="text-white"
                markClassName="ring-white/20"
              />
              <span className="text-xs text-slate-400 dark:text-zinc-500">
                {t.welcome.footer.copyright}
              </span>
            </div>
            <p className="max-w-xl text-xs leading-relaxed text-slate-300 dark:text-zinc-400">
              {t.welcome.footer.disclaimer}
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-2"
          >
            <Link
              href="/home"
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              {t.welcome.footer.calendar}
            </Link>
            <Link
              href="/communities"
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              {t.welcome.footer.communities}
            </Link>
            <Link
              href="/connect"
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              {t.welcome.footer.connect}
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-xl bg-white/12 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              {t.welcome.footer.signIn}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
