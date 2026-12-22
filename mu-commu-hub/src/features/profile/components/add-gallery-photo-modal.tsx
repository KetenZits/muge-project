"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, LoaderCircle } from "lucide-react";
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
import { addGalleryItemSchema, updateGalleryItemSchema } from "@/lib/validation";
import { userService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type { GalleryItem } from "@/types";

export interface AddGalleryPhotoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (item: GalleryItem) => void;
  editingItem?: GalleryItem | null;
  onUpdated?: (item: GalleryItem) => void;
}

function parseTags(raw: string): string[] {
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

function AddGalleryPhotoForm({
  editingItem,
  onClose,
  onAdded,
  onUpdated,
}: {
  editingItem?: GalleryItem | null;
  onClose: () => void;
  onAdded: (item: GalleryItem) => void;
  onUpdated?: (item: GalleryItem) => void;
}) {
  const { t } = useTranslation();
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const newlyUploadedUrisRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);
  const isEditing = Boolean(editingItem);

  // Clean up any newly uploaded, unsaved gallery photos on X / Escape / backdrop / route dismiss
  useEffect(() => {
    isMountedRef.current = true;
    const pendingUris = newlyUploadedUrisRef.current;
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

  const [imageUri, setImageUri] = useState<string>(editingItem?.imageUrl ?? "");
  const [caption, setCaption] = useState(editingItem?.caption ?? "");
  const [tagsText, setTagsText] = useState(
    editingItem ? editingItem.tags.join(", ") : "",
  );
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewUrl = useMediaUrl(imageUri);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const previous = imageUri;
      const nextUri = await uploadImage(file, "gallery");
      if (!isMountedRef.current) {
        if (isManagedMediaUri(nextUri)) {
          void deleteImage(nextUri);
        }
        return;
      }
      newlyUploadedUrisRef.current.add(nextUri);
      setImageUri(nextUri);
      if (
        previous &&
        newlyUploadedUrisRef.current.has(previous) &&
        isManagedMediaUri(previous)
      ) {
        newlyUploadedUrisRef.current.delete(previous);
        void deleteImage(previous);
      }
    } catch (err) {
      if (isMountedRef.current) {
        toast.error(
          err instanceof Error ? err.message : t.gallery.addErrorToast,
        );
      }
    } finally {
      if (isMountedRef.current) {
        setUploading(false);
      }
    }
  };

  const handleCancel = () => {
    for (const uri of newlyUploadedUrisRef.current) {
      if (isManagedMediaUri(uri)) {
        void deleteImage(uri);
      }
    }
    newlyUploadedUrisRef.current.clear();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!imageUri) {
      setError(t.gallery.photoRequiredError);
      return;
    }

    if (editingItem) {
      const payload = {
        imageUrl: imageUri,
        caption: caption.trim(),
        tags: parseTags(tagsText),
      };
      const parsed = updateGalleryItemSchema.safeParse(payload);
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ??
            t.creatorCrud.galleryUpdateErrorToast,
        );
        return;
      }

      setSubmitting(true);
      setError(null);
      try {
        const res = await userService.updateGalleryItem(
          editingItem.id,
          parsed.data,
        );
        if (!res.success) {
          setError(res.error.message || t.creatorCrud.galleryUpdateErrorToast);
          toast.error(
            res.error.message || t.creatorCrud.galleryUpdateErrorToast,
          );
          return;
        }

        newlyUploadedUrisRef.current.clear();
        onUpdated?.(res.data);
        bumpDataRevision();
        onClose();
        toast.success(t.creatorCrud.galleryUpdatedToast);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const payload = {
      imageUrl: imageUri,
      caption: caption.trim(),
      tags: parseTags(tagsText),
    };

    const parsed = addGalleryItemSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t.gallery.addErrorToast);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await userService.addGalleryItem(parsed.data);
      if (!res.success) {
        setError(res.error.message || t.gallery.addErrorToast);
        toast.error(res.error.message || t.gallery.addErrorToast);
        return;
      }

      newlyUploadedUrisRef.current.clear();
      onAdded(res.data);
      bumpDataRevision();
      onClose();
      toast.success(t.gallery.addedToast);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          data-testid="add-gallery-file-input"
          onChange={(e) => {
            void handleFileChange(e);
          }}
          className="sr-only"
        />

        {/* Square Preview / Upload Area */}
        {previewUrl ? (
          <div className="space-y-3">
            <div className="mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-[12px] border border-slate-900/[0.08] bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={t.gallery.modalTitle}
                data-testid="add-gallery-preview"
                className="size-full object-cover"
              />
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-slate-900/[0.10] bg-[#F4F6F9] px-4 text-xs font-medium text-slate-800 transition-colors duration-150 hover:bg-[#E9EEF5] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
              >
                <ImagePlus
                  className="size-4 text-slate-500 dark:text-[#85858B]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{t.gallery.changePhoto}</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-44 w-full flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-slate-900/[0.16] bg-[#F4F6F9]/70 p-6 text-center transition-colors duration-150 hover:border-[#17468C]/50 hover:bg-[#F4F6F9] dark:border-white/[0.14] dark:bg-[#18181B] dark:hover:border-white/30 dark:hover:bg-[#222226]"
          >
            {uploading ? (
              <LoaderCircle
                className="size-6 animate-spin text-slate-600 dark:text-zinc-300"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            ) : (
              <ImagePlus
                className="size-6 text-slate-500 dark:text-[#85858B]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
            )}
            <span className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
              {uploading ? t.gallery.uploadingPhoto : t.gallery.choosePhoto}
            </span>
            <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
              {t.gallery.photoHint}
            </span>
          </button>
        )}

        {/* Caption */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="gallery-caption-input"
              className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
            >
              {t.gallery.captionLabel}
            </label>
            <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
              {caption.length} / 300
            </span>
          </div>
          <textarea
            id="gallery-caption-input"
            rows={3}
            maxLength={300}
            data-testid="add-gallery-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t.gallery.captionPlaceholder}
            className="w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:focus:border-white/30"
          />
        </div>

        {/* Tags */}
        <div className="space-y-2">
          <label
            htmlFor="gallery-tags-input"
            className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
          >
            {t.gallery.tagsLabel}
          </label>
          <input
            id="gallery-tags-input"
            type="text"
            data-testid="add-gallery-tags"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder={t.gallery.tagsPlaceholder}
            className="h-11 w-full rounded-[8px] border border-slate-900/[0.12] bg-[#F4F6F9]/60 px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:focus:border-white/30"
          />
          <p className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
            {t.gallery.tagsHint}
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        )}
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
          data-testid="add-gallery-submit"
          disabled={submitting || uploading}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#17468C] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#0F3672] active:scale-[0.98] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {submitting && (
            <LoaderCircle
              className="size-4 animate-spin"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          )}
          <span>
            {submitting
              ? isEditing
                ? t.creatorCrud.savingChanges
                : t.gallery.publishingPhoto
              : isEditing
                ? t.creatorCrud.saveChanges
                : t.gallery.publishPhoto}
          </span>
        </button>
      </DialogFooter>
    </form>
  );
}

export function AddGalleryPhotoModal({
  open,
  onOpenChange,
  onAdded,
  editingItem = null,
  onUpdated,
}: AddGalleryPhotoModalProps) {
  const { t } = useTranslation();
  const isEditing = Boolean(editingItem);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="add-gallery-modal"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08] sm:px-6">
          <DialogTitle className="text-base font-medium text-slate-900 dark:text-[#FAFAFA]">
            {isEditing ? t.creatorCrud.galleryEditTitle : t.gallery.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {isEditing
              ? t.creatorCrud.galleryEditDescription
              : t.gallery.modalDescription}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <AddGalleryPhotoForm
            key={
              editingItem
                ? `edit-gal-${editingItem.id}-${editingItem.updatedAt}`
                : "add-gal"
            }
            editingItem={editingItem}
            onClose={() => onOpenChange(false)}
            onAdded={onAdded}
            onUpdated={onUpdated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
