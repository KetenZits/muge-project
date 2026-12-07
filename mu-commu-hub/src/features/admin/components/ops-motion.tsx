"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

type ConcentricStyle = CSSProperties & {
  "--r-outer"?: string;
  "--r-pad"?: string;
};

/**
 * Zero-rerender pointer-follow specular spotlight handler for Operations Console
 * Bento cards. Writes `--mx` / `--my` CSS custom properties directly onto the
 * host element only for desktop mouse pointers (automatically skipped on touch).
 */
export function useBentoSpotlight<T extends HTMLElement>() {
  const handlePointerMove = useCallback((event: PointerEvent<T>) => {
    if (event.pointerType !== "mouse") return;
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${(event.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty("--my", `${(event.clientY - rect.top).toFixed(1)}px`);
  }, []);

  return handlePointerMove;
}

export function buildBentoStyle(options: {
  delayIndex?: number;
  outerRadius?: number;
  padPx?: number;
  style?: CSSProperties;
}): ConcentricStyle {
  const { delayIndex = 0, outerRadius = 22, padPx = 20, style } = options;
  const clampedDelay = Math.max(0, Math.min(delayIndex, 10)) * 45;
  return {
    "--r-outer": `${outerRadius}px`,
    "--r-pad": `${padPx}px`,
    animationDelay: `${clampedDelay}ms`,
    ...style,
  };
}

export interface BentoCardProps extends HTMLAttributes<HTMLElement> {
  as?: "article" | "section" | "div";
  delayIndex?: number;
  outerRadius?: number;
  padPx?: number;
  spotlight?: boolean;
  children?: ReactNode;
}

/**
 * High-craft Operations Console Bento surface with:
 * - Staggered entrance (`420ms cubic-bezier(0.22,1,0.36,1)`, `45ms` cadence)
 * - Zero-rerender pointer-follow specular sheen (disabled on touch & reduced motion)
 * - Concentric border-radius CSS custom properties (`--r-outer` / `--r-pad`)
 */
export function BentoCard({
  as = "article",
  delayIndex = 0,
  outerRadius = 22,
  padPx = 20,
  spotlight = true,
  className,
  style,
  onPointerMove,
  children,
  ...rest
}: BentoCardProps) {
  const handleSpotlight = useBentoSpotlight<HTMLElement>();

  const mergedOnPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (spotlight) handleSpotlight(event);
      onPointerMove?.(event);
    },
    [spotlight, handleSpotlight, onPointerMove],
  );

  const mergedClass = cn(
    "ops-card ops-enter concentric-card",
    spotlight && "ops-bento-spotlight",
    className,
  );
  const mergedStyle = buildBentoStyle({ delayIndex, outerRadius, padPx, style });

  if (as === "section") {
    return (
      <section
        className={mergedClass}
        style={mergedStyle}
        onPointerMove={mergedOnPointerMove}
        {...rest}
      >
        {children}
      </section>
    );
  }

  if (as === "div") {
    return (
      <div
        className={mergedClass}
        style={mergedStyle}
        onPointerMove={mergedOnPointerMove}
        {...rest}
      >
        {children}
      </div>
    );
  }

  return (
    <article
      className={mergedClass}
      style={mergedStyle}
      onPointerMove={mergedOnPointerMove}
      {...rest}
    >
      {children}
    </article>
  );
}

export interface AnimatedNumberProps {
  value: number;
  durationMs?: number;
  format?: (val: number) => string;
  className?: string;
}

function defaultFormatNumber(val: number): string {
  return Math.round(val).toLocaleString();
}

/**
 * Lightweight `requestAnimationFrame` ease-out cubic counter for KPI metrics.
 * Animates smoothly on mount and on value updates (<= 520ms) and snaps
 * instantaneously when `prefers-reduced-motion: reduce` is enabled.
 */
export function AnimatedNumber({
  value,
  durationMs = 520,
  format = defaultFormatNumber,
  className,
}: AnimatedNumberProps) {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(safeTarget);
  const hasMountedRef = useRef(false);
  const currentRef = useRef<number>(safeTarget);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const from = hasMountedRef.current ? currentRef.current : 0;
    hasMountedRef.current = true;

    if (prefersReduced || from === safeTarget || durationMs <= 0) {
      currentRef.current = safeTarget;
      const snapId = window.requestAnimationFrame(() => {
        setDisplay(safeTarget);
      });
      return () => window.cancelAnimationFrame(snapId);
    }

    let rafId = 0;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = from + (safeTarget - from) * eased;
      currentRef.current = next;
      setDisplay(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
        setDisplay(safeTarget);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [safeTarget, durationMs]);

  return (
    <span className={cn("tabular-nums", className)}>{format(display)}</span>
  );
}
