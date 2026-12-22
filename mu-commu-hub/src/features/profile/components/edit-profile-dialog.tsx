"use client";

import { useEffect, useRef, useState } from "react";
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
  "h-11 w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/20 dark:focus:border-white/35 dark:focus:bg-[#18181B] motion-reduce:transition-none";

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
  const tempUploadedUriRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  // Clean up any unsaved uploaded avatar on X / Escape / backdrop / route dismiss
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const pending = tempUploadedUriRef.current;
      if (pending && isManagedMediaUri(pending)) {
        void deleteImage(pending);
      }
      tempUploadedUriRef.current = null;
    };
  }, []);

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
      const previousTemp = tempUploadedUriRef.current;
      const nextUri = await uploadImage(file, "avatars");
      if (!isMountedRef.current) {
        if (isManagedMediaUri(nextUri)) {
          void deleteImage(nextUri);
        }
        return;
      }
      tempUploadedUriRef.current = nextUri;
      setValue("avatarUrl", nextUri, {
        shouldDirty: true,
        shouldValidate: true,
      });
      if (previousTemp && isManagedMediaUri(previousTemp)) {
        void deleteImage(previousTemp);
      }
    } catch (err) {
      if (isMountedRef.current) {
        toast.error(
          err instanceof Error ? err.message : t.editProfile.saveErrorToast,
        );
      }
    } finally {
      if (isMountedRef.current) {
        setUploadingAvatar(false);
      }
    }
  };

  const handleRemoveAvatar = () => {
    const pending = tempUploadedUriRef.current;
    if (pending && isManagedMediaUri(pending)) {
      void deleteImage(pending);
      tempUploadedUriRef.current = null;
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
    const pending = tempUploadedUriRef.current;
    if (pending && isManagedMediaUri(pending)) {
      void deleteImage(pending);
      tempUploadedUriRef.current = null;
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

    tempUploadedUriRef.current = null;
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
      {/* Sticky Header + Quick-Jump Section Tabs */}
      <DialogHeader className="shrink-0 gap-0 border-b border-slate-900/[0.08] bg-white px-5 pt-5 pb-4 pr-14 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <DialogTitle className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
          {t.editProfile.modalTitle}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm font-normal text-slate-500 dark:text-[#85858B]">
          {t.editProfile.modalDescription}
        </DialogDescription>

        <nav
          aria-label={t.editProfile.modalTitle}
          data-testid="edit-profile-quick-jump"
          className="mt-3 flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  "inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[8px] px-3 text-xs font-medium transition-colors duration-150",
                  active
                    ? "bg-[#17468C] text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
                    : "bg-[#F4F6F9] text-slate-600 hover:bg-[#E9EEF5] hover:text-slate-900 dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </DialogHeader>

      {/* Scrollable 3-Card Section Body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        {/* SECTION CARD 1: Profile Photo, Identity & Aligned Academic Grid */}
        <section
          ref={identityRef}
          data-testid="edit-section-identity"
          className="scroll-mt-4 space-y-5 rounded-[12px] border border-slate-900/[0.08] bg-white p-5 dark:border-white/[0.08] dark:bg-[#111114]"
        >
          <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.editProfile.sectionIdentity}
          </h3>

          {/* Avatar Row */}
          <div className="flex flex-wrap items-center gap-4 rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9]/60 p-4 dark:border-white/[0.08] dark:bg-[#18181B]">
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
              <Avatar className="size-20 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.12]">
                {resolvedAvatarSrc && (
                  <AvatarImage
                    src={resolvedAvatarSrc}
                    alt={watchedDisplayName || profile.displayName}
                    data-testid="edit-profile-avatar-preview"
                  />
                )}
                <AvatarFallback className="bg-[#EEF3FA] text-lg font-medium text-[#17468C] dark:bg-[#111114] dark:text-zinc-200">
                  {getInitials(watchedDisplayName || profile.displayName)}
                </AvatarFallback>
              </Avatar>
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100"
              >
                {uploadingAvatar ? (
                  <LoaderCircle
                    className="size-5 animate-spin"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Camera className="size-5" strokeWidth={1.5} />
                )}
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                  {t.editProfile.avatarLabel}
                </p>
                <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  {t.editProfile.avatarHint}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-slate-900/[0.10] bg-white px-3 text-xs font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] disabled:opacity-60 dark:border-white/[0.10] dark:bg-[#111114] dark:text-zinc-200 dark:hover:bg-[#222226]"
                >
                  {uploadingAvatar ? (
                    <LoaderCircle
                      className="size-4 animate-spin"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  ) : (
                    <Camera
                      className="size-4 text-slate-500 dark:text-[#85858B]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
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
                    className="inline-flex h-10 items-center gap-1.5 rounded-[8px] px-3 text-xs font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/12"
                  >
                    <Trash2
                      className="size-3.5"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{t.editProfile.removeAvatar}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-2">
            <label
              htmlFor="edit-profile-display-name"
              className="block text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.editProfile.displayNameLabel}
            </label>
            <input
              id="edit-profile-display-name"
              type="text"
              maxLength={60}
              data-testid="edit-profile-display-name"
              {...register("displayName")}
              className={cn(INPUT_CLASS, "px-3")}
            />
            {errors.displayName && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeFieldError(
                  "displayName",
                  errors.displayName.message,
                  t,
                )}
              </p>
            )}
          </div>

          {/* Bio with Live Counter */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-profile-bio"
                className="text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
              >
                {t.editProfile.bioLabel}
              </label>
              <span
                className={cn(
                  "text-xs font-normal tabular-nums",
                  bioLength >= 360
                    ? "font-medium text-amber-700 dark:text-amber-300"
                    : "text-slate-500 dark:text-[#85858B]",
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
              className="w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/20 dark:focus:border-white/35"
            />
          </div>

          {/* Row 1 (Zero-Misalignment 2-Column Grid): Faculty & Major */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="edit-profile-faculty"
                className="block text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                    "appearance-none truncate pr-10 pl-3",
                  )}
                >
                  {facultyOptions.map((fac) => (
                    <option key={fac} value={fac}>
                      {fac}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>
              {errors.faculty && (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {localizeFieldError("faculty", errors.faculty.message, t)}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="edit-profile-major"
                className="block text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
              >
                {t.editProfile.majorLabel}
              </label>
              <input
                id="edit-profile-major"
                type="text"
                maxLength={120}
                data-testid="edit-profile-major"
                {...register("major")}
                className={cn(INPUT_CLASS, "px-3")}
              />
              {errors.major && (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {localizeFieldError("major", errors.major.message, t)}
                </p>
              )}
            </div>
          </div>

          {/* Row 2 (Full Width): Academic Year Segmented Controls */}
          <div className="space-y-2">
            <span
              id="edit-profile-year-label"
              className="block text-sm leading-5 font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                      "inline-flex h-11 items-center justify-center gap-1 rounded-[8px] border px-2 text-xs font-medium tabular-nums transition-colors duration-150 sm:text-sm motion-reduce:transition-none",
                      selected
                        ? "border-[#17468C] bg-[#17468C] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]"
                        : "border-slate-900/[0.10] bg-white text-slate-800 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]",
                    )}
                  >
                    {selected && (
                      <Check
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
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
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeFieldError("year", errors.year.message, t)}
              </p>
            )}
          </div>
        </section>

        {/* SECTION CARD 2: Interactive Interests, Skills & Dual-Mode Open To */}
        <section
          ref={vibeRef}
          data-testid="edit-section-vibe"
          className="scroll-mt-4 space-y-5 rounded-[12px] border border-slate-900/[0.08] bg-white p-5 dark:border-white/[0.08] dark:bg-[#111114]"
        >
          <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.editProfile.sectionVibe}
          </h3>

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

          <div className="border-t border-slate-900/[0.08] pt-5 dark:border-white/[0.08]">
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
          <div className="space-y-4 border-t border-slate-900/[0.08] pt-5 dark:border-white/[0.08]">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                {t.editProfile.openToLabel}
              </p>
              <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.editProfile.openToHint}
              </p>
            </div>

            {/* Casual & Fun */}
            <div data-testid="edit-open-to-casual" className="space-y-2">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
                />
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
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
                        "inline-flex h-10 items-center gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none",
                        selected
                          ? "border-[#0D9488]/45 bg-[#0D9488]/[0.08] text-[#115E59] dark:border-emerald-400/40 dark:bg-emerald-500/12 dark:text-emerald-300"
                          : "border-slate-900/[0.10] bg-white text-slate-700 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]",
                      )}
                    >
                      <Icon
                        className="size-3.5 shrink-0 opacity-75"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.connect.openToOptions[opt]}</span>
                      {selected && (
                        <Check
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Teams & Projects */}
            <div data-testid="edit-open-to-serious" className="space-y-2">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#17468C] dark:bg-zinc-400"
                />
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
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
                        "inline-flex h-10 items-center gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none",
                        selected
                          ? "border-[#17468C]/40 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.12] dark:text-[#FAFAFA]"
                          : "border-slate-900/[0.10] bg-white text-slate-700 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]",
                      )}
                    >
                      <Icon
                        className="size-3.5 shrink-0 opacity-75"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t.connect.openToOptions[opt]}</span>
                      {selected && (
                        <Check
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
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

        {/* SECTION CARD 3: Guided Social Links */}
        <section
          ref={socialRef}
          data-testid="edit-section-social"
          className="scroll-mt-4 space-y-4 rounded-[12px] border border-slate-900/[0.08] bg-white p-5 dark:border-white/[0.08] dark:bg-[#111114]"
        >
          <h3 className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.editProfile.socialLinksLabel}
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Instagram */}
            <div className="space-y-2">
              <label
                htmlFor="social-instagram"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-300"
              >
                {t.editProfile.instagramLabel}
              </label>
              <div className="relative">
                <AtSign
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="social-instagram"
                  type="text"
                  value={watchedSocial?.instagram ?? ""}
                  onChange={(e) =>
                    handleSocialChange("instagram", e.target.value)
                  }
                  placeholder="@username"
                  className={cn(INPUT_CLASS, "pr-3 pl-9")}
                />
              </div>
            </div>

            {/* LINE ID */}
            <div className="space-y-2">
              <label
                htmlFor="social-line"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-300"
              >
                {t.editProfile.lineLabel}
              </label>
              <div className="relative">
                <MessageCircle
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="social-line"
                  type="text"
                  value={watchedSocial?.line ?? ""}
                  onChange={(e) => handleSocialChange("line", e.target.value)}
                  placeholder="line_id"
                  className={cn(INPUT_CLASS, "pr-3 pl-9")}
                />
              </div>
            </div>

            {/* GitHub */}
            <div className="space-y-2">
              <label
                htmlFor="social-github"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-300"
              >
                {t.editProfile.githubLabel}
              </label>
              <div className="relative">
                <Code2
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="social-github"
                  type="text"
                  value={watchedSocial?.github ?? ""}
                  onChange={(e) => handleSocialChange("github", e.target.value)}
                  placeholder="username"
                  className={cn(INPUT_CLASS, "pr-3 pl-9")}
                />
              </div>
            </div>

            {/* LinkedIn URL */}
            <div className="space-y-2">
              <label
                htmlFor="social-linkedin"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-300"
              >
                {t.editProfile.linkedinLabel}
              </label>
              <div className="relative">
                <Briefcase
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="social-linkedin"
                  type="url"
                  value={watchedSocial?.linkedin ?? ""}
                  onChange={(e) =>
                    handleSocialChange("linkedin", e.target.value)
                  }
                  placeholder="https://linkedin.com/in/..."
                  className={cn(INPUT_CLASS, "pr-3 pl-9")}
                />
              </div>
              {errors.socialLinks?.linkedin && (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {localizeFieldError(
                    "socialUrl",
                    errors.socialLinks.linkedin.message,
                    t,
                  )}
                </p>
              )}
            </div>

            {/* Portfolio URL (Full Width) */}
            <div className="space-y-2 sm:col-span-2">
              <label
                htmlFor="social-portfolio"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-300"
              >
                {t.editProfile.portfolioLabel}
              </label>
              <div className="relative">
                <Globe
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="social-portfolio"
                  type="url"
                  value={watchedSocial?.portfolio ?? ""}
                  onChange={(e) =>
                    handleSocialChange("portfolio", e.target.value)
                  }
                  placeholder="https://your-portfolio.example.com"
                  className={cn(INPUT_CLASS, "pr-3 pl-9")}
                />
              </div>
              {errors.socialLinks?.portfolio && (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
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

      {/* Sticky Footer */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-900/[0.08] bg-white px-5 py-4 dark:border-white/[0.08] dark:bg-[#111114] sm:px-6">
        <div
          data-testid="edit-profile-dirty-status"
          className="inline-flex items-center gap-2 text-xs font-normal"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              isDirty ? "bg-amber-500" : "bg-slate-300 dark:bg-zinc-600",
            )}
          />
          <span
            className={
              isDirty
                ? "text-amber-700 dark:text-amber-300"
                : "text-slate-500 dark:text-[#85858B]"
            }
          >
            {isDirty ? t.editProfile.unsavedChanges : t.editProfile.upToDate}
          </span>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex h-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
          >
            {t.editProfile.cancel}
          </button>
          <button
            type="submit"
            data-testid="edit-profile-submit"
            disabled={isSubmitting || uploadingAvatar}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 sm:flex-none"
          >
            {isSubmitting && (
              <LoaderCircle
                className="size-4 animate-spin"
                strokeWidth={1.5}
                aria-hidden="true"
              />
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
        className="flex max-h-[90svh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-[#F6F8FB] p-0 shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:border-white/[0.10] dark:bg-[#09090B] dark:shadow-none sm:max-w-2xl"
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
