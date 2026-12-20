"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { ImagePlus, LoaderCircle, Pin, X } from "lucide-react";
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
  createCommunityPostSchema,
  type CreateCommunityPostSchemaInput,
} from "@/lib/validation";
import type { TranslationDictionary } from "@/locales";
import { communityService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { Community } from "@/types";

const MAX_POST_PHOTOS = 4;

const INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30";

function localizePostError(
  field: keyof CreateCommunityPostSchemaInput,
  rawMessage: string | undefined,
  t: TranslationDictionary,
): string | undefined {
  if (!rawMessage) return undefined;
  const err = t.createPost.errors;
  if (field === "communityId") return err.communityRequired;
  if (field === "title") {
    return /140/i.test(rawMessage) ? err.titleLong : err.titleShort;
  }
  if (field === "content") {
    return /3,000|3000/i.test(rawMessage) ? err.contentLong : err.contentShort;
  }
  if (field === "imageUrls") return err.maxImages;
  return rawMessage;
}

function UploadedPhotoPreview({
  uri,
  index,
  onRemove,
}: {
  uri: string;
  index: number;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const resolved = useMediaUrl(uri);

  return (
    <div
      data-testid="create-post-image-preview"
      className="relative aspect-[4/3] overflow-hidden rounded-[10px] border border-slate-900/[0.08] bg-[#F4F6F9] dark:border-white/[0.08] dark:bg-[#18181B]"
    >
      {resolved && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolved}
          alt={`${t.createPost.imagesLabel} ${index + 1}`}
          className="size-full object-cover"
        />
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={t.createPost.removePhoto}
        className="absolute top-1.5 right-1.5 inline-flex size-8 items-center justify-center rounded-[6px] bg-zinc-950/85 text-white transition-colors duration-150 hover:bg-zinc-950"
      >
        <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}

export function CreateCommunityPostModal() {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();

  const activeCreateModal = useUiStore((s) => s.activeCreateModal);
  const createPostDefaultCommunityId = useUiStore(
    (s) => s.createPostDefaultCommunityId,
  );
  const editingPost = useUiStore((s) => s.editingPost);
  const closeCreateModal = useUiStore((s) => s.closeCreateModal);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const currentUser = useAuthStore((s) => s.currentUser);

  const isOpen = activeCreateModal === "post";
  const isEditing = Boolean(editingPost);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newlyUploadedUris, setNewlyUploadedUris] = useState<string[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateCommunityPostSchemaInput>({
    resolver: zodResolver(createCommunityPostSchema),
    defaultValues: {
      communityId: "",
      title: "",
      content: "",
      imageUrls: [],
      isPinned: false,
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const currentUserId = currentUser?.id ?? "u0";
    void Promise.all([
      communityService.listCommunities({ pageSize: 50, sortBy: "popular" }),
      communityService.listCommunities({
        memberId: currentUserId,
        pageSize: 50,
      }),
    ]).then(([allRes, joinedRes]) => {
      if (cancelled) return;
      const all = allRes.success ? allRes.data.items : [];
      const joined = joinedRes.success ? joinedRes.data.items : [];
      setCommunities(all);
      setNewlyUploadedUris([]);

      if (editingPost) {
        reset({
          communityId: editingPost.communityId,
          title: editingPost.title,
          content: editingPost.content,
          imageUrls: [...editingPost.imageUrls],
          isPinned: editingPost.isPinned,
        });
        return;
      }

      const defaultId =
        createPostDefaultCommunityId ||
        joined[0]?.id ||
        all[0]?.id ||
        "";

      reset({
        communityId: defaultId,
        title: "",
        content: "",
        imageUrls: [],
        isPinned: false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, createPostDefaultCommunityId, editingPost, currentUser?.id, reset]);

  const titleValue = useWatch({ control, name: "title" }) ?? "";
  const contentValue = useWatch({ control, name: "content" }) ?? "";
  const imageUrls = useWatch({ control, name: "imageUrls" }) ?? [];

  const handleFilesSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selectedFiles.length === 0) return;

    const current = getValues("imageUrls") ?? [];
    const remainingSlots = MAX_POST_PHOTOS - current.length;
    if (remainingSlots <= 0) {
      toast.error(t.createPost.maxImagesToast);
      return;
    }

    const toProcess = selectedFiles.slice(0, remainingSlots);
    if (selectedFiles.length > remainingSlots) {
      toast.info(t.createPost.maxImagesToast);
    }

    setUploadingImage(true);
    try {
      const addedUris: string[] = [];
      for (const file of toProcess) {
        const uri = await uploadImage(file, "gallery");
        addedUris.push(uri);
      }
      setNewlyUploadedUris((prev) => [...prev, ...addedUris]);
      setValue("imageUrls", [...current, ...addedUris], {
        shouldValidate: true,
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.createPost.imageErrorToast,
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    const current = getValues("imageUrls") ?? [];
    const removed = current[index];
    const next = current.filter((_, idx) => idx !== index);
    setValue("imageUrls", next, { shouldValidate: true });
    if (
      removed &&
      newlyUploadedUris.includes(removed) &&
      isManagedMediaUri(removed)
    ) {
      setNewlyUploadedUris((prev) => prev.filter((u) => u !== removed));
      void deleteImage(removed);
    }
  };

  const handleDialogClose = (open: boolean) => {
    if (!open) {
      for (const uri of newlyUploadedUris) {
        if (isManagedMediaUri(uri)) {
          void deleteImage(uri);
        }
      }
      setNewlyUploadedUris([]);
      closeCreateModal();
    }
  };

  const onSubmit = async (values: CreateCommunityPostSchemaInput) => {
    if (editingPost) {
      const res = await communityService.updatePost(editingPost.id, {
        title: values.title,
        content: values.content,
        imageUrls: values.imageUrls,
        isPinned: values.isPinned,
      });
      if (!res.success) {
        toast.error(res.error.message || t.creatorCrud.postUpdateErrorToast);
        return;
      }

      setNewlyUploadedUris([]);
      bumpDataRevision();
      closeCreateModal();
      toast.success(t.creatorCrud.postUpdatedToast);
      return;
    }

    const res = await communityService.createPost(values);
    if (!res.success) {
      toast.error(res.error.message || t.createPost.createErrorToast);
      return;
    }

    setNewlyUploadedUris([]);
    const targetCommunity = communities.find((c) => c.id === values.communityId);
    bumpDataRevision();
    closeCreateModal();
    toast.success(t.createPost.createdToast);

    if (targetCommunity) {
      const targetPath = `/communities/${targetCommunity.slug}`;
      if (pathname !== targetPath) {
        router.push(`${targetPath}?tab=board`, { scroll: false });
      } else {
        router.replace(`${targetPath}?tab=board`, { scroll: false });
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleDialogClose}>
      <DialogContent
        data-testid="create-post-modal"
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] sm:max-w-xl"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08] sm:px-6">
          <DialogTitle className="text-lg font-medium tracking-[-0.01em] text-slate-900 dark:text-[#FAFAFA]">
            {isEditing ? t.creatorCrud.postEditTitle : t.createPost.modalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {isEditing
              ? t.creatorCrud.postEditDescription
              : t.createPost.modalDescription}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Community Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="create-post-community"
                className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
              >
                {t.createPost.communityLabel}
              </label>
              <select
                id="create-post-community"
                data-testid="create-post-community"
                disabled={isEditing}
                aria-invalid={Boolean(errors.communityId)}
                {...register("communityId")}
                className={`${INPUT_CLASS} px-3 disabled:opacity-65`}
              >
                {communities.map((comm) => (
                  <option key={comm.id} value={comm.id}>
                    {comm.name}
                  </option>
                ))}
              </select>
              {errors.communityId && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {localizePostError("communityId", errors.communityId.message, t)}
                </p>
              )}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="create-post-title"
                  className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                >
                  {t.createPost.titleLabel}
                </label>
                <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                  {titleValue.length} / 140
                </span>
              </div>
              <input
                id="create-post-title"
                type="text"
                maxLength={140}
                data-testid="create-post-title"
                placeholder={t.createPost.titlePlaceholder}
                aria-invalid={Boolean(errors.title)}
                {...register("title")}
                className={INPUT_CLASS}
              />
              {errors.title && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {localizePostError("title", errors.title.message, t)}
                </p>
              )}
            </div>

            {/* Content */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="create-post-content"
                  className="block text-sm font-medium text-slate-900 dark:text-[#FAFAFA]"
                >
                  {t.createPost.contentLabel}
                </label>
                <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                  {contentValue.length} / 3,000
                </span>
              </div>
              <textarea
                id="create-post-content"
                rows={4}
                maxLength={3000}
                data-testid="create-post-content"
                placeholder={t.createPost.contentPlaceholder}
                aria-invalid={Boolean(errors.content)}
                {...register("content")}
                className="w-full rounded-[8px] border border-slate-900/[0.10] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition-[border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:outline-none dark:border-white/[0.10] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.18] dark:focus:border-white/30"
              />
              {errors.content && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {localizePostError("content", errors.content.message, t)}
                </p>
              )}
            </div>

            {/* Multi-Image Uploader (up to 4) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                  {t.createPost.imagesLabel}
                </span>
                <span className="text-xs font-normal tabular-nums text-slate-500 dark:text-[#85858B]">
                  {imageUrls.length} / {MAX_POST_PHOTOS}
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                data-testid="create-post-image-input"
                onChange={(e) => {
                  void handleFilesSelected(e);
                }}
                className="sr-only"
              />

              {imageUrls.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {imageUrls.map((uri, idx) => (
                    <UploadedPhotoPreview
                      key={`${uri}-${idx}`}
                      uri={uri}
                      index={idx}
                      onRemove={() => handleRemovePhoto(idx)}
                    />
                  ))}
                </div>
              )}

              {imageUrls.length < MAX_POST_PHOTOS && (
                <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3">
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
                      <ImagePlus
                        className="size-4"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {uploadingImage
                        ? t.createPost.uploadingPhoto
                        : t.createPost.addPhotos}
                    </span>
                  </button>
                  <span className="text-xs font-normal text-slate-500 dark:text-[#85858B]">
                    {t.createPost.imagesHint}
                  </span>
                </div>
              )}

              {errors.imageUrls && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {localizePostError("imageUrls", errors.imageUrls.message, t)}
                </p>
              )}
            </div>

            {/* Optional Pin Toggle */}
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[10px] border border-slate-900/[0.08] bg-[#F6F8FB] px-3.5 py-3 dark:border-white/[0.08] dark:bg-[#18181B]">
              <input
                type="checkbox"
                data-testid="create-post-pin-checkbox"
                {...register("isPinned")}
                className="mt-0.5 size-4 rounded border-slate-300 accent-[#17468C] dark:border-zinc-700 dark:accent-white"
              />
              <span className="min-w-0 space-y-0.5">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
                  <Pin
                    className="size-3.5 text-[#17468C] dark:text-zinc-300"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {t.createPost.pinLabel}
                </span>
                <span className="block text-xs font-normal text-slate-500 dark:text-[#85858B]">
                  {t.createPost.pinDescription}
                </span>
              </span>
            </label>
          </div>

          <DialogFooter className="m-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-slate-900/[0.08] bg-[#F6F8FB] px-5 py-3.5 dark:border-white/[0.08] dark:bg-[#09090B] sm:px-6">
            <button
              type="button"
              onClick={() => handleDialogClose(false)}
              className="inline-flex h-10 items-center justify-center rounded-[10px] border border-slate-900/[0.10] bg-white px-4 text-sm font-medium text-slate-800 transition-colors duration-150 hover:bg-[#F4F6F9] dark:border-white/[0.10] dark:bg-[#18181B] dark:text-zinc-200 dark:hover:bg-[#222226]"
            >
              {t.createPost.cancel}
            </button>
            <button
              type="submit"
              data-testid="create-post-submit"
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
                    : t.createPost.submitting
                  : isEditing
                    ? t.creatorCrud.saveChanges
                    : t.createPost.submit}
              </span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
