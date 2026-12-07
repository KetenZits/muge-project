"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTheme } from "@/hooks/use-theme";
import { useTranslation } from "@/hooks/use-translation";
import { usePrefersReducedMotion } from "../use-reduced-motion";

gsap.registerPlugin(ScrollTrigger);

interface MatrixParticle {
  targetNx: number;
  targetNy: number;
  burstAngle: number;
  burstRadius: number;
  spinSpeed: number;
  colorIndex: number;
  size: number;
  isCoreM: boolean;
}

const BURST_COLORS_LIGHT = ["#17468C", "#0D9488", "#FAC334", "#4338CA", "#0369A1"];
const BURST_COLORS_DARK = ["#FAFAFA", "#E4E4E7", "#A1A1AA", "#D4D4D8", "#71717A"];

/**
 * Generates ~340 deterministic particles forming a razor-sharp geometric
 * dot-matrix capital letter "M" on a normalized 21x17 coordinate grid.
 */
function buildDotMatrixParticles(): MatrixParticle[] {
  const cols = 21;
  const rows = 17;
  const particles: MatrixParticle[] = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const leftStem = c >= 1 && c <= 3;
      const rightStem = c >= cols - 4 && c <= cols - 2;

      // Clean V diagonals meeting at center (c=10, r=10..12)
      const leftDiagCenter = 3 + (r / 11) * 7;
      const rightDiagCenter = cols - 4 - (r / 11) * 7;
      const onLeftDiag = r <= 11 && Math.abs(c - leftDiagCenter) <= 1.15;
      const onRightDiag = r <= 11 && Math.abs(c - rightDiagCenter) <= 1.15;

      const isM = leftStem || rightStem || onLeftDiag || onRightDiag;
      if (!isM) continue;

      const idx = particles.length;
      const nx = (c - (cols - 1) / 2) / (cols / 2);
      const ny = (r - (rows - 1) / 2) / (rows / 2);

      particles.push({
        targetNx: nx,
        targetNy: ny,
        burstAngle: (idx * 2.39996) % (Math.PI * 2),
        burstRadius: 0.25 + ((idx * 53) % 100) / 110,
        spinSpeed: idx % 2 === 0 ? 1.8 : -1.4,
        colorIndex: idx % BURST_COLORS_LIGHT.length,
        size: 3.1,
        isCoreM: true,
      });
    }
  }

  // Add subtle orbital burst accent particles so total particle count ~340
  const extraCount = Math.max(0, 340 - particles.length);
  for (let i = 0; i < extraCount; i += 1) {
    const angle = (i / Math.max(1, extraCount)) * Math.PI * 2;
    const ring = 1.18 + (i % 3) * 0.12;
    particles.push({
      targetNx: Math.cos(angle) * ring,
      targetNy: Math.sin(angle) * ring * 0.78,
      burstAngle: angle + 0.7,
      burstRadius: 0.4 + ((i * 29) % 100) / 100,
      spinSpeed: i % 2 === 0 ? 2.2 : -2.0,
      colorIndex: i % BURST_COLORS_LIGHT.length,
      size: 2.2,
      isCoreM: false,
    });
  }

  return particles;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function DotMatrixSection() {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const prefersReducedMotion = usePrefersReducedMotion();

  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const primaryStatRef = useRef<HTMLSpanElement | null>(null);
  const secondaryStatRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const particles = buildDotMatrixParticles();
    const palette = isDark ? BURST_COLORS_DARK : BURST_COLORS_LIGHT;

    const renderFrame = (progress: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 520;
      const height = canvas.clientHeight || 340;
      if (
        canvas.width !== Math.round(width * dpr) ||
        canvas.height !== Math.round(height * dpr)
      ) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const scale = Math.min(width * 0.34, height * 0.37);
      const p = Math.max(0, Math.min(1, progress));

      // Phase 1 (0.00 - 0.20): Single glowing dot scales up
      if (p < 0.2) {
        const local = easeOutCubic(p / 0.2);
        const r = 8 + local * 18;
        ctx.beginPath();
        ctx.fillStyle = isDark
          ? "rgba(255, 255, 255, 0.22)"
          : "rgba(250, 195, 52, 0.28)";
        ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.fillStyle = "#FFFFFF";
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      // Phase 2 (0.20 - 0.55): Radial spinning burst
      // Phase 3 (0.55 - 0.85): Snap sharply into giant dot-matrix "M"
      const burstProgress = Math.min(1, (p - 0.2) / 0.35);
      const snapProgress = p <= 0.55 ? 0 : easeOutCubic(Math.min(1, (p - 0.55) / 0.3));

      for (const pt of particles) {
        const burstEase = easeOutCubic(burstProgress);
        const spin = pt.burstAngle + burstProgress * pt.spinSpeed * 1.6;
        const burstX = cx + Math.cos(spin) * scale * 1.35 * pt.burstRadius * burstEase;
        const burstY = cy + Math.sin(spin) * scale * 1.15 * pt.burstRadius * burstEase;

        const targetX = cx + pt.targetNx * scale;
        const targetY = cy + pt.targetNy * scale * 0.88;

        const x = burstX + (targetX - burstX) * snapProgress;
        const y = burstY + (targetY - burstY) * snapProgress;

        const particleColor = palette[pt.colorIndex];
        if (pt.isCoreM) {
          ctx.fillStyle =
            snapProgress > 0.65
              ? isDark
                ? "#FAFAFA"
                : "#FFFFFF"
              : particleColor;
          ctx.globalAlpha = 0.76 + snapProgress * 0.24;
        } else {
          ctx.fillStyle =
            snapProgress > 0.65
              ? isDark
                ? "#A1A1AA"
                : "#FAC334"
              : particleColor;
          ctx.globalAlpha = 0.6 - snapProgress * 0.32;
        }

        const dotRadius = pt.isCoreM
          ? Math.max(2.2, Math.min(4.4, scale / 34))
          : 2;

        ctx.beginPath();
        if (snapProgress < 0.45) {
          // Crisp dynamic dash during burst
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(spin);
          ctx.fillRect(-dotRadius * 1.5, -dotRadius * 0.55, dotRadius * 3, dotRadius * 1.1);
          ctx.restore();
        } else {
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    if (prefersReducedMotion) {
      renderFrame(1);
      if (primaryStatRef.current) primaryStatRef.current.textContent = "73%";
      if (secondaryStatRef.current) secondaryStatRef.current.textContent = "100+";
      return;
    }

    // Initial resting state shows crisp dot-matrix M even before scroll so no blank canvas
    renderFrame(0.88);

    const ctxGsap = gsap.context(() => {
      ScrollTrigger.create({
        trigger: section,
        start: "top 82%",
        end: "center 32%",
        scrub: true,
        onUpdate: (self) => renderFrame(self.progress),
      });

      const counters = { primary: 0, secondary: 0 };
      gsap.to(counters, {
        primary: 73,
        secondary: 100,
        duration: 1.25,
        ease: "power2.out",
        scrollTrigger: {
          trigger: section,
          start: "top 78%",
          once: true,
        },
        onUpdate: () => {
          if (primaryStatRef.current) {
            primaryStatRef.current.textContent = `${Math.round(counters.primary)}%`;
          }
          if (secondaryStatRef.current) {
            secondaryStatRef.current.textContent = `${Math.round(counters.secondary)}+`;
          }
        },
      });
    }, section);

    const handleResize = () => renderFrame(1);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      ctxGsap.revert();
    };
  }, [prefersReducedMotion, isDark]);

  return (
    <section
      ref={sectionRef}
      data-testid="welcome-beat-dot-matrix"
      className="relative overflow-hidden bg-brand-blue text-white dark:border-y dark:border-white/[0.08] dark:bg-[#111114]"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:px-8">
        {/* Left: Giant Dot-Matrix "M" 2D Canvas */}
        <div className="flex flex-col items-center lg:col-span-6">
          <div className="w-full max-w-[460px] rounded-[24px] border border-white/15 bg-[#0B1F3A]/45 p-4 backdrop-blur-xs dark:border-white/[0.08] dark:bg-[#09090B]">
            <canvas
              ref={canvasRef}
              data-testid="dot-matrix-canvas"
              aria-label="Dot matrix M representing cross-faculty student connections"
              className="h-[260px] w-full sm:h-[320px]"
            />
          </div>
          <p className="mt-3 text-center text-xs font-semibold tracking-wide text-brand-yellow dark:text-zinc-400">
            {t.welcome.dotMatrix.caption}
          </p>
        </div>

        {/* Right: Vibrant Stat Curtain Callout */}
        <div className="space-y-6 lg:col-span-6">
          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-4">
            <div>
              <span
                ref={primaryStatRef}
                data-testid="dot-matrix-primary-stat"
                className="block text-6xl font-bold tracking-[-0.04em] tabular-nums text-white dark:text-[#FAFAFA] sm:text-7xl lg:text-8xl"
              >
                {t.welcome.dotMatrix.primaryStat}
              </span>
            </div>

            <div className="border-l border-white/25 pl-5 dark:border-white/15">
              <span
                ref={secondaryStatRef}
                className="block text-3xl font-bold tabular-nums text-brand-yellow dark:text-zinc-200 sm:text-4xl"
              >
                {t.welcome.dotMatrix.secondaryStat}
              </span>
              <span className="mt-0.5 block text-xs font-medium text-blue-100 dark:text-zinc-400">
                {t.welcome.dotMatrix.secondaryLabel}
              </span>
            </div>
          </div>

          <h2 className="text-balance text-2xl font-bold leading-snug tracking-[-0.02em] text-white dark:text-[#FAFAFA] sm:text-3xl">
            {t.welcome.dotMatrix.headline}
          </h2>

          <p className="max-w-[56ch] text-xs leading-relaxed text-blue-100/90 dark:text-zinc-400 sm:text-sm">
            {t.welcome.dotMatrix.footnote}
          </p>
        </div>
      </div>
    </section>
  );
}
