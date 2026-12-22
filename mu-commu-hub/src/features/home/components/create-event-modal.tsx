"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { ImagePlus, LoaderCircle, MapPin, Trash2 } from "lucide-react";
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

const FIELD_CLASS =
  "h-11 w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/20 dark:focus:border-white/35";

function localizeError(
  field: keyof CreateEventSchemaInput,
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.createEvent.errors;
  const isMaxLength = /fewer|at most|max|cannot exceed/i.test(rawMessage);
  if (field === "title") return isMaxLength ? rawMessage : err.titleShort;
  if (field === "description") {
    return isMaxLength ? rawMessage : err.descriptionShort;
  }
  if (field === "location") {
    return isMaxLength ? rawMessage : err.locationRequired;
  }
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
  const pendingUploadedUrisRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Ensure any newly uploaded, unsaved cover is cleaned up on X / Escape / backdrop / route dismiss
  useEffect(() => {
    isMountedRef.current = true;
    const pendingUris = pendingUploadedUrisRef.current;
    return () => {
      isMountedRef.current = false;
      for (const uri of pendingUris) {
        if (isManagedMediaUri(uri)) {
          void deleteImage(uri);
        }
      }
      pendingUris.clear();
    };
  }, []);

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
      if (!isMountedRef.current) {
        if (isManagedMediaUri(uploadedUri)) {
          void deleteImage(uploadedUri);
        }
        return;
      }
      pendingUploadedUrisRef.current.add(uploadedUri);
      setValue("coverImageUrl", uploadedUri, { shouldValidate: true });
      if (
        previous &&
        pendingUploadedUrisRef.current.has(previous) &&
        isManagedMediaUri(previous)
      ) {
        pendingUploadedUrisRef.current.delete(previous);
        void deleteImage(previous);
      }
    } catch (err) {
      if (isMountedRef.current) {
        toast.error(
          err instanceof Error ? err.message : t.createEvent.imageErrorToast,
        );
      }
    } finally {
      if (isMountedRef.current) {
        setUploadingImage(false);
      }
    }
  };

  const handleRemoveImage = () => {
    const previous = getValues("coverImageUrl");
    setValue("coverImageUrl", null, { shouldValidate: true });
    if (
      previous &&
      pendingUploadedUrisRef.current.has(previous) &&
      isManagedMediaUri(previous)
    ) {
      pendingUploadedUrisRef.current.delete(previous);
      void deleteImage(previous);
    }
  };

  const handleCancel = () => {
    for (const uri of pendingUploadedUrisRef.current) {
      if (isManagedMediaUri(uri)) {
        void deleteImage(uri);
      }
    }
    pendingUploadedUrisRef.current.clear();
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
      pendingUploadedUrisRef.current.clear();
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

    pendingUploadedUrisRef.current.clear();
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
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {/* Dual-Mode Signature Selector */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.createEvent.modeLabel}
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="create-event-mode-casual"
              aria-pressed={selectedMode === "casual"}
              onClick={() => handleModeSelect("casual")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3 text-left transition-colors duration-150",
                selectedMode === "casual"
                  ? "border-[#0D9488]/45 bg-[#0D9488]/[0.06] text-slate-900 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:text-[#FAFAFA]"
                  : "border-slate-900/[0.08] bg-[#F4F6F9]/60 text-slate-700 hover:bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]",
              )}
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
                />
                {t.modes.casual}
              </span>
              <span className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                {t.modes.casualDescription}
              </span>
            </button>

            <button
              type="button"
              data-testid="create-event-mode-serious"
              aria-pressed={selectedMode === "serious"}
              onClick={() => handleModeSelect("serious")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3 text-left transition-colors duration-150",
                selectedMode === "serious"
                  ? "border-[#17468C]/40 bg-[#EDF3FB] text-slate-900 dark:border-white/30 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                  : "border-slate-900/[0.08] bg-[#F4F6F9]/60 text-slate-700 hover:bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]",
              )}
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#17468C] dark:bg-zinc-400"
                />
                {t.modes.serious}
              </span>
              <span className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                {t.modes.seriousDescription}
              </span>
            </button>
          </div>
        </fieldset>

        {/* Title */}
        <div className="space-y-2">
          <label
            htmlFor="create-event-title"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createEvent.titleLabel}
          </label>
          <input
            id="create-event-title"
            type="text"
            maxLength={120}
            data-testid="create-event-title"
            placeholder={t.createEvent.titlePlaceholder}
            aria-invalid={Boolean(errors.title)}
            {...register("title")}
            className={FIELD_CLASS}
          />
          {errors.title && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeError("title", errors.title.message, t)}
            </p>
          )}
        </div>

        {/* Category & Faculty Scope */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label
              htmlFor="create-event-category"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.createEvent.categoryLabel}
            </label>
            <select
              id="create-event-category"
              data-testid="create-event-category"
              {...register("category")}
              className={FIELD_CLASS}
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {t.events.categories[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="create-event-faculty"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.createEvent.facultyScopeLabel}
            </label>
            <select
              id="create-event-faculty"
              data-testid="create-event-faculty"
              {...register("facultyScope")}
              className={FIELD_CLASS}
            >
              {MAHIDOL_FACULTY_SCOPES.map((faculty) => (
                <option key={faculty} value={faculty}>
                  {faculty === "all" ? t.events.allFaculties : faculty}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Optional Linked Community */}
        {communities.length > 0 && (
          <div className="space-y-2">
            <label
              htmlFor="create-event-community"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                  className={FIELD_CLASS}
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
          <div className="space-y-2">
            <label
              htmlFor="create-event-start"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                  className={cn(FIELD_CLASS, "tabular-nums")}
                />
              )}
            />
            {errors.startAt && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeError("startAt", errors.startAt.message, t)}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="create-event-end"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                  className={cn(FIELD_CLASS, "tabular-nums")}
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
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createEvent.locationLabel}
          </label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="create-event-location"
              type="text"
              maxLength={160}
              data-testid="create-event-location"
              placeholder={t.createEvent.locationPlaceholder}
              aria-invalid={Boolean(errors.location)}
              {...register("location")}
              className={cn(FIELD_CLASS, "pl-9")}
            />
          </div>
          {errors.location && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeError("location", errors.location.message, t)}
            </p>
          )}

          <div className="space-y-2 pt-1">
            <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {t.createEvent.quickLocationsLabel}
            </p>
            <div className="flex flex-wrap gap-2">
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
                      "inline-flex h-9 items-center rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150",
                      active
                        ? "border-[#17468C]/35 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.12] dark:text-[#FAFAFA]"
                        : "border-slate-900/[0.08] bg-[#F4F6F9]/70 text-slate-600 hover:bg-[#F4F6F9] hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]",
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
        <div className="space-y-2">
          <label
            htmlFor="create-event-capacity"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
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
                className={cn(FIELD_CLASS, "tabular-nums sm:max-w-[220px]")}
              />
            )}
          />
          <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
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
        <div className="space-y-2">
          <label
            htmlFor="create-event-description"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createEvent.descriptionLabel}
          </label>
          <textarea
            id="create-event-description"
            rows={4}
            maxLength={2000}
            data-testid="create-event-description"
            placeholder={t.createEvent.descriptionPlaceholder}
            aria-invalid={Boolean(errors.description)}
            {...register("description")}
            className="w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/20 dark:focus:border-white/35"
          />
          {errors.description && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeError("description", errors.description.message, t)}
            </p>
          )}
        </div>

        {/* Optional Cover Image Uploader */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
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
              <div className="relative h-44 w-full overflow-hidden rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B]">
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
                  className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3 text-xs font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
                >
                  <ImagePlus
                    className="size-4 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t.createEvent.uploadImage}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-slate-900/[0.10] bg-white px-3 text-xs font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:border-white/[0.10] dark:bg-[#111114] dark:text-rose-400 dark:hover:bg-rose-500/12"
                >
                  <Trash2
                    className="size-4"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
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
                className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-dashed border-slate-900/[0.18] bg-[#F4F6F9]/70 px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-[#17468C]/50 hover:bg-[#F4F6F9] dark:border-white/[0.16] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:bg-[#222226]"
              >
                {uploadingImage ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <ImagePlus
                    className="size-4 text-slate-500 dark:text-[#85858B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                )}
                <span>
                  {uploadingImage
                    ? t.createEvent.uploadingImage
                    : t.createEvent.uploadImage}
                </span>
              </button>
              <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.createEvent.coverImageHint}
              </span>
            </div>
          )}
        </div>
      </div>

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-slate-900/[0.08] bg-[#F6F8FB]/70 px-5 py-4 dark:border-white/[0.08] dark:bg-[#0D0D10] sm:px-6">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex h-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
        >
          {t.createEvent.cancel}
        </button>
        <button
          type="submit"
          data-testid="create-event-submit"
          disabled={isSubmitting || uploadingImage}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {isSubmitting && (
            <LoaderCircle
              className="size-4 animate-spin"
              strokeWidth={1.5}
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
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 shadow-[0_12px_32px_rgba(15,23,42,0.10)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08] sm:px-6">
          <DialogTitle className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
            {isEditing ? t.creatorCrud.eventEditTitle : t.createEvent.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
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
