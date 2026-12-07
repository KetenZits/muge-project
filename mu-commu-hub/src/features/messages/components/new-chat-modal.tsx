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
      className="flex min-h-14 w-full items-center gap-3 rounded-[10px] border border-transparent px-3 py-2 text-left transition-colors hover:border-border-subtle hover:bg-canvas disabled:opacity-60 dark:hover:border-white/[0.08] dark:hover:bg-[#18181B]"
    >
      <Avatar className="size-10 shrink-0 ring-1 ring-border-subtle">
        {avatarSrc && <AvatarImage src={avatarSrc} alt={peer.displayName} />}
        <AvatarFallback className="bg-[var(--tint-messages)] text-xs font-bold text-[var(--accent-messages-text)]">
          {getInitials(peer.displayName)}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">
          {peer.displayName}
        </p>
        <p className="truncate text-xs text-muted-ink">
          @{peer.username} · {peer.faculty} · {t.common.yearPrefix} {peer.year}
        </p>
      </div>

      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-[var(--tint-messages)] text-[var(--accent-messages-text)]">
        {busy ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <MessageCircle className="size-4" aria-hidden="true" />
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
      <div className="shrink-0 border-b border-border-subtle px-5 py-3.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-ink"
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
            className="min-h-11 w-full rounded-[8px] border border-input bg-canvas/80 pr-4 pl-10 text-sm text-ink placeholder:text-muted-ink focus:border-[var(--accent-messages)] focus:bg-surface-card dark:border-white/[0.12] dark:bg-[#18181B] dark:focus:border-white/40 dark:focus:bg-[#18181B]"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted-ink">
            <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />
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
        className="flex max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-card border border-border-subtle bg-surface-card p-0 sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b border-border-subtle px-5 py-4 pr-14">
          <DialogTitle className="text-lg font-bold tracking-tight text-ink">
            {t.messages.newChatModalTitle}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-ink">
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
