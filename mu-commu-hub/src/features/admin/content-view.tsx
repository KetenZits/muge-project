"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  Compass,
  Image as ImageIcon,
  LoaderCircle,
  Lock,
  MessageSquareText,
  Pin,
  Search,
  Trash2,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminGate } from "@/components/admin/admin-access-gate";
import { ADMIN_BASE_PATH } from "@/components/admin/admin-shell";
import { RoleBadge } from "@/components/admin/role-badge";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
import { ModeBadge } from "@/components/shared/mode-badge";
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
import { useUrlState } from "@/hooks/use-url-state";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import type {
  AdminModerationContentSnapshot,
  AdminModerationGalleryRow,
  AdminModerationUserRow,
} from "@/services/contracts";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  isOpsCacheUsable,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  EntityId,
  ModerationActionType,
  ReportTargetType,
  UserRole,
} from "@/types";
import { BentoCard } from "./components/ops-motion";
import { formatAdminDateTime, getInitials } from "./utils";

type ContentTabKey = "users" | "events" | "posts" | "connect" | "gallery";

const URL_DEFAULTS = {
  tab: "users",
  q: "",
  status: "all",
  mode: "all",
};

const INPUT_CLASS =
  "h-11 rounded-[8px] border border-zinc-200 bg-zinc-50 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]";

interface PendingAction {
  kind: "user" | "content";
  targetType: ReportTargetType;
  targetId: EntityId;
  targetLabel: string;
  actionLabel: string;
  destructive: boolean;
  userStatus?: "active" | "warned" | "suspended";
  contentAction?: ModerationActionType;
}

function parseTab(raw: string): ContentTabKey {
  if (
    raw === "events" ||
    raw === "posts" ||
    raw === "connect" ||
    raw === "gallery"
  ) {
    return raw;
  }
  return "users";
}

