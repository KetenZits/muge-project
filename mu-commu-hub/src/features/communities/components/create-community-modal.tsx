"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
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
import {
  COMMUNITY_CATEGORIES,
  createCommunitySchema,
  type CreateCommunitySchemaInput,
} from "@/lib/validation";
import { communityService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type { Community } from "@/types";

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30";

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

function parseTagList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part.trim().replace(/^#/, "");
    if (!cleaned) continue;
    const key = cleaned.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 8) break;
  }
  return out;
}

function CommunityFormContent({
  editingCommunity,
  onClose,
}: {
  editingCommunity: Community | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const isEditing = Boolean(editingCommunity);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadedUrisRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Clean up any newly uploaded, unsaved cover on X / Escape / backdrop / route dismiss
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
  const [tagsText, setTagsText] = useState(
    editingCommunity ? editingCommunity.tags.join(", ") : "",
  );

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateCommunitySchemaInput>({
    resolver: zodResolver(createCommunitySchema),
    defaultValues: editingCommunity
      ? {
          name: editingCommunity.name,
          description: editingCommunity.description,
          category: editingCommunity.category,
          coverImageUrl: editingCommunity.coverImageUrl,
          tags: [...editingCommunity.tags],
        }
      : {
          name: "",
          description: "",
          category: "lifestyle",
          coverImageUrl: null,
          tags: [],
        },
  });

  const coverImageUrl = useWatch({ control, name: "coverImageUrl" });
  const coverPreviewUrl = useMediaUrl(coverImageUrl);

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

  const onSubmit = async (values: CreateCommunitySchemaInput) => {
    const payload: CreateCommunitySchemaInput = {
      ...values,
      tags: parseTagList(tagsText),
    };

    if (editingCommunity) {
      const res = await communityService.updateCommunity(
        editingCommunity.id,
        payload,
      );
      if (!res.success) {
        toast.error(
          res.error.message || t.creatorCrud.communityUpdateErrorToast,
        );
        return;
      }

      pendingUploadedUrisRef.current.clear();
      bumpDataRevision();
      onClose();
      toast.success(t.creatorCrud.communityUpdatedToast);
      return;
    }

    const res = await communityService.createCommunity(payload);
    if (!res.success) {
      toast.error(res.error.message || t.creatorCrud.communityCreateErrorToast);
      return;
    }

    pendingUploadedUrisRef.current.clear();
    bumpDataRevision();
    onClose();
    toast.success(t.creatorCrud.communityCreatedToast);
    router.push(`/communities/${encodeURIComponent(res.data.slug)}`, {
      scroll: false,
    });
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
        {/* Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-name"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.creatorCrud.communityNameLabel}
          </label>
          <input
            id="create-community-name"
            type="text"
            maxLength={80}
            data-testid="create-community-name"
            placeholder={t.creatorCrud.communityNamePlaceholder}
            aria-invalid={Boolean(errors.name)}
            {...register("name")}
            className={INPUT_CLASS}
          />
          {errors.name && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {errors.name.message &&
              /fewer|at most|max/i.test(errors.name.message)
                ? errors.name.message
                : t.creatorCrud.communityErrors.nameShort}
            </p>
          )}
        </div>

        {/* Category */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-category"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.creatorCrud.communityCategoryLabel}
          </label>
          <select
            id="create-community-category"
            data-testid="create-community-category"
            {...register("category")}
            className={`${INPUT_CLASS} px-3`}
          >
            {COMMUNITY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t.communities.categories[cat]}
              </option>
            ))}
          </select>
        </div>

        {/* Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-description"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.creatorCrud.communityDescriptionLabel}
          </label>
          <textarea
            id="create-community-description"
            rows={4}
            maxLength={1000}
            data-testid="create-community-description"
            placeholder={t.creatorCrud.communityDescriptionPlaceholder}
            aria-invalid={Boolean(errors.description)}
            {...register("description")}
            className="w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30"
          />
          {errors.description && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {errors.description.message &&
              /fewer|at most|max/i.test(errors.description.message)
                ? errors.description.message
                : t.creatorCrud.communityErrors.descriptionShort}
            </p>
          )}
        </div>

        {/* Tags */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-tags"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.creatorCrud.communityTagsLabel}
          </label>
          <input
            id="create-community-tags"
            type="text"
            maxLength={260}
            data-testid="create-community-tags"
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              setValue("tags", parseTagList(e.target.value), {
                shouldValidate: true,
              });
            }}
            placeholder={t.creatorCrud.communityTagsPlaceholder}
            aria-invalid={Boolean(errors.tags)}
            className={INPUT_CLASS}
          />
          <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
            {t.creatorCrud.communityTagsHint}
          </p>
          {errors.tags && (
            <p
              role="alert"
              data-testid="create-community-tags-error"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {extractArrayFieldError(errors.tags)}
            </p>
          )}
        </div>

        {/* Optional Cover Image */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
            {t.creatorCrud.communityCoverLabel}
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            data-testid="create-community-cover-input"
            onChange={(e) => {
              void handleImageSelected(e);
            }}
            className="sr-only"
          />

          {coverPreviewUrl ? (
            <div className="space-y-2">
              <div className="relative h-40 w-full overflow-hidden rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverPreviewUrl}
                  alt={t.creatorCrud.communityCoverLabel}
                  className="size-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
                >
                  <ImagePlus className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>{t.createEvent.uploadImage}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-rose-600/20 bg-white px-3.5 text-sm font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#18181B] dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="size-4" strokeWidth={1.5} aria-hidden="true" />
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
                className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-dashed border-slate-900/20 bg-[#F6F8FB] px-4 text-sm font-medium text-slate-700 transition-colors duration-150 hover:border-[#17468C]/45 hover:bg-[#EDF3FB] hover:text-[#17468C] dark:border-white/[0.16] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:border-white/30 dark:hover:text-[#FAFAFA]"
              >
                {uploadingImage ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : (
                  <ImagePlus className="size-4" strokeWidth={1.5} aria-hidden="true" />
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

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-slate-900/[0.08] bg-[#F6F8FB] px-5 py-3.5 dark:border-white/[0.08] dark:bg-[#09090B] sm:px-6">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex h-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
        >
          {t.creatorCrud.cancel}
        </button>
        <button
          type="submit"
          data-testid="create-community-submit"
          disabled={isSubmitting || uploadingImage}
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
                : t.creatorCrud.communityCreating
              : isEditing
                ? t.creatorCrud.saveChanges
                : t.creatorCrud.communityCreateSubmit}
          </span>
        </button>
      </DialogFooter>
    </form>
  );
}

export function CreateCommunityModal() {
  const { t } = useTranslation();
  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const editingCommunity = useUiStore((s) => s.editingCommunity);
  const closeCreateModal = useUiStore((s) => s.closeCreateModal);

  const isOpen = activeCreateModal === "community";
  const isEditing = Boolean(editingCommunity);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeCreateModal();
      }}
    >
      <DialogContent
        data-testid="create-community-modal"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] sm:max-w-xl"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08] sm:px-6">
          <DialogTitle className="text-lg font-medium tracking-[-0.01em] text-slate-900 dark:text-[#FAFAFA]">
            {isEditing
              ? t.creatorCrud.communityEditTitle
              : t.creatorCrud.communityCreateTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {isEditing
              ? t.creatorCrud.communityEditDescription
              : t.creatorCrud.communityCreateDescription}
          </DialogDescription>
        </DialogHeader>

        {isOpen && (
          <CommunityFormContent
            key={
              editingCommunity
                ? `edit-${editingCommunity.id}-${editingCommunity.updatedAt}`
                : "create-community"
            }
            editingCommunity={editingCommunity}
            onClose={closeCreateModal}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
