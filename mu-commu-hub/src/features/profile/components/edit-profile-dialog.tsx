"use client";

import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import {
  AtSign,
  Award,
  BookOpen,
  Briefcase,
  Camera,
  Check,
  ChevronDown,
  Code2,
  Coffee,
  FlaskConical,
  Globe,
  Layers,
  LoaderCircle,
  MessageCircle,
  Palette,
  Trash2,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ACADEMIC_YEARS,
  CASUAL_VIBE_OPTIONS,
  MAHIDOL_FACULTIES,
  SERIOUS_VIBE_OPTIONS,
} from "@/features/auth/onboarding-constants";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import {
  deleteImage,
  isManagedMediaUri,
  uploadImage,
} from "@/lib/media/media-adapter";
import { cn } from "@/lib/utils";
import {
  updateProfileSchema,
  type UpdateProfileSchemaInput,
} from "@/lib/validation";
import type { TranslationDictionary } from "@/locales";
import { userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { OpenToOption, UserProfile } from "@/types";
import { TagChipInput } from "./tag-chip-input";

export interface EditProfileDialogProps {
  open: boolean;
  profile: UserProfile;
  onOpenChange: (open: boolean) => void;
  onSaved: (updated: UserProfile) => void;
}

const INTEREST_SUGGESTIONS = [
  "Badminton",
  "Board Games",
  "Sketching",
  "Film Photography",
  "Hackathons",
  "Web Development",
  "UI/UX Design",
  "Cafe Hopping",
  "Running",
  "Gaming",
  "Music",
] as const;

const SKILL_SUGGESTIONS = [
  "TypeScript",
  "React",
  "Next.js",
  "Python",
  "Figma",
  "UI/UX",
  "Pitching",
  "Marketing",
  "Video Editing",
  "Illustration",
  "Data Analysis",
  "C++",
] as const;

const EDIT_OPEN_TO_ICONS: Record<OpenToOption, LucideIcon> = {
  hangouts: Coffee,
  sports: Trophy,
  hobbies: Palette,
  study_groups: BookOpen,
  projects: Layers,
  competitions: Award,
  hackathons: Code2,
  research: FlaskConical,
};

type SectionKey = "identity" | "vibe" | "social";

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-[#D8E1EC] bg-[#F8FAFC]/60 text-sm text-slate-900 placeholder:text-slate-400 transition-colors hover:border-[#B6C5D8] focus:border-[#17468C] focus:bg-white dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:hover:border-white/25 dark:focus:border-white/40 dark:focus:bg-[#18181B] motion-reduce:transition-none";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function localizeFieldError(
  field:
    | "displayName"
    | "faculty"
    | "major"
    | "year"
    | "interests"
    | "socialUrl",
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.editProfile.errors;
  if (field === "displayName") return err.displayNameShort;
  if (field === "faculty") return err.facultyRequired;
  if (field === "major") return err.majorRequired;
  if (field === "year") return err.yearInvalid;
  if (field === "interests") return err.interestsRequired;
  if (field === "socialUrl") return err.invalidUrl;
  return rawMessage;
}

function EditProfileForm({
  profile,
  onClose,
  onSaved,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSaved: (updated: UserProfile) => void;
}) {
  const { t } = useTranslation();
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const yearButtonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const identityRef = useRef<HTMLElement | null>(null);
  const vibeRef = useRef<HTMLElement | null>(null);
  const socialRef = useRef<HTMLElement | null>(null);

  const [activeSection, setActiveSection] = useState<SectionKey>("identity");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [tempUploadedUri, setTempUploadedUri] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpdateProfileSchemaInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      displayName: profile.displayName,
      bio: profile.bio,
      faculty: profile.faculty,
      major: profile.major,
      year: Math.min(6, Math.max(1, profile.year)),
      avatarUrl: profile.avatarUrl ?? null,
      interests: [...profile.interests],
      skills: [...profile.skills],
      openTo: [...profile.openTo],
      socialLinks: {
        instagram: profile.socialLinks.instagram || undefined,
        line: profile.socialLinks.line || undefined,
        github: profile.socialLinks.github || undefined,
        linkedin: profile.socialLinks.linkedin || undefined,
        portfolio: profile.socialLinks.portfolio || undefined,
      },
    },
  });

  const watchedAvatarUrl = useWatch({ control, name: "avatarUrl" });
  const watchedDisplayName = useWatch({ control, name: "displayName" });
  const watchedBio = useWatch({ control, name: "bio" });
  const watchedYear = useWatch({ control, name: "year" });
  const watchedInterests = useWatch({ control, name: "interests" });
  const watchedSkills = useWatch({ control, name: "skills" });
  const watchedOpenTo = useWatch({ control, name: "openTo" });
  const watchedSocial = useWatch({ control, name: "socialLinks" });

  const resolvedAvatarSrc = useMediaUrl(watchedAvatarUrl ?? null);
  const bioLength = (watchedBio ?? "").length;

  const facultyOptions: readonly string[] = MAHIDOL_FACULTIES.includes(
    profile.faculty as (typeof MAHIDOL_FACULTIES)[number],
  )
    ? MAHIDOL_FACULTIES
    : [profile.faculty, ...MAHIDOL_FACULTIES];

  const handleJumpToSection = (section: SectionKey) => {
    setActiveSection(section);
    const refMap: Record<SectionKey, React.RefObject<HTMLElement | null>> = {
      identity: identityRef,
      vibe: vibeRef,
      social: socialRef,
    };
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    refMap[section].current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "start",
    });
  };

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const previousTemp = tempUploadedUri;
      const nextUri = await uploadImage(file, "avatars");
      setTempUploadedUri(nextUri);
      setValue("avatarUrl", nextUri, {
        shouldDirty: true,
        shouldValidate: true,
      });
      if (previousTemp && isManagedMediaUri(previousTemp)) {
        void deleteImage(previousTemp);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.editProfile.saveErrorToast,
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = () => {
    if (tempUploadedUri && isManagedMediaUri(tempUploadedUri)) {
      void deleteImage(tempUploadedUri);
      setTempUploadedUri(null);
    }
    setValue("avatarUrl", null, { shouldDirty: true, shouldValidate: true });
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
      setValue("year", ACADEMIC_YEARS[nextIndex], {
        shouldDirty: true,
        shouldValidate: true,
      });
      yearButtonRefs.current[nextIndex]?.focus();
    }
  };

  const handleToggleOpenTo = (option: OpenToOption) => {
    const current = watchedOpenTo ?? [];
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    setValue("openTo", next, { shouldDirty: true, shouldValidate: true });
  };

  const handleSocialChange = (
    key: "instagram" | "line" | "github" | "linkedin" | "portfolio",
    raw: string,
  ) => {
    const trimmed = raw.trim();
    setValue(
      `socialLinks.${key}`,
      trimmed.length > 0 ? trimmed : undefined,
      { shouldDirty: true, shouldValidate: true },
    );
  };

  const handleCancel = () => {
    if (tempUploadedUri && isManagedMediaUri(tempUploadedUri)) {
      void deleteImage(tempUploadedUri);
    }
    onClose();
  };

  const onSubmit = async (values: UpdateProfileSchemaInput) => {
    const normalizedSocialLinks = {
      ...(values.socialLinks?.instagram?.trim()
        ? { instagram: values.socialLinks.instagram.trim() }
        : {}),
      ...(values.socialLinks?.line?.trim()
        ? { line: values.socialLinks.line.trim() }
        : {}),
      ...(values.socialLinks?.github?.trim()
        ? { github: values.socialLinks.github.trim() }
        : {}),
      ...(values.socialLinks?.linkedin?.trim()
        ? { linkedin: values.socialLinks.linkedin.trim() }
        : {}),
      ...(values.socialLinks?.portfolio?.trim()
        ? { portfolio: values.socialLinks.portfolio.trim() }
        : {}),
    };

    const res = await userService.updateProfile({
      displayName: values.displayName,
      bio: values.bio,
      faculty: values.faculty,
      major: values.major,
      year: values.year,
      avatarUrl: values.avatarUrl ?? null,
      interests: values.interests,
      skills: values.skills,
      openTo: values.openTo,
      socialLinks: normalizedSocialLinks,
    });

    if (!res.success) {
      toast.error(res.error.message || t.editProfile.saveErrorToast);
      return;
    }

    if (
      profile.avatarUrl &&
      isManagedMediaUri(profile.avatarUrl) &&
      profile.avatarUrl !== res.data.avatarUrl
    ) {
      void deleteImage(profile.avatarUrl);
    }

    setTempUploadedUri(null);
    await refreshCurrentUser();
    bumpDataRevision();
    onSaved(res.data);
    onClose();
    toast.success(t.editProfile.savedToast);
  };

  const quickJumpItems: readonly { id: SectionKey; label: string }[] = [
    { id: "identity", label: t.editProfile.sectionIdentity },
    { id: "vibe", label: t.editProfile.sectionVibe },
    { id: "social", label: t.editProfile.sectionSocial },
  ];

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      {/* Sticky Header + Quick-Jump Section Pills */}
      <DialogHeader className="shrink-0 gap-0 border-b border-[#E5EBF2] bg-white px-5 pt-5 pb-3.5 pr-14 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <DialogTitle className="text-lg font-bold tracking-tight text-slate-900 dark:text-zinc-50">
          {t.editProfile.modalTitle}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          {t.editProfile.modalDescription}
        </DialogDescription>

        <nav
          aria-label={t.editProfile.modalTitle}
          data-testid="edit-profile-quick-jump"
          className="mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {quickJumpItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`edit-jump-${item.id}`}
                aria-current={active ? "true" : undefined}
                onClick={() => handleJumpToSection(item.id)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[#17468C] text-white dark:bg-white dark:text-zinc-950"
                    : "bg-[#F4F6F9] text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222227] dark:hover:text-white",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </DialogHeader>

      {/* Scrollable 3-Card Section Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
        {/* ================================================================
            SECTION CARD 1: Profile Photo, Identity & Aligned Academic Grid
           ================================================================ */}
        <section
          ref={identityRef}
          data-testid="edit-section-identity"
          className="scroll-mt-4 space-y-5 rounded-[16px] border border-[#E5EBF2] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216]"
        >
          <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-zinc-50">
            {t.editProfile.sectionIdentity}
          </h3>

          {/* Tactile Avatar Card Row */}
          <div className="flex flex-wrap items-center gap-4 rounded-[10px] border border-[#E5EBF2] bg-[#F8FAFC]/70 p-3.5 dark:border-white/[0.08] dark:bg-[#18181B]">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              data-testid="edit-profile-avatar-input"
              onChange={(e) => {
                void handleAvatarFileChange(e);
              }}
              className="sr-only"
            />

            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              aria-label={t.editProfile.changeAvatar}
              className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17468C] dark:focus-visible:outline-white"
            >
              <Avatar className="size-20 ring-4 ring-slate-100 dark:ring-white/[0.10]">
                {resolvedAvatarSrc && (
                  <AvatarImage
                    src={resolvedAvatarSrc}
                    alt={watchedDisplayName || profile.displayName}
                    data-testid="edit-profile-avatar-preview"
                  />
                )}
                <AvatarFallback className="bg-[#EAF1FC] text-lg font-bold text-[#17468C] dark:bg-[#111114] dark:text-zinc-200">
                  {getInitials(watchedDisplayName || profile.displayName)}
                </AvatarFallback>
              </Avatar>
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
              >
                {uploadingAvatar ? (
                  <LoaderCircle className="size-5 animate-spin" />
                ) : (
                  <Camera className="size-5" />
                )}
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {t.editProfile.avatarLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {t.editProfile.avatarHint}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#17468C]/40 hover:bg-[#EAF1FC]/50 hover:text-[#17468C] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#121216] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white"
                >
                  {uploadingAvatar ? (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Camera className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {uploadingAvatar
                      ? t.editProfile.uploadingAvatar
                      : t.editProfile.changeAvatar}
                  </span>
                </button>

                {watchedAvatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>{t.editProfile.removeAvatar}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="edit-profile-display-name"
              className="block text-sm leading-5 font-semibold text-slate-900 dark:text-zinc-100"
            >
              {t.editProfile.displayNameLabel}
            </label>
            <input
              id="edit-profile-display-name"
              type="text"
              maxLength={60}
              data-testid="edit-profile-display-name"
              {...register("displayName")}
              className={cn(INPUT_CLASS, "px-3.5")}
            />
            {errors.displayName && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {localizeFieldError(
                  "displayName",
                  errors.displayName.message,
                  t,
                )}
              </p>
            )}
          </div>

          {/* Bio with Amber-Warning Live Counter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-profile-bio"
                className="text-sm leading-5 font-semibold text-slate-900 dark:text-zinc-100"
              >
                {t.editProfile.bioLabel}
              </label>
              <span
                className={cn(
                  "text-xs font-medium tabular-nums",
                  bioLength >= 360
                    ? "font-semibold text-amber-700 dark:text-amber-300"
                    : "text-slate-500 dark:text-zinc-400",
                )}
              >
                {bioLength} / 400
              </span>
            </div>
            <textarea
              id="edit-profile-bio"
              rows={3}
              maxLength={400}
              data-testid="edit-profile-bio"
              placeholder={t.editProfile.bioPlaceholder}
              {...register("bio")}
              className="w-full rounded-[8px] border border-[#D8E1EC] bg-[#F8FAFC]/60 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors hover:border-[#B6C5D8] focus:border-[#17468C] focus:bg-white dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:hover:border-white/25 dark:focus:border-white/40 dark:focus:bg-[#18181B]"
            />
          </div>

          {/* Row 1 (Zero-Misalignment 2-Column Grid): Faculty & Major */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-profile-faculty"
                className="block text-sm leading-5 font-semibold text-slate-900 dark:text-zinc-100"
              >
                {t.editProfile.facultyLabel}
              </label>
              <div className="relative">
                <select
                  id="edit-profile-faculty"
                  data-testid="edit-profile-faculty"
                  {...register("faculty")}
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
                  className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
                  aria-hidden="true"
                />
              </div>
              {errors.faculty && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {localizeFieldError("faculty", errors.faculty.message, t)}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-profile-major"
                className="block text-sm leading-5 font-semibold text-slate-900 dark:text-zinc-100"
              >
                {t.editProfile.majorLabel}
              </label>
              <input
                id="edit-profile-major"
                type="text"
                maxLength={120}
                data-testid="edit-profile-major"
                {...register("major")}
                className={cn(INPUT_CLASS, "px-3.5")}
              />
              {errors.major && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {localizeFieldError("major", errors.major.message, t)}
                </p>
              )}
            </div>
          </div>

          {/* Row 2 (Full Width): Academic Year 1-Click Segmented Pills */}
          <div className="space-y-2">
            <span
              id="edit-profile-year-label"
              className="block text-sm leading-5 font-semibold text-slate-900 dark:text-zinc-100"
            >
              {t.editProfile.yearLabel}
            </span>
            <div
              role="radiogroup"
              aria-labelledby="edit-profile-year-label"
              data-testid="edit-profile-year-group"
              className="grid grid-cols-3 gap-2 sm:grid-cols-6"
            >
              {ACADEMIC_YEARS.map((yr, idx) => {
                const selected = watchedYear === yr;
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
                    data-testid={`edit-profile-year-${yr}`}
                    onClick={() =>
                      setValue("year", yr, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    onKeyDown={(e) => handleYearKeyDown(e, idx)}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center gap-1 rounded-[8px] border px-2 text-xs font-semibold tabular-nums transition-all sm:text-sm motion-reduce:transition-none",
                      selected
                        ? "border-[#17468C] bg-[#17468C] text-white shadow-xs ring-2 ring-[#17468C]/20 dark:border-white dark:bg-white dark:text-zinc-950 dark:ring-white/20"
                        : "border-[#E5EBF2] bg-white text-slate-800 hover:border-[#17468C]/40 hover:bg-[#EAF1FC]/60 hover:text-[#17468C] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white",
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
            {errors.year && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {localizeFieldError("year", errors.year.message, t)}
              </p>
            )}
          </div>
        </section>

        {/* ================================================================
            SECTION CARD 2: Interactive Interests, Skills & Dual-Mode Open To
           ================================================================ */}
        <section
          ref={vibeRef}
          data-testid="edit-section-vibe"
          className="scroll-mt-4 space-y-6 rounded-[16px] border border-[#E5EBF2] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216]"
        >
          <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-zinc-50">
            {t.editProfile.sectionVibe}
          </h3>

          {/* Interactive Interests Chip Editor (Warm Gold) */}
          <TagChipInput
            id="edit-profile-interests"
            testIdPrefix="edit-profile-interests"
            label={t.editProfile.interestsLabel}
            helperText={t.editProfile.interestsHint}
            placeholder={t.editProfile.interestsAddPlaceholder}
            addLabel={t.editProfile.addTag}
            removeAriaPrefix={t.editProfile.removeTagAria}
            suggestionsLabel={t.editProfile.suggestionsLabel}
            selectedCountLabel={t.editProfile.selectedCount}
            minCountLabel={t.editProfile.minCount}
            value={watchedInterests ?? []}
            suggestions={INTEREST_SUGGESTIONS}
            maxItems={15}
            minRequired={1}
            tone="gold"
            error={localizeFieldError(
              "interests",
              errors.interests?.message,
              t,
            )}
            onChange={(next) =>
              setValue("interests", next, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          />

          {/* Interactive Skills Chip Editor (Mahidol Blue) */}
          <div className="border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08]">
            <TagChipInput
              id="edit-profile-skills"
              testIdPrefix="edit-profile-skills"
              label={t.editProfile.skillsLabel}
              placeholder={t.editProfile.skillsAddPlaceholder}
              addLabel={t.editProfile.addTag}
              removeAriaPrefix={t.editProfile.removeTagAria}
              suggestionsLabel={t.editProfile.suggestionsLabel}
              selectedCountLabel={t.editProfile.selectedCount}
              value={watchedSkills ?? []}
              suggestions={SKILL_SUGGESTIONS}
              maxItems={20}
              tone="blue"
              onChange={(next) =>
                setValue("skills", next, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            />
          </div>

          {/* Dual-Mode Grouped Open To Picker */}
          <div className="space-y-4 border-t border-[#E5EBF2] pt-5 dark:border-white/[0.08]">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {t.editProfile.openToLabel}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {t.editProfile.openToHint}
              </p>
            </div>

            {/* Casual & Fun (Teal #0D9488) */}
            <div
              data-testid="edit-open-to-casual"
              className="space-y-2"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
                />
                <span className="text-xs font-semibold text-[#115E59] dark:text-emerald-300">
                  {t.onboarding.vibeGroupCasual}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {CASUAL_VIBE_OPTIONS.map((opt) => {
                  const selected = (watchedOpenTo ?? []).includes(opt);
                  const Icon = EDIT_OPEN_TO_ICONS[opt];
                  return (
                    <button
                      key={opt}
                      type="button"
                      data-testid={`edit-profile-open-to-${opt}`}
                      aria-pressed={selected}
                      onClick={() => handleToggleOpenTo(opt)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transition-none",
                        selected
                          ? "border-[#0D9488] bg-[#CCFBF1]/75 text-[#115E59] shadow-2xs dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "border-[#E2E8F0] bg-white text-slate-700 hover:border-[#0D9488]/50 hover:bg-[#CCFBF1]/25 hover:text-[#115E59] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white",
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.connect.openToOptions[opt]}</span>
                      {selected && (
                        <Check
                          className="size-3.5 shrink-0 stroke-[2.5] text-[#0D9488] dark:text-emerald-300"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Teams & Projects (Indigo #4338CA in light, Monochrome White/Zinc in dark) */}
            <div
              data-testid="edit-open-to-serious"
              className="space-y-2"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-[#4338CA] dark:bg-zinc-300"
                />
                <span className="text-xs font-semibold text-[#312E81] dark:text-zinc-200">
                  {t.onboarding.vibeGroupSerious}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {SERIOUS_VIBE_OPTIONS.map((opt) => {
                  const selected = (watchedOpenTo ?? []).includes(opt);
                  const Icon = EDIT_OPEN_TO_ICONS[opt];
                  return (
                    <button
                      key={opt}
                      type="button"
                      data-testid={`edit-profile-open-to-${opt}`}
                      aria-pressed={selected}
                      onClick={() => handleToggleOpenTo(opt)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all motion-reduce:transition-none",
                        selected
                          ? "border-[#4338CA] bg-[#E0E7FF]/80 text-[#312E81] shadow-2xs dark:border-white/35 dark:bg-white/[0.12] dark:text-white"
                          : "border-[#E2E8F0] bg-white text-slate-700 hover:border-[#4338CA]/50 hover:bg-[#E0E7FF]/30 hover:text-[#312E81] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#222227] dark:hover:text-white",
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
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
        </section>

        {/* ================================================================
            SECTION CARD 3: Guided Social Links With Platform Icons
           ================================================================ */}
        <section
          ref={socialRef}
          data-testid="edit-section-social"
          className="scroll-mt-4 space-y-4 rounded-[16px] border border-[#E5EBF2] bg-white p-5 dark:border-white/[0.08] dark:bg-[#121216]"
        >
          <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-zinc-50">
            {t.editProfile.socialLinksLabel}
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Instagram */}
            <div className="space-y-1.5">
              <label
                htmlFor="social-instagram"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.editProfile.instagramLabel}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-[6px] bg-slate-100 text-slate-500 dark:bg-[#121216] dark:text-zinc-400"
                >
                  <AtSign className="size-3.5" />
                </span>
                <input
                  id="social-instagram"
                  type="text"
                  value={watchedSocial?.instagram ?? ""}
                  onChange={(e) =>
                    handleSocialChange("instagram", e.target.value)
                  }
                  placeholder="@username"
                  className={cn(INPUT_CLASS, "pr-3.5 pl-11")}
                />
              </div>
            </div>

            {/* LINE ID */}
            <div className="space-y-1.5">
              <label
                htmlFor="social-line"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.editProfile.lineLabel}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-[6px] bg-slate-100 text-slate-500 dark:bg-[#121216] dark:text-zinc-400"
                >
                  <MessageCircle className="size-3.5" />
                </span>
                <input
                  id="social-line"
                  type="text"
                  value={watchedSocial?.line ?? ""}
                  onChange={(e) => handleSocialChange("line", e.target.value)}
                  placeholder="line_id"
                  className={cn(INPUT_CLASS, "pr-3.5 pl-11")}
                />
              </div>
            </div>

            {/* GitHub */}
            <div className="space-y-1.5">
              <label
                htmlFor="social-github"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.editProfile.githubLabel}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-[6px] bg-slate-100 text-slate-500 dark:bg-[#121216] dark:text-zinc-400"
                >
                  <Code2 className="size-3.5" />
                </span>
                <input
                  id="social-github"
                  type="text"
                  value={watchedSocial?.github ?? ""}
                  onChange={(e) => handleSocialChange("github", e.target.value)}
                  placeholder="username"
                  className={cn(INPUT_CLASS, "pr-3.5 pl-11")}
                />
              </div>
            </div>

            {/* LinkedIn URL */}
            <div className="space-y-1.5">
              <label
                htmlFor="social-linkedin"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.editProfile.linkedinLabel}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-[6px] bg-slate-100 text-slate-500 dark:bg-[#121216] dark:text-zinc-400"
                >
                  <Briefcase className="size-3.5" />
                </span>
                <input
                  id="social-linkedin"
                  type="url"
                  value={watchedSocial?.linkedin ?? ""}
                  onChange={(e) =>
                    handleSocialChange("linkedin", e.target.value)
                  }
                  placeholder="https://linkedin.com/in/..."
                  className={cn(INPUT_CLASS, "pr-3.5 pl-11")}
                />
              </div>
              {errors.socialLinks?.linkedin && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {localizeFieldError(
                    "socialUrl",
                    errors.socialLinks.linkedin.message,
                    t,
                  )}
                </p>
              )}
            </div>

            {/* Portfolio URL (Full Width) */}
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="social-portfolio"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                {t.editProfile.portfolioLabel}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-[6px] bg-slate-100 text-slate-500 dark:bg-[#121216] dark:text-zinc-400"
                >
                  <Globe className="size-3.5" />
                </span>
                <input
                  id="social-portfolio"
                  type="url"
                  value={watchedSocial?.portfolio ?? ""}
                  onChange={(e) =>
                    handleSocialChange("portfolio", e.target.value)
                  }
                  placeholder="https://your-portfolio.example.com"
                  className={cn(INPUT_CLASS, "pr-3.5 pl-11")}
                />
              </div>
              {errors.socialLinks?.portfolio && (
                <p role="alert" className="text-xs font-semibold text-destructive">
                  {localizeFieldError(
                    "socialUrl",
                    errors.socialLinks.portfolio.message,
                    t,
                  )}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Sticky Smart Footer */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E5EBF2] bg-white px-5 py-4 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <div
          data-testid="edit-profile-dirty-status"
          className="inline-flex items-center gap-2 text-xs font-medium"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full",
              isDirty ? "bg-amber-500" : "bg-slate-300 dark:bg-zinc-600",
            )}
          />
          <span
            className={
              isDirty
                ? "text-amber-700 dark:text-amber-300"
                : "text-slate-500 dark:text-zinc-400"
            }
          >
            {isDirty ? t.editProfile.unsavedChanges : t.editProfile.upToDate}
          </span>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-[#D8E1EC] bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222227]"
          >
            {t.editProfile.cancel}
          </button>
          <button
            type="submit"
            data-testid="edit-profile-submit"
            disabled={isSubmitting || uploadingAvatar}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[8px] bg-[#17468C] px-6 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-[#0F3672] disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 sm:flex-none"
          >
            {isSubmitting && (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            )}
            <span>
              {isSubmitting ? t.editProfile.saving : t.editProfile.save}
            </span>
          </button>
        </div>
      </footer>
    </form>
  );
}

export function EditProfileDialog({
  open,
  profile,
  onOpenChange,
  onSaved,
}: EditProfileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="edit-profile-dialog"
        className="flex max-h-[90svh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-[20px] border border-[#E5EBF2] bg-[#F8FAFC] p-0 dark:border-white/[0.10] dark:bg-[#09090B] sm:max-w-2xl"
      >
        {open && (
          <EditProfileForm
            key={`${profile.id}-${profile.updatedAt}`}
            profile={profile}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