function standingPillClass(standing: "active" | "warned" | "suspended"): string {
  if (standing === "suspended") {
    return "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (standing === "warned") {
    return "border-orange-200/90 bg-orange-50/70 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  return "border-emerald-200/90 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300";
}

function standingDotClass(standing: "active" | "warned" | "suspended"): string {
  if (standing === "suspended") return "bg-rose-500";
  if (standing === "warned") return "bg-orange-400";
  return "bg-emerald-500";
}

function UserDirectoryRow({
  user,
  operatorRole,
  currentUserId,
  onAction,
}: {
  user: AdminModerationUserRow;
  operatorRole: UserRole;
  currentUserId: EntityId | null;
  onAction: (pending: PendingAction) => void;
}) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(user.avatarUrl);
  const standing = user.moderationStatus ?? "active";
  const userRole: UserRole =
    user.role === "admin" || user.role === "personnel" ? user.role : "user";
  const isProtectedFromPersonnel =
    operatorRole === "personnel" && userRole === "admin";
  const isSelf = currentUserId === user.id;

  return (
    <li
      data-testid={`content-user-row-${user.id}`}
      data-standing={standing}
      data-role={userRole}
      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.03]"
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="size-11 shrink-0 ring-1 ring-zinc-200/80 dark:ring-white/[0.08]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-zinc-900 text-xs font-semibold text-white dark:bg-white/10 dark:text-zinc-100">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/profile/${encodeURIComponent(user.username)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-sm font-semibold text-zinc-950 hover:underline dark:text-[#FAFAFA]"
            >
              {user.displayName}
            </Link>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              @{user.username}
            </span>
            <RoleBadge
              role={userRole}
              surface="light"
              size="sm"
              data-testid={`content-user-role-${user.id}`}
            />
            <span
              data-testid={`content-user-standing-${user.id}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
                standingPillClass(standing),
              )}
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  standingDotClass(standing),
                )}
                aria-hidden="true"
              />
              <span>
                {standing === "suspended"
                  ? t.admin.labels.suspendedStanding
                  : standing === "warned"
                    ? t.admin.labels.warnedStanding
                    : t.admin.labels.activeStanding}
              </span>
            </span>
          </div>

          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
            {user.faculty} · {user.major} · {t.common.yearPrefix} {user.year}
          </p>

          <p className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            {t.admin.content.reportsAgainstLabel}:{" "}
            <strong
              className={cn(
                "font-semibold",
                user.openReportsCount > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-zinc-800 dark:text-zinc-200",
              )}
            >
              {user.openReportsCount} {t.admin.content.openShort}
            </strong>{" "}
            / {user.totalReportsCount} {t.admin.content.totalShort}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {isProtectedFromPersonnel && (
          <span
            data-testid={`content-user-protected-${user.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-zinc-200/90 bg-zinc-100 px-3 text-xs font-medium text-zinc-700 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-zinc-300"
          >
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t.admin.content.protectedAdminLabel}</span>
          </span>
        )}

        {standing !== "active" && (
          <button
            type="button"
            disabled={isProtectedFromPersonnel}
            data-testid={`user-action-active-${user.id}`}
            onClick={() =>
              onAction({
                kind: "user",
                targetType: "user",
                targetId: user.id,
                targetLabel: `${user.displayName} (@${user.username})`,
                actionLabel: t.admin.content.actionSetActive,
                destructive: false,
                userStatus: "active",
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-emerald-200/90 bg-emerald-50/80 px-3 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
          >
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            <span>{t.admin.content.actionSetActive}</span>
          </button>
        )}

        {standing !== "warned" && (
          <button
            type="button"
            disabled={isProtectedFromPersonnel}
            data-testid={`user-action-warn-${user.id}`}
            onClick={() =>
              onAction({
                kind: "user",
                targetType: "user",
                targetId: user.id,
                targetLabel: `${user.displayName} (@${user.username})`,
                actionLabel: t.admin.content.actionWarnUser,
                destructive: false,
                userStatus: "warned",
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-orange-200/90 bg-orange-50/80 px-3 text-xs font-medium text-orange-800 transition-colors hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20"
          >
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            <span>{t.admin.content.actionWarnUser}</span>
          </button>
        )}

        {standing !== "suspended" && (
          <button
            type="button"
            disabled={isProtectedFromPersonnel || isSelf}
            data-testid={`user-action-suspend-${user.id}`}
            onClick={() =>
              onAction({
                kind: "user",
                targetType: "user",
                targetId: user.id,
                targetLabel: `${user.displayName} (@${user.username})`,
                actionLabel: t.admin.content.actionSuspendUser,
                destructive: true,
                userStatus: "suspended",
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200/90 bg-rose-50/80 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
          >
            <Ban className="size-3.5" aria-hidden="true" />
            <span>{t.admin.content.actionSuspendUser}</span>
          </button>
        )}
      </div>
    </li>
  );
}

function GalleryModerationCard({
  item,
  delayIndex = 0,
  onDelete,
}: {
  item: AdminModerationGalleryRow;
  delayIndex?: number;
  onDelete: (pending: PendingAction) => void;
}) {
  const { t, locale } = useTranslation();
  const resolvedSrc = useMediaUrl(item.imageUrl);

  return (
    <BentoCard
      delayIndex={delayIndex}
      outerRadius={20}
      padPx={16}
      data-testid={`content-gallery-card-${item.id}`}
      className="flex flex-col overflow-hidden rounded-[20px]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-[#18181D]">
        {resolvedSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolvedSrc}
            alt={item.caption || item.id}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-zinc-400 dark:text-zinc-600">
            <ImageIcon className="size-8" aria-hidden="true" />
          </div>
        )}

        <span
          className={cn(
            "absolute top-2.5 left-2.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-sm",
            item.isLocalBlob
              ? "border-zinc-900 bg-zinc-950/90 text-white dark:border-white/20 dark:bg-white dark:text-zinc-950"
              : "border-zinc-200/80 bg-white/90 text-zinc-700 dark:border-white/10 dark:bg-[#121216]/90 dark:text-zinc-200",
          )}
        >
          {item.isLocalBlob
            ? isSupabaseMode()
              ? t.admin.content.cloudStorageBadge
              : t.admin.content.localBlobBadge
            : t.admin.content.staticAssetBadge}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5">
          <p className="line-clamp-2 text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            {item.caption || item.id}
          </p>
          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
            {item.authorName} · @{item.authorUsername}
          </p>
          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.tags.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-zinc-200/80 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/[0.06] dark:bg-white/[0.04] dark:text-zinc-400"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-3 dark:border-white/[0.06]">
          <time
            dateTime={item.createdAt}
            className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500"
          >
            {formatAdminDateTime(item.createdAt, locale)}
          </time>
          <button
            type="button"
            data-testid={`gallery-delete-${item.id}`}
            onClick={() =>
              onDelete({
                kind: "content",
                targetType: "gallery_item",
                targetId: item.id,
                targetLabel: item.caption || item.id,
                actionLabel: t.admin.content.actionDeletePhoto,
                destructive: true,
                contentAction: "delete_gallery_item",
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200/90 bg-rose-50/80 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>{t.admin.content.actionDeletePhoto}</span>
          </button>
        </div>
      </div>
    </BentoCard>
  );
}

export function AdminContentView() {
  const { t, locale } = useTranslation();
  const gate = useAdminGate();
  const [urlState, setUrlState] = useUrlState(URL_DEFAULTS);
  const activeTab = parseTab(urlState.tab);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const operatorRole: UserRole =
    gate?.gateStatus.role ??
    (currentUser?.role === "admin" || currentUser?.role === "personnel"
      ? currentUser.role
      : "user");
  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const [snapshot, setSnapshot] =
    useState<AdminModerationContentSnapshot | null>(() => {
      const entry = useOpsCacheStore.getState().contentSnapshot;
      return isOpsCacheUsable(entry, opsUserId) ? entry.data : null;
    });
  const [loading, setLoading] = useState(() => {
    const entry = useOpsCacheStore.getState().contentSnapshot;
    return !isOpsCacheUsable(entry, opsUserId);
  });
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInputValue = searchDraft ?? urlState.q;
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );
  const [confirmNote, setConfirmNote] = useState("");
  const [executing, setExecuting] = useState(false);

  useEffect(() => {
    if (searchDraft === null) return;
    const timer = window.setTimeout(() => {
      if (searchDraft !== urlState.q) {
        setUrlState({ q: searchDraft });
      }
      setSearchDraft(null);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchDraft, urlState.q, setUrlState]);

  useEffect(() => {
    if (!canFetchOps) return;
    let cancelled = false;
    void (async () => {
      const cached = useOpsCacheStore.getState().contentSnapshot;
      if (isOpsCacheUsable(cached, opsUserId)) {
        setSnapshot(cached.data);
        setLoading(false);
      }
      if (isOpsCacheFresh(cached, opsUserId, dataRevision)) {
        setLoading(false);
        return;
      }
      const res = await dedupeOpsRequest(
        `content-snapshot:${opsUserId}:${dataRevision}`,
        () => adminService.listModerationContent(),
      );
      if (cancelled) return;
      if (res.success) {
        setSnapshot(res.data);
        useOpsCacheStore
          .getState()
          .setContentSnapshot(res.data, opsUserId, dataRevision);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [canFetchOps, opsUserId, dataRevision]);

  const queryLower = urlState.q.trim().toLocaleLowerCase();

  const filteredUsers = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.users.filter((u) => {
      const st = u.moderationStatus ?? "active";
      if (urlState.status !== "all" && st !== urlState.status) return false;
      if (queryLower) {
        const hay =
          `${u.displayName} ${u.username} ${u.faculty} ${u.major} ${u.email}`.toLocaleLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [snapshot, urlState.status, queryLower]);

  const filteredEvents = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.events.filter((ev) => {
      if (urlState.status !== "all" && ev.status !== urlState.status) {
        return false;
      }
      if (urlState.mode !== "all" && ev.mode !== urlState.mode) return false;
      if (queryLower) {
        const hay =
          `${ev.title} ${ev.location} ${ev.hostName} ${ev.communityName ?? ""} ${ev.category}`.toLocaleLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [snapshot, urlState.status, urlState.mode, queryLower]);

  const filteredPosts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.posts.filter((p) => {
      if (queryLower) {
        const hay =
          `${p.title} ${p.content} ${p.communityName} ${p.authorName} ${p.authorUsername}`.toLocaleLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [snapshot, queryLower]);

  const filteredListings = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.listings.filter((cl) => {
      if (urlState.status !== "all" && cl.status !== urlState.status) {
        return false;
      }
      if (urlState.mode !== "all" && cl.mode !== urlState.mode) return false;
      if (queryLower) {
        const hay =
          `${cl.title} ${cl.description} ${cl.authorName} ${cl.category}`.toLocaleLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [snapshot, urlState.status, urlState.mode, queryLower]);

  const filteredGallery = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.gallery.filter((g) => {
      if (queryLower) {
        const hay =
          `${g.caption} ${g.authorName} ${g.authorUsername} ${g.tags.join(" ")}`.toLocaleLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [snapshot, queryLower]);

  const handleConfirmModeration = async () => {
    if (!pendingAction || executing) return;
    setExecuting(true);
    try {
      const note = confirmNote.trim() || undefined;
      if (pendingAction.kind === "user" && pendingAction.userStatus) {
        const res = await adminService.moderateUser(
          pendingAction.targetId,
          pendingAction.userStatus,
          note,
        );
        if (!res.success) {
          toast.error(res.error.message || t.admin.content.actionErrorToast);
          return;
        }
        toast.success(t.admin.content.userModeratedToast);
      } else if (
        pendingAction.kind === "content" &&
        pendingAction.contentAction
      ) {
        const res = await adminService.moderateContent(
          pendingAction.targetType,
          pendingAction.targetId,
          pendingAction.contentAction,
          note,
        );
        if (!res.success) {
          toast.error(res.error.message || t.admin.content.actionErrorToast);
          return;
        }
        toast.success(t.admin.content.contentModeratedToast);
      }

      setPendingAction(null);
      setConfirmNote("");
      bumpDataRevision();
    } finally {
      setExecuting(false);
    }
  };

  if (loading && !snapshot) {
    return <PageSkeleton cards={4} columns={2} />;
  }

  const tabItems: readonly {
    key: ContentTabKey;
    label: string;
    icon: LucideIcon;
    count: number;
  }[] = [
    {
      key: "users",
      label: t.admin.content.tabs.users,
      icon: Users,
      count: snapshot?.users.length ?? 0,
    },
    {
      key: "events",
      label: t.admin.content.tabs.events,
      icon: CalendarDays,
      count: snapshot?.events.length ?? 0,
    },
    {
      key: "posts",
      label: t.admin.content.tabs.posts,
      icon: MessageSquareText,
      count: snapshot?.posts.length ?? 0,
    },
    {
      key: "connect",
      label: t.admin.content.tabs.connect,
      icon: Compass,
      count: snapshot?.listings.length ?? 0,
    },
    {
      key: "gallery",
      label: t.admin.content.tabs.gallery,
      icon: ImageIcon,
      count: snapshot?.gallery.length ?? 0,
    },
  ];

  return (
    <div data-testid="admin-content-view" className="space-y-5">
      {/* Header + Segmented Domain Tabs */}
      <BentoCard
        as="div"
        delayIndex={0}
        outerRadius={22}
        padPx={16}
        className="rounded-[22px] p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.content.pageTitle}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.content.pageSubtitle}
            </p>
          </div>
          {operatorRole === "admin" && activeTab === "users" && (
            <Link
              href={`${ADMIN_BASE_PATH}/roles`}
              data-testid="content-manage-roles-link"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-zinc-200/90 bg-white px-3.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/[0.10] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:hover:bg-[#1F1F26]"
            >
              <span>{t.admin.content.manageRolesLink}</span>
              <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* 5 URL-Synced Segmented Domain Tabs (Concentric: 14px - 4px = 10px) */}
        <div
          role="tablist"
          aria-label={t.admin.content.pageTitle}
          className="mt-4 flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-[14px] border border-zinc-200/80 bg-zinc-100/90 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:border-white/[0.06] dark:bg-[#141419]"
        >
          {tabItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`content-tab-${tab.key}`}
                onClick={() =>
                  setUrlState({ tab: tab.key, status: "all", mode: "all" })
                }
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-zinc-950 text-white shadow-2xs dark:bg-white dark:text-zinc-950"
                    : "text-zinc-600 hover:bg-white/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-[#FAFAFA]",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                    active
                      ? "bg-white/20 text-white dark:bg-zinc-950/15 dark:text-zinc-950"
                      : "bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </BentoCard>

      {/* Contextual Search & Status / Mode Filters */}
      <BentoCard
        as="div"
        delayIndex={1}
        outerRadius={20}
        padPx={16}
        className="flex flex-col gap-2.5 rounded-[20px] p-4 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInputValue}
            onChange={(e) => setSearchDraft(e.target.value)}
            data-testid="content-search-input"
            placeholder={t.admin.content.searchPlaceholder}
            aria-label={t.admin.content.searchPlaceholder}
            className={cn(INPUT_CLASS, "w-full pr-3.5 pl-10")}
          />
        </div>

        {activeTab === "users" && (
          <select
            aria-label={t.admin.content.allStatuses}
            data-testid="content-filter-status"
            value={urlState.status}
            onChange={(e) => setUrlState({ status: e.target.value })}
            className={cn(INPUT_CLASS, "w-full px-3 sm:w-44")}
          >
            <option value="all">{t.admin.content.allStatuses}</option>
            <option value="active">{t.admin.labels.activeStanding}</option>
            <option value="warned">{t.admin.labels.warnedStanding}</option>
            <option value="suspended">{t.admin.labels.suspendedStanding}</option>
          </select>
        )}

        {activeTab === "events" && (
          <>
            <select
              aria-label={t.admin.content.allStatuses}
              data-testid="content-filter-status"
              value={urlState.status}
              onChange={(e) => setUrlState({ status: e.target.value })}
              className={cn(INPUT_CLASS, "w-full px-3 sm:w-40")}
            >
              <option value="all">{t.admin.content.allStatuses}</option>
              <option value="upcoming">{t.admin.labels.upcoming}</option>
              <option value="ongoing">{t.admin.labels.ongoing}</option>
              <option value="ended">{t.admin.labels.ended}</option>
              <option value="cancelled">{t.admin.labels.cancelled}</option>
            </select>
            <select
              aria-label={t.admin.content.allModes}
              data-testid="content-filter-mode"
              value={urlState.mode}
              onChange={(e) => setUrlState({ mode: e.target.value })}
              className={cn(INPUT_CLASS, "w-full px-3 sm:w-44")}
            >
              <option value="all">{t.admin.content.allModes}</option>
              <option value="casual">{t.admin.labels.casualMode}</option>
              <option value="serious">{t.admin.labels.seriousMode}</option>
            </select>
          </>
        )}

        {activeTab === "connect" && (
          <>
            <select
              aria-label={t.admin.content.allStatuses}
              data-testid="content-filter-status"
              value={urlState.status}
              onChange={(e) => setUrlState({ status: e.target.value })}
              className={cn(INPUT_CLASS, "w-full px-3 sm:w-40")}
            >
              <option value="all">{t.admin.content.allStatuses}</option>
              <option value="open">{t.admin.labels.open}</option>
              <option value="full">{t.admin.labels.full}</option>
              <option value="closed">{t.admin.labels.closed}</option>
            </select>
            <select
              aria-label={t.admin.content.allModes}
              data-testid="content-filter-mode"
              value={urlState.mode}
              onChange={(e) => setUrlState({ mode: e.target.value })}
              className={cn(INPUT_CLASS, "w-full px-3 sm:w-44")}
            >
              <option value="all">{t.admin.content.allModes}</option>
              <option value="casual">{t.admin.labels.casualMode}</option>
              <option value="serious">{t.admin.labels.seriousMode}</option>
            </select>
          </>
        )}
      </BentoCard>

      {/* TAB 1: USERS */}
      {activeTab === "users" && (
        <BentoCard
          as="section"
          delayIndex={2}
          outerRadius={20}
          padPx={16}
          data-testid="content-panel-users"
          className="overflow-hidden rounded-[20px]"
        >
          {filteredUsers.length === 0 ? (
            <div className="p-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {filteredUsers.map((user) => (
                <UserDirectoryRow
                  key={user.id}
                  user={user}
                  operatorRole={operatorRole}
                  currentUserId={gate?.gateStatus.userId ?? currentUser?.id ?? null}
                  onAction={setPendingAction}
                />
              ))}
            </ul>
          )}
        </BentoCard>
      )}

      {/* TAB 2: EVENTS */}
      {activeTab === "events" && (
        <BentoCard
          as="section"
          delayIndex={2}
          outerRadius={20}
          padPx={16}
          data-testid="content-panel-events"
          className="overflow-hidden rounded-[20px]"
        >
          {filteredEvents.length === 0 ? (
            <div className="p-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {filteredEvents.map((ev) => (
                <li
                  key={ev.id}
                  data-testid={`content-event-row-${ev.id}`}
                  data-status={ev.status}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModeBadge mode={ev.mode} size="sm" />
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                          ev.status === "cancelled"
                            ? "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                            : ev.status === "ended"
                              ? "border-zinc-200/90 bg-zinc-100 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-400"
                              : "border-emerald-200/90 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            ev.status === "cancelled"
                              ? "bg-rose-500"
                              : ev.status === "ended"
                                ? "bg-zinc-400 dark:bg-zinc-500"
                                : "bg-emerald-500",
                          )}
                          aria-hidden="true"
                        />
                        <span>{ev.status}</span>
                      </span>
                      <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                        {formatAdminDateTime(ev.startAt, locale)}
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      {ev.title}
                    </p>
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {ev.hostName} · {ev.location} ·{" "}
                      <strong className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                        {ev.currentParticipantsCount}
                        {ev.maxParticipants !== null
                          ? ` / ${ev.maxParticipants}`
                          : ""}
                      </strong>{" "}
                      {t.admin.kpis.goingUnit}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      href={`/home?event=${encodeURIComponent(ev.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-[8px] border border-zinc-200/90 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-300 dark:hover:bg-[#1F1F26] dark:hover:text-[#FAFAFA]"
                    >
                      <span>{t.admin.content.openInApp}</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>

                    {ev.status !== "cancelled" && (
                      <button
                        type="button"
                        data-testid={`event-cancel-${ev.id}`}
                        onClick={() =>
                          setPendingAction({
                            kind: "content",
                            targetType: "event",
                            targetId: ev.id,
                            targetLabel: ev.title,
                            actionLabel: t.admin.content.actionCancelEvent,
                            destructive: true,
                            contentAction: "cancel_event",
                          })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200/90 bg-rose-50/80 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                      >
                        <XCircle className="size-3.5" aria-hidden="true" />
                        <span>{t.admin.content.actionCancelEvent}</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>
      )}

      {/* TAB 3: COMMUNITY POSTS */}
      {activeTab === "posts" && (
        <BentoCard
          as="section"
          delayIndex={2}
          outerRadius={20}
          padPx={16}
          data-testid="content-panel-posts"
          className="overflow-hidden rounded-[20px]"
        >
          {filteredPosts.length === 0 ? (
            <div className="p-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {filteredPosts.map((post) => (
                <li
                  key={post.id}
                  data-testid={`content-post-row-${post.id}`}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-start sm:justify-between dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-zinc-200/80 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300">
                        {post.communityName}
                      </span>
                      {post.isPinned && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-orange-200/90 bg-orange-50/70 px-2 py-0.5 text-[10px] font-semibold text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300">
                          <Pin className="size-3" aria-hidden="true" />
                          {t.admin.content.pinnedLabel}
                        </span>
                      )}
                      <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {formatAdminDateTime(post.createdAt, locale)}
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      {post.title}
                    </p>
                    <p className="line-clamp-2 text-xs text-zinc-600 dark:text-zinc-300">
                      {post.content}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {post.authorName} (@{post.authorUsername})
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      data-testid={`post-delete-${post.id}`}
                      onClick={() =>
                        setPendingAction({
                          kind: "content",
                          targetType: "community_post",
                          targetId: post.id,
                          targetLabel: post.title,
                          actionLabel: t.admin.content.actionDeletePost,
                          destructive: true,
                          contentAction: "delete_post",
                        })
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200/90 bg-rose-50/80 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{t.admin.content.actionDeletePost}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>
      )}

      {/* TAB 4: CONNECT LISTINGS */}
      {activeTab === "connect" && (
        <BentoCard
          as="section"
          delayIndex={2}
          outerRadius={20}
          padPx={16}
          data-testid="content-panel-connect"
          className="overflow-hidden rounded-[20px]"
        >
          {filteredListings.length === 0 ? (
            <div className="p-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {filteredListings.map((cl) => (
                <li
                  key={cl.id}
                  data-testid={`content-listing-row-${cl.id}`}
                  data-status={cl.status}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModeBadge mode={cl.mode} size="sm" />
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                          cl.status === "closed"
                            ? "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                            : cl.status === "full"
                              ? "border-orange-200/90 bg-orange-50/70 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300"
                              : "border-emerald-200/90 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            cl.status === "closed"
                              ? "bg-rose-500"
                              : cl.status === "full"
                                ? "bg-orange-400"
                                : "bg-emerald-500",
                          )}
                          aria-hidden="true"
                        />
                        <span>{cl.status}</span>
                      </span>
                      <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                        {cl.filledSlots} / {cl.maxSlots} slots
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                      {cl.title}
                    </p>
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {cl.authorName} (@{cl.authorUsername}) · {cl.workMode}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      href={`/connect?listing=${encodeURIComponent(cl.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-[8px] border border-zinc-200/90 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-300 dark:hover:bg-[#1F1F26] dark:hover:text-[#FAFAFA]"
                    >
                      <span>{t.admin.content.openInApp}</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>

                    {cl.status !== "closed" && (
                      <button
                        type="button"
                        data-testid={`listing-close-${cl.id}`}
                        onClick={() =>
                          setPendingAction({
                            kind: "content",
                            targetType: "connect_listing",
                            targetId: cl.id,
                            targetLabel: cl.title,
                            actionLabel: t.admin.content.actionCloseListing,
                            destructive: true,
                            contentAction: "close_listing",
                          })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-rose-200/90 bg-rose-50/80 px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                      >
                        <XCircle className="size-3.5" aria-hidden="true" />
                        <span>{t.admin.content.actionCloseListing}</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>
      )}

      {/* TAB 5: GALLERY MEDIA */}
      {activeTab === "gallery" && (
        <section data-testid="content-panel-gallery">
          {filteredGallery.length === 0 ? (
            <BentoCard
              as="div"
              delayIndex={2}
              outerRadius={20}
              padPx={16}
              className="rounded-[20px] p-12 text-center text-xs text-zinc-500 dark:text-zinc-400"
            >
              {t.admin.content.emptyTitle}
            </BentoCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGallery.map((item, idx) => (
                <GalleryModerationCard
                  key={item.id}
                  item={item}
                  delayIndex={Math.min(idx + 2, 10)}
                  onDelete={setPendingAction}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Concise Moderation Confirmation Modal */}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open && !executing) {
            setPendingAction(null);
            setConfirmNote("");
          }
        }}
      >
        <DialogContent
          data-testid="content-confirm-modal"
          className="ops-console w-[calc(100vw-1.5rem)] max-w-md rounded-[20px] border border-zinc-200/80 bg-white p-6 sm:max-w-md dark:border-white/[0.08] dark:bg-[#121216]"
        >
          {pendingAction && (
            <div className="space-y-4">
              <DialogHeader className="text-left">
                <DialogTitle className="text-base font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                  {t.admin.content.confirmModalTitle}
                </DialogTitle>
                <DialogDescription className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {t.admin.content.confirmModalDescription}
                </DialogDescription>
              </DialogHeader>

              <div className="ops-tile rounded-[8px] p-3 text-xs">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    pendingAction.destructive
                      ? "border-rose-200/90 bg-rose-50/80 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                      : "border-orange-200/90 bg-orange-50/80 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      pendingAction.destructive
                        ? "bg-rose-500"
                        : "bg-orange-400",
                    )}
                    aria-hidden="true"
                  />
                  <span>{pendingAction.actionLabel}</span>
                </span>
                <p className="mt-1.5 font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  {pendingAction.targetLabel}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="content-confirm-note-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  {t.admin.content.confirmNoteLabel}
                </label>
                <textarea
                  id="content-confirm-note-input"
                  rows={2}
                  maxLength={500}
                  data-testid="content-confirm-note"
                  value={confirmNote}
                  onChange={(e) => setConfirmNote(e.target.value)}
                  placeholder={t.admin.content.confirmNotePlaceholder}
                  className="w-full rounded-[8px] border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => {
                    setPendingAction(null);
                    setConfirmNote("");
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-zinc-200/90 bg-white px-4 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
                >
                  {t.admin.content.confirmCancel}
                </button>
                <button
                  type="button"
                  data-testid="content-confirm-submit"
                  disabled={executing}
                  onClick={() => {
                    void handleConfirmModeration();
                  }}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] px-4 text-sm font-semibold transition-colors disabled:opacity-60",
                    pendingAction.destructive
                      ? "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500"
                      : "bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
                  )}
                >
                  {executing && (
                    <LoaderCircle
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {executing
                      ? t.admin.content.confirmWorking
                      : t.admin.content.confirmProceed}
                  </span>
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
