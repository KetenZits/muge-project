"use client";

import { useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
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
  deleteImageBlob,
  isBlobDbUri,
  saveImageBlob,
} from "@/lib/db/media-store";
import { sendMessageSchema } from "@/lib/validation";
import { chatService } from "@/services";
import type { EntityId, Message } from "@/types";

const CAMPUS_EMOJIS = [
  "👋",
  "🏸",
  "🎨",
  "🎮",
  "🔥",
  "🙌",
  "😂",
  "👍",
  "🎉",
  "☕",
  "💡",
  "🚀",
  "📅",
  "📍",
  "🤝",
  "❤️",
] as const;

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

  const [text, setText] = useState(initialDraft);
  const [attachedImageUri, setAttachedImageUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const previewUrl = useMediaUrl(attachedImageUri);

  const syncTextareaHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  };

  const handleTextChange = (next: string, el?: HTMLTextAreaElement | null) => {
    setText(next);
    onDraftChange(conversationId, next);
    syncTextareaHeight(el ?? textareaRef.current);
  };

  const handleInsertEmoji = (emoji: string) => {
    const next = `${text}${emoji}`;
    setText(next);
    onDraftChange(conversationId, next);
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
      const previous = attachedImageUri;
      const uri = await saveImageBlob(file);
      setAttachedImageUri(uri);
      if (previous && isBlobDbUri(previous)) {
        void deleteImageBlob(previous);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t.messages.uploadErrorToast,
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAttachment = () => {
    if (attachedImageUri && isBlobDbUri(attachedImageUri)) {
      void deleteImageBlob(attachedImageUri);
    }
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
    <div className="shrink-0 border-t border-[#E5EBF2] bg-white px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:px-5">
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
          className="mb-2.5 flex items-center gap-3 rounded-2xl border border-[#E5EBF2] bg-[#F8FAFC] p-2 dark:border-[#1F2E4A] dark:bg-[#17223B]"
        >
          <div className="size-14 shrink-0 overflow-hidden rounded-xl border border-[#E5EBF2] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={t.messages.attachPhoto}
              className="size-full object-cover"
            />
          </div>
          <p className="min-w-0 flex-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
            {t.messages.attachPhoto}
          </p>
          <button
            type="button"
            onClick={handleRemoveAttachment}
            aria-label={t.messages.removeAttachment}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white hover:text-destructive dark:text-slate-400 dark:hover:bg-[#0F172A]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Single Integrated Composer Pill Bar */}
      <div className="flex items-end gap-1.5 rounded-2xl border border-[#DCE4EE] bg-[#F8FAFC] px-2 py-1.5 transition-all focus-within:border-[#17468C]/45 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#17468C]/10 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:focus-within:border-[#60A5FA]/60 dark:focus-within:bg-[#131D33] dark:focus-within:ring-[#60A5FA]/15">
        {/* Left Inline Triggers: Emoji + Photo */}
        <Popover.Root open={emojiOpen} onOpenChange={setEmojiOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={t.messages.emojiPickerLabel}
              data-testid="chat-emoji-trigger"
              className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1E2D4D] dark:hover:text-slate-100"
            >
              <Smile className="size-5" aria-hidden="true" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              sideOffset={10}
              className="z-50 w-60 rounded-2xl border border-[#E5EBF2] bg-white p-2 shadow-lg dark:border-[#1F2E4A] dark:bg-[#131D33]"
            >
              <div className="grid grid-cols-4 gap-1">
                {CAMPUS_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleInsertEmoji(emoji)}
                    className="flex min-h-11 items-center justify-center rounded-xl text-xl transition-colors hover:bg-[#EEF4FC] dark:hover:bg-[#1E2D4D]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <button
          type="button"
          disabled={uploading || sending}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t.messages.attachPhoto}
          data-testid="chat-attach-btn"
          className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 disabled:opacity-45 dark:text-slate-400 dark:hover:bg-[#1E2D4D] dark:hover:text-slate-100"
        >
          {uploading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus className="size-5" aria-hidden="true" />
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
          className="max-h-28 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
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
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#17468C] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#0F3672] disabled:bg-slate-200 disabled:text-slate-400 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] dark:disabled:bg-[#1E293B] dark:disabled:text-slate-500 sm:px-4"
        >
          {sending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <SendHorizontal className="size-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{t.messages.sendLabel}</span>
        </button>
      </div>
    </div>
  );
}
