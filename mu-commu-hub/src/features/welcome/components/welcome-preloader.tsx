"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTranslation } from "@/hooks/use-translation";

gsap.registerPlugin(ScrollTrigger);

export const PRELOADER_STORAGE_KEY = "mu-connect-v7-preloader-seen";

const PIECE_CLEAR_PROPS =
  "transform,opacity,borderStyle,borderColor,backgroundColor,boxShadow,overflow,willChange";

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

/**
 * Phase 5.4 — Direct Real-Element Assembly Preloader for `/`.
 *
 * Instead of rendering a fake clone overlay and crossfading, this component
 * renders ONLY ultra-subtle architectural blueprint alignment guides while GSAP
 * directly animates the real `WelcomeNavbar` & `HeroSection` `[data-hero-piece]`
 * DOM elements from their pre-paint CSS scattered positions straight to
 * natural resting alignment (`x: 0, y: 0, rotation: 0, scale: 1`).
 *
 * Result: 0px jump, 0ms Hero flash on Frame 0, 0 hydration mismatches, ~2.8s duration.
 */
export function WelcomePreloader({ onComplete }: WelcomePreloaderProps) {
  const { t } = useTranslation();

  const guidesLayerRef = useRef<HTMLDivElement | null>(null);
  const crosshairsRef = useRef<SVGSVGElement | null>(null);
  const pulseRingRef = useRef<HTMLDivElement | null>(null);
  const lockFlashRef = useRef<HTMLDivElement | null>(null);

  const [guidesMounted, setGuidesMounted] = useState(true);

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

    if (!shouldRun) {
      clearPreloaderAttribute();
      const rafId = window.requestAnimationFrame(() => {
        setGuidesMounted(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    // Guarantee pre-paint CSS rules are active before reading computed transforms
    if (html.dataset.muPreloader !== "active") {
      html.dataset.muPreloader = "active";
    }

    const allPieces = Array.from(
      document.querySelectorAll<HTMLElement>("[data-hero-piece]"),
    );
    const byName = new Map<string, HTMLElement>();
    for (const el of allPieces) {
      const name = el.dataset.heroPiece;
      if (name) byName.set(name, el);
    }

    const belowFold = document.querySelector<HTMLElement>(
      "[data-below-fold-sections]",
    );
    const previewShell = byName.get("preview-shell") ?? null;

    if (allPieces.length === 0) {
      clearPreloaderAttribute();
      const rafId = window.requestAnimationFrame(() => {
        setGuidesMounted(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    let finished = false;
    const finalize = () => {
      if (finished) return;
      finished = true;
      markPreloaderSeen();
      gsap.set(allPieces, { clearProps: PIECE_CLEAR_PROPS });
      if (belowFold) {
        gsap.set(belowFold, { clearProps: "opacity,pointerEvents" });
      }
      clearPreloaderAttribute();
      setGuidesMounted(false);
      window.requestAnimationFrame(() => {
        ScrollTrigger.refresh();
      });
      onComplete?.();
    };

    // Fail-safe cleanup timer (4.8s) so scroll/pointer events can never stay locked
    const failsafeTimer = window.setTimeout(finalize, 4800);

    // Capture each piece's exact Frame-0 CSS scattered values BEFORE switching active -> running
    // so transitioning CSS ownership to GSAP produces 0.000px visual shift.
    const capturedStarts = allPieces.map((el) => ({
      el,
      x: Number(gsap.getProperty(el, "x")) || 0,
      y: Number(gsap.getProperty(el, "y")) || 0,
      rotation: Number(gsap.getProperty(el, "rotation")) || 0,
      scale: Number(gsap.getProperty(el, "scaleX")) || 1,
      opacity: Number(gsap.getProperty(el, "opacity")),
    }));

    const ctx = gsap.context(() => {
      for (const item of capturedStarts) {
        gsap.set(item.el, {
          x: item.x,
          y: item.y,
          rotation: item.rotation,
          scale: item.scale,
          opacity: Number.isFinite(item.opacity) ? item.opacity : 1,
        });
      }

      const isDark = html.classList.contains("dark");

      if (previewShell) {
        gsap.set(previewShell, {
          borderStyle: "dashed",
          borderColor: isDark
            ? "rgba(255, 255, 255, 0.22)"
            : "rgba(23, 70, 140, 0.28)",
          backgroundColor: isDark
            ? "rgba(17, 17, 20, 0.72)"
            : "rgba(255, 255, 255, 0.45)",
          boxShadow: "0 0 0 0 rgba(11, 31, 58, 0)",
        });
      }

      if (belowFold) {
        gsap.set(belowFold, { opacity: 0 });
      }

      // Now cleanly hand transform control from CSS "active" to GSAP "running"
      html.dataset.muPreloader = "running";

      if (crosshairsRef.current) {
        gsap.set(crosshairsRef.current, { opacity: 0.45 });
      }
      if (pulseRingRef.current) {
        gsap.set(pulseRingRef.current, { scale: 0.45, opacity: 0 });
      }
      if (lockFlashRef.current) {
        gsap.set(lockFlashRef.current, { opacity: 0, scale: 0.96 });
      }

      const tl = gsap.timeline({
        onComplete: finalize,
      });

      const navbar = byName.get("navbar");
      const coordTl = byName.get("coord-tl");
      const coordTr = byName.get("coord-tr");
      const headline1 = byName.get("headline-1");
      const headline2 = byName.get("headline-2");
      const subtitle = byName.get("subtitle");
      const ctaPrimary = byName.get("cta-primary");
      const ctaSecondary = byName.get("cta-secondary");
      const previewTopbar = byName.get("preview-topbar");
      const previewTabs = byName.get("preview-tabs");
      const previewPhoto = byName.get("preview-photo");
      const previewList = byName.get("preview-list");

      // ---------------------------------------------------------------------
      // Act 1 (0.00s - 0.65s): Deconstructed Blueprint Float
      // Real hero pieces gently breathe in space while blueprint guides brighten.
      // ---------------------------------------------------------------------
      if (crosshairsRef.current) {
        tl.to(
          crosshairsRef.current,
          { opacity: 1, duration: 0.5, ease: "power2.out" },
          0,
        );
      }

      const floatingSubset = [
        headline1,
        headline2,
        ctaPrimary,
        ctaSecondary,
        previewPhoto,
        previewList,
      ].filter((el): el is HTMLElement => Boolean(el));

      floatingSubset.forEach((el, idx) => {
        const driftY = idx % 2 === 0 ? "+=5" : "-=5";
        tl.to(
          el,
          {
            y: driftY,
            duration: 0.62,
            ease: "sine.inOut",
          },
          0,
        );
      });

      // ---------------------------------------------------------------------
      // Act 2 (0.65s - 2.10s): Staggered Magnetic Assembly into Natural Layout
      // ---------------------------------------------------------------------
      if (pulseRingRef.current) {
        tl.fromTo(
          pulseRingRef.current,
          { scale: 0.45, opacity: 0.65 },
          { scale: 2.35, opacity: 0, duration: 0.85, ease: "power2.out" },
          0.65,
        );
      }

      // 1) Navbar glides smoothly up to true top bar position & flattens to 0deg
      if (navbar) {
        tl.to(
          navbar,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.78,
            ease: "power4.inOut",
          },
          0.66,
        );
      }

      // 2) Corner coordinate watermarks settle softly into margins
      const coords = [coordTl, coordTr].filter((el): el is HTMLElement =>
        Boolean(el),
      );
      if (coords.length > 0) {
        tl.to(
          coords,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.7,
            ease: "power3.out",
          },
          0.74,
        );
      }

      // 3) Split headline lines pull cleanly into tight centered alignment
      if (headline1) {
        tl.to(
          headline1,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.82,
            ease: "back.out(1.15)",
          },
          0.82,
        );
      }
      if (headline2) {
        tl.to(
          headline2,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.82,
            ease: "back.out(1.15)",
          },
          0.9,
        );
      }

      // 4) Subtitle & primary/secondary CTAs lock neatly beneath headline
      if (subtitle) {
        tl.to(
          subtitle,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.72,
            ease: "power3.out",
          },
          1.0,
        );
      }
      if (ctaPrimary) {
        tl.to(
          ctaPrimary,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.76,
            ease: "back.out(1.15)",
          },
          1.08,
        );
      }
      if (ctaSecondary) {
        tl.to(
          ctaSecondary,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.76,
            ease: "back.out(1.15)",
          },
          1.14,
        );
      }

      // 5) Real Preview sub-pieces glide cleanly inside preview-shell
      const previewParts: [HTMLElement | undefined, number][] = [
        [previewTopbar, 1.18],
        [previewTabs, 1.25],
        [previewPhoto, 1.32],
        [previewList, 1.38],
      ];
      for (const [part, startAt] of previewParts) {
        if (!part) continue;
        tl.to(
          part,
          {
            x: 0,
            y: 0,
            rotation: 0,
            scale: 1,
            opacity: 1,
            duration: 0.72,
            ease: "back.out(1.14)",
          },
          startAt,
        );
      }

      // Preview-shell smoothly solidifies from dashed blueprint outline into crisp themed card
      if (previewShell) {
        tl.to(
          previewShell,
          {
            borderStyle: "solid",
            borderColor: isDark
              ? "rgba(255, 255, 255, 0.09)"
              : "rgba(226, 232, 240, 0.9)",
            backgroundColor: isDark ? "#121216" : "#ffffff",
            boxShadow: isDark
              ? "0 28px 64px -28px rgba(0, 0, 0, 0.8)"
              : "0 28px 64px -28px rgba(11, 31, 58, 0.22)",
            duration: 0.55,
            ease: "power2.out",
          },
          1.55,
        );
      }

      // ---------------------------------------------------------------------
      // Act 3 (2.10s - 2.45s): Blueprint Lock-In Registration Pulse
      // ---------------------------------------------------------------------
      if (lockFlashRef.current) {
        tl.to(
          lockFlashRef.current,
          { opacity: 0.85, scale: 1, duration: 0.17, ease: "power2.out" },
          2.1,
        ).to(
          lockFlashRef.current,
          { opacity: 0, duration: 0.18, ease: "power2.inOut" },
          2.27,
        );
      }

      // ---------------------------------------------------------------------
      // Act 4 (2.45s - 2.80s): Guide-Lines Dissolve & Instant Interactive Unlock
      // ---------------------------------------------------------------------
      if (guidesLayerRef.current) {
        tl.to(
          guidesLayerRef.current,
          { opacity: 0, duration: 0.35, ease: "power2.out" },
          2.45,
        );
      }
      if (belowFold) {
        tl.to(
          belowFold,
          { opacity: 1, duration: 0.35, ease: "power2.out" },
          2.45,
        );
      }
    });

    return () => {
      window.clearTimeout(failsafeTimer);
      ctx.revert();
      gsap.set(allPieces, { clearProps: PIECE_CLEAR_PROPS });
      if (belowFold) {
        gsap.set(belowFold, { clearProps: "opacity,pointerEvents" });
      }
      clearPreloaderAttribute();
    };
  }, [onComplete]);

  if (!guidesMounted) {
    return null;
  }

  return (
    <div
      ref={guidesLayerRef}
      role="status"
      aria-live="polite"
      aria-label={t.welcome.preloader.ariaLabel}
      data-welcome-preloader-guides=""
      data-testid="welcome-preloader-guides"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {/* Faint Dashed Diagonal Blueprint Crosshairs Meeting at Viewport Center */}
      <svg
        ref={crosshairsRef}
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        className="size-full text-[#17468C]/15 dark:text-white/15"
        fill="none"
      >
        <line
          x1="0"
          y1="0"
          x2="1440"
          y2="900"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="6 8"
        />
        <line
          x1="1440"
          y1="0"
          x2="0"
          y2="900"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="6 8"
        />
        <line
          x1="720"
          y1="0"
          x2="720"
          y2="900"
          stroke="currentColor"
          strokeOpacity="0.6"
          strokeWidth="1"
          strokeDasharray="4 8"
        />
        <line
          x1="0"
          y1="450"
          x2="1440"
          y2="450"
          stroke="currentColor"
          strokeOpacity="0.6"
          strokeWidth="1"
          strokeDasharray="4 8"
        />
      </svg>

      {/* Center Expanding Radial Blueprint Alignment Ring */}
      <div
        ref={pulseRingRef}
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 size-44 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand-blue/35 ring-4 ring-brand-yellow/15"
      />

      {/* Subtle Registration Lock-In Frame Pulse */}
      <div
        ref={lockFlashRef}
        aria-hidden="true"
        className="absolute inset-4 rounded-3xl border border-brand-blue/25 ring-1 ring-brand-yellow/35 sm:inset-8"
      />

      {/* Geometric Corner Registration Ticks (+) */}
      <span
        aria-hidden="true"
        className="absolute top-4 left-4 select-none font-mono text-sm text-brand-blue/40 sm:top-6 sm:left-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="absolute top-4 right-4 select-none font-mono text-sm text-brand-blue/40 sm:top-6 sm:right-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="absolute bottom-4 left-4 select-none font-mono text-sm text-brand-blue/40 sm:bottom-6 sm:left-6"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="absolute right-4 bottom-4 select-none font-mono text-sm text-brand-blue/40 sm:right-6 sm:bottom-6"
      >
        +
      </span>
    </div>
  );
}
