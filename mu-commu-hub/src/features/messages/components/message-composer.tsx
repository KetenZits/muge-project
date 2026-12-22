"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ImagePlus,
  LoaderCircle,
  SendHorizontal,
  Smile,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import {
  deleteImage,
  isManagedMediaUri,
  uploadImage,
} from "@/lib/media/media-adapter";
import { sendMessageSchema } from "@/lib/validation";
import { chatService } from "@/services";
import type { EntityId, Message } from "@/types";

const EmojiPickerPopover = dynamic(
  () =>
    import("./emoji-picker-popover").then((m) => m.EmojiPickerPopover),
  {
    ssr: false,
    loading: () => (
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-500 dark:text-[#85858B]"
      >
        <Smile className="size-4" strokeWidth={1.5} />
      </span>
    ),
  },
);

export interface MessageComposerProps {
  conversationId: EntityId;
  initialDraft: string;
  onDraftChange: (conversationId: EntityId, text: string) => void;
  onMessageSent: (message: Message) => void;
}

export function MessageComposer({
  conversationId,
  initialDraft,
  onDraftChange,
  onMessageSent,
}: MessageComposerProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stagedImageUriRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<string | null>(null);
  const onDraftChangeRef = useRef(onDraftChange);

  useEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  }, [onDraftChange]);

  const [text, setText] = useState(initialDraft);
  const [attachedImageUri, setAttachedImageUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [emojiPickerLoaded, setEmojiPickerLoaded] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  // Clean up any staged, unsent chat attachment and flush debounced drafts on unmount / page unload
  useEffect(() => {
    isMountedRef.current = true;
    const flushPendingDraft = () => {
      if (draftTimerRef.current !== null) {
        clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      if (pendingDraftRef.current !== null) {
        const draftToSave = pendingDraftRef.current;
        pendingDraftRef.current = null;
        onDraftChangeRef.current(conversationId, draftToSave);
      }
    };

    window.addEventListener("pagehide", flushPendingDraft);
    window.addEventListener("beforeunload", flushPendingDraft);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener("pagehide", flushPendingDraft);
      window.removeEventListener("beforeunload", flushPendingDraft);
      flushPendingDraft();
      const unsent = stagedImageUriRef.current;
      if (unsent && isManagedMediaUri(unsent)) {
        void deleteImage(unsent);
      }
      stagedImageUriRef.current = null;
    };
  }, [conversationId]);

  const previewUrl = useMediaUrl(attachedImageUri);

  const syncTextareaHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  };

  const scheduleDraftSave = (next: string) => {
    pendingDraftRef.current = next;
    if (draftTimerRef.current !== null) {
      clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = setTimeout(() => {
      draftTimerRef.current = null;
      const draftToSave = pendingDraftRef.current;
      pendingDraftRef.current = null;
      if (draftToSave !== null) {
        onDraftChangeRef.current(conversationId, draftToSave);
      }
    }, 250);
  };

  const handleTextChange = (next: string, el?: HTMLTextAreaElement | null) => {
    setText(next);
    scheduleDraftSave(next);
    syncTextareaHeight(el ?? textareaRef.current);
  };

  const handleInsertEmoji = (emoji: string) => {
    const next = `${text}${emoji}`;
    setText(next);
    scheduleDraftSave(next);
    setEmojiOpen(false);
    textareaRef.current?.focus();
    window.requestAnimationFrame(() => syncTextareaHeight(textareaRef.current));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploading(true);
    try {
      const previous = stagedImageUriRef.current;
      const uri = await uploadImage(file, "chat-media");
      if (!isMountedRef.current) {
        if (isManagedMediaUri(uri)) {
          void deleteImage(uri);
        }
        return;
      }
      stagedImageUriRef.current = uri;
      setAttachedImageUri(uri);
      if (previous && isManagedMediaUri(previous)) {
        void deleteImage(previous);
      }
    } catch (err) {
      if (isMountedRef.current) {
        toast.error(
          err instanceof Error ? err.message : t.messages.uploadErrorToast,
        );
      }
    } finally {
      if (isMountedRef.current) {
        setUploading(false);
      }
    }
  };

  const handleRemoveAttachment = () => {
    const staged = stagedImageUriRef.current;
    if (staged && isManagedMediaUri(staged)) {
      void deleteImage(staged);
    }
    stagedImageUriRef.current = null;
    setAttachedImageUri(null);
  };

  const handleSend = async () => {
    if (sending || uploading) return;

    const payload = {
      conversationId,
      content: text.trim(),
      ...(attachedImageUri ? { imageUrl: attachedImageUri } : {}),
    };

    const parsed = sendMessageSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(t.messages.emptyMessageError);
      return;
    }

    setSending(true);
    try {
      const res = await chatService.sendMessage(parsed.data);
      if (!res.success) {
        toast.error(res.error.message || t.messages.sendErrorToast);
        return;
      }

      stagedImageUriRef.current = null;
      if (draftTimerRef.current !== null) {
        clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      pendingDraftRef.current = null;
      setText("");
      setAttachedImageUri(null);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
      onDraftChange(conversationId, "");
      onMessageSent(res.data);
      textareaRef.current?.focus();
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const canSend =
    (text.trim().length > 0 || Boolean(attachedImageUri)) &&
    !uploading &&
    !sending;

  return (
    <div className="shrink-0 border-t border-slate-900/[0.08] bg-white px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/[0.08] dark:bg-[#111114] sm:px-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        data-testid="chat-image-input"
        onChange={(e) => {
          void handleFileChange(e);
        }}
        className="sr-only"
      />

      {/* Inline Staged Image Attachment Preview */}
      {previewUrl && (
        <div
          data-testid="chat-attachment-preview"
          className="mb-2.5 flex items-center gap-3 rounded-[12px] border border-slate-900/[0.08] bg-[#F6F8FB] p-2 dark:border-white/[0.08] dark:bg-[#18181B]"
        >
          <div className="size-14 shrink-0 overflow-hidden rounded-[8px] border border-slate-900/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111114]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={t.messages.attachPhoto}
              className="size-full object-cover"
            />
          </div>
          <p className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600 dark:text-zinc-300">
            {t.messages.attachPhoto}
          </p>
          <button
            type="button"
            onClick={handleRemoveAttachment}
            aria-label={t.messages.removeAttachment}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] text-slate-500 transition-colors duration-150 hover:bg-white hover:text-rose-600 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-rose-400"
          >
            <X className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Concentric Composer Shell: 16px outer, 6px padding -> 10px inner controls */}
      <div className="flex items-end gap-1.5 rounded-[16px] border border-slate-900/[0.10] bg-[#F4F6F9] p-1.5 transition-[background-color,border-color] duration-150 focus-within:border-[#17468C] focus-within:bg-white dark:border-white/[0.08] dark:bg-[#18181B] dark:focus-within:border-white/30">
        {/* Left Inline Triggers: Emoji (lazy-loaded on first click) + Photo */}
        {emojiPickerLoaded ? (
          <EmojiPickerPopover
            open={emojiOpen}
            onOpenChange={setEmojiOpen}
            onSelect={handleInsertEmoji}
            label={t.messages.emojiPickerLabel}
          />
        ) : (
          <button
            type="button"
            aria-label={t.messages.emojiPickerLabel}
            data-testid="chat-emoji-trigger"
            onClick={() => {
              setEmojiPickerLoaded(true);
              setEmojiOpen(true);
            }}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-500 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
          >
            <Smile className="size-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          disabled={uploading || sending}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t.messages.attachPhoto}
          data-testid="chat-attach-btn"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-500 transition-colors duration-150 hover:bg-white hover:text-slate-900 disabled:opacity-45 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
        >
          {uploading ? (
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
        </button>

        {/* Center Auto-Growing Borderless Textarea */}
        <textarea
          ref={textareaRef}
          rows={1}
          maxLength={2000}
          data-testid="chat-composer-input"
          value={text}
          onChange={(e) => handleTextChange(e.target.value, e.target)}
          onKeyDown={handleKeyDown}
          placeholder={t.messages.composerPlaceholder}
          aria-label={t.messages.composerPlaceholder}
          className="max-h-28 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-[#FAFAFA] dark:placeholder:text-[#85858B]"
        />

        {/* Right Solid Send Button Inside Bar */}
        <button
          type="button"
          disabled={!canSend}
          data-testid="chat-send-btn"
          aria-label={sending ? t.messages.sendingLabel : t.messages.sendLabel}
          onClick={() => {
            void handleSend();
          }}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-[#17468C] px-3.5 text-sm font-medium text-white transition-[background-color,color,transform] duration-150 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] hover:bg-[#0F3672] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-400 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 dark:disabled:bg-[#222226] dark:disabled:text-[#64646A] sm:px-4"
        >
          {sending ? (
            <LoaderCircle
              className="size-4 animate-spin"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          ) : (
            <SendHorizontal
              className="size-4"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          )}
          <span className="hidden sm:inline">{t.messages.sendLabel}</span>
        </button>
      </div>
    </div>
  );
}
