"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TagChipInputProps {
  id: string;
  testIdPrefix: string;
  label: string;
  helperText?: string;
  placeholder: string;
  addLabel: string;
  removeAriaPrefix: string;
  suggestionsLabel: string;
  selectedCountLabel: string;
  minCountLabel?: string;
  value: readonly string[];
  suggestions: readonly string[];
  maxItems: number;
  maxTagLength?: number;
  minRequired?: number;
  tone: "gold" | "blue";
  error?: string;
  onChange: (next: string[]) => void;
}

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Interactive removable tag chip editor with inline Enter/comma/paste input,
 * Backspace-to-pop, and curated campus quick-toggle suggestion chips.
 */
export function TagChipInput({
  id,
  testIdPrefix,
  label,
  helperText,
  placeholder,
  addLabel,
  removeAriaPrefix,
  suggestionsLabel,
  selectedCountLabel,
  minCountLabel,
  value,
  suggestions,
  maxItems,
  maxTagLength = 40,
  minRequired = 0,
  tone,
  error,
  onChange,
}: TagChipInputProps) {
  const [draft, setDraft] = useState("");

  const normalizedSet = new Set(value.map((v) => v.toLocaleLowerCase()));
  const meetsMinimum = value.length >= minRequired;
  const isAtMax = value.length >= maxItems;

  const commitRawInput = (raw: string) => {
    const parts = raw
      .split(",")
      .map((part) => part.trim().slice(0, maxTagLength))
      .filter(Boolean);
    if (parts.length === 0) return;

    const next = [...value];
    const seen = new Set(next.map((v) => v.toLocaleLowerCase()));
    for (const part of parts) {
      if (next.length >= maxItems) break;
      const key = part.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(part);
    }

    if (next.length !== value.length) {
      onChange(next);
    }
    setDraft("");
  };

  const handleRemove = (target: string) => {
    const targetKey = target.toLocaleLowerCase();
    onChange(value.filter((item) => item.toLocaleLowerCase() !== targetKey));
  };

  const handleToggleSuggestion = (suggestion: string) => {
    const key = suggestion.toLocaleLowerCase();
    if (normalizedSet.has(key)) {
      onChange(value.filter((item) => item.toLocaleLowerCase() !== key));
      return;
    }
    if (value.length >= maxItems) return;
    onChange([...value, suggestion]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitRawInput(draft);
    } else if (e.key === "Backspace" && draft.length === 0 && value.length > 0) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const isGold = tone === "gold";

  return (
    <div className="space-y-3">
      {/* Header Row + Live Count Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label
            htmlFor={id}
            className="block text-sm leading-5 font-semibold text-slate-900 dark:text-slate-100"
          >
            {label}
          </label>
          {helperText && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {helperText}
            </p>
          )}
        </div>

        <span
          data-testid={`${testIdPrefix}-counter`}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums",
            minRequired > 0 && meetsMinimum
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
              : "border-[#E5EBF2] bg-[#F8FAFC] text-slate-600 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-300",
          )}
        >
          {minRequired > 0 && meetsMinimum && (
            <Check
              className="size-3 shrink-0 stroke-[2.5] text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          )}
          <span>
            {value.length} {selectedCountLabel}
            {minRequired > 0 && minCountLabel
              ? ` · ${minCountLabel} ${minRequired}`
              : ""}
          </span>
        </span>
      </div>

      {/* Selected Removable Tag Pills */}
      {value.length > 0 && (
        <div
          data-testid={`${testIdPrefix}-selected`}
          className="flex flex-wrap gap-1.5"
        >
          {value.map((tag) => (
            <span
              key={tag}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border py-1 pr-1.5 pl-3 text-xs font-semibold",
                isGold
                  ? "border-[#E8C872] bg-[#FFF4D4] text-[#7A5B14] dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
                  : "border-[#BDD4F7] bg-[#EAF1FC] text-[#17468C] dark:border-[#3B82F6]/35 dark:bg-[#17468C]/35 dark:text-[#93C5FD]",
              )}
            >
              <span>{tag}</span>
              <button
                type="button"
                data-testid={`${testIdPrefix}-remove-${slugify(tag)}`}
                aria-label={`${removeAriaPrefix} ${tag}`}
                onClick={() => handleRemove(tag)}
                className={cn(
                  "inline-flex size-5 items-center justify-center rounded-full transition-colors",
                  isGold
                    ? "text-[#7A5B14]/75 hover:bg-[#E8C872]/40 hover:text-[#7A5B14] dark:text-amber-300/80 dark:hover:bg-amber-400/25 dark:hover:text-amber-200"
                    : "text-[#17468C]/75 hover:bg-[#BDD4F7]/50 hover:text-[#17468C] dark:text-[#93C5FD]/80 dark:hover:bg-[#3B82F6]/30 dark:hover:text-[#BFDBFE]",
                )}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Inline Add Input + + Add Button */}
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          maxLength={maxTagLength * 3}
          disabled={isAtMax}
          data-testid={`${testIdPrefix}-input`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted.includes(",")) {
              e.preventDefault();
              commitRawInput(`${draft}${pasted}`);
            }
          }}
          placeholder={placeholder}
          className="h-11 min-w-0 flex-1 rounded-[12px] border border-[#D8E1EC] bg-[#F8FAFC]/60 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-[#B6C5D8] focus:border-[#17468C] focus:bg-white disabled:opacity-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-[#3B527A] dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
        />
        <button
          type="button"
          data-testid={`${testIdPrefix}-add-btn`}
          disabled={!draft.trim() || isAtMax}
          onClick={() => commitRawInput(draft)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[12px] border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#17468C]/40 hover:bg-[#EAF1FC]/60 hover:text-[#17468C] disabled:opacity-45 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
        >
          <Plus className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{addLabel}</span>
        </button>
      </div>

      {/* Curated Quick-Toggle Suggestion Chips */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {suggestionsLabel}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((item) => {
            const active = normalizedSet.has(item.toLocaleLowerCase());
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                data-testid={`${testIdPrefix}-suggestion-${slugify(item)}`}
                disabled={!active && isAtMax}
                onClick={() => handleToggleSuggestion(item)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-40",
                  active
                    ? isGold
                      ? "border-[#E8C872] bg-[#FFF4D4] text-[#7A5B14] dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
                      : "border-[#BDD4F7] bg-[#EAF1FC] text-[#17468C] dark:border-[#3B82F6]/35 dark:bg-[#17468C]/35 dark:text-[#93C5FD]"
                    : "border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-300 dark:hover:border-[#3B527A] dark:hover:text-slate-100",
                )}
              >
                {active ? (
                  <Check className="size-3 shrink-0 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Plus className="size-3 shrink-0" aria-hidden="true" />
                )}
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
