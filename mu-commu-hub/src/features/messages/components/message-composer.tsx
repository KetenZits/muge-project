"use client";

import { useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { ImagePlus, LoaderCircle, SendHorizontal, Smile, X } from "lucide-react";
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

  const handleTextChange = (next: string) => {
    setText(next);
    onDraftChange(conversationId, next);
  };

  const handleInsertEmoji = (emoji: string) => {
    const next = `${text}${emoji}`;
    setText(next);
    onDraftChange(conversationId, next);
    setEmojiOpen(false);
    textareaRef.current?.focus();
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

  const canSend = (text.trim().length > 0 || Boolean(attachedImageUri)) && !uploading && !sending;

  return (
    <div className="shrink-0 border-t border-border-subtle bg-surface-card px-3 py-3 sm:px-4">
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

      {/* Inline Removable Image Attachment Preview */}
      {previewUrl && (
        <div
          data-testid="chat-attachment-preview"
          className="mb-2.5 flex items-center gap-3 rounded-xl border border-border-subtle bg-canvas p-2"
        >
          <div className="size-14 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-surface-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={t.messages.attachPhoto}
              className="size-full object-cover"
            />
          </div>
          <p className="min-w-0 flex-1 truncate text-xs font-medium text-muted-ink">
            {t.messages.attachPhoto}
          </p>
          <button
            type="button"
            onClick={handleRemoveAttachment}
            aria-label={t.messages.removeAttachment}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-ink hover:bg-surface-card hover:text-destructive"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-1.5 sm:gap-2">
        {/* Attach Photo Button */}
        <button
          type="button"
          disabled={uploading || sending}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t.messages.attachPhoto}
          data-testid="chat-attach-btn"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-muted-ink transition-colors hover:border-[var(--accent-messages)]/40 hover:bg-[var(--tint-messages)] hover:text-[var(--accent-messages-text)] disabled:opacity-50"
        >
          {uploading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus className="size-5" aria-hidden="true" />
          )}
        </button>

        {/* Quick Campus Emoji Picker */}
        <Popover.Root open={emojiOpen} onOpenChange={setEmojiOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={t.messages.emojiPickerLabel}
              data-testid="chat-emoji-trigger"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-canvas text-muted-ink transition-colors hover:border-[var(--accent-messages)]/40 hover:bg-[var(--tint-messages)] hover:text-[var(--accent-messages-text)]"
            >
              <Smile className="size-5" aria-hidden="true" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              sideOffset={8}
              className="z-50 w-60 rounded-2xl border border-border-subtle bg-surface-card p-2 shadow-lg"
            >
              <div className="grid grid-cols-4 gap-1">
                {CAMPUS_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleInsertEmoji(emoji)}
                    className="flex min-h-11 items-center justify-center rounded-xl text-xl transition-colors hover:bg-[var(--tint-messages)]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        {/* Message Textarea */}
        <div className="min-w-0 flex-1">
          <textarea
            ref={textareaRef}
            rows={1}
            maxLength={2000}
            data-testid="chat-composer-input"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t.messages.composerPlaceholder}
            aria-label={t.messages.composerPlaceholder}
            className="max-h-32 min-h-11 w-full resize-none rounded-xl border border-input bg-canvas/70 px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-muted-ink focus:border-[var(--accent-messages)] focus:bg-surface-card"
          />
        </div>

        {/* Send Button */}
        <button
          type="button"
          disabled={!canSend}
          data-testid="chat-send-btn"
          aria-label={sending ? t.messages.sendingLabel : t.messages.sendLabel}
          onClick={() => {
            void handleSend();
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-blue px-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-45 sm:px-4"
        >
          {sending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <SendHorizontal className="size-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{t.messages.sendLabel}</span>
        </button>
      </div>

      <p className="mt-1.5 hidden text-[11px] text-muted-ink sm:block">
        {t.messages.composerHint}
      </p>
    </div>
  );
}
