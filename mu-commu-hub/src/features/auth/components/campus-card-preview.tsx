"use client";

import { CheckCircle2, GraduationCap } from "lucide-react";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import type { OpenToOption, UserProfile } from "@/types";
import {
  CASUAL_OPEN_TO_SET,
  OPEN_TO_ICONS,
  getInitials,
} from "../onboarding-constants";

export interface CampusCardPreviewProps {
  user: UserProfile;
  step: 1 | 2;
  displayName: string;
  faculty: string;
  major: string;
  year: number;
  openTo: readonly OpenToOption[];
  interests: readonly string[];
  skills: readonly string[];
}

/**
 * Sticky desktop Live Campus Card Preview showing cross-faculty peers' view
 * of the student's profile card updating in real time during onboarding.
 */
export function CampusCardPreview({
  user,
  step,
  displayName,
  faculty,
  major,
  year,
  openTo,
  interests,
  skills,
}: CampusCardPreviewProps) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(user.avatarUrl);

  const trimmedName = displayName.trim();
  const trimmedMajor = major.trim();
  const visibleName = trimmedName || t.onboarding.previewNamePlaceholder;
  const visibleMajor = trimmedMajor || t.onboarding.previewMajorPlaceholder;
  const initials = getInitials(trimmedName || user.displayName);

  const isReady =
    trimmedName.length >= 2 &&
    trimmedMajor.length >= 2 &&
    interests.length >= 2 &&
    skills.length >= 1;

  const visibleInterests = interests.slice(0, 6);
  const extraInterests = Math.max(0, interests.length - visibleInterests.length);
  const visibleSkills = skills.slice(0, 5);
  const extraSkills = Math.max(0, skills.length - visibleSkills.length);

  return (
    <aside
      aria-label={t.onboarding.previewTitle}
      data-testid="onboarding-live-preview"
      className="sticky top-8 hidden lg:col-span-4 lg:block"
    >
      <div className="overflow-hidden rounded-[24px] border border-[#E5EBF2] bg-white shadow-[0_12px_40px_-16px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none">
        {/* Campus Top Band */}
        <div className="bg-gradient-to-br from-[#17468C] via-[#1C51A1] to-[#0F3672] px-5 pt-4 pb-10 text-white dark:border-b dark:border-white/[0.06] dark:from-[#1B1B20] dark:via-[#151519] dark:to-[#0F0F12]">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-[#FAC334] dark:bg-white"
            />
            <p className="text-xs font-semibold tracking-tight text-white">
              {t.onboarding.previewTitle}
            </p>
          </div>
          <p className="mt-0.5 text-[11px] text-blue-100/90 dark:text-zinc-400">
            {t.onboarding.previewSubtitle}
          </p>
        </div>

        {/* Profile Identity Body */}
        <div className="relative z-10 px-5 pb-5">
          {/* Overlapping Avatar on Band Edge + Full-Width Name Below */}
          <div className="-mt-7">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc}
                alt={visibleName}
                className="size-14 rounded-[12px] border border-white/40 bg-white object-cover ring-4 ring-white shadow-sm dark:border-white/[0.10] dark:bg-[#111114] dark:ring-[#111114]"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-[12px] bg-gradient-to-br from-[#17468C] to-[#0F3672] text-base font-bold tracking-tight text-white ring-4 ring-white shadow-sm dark:from-white dark:to-zinc-200 dark:text-zinc-950 dark:ring-[#111114]"
              >
                {initials}
              </div>
            )}

            <div className="mt-2.5 min-w-0">
              <p
                data-testid="preview-display-name"
                className={cn(
                  "truncate text-base leading-snug font-bold tracking-tight",
                  trimmedName ? "text-ink" : "text-muted-ink",
                )}
              >
                {visibleName}
              </p>
              <p className="truncate text-xs font-medium text-muted-ink">
                @{user.username}
              </p>
            </div>
          </div>

          {/* Faculty · Major · Year Metadata Pill */}
          <div
            data-testid="preview-academic-meta"
            className="mt-3.5 flex items-start gap-2 rounded-[10px] border border-[#E5EBF2] bg-[#F8FAFC] px-3 py-2.5 text-xs leading-relaxed text-ink dark:border-white/[0.08] dark:bg-[#18181B]"
          >
            <GraduationCap
              className="mt-0.5 size-4 shrink-0 text-brand-blue dark:text-zinc-300"
              aria-hidden="true"
            />
            <p className="min-w-0 font-medium text-ink">
              <span>{faculty}</span>
              <span className="mx-1.5 text-slate-400 dark:text-zinc-600">·</span>
              <span className={trimmedMajor ? "text-ink" : "text-muted-ink"}>
                {visibleMajor}
              </span>
              <span className="mx-1.5 text-slate-400 dark:text-zinc-600">·</span>
              <span className="font-semibold tabular-nums text-brand-blue dark:text-[#FAFAFA]">
                {t.onboarding.yearPillPrefix} {year}
              </span>
            </p>
          </div>

          {/* Dual-Mode Campus Vibes */}
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-muted-ink">
              {t.onboarding.previewVibesLabel}
            </p>
            <div
              data-testid="preview-open-to"
              className="flex flex-wrap gap-1.5"
            >
              {openTo.length === 0 ? (
                <p className="text-xs text-muted-ink/85">
                  {t.onboarding.previewNoVibes}
                </p>
              ) : (
                openTo.map((opt) => {
                  const isCasual = CASUAL_OPEN_TO_SET.has(opt);
                  const Icon = OPEN_TO_ICONS[opt];
                  return (
                    <span
                      key={opt}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                        isCasual
                          ? "border-[#99F6E4] bg-[#CCFBF1]/70 text-[#115E59] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200"
                          : "border-[#C7D2FE] bg-[#E0E7FF]/75 text-[#312E81] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-zinc-100",
                      )}
                    >
                      <Icon className="size-3 shrink-0" aria-hidden="true" />
                      <span>{t.connect.openToOptions[opt]}</span>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Interests & Skills Preview (Prominent on Step 2, Live Throughout) */}
          <div
            className={cn(
              "mt-4 space-y-3 border-t border-[#E5EBF2] pt-4 transition-opacity dark:border-white/[0.08] motion-reduce:transition-none",
              step === 2 ? "opacity-100" : "opacity-85",
            )}
          >
            {/* Interests */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-ink">
                  {t.onboarding.previewInterestsLabel}
                </span>
                <span className="tabular-nums text-[11px] font-semibold text-muted-ink">
                  {interests.length}
                </span>
              </div>
              <div
                data-testid="preview-interests"
                className="flex flex-wrap gap-1.5"
              >
                {visibleInterests.length === 0 ? (
                  <p className="text-xs text-muted-ink/80">
                    {t.onboarding.previewNoInterests}
                  </p>
                ) : (
                  <>
                    {visibleInterests.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded-full border border-[#A5812D]/30 bg-[#FBF3DA] px-2.5 py-0.5 text-[11px] font-semibold text-[#735714] dark:border-white/[0.09] dark:bg-[#18181B] dark:text-zinc-300"
                      >
                        {tag}
                      </span>
                    ))}
                    {extraInterests > 0 && (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-ink dark:bg-[#18181B]">
                        +{extraInterests}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Skills */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-ink">
                  {t.onboarding.previewSkillsLabel}
                </span>
                <span className="tabular-nums text-[11px] font-semibold text-muted-ink">
                  {skills.length}
                </span>
              </div>
              <div
                data-testid="preview-skills"
                className="flex flex-wrap gap-1.5"
              >
                {visibleSkills.length === 0 ? (
                  <p className="text-xs text-muted-ink/80">
                    {t.onboarding.previewNoSkills}
                  </p>
                ) : (
                  <>
                    {visibleSkills.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded-full border border-brand-blue/20 bg-brand-blue-tint px-2.5 py-0.5 text-[11px] font-semibold text-brand-blue dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-zinc-100"
                      >
                        {tag}
                      </span>
                    ))}
                    {extraSkills > 0 && (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-ink dark:bg-[#18181B]">
                        +{extraSkills}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Live Completion Footer Cue */}
        <div
          data-testid="preview-status-footer"
          className={cn(
            "flex items-center gap-2 border-t border-[#E5EBF2] px-5 py-3 text-xs font-medium dark:border-white/[0.08]",
            isReady
              ? "bg-emerald-50/75 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "bg-[#F8FAFC] text-muted-ink dark:bg-[#16161B]",
          )}
        >
          {isReady ? (
            <CheckCircle2
              className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-brand-blue dark:bg-white"
            />
          )}
          <span>
            {isReady
              ? t.onboarding.previewReady
              : t.onboarding.previewInProgress}
          </span>
        </div>
      </div>

      {!isSupabaseMode() && (
        <p className="mt-3 px-1 text-center text-xs text-muted-ink">
          {t.onboarding.demoLocalNote}
        </p>
      )}
    </aside>
  );
}
