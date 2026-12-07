"use client";

import { Check } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

export interface OnboardingStepperProps {
  step: 1 | 2;
  onSelectStep: (target: 1 | 2) => void;
  className?: string;
}

/**
 * Interactive 2-step onboarding progress stepper.
 * Renders centered in the top bar on desktop (`>= 768px`) and directly below
 * the header on narrow mobile viewports with zero horizontal overflow.
 */
export function OnboardingStepper({
  step,
  onSelectStep,
  className,
}: OnboardingStepperProps) {
  const { t } = useTranslation();

  const step1Done = step === 2;

  return (
    <nav
      aria-label={t.onboarding.stepperAriaLabel}
      data-testid="onboarding-stepper"
      className={cn("min-w-0", className)}
    >
      <ol className="flex items-center justify-center gap-2 sm:gap-3">
        {/* Step 1 */}
        <li className="min-w-0">
          <button
            type="button"
            data-testid="onboarding-stepper-1"
            aria-current={step === 1 ? "step" : undefined}
            onClick={() => onSelectStep(1)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors motion-reduce:transition-none",
              step === 1
                ? "text-ink"
                : "text-muted-ink hover:bg-white/80 hover:text-ink dark:hover:bg-white/[0.06]",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors motion-reduce:transition-none",
                step1Done
                  ? "bg-emerald-600 text-white"
                  : "bg-brand-blue text-white shadow-2xs dark:bg-white dark:text-zinc-950",
              )}
            >
              {step1Done ? (
                <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />
              ) : (
                "1"
              )}
            </span>
            <span
              className={cn(
                "truncate text-xs font-semibold sm:text-[13px]",
                step === 1
                  ? "text-ink"
                  : "text-emerald-800 dark:text-emerald-400",
              )}
            >
              {t.onboarding.stepperStep1}
            </span>
          </button>
        </li>

        {/* Connecting Progress Line */}
        <li aria-hidden="true" className="flex shrink-0 items-center">
          <div className="h-[2px] w-6 overflow-hidden rounded-full bg-[#D8E1EC] dark:bg-white/[0.10] sm:w-10">
            <div
              className={cn(
                "h-full rounded-full bg-brand-blue transition-[width] duration-300 ease-out dark:bg-white motion-reduce:transition-none",
                step === 2 ? "w-full" : "w-0",
              )}
            />
          </div>
        </li>

        {/* Step 2 */}
        <li className="min-w-0">
          <button
            type="button"
            data-testid="onboarding-stepper-2"
            aria-current={step === 2 ? "step" : undefined}
            onClick={() => onSelectStep(2)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors motion-reduce:transition-none",
              step === 2
                ? "text-ink"
                : "text-muted-ink hover:bg-white/80 hover:text-ink dark:hover:bg-white/[0.06]",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors motion-reduce:transition-none",
                step === 2
                  ? "bg-brand-blue text-white shadow-2xs dark:bg-white dark:text-zinc-950"
                  : "border border-[#D8E1EC] bg-white text-muted-ink dark:border-white/[0.10] dark:bg-[#18181B]",
              )}
            >
              2
            </span>
            <span
              className={cn(
                "truncate text-xs font-semibold sm:text-[13px]",
                step === 2 ? "text-ink" : "text-muted-ink",
              )}
            >
              {t.onboarding.stepperStep2}
            </span>
          </button>
        </li>
      </ol>
    </nav>
  );
}
