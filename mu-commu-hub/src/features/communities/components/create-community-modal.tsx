"use client";

import { useRef, useState } from "react";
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
  const [newlyUploadedUris, setNewlyUploadedUris] = useState<string[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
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

      setNewlyUploadedUris([]);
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

    setNewlyUploadedUris([]);
    bumpDataRevision();
    onClose();
    toast.success(t.creatorCrud.communityCreatedToast);
    router.push(`/communities/${encodeURIComponent(res.data.slug)}`, {
      scroll: false,
    });
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
        {/* Name */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-name"
            className="block text-sm font-semibold text-ink"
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
            className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-communities)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          {errors.name && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {t.creatorCrud.communityErrors.nameShort}
            </p>
          )}
        </div>

        {/* Category */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-category"
            className="block text-sm font-semibold text-ink"
          >
            {t.creatorCrud.communityCategoryLabel}
          </label>
          <select
            id="create-community-category"
            data-testid="create-community-category"
            {...register("category")}
            className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-sm text-ink focus:border-[var(--accent-communities)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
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
            className="block text-sm font-semibold text-ink"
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
            className="w-full rounded-[8px] border border-input bg-surface-card px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-[var(--accent-communities)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          {errors.description && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {t.creatorCrud.communityErrors.descriptionShort}
            </p>
          )}
        </div>

        {/* Tags */}
        <div className="space-y-1.5">
          <label
            htmlFor="create-community-tags"
            className="block text-sm font-semibold text-ink"
          >
            {t.creatorCrud.communityTagsLabel}
          </label>
          <input
            id="create-community-tags"
            type="text"
            data-testid="create-community-tags"
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              setValue("tags", parseTagList(e.target.value), {
                shouldValidate: true,
              });
            }}
            placeholder={t.creatorCrud.communityTagsPlaceholder}
            className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-communities)] dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40"
          />
          <p className="text-xs text-muted-ink">
            {t.creatorCrud.communityTagsHint}
          </p>
        </div>

        {/* Optional Cover Image */}
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-ink">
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
              <div className="relative h-40 w-full overflow-hidden rounded-[12px] border border-border-subtle bg-canvas">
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
                  className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-border-subtle bg-canvas px-3.5 text-xs font-semibold text-ink transition-colors hover:border-[var(--accent-communities)]/40 hover:bg-[var(--tint-communities)]/50 dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:border-white/20"
                >
                  <ImagePlus className="size-4" aria-hidden="true" />
                  <span>{t.createEvent.uploadImage}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-border-subtle bg-surface-card px-3.5 text-xs font-semibold text-destructive transition-colors hover:bg-red-50 dark:border-white/[0.10] dark:hover:bg-rose-500/15"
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
                className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-dashed border-input bg-canvas/80 px-4 text-sm font-semibold text-ink transition-colors hover:border-[var(--accent-communities)] hover:bg-[var(--tint-communities)]/50 hover:text-[var(--accent-communities-text)] dark:border-white/[0.15] dark:bg-[#18181B] dark:hover:border-white/30 dark:hover:text-white"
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

      <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border-subtle bg-canvas/60 px-5 py-3.5 dark:bg-[#0D0D10] sm:px-6">
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-border-subtle bg-surface-card px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas dark:border-white/[0.10] dark:bg-[#18181B] dark:hover:bg-[#222227]"
        >
          {t.creatorCrud.cancel}
        </button>
        <button
          type="submit"
          data-testid="create-community-submit"
          disabled={isSubmitting || uploadingImage}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-[var(--accent-communities)] px-5 text-sm font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:opacity-100"
        >
          {isSubmitting && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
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
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-card border border-border-subtle bg-surface-card p-0 sm:max-w-xl"
      >
        <DialogHeader className="shrink-0 border-b border-border-subtle px-5 py-4 pr-14 sm:px-6">
          <DialogTitle className="text-lg font-bold tracking-tight text-ink">
            {isEditing
              ? t.creatorCrud.communityEditTitle
              : t.creatorCrud.communityCreateTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-ink">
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
