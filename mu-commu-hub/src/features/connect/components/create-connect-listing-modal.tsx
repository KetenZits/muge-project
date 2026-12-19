"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { LoaderCircle, MapPin, Sparkles, Target } from "lucide-react";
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

function localizeListingError(
  field: keyof CreateConnectListingSchemaInput,
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.createListing.errors;
  if (field === "title") return err.titleShort;
  if (field === "description") return err.descriptionShort;
  if (field === "rolesNeeded") return err.rolesRequired;
  if (field === "deadlineAt") {
    return /future/i.test(rawMessage)
      ? err.deadlineFuture
      : err.deadlineRequired;
  }
  if (field === "location") return err.locationRequired;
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
        {/* Mode Switcher */}
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">
            {t.createListing.modeLabel}
          </legend>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              data-testid="create-listing-mode-casual"
              aria-pressed={selectedMode === "casual"}
              onClick={() => handleModeSwitch("casual")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-colors",
                selectedMode === "casual"
                  ? "border-mode-casual bg-mode-casual-tint/80 text-mode-casual-text"
                  : "border-border-subtle bg-canvas/70 text-ink hover:border-mode-casual/50 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25",
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                {t.createListing.casualTitle}
              </span>
              <span className="text-xs leading-relaxed opacity-90">
                {t.modes.casualDescription}
              </span>
            </button>

            <button
              type="button"
              data-testid="create-listing-mode-serious"
              aria-pressed={selectedMode === "serious"}
              onClick={() => handleModeSwitch("serious")}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-colors",
                selectedMode === "serious"
                  ? "border-mode-serious bg-mode-serious-tint/80 text-mode-serious-text"
                  : "border-border-subtle bg-canvas/70 text-ink hover:border-mode-serious/50 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/25",
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Target className="size-4 shrink-0" aria-hidden="true" />
                {t.createListing.seriousTitle}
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
            htmlFor="create-listing-title"
            className="block text-sm font-semibold text-ink"
          >
            {t.createListing.titleLabel}
          </label>
          <input
            id="create-listing-title"
            type="text"
            data-testid="create-listing-title"
            placeholder={
              selectedMode === "serious"
                ? t.createListing.titlePlaceholderSerious
                : t.createListing.titlePlaceholderCasual
            }
            aria-invalid={Boolean(errors.title)}
            {...register("title")}
            className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          {errors.title && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeListingError("title", errors.title.message, t)}
            </p>
          )}
        </div>

        {/* Category, Work Mode & Max Slots */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="create-listing-category"
              className="block text-sm font-semibold text-ink"
            >
              {t.createListing.categoryLabel}
            </label>
            <select
              id="create-listing-category"
              data-testid="create-listing-category"
              {...register("category")}
              className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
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
              className="block text-sm font-semibold text-ink"
            >
              {t.createListing.workModeLabel}
            </label>
            <select
              id="create-listing-workmode"
              data-testid="create-listing-workmode"
              {...register("workMode")}
              className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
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
              className="block text-sm font-semibold text-ink"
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
                  className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
                />
              )}
            />
            {errors.maxSlots && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {localizeListingError("maxSlots", errors.maxSlots.message, t)}
              </p>
            )}
          </div>
        </div>

        {/* Location + Salaya Chips */}
        <div className="space-y-2">
          <label
            htmlFor="create-listing-location"
            className="block text-sm font-semibold text-ink"
          >
            {t.createListing.locationLabel}
          </label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
              aria-hidden="true"
            />
            <input
              id="create-listing-location"
              type="text"
              data-testid="create-listing-location"
              placeholder={t.createListing.locationPlaceholder}
              aria-invalid={Boolean(errors.location)}
              {...register("location")}
              className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card py-2 pr-3.5 pl-10 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
            />
          </div>
          {errors.location && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {localizeListingError("location", errors.location.message, t)}
            </p>
          )}

          {selectedWorkMode !== "online" && (
            <div className="flex flex-wrap gap-1.5">
              {SALAYA_SPOTS.map((spot) => (
                <button
                  key={spot}
                  type="button"
                  onClick={() =>
                    setValue("location", spot, { shouldValidate: true })
                  }
                  className={cn(
                    "inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-semibold transition-colors",
                    currentLocation === spot
                      ? "border-[var(--accent-connect)] bg-[var(--tint-connect)] text-[var(--accent-connect-text)]"
                      : "border-border-subtle bg-canvas text-muted-ink hover:text-ink",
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
            className="space-y-4 rounded-[14px] border border-mode-serious-border bg-mode-serious-tint/30 p-4 dark:border-white/[0.10] dark:bg-white/[0.04]"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="create-listing-roles"
                className="block text-sm font-semibold text-mode-serious-text"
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
                className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-mode-serious dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
              />
              <p className="text-xs text-muted-ink">
                {t.createListing.rolesHint}
              </p>
              {errors.rolesNeeded && (
                <p
                  role="alert"
                  data-testid="create-listing-roles-error"
                  className="text-xs font-medium text-destructive"
                >
                  {localizeListingError(
                    "rolesNeeded",
                    errors.rolesNeeded.message,
                    t,
                  )}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="create-listing-deadline"
                  className="block text-sm font-semibold text-mode-serious-text"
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
                      className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm tabular-nums text-ink focus:border-mode-serious dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
                    />
                  )}
                />
                {errors.deadlineAt && (
                  <p
                    role="alert"
                    data-testid="create-listing-deadline-error"
                    className="text-xs font-medium text-destructive"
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
                  className="block text-sm font-semibold text-mode-serious-text"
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
                      className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-mode-serious dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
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
            className="block text-sm font-semibold text-ink"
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
            className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          <p className="text-xs text-muted-ink">{t.createListing.skillsHint}</p>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-listing-description"
            className="block text-sm font-semibold text-ink"
          >
            {t.createListing.descriptionLabel}
          </label>
          <textarea
            id="create-listing-description"
            rows={4}
            data-testid="create-listing-description"
            placeholder={t.createListing.descriptionPlaceholder}
            aria-invalid={Boolean(errors.description)}
            {...register("description")}
            className="w-full rounded-[8px] border border-input bg-surface-card px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          {errors.description && (
            <p role="alert" className="text-xs font-medium text-destructive">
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
              className="block text-sm font-semibold text-ink"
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
              className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-[var(--accent-connect)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40 sm:max-w-[240px]"
            >
              <option value="open">{t.connect.statusOpen}</option>
              <option value="closed">{t.connect.statusClosed}</option>
            </select>
          </div>
        )}
      </div>

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border-subtle bg-canvas/60 px-5 py-3.5 dark:bg-[#0D0D10] sm:px-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink hover:bg-canvas dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227]"
        >
          {t.createListing.cancel}
        </button>
        <button
          type="submit"
          data-testid="create-listing-submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-[var(--accent-connect)] px-5 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
        >
          {isSubmitting && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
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
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-card border border-border-subtle bg-surface-card p-0 sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b border-border-subtle px-5 py-4 pr-14 sm:px-6">
          <DialogTitle className="text-lg font-bold tracking-tight text-ink">
            {isEditing
              ? t.creatorCrud.listingEditTitle
              : t.createListing.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-ink">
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
