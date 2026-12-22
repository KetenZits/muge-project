"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { LoaderCircle, MapPin } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from "@/features/home/date-utils";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import {
  CASUAL_CONNECT_CATEGORIES,
  SERIOUS_CONNECT_CATEGORIES,
  WORK_MODES,
  createConnectListingSchema,
  updateConnectListingSchema,
  type CreateConnectListingSchemaInput,
  type UpdateConnectListingSchemaInput,
} from "@/lib/validation";
import type { TranslationDictionary } from "@/locales";
import { connectService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type {
  ActivityMode,
  ConnectCategory,
  ConnectListing,
  ConnectListingStatus,
} from "@/types";

const SALAYA_SPOTS = [
  "Salaya Sports Complex",
  "MLC (Mahidol Learning Center)",
  "Prince Mahidol Hall Lawn",
  "ICT Building",
  "Discord / Online",
] as const;

const MAHIDOL_FACULTIES = [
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

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30";

function parseCommaList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const key = cleaned.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function defaultSeriousDeadlineIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

function extractArrayFieldError(fieldError: unknown): string | undefined {
  if (!fieldError) return undefined;
  if (
    typeof fieldError === "object" &&
    "message" in fieldError &&
    typeof (fieldError as { message?: unknown }).message === "string"
  ) {
    return (fieldError as { message: string }).message;
  }
  if (Array.isArray(fieldError)) {
    for (const item of fieldError) {
      if (
        item &&
        typeof item === "object" &&
        "message" in item &&
        typeof (item as { message?: unknown }).message === "string"
      ) {
        return (item as { message: string }).message;
      }
    }
  }
  return undefined;
}

function localizeListingError(
  field: keyof CreateConnectListingSchemaInput,
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.createListing.errors;
  const isMaxOrDuplicate = /fewer|at most|max|cannot exceed|duplicate|empty/i.test(
    rawMessage,
  );
  if (field === "title") {
    return isMaxOrDuplicate ? rawMessage : err.titleShort;
  }
  if (field === "description") {
    return isMaxOrDuplicate ? rawMessage : err.descriptionShort;
  }
  if (field === "rolesNeeded") {
    return isMaxOrDuplicate ? rawMessage : err.rolesRequired;
  }
  if (field === "skillsNeeded") {
    return rawMessage;
  }
  if (field === "deadlineAt") {
    return /future/i.test(rawMessage)
      ? err.deadlineFuture
      : err.deadlineRequired;
  }
  if (field === "location") {
    return isMaxOrDuplicate ? rawMessage : err.locationRequired;
  }
  if (field === "maxSlots") return err.slotsInvalid;
  if (field === "category") return err.categoryMismatch;
  return rawMessage;
}

function CreateConnectListingForm({
  initialMode,
  editingListing,
  onClose,
}: {
  initialMode: ActivityMode;
  editingListing: ConnectListing | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const isEditing = Boolean(editingListing);

  const [skillsText, setSkillsText] = useState(
    editingListing ? editingListing.skillsNeeded.join(", ") : "",
  );
  const [rolesText, setRolesText] = useState(
    editingListing?.rolesNeeded ? editingListing.rolesNeeded.join(", ") : "",
  );
  const [listingStatus, setListingStatus] = useState<ConnectListingStatus>(
    editingListing?.status ?? "open",
  );

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateConnectListingSchemaInput>({
    resolver: zodResolver(
      isEditing ? updateConnectListingSchema : createConnectListingSchema,
    ),
    defaultValues: editingListing
      ? {
          mode: editingListing.mode,
          title: editingListing.title,
          description: editingListing.description,
          category: editingListing.category,
          rolesNeeded:
            editingListing.mode === "serious"
              ? (editingListing.rolesNeeded ?? [])
              : undefined,
          skillsNeeded: editingListing.skillsNeeded,
          facultyRequirement: editingListing.facultyRequirement ?? undefined,
          workMode: editingListing.workMode,
          location: editingListing.location ?? "",
          maxSlots: editingListing.maxSlots,
          deadlineAt:
            editingListing.mode === "serious"
              ? (editingListing.deadlineAt ?? defaultSeriousDeadlineIso())
              : undefined,
        }
      : {
          mode: initialMode,
          title: "",
          description: "",
          category: initialMode === "serious" ? "hackathon" : "sports_fitness",
          rolesNeeded: initialMode === "serious" ? [] : undefined,
          skillsNeeded: [],
          facultyRequirement: undefined,
          workMode: initialMode === "serious" ? "hybrid" : "onsite",
          location: "",
          maxSlots: 4,
          deadlineAt:
            initialMode === "serious" ? defaultSeriousDeadlineIso() : undefined,
        },
  });

  const selectedMode = useWatch({ control, name: "mode" });
  const selectedWorkMode = useWatch({ control, name: "workMode" });
  const currentLocation = useWatch({ control, name: "location" });

  const availableCategories: readonly ConnectCategory[] =
    selectedMode === "serious"
      ? [...SERIOUS_CONNECT_CATEGORIES, "other"]
      : [...CASUAL_CONNECT_CATEGORIES, "other"];

  const handleModeSwitch = (mode: ActivityMode) => {
    setValue("mode", mode, { shouldValidate: true });
    const allowed: readonly ConnectCategory[] =
      mode === "serious"
        ? [...SERIOUS_CONNECT_CATEGORIES, "other"]
        : [...CASUAL_CONNECT_CATEGORIES, "other"];
    if (!allowed.includes(getValues("category"))) {
      setValue("category", allowed[0], { shouldValidate: true });
    }
    if (mode === "serious") {
      if (!getValues("deadlineAt")) {
        setValue("deadlineAt", defaultSeriousDeadlineIso(), {
          shouldValidate: false,
        });
      }
      setValue("rolesNeeded", parseCommaList(rolesText), {
        shouldValidate: false,
      });
    } else {
      setValue("rolesNeeded", undefined, { shouldValidate: false });
      setValue("deadlineAt", undefined, { shouldValidate: false });
    }
  };

  const onSubmit = async (values: CreateConnectListingSchemaInput) => {
    const payload: UpdateConnectListingSchemaInput = {
      ...values,
      facultyRequirement:
        values.facultyRequirement && values.facultyRequirement !== "all"
          ? values.facultyRequirement
          : undefined,
      location: values.location?.trim() || undefined,
      ...(isEditing ? { status: listingStatus } : {}),
    };

    if (editingListing) {
      const res = await connectService.updateListing(editingListing.id, payload);
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.listingUpdateErrorToast);
        return;
      }

      bumpDataRevision();
      onClose();
      toast.success(t.creatorCrud.listingUpdatedToast);
      return;
    }

    const res = await connectService.createListing(payload);
    if (!res.success) {
      toast.error(res.error.message || t.createListing.createErrorToast);
      return;
    }

    const created = res.data;
    bumpDataRevision();
    onClose();
    toast.success(t.createListing.createdToast);
    router.push(
      `/connect?tab=${encodeURIComponent(created.mode)}&listing=${encodeURIComponent(created.id)}`,
      { scroll: false },
    );
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
        {/* Mode Switcher (6px Dual-Mode Dots) */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.createListing.modeLabel}
          </legend>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              data-testid="create-listing-mode-casual"
              aria-pressed={selectedMode === "casual"}
              onClick={() => handleModeSwitch("casual")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[10px] border p-3.5 text-left transition-colors duration-150",
                selectedMode === "casual"
                  ? "border-[#0D9488]/45 bg-[#F0FDFA] text-slate-900 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:text-[#FAFAFA]"
                  : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-700 hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18]",
              )}
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#0D9488] dark:bg-emerald-400"
                />
                {t.createListing.casualTitle}
              </span>
              <span className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                {t.modes.casualDescription}
              </span>
            </button>

            <button
              type="button"
              data-testid="create-listing-mode-serious"
              aria-pressed={selectedMode === "serious"}
              onClick={() => handleModeSwitch("serious")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[10px] border p-3.5 text-left transition-colors duration-150",
                selectedMode === "serious"
                  ? "border-[#17468C]/45 bg-[#EDF3FB] text-slate-900 dark:border-white/30 dark:bg-white/[0.08] dark:text-[#FAFAFA]"
                  : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-700 hover:border-slate-900/20 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18]",
              )}
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[#17468C] dark:bg-zinc-400"
                />
                {t.createListing.seriousTitle}
              </span>
              <span className="text-xs leading-relaxed font-normal text-slate-500 dark:text-[#85858B]">
                {t.modes.seriousDescription}
              </span>
            </button>
          </div>
        </fieldset>

        {/* Title */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-listing-title"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createListing.titleLabel}
          </label>
          <input
            id="create-listing-title"
            type="text"
            maxLength={120}
            data-testid="create-listing-title"
            placeholder={
              selectedMode === "serious"
                ? t.createListing.titlePlaceholderSerious
                : t.createListing.titlePlaceholderCasual
            }
            aria-invalid={Boolean(errors.title)}
            {...register("title")}
            className={INPUT_CLASS}
          />
          {errors.title && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {localizeListingError("title", errors.title.message, t)}
            </p>
          )}
        </div>

        {/* Category, Work Mode & Max Slots */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="create-listing-category"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.createListing.categoryLabel}
            </label>
            <select
              id="create-listing-category"
              data-testid="create-listing-category"
              {...register("category")}
              className={cn(INPUT_CLASS, "px-3")}
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {t.connect.categories[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="create-listing-workmode"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.createListing.workModeLabel}
            </label>
            <select
              id="create-listing-workmode"
              data-testid="create-listing-workmode"
              {...register("workMode")}
              className={cn(INPUT_CLASS, "px-3")}
            >
              {WORK_MODES.map((wm) => (
                <option key={wm} value={wm}>
                  {t.connect.workModes[wm]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="create-listing-slots"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.createListing.maxSlotsLabel}
            </label>
            <Controller
              control={control}
              name="maxSlots"
              render={({ field }) => (
                <input
                  id="create-listing-slots"
                  type="number"
                  min={2}
                  max={50}
                  inputMode="numeric"
                  data-testid="create-listing-slots"
                  value={field.value}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    field.onChange(Number.isNaN(parsed) ? 2 : parsed);
                  }}
                  className={cn(INPUT_CLASS, "px-3 tabular-nums")}
                />
              )}
            />
            {errors.maxSlots && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {localizeListingError("maxSlots", errors.maxSlots.message, t)}
              </p>
            )}
          </div>
        </div>

        {/* Location + Salaya Quick Spots */}
        <div className="space-y-2">
          <label
            htmlFor="create-listing-location"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createListing.locationLabel}
          </label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="create-listing-location"
              type="text"
              maxLength={160}
              data-testid="create-listing-location"
              placeholder={t.createListing.locationPlaceholder}
              aria-invalid={Boolean(errors.location)}
              {...register("location")}
              className={cn(INPUT_CLASS, "pl-10")}
            />
          </div>
          {errors.location && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {localizeListingError("location", errors.location.message, t)}
            </p>
          )}

          {selectedWorkMode !== "online" && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {SALAYA_SPOTS.map((spot) => (
                <button
                  key={spot}
                  type="button"
                  onClick={() =>
                    setValue("location", spot, { shouldValidate: true })
                  }
                  className={cn(
                    "inline-flex h-9 items-center rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150",
                    currentLocation === spot
                      ? "border-[#17468C]/35 bg-[#EDF3FB] text-[#17468C] dark:border-white/30 dark:bg-white/[0.10] dark:text-[#FAFAFA]"
                      : "border-slate-900/[0.08] bg-[#F6F8FB] text-slate-600 hover:border-slate-900/20 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:text-[#FAFAFA]",
                  )}
                >
                  {spot}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Conditional Serious-Mode Fields */}
        {selectedMode === "serious" && (
          <div
            data-testid="serious-mode-fields"
            className="space-y-4 rounded-[12px] border border-slate-900/[0.08] bg-[#F6F8FB] p-4 dark:border-white/[0.08] dark:bg-[#18181B]/70"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="create-listing-roles"
                className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
              >
                {t.createListing.rolesLabel}
              </label>
              <input
                id="create-listing-roles"
                type="text"
                data-testid="create-listing-roles"
                value={rolesText}
                onChange={(e) => {
                  setRolesText(e.target.value);
                  setValue("rolesNeeded", parseCommaList(e.target.value), {
                    shouldValidate: true,
                  });
                }}
                placeholder={t.createListing.rolesPlaceholder}
                aria-invalid={Boolean(errors.rolesNeeded)}
                className={INPUT_CLASS}
              />
              <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                {t.createListing.rolesHint}
              </p>
              {errors.rolesNeeded && (
                <p
                  role="alert"
                  data-testid="create-listing-roles-error"
                  className="text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {localizeListingError(
                    "rolesNeeded",
                    extractArrayFieldError(errors.rolesNeeded),
                    t,
                  )}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="create-listing-deadline"
                  className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                >
                  {t.createListing.deadlineLabel}
                </label>
                <Controller
                  control={control}
                  name="deadlineAt"
                  render={({ field }) => (
                    <input
                      id="create-listing-deadline"
                      type="datetime-local"
                      data-testid="create-listing-deadline"
                      aria-invalid={Boolean(errors.deadlineAt)}
                      value={
                        field.value
                          ? toDateTimeLocalValue(new Date(field.value))
                          : ""
                      }
                      onChange={(e) => {
                        const iso = fromDateTimeLocalValue(e.target.value);
                        field.onChange(iso || undefined);
                      }}
                      className={cn(INPUT_CLASS, "px-3 tabular-nums")}
                    />
                  )}
                />
                {errors.deadlineAt && (
                  <p
                    role="alert"
                    data-testid="create-listing-deadline-error"
                    className="text-xs font-medium text-red-600 dark:text-red-400"
                  >
                    {localizeListingError(
                      "deadlineAt",
                      errors.deadlineAt.message,
                      t,
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-listing-faculty"
                  className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                >
                  {t.createListing.facultyReqLabel}
                </label>
                <Controller
                  control={control}
                  name="facultyRequirement"
                  render={({ field }) => (
                    <select
                      id="create-listing-faculty"
                      value={field.value ?? "all"}
                      onChange={(e) =>
                        field.onChange(
                          e.target.value === "all" ? undefined : e.target.value,
                        )
                      }
                      className={cn(INPUT_CLASS, "px-3")}
                    >
                      {MAHIDOL_FACULTIES.map((fac) => (
                        <option key={fac} value={fac}>
                          {fac === "all" ? t.events.allFaculties : fac}
                        </option>
                      ))}
                    </select>
                  )}
                />
              </div>
            </div>
          </div>
        )}

        {/* Skills / Interests */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-listing-skills"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createListing.skillsLabel}
          </label>
          <input
            id="create-listing-skills"
            type="text"
            data-testid="create-listing-skills"
            value={skillsText}
            onChange={(e) => {
              setSkillsText(e.target.value);
              setValue("skillsNeeded", parseCommaList(e.target.value), {
                shouldValidate: true,
              });
            }}
            placeholder={t.createListing.skillsPlaceholder}
            aria-invalid={Boolean(errors.skillsNeeded)}
            className={INPUT_CLASS}
          />
          <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
            {t.createListing.skillsHint}
          </p>
          {errors.skillsNeeded && (
            <p
              role="alert"
              data-testid="create-listing-skills-error"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {localizeListingError(
                "skillsNeeded",
                extractArrayFieldError(errors.skillsNeeded),
                t,
              )}
            </p>
          )}
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-listing-description"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.createListing.descriptionLabel}
          </label>
          <textarea
            id="create-listing-description"
            rows={4}
            maxLength={2000}
            data-testid="create-listing-description"
            placeholder={t.createListing.descriptionPlaceholder}
            aria-invalid={Boolean(errors.description)}
            {...register("description")}
            className="w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30"
          />
          {errors.description && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {localizeListingError(
                "description",
                errors.description.message,
                t,
              )}
            </p>
          )}
        </div>

        {/* Status selector in Edit mode */}
        {isEditing && (
          <div className="space-y-1.5">
            <label
              htmlFor="edit-listing-status"
              className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.creatorCrud.listingStatusLabel}
            </label>
            <select
              id="edit-listing-status"
              data-testid="edit-listing-status"
              value={listingStatus === "closed" ? "closed" : "open"}
              onChange={(e) =>
                setListingStatus(
                  e.target.value === "closed" ? "closed" : "open",
                )
              }
              className={cn(INPUT_CLASS, "px-3 sm:max-w-[240px]")}
            >
              <option value="open">{t.connect.statusOpen}</option>
              <option value="closed">{t.connect.statusClosed}</option>
            </select>
          </div>
        )}
      </div>

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-slate-900/[0.08] bg-[#F6F8FB] px-5 py-3.5 dark:border-white/[0.08] dark:bg-[#09090B] sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
        >
          {t.createListing.cancel}
        </button>
        <button
          type="submit"
          data-testid="create-listing-submit"
          disabled={isSubmitting}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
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
                : t.createListing.submitting
              : isEditing
                ? t.creatorCrud.saveChanges
                : t.createListing.submit}
          </span>
        </button>
      </DialogFooter>
    </form>
  );
}

export function CreateConnectListingModal() {
  const { t } = useTranslation();
  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const defaultMode = useUiStore((s) => s.createListingDefaultMode);
  const editingListing = useUiStore((s) => s.editingListing);
  const closeCreateModal = useUiStore((s) => s.closeCreateModal);

  const isOpen = activeCreateModal === "listing";
  const isEditing = Boolean(editingListing);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeCreateModal();
      }}
    >
      <DialogContent
        data-testid="create-listing-modal"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08] sm:px-6">
          <DialogTitle className="text-lg font-medium tracking-[-0.01em] text-slate-900 dark:text-[#FAFAFA]">
            {isEditing
              ? t.creatorCrud.listingEditTitle
              : t.createListing.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {isEditing
              ? t.creatorCrud.listingEditDescription
              : t.createListing.modalDescription}
          </DialogDescription>
        </DialogHeader>

        {isOpen && (
          <CreateConnectListingForm
            key={
              editingListing
                ? `edit-${editingListing.id}-${editingListing.updatedAt}`
                : `create-${defaultMode ?? "casual"}`
            }
            initialMode={editingListing?.mode ?? defaultMode ?? "casual"}
            editingListing={editingListing}
            onClose={closeCreateModal}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
