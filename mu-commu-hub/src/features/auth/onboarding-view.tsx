"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  LoaderCircle,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { OPEN_TO_OPTIONS, updateProfileSchema } from "@/lib/validation";
import { userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { OpenToOption, UserProfile } from "@/types";
import { markUserOnboarded } from "./onboarding-storage";

const MAHIDOL_FACULTIES = [
  "Information and Communication Technology",
  "Mahidol University International College (MUIC)",
  "Engineering",
  "Science",
  "Liberal Arts",
  "College of Music",
  "Pharmacy",
  "Medical Technology",
  "Nursing",
  "Environment and Resource Studies",
  "Social Sciences and Humanities",
  "Physical Therapy",
  "Medicine Siriraj Hospital",
  "Medicine Ramathibodi Hospital",
  "Dentistry",
  "Veterinary Science",
  "Public Health",
] as const;

const PRESET_INTERESTS = [
  "Badminton",
  "Board Games",
  "Sketching",
  "Art & Drawing",
  "Gaming",
  "Film Photography",
  "Hackathons",
  "Web Development",
  "UI/UX Design",
  "Cafe Hopping",
  "Running",
  "Music & Acoustic",
  "Artificial Intelligence",
  "Startup & Business",
  "Volunteering",
  "Study Groups",
] as const;

const PRESET_SKILLS = [
  "TypeScript",
  "React",
  "Next.js",
  "Python",
  "Figma",
  "UI/UX Design",
  "Illustration",
  "Video Editing",
  "Public Speaking",
  "Pitching",
  "Data Analysis",
  "Project Management",
  "Photography",
  "Node.js",
  "Research",
  "Marketing",
] as const;

const CASUAL_OPEN_TO: ReadonlySet<OpenToOption> = new Set([
  "hangouts",
  "sports",
  "hobbies",
  "study_groups",
]);

function slugifyTag(tag: string): string {
  return tag
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function mergeUniqueCaseInsensitive(
  base: readonly string[],
  extra: readonly string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...base, ...extra]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function OnboardingWizard({ user }: { user: UserProfile }) {
  const router = useRouter();
  const { t, locale, toggleLocale } = useTranslation();
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const [step, setStep] = useState<1 | 2>(1);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [faculty, setFaculty] = useState(user.faculty);
  const [major, setMajor] = useState(user.major);
  const [year, setYear] = useState<number>(Math.min(6, Math.max(1, user.year)));
  const [openTo, setOpenTo] = useState<OpenToOption[]>([...user.openTo]);
  const [interests, setInterests] = useState<string[]>([...user.interests]);
  const [skills, setSkills] = useState<string[]>([...user.skills]);
  const [stepError, setStepError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const facultyOptions = MAHIDOL_FACULTIES.includes(
    user.faculty as (typeof MAHIDOL_FACULTIES)[number],
  )
    ? MAHIDOL_FACULTIES
    : [user.faculty, ...MAHIDOL_FACULTIES];

  const interestOptions = mergeUniqueCaseInsensitive(
    PRESET_INTERESTS,
    user.interests,
  );
  const skillOptions = mergeUniqueCaseInsensitive(PRESET_SKILLS, user.skills);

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

  const handleSkip = () => {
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
      setStepError(parsed.error.issues[0]?.message ?? t.onboarding.saveErrorToast);
      return;
    }

    setSaving(true);
    setStepError(null);
    try {
      const res = await userService.updateProfile(parsed.data);
      if (!res.success) {
        setStepError(res.error.message || t.onboarding.saveErrorToast);
        toast.error(res.error.message || t.onboarding.saveErrorToast);
        return;
      }

      await refreshCurrentUser();
      bumpDataRevision();
      markUserOnboarded(user.id);
      toast.success(t.onboarding.completedToast);
      router.push("/home");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="onboarding-page"
      className="min-h-dvh w-full overflow-x-clip bg-[#F6F8FB] px-4 py-6 sm:px-6 sm:py-10"
      style={{
        backgroundImage:
          "linear-gradient(to right, rgba(226,232,240,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,232,240,0.6) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    >
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-1"
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-blue text-base font-bold text-white">
              M<span className="text-brand-yellow">·</span>
            </span>
            <span className="text-base font-bold text-brand-blue">
              MU <span className="font-semibold text-ink">Connect</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="onboarding-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              data-testid="onboarding-skip-btn"
              onClick={handleSkip}
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-muted-ink transition-colors hover:bg-white hover:text-ink"
            >
              {t.onboarding.skipForNow}
            </button>
          </div>
        </header>

        {/* Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-blue">
            <span data-testid="onboarding-step-label">
              {step === 1 ? t.onboarding.stepLabel1 : t.onboarding.stepLabel2}
            </span>
            <span>{step === 1 ? "50%" : "100%"}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-brand-blue transition-all duration-300"
              style={{ width: step === 1 ? "50%" : "100%" }}
            />
          </div>
        </div>

        {/* Main Card */}
        <main className="rounded-card border border-border-subtle bg-surface-card p-6 shadow-xs sm:p-8">
          {step === 1 ? (
            <div data-testid="onboarding-step-1" className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink">
                  {t.onboarding.step1Title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
                  {t.onboarding.step1Subtitle}
                </p>
              </div>

              {/* Display Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-display-name"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.onboarding.displayNameLabel}
                </label>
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
                  className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink focus:border-brand-blue"
                />
              </div>

              {/* Faculty, Major, Year */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="space-y-1.5 sm:col-span-6">
                  <label
                    htmlFor="onboarding-faculty"
                    className="block text-sm font-semibold text-ink"
                  >
                    {t.onboarding.facultyLabel}
                  </label>
                  <select
                    id="onboarding-faculty"
                    data-testid="onboarding-faculty"
                    value={faculty}
                    onChange={(e) => setFaculty(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink focus:border-brand-blue"
                  >
                    {facultyOptions.map((fac) => (
                      <option key={fac} value={fac}>
                        {fac}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 sm:col-span-4">
                  <label
                    htmlFor="onboarding-major"
                    className="block text-sm font-semibold text-ink"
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
                    className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink focus:border-brand-blue"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="onboarding-year"
                    className="block text-sm font-semibold text-ink"
                  >
                    {t.onboarding.yearLabel}
                  </label>
                  <select
                    id="onboarding-year"
                    data-testid="onboarding-year"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-brand-blue"
                  >
                    {[1, 2, 3, 4, 5, 6].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dual-Mode Open To Selection */}
              <div className="space-y-2.5">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {t.onboarding.openToHeading}
                  </p>
                  <p className="text-xs text-muted-ink">
                    {t.onboarding.openToHint}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {OPEN_TO_OPTIONS.map((opt) => {
                    const selected = openTo.includes(opt);
                    const isCasual = CASUAL_OPEN_TO.has(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        data-testid={`onboarding-open-to-${opt}`}
                        aria-pressed={selected}
                        onClick={() => toggleOpenTo(opt)}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors",
                          selected
                            ? isCasual
                              ? "border-mode-casual-border bg-mode-casual-tint text-mode-casual-text"
                              : "border-mode-serious-border bg-mode-serious-tint text-mode-serious-text"
                            : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
                        )}
                      >
                        {isCasual ? (
                          <Sparkles className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Target className="size-3.5" aria-hidden="true" />
                        )}
                        <span>{t.connect.openToOptions[opt]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {stepError && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {stepError}
                </p>
              )}

              <div className="flex justify-end border-t border-border-subtle pt-5">
                <button
                  type="button"
                  data-testid="onboarding-next-btn"
                  onClick={handleNextStep}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-blue px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
                >
                  <span>{t.onboarding.nextStep}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div data-testid="onboarding-step-2" className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink">
                  {t.onboarding.step2Title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
                  {t.onboarding.step2Subtitle}
                </p>
              </div>

              {/* Interests Pill Group */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {t.onboarding.interestsHeading}
                  </p>
                  <span className="text-xs font-medium text-muted-ink">
                    {t.onboarding.interestsHint} ({interests.length})
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {interestOptions.map((tag) => {
                    const active = interests.some(
                      (i) => i.toLocaleLowerCase() === tag.toLocaleLowerCase(),
                    );
                    return (
                      <button
                        key={tag}
                        type="button"
                        data-testid={`onboarding-interest-${slugifyTag(tag)}`}
                        aria-pressed={active}
                        onClick={() => toggleInterest(tag)}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors",
                          active
                            ? "border-brand-gold/50 bg-brand-gold-tint text-brand-gold-text"
                            : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
                        )}
                      >
                        {active && <Check className="size-3.5" aria-hidden="true" />}
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Skills Pill Group */}
              <div className="space-y-2.5 border-t border-border-subtle pt-5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {t.onboarding.skillsHeading}
                  </p>
                  <span className="text-xs font-medium text-muted-ink">
                    {t.onboarding.skillsHint} ({skills.length})
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {skillOptions.map((tag) => {
                    const active = skills.some(
                      (s) => s.toLocaleLowerCase() === tag.toLocaleLowerCase(),
                    );
                    return (
                      <button
                        key={tag}
                        type="button"
                        data-testid={`onboarding-skill-${slugifyTag(tag)}`}
                        aria-pressed={active}
                        onClick={() => toggleSkill(tag)}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors",
                          active
                            ? "border-brand-blue/40 bg-brand-blue-tint text-brand-blue"
                            : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
                        )}
                      >
                        {active && <Check className="size-3.5" aria-hidden="true" />}
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {stepError && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {stepError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setStepError(null);
                    setStep(1);
                  }}
                  className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-card"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>{t.onboarding.back}</span>
                </button>

                <button
                  type="button"
                  data-testid="onboarding-finish-btn"
                  disabled={saving}
                  onClick={() => {
                    void handleFinish();
                  }}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-blue px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60"
                >
                  {saving ? (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRight className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {saving ? t.onboarding.saving : t.onboarding.finishCta}
                  </span>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export function OnboardingView() {
  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);

  if (!authInitialized || !currentUser) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <PageSkeleton />
      </div>
    );
  }

  return <OnboardingWizard key={currentUser.id} user={currentUser} />;
}
