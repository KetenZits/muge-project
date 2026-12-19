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
    } else if (
      e.key === "Backspace" &&
      draft.length === 0 &&
      value.length > 0
    ) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const isBlue = tone === "blue";

  return (
    <div className="space-y-3">
      {/* Header Row + Quiet Tabular Count */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <label
            htmlFor={id}
            className="block text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {label}
          </label>
          {helperText && (
            <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {helperText}
            </p>
          )}
        </div>

        <span
          data-testid={`${testIdPrefix}-counter`}
          className={cn(
            "inline-flex items-center gap-1 text-xs font-normal tabular-nums",
            minRequired > 0 && meetsMinimum
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-slate-500 dark:text-[#85858B]",
          )}
        >
          {minRequired > 0 && meetsMinimum && (
            <Check
              className="size-3.5 shrink-0"
              strokeWidth={1.75}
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

      {/* Selected Removable Tags */}
      {value.length > 0 && (
        <div
          data-testid={`${testIdPrefix}-selected`}
          className="flex flex-wrap gap-2"
        >
          {value.map((tag) => (
            <span
              key={tag}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[6px] border py-1 pr-1.5 pl-2.5 text-xs font-medium",
                isBlue
                  ? "border-[#17468C]/20 bg-[#EDF3FB] text-[#17468C] dark:border-white/[0.16] dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                  : "border-slate-900/[0.12] bg-[#F4F6F9] text-slate-800 dark:border-white/[0.14] dark:bg-[#18181B] dark:text-zinc-100",
              )}
            >
              <span>{tag}</span>
              <button
                type="button"
                data-testid={`${testIdPrefix}-remove-${slugify(tag)}`}
                aria-label={`${removeAriaPrefix} ${tag}`}
                onClick={() => handleRemove(tag)}
                className="inline-flex size-5 items-center justify-center rounded-[4px] text-slate-500 transition-colors duration-150 hover:bg-black/5 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
              >
                <X className="size-3" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Inline Add Input + Add Button */}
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
          className="h-11 min-w-0 flex-1 rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none disabled:opacity-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/20 dark:focus:border-white/35"
        />
        <button
          type="button"
          data-testid={`${testIdPrefix}-add-btn`}
          disabled={!draft.trim() || isAtMax}
          onClick={() => commitRawInput(draft)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-900/[0.10] bg-white px-3 text-xs font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] disabled:opacity-45 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
        >
          <Plus
            className="size-3.5 shrink-0 text-slate-500 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>{addLabel}</span>
        </button>
      </div>

      {/* Curated Quick-Toggle Suggestions */}
      <div className="space-y-2">
        <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
          {suggestionsLabel}
        </p>
        <div className="flex flex-wrap gap-2">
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
                  "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150 disabled:opacity-40",
                  active
                    ? isBlue
                      ? "border-[#17468C]/30 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.12] dark:text-[#FAFAFA]"
                      : "border-slate-900/25 bg-[#F4F6F9] text-slate-900 dark:border-white/30 dark:bg-white/[0.12] dark:text-[#FAFAFA]"
                    : "border-slate-900/[0.08] bg-white text-slate-600 hover:border-slate-900/20 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:text-[#FAFAFA]",
                )}
              >
                {active ? (
                  <Check
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <Plus
                    className="size-3.5 shrink-0 text-slate-400 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
