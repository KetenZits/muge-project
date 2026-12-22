"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Globe,
  LoaderCircle,
  Plus,
  RotateCcw,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { useTranslation } from "@/hooks/use-translation";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { updateProfileSchema } from "@/lib/validation";
import { adminService, userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { OpenToOption, UserProfile } from "@/types";
import { CampusCardPreview } from "./components/campus-card-preview";
import { OnboardingStepper } from "./components/onboarding-stepper";
import {
  ACADEMIC_YEARS,
  CASUAL_VIBE_OPTIONS,
  MAHIDOL_FACULTIES,
  OPEN_TO_ICONS,
  PRESET_INTERESTS,
  PRESET_SKILLS,
  SERIOUS_VIBE_OPTIONS,
  mergeUniqueCaseInsensitive,
  slugifyTag,
} from "./onboarding-constants";
import { markUserOnboarded } from "./onboarding-storage";

const INPUT_CLASS =
  "h-12 w-full rounded-[10px] border border-[#D8E1EC] bg-[#F8FAFC]/60 text-sm text-ink transition-colors hover:border-[#B6C5D8] focus:border-brand-blue focus:bg-white dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/20 dark:focus:border-white/35 dark:focus:bg-[#1F1F24] motion-reduce:transition-none";

function OnboardingWizard({ user }: { user: UserProfile }) {
  const router = useRouter();
  const { t, locale, toggleLocale } = useTranslation();
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [step, setStep] = useState<1 | 2>(1);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [faculty, setFaculty] = useState(user.faculty || MAHIDOL_FACULTIES[0]);
  const [major, setMajor] = useState(user.major);
  const [year, setYear] = useState<number>(Math.min(6, Math.max(1, user.year)));
  const [openTo, setOpenTo] = useState<OpenToOption[]>([...user.openTo]);
  const [interests, setInterests] = useState<string[]>([...user.interests]);
  const [skills, setSkills] = useState<string[]>([...user.skills]);
  const [customInterests, setCustomInterests] = useState<string[]>([]);
  const [customSkills, setCustomSkills] = useState<string[]>([]);
  const [customInterestDraft, setCustomInterestDraft] = useState("");
  const [customSkillDraft, setCustomSkillDraft] = useState("");
  const [stepError, setStepError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const yearButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const facultyOptions =
    !user.faculty ||
    MAHIDOL_FACULTIES.includes(
      user.faculty as (typeof MAHIDOL_FACULTIES)[number],
    )
      ? MAHIDOL_FACULTIES
      : [user.faculty, ...MAHIDOL_FACULTIES];

  const interestOptions = mergeUniqueCaseInsensitive(PRESET_INTERESTS, [
    ...user.interests,
    ...customInterests,
  ]);
  const skillOptions = mergeUniqueCaseInsensitive(PRESET_SKILLS, [
    ...user.skills,
    ...customSkills,
  ]);

  const interestsMet = interests.length >= 2;
  const skillsMet = skills.length >= 1;

  const toggleOpenTo = (opt: OpenToOption) => {
    setOpenTo((prev) =>
      prev.includes(opt) ? prev.filter((item) => item !== opt) : [...prev, opt],
    );
  };

  const toggleInterest = (tag: string) => {
    setStepError(null);
    setInterests((prev) => {
      const exists = prev.some(
        (i) => i.toLocaleLowerCase() === tag.toLocaleLowerCase(),
      );
      if (exists) {
        return prev.filter(
          (i) => i.toLocaleLowerCase() !== tag.toLocaleLowerCase(),
        );
      }
      if (prev.length >= 15) return prev;
      return [...prev, tag];
    });
  };

  const toggleSkill = (tag: string) => {
    setStepError(null);
    setSkills((prev) => {
      const exists = prev.some(
        (s) => s.toLocaleLowerCase() === tag.toLocaleLowerCase(),
      );
      if (exists) {
        return prev.filter(
          (s) => s.toLocaleLowerCase() !== tag.toLocaleLowerCase(),
        );
      }
      if (prev.length >= 20) return prev;
      return [...prev, tag];
    });
  };

  const handleAddCustomInterest = () => {
    const cleaned = customInterestDraft.trim().slice(0, 40);
    if (!cleaned) return;
    setStepError(null);
    const existingOption = interestOptions.find(
      (opt) => opt.toLocaleLowerCase() === cleaned.toLocaleLowerCase(),
    );
    const tagToSelect = existingOption ?? cleaned;
    if (!existingOption) {
      setCustomInterests((prev) => [...prev, cleaned]);
    }
    setInterests((prev) => {
      const alreadySelected = prev.some(
        (i) => i.toLocaleLowerCase() === tagToSelect.toLocaleLowerCase(),
      );
      if (alreadySelected || prev.length >= 15) return prev;
      return [...prev, tagToSelect];
    });
    setCustomInterestDraft("");
  };

  const handleAddCustomSkill = () => {
    const cleaned = customSkillDraft.trim().slice(0, 40);
    if (!cleaned) return;
    setStepError(null);
    const existingOption = skillOptions.find(
      (opt) => opt.toLocaleLowerCase() === cleaned.toLocaleLowerCase(),
    );
    const tagToSelect = existingOption ?? cleaned;
    if (!existingOption) {
      setCustomSkills((prev) => [...prev, cleaned]);
    }
    setSkills((prev) => {
      const alreadySelected = prev.some(
        (s) => s.toLocaleLowerCase() === tagToSelect.toLocaleLowerCase(),
      );
      if (alreadySelected || prev.length >= 20) return prev;
      return [...prev, tagToSelect];
    });
    setCustomSkillDraft("");
  };

  const handleYearKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIndex = (index + 1) % ACADEMIC_YEARS.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIndex = (index - 1 + ACADEMIC_YEARS.length) % ACADEMIC_YEARS.length;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      setYear(ACADEMIC_YEARS[nextIndex]);
      yearButtonRefs.current[nextIndex]?.focus();
    }
  };

  const handleSkip = async () => {
    if (saving) return;
    if (isSupabaseMode()) {
      setSaving(true);
      try {
        await userService.updateProfile({ onboarded: true });
        await refreshCurrentUser();
        bumpDataRevision();
      } catch {
        // Proceed to /home even if best-effort skip persistence fails
      } finally {
        setSaving(false);
      }
    }
    markUserOnboarded(user.id);
    router.push("/home");
  };

  const handleNextStep = () => {
    if (displayName.trim().length < 2) {
      setStepError(t.onboarding.validationDisplayName);
      return;
    }
    if (major.trim().length < 2) {
      setStepError(t.onboarding.validationMajor);
      return;
    }
    setStepError(null);
    setStep(2);
  };

  const handleSelectStep = (target: 1 | 2) => {
    if (target === step) return;
    if (target === 1) {
      setStepError(null);
      setStep(1);
      return;
    }
    handleNextStep();
  };

  const handleFinish = async () => {
    if (interests.length < 2) {
      setStepError(t.onboarding.validationInterests);
      return;
    }
    if (skills.length < 1) {
      setStepError(t.onboarding.validationSkills);
      return;
    }

    const payload = {
      displayName: displayName.trim(),
      bio: user.bio,
      faculty,
      major: major.trim(),
      year,
      avatarUrl: user.avatarUrl ?? null,
      interests,
      skills,
      openTo,
      socialLinks: user.socialLinks,
      preferredLocale: locale,
    };

    const parsed = updateProfileSchema.safeParse(payload);
    if (!parsed.success) {
      setStepError(
        parsed.error.issues[0]?.message ?? t.onboarding.saveErrorToast,
      );
      return;
    }

    setSaving(true);
    setStepError(null);
    try {
      const res = await userService.updateProfile({
        ...parsed.data,
        onboarded: true,
      });
      if (!res.success) {
        setStepError(res.error.message || t.onboarding.saveErrorToast);
        toast.error(res.error.message || t.onboarding.saveErrorToast);
        return;
      }

      await refreshCurrentUser();
      bumpDataRevision();
      markUserOnboarded(user.id);
      if (!isSupabaseMode()) {
        void adminService
          .recordLog({
            category: "auth",
            action: "auth.onboarding.complete",
            severity: "info",
            actorId: user.id,
            actorName: parsed.data.displayName,
            actorFaculty: parsed.data.faculty,
            targetType: "user",
            targetId: user.id,
            targetLabel: parsed.data.displayName,
            metadata: {
              interestsCount: interests.length,
              skillsCount: skills.length,
              openToCount: openTo.length,
            },
          })
          .catch(() => {});
      }
      toast.success(t.onboarding.completedToast);
      router.push("/home");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="onboarding-page"
      className="min-h-dvh w-full overflow-x-clip bg-canvas px-4 py-5 sm:px-6 sm:py-8"
      style={{
        backgroundImage:
          "linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    >
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-7">
        {/* Top Navigation Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <Link
            href="/"
            aria-label="MU Connect"
            className="inline-flex min-h-11 shrink-0 items-center rounded-xl pr-1"
          >
            <BrandLogo
              size="md"
              showWordmark={false}
              className="min-[420px]:hidden"
            />
            <BrandLogo size="md" className="hidden min-[420px]:inline-flex" />
          </Link>

          {/* Desktop Centered 2-Step Interactive Stepper */}
          <OnboardingStepper
            step={step}
            onSelectStep={handleSelectStep}
            className="hidden md:block"
          />

          {/* Right Controls: Theme Toggle + TH/EN Pill Toggle + Skip for now */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ThemeToggle
              variant="icon"
              data-testid="onboarding-theme-toggle"
              className="min-h-10 min-w-10 size-10 rounded-full border-[#D8E1EC] dark:border-white/[0.09] sm:min-h-11 sm:min-w-11 sm:size-11"
            />

            <button
              type="button"
              data-testid="onboarding-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#D8E1EC] bg-white px-2.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.09] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white sm:min-h-11 sm:px-3.5 motion-reduce:transition-none"
            >
              <Globe className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              data-testid="onboarding-skip-btn"
              disabled={saving}
              onClick={() => {
                void handleSkip();
              }}
              className="inline-flex min-h-10 items-center whitespace-nowrap rounded-xl px-2 text-xs font-semibold text-muted-ink transition-colors hover:bg-white hover:text-ink disabled:opacity-60 dark:hover:bg-white/[0.06] sm:min-h-11 sm:px-3 motion-reduce:transition-none"
            >
              {t.onboarding.skipForNow}
            </button>
          </div>
        </header>

        {/* Mobile Stepper Strip (< 768px) */}
        <div className="rounded-[20px] border border-[#E5EBF2] bg-white/95 px-2 py-1 shadow-2xs dark:border-white/[0.08] dark:bg-[#111114]/95 md:hidden">
          <OnboardingStepper step={step} onSelectStep={handleSelectStep} />
        </div>

        {/* Balanced Desktop 2-Column Split Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Left / Primary Form Card */}
          <main className="rounded-[24px] border border-[#E5EBF2] bg-white p-6 shadow-[0_12px_40px_-16px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:p-8 lg:col-span-8">
            {step === 1 ? (
              <div data-testid="onboarding-step-1" className="space-y-6">
                <div>
                  <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[26px]">
                    {t.onboarding.step1Title}
                  </h1>
                  <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-muted-ink">
                    {t.onboarding.step1Subtitle}
                  </p>
                </div>

                {/* Row 1 (Full Width): Display Name */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <label
                      htmlFor="onboarding-display-name"
                      className="text-sm leading-5 font-semibold text-ink"
                    >
                      {t.onboarding.displayNameLabel}
                    </label>
                    <span className="text-xs text-muted-ink">
                      {t.onboarding.displayNameHelper}
                    </span>
                  </div>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
                      aria-hidden="true"
                    />
                    <input
                      id="onboarding-display-name"
                      type="text"
                      maxLength={60}
                      data-testid="onboarding-display-name"
                      value={displayName}
                      onChange={(e) => {
                        setStepError(null);
                        setDisplayName(e.target.value);
                      }}
                      className={cn(INPUT_CLASS, "pr-3.5 pl-10")}
                    />
                  </div>
                </div>

                {/* Row 2 (Clean 2-Column Grid): Faculty & Major — 0px Vertical Misalignment */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="onboarding-faculty"
                      className="block text-sm leading-5 font-semibold text-ink"
                    >
                      {t.onboarding.facultyLabel}
                    </label>
                    <div className="relative">
                      <select
                        id="onboarding-faculty"
                        data-testid="onboarding-faculty"
                        value={faculty}
                        onChange={(e) => setFaculty(e.target.value)}
                        className={cn(
                          INPUT_CLASS,
                          "appearance-none truncate pr-10 pl-3.5",
                        )}
                      >
                        {facultyOptions.map((fac) => (
                          <option key={fac} value={fac}>
                            {fac}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-ink"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="onboarding-major"
                      className="block text-sm leading-5 font-semibold text-ink"
                    >
                      {t.onboarding.majorLabel}
                    </label>
                    <input
                      id="onboarding-major"
                      type="text"
                      maxLength={120}
                      data-testid="onboarding-major"
                      value={major}
                      onChange={(e) => {
                        setStepError(null);
                        setMajor(e.target.value);
                      }}
                      className={cn(INPUT_CLASS, "px-3.5")}
                    />
                  </div>
                </div>

                {/* Row 3 (Full Width): Academic Year Tactile 1-Click Segmented Pills */}
                <div className="space-y-2">
                  <span
                    id="onboarding-year-label"
                    className="block text-sm leading-5 font-semibold text-ink"
                  >
                    {t.onboarding.yearLabel}
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="onboarding-year-label"
                    data-testid="onboarding-year-group"
                    className="grid grid-cols-3 gap-2 sm:grid-cols-6"
                  >
                    {ACADEMIC_YEARS.map((yr, idx) => {
                      const selected = year === yr;
                      return (
                        <button
                          key={yr}
                          ref={(el) => {
                            yearButtonRefs.current[idx] = el;
                          }}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          tabIndex={selected ? 0 : -1}
                          data-testid={`onboarding-year-${yr}`}
                          onClick={() => setYear(yr)}
                          onKeyDown={(e) => handleYearKeyDown(e, idx)}
                          className={cn(
                            "inline-flex min-h-11 items-center justify-center gap-1 rounded-[10px] border px-2 text-sm font-semibold tabular-nums transition-all motion-reduce:transition-none",
                            selected
                              ? "border-brand-blue bg-brand-blue text-white shadow-xs ring-2 ring-brand-blue/20 dark:border-white dark:bg-white dark:text-zinc-950 dark:ring-white/20"
                              : "border-[#E5EBF2] bg-white text-ink hover:border-brand-blue/40 hover:bg-brand-blue-tint/60 hover:text-brand-blue dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white",
                          )}
                        >
                          {selected && (
                            <Check
                              className="size-3.5 shrink-0 stroke-[2.5]"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {t.onboarding.yearPillPrefix} {yr}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dual-Mode Grouped Vibe Picker With Unique Icons */}
                <div className="space-y-4 border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08]">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {t.onboarding.openToHeading}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-ink">
                      {t.onboarding.openToHint}
                    </p>
                  </div>

                  {/* Group A — Casual & Fun */}
                  <div
                    data-testid="onboarding-vibe-group-casual"
                    className="space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
                      />
                      <span className="text-xs font-semibold text-[#115E59] dark:text-zinc-300">
                        {t.onboarding.vibeGroupCasual}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {CASUAL_VIBE_OPTIONS.map((opt) => {
                        const selected = openTo.includes(opt);
                        const Icon = OPEN_TO_ICONS[opt];
                        return (
                          <button
                            key={opt}
                            type="button"
                            data-testid={`onboarding-open-to-${opt}`}
                            aria-pressed={selected}
                            onClick={() => toggleOpenTo(opt)}
                            className={cn(
                              "inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transform-none motion-reduce:transition-none",
                              selected
                                ? "-translate-y-px border-[#0D9488] bg-[#CCFBF1]/70 text-[#115E59] shadow-2xs dark:border-white/35 dark:bg-white/[0.12] dark:text-white"
                                : "border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0D9488]/50 hover:bg-[#CCFBF1]/25 hover:text-[#115E59] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white",
                            )}
                          >
                            <Icon
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{t.connect.openToOptions[opt]}</span>
                            {selected && (
                              <Check
                                className="size-3.5 shrink-0 stroke-[2.5] text-[#0D9488] dark:text-emerald-400"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Group B — Teams & Projects */}
                  <div
                    data-testid="onboarding-vibe-group-serious"
                    className="space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-[#4338CA] dark:bg-zinc-200"
                      />
                      <span className="text-xs font-semibold text-[#312E81] dark:text-zinc-300">
                        {t.onboarding.vibeGroupSerious}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {SERIOUS_VIBE_OPTIONS.map((opt) => {
                        const selected = openTo.includes(opt);
                        const Icon = OPEN_TO_ICONS[opt];
                        return (
                          <button
                            key={opt}
                            type="button"
                            data-testid={`onboarding-open-to-${opt}`}
                            aria-pressed={selected}
                            onClick={() => toggleOpenTo(opt)}
                            className={cn(
                              "inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transform-none motion-reduce:transition-none",
                              selected
                                ? "-translate-y-px border-[#4338CA] bg-[#E0E7FF]/75 text-[#312E81] shadow-2xs dark:border-white/35 dark:bg-white/[0.12] dark:text-white"
                                : "border-[#E2E8F0] bg-white text-[#334155] hover:border-[#4338CA]/50 hover:bg-[#E0E7FF]/30 hover:text-[#312E81] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white",
                            )}
                          >
                            <Icon
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{t.connect.openToOptions[opt]}</span>
                            {selected && (
                              <Check
                                className="size-3.5 shrink-0 stroke-[2.5] text-[#4338CA] dark:text-white"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {stepError && (
                  <p
                    role="alert"
                    className="rounded-[10px] border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs font-semibold text-destructive"
                  >
                    {stepError}
                  </p>
                )}

                {/* Balanced Step 1 Card Footer */}
                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-muted-ink">
                    <span className="font-semibold tabular-nums text-ink">
                      {openTo.length}
                    </span>{" "}
                    {t.onboarding.vibesSelectedSuffix}
                    <span className="mx-1.5 text-slate-300 dark:text-zinc-700">·</span>
                    <span>{t.onboarding.editableAnytime}</span>
                  </p>

                  <button
                    type="button"
                    data-testid="onboarding-next-btn"
                    onClick={handleNextStep}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-brand-blue px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-blue-hover dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 motion-reduce:transition-none"
                  >
                    <span>{t.onboarding.nextStep}</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div data-testid="onboarding-step-2" className="space-y-6">
                <div>
                  <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink sm:text-[26px]">
                    {t.onboarding.step2Title}
                  </h1>
                  <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-muted-ink">
                    {t.onboarding.step2Subtitle}
                  </p>
                </div>

                {/* Interests Section */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {t.onboarding.interestsHeading}
                    </p>
                    <span
                      data-testid="onboarding-interests-counter"
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors motion-reduce:transition-none",
                        interestsMet
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : "border-[#E5EBF2] bg-[#F8FAFC] text-muted-ink dark:border-white/[0.08] dark:bg-[#18181B]",
                      )}
                    >
                      {interestsMet && (
                        <Check
                          className="size-3.5 shrink-0 stroke-[2.5] text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {interests.length} {t.onboarding.selectedWord} ·{" "}
                        {t.onboarding.minWord} 2
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {interestOptions.map((tag) => {
                      const active = interests.some(
                        (i) =>
                          i.toLocaleLowerCase() === tag.toLocaleLowerCase(),
                      );
                      return (
                        <button
                          key={tag}
                          type="button"
                          data-testid={`onboarding-interest-${slugifyTag(tag)}`}
                          aria-pressed={active}
                          onClick={() => toggleInterest(tag)}
                          className={cn(
                            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transform-none motion-reduce:transition-none",
                            active
                              ? "-translate-y-px border-[#A5812D]/60 bg-[#FBF3DA] text-[#735714] ring-1 ring-[#FAC334]/45 dark:border-white/35 dark:bg-white dark:text-zinc-950 dark:ring-white/20"
                              : "border-[#E2E8F0] bg-white text-[#334155] hover:border-[#A5812D]/45 hover:bg-[#FBF3DA]/40 hover:text-[#735714] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white",
                          )}
                        >
                          {active && (
                            <Check
                              className="size-3.5 shrink-0 stroke-[2.5]"
                              aria-hidden="true"
                            />
                          )}
                          <span>{tag}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Optional Quick Custom Interest Input */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={40}
                      data-testid="onboarding-custom-interest-input"
                      aria-label={t.onboarding.customInterestPlaceholder}
                      placeholder={t.onboarding.customInterestPlaceholder}
                      value={customInterestDraft}
                      onChange={(e) => setCustomInterestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCustomInterest();
                        }
                      }}
                      className="h-11 min-w-0 flex-1 rounded-[10px] border border-[#D8E1EC] bg-[#F8FAFC]/60 px-3.5 text-xs text-ink transition-colors hover:border-[#B6C5D8] focus:border-brand-blue focus:bg-white dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/20 dark:focus:border-white/35 dark:focus:bg-[#1F1F24] sm:text-sm motion-reduce:transition-none"
                    />
                    <button
                      type="button"
                      data-testid="onboarding-custom-interest-add"
                      disabled={
                        !customInterestDraft.trim() || interests.length >= 15
                      }
                      onClick={handleAddCustomInterest}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[10px] border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue disabled:opacity-45 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white motion-reduce:transition-none"
                    >
                      <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.onboarding.addCustomTag}</span>
                    </button>
                  </div>
                </div>

                {/* Skills Section */}
                <div className="space-y-3 border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {t.onboarding.skillsHeading}
                    </p>
                    <span
                      data-testid="onboarding-skills-counter"
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors motion-reduce:transition-none",
                        skillsMet
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : "border-[#E5EBF2] bg-[#F8FAFC] text-muted-ink dark:border-white/[0.08] dark:bg-[#18181B]",
                      )}
                    >
                      {skillsMet && (
                        <Check
                          className="size-3.5 shrink-0 stroke-[2.5] text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {skills.length} {t.onboarding.selectedWord} ·{" "}
                        {t.onboarding.minWord} 1
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {skillOptions.map((tag) => {
                      const active = skills.some(
                        (s) =>
                          s.toLocaleLowerCase() === tag.toLocaleLowerCase(),
                      );
                      return (
                        <button
                          key={tag}
                          type="button"
                          data-testid={`onboarding-skill-${slugifyTag(tag)}`}
                          aria-pressed={active}
                          onClick={() => toggleSkill(tag)}
                          className={cn(
                            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transform-none motion-reduce:transition-none",
                            active
                              ? "-translate-y-px border-brand-blue/50 bg-brand-blue-tint text-brand-blue ring-1 ring-brand-blue/15 dark:border-white/35 dark:bg-white dark:text-zinc-950 dark:ring-white/20"
                              : "border-[#E2E8F0] bg-white text-[#334155] hover:border-brand-blue/40 hover:bg-brand-blue-tint/40 hover:text-brand-blue dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-[#222227] dark:hover:text-white",
                          )}
                        >
                          {active && (
                            <Check
                              className="size-3.5 shrink-0 stroke-[2.5]"
                              aria-hidden="true"
                            />
                          )}
                          <span>{tag}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Optional Quick Custom Skill Input */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={40}
                      data-testid="onboarding-custom-skill-input"
                      aria-label={t.onboarding.customSkillPlaceholder}
                      placeholder={t.onboarding.customSkillPlaceholder}
                      value={customSkillDraft}
                      onChange={(e) => setCustomSkillDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCustomSkill();
                        }
                      }}
                      className="h-11 min-w-0 flex-1 rounded-[10px] border border-[#D8E1EC] bg-[#F8FAFC]/60 px-3.5 text-xs text-ink transition-colors hover:border-[#B6C5D8] focus:border-brand-blue focus:bg-white dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/20 dark:focus:border-white/35 dark:focus:bg-[#1F1F24] sm:text-sm motion-reduce:transition-none"
                    />
                    <button
                      type="button"
                      data-testid="onboarding-custom-skill-add"
                      disabled={
                        !customSkillDraft.trim() || skills.length >= 20
                      }
                      onClick={handleAddCustomSkill}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[10px] border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue disabled:opacity-45 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white motion-reduce:transition-none"
                    >
                      <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.onboarding.addCustomTag}</span>
                    </button>
                  </div>
                </div>

                {stepError && (
                  <p
                    role="alert"
                    className="rounded-[10px] border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs font-semibold text-destructive"
                  >
                    {stepError}
                  </p>
                )}

                {/* Balanced Step 2 Card Footer */}
                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    data-testid="onboarding-back-btn"
                    onClick={() => {
                      setStepError(null);
                      setStep(1);
                    }}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] border border-[#D8E1EC] bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-[#F8FAFC] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227] motion-reduce:transition-none"
                  >
                    <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                    <span>{t.onboarding.back}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="onboarding-finish-btn"
                    disabled={saving}
                    onClick={() => {
                      void handleFinish();
                    }}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-brand-blue px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 motion-reduce:transition-none"
                  >
                    <span>
                      {saving ? t.onboarding.saving : t.onboarding.finishCta}
                    </span>
                    {saving ? (
                      <LoaderCircle
                        className="size-4 shrink-0 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <ArrowRight
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
              </div>
            )}
          </main>

          {/* Right Sticky Live Campus Card Preview (Desktop >= 1024px) */}
          <CampusCardPreview
            user={user}
            step={step}
            displayName={displayName}
            faculty={faculty}
            major={major}
            year={year}
            openTo={openTo}
            interests={interests}
            skills={skills}
          />
        </div>
      </div>
    </div>
  );
}

export function OnboardingView() {
  const router = useRouter();
  const { t } = useTranslation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const authError = useAuthStore((s) => s.error);
  const initialize = useAuthStore((s) => s.initialize);

  const shouldRedirectToLogin =
    authInitialized && !currentUser && !authError && isSupabaseMode();

  useEffect(() => {
    if (shouldRedirectToLogin) {
      router.replace("/login?next=%2Fonboarding");
    }
  }, [router, shouldRedirectToLogin]);

  if (!authInitialized || shouldRedirectToLogin) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <PageSkeleton />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12">
        <div
          role="alert"
          className="w-full max-w-md space-y-4 rounded-[16px] border border-slate-900/[0.08] bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none"
        >
          <AlertCircle
            className="mx-auto size-7 text-destructive"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h1 className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
              {t.login.initErrorTitle}
            </h1>
            {authError && (
              <p className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
                {authError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                void initialize();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0F3672] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              <RotateCcw className="size-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{t.login.retryInit}</span>
            </button>
            <Link
              href="/login"
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
            >
              <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{t.login.backToSignIn}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <OnboardingWizard key={currentUser.id} user={currentUser} />;
}
