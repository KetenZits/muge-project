"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  ImagePlus,
  LoaderCircle,
  MapPin,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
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
  deleteImage,
  isManagedMediaUri,
  uploadImage,
} from "@/lib/media/media-adapter";
import { cn } from "@/lib/utils";
import {
  createEventSchema,
  updateEventSchema,
  type CreateEventSchemaInput,
  type UpdateEventSchemaInput,
} from "@/lib/validation";
import type { TranslationDictionary } from "@/locales";
import { communityService, eventService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type {
  ActivityMode,
  CampusEvent,
  Community,
  EventCategory,
} from "@/types";
import {
  fromDateTimeLocalValue,
  getDefaultEventDateRange,
  toDateTimeLocalValue,
  toLocalDateKey,
} from "../date-utils";

const CASUAL_CATEGORIES: readonly EventCategory[] = [
  "sports",
  "gaming",
  "arts_music",
  "social",
  "club_activity",
  "volunteer",
  "other",
] as const;

const SERIOUS_CATEGORIES: readonly EventCategory[] = [
  "workshop",
  "hackathon",
  "competition",
  "study_session",
  "talk_seminar",
  "career",
  "other",
] as const;

const SALAYA_QUICK_LOCATIONS = [
  "Salaya Sports Complex",
  "MLC (Mahidol Learning Center)",
  "Prince Mahidol Hall Lawn",
  "ICT Building",
  "Online",
] as const;

const MAHIDOL_FACULTY_SCOPES = [
  "all",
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
] as const;

function localizeError(
  field: keyof CreateEventSchemaInput,
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.createEvent.errors;
  if (field === "title") return err.titleShort;
  if (field === "description") return err.descriptionShort;
  if (field === "location") return err.locationRequired;
  if (field === "maxParticipants") return err.capacityInvalid;
  if (field === "startAt") {
    return /future/i.test(rawMessage) ? err.startFuture : err.invalidDate;
  }
  if (field === "endAt") {
    if (/30 days/i.test(rawMessage)) return err.endMaxDuration;
    if (/after/i.test(rawMessage)) return err.endAfterStart;
    return err.invalidDate;
  }
  return rawMessage;
}

function EventFormContent({
  editingEvent,
  defaultDate,
  defaultCommunityId,
  communities,
  onClose,
}: {
  editingEvent: CampusEvent | null;
  defaultDate: string | null;
  defaultCommunityId: string | null;
  communities: Community[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const isEditing = Boolean(editingEvent);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newlyUploadedUris, setNewlyUploadedUris] = useState<string[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);

  const initialDefaults: CreateEventSchemaInput = editingEvent
    ? {
        title: editingEvent.title,
        description: editingEvent.description,
        mode: editingEvent.mode,
        category: editingEvent.category,
        coverImageUrl: editingEvent.coverImageUrl,
        startAt: editingEvent.startAt,
        endAt: editingEvent.endAt,
        location: editingEvent.location,
        facultyScope: editingEvent.facultyScope || "all",
        maxParticipants: editingEvent.maxParticipants,
        communityId: editingEvent.communityId ?? undefined,
      }
    : {
        title: "",
        description: "",
        mode: "casual",
        category: "sports",
        coverImageUrl: null,
        ...getDefaultEventDateRange(defaultDate),
        location: "",
        facultyScope: "all",
        maxParticipants: 16,
        communityId: defaultCommunityId ?? undefined,
      };

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateEventSchemaInput>({
    resolver: zodResolver(isEditing ? updateEventSchema : createEventSchema),
    defaultValues: initialDefaults,
  });

  const selectedMode = useWatch({ control, name: "mode" });
  const coverImageUrl = useWatch({ control, name: "coverImageUrl" });
  const currentLocation = useWatch({ control, name: "location" });
  const coverPreviewUrl = useMediaUrl(coverImageUrl);

  const availableCategories =
    selectedMode === "casual" ? CASUAL_CATEGORIES : SERIOUS_CATEGORIES;

  const handleModeSelect = (mode: ActivityMode) => {
    setValue("mode", mode, { shouldValidate: true });
    const nextAllowed =
      mode === "casual" ? CASUAL_CATEGORIES : SERIOUS_CATEGORIES;
    const currentCategory = getValues("category");
    if (!nextAllowed.includes(currentCategory)) {
      setValue("category", nextAllowed[0], { shouldValidate: true });
    }
  };

  const handleImageSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingImage(true);
    try {
      const previous = getValues("coverImageUrl");
      const uploadedUri = await uploadImage(file, "event-covers");
      setNewlyUploadedUris((prev) => [
        ...prev.filter((u) => u !== previous),
        uploadedUri,
      ]);
      setValue("coverImageUrl", uploadedUri, { shouldValidate: true });
      if (
        previous &&
        newlyUploadedUris.includes(previous) &&
        isManagedMediaUri(previous)
      ) {
        void deleteImage(previous);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.createEvent.imageErrorToast,
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = () => {
    const previous = getValues("coverImageUrl");
    setValue("coverImageUrl", null, { shouldValidate: true });
    if (
      previous &&
      newlyUploadedUris.includes(previous) &&
      isManagedMediaUri(previous)
    ) {
      setNewlyUploadedUris((prev) => prev.filter((u) => u !== previous));
      void deleteImage(previous);
    }
  };

  const handleCancel = () => {
    for (const uri of newlyUploadedUris) {
      if (isManagedMediaUri(uri)) {
        void deleteImage(uri);
      }
    }
    setNewlyUploadedUris([]);
    onClose();
  };

  const onSubmit = async (values: CreateEventSchemaInput) => {
    const payload: UpdateEventSchemaInput = {
      ...values,
      communityId: values.communityId?.trim() ? values.communityId : undefined,
    };

    if (editingEvent) {
      const res = await eventService.updateEvent(editingEvent.id, payload);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.eventUpdateErrorToast);
        return;
      }
      setNewlyUploadedUris([]);
      bumpDataRevision();
      onClose();
      toast.success(t.creatorCrud.eventUpdatedToast);
      return;
    }

    const res = await eventService.createEvent(payload);
    if (!res.success) {
      toast.error(res.error.message || t.createEvent.createErrorToast);
      return;
    }

    setNewlyUploadedUris([]);
    const created = res.data;
    const dateKey = toLocalDateKey(created.startAt);
    const createdFromCommunity = Boolean(defaultCommunityId);
    bumpDataRevision();
    onClose();
    toast.success(t.createEvent.createdToast);
    if (!createdFromCommunity) {
      router.push(
        `/home?date=${encodeURIComponent(dateKey)}&event=${encodeURIComponent(created.id)}`,
        { scroll: false },
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Dual-Mode Visual Selector */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-ink">
                {t.createEvent.modeLabel}
              </legend>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="create-event-mode-casual"
                  aria-pressed={selectedMode === "casual"}
                  onClick={() => handleModeSelect("casual")}
                  className={cn(
                    "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-colors",
                    selectedMode === "casual"
                      ? "border-mode-casual bg-mode-casual-tint/80 text-mode-casual-text dark:border-white/35 dark:bg-white/[0.10] dark:text-white"
                      : "border-border-subtle bg-canvas/70 text-ink hover:border-mode-casual/50 dark:bg-[#18181B] dark:hover:border-white/20",
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                    <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                    {t.modes.casual}
                  </span>
                  <span className="text-xs leading-relaxed opacity-90">
                    {t.modes.casualDescription}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="create-event-mode-serious"
                  aria-pressed={selectedMode === "serious"}
                  onClick={() => handleModeSelect("serious")}
                  className={cn(
                    "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-colors",
                    selectedMode === "serious"
                      ? "border-mode-serious bg-mode-serious-tint/80 text-mode-serious-text dark:border-white/35 dark:bg-white/[0.10] dark:text-white"
                      : "border-border-subtle bg-canvas/70 text-ink hover:border-mode-serious/50 dark:bg-[#18181B] dark:hover:border-white/20",
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                    <Target className="size-4 shrink-0" aria-hidden="true" />
                    {t.modes.serious}
                  </span>
                  <span className="text-xs leading-relaxed opacity-90">
                    {t.modes.seriousDescription}
                  </span>
                </button>
              </div>
            </fieldset>

            {/* Title */}
            <div className="space-y-1.5">
              <label
                htmlFor="create-event-title"
                className="block text-sm font-semibold text-ink"
              >
                {t.createEvent.titleLabel}
              </label>
              <input
                id="create-event-title"
                type="text"
                data-testid="create-event-title"
                placeholder={t.createEvent.titlePlaceholder}
                aria-invalid={Boolean(errors.title)}
                {...register("title")}
                className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
              {errors.title && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeError("title", errors.title.message, t)}
                </p>
              )}
            </div>

            {/* Category & Faculty Scope */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="create-event-category"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.createEvent.categoryLabel}
                </label>
                <select
                  id="create-event-category"
                  data-testid="create-event-category"
                  {...register("category")}
                  className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink focus:border-brand-blue"
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {t.events.categories[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-event-faculty"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.createEvent.facultyScopeLabel}
                </label>
                <select
                  id="create-event-faculty"
                  data-testid="create-event-faculty"
                  {...register("facultyScope")}
                  className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink focus:border-brand-blue"
                >
                  {MAHIDOL_FACULTY_SCOPES.map((faculty) => (
                    <option key={faculty} value={faculty}>
                      {faculty === "all" ? t.events.allFaculties : faculty}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional Linked Community Selector (shown when communities loaded) */}
            {communities.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="create-event-community"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.events.detailCommunityLabel}
                </label>
                <Controller
                  control={control}
                  name="communityId"
                  render={({ field }) => (
                    <select
                      id="create-event-community"
                      data-testid="create-event-community"
                      value={field.value ?? ""}
                      onChange={(e) =>
                        field.onChange(e.target.value ? e.target.value : undefined)
                      }
                      className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm text-ink focus:border-brand-blue"
                    >
                      <option value="">—</option>
                      {communities.map((comm) => (
                        <option key={comm.id} value={comm.id}>
                          {comm.name}
                        </option>
                      ))}
                    </select>
                  )}
                />
              </div>
            )}

            {/* Start & End Date/Time */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="create-event-start"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.createEvent.startLabel}
                </label>
                <Controller
                  control={control}
                  name="startAt"
                  render={({ field }) => (
                    <input
                      id="create-event-start"
                      type="datetime-local"
                      data-testid="create-event-start"
                      aria-invalid={Boolean(errors.startAt)}
                      value={
                        field.value
                          ? toDateTimeLocalValue(new Date(field.value))
                          : ""
                      }
                      onChange={(e) => {
                        const iso = fromDateTimeLocalValue(e.target.value);
                        field.onChange(iso);
                        // Keep end time cleanly ahead of start time when user shifts start forward
                        if (iso) {
                          const startMs = Date.parse(iso);
                          const endMs = Date.parse(getValues("endAt"));
                          if (Number.isNaN(endMs) || endMs <= startMs) {
                            setValue(
                              "endAt",
                              new Date(startMs + 2 * 60 * 60 * 1000).toISOString(),
                              { shouldValidate: true },
                            );
                          }
                        }
                      }}
                      className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-brand-blue"
                    />
                  )}
                />
                {errors.startAt && (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {localizeError("startAt", errors.startAt.message, t)}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-event-end"
                  className="block text-sm font-semibold text-ink"
                >
                  {t.createEvent.endLabel}
                </label>
                <Controller
                  control={control}
                  name="endAt"
                  render={({ field }) => (
                    <input
                      id="create-event-end"
                      type="datetime-local"
                      data-testid="create-event-end"
                      aria-invalid={Boolean(errors.endAt)}
                      value={
                        field.value
                          ? toDateTimeLocalValue(new Date(field.value))
                          : ""
                      }
                      onChange={(e) => {
                        field.onChange(fromDateTimeLocalValue(e.target.value));
                      }}
                      className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-brand-blue"
                    />
                  )}
                />
                {errors.endAt && (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {localizeError("endAt", errors.endAt.message, t)}
                  </p>
                )}
              </div>
            </div>

            {/* Location + Salaya Quick-Pick Chips */}
            <div className="space-y-2">
              <label
                htmlFor="create-event-location"
                className="block text-sm font-semibold text-ink"
              >
                {t.createEvent.locationLabel}
              </label>
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
                  aria-hidden="true"
                />
                <input
                  id="create-event-location"
                  type="text"
                  data-testid="create-event-location"
                  placeholder={t.createEvent.locationPlaceholder}
                  aria-invalid={Boolean(errors.location)}
                  {...register("location")}
                  className="min-h-11 w-full rounded-xl border border-input bg-surface-card py-2 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted-ink focus:border-brand-blue"
                />
              </div>
              {errors.location && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeError("location", errors.location.message, t)}
                </p>
              )}

              <div className="space-y-1.5 pt-0.5">
                <p className="text-xs font-medium text-muted-ink">
                  {t.createEvent.quickLocationsLabel}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SALAYA_QUICK_LOCATIONS.map((spot) => {
                    const active = currentLocation === spot;
                    return (
                      <button
                        key={spot}
                        type="button"
                        onClick={() =>
                          setValue("location", spot, { shouldValidate: true })
                        }
                        className={cn(
                          "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition-colors",
                          active
                            ? "border-brand-blue bg-brand-blue-tint text-brand-blue dark:border-white/35 dark:bg-white dark:text-zinc-950"
                            : "border-border-subtle bg-canvas text-muted-ink hover:border-brand-blue/35 hover:text-ink dark:bg-[#18181B] dark:hover:border-white/20",
                        )}
                      >
                        {spot}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Max Participants */}
            <div className="space-y-1.5">
              <label
                htmlFor="create-event-capacity"
                className="block text-sm font-semibold text-ink"
              >
                {t.createEvent.maxParticipantsLabel}
              </label>
              <Controller
                control={control}
                name="maxParticipants"
                render={({ field }) => (
                  <input
                    id="create-event-capacity"
                    type="number"
                    min={2}
                    max={5000}
                    inputMode="numeric"
                    data-testid="create-event-capacity"
                    aria-invalid={Boolean(errors.maxParticipants)}
                    value={field.value ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (!raw) {
                        field.onChange(null);
                        return;
                      }
                      const parsed = Number(raw);
                      field.onChange(Number.isNaN(parsed) ? null : parsed);
                    }}
                    className="min-h-11 w-full rounded-xl border border-input bg-surface-card px-3.5 text-sm tabular-nums text-ink focus:border-brand-blue sm:max-w-[220px]"
                  />
                )}
              />
              <p className="text-xs text-muted-ink">
                {t.createEvent.maxParticipantsHint}
              </p>
              {errors.maxParticipants && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeError(
                    "maxParticipants",
                    errors.maxParticipants.message,
                    t,
                  )}
                </p>
              )}
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label
                htmlFor="create-event-description"
                className="block text-sm font-semibold text-ink"
              >
                {t.createEvent.descriptionLabel}
              </label>
              <textarea
                id="create-event-description"
                rows={4}
                data-testid="create-event-description"
                placeholder={t.createEvent.descriptionPlaceholder}
                aria-invalid={Boolean(errors.description)}
                {...register("description")}
                className="w-full rounded-xl border border-input bg-surface-card px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-brand-blue"
              />
              {errors.description && (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {localizeError("description", errors.description.message, t)}
                </p>
              )}
            </div>

            {/* Optional Cover Image Uploader (blob-db://) */}
            <div className="space-y-2">
              <span className="block text-sm font-semibold text-ink">
                {t.createEvent.coverImageLabel}
              </span>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                data-testid="create-event-cover-input"
                onChange={(e) => {
                  void handleImageSelected(e);
                }}
                className="sr-only"
              />

              {coverPreviewUrl ? (
                <div className="space-y-2">
                  <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-border-subtle bg-canvas">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverPreviewUrl}
                      alt={t.createEvent.coverImageLabel}
                      data-testid="create-event-cover-preview"
                      className="size-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:text-white"
                    >
                      <ImagePlus className="size-4" aria-hidden="true" />
                      <span>{t.createEvent.uploadImage}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-border-subtle bg-surface-card px-3.5 text-xs font-semibold text-destructive transition-colors hover:bg-red-50 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>{t.createEvent.removeImage}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-dashed border-input bg-canvas/80 px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-blue hover:bg-brand-blue-tint/50 hover:text-brand-blue dark:bg-[#18181B] dark:hover:border-white/30 dark:hover:text-white"
                  >
                    {uploadingImage ? (
                      <LoaderCircle
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <ImagePlus className="size-4" aria-hidden="true" />
                    )}
                    <span>
                      {uploadingImage
                        ? t.createEvent.uploadingImage
                        : t.createEvent.uploadImage}
                    </span>
                  </button>
                  <span className="text-xs text-muted-ink">
                    {t.createEvent.coverImageHint}
                  </span>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border-subtle bg-canvas/60 px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas dark:bg-[#18181B] dark:hover:bg-[#222227]"
            >
              {t.createEvent.cancel}
            </button>
            <button
              type="submit"
              data-testid="create-event-submit"
              disabled={isSubmitting || uploadingImage}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-brand-blue px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {isSubmitting && (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {isSubmitting
                  ? isEditing
                    ? t.creatorCrud.savingChanges
                    : t.createEvent.submitting
                  : isEditing
                    ? t.creatorCrud.saveChanges
                    : t.createEvent.submit}
              </span>
            </button>
          </DialogFooter>
        </form>
  );
}

export function CreateEventModal() {
  const { t } = useTranslation();

  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const createEventDefaultDate = useUiStore((s) => s.createEventDefaultDate);
  const createEventDefaultCommunityId = useUiStore(
    (s) => s.createEventDefaultCommunityId,
  );
  const editingEvent = useUiStore((s) => s.editingEvent);
  const closeCreateModal = useUiStore((s) => s.closeCreateModal);

  const isOpen = activeCreateModal === "event";
  const isEditing = Boolean(editingEvent);
  const [communities, setCommunities] = useState<Community[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void communityService.listCommunities({ pageSize: 50 }).then((res) => {
      if (!cancelled && res.success) {
        setCommunities(res.data.items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeCreateModal();
      }}
    >
      <DialogContent
        data-testid="create-event-modal"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-[20px] border border-border-subtle bg-surface-card p-0 sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-border-subtle px-5 py-4 pr-14 sm:px-6">
          <DialogTitle className="text-lg font-bold tracking-tight text-ink">
            {isEditing ? t.creatorCrud.eventEditTitle : t.createEvent.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-ink">
            {isEditing
              ? t.creatorCrud.eventEditDescription
              : t.createEvent.modalDescription}
          </DialogDescription>
        </DialogHeader>

        {isOpen && (
          <EventFormContent
            key={
              editingEvent
                ? `edit-${editingEvent.id}-${editingEvent.updatedAt}`
                : `create-${createEventDefaultDate ?? ""}-${createEventDefaultCommunityId ?? ""}`
            }
            editingEvent={editingEvent}
            defaultDate={createEventDefaultDate}
            defaultCommunityId={createEventDefaultCommunityId}
            communities={communities}
            onClose={closeCreateModal}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
