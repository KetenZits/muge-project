"use client";

import * as Popover from "@radix-ui/react-popover";
import { Smile } from "lucide-react";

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

export interface EmojiPickerPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (emoji: string) => void;
  label: string;
}

export function EmojiPickerPopover({
  open,
  onOpenChange,
  onSelect,
  label,
}: EmojiPickerPopoverProps) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid="chat-emoji-trigger"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-slate-500 transition-colors duration-150 hover:bg-white hover:text-slate-900 dark:text-[#85858B] dark:hover:bg-[#222226] dark:hover:text-[#FAFAFA]"
        >
          <Smile className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={10}
          className="z-50 w-60 rounded-[16px] border border-slate-900/[0.08] bg-white p-2 shadow-[0_8px_24px_rgba(15,23,42,0.10)] dark:border-white/[0.08] dark:bg-[#111114] dark:shadow-none"
        >
          <div className="grid grid-cols-4 gap-1">
            {CAMPUS_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onSelect(emoji)}
                className="flex h-10 items-center justify-center rounded-[8px] text-xl transition-colors duration-150 hover:bg-[#F4F6F9] dark:hover:bg-[#18181B]"
              >
                {emoji}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
