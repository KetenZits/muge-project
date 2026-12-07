"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTheme } from "@/hooks/use-theme";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "../use-reduced-motion";

gsap.registerPlugin(ScrollTrigger);

interface RibbonParticle {
  seedX: number;
  seedY: number;
  t: number;
  radius: number;
  colorIndex: number;
}

const RIBBON_COLORS_LIGHT = [
  "#17468C",
  "#0D9488",
  "#FAC334",
  "#4338CA",
  "#0369A1",
];
const RIBBON_COLORS_DARK = [
  "#FAFAFA",
  "#E4E4E7",
  "#A1A1AA",
  "#D4D4D8",
  "#71717A",
];

function createRibbonParticles(count: number): RibbonParticle[] {
  const particles: RibbonParticle[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = i / Math.max(1, count - 1);
    const angle = (i * 2.39996) % (Math.PI * 2);
    const spread = 0.12 + ((i * 37) % 100) / 260;
    particles.push({
      seedX: 0.5 + Math.cos(angle) * spread,
      seedY: 0.5 + Math.sin(angle) * spread * 1.4,
      t: ratio,
      radius: 2 + (i % 3),
      colorIndex: i % RIBBON_COLORS_LIGHT.length,
    });
  }
  return particles;
}

function StopDiagramSvg({
  kind,
  accent,
  isDark,
}: {
  kind: "calendar" | "communities" | "connect" | "chat" | "profile";
  accent: string;
  isDark: boolean;
}) {
  if (kind === "calendar") {
    return (
      <svg
        viewBox="0 0 220 112"
        className="h-28 w-full"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="12"
          y="16"
          width="196"
          height="84"
          rx="12"
          fill={isDark ? "#121216" : "#F8FAFC"}
          stroke={isDark ? "#27272A" : "#CBD5E1"}
          strokeWidth="1.5"
        />
        <line
          x1="12"
          y1="36"
          x2="208"
          y2="36"
          stroke={isDark ? "#27272A" : "#E2E8F0"}
          strokeWidth="1.5"
        />
        <rect
          x="28"
          y="46"
          width="32"
          height="18"
          rx="5"
          fill={isDark ? "#27272A" : "#EAF1FC"}
        />
        <rect x="68" y="46" width="32" height="18" rx="5" fill={accent} />
        <rect
          x="108"
          y="46"
          width="32"
          height="18"
          rx="5"
          fill={isDark ? "#3F3F46" : "#CCFBF1"}
        />
        <rect
          x="148"
          y="46"
          width="44"
          height="18"
          rx="5"
          fill={isDark ? "#27272A" : "#FBF3DA"}
        />
        <rect
          x="28"
          y="72"
          width="60"
          height="14"
          rx="4"
          fill={isDark ? "#1F1F23" : "#E2E8F0"}
        />
        <rect
          x="96"
          y="72"
          width="96"
          height="14"
          rx="4"
          fill={isDark ? "#27272A" : "#E0E7FF"}
        />
        <circle cx="30" cy="26" r="3" fill={accent} />
        <circle cx="42" cy="26" r="3" fill={isDark ? "#A1A1AA" : "#0D9488"} />
        <circle cx="54" cy="26" r="3" fill={isDark ? "#52525B" : "#FAC334"} />
      </svg>
    );
  }

  if (kind === "communities") {
    return (
      <svg
        viewBox="0 0 220 112"
        className="h-28 w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M44 74 L110 34 L176 70 M44 74 L110 84 L176 70 M110 34 L110 84"
          stroke={accent}
          strokeWidth="2"
          strokeDasharray="4 4"
          opacity="0.7"
        />
        <circle
          cx="110"
          cy="34"
          r="16"
          fill={isDark ? "#18181B" : "#E6F6F4"}
          stroke={accent}
          strokeWidth="2"
        />
        <circle
          cx="44"
          cy="74"
          r="13"
          fill={isDark ? "#18181B" : "#EAF1FC"}
          stroke={isDark ? "#D4D4D8" : "#17468C"}
          strokeWidth="2"
        />
        <circle
          cx="176"
          cy="70"
          r="14"
          fill={isDark ? "#18181B" : "#FBF3DA"}
          stroke={isDark ? "#A1A1AA" : "#A5812D"}
          strokeWidth="2"
        />
        <circle
          cx="110"
          cy="84"
          r="11"
          fill={isDark ? "#18181B" : "#F3EEFF"}
          stroke={isDark ? "#71717A" : "#6D28D9"}
          strokeWidth="2"
        />
        <circle cx="110" cy="34" r="5" fill={accent} />
      </svg>
    );
  }

  if (kind === "connect") {
    return (
      <svg
        viewBox="0 0 220 112"
        className="h-28 w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M24 56 C62 56, 70 28, 110 28 C150 28, 158 56, 196 56"
          stroke={isDark ? "#FAFAFA" : "#0D9488"}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M24 56 C62 56, 70 84, 110 84 C150 84, 158 56, 196 56"
          stroke={isDark ? "#71717A" : "#4338CA"}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="24" cy="56" r="7" fill={accent} />
        <circle cx="110" cy="28" r="9" fill={isDark ? "#FAFAFA" : "#0D9488"} />
        <circle cx="110" cy="84" r="9" fill={isDark ? "#A1A1AA" : "#4338CA"} />
        <circle cx="196" cy="56" r="7" fill={isDark ? "#E4E4E7" : "#FAC334"} />
      </svg>
    );
  }

  if (kind === "chat") {
    return (
      <svg
        viewBox="0 0 220 112"
        className="h-28 w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M18 58 Q52 24 88 58 T158 58 T204 42"
          stroke={accent}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <rect
          x="26"
          y="22"
          width="86"
          height="26"
          rx="13"
          fill={isDark ? "#18181B" : "#FFFFFF"}
          stroke={isDark ? "#3F3F46" : "#CBD5E1"}
          strokeWidth="1.5"
        />
        <rect
          x="108"
          y="64"
          width="88"
          height="28"
          rx="14"
          fill={isDark ? "#FAFAFA" : "#17468C"}
        />
        <circle cx="46" cy="35" r="3" fill={accent} />
        <circle cx="58" cy="35" r="3" fill={accent} opacity="0.6" />
        <circle cx="70" cy="35" r="3" fill={accent} opacity="0.35" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 220 112"
      className="h-28 w-full"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="46"
        cy="56"
        r="22"
        fill={isDark ? "#18181B" : "#FBF3DA"}
        stroke={accent}
        strokeWidth="2.5"
      />
      <circle cx="46" cy="50" r="7" fill={accent} />
      <path
        d="M33 68 C36 60, 56 60, 59 68"
        stroke={accent}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <rect x="86" y="20" width="32" height="32" rx="7" fill={isDark ? "#27272A" : "#EAF1FC"} />
      <rect x="124" y="20" width="32" height="32" rx="7" fill={isDark ? "#3F3F46" : "#CCFBF1"} />
      <rect x="162" y="20" width="32" height="32" rx="7" fill={isDark ? "#27272A" : "#FBF3DA"} />
      <rect x="86" y="58" width="32" height="32" rx="7" fill={isDark ? "#1F1F23" : "#E0E7FF"} />
      <rect x="124" y="58" width="32" height="32" rx="7" fill={isDark ? "#27272A" : "#E8F5FC"} />
      <rect x="162" y="58" width="32" height="32" rx="7" fill={isDark ? "#3F3F46" : "#F3EEFF"} />
    </svg>
  );
}

const CONNECTOR_CURVE = "M 10 44 C 46 14, 94 74, 130 44";

export function JourneySection() {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const prefersReducedMotion = usePrefersReducedMotion();

  const sectionRef = useRef<HTMLElement | null>(null);
  const pinContainerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const ribbonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const connectorPathRefs = useRef<(SVGPathElement | null)[]>([]);
  const connectorDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const connectorEndNodeRefs = useRef<(SVGCircleElement | null)[]>([]);
  const scrollTriggerRef = useRef<ScrollTrigger | null>(null);

  const [activeStep, setActiveStep] = useState(0);

  // Lightweight 2D Canvas particle dissolve -> flowing ribbon
  useEffect(() => {
    const canvas = ribbonCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const particles = createRibbonParticles(120);
    const palette = isDark ? RIBBON_COLORS_DARK : RIBBON_COLORS_LIGHT;

    const draw = (progress: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 960;
      const height = canvas.clientHeight || 112;
      if (
        canvas.width !== Math.round(width * dpr) ||
        canvas.height !== Math.round(height * dpr)
      ) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const clamped = Math.max(0, Math.min(1, progress));
      for (const p of particles) {
        const targetX = width * (0.04 + p.t * 0.92);
        const targetY =
          height * 0.5 + Math.sin(p.t * Math.PI * 3.2) * (height * 0.24);
        const startX = width * p.seedX;
        const startY = height * p.seedY;

        const x = startX + (targetX - startX) * clamped;
        const y = startY + (targetY - startY) * clamped;

        ctx.beginPath();
        ctx.fillStyle = palette[p.colorIndex];
        ctx.globalAlpha = (isDark ? 0.5 : 0.35) + clamped * 0.5;
        ctx.arc(x, y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    if (prefersReducedMotion) {
      draw(1);
      return;
    }

    draw(0.25);

    const st = ScrollTrigger.create({
      trigger: canvas,
      start: "top 92%",
      end: "bottom 35%",
      scrub: true,
      onUpdate: (self) => draw(self.progress),
    });

    const handleResize = () => draw(st.progress || 0.5);
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      st.kill();
    };
  }, [prefersReducedMotion, isDark]);

  // Upgrade 2: Sequential 3D Scroll-Connected Cards (Desktop >= 768px)
  // Mobile (< 768px) and prefers-reduced-motion remain cleanly vertical at opacity: 1.
  useEffect(() => {
    const pinContainer = pinContainerRef.current;
    const track = trackRef.current;
    if (!pinContainer || !track) return;

    const clearAllProps = () => {
      gsap.set(track, { clearProps: "transform" });
      cardRefs.current.forEach((card) => {
        if (card) gsap.set(card, { clearProps: "all" });
      });
      connectorPathRefs.current.forEach((path) => {
        if (path) gsap.set(path, { clearProps: "all" });
      });
      connectorDotRefs.current.forEach((dot) => {
        if (dot) gsap.set(dot, { clearProps: "all" });
      });
      connectorEndNodeRefs.current.forEach((node) => {
        if (node) gsap.set(node, { clearProps: "all" });
      });
    };

    if (prefersReducedMotion) {
      clearAllProps();
      scrollTriggerRef.current = null;
      return;
    }

    const mm = gsap.matchMedia();

    mm.add("(min-width: 768px)", () => {
      const cards = cardRefs.current.filter((c): c is HTMLElement => Boolean(c));
      const paths = connectorPathRefs.current;
      const dots = connectorDotRefs.current;
      const endNodes = connectorEndNodeRefs.current;

      if (cards.length < 5) return;

      // Initial state at progress 0.0:
      // ONLY Card 01 is focused in 3D; Cards 02-05 start recessed/hidden in 3D depth.
      gsap.set(track, { x: 0 });
      gsap.set(cards[0], {
        opacity: 1,
        scale: 1,
        rotateY: -6,
        rotateX: 3,
        y: 0,
      });

      for (let i = 1; i < cards.length; i += 1) {
        gsap.set(cards[i], {
          opacity: 0,
          scale: 0.86,
          rotateY: 28,
          rotateX: 4,
          y: 28,
        });
      }

      const pathLengths: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const pathEl = paths[i];
        const dotEl = dots[i];
        const endEl = endNodes[i];
        const len = pathEl ? pathEl.getTotalLength() : 140;
        pathLengths.push(len);

        if (pathEl) {
          gsap.set(pathEl, {
            strokeDasharray: len,
            strokeDashoffset: len,
          });
        }
        if (dotEl) {
          gsap.set(dotEl, { opacity: 0 });
        }
        if (endEl) {
          gsap.set(endEl, { scale: 0.4, opacity: 0.25, transformOrigin: "center" });
        }
      }

      const getCardX = (stepIndex: number) => {
        const firstLeft = cards[0].offsetLeft;
        const targetLeft = cards[stepIndex].offsetLeft;
        return -(targetLeft - firstLeft);
      };

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: pinContainer,
          start: "top top+=64",
          end: "+=3200",
          scrub: 1,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const idx = Math.min(4, Math.max(0, Math.round(self.progress * 4)));
            setActiveStep((prev) => (prev === idx ? prev : idx));
          },
        },
      });

      scrollTriggerRef.current = tl.scrollTrigger ?? null;

      // 4 sequential transitions: 01->02, 02->03, 03->04, 04->05
      for (let i = 0; i < 4; i += 1) {
        const stepStart = i * 1.0;
        const pathEl = paths[i];
        const dotEl = dots[i];
        const endEl = endNodes[i];
        const len = pathLengths[i] ?? 140;

        // 1) Draw glowing connector path + illuminated traveling node dot
        if (pathEl) {
          const tracker = { progress: 0 };
          tl.to(
            pathEl,
            {
              strokeDashoffset: 0,
              duration: 0.56,
              ease: "power1.inOut",
            },
            stepStart,
          );
          if (dotEl) {
            tl.to(
              tracker,
              {
                progress: 1,
                duration: 0.56,
                ease: "power1.inOut",
                onUpdate: () => {
                  const pt = pathEl.getPointAtLength(len * tracker.progress);
                  dotEl.setAttribute("cx", pt.x.toFixed(1));
                  dotEl.setAttribute("cy", pt.y.toFixed(1));
                  const alpha =
                    tracker.progress > 0.03 && tracker.progress < 0.97 ? 1 : 0;
                  dotEl.style.opacity = String(alpha);
                },
              },
              stepStart,
            );
          }
        }

        if (endEl) {
          tl.to(
            endEl,
            {
              scale: 1,
              opacity: 1,
              duration: 0.24,
              ease: "back.out(2)",
            },
            stepStart + 0.44,
          );
        }

        // 2) Glide the 3D track horizontally to center Card i+1 cleanly
        tl.to(
          track,
          {
            x: () => getCardX(i + 1),
            duration: 0.82,
            ease: "power2.inOut",
          },
          stepStart + 0.14,
        );

        // 3) Subtly angle Card i back into connected depth
        tl.to(
          cards[i],
          {
            rotateY: 8,
            rotateX: 0,
            scale: 0.94,
            opacity: 0.9,
            duration: 0.55,
            ease: "power2.out",
          },
          stepStart + 0.2,
        );

        // 4) Materialize Card i+1 forward in 3D space
        tl.to(
          cards[i + 1],
          {
            opacity: 1,
            scale: 1,
            rotateY: i === 3 ? -4 : -5,
            rotateX: 3,
            y: 0,
            duration: 0.58,
            ease: "power3.out",
          },
          stepStart + 0.36,
        );
      }

      return () => {
        scrollTriggerRef.current = null;
        clearAllProps();
      };
    });

    return () => {
      scrollTriggerRef.current = null;
      mm.revert();
    };
  }, [prefersReducedMotion]);

  const handleJumpToStep = (stepIndex: number) => {
    const st = scrollTriggerRef.current;
    if (st) {
      const targetScroll = st.start + (st.end - st.start) * (stepIndex / 4);
      window.scrollTo({
        top: targetScroll,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    } else {
      cardRefs.current[stepIndex]?.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "center",
      });
    }
    setActiveStep(stepIndex);
  };

  const stops = [
    {
      key: "calendar" as const,
      accent: isDark ? "#FAFAFA" : "#17468C",
      tint: isDark ? "rgba(255, 255, 255, 0.08)" : "#EAF1FC",
      data: t.welcome.journey.stops.calendar,
    },
    {
      key: "communities" as const,
      accent: isDark ? "#E4E4E7" : "#0F766E",
      tint: isDark ? "rgba(255, 255, 255, 0.08)" : "#E6F6F4",
      data: t.welcome.journey.stops.communities,
    },
    {
      key: "connect" as const,
      accent: isDark ? "#D4D4D8" : "#6D28D9",
      tint: isDark ? "rgba(255, 255, 255, 0.08)" : "#F3EEFF",
      data: t.welcome.journey.stops.connect,
    },
    {
      key: "chat" as const,
      accent: isDark ? "#E4E4E7" : "#0369A1",
      tint: isDark ? "rgba(255, 255, 255, 0.08)" : "#E8F5FC",
      data: t.welcome.journey.stops.chat,
    },
    {
      key: "profile" as const,
      accent: isDark ? "#FAFAFA" : "#A5812D",
      tint: isDark ? "rgba(255, 255, 255, 0.08)" : "#FBF3DA",
      data: t.welcome.journey.stops.profile,
    },
  ];

  return (
    <section
      id="journey"
      ref={sectionRef}
      data-testid="welcome-beat-journey"
      className="welcome-blueprint-grid relative w-full overflow-x-clip pb-16 sm:pb-24"
    >
      {/* Soft top-edge canvas fade so Hero's clean backdrop eases into Explore's flat grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#F8FAFC] via-[#F8FAFC]/65 to-transparent dark:from-[#09090B] dark:via-[#09090B]/65"
      />

      {/* Beat 2 Particle Dissolve Transition Canvas */}
      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <canvas
          ref={ribbonCanvasRef}
          aria-hidden="true"
          data-testid="journey-particle-canvas"
          className="h-24 w-full sm:h-28"
        />
      </div>

      {/* Full-Bleed Pinned 3D Stage (Desktop >= 768px) / Clean Vertical Timeline (Mobile < 768px) */}
      <div
        ref={pinContainerRef}
        className="relative z-10 w-full overflow-hidden pt-6 md:flex md:min-h-[calc(100svh-4rem)] md:flex-col md:justify-center md:py-8"
      >
        {/* Bounded Section Header + Sleek Step Progress Indicator (01 / 05) */}
        <div className="mx-auto mb-8 flex w-full max-w-6xl flex-col justify-between gap-4 px-4 sm:px-6 md:mb-10 md:flex-row md:items-end lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-balance text-2xl font-bold tracking-[-0.025em] text-[#0B1F3A] dark:text-[#FAFAFA] sm:text-3xl lg:text-4xl">
              {t.welcome.journey.heading}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-zinc-400 sm:text-base">
              {t.welcome.journey.subheading}
            </p>
          </div>

          {/* Step Progress Indicator (Desktop) */}
          <div className="hidden shrink-0 flex-col items-end gap-1.5 md:flex">
            <div className="flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-4 shadow-xs backdrop-blur-xs dark:border-white/[0.09] dark:bg-[#121216]/95">
              <span
                data-testid="journey-step-counter"
                className="pr-1 text-xs font-bold tracking-wider tabular-nums text-[#0B1F3A] dark:text-[#FAFAFA]"
              >
                0{activeStep + 1} <span className="text-slate-400 dark:text-zinc-500">/ 05</span>
              </span>
              <div className="flex items-center">
                {stops.map((stop, idx) => {
                  const isActive = activeStep === idx;
                  const isPassed = idx <= activeStep;
                  return (
                    <button
                      key={stop.key}
                      type="button"
                      data-testid={`journey-step-dot-${idx}`}
                      aria-label={stop.data.title}
                      onClick={() => handleJumpToStep(idx)}
                      className="inline-flex min-h-11 items-center justify-center px-1"
                    >
                      <span
                        className={cn(
                          "block h-2.5 rounded-full transition-all duration-300",
                          isActive ? "w-7" : "w-2.5 opacity-60 hover:opacity-100",
                        )}
                        style={{
                          backgroundColor: isPassed
                            ? stop.accent
                            : isDark
                              ? "#3F3F46"
                              : "#CBD5E1",
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] font-semibold text-brand-blue dark:text-zinc-400">
              {t.welcome.journey.scrollHint} →
            </p>
          </div>
        </div>

        {/* Full-Bleed 3D Perspective Stage (zero awkward right-edge container clipping) */}
        <div className="journey-3d-stage w-full px-4 sm:px-6 md:px-0">
          <div
            ref={trackRef}
            data-testid="journey-track"
            className="journey-3d-track flex flex-col items-stretch md:w-max md:flex-row md:items-center md:py-6 md:pl-[max(2.5rem,calc(50vw-195px))] md:pr-[max(2.5rem,calc(50vw-195px))]"
          >
            {stops.map((stop, idx) => {
              const nextStop = stops[idx + 1];
              const gradId = `journey-conn-grad-${idx}`;

              return (
                <Fragment key={stop.key}>
                  {/* Sculpted 3D Campus Card */}
                  <article
                    ref={(el) => {
                      cardRefs.current[idx] = el;
                    }}
                    data-testid={`journey-stop-${stop.key}`}
                    data-journey-index={idx}
                    className="journey-3d-card relative z-10 w-full md:w-[360px] md:shrink-0 lg:w-[390px]"
                  >
                    <div
                      className="journey-3d-hover-layer relative flex h-full flex-col justify-between gap-4 rounded-[22px] border border-slate-200/90 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216] md:p-6"
                      style={{
                        borderTopWidth: "3px",
                        borderTopColor: stop.accent,
                      }}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-xs font-bold tracking-wide"
                            style={{ color: stop.accent }}
                          >
                            {stop.data.tag}
                          </span>
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: stop.tint,
                              color: stop.accent,
                            }}
                          >
                            {stop.data.badge}
                          </span>
                        </div>

                        {/* Floating 3D-elevated vector illustration */}
                        <div className="journey-3d-float-svg rounded-[12px] bg-slate-50/70 p-2 ring-1 ring-slate-100 dark:bg-[#18181B] dark:ring-white/[0.06]">
                          <StopDiagramSvg
                            kind={stop.key}
                            accent={stop.accent}
                            isDark={isDark}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <h3 className="text-lg font-bold tracking-tight text-[#0B1F3A] dark:text-[#FAFAFA] sm:text-xl">
                            {stop.data.title}
                          </h3>
                          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                            {stop.data.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div
                          aria-hidden="true"
                          className="h-1.5 w-14 rounded-full"
                          style={{ backgroundColor: stop.accent }}
                        />
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: stop.accent }}
                        />
                      </div>
                    </div>
                  </article>

                  {/* Glowing Curved Connector Path between Card N and Card N+1 */}
                  {nextStop && (
                    <>
                      {/* Desktop Horizontal Glowing SVG Connector */}
                      <div
                        data-testid={`journey-connector-${idx}`}
                        aria-hidden="true"
                        className="hidden w-28 shrink-0 items-center justify-center md:flex lg:w-36"
                      >
                        <svg
                          viewBox="0 0 140 88"
                          className="h-22 w-full overflow-visible"
                          fill="none"
                        >
                          <defs>
                            <linearGradient
                              id={gradId}
                              x1="0%"
                              y1="50%"
                              x2="100%"
                              y2="50%"
                            >
                              <stop offset="0%" stopColor={stop.accent} />
                              <stop offset="100%" stopColor={nextStop.accent} />
                            </linearGradient>
                          </defs>

                          {/* Subtle blueprint guide line */}
                          <path
                            d={CONNECTOR_CURVE}
                            stroke={isDark ? "#3F3F46" : "#CBD5E1"}
                            strokeWidth="2"
                            strokeDasharray="5 5"
                            opacity="0.55"
                          />

                          {/* Animated glowing foreground stroke */}
                          <path
                            ref={(el) => {
                              connectorPathRefs.current[idx] = el;
                            }}
                            d={CONNECTOR_CURVE}
                            stroke={`url(#${gradId})`}
                            strokeWidth="4"
                            strokeLinecap="round"
                          />

                          {/* Left Anchor Node */}
                          <circle
                            cx="10"
                            cy="44"
                            r="5.5"
                            fill={isDark ? "#121216" : "#FFFFFF"}
                            stroke={stop.accent}
                            strokeWidth="3"
                          />

                          {/* Right Anchor Node */}
                          <circle
                            ref={(el) => {
                              connectorEndNodeRefs.current[idx] = el;
                            }}
                            cx="130"
                            cy="44"
                            r="5.5"
                            fill={isDark ? "#121216" : "#FFFFFF"}
                            stroke={nextStop.accent}
                            strokeWidth="3"
                          />

                          {/* Illuminated Traveling Signal Dot */}
                          <circle
                            ref={(el) => {
                              connectorDotRefs.current[idx] = el;
                            }}
                            cx="10"
                            cy="44"
                            r="6.5"
                            fill={isDark ? "#FAFAFA" : "#FAC334"}
                            stroke={nextStop.accent}
                            strokeWidth="2.5"
                          />
                        </svg>
                      </div>

                      {/* Mobile Vertical Connector Line */}
                      <div
                        aria-hidden="true"
                        className="flex h-8 w-full items-center justify-center md:hidden"
                      >
                        <div
                          className="h-full w-0.5 rounded-full"
                          style={{
                            background: `linear-gradient(to bottom, ${stop.accent}, ${nextStop.accent})`,
                          }}
                        />
                      </div>
                    </>
                  )}
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
