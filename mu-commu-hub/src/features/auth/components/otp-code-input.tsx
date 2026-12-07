"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const OTP_LENGTH = 6;
const SLOT_INDICES = [0, 1, 2, 3, 4, 5] as const;

export interface OtpCodeInputProps {
  /** Controlled digits string (0 to 6 numeric characters). */
  value: string;
  /** Called whenever the OTP digits change. */
  onChange: (nextValue: string) => void;
  /** Called automatically once all 6 digits are entered or pasted. */
  onComplete?: (code: string) => void;
  /** Disables all 6 digit inputs (e.g. while verifying). */
  disabled?: boolean;
  /** Highlights error border styling when verification fails. */
  hasError?: boolean;
  /** Automatically focuses the first empty slot on mount. */
  autoFocus?: boolean;
  /** Accessible group label describing the 6-digit OTP field. */
  ariaLabel: string;
  /** Accessible per-digit prefix (e.g., "Verification digit" -> "Verification digit 1 of 6"). */
  digitLabelPrefix: string;
}

/**
 * Tactile 6-digit Email OTP input component with full keyboard navigation,
 * clipboard paste support, and iOS/Android/Chrome `one-time-code` autofill.
 * Adapts seamlessly between Mahidol Blue Light Mode and Obsidian Carbon Dark Mode.
 */
export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  autoFocus = true,
  ariaLabel,
  digitLabelPrefix,
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const sanitized = value.replace(/\D/g, "").slice(0, OTP_LENGTH);
  const digits = SLOT_INDICES.map((i) => sanitized[i] ?? "");

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const targetIdx = Math.min(sanitized.length, OTP_LENGTH - 1);
    inputRefs.current[targetIdx]?.focus();
    // Only focus on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index));
    const el = inputRefs.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const commitDigits = (nextSlots: string[], nextFocusIdx?: number) => {
    const joined = nextSlots.join("").replace(/\D/g, "").slice(0, OTP_LENGTH);
    onChange(joined);
    if (typeof nextFocusIdx === "number") {
      focusSlot(nextFocusIdx);
    }
    if (joined.length === OTP_LENGTH && onComplete) {
      onComplete(joined);
    }
  };

  const handleChange = (index: number, rawInput: string) => {
    if (disabled) return;
    const onlyDigits = rawInput.replace(/\D/g, "");

    if (!onlyDigits) {
      const next = [...digits];
      next[index] = "";
      commitDigits(next);
      return;
    }

    // Handle multi-character paste or iOS/Android SMS/email `one-time-code` autofill
    if (onlyDigits.length > 1) {
      const next = [...digits];
      const startIndex = onlyDigits.length >= OTP_LENGTH ? 0 : index;
      const incoming = onlyDigits.slice(0, OTP_LENGTH - startIndex);
      for (let i = 0; i < incoming.length; i += 1) {
        next[startIndex + i] = incoming[i];
      }
      const lastFilled = Math.min(
        OTP_LENGTH - 1,
        startIndex + incoming.length - 1,
      );
      commitDigits(next, lastFilled);
      return;
    }

    const next = [...digits];
    next[index] = onlyDigits[0];
    commitDigits(next, index < OTP_LENGTH - 1 ? index + 1 : index);
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (disabled) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      const next = [...digits];
      if (next[index]) {
        next[index] = "";
        commitDigits(next, index);
      } else if (index > 0) {
        next[index - 1] = "";
        commitDigits(next, index - 1);
      }
      return;
    }

    if (e.key === "Delete") {
      e.preventDefault();
      const next = [...digits];
      next[index] = "";
      commitDigits(next, index);
      return;
    }

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (index > 0) focusSlot(index - 1);
      return;
    }

    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (index < OTP_LENGTH - 1) focusSlot(index + 1);
      return;
    }

    if (e.key === "Home") {
      e.preventDefault();
      focusSlot(0);
      return;
    }

    if (e.key === "End") {
      e.preventDefault();
      focusSlot(OTP_LENGTH - 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    e.preventDefault();
    const pastedDigits = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, OTP_LENGTH);
    if (!pastedDigits) return;

    const next = SLOT_INDICES.map((i) => pastedDigits[i] ?? "");
    const lastIdx = Math.min(OTP_LENGTH - 1, pastedDigits.length - 1);
    commitDigits(next, lastIdx);
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-testid="otp-code-input"
      className="mx-auto grid w-full max-w-[348px] grid-cols-6 gap-1.5 sm:gap-2.5"
    >
      {SLOT_INDICES.map((index) => {
        const char = digits[index];
        const isFilled = Boolean(char);
        return (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={index === 0 ? OTP_LENGTH : 1}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            disabled={disabled}
            value={char}
            data-testid={`otp-digit-${index}`}
            aria-label={`${digitLabelPrefix} ${index + 1} / ${OTP_LENGTH}`}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            className={cn(
              "h-12 w-full min-w-0 rounded-[12px] border text-center font-mono text-lg font-bold tabular-nums transition-all focus-visible:outline-none disabled:opacity-60 sm:h-[52px]",
              hasError
                ? "border-destructive/65 bg-destructive/5 text-[#0F2952] focus-visible:border-destructive focus-visible:ring-2 focus-visible:ring-destructive/20 dark:border-destructive/65 dark:bg-destructive/10 dark:text-zinc-50"
                : isFilled
                  ? "border-[#17468C]/60 bg-white text-[#0F2952] shadow-[0_2px_8px_-4px_rgba(23,70,140,0.2)] focus-visible:border-[#17468C] focus-visible:ring-2 focus-visible:ring-[#17468C]/20 dark:border-white/30 dark:bg-[#18181B] dark:text-zinc-50 dark:shadow-none dark:focus-visible:border-white/45 dark:focus-visible:ring-white/20"
                  : "border-[#D4E2F4] bg-[#F8FBFF] text-[#0F2952] focus-visible:border-[#17468C] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#17468C]/20 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-50 dark:focus-visible:border-white/40 dark:focus-visible:bg-[#18181B] dark:focus-visible:ring-white/20",
            )}
          />
        );
      })}
    </div>
  );
}
