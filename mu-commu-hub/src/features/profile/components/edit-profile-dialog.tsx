"use client";

import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { Camera, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import {
  deleteImageBlob,
  isBlobDbUri,
  saveImageBlob,
} from "@/lib/db/media-store";
import { cn } from "@/lib/utils";
import {
  OPEN_TO_OPTIONS,
  updateProfileSchema,
  type UpdateProfileSchemaInput,
} from "@/lib/validation";
import type { TranslationDictionary } from "@/locales";
import { userService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { OpenToOption, UserProfile } from "@/types";

export interface EditProfileDialogProps {
  open: boolean;
  profile: UserProfile;
  onOpenChange: (open: boolean) => void;
  onSaved: (updated: UserProfile) => void;
}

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

const QUICK_INTEREST_SUGGESTIONS = [
  "Badminton",
  "Board Games",
  "Sketching",
  "Film Photography",
  "Hackathons",
  "Web Development",
  "UI/UX Design",
  "Cafe Hopping",
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function parseCommaList(raw: string, maxItems: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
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

  const [interestsText, setInterestsText] = useState(
    profile.interests.join(", "),
  );
  const [skillsText, setSkillsText] = useState(profile.skills.join(", "));
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [tempUploadedUri, setTempUploadedUri] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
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
  const watchedInterests = useWatch({ control, name: "interests" });
  const watchedOpenTo = useWatch({ control, name: "openTo" });
  const watchedSocial = useWatch({ control, name: "socialLinks" });

  const resolvedAvatarSrc = useMediaUrl(watchedAvatarUrl ?? null);

  const facultyOptions: readonly string[] = MAHIDOL_FACULTIES.includes(
    profile.faculty as (typeof MAHIDOL_FACULTIES)[number],
  )
    ? MAHIDOL_FACULTIES
    : [profile.faculty, ...MAHIDOL_FACULTIES];

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const previousTemp = tempUploadedUri;
      const nextUri = await saveImageBlob(file);
      setTempUploadedUri(nextUri);
      setValue("avatarUrl", nextUri, {
        shouldDirty: true,
        shouldValidate: true,
      });
      if (previousTemp && isBlobDbUri(previousTemp)) {
        void deleteImageBlob(previousTemp);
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
    if (tempUploadedUri && isBlobDbUri(tempUploadedUri)) {
      void deleteImageBlob(tempUploadedUri);
      setTempUploadedUri(null);
    }
    setValue("avatarUrl", null, { shouldDirty: true, shouldValidate: true });
  };

  const handleToggleOpenTo = (option: OpenToOption) => {
    const current = watchedOpenTo ?? [];
    const next = current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option];
    setValue("openTo", next, { shouldDirty: true, shouldValidate: true });
  };

  const handleToggleQuickInterest = (interest: string) => {
    const current = parseCommaList(interestsText, 15);
    const exists = current.some(
      (item) => item.toLocaleLowerCase() === interest.toLocaleLowerCase(),
    );
    const next = exists
      ? current.filter(
          (item) => item.toLocaleLowerCase() !== interest.toLocaleLowerCase(),
        )
      : [...current, interest].slice(0, 15);
    setInterestsText(next.join(", "));
    setValue("interests", next, { shouldDirty: true, shouldValidate: true });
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
    if (tempUploadedUri && isBlobDbUri(tempUploadedUri)) {
      void deleteImageBlob(tempUploadedUri);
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

    // Clean up replaced local blob avatar if any
    if (
      profile.avatarUrl &&
      isBlobDbUri(profile.avatarUrl) &&
      profile.avatarUrl !== res.data.avatarUrl
    ) {
      void deleteImageBlob(profile.avatarUrl);
    }

    setTempUploadedUri(null);
    await refreshCurrentUser();
    bumpDataRevision();
    onSaved(res.data);
    onClose();
    toast.success(t.editProfile.savedToast);
  };

  const normalizedInterestSet = new Set(
    (watchedInterests ?? []).map((i) => i.toLocaleLowerCase()),
  );

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {/* Avatar Section */}
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border-subtle bg-canvas/60 p-4">
          <Avatar className="size-20 shrink-0 ring-2 ring-brand-blue-tint">
            {resolvedAvatarSrc && (
              <AvatarImage
                src={resolvedAvatarSrc}
                alt={watchedDisplayName || profile.displayName}
                data-testid="edit-profile-avatar-preview"
              />
            )}
            <AvatarFallback className="bg-brand-blue-tint text-lg font-bold text-brand-blue">
              {getInitials(watchedDisplayName || profile.displayName)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm font-semibold text-ink">
              {t.editProfile.avatarLabel}
            </p>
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-surface-card px-3.5 text-xs font-semibold text-ink hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue disabled:opacity-60"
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
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-semibold text-muted-ink hover:border-destructive/40 hover:text-destructive"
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
            className="block text-sm font-semibold text-ink"
          >
            {t.editProfile.displayNameLabel}
          </label>
          <input
            id="edit-profile-display-name"
            type="text"
            maxLength={60}
            data-testid="edit-profile-display-name"
            {...register("displayName")}
            className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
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

        {/* Bio */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="edit-profile-bio"
              className="text-sm font-semibold text-ink"
            >
              {t.editProfile.bioLabel}
            </label>
            <span className="text-xs tabular-nums text-muted-ink">
              {(watchedBio ?? "").length} / 400
            </span>
          </div>
          <textarea
            id="edit-profile-bio"
            rows={3}
            maxLength={400}
            data-testid="edit-profile-bio"
            placeholder={t.editProfile.bioPlaceholder}
            {...register("bio")}
            className="w-full rounded-xl border border-input bg-surface-card px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-brand-blue"
          />
        </div>

        {/* Academic Info: Faculty + Major + Year */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-6">
            <label
              htmlFor="edit-profile-faculty"
              className="block text-sm font-semibold text-ink"
            >
              {t.editProfile.facultyLabel}
            </label>
            <select
              id="edit-profile-faculty"
              data-testid="edit-profile-faculty"
              {...register("faculty")}
              className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink focus:border-brand-blue"
            >
              {facultyOptions.map((fac) => (
                <option key={fac} value={fac}>
                  {fac}
                </option>
              ))}
            </select>
            {errors.faculty && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeFieldError("faculty", errors.faculty.message, t)}
              </p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-4">
            <label
              htmlFor="edit-profile-major"
              className="block text-sm font-semibold text-ink"
            >
              {t.editProfile.majorLabel}
            </label>
            <input
              id="edit-profile-major"
              type="text"
              maxLength={120}
              data-testid="edit-profile-major"
              {...register("major")}
              className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink focus:border-brand-blue"
            />
            {errors.major && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeFieldError("major", errors.major.message, t)}
              </p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="edit-profile-year"
              className="block text-sm font-semibold text-ink"
            >
              {t.editProfile.yearLabel}
            </label>
            <select
              id="edit-profile-year"
              data-testid="edit-profile-year"
              {...register("year", { valueAsNumber: true })}
              className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-brand-blue"
            >
              {[1, 2, 3, 4, 5, 6].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            {errors.year && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeFieldError("year", errors.year.message, t)}
              </p>
            )}
          </div>
        </div>

        {/* Interests + Quick Campus Suggestions */}
        <div className="space-y-2">
          <label
            htmlFor="edit-profile-interests"
            className="block text-sm font-semibold text-ink"
          >
            {t.editProfile.interestsLabel}
          </label>
          <input
            id="edit-profile-interests"
            type="text"
            data-testid="edit-profile-interests"
            value={interestsText}
            onChange={(e) => {
              const raw = e.target.value;
              setInterestsText(raw);
              setValue("interests", parseCommaList(raw, 15), {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
            placeholder={t.editProfile.interestsPlaceholder}
            className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
          />
          <p className="text-xs text-muted-ink">{t.editProfile.interestsHint}</p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_INTEREST_SUGGESTIONS.map((item) => {
              const active = normalizedInterestSet.has(
                item.toLocaleLowerCase(),
              );
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleToggleQuickInterest(item)}
                  className={cn(
                    "min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors",
                    active
                      ? "border-brand-gold bg-brand-gold-tint text-brand-gold-text"
                      : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
                  )}
                >
                  {active ? "✓ " : "+ "}
                  {item}
                </button>
              );
            })}
          </div>
          {errors.interests && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeFieldError(
                "interests",
                errors.interests.message,
                t,
              )}
            </p>
          )}
        </div>

        {/* Skills */}
        <div className="space-y-1.5">
          <label
            htmlFor="edit-profile-skills"
            className="block text-sm font-semibold text-ink"
          >
            {t.editProfile.skillsLabel}
          </label>
          <input
            id="edit-profile-skills"
            type="text"
            data-testid="edit-profile-skills"
            value={skillsText}
            onChange={(e) => {
              const raw = e.target.value;
              setSkillsText(raw);
              setValue("skills", parseCommaList(raw, 20), {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
            placeholder={t.editProfile.skillsPlaceholder}
            className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
          />
        </div>

        {/* Open To */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">
            {t.editProfile.openToLabel}
          </p>
          <div className="flex flex-wrap gap-2">
            {OPEN_TO_OPTIONS.map((opt) => {
              const selected = (watchedOpenTo ?? []).includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleToggleOpenTo(opt)}
                  aria-pressed={selected}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors",
                    selected
                      ? "border-mode-casual-border bg-mode-casual-tint text-mode-casual-text"
                      : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
                  )}
                >
                  {t.connect.openToOptions[opt]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Social Links */}
        <div className="space-y-3 border-t border-border-subtle pt-4">
          <p className="text-sm font-semibold text-ink">
            {t.editProfile.socialLinksLabel}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="social-instagram"
                className="block text-xs font-semibold text-muted-ink"
              >
                {t.editProfile.instagramLabel}
              </label>
              <input
                id="social-instagram"
                type="text"
                value={watchedSocial?.instagram ?? ""}
                onChange={(e) =>
                  handleSocialChange("instagram", e.target.value)
                }
                placeholder="@yourhandle"
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-line"
                className="block text-xs font-semibold text-muted-ink"
              >
                {t.editProfile.lineLabel}
              </label>
              <input
                id="social-line"
                type="text"
                value={watchedSocial?.line ?? ""}
                onChange={(e) => handleSocialChange("line", e.target.value)}
                placeholder="line_id"
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-github"
                className="block text-xs font-semibold text-muted-ink"
              >
                {t.editProfile.githubLabel}
              </label>
              <input
                id="social-github"
                type="text"
                value={watchedSocial?.github ?? ""}
                onChange={(e) => handleSocialChange("github", e.target.value)}
                placeholder="github-handle"
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="social-linkedin"
                className="block text-xs font-semibold text-muted-ink"
              >
                {t.editProfile.linkedinLabel}
              </label>
              <input
                id="social-linkedin"
                type="url"
                value={watchedSocial?.linkedin ?? ""}
                onChange={(e) => handleSocialChange("linkedin", e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
              {errors.socialLinks?.linkedin && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeFieldError(
                    "socialUrl",
                    errors.socialLinks.linkedin.message,
                    t,
                  )}
                </p>
              )}
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="social-portfolio"
                className="block text-xs font-semibold text-muted-ink"
              >
                {t.editProfile.portfolioLabel}
              </label>
              <input
                id="social-portfolio"
                type="url"
                value={watchedSocial?.portfolio ?? ""}
                onChange={(e) =>
                  handleSocialChange("portfolio", e.target.value)
                }
                placeholder="https://your-portfolio.example.com"
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
              {errors.socialLinks?.portfolio && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeFieldError(
                    "socialUrl",
                    errors.socialLinks.portfolio.message,
                    t,
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border-subtle bg-canvas/60 px-5 py-3.5 sm:px-6">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink hover:bg-canvas"
        >
          {t.editProfile.cancel}
        </button>
        <button
          type="submit"
          data-testid="edit-profile-submit"
          disabled={isSubmitting || uploadingAvatar}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-blue px-5 text-sm font-semibold text-white hover:bg-brand-blue-hover disabled:opacity-60"
        >
          {isSubmitting && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          <span>{isSubmitting ? t.editProfile.saving : t.editProfile.save}</span>
        </button>
      </DialogFooter>
    </form>
  );
}

export function EditProfileDialog({
  open,
  profile,
  onOpenChange,
  onSaved,
}: EditProfileDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="edit-profile-dialog"
        className="flex max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-card border border-border-subtle bg-surface-card p-0 sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-border-subtle px-5 py-4 pr-14 sm:px-6">
          <DialogTitle className="text-lg font-bold tracking-tight text-ink">
            {t.editProfile.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-ink">
            {t.editProfile.modalDescription}
          </DialogDescription>
        </DialogHeader>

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
