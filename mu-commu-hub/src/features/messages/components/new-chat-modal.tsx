"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, MessageCircle, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { chatService, userService } from "@/services";
import type { Conversation, EntityId, UserProfile } from "@/types";

export interface NewChatModalProps {
  open: boolean;
  currentUserId: EntityId;
  onOpenChange: (open: boolean) => void;
  onConversationReady: (conversation: Conversation) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function PeerOptionRow({
  peer,
  busy,
  onSelect,
}: {
  peer: UserProfile;
  busy: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(peer.avatarUrl);

  return (
    <button
      type="button"
      disabled={busy}
      data-testid={`new-chat-peer-${peer.username}`}
      onClick={onSelect}
      className="group flex min-h-14 w-full items-center gap-3 rounded-[10px] border border-transparent px-3 py-2 text-left transition-colors duration-150 hover:border-slate-900/[0.08] hover:bg-[#F6F8FB] disabled:opacity-60 dark:hover:border-white/[0.08] dark:hover:bg-[#18181B]"
    >
      <Avatar className="size-10 shrink-0 ring-1 ring-slate-900/[0.08] dark:ring-white/[0.10]">
        {avatarSrc && (
          <AvatarImage
            src={avatarSrc}
            alt={peer.displayName}
            loading="lazy"
          />
        )}
        <AvatarFallback className="bg-[#EEF3FA] text-xs font-medium text-[#17468C] dark:bg-[#18181B] dark:text-zinc-200">
          {getInitials(peer.displayName)}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900 dark:text-[#FAFAFA]">
          {peer.displayName}
        </p>
        <p className="truncate text-xs font-normal text-slate-500 dark:text-[#85858B]">
          @{peer.username} · {peer.faculty} · {t.common.yearPrefix} {peer.year}
        </p>
      </div>

      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[8px] border border-slate-900/[0.08] bg-[#F4F6F9] text-slate-500 transition-colors duration-150 group-hover:border-[#17468C]/30 group-hover:bg-[#EDF3FB] group-hover:text-[#17468C] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#85858B] dark:group-hover:border-white/[0.18] dark:group-hover:text-[#FAFAFA]">
        {busy ? (
          <LoaderCircle
            className="size-4 animate-spin"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        ) : (
          <MessageCircle
            className="size-4"
            strokeWidth={1.5}
            aria-hidden="true"
          />
        )}
      </span>
    </button>
  );
}

function NewChatModalBody({
  currentUserId,
  onClose,
  onConversationReady,
}: {
  currentUserId: EntityId;
  onClose: () => void;
  onConversationReady: (conversation: Conversation) => void;
}) {
  const { t } = useTranslation();
  const [peers, setPeers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [busyPeerId, setBusyPeerId] = useState<EntityId | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await userService.searchUsers({
        pageSize: 50,
        sortBy: "name_asc",
      });
      if (cancelled) return;
      if (res.success) {
        setPeers(res.data.items.filter((u) => u.id !== currentUserId));
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  const filteredPeers = useMemo(() => {
    const needle = query.trim().normalize("NFC").toLocaleLowerCase();
    if (!needle) return peers;
    return peers.filter((u) =>
      [u.displayName, u.username, u.faculty, u.major, ...u.interests].some(
        (field) => field.normalize("NFC").toLocaleLowerCase().includes(needle),
      ),
    );
  }, [peers, query]);

  const handleSelectPeer = async (peer: UserProfile) => {
    if (busyPeerId) return;
    setBusyPeerId(peer.id);
    try {
      const res = await chatService.getOrCreateDirectConversation(peer.id);
      if (!res.success) {
        toast.error(res.error.message || t.messages.newChatStartErrorToast);
        return;
      }
      onConversationReady(res.data);
      onClose();
    } finally {
      setBusyPeerId(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-slate-900/[0.08] px-5 py-3.5 dark:border-white/[0.08]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-[#85858B]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <input
            type="search"
            autoFocus
            data-testid="new-chat-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.messages.newChatSearchPlaceholder}
            aria-label={t.messages.newChatSearchPlaceholder}
            className="h-10 w-full rounded-[8px] border border-slate-900/[0.10] bg-[#F4F6F9] pr-4 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-[background-color,border-color] duration-150 hover:border-slate-900/20 focus:border-[#17468C] focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#85858B] dark:hover:border-white/[0.16] dark:focus:border-white/30"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm font-normal text-slate-500 dark:text-[#85858B]">
            <LoaderCircle
              className="mr-2 size-4 animate-spin"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            {t.common.loading}
          </div>
        ) : filteredPeers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t.messages.newChatNoPeersTitle}
            description={t.messages.newChatNoPeersDescription}
          />
        ) : (
          <div className="space-y-1">
            {filteredPeers.map((peer) => (
              <PeerOptionRow
                key={peer.id}
                peer={peer}
                busy={busyPeerId === peer.id}
                onSelect={() => {
                  void handleSelectPeer(peer);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function NewChatModal({
  open,
  currentUserId,
  onOpenChange,
  onConversationReady,
}: NewChatModalProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="new-chat-modal"
        className="flex max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-[16px] border border-slate-900/[0.08] bg-white p-0 dark:border-white/[0.08] dark:bg-[#111114] sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b border-slate-900/[0.08] px-5 py-4 pr-14 dark:border-white/[0.08]">
          <DialogTitle className="text-lg font-medium tracking-[-0.01em] text-slate-900 dark:text-[#FAFAFA]">
            {t.messages.newChatModalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm font-normal text-slate-500 dark:text-[#85858B]">
            {t.messages.newChatModalDescription}
          </DialogDescription>
        </DialogHeader>

        {open && (
          <NewChatModalBody
            currentUserId={currentUserId}
            onClose={() => onOpenChange(false)}
            onConversationReady={onConversationReady}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
