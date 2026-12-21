import { cn } from "@/lib/utils";

export const LIGHT_MODE_LOGO_SRC = "/logo/light-mode-logo.png";
export const DARK_MODE_LOGO_SRC = "/logo/dark-mode-logo.png";

export type BrandLogoSize = "sm" | "md" | "lg";
export type BrandLogoForceTheme = "auto" | "light" | "dark";

export interface BrandLogoProps {
  /** Visual size preset for the square brand emblem & companion wordmark. */
  size?: BrandLogoSize;
  /**
   * `"auto"` (default) swaps Light/Dark PNGs via pure CSS (`block dark:hidden` /
   * `hidden dark:block`) for 0ms Frame-0 SSR paint and 0 React hydration warnings.
   * Use `"light"` or `"dark"` only when a surface stays permanently light or dark.
   */
  forceTheme?: BrandLogoForceTheme;
  /** Whether to render the companion brand wordmark beside the emblem. */
  showWordmark?: boolean;
  /** Companion brand label (defaults to `"MU Connect"`, e.g. `"MU Ops"` in Admin). */
  wordmark?: string;
  /** Optional extra classes for the square emblem wrapper. */
  markClassName?: string;
  /** Optional extra classes for the companion wordmark span. */
  wordmarkClassName?: string;
  /** Optional extra classes for the outer lockup container. */
  className?: string;
}

const MARK_SIZE_CLASSES: Record<BrandLogoSize, string> = {
  sm: "size-8 rounded-[9px]",
  md: "size-9 rounded-[10px]",
  lg: "size-10 rounded-[12px]",
};

const MARK_PIXEL_SIZES: Record<BrandLogoSize, number> = {
  sm: 32,
  md: 36,
  lg: 40,
};

const WORDMARK_SIZE_CLASSES: Record<BrandLogoSize, string> = {
  sm: "text-sm",
  md: "text-base sm:text-[17px]",
  lg: "text-lg",
};

/**
 * Reusable zero-flash MU Connect brand lockup backed by `/logo/light-mode-logo.png`
 * and `/logo/dark-mode-logo.png`.
 */
export function BrandLogo({
  size = "md",
  forceTheme = "auto",
  showWordmark = true,
  wordmark = "MU Connect",
  markClassName,
  wordmarkClassName,
  className,
}: BrandLogoProps) {
  const px = MARK_PIXEL_SIZES[size];
  const imageAlt = showWordmark ? `${wordmark} emblem` : `${wordmark} logo`;

  const mark = (
    <span
      data-testid="brand-logo-mark"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden shadow-2xs ring-1 ring-black/[0.06] dark:ring-white/[0.14]",
        MARK_SIZE_CLASSES[size],
        markClassName,
      )}
    >
      {forceTheme !== "dark" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={LIGHT_MODE_LOGO_SRC}
          alt={imageAlt}
          width={px}
          height={px}
          loading={forceTheme === "auto" ? "lazy" : undefined}
          decoding="async"
          data-brand-logo-variant="light"
          className={cn(
            "size-full select-none object-contain",
            forceTheme === "auto" ? "block dark:hidden" : "block",
          )}
        />
      )}
      {forceTheme !== "light" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={DARK_MODE_LOGO_SRC}
          alt={imageAlt}
          width={px}
          height={px}
          loading={forceTheme === "auto" ? "lazy" : undefined}
          decoding="async"
          data-brand-logo-variant="dark"
          className={cn(
            "size-full select-none object-contain",
            forceTheme === "auto" ? "hidden dark:block" : "block",
          )}
        />
      )}
    </span>
  );

  if (!showWordmark) {
    return (
      <span
        data-testid="brand-logo"
        className={cn("inline-flex shrink-0 items-center", className)}
      >
        {mark}
      </span>
    );
  }

  return (
    <span
      data-testid="brand-logo"
      className={cn("inline-flex min-w-0 items-center gap-2.5", className)}
    >
      {mark}
      {wordmark === "MU Connect" ? (
        <span
          className={cn(
            "truncate font-bold tracking-tight text-brand-blue dark:text-[#FAFAFA]",
            WORDMARK_SIZE_CLASSES[size],
            wordmarkClassName,
          )}
        >
          MU{" "}
          <span
            className={cn(
              "font-semibold",
              wordmarkClassName ? "text-current" : "text-ink",
            )}
          >
            Connect
          </span>
        </span>
      ) : (
        <span
          className={cn(
            "truncate font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]",
            WORDMARK_SIZE_CLASSES[size],
            wordmarkClassName,
          )}
        >
          {wordmark}
        </span>
      )}
    </span>
  );
}
