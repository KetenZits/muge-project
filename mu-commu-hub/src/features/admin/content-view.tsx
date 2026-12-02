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
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import type {
  AdminModerationContentSnapshot,
  AdminModerationGalleryRow,
  AdminModerationUserRow,
} from "@/services/contracts";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  EntityId,
  ModerationActionType,
  ReportTargetType,
  UserRole,
} from "@/types";
import { formatAdminDateTime, getInitials } from "./utils";

type ContentTabKey = "users" | "events" | "posts" | "connect" | "gallery";

const URL_DEFAULTS = {
  tab: "users",
  q: "",
  status: "all",
  mode: "all",
};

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
      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="size-11 shrink-0 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/profile/${encodeURIComponent(user.username)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-sm font-bold text-slate-900 hover:text-[#17468C] hover:underline dark:text-[#F1F5F9] dark:hover:text-[#93C5FD]"
            >
              {user.displayName}
            </Link>
            <span className="text-xs text-slate-500 dark:text-slate-400">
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
                "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                standing === "suspended"
                  ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                  : standing === "warned"
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                    : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
              )}
            >
              {standing === "suspended"
                ? t.admin.labels.suspendedStanding
                : standing === "warned"
                  ? t.admin.labels.warnedStanding
                  : t.admin.labels.activeStanding}
            </span>
          </div>

          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {user.faculty} · {user.major} · {t.common.yearPrefix} {user.year}
          </p>

          <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {t.admin.content.reportsAgainstLabel}:{" "}
            <strong
              className={cn(
                user.openReportsCount > 0
                  ? "text-rose-700 dark:text-rose-300"
                  : "text-slate-700 dark:text-slate-200",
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-amber-500/35 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500/30"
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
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
  onDelete,
}: {
  item: AdminModerationGalleryRow;
  onDelete: (pending: PendingAction) => void;
}) {
  const { t, locale } = useTranslation();
  const resolvedSrc = useMediaUrl(item.imageUrl);

  return (
    <article
      data-testid={`content-gallery-card-${item.id}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-[#17223B]">
        {resolvedSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolvedSrc}
            alt={item.caption || item.id}
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-slate-400 dark:text-slate-500">
            <ImageIcon className="size-8" aria-hidden="true" />
          </div>
        )}

        <span
          className={cn(
            "absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs",
            item.isLocalBlob
              ? "bg-[#17468C] text-white dark:bg-[#2563EB]"
              : "bg-white/95 text-slate-700 dark:bg-[#0F172A]/90 dark:text-slate-200",
          )}
        >
          {item.isLocalBlob
            ? t.admin.content.localBlobBadge
            : t.admin.content.staticAssetBadge}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5">
          <p className="line-clamp-2 text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
            {item.caption || item.id}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {item.authorName} · @{item.authorUsername}
          </p>
          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.tags.slice(0, 4).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-[#17223B] dark:text-slate-300"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#EEF2F7] pt-3 dark:border-[#1F2E4A]">
          <time
            dateTime={item.createdAt}
            className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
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
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>{t.admin.content.actionDeletePhoto}</span>
          </button>
        </div>
      </div>
    </article>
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

  const [snapshot, setSnapshot] =
    useState<AdminModerationContentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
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
    if (!isInitialized) return;
    let cancelled = false;
    void (async () => {
      const res = await adminService.listModerationContent();
      if (cancelled) return;
      if (res.success) {
        setSnapshot(res.data);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isInitialized, dataRevision]);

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
      {/* Header */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
          {t.admin.content.pageTitle}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t.admin.content.pageSubtitle}
        </p>

        {/* 5 URL-Synced Domain Tabs */}
        <div
          role="tablist"
          aria-label={t.admin.content.pageTitle}
          className="mt-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-[#17468C] bg-[#17468C] text-white shadow-2xs dark:border-[#2563EB] dark:bg-[#2563EB]"
                    : "border-[#E2E8F0] bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-300 dark:hover:bg-[#1E2D4D]",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-200/80 text-slate-700 dark:bg-[#0F172A] dark:text-slate-300",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contextual Search & Status / Mode Filters */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-center dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInputValue}
            onChange={(e) => setSearchDraft(e.target.value)}
            data-testid="content-search-input"
            placeholder={t.admin.content.searchPlaceholder}
            aria-label={t.admin.content.searchPlaceholder}
            className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
          />
        </div>

        {activeTab === "users" && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label={t.admin.content.allStatuses}
              data-testid="content-filter-status"
              value={urlState.status}
              onChange={(e) => setUrlState({ status: e.target.value })}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-44 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
            >
              <option value="all">{t.admin.content.allStatuses}</option>
              <option value="active">{t.admin.labels.activeStanding}</option>
              <option value="warned">{t.admin.labels.warnedStanding}</option>
              <option value="suspended">{t.admin.labels.suspendedStanding}</option>
            </select>
            {operatorRole === "admin" && (
              <Link
                href={`${ADMIN_BASE_PATH}/roles`}
                data-testid="content-manage-roles-link"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#17468C]/30 bg-[#EEF4FC] px-3.5 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#DDE9FA] dark:border-[#3B82F6]/35 dark:bg-[#17468C]/35 dark:text-[#93C5FD] dark:hover:bg-[#17468C]/55"
              >
                <span>{t.admin.content.manageRolesLink}</span>
                <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        {activeTab === "events" && (
          <>
            <select
              aria-label={t.admin.content.allStatuses}
              data-testid="content-filter-status"
              value={urlState.status}
              onChange={(e) => setUrlState({ status: e.target.value })}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-40 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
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
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-44 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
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
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-40 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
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
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-44 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
            >
              <option value="all">{t.admin.content.allModes}</option>
              <option value="casual">{t.admin.labels.casualMode}</option>
              <option value="serious">{t.admin.labels.seriousMode}</option>
            </select>
          </>
        )}
      </div>

      {/* TAB 1: USERS */}
      {activeTab === "users" && (
        <section
          data-testid="content-panel-users"
          className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          {filteredUsers.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {filteredUsers.map((user) => (
                <UserDirectoryRow
                  key={user.id}
                  user={user}
                  operatorRole={operatorRole}
                  currentUserId={currentUser?.id ?? null}
                  onAction={setPendingAction}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {/* TAB 2: EVENTS */}
      {activeTab === "events" && (
        <section
          data-testid="content-panel-events"
          className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          {filteredEvents.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {filteredEvents.map((ev) => (
                <li
                  key={ev.id}
                  data-testid={`content-event-row-${ev.id}`}
                  data-status={ev.status}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModeBadge mode={ev.mode} size="sm" />
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase",
                          ev.status === "cancelled"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                            : ev.status === "ended"
                              ? "bg-slate-100 text-slate-600 dark:bg-[#17223B] dark:text-slate-300"
                              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                        )}
                      >
                        {ev.status}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {formatAdminDateTime(ev.startAt, locale)}
                      </span>
                    </div>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                      {ev.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {ev.hostName} · {ev.location} ·{" "}
                      <strong className="tabular-nums text-slate-700 dark:text-slate-200">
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
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#D8E1EC] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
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
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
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
        </section>
      )}

      {/* TAB 3: COMMUNITY POSTS */}
      {activeTab === "posts" && (
        <section
          data-testid="content-panel-posts"
          className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          {filteredPosts.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {filteredPosts.map((post) => (
                <li
                  key={post.id}
                  data-testid={`content-post-row-${post.id}`}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {post.communityName}
                      </span>
                      {post.isPinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          <Pin className="size-3" aria-hidden="true" />
                          {t.admin.content.pinnedLabel}
                        </span>
                      )}
                      <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                        {formatAdminDateTime(post.createdAt, locale)}
                      </span>
                    </div>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                      {post.title}
                    </p>
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                      {post.content}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{t.admin.content.actionDeletePost}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* TAB 4: CONNECT LISTINGS */}
      {activeTab === "connect" && (
        <section
          data-testid="content-panel-connect"
          className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          {filteredListings.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {filteredListings.map((cl) => (
                <li
                  key={cl.id}
                  data-testid={`content-listing-row-${cl.id}`}
                  data-status={cl.status}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ModeBadge mode={cl.mode} size="sm" />
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase",
                          cl.status === "closed"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                            : cl.status === "full"
                              ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300"
                              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
                        )}
                      >
                        {cl.status}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {cl.filledSlots} / {cl.maxSlots} slots
                      </span>
                    </div>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                      {cl.title}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {cl.authorName} (@{cl.authorUsername}) · {cl.workMode}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      href={`/connect?listing=${encodeURIComponent(cl.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[#D8E1EC] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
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
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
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
        </section>
      )}

      {/* TAB 5: GALLERY MEDIA */}
      {activeTab === "gallery" && (
        <section data-testid="content-panel-gallery">
          {filteredGallery.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-12 text-center text-xs text-slate-500 dark:border-[#1F2E4A] dark:bg-[#0F172A] dark:text-slate-400">
              {t.admin.content.emptyTitle}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGallery.map((item) => (
                <GalleryModerationCard
                  key={item.id}
                  item={item}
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
          className="w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:max-w-md dark:border-[#1F2E4A] dark:bg-[#131D33]"
        >
          {pendingAction && (
            <div className="space-y-4">
              <DialogHeader className="text-left">
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
                  {t.admin.content.confirmModalTitle}
                </DialogTitle>
                <DialogDescription className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t.admin.content.confirmModalDescription}
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs dark:border-[#1F2E4A] dark:bg-[#17223B]">
                <span
                  className={cn(
                    "inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                    pendingAction.destructive
                      ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300",
                  )}
                >
                  {pendingAction.actionLabel}
                </span>
                <p className="mt-1.5 font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  {pendingAction.targetLabel}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="content-confirm-note-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                  className="w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#0F172A]"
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
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D8E1EC] bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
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
                    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-colors disabled:opacity-60",
                    pendingAction.destructive
                      ? "bg-rose-600 hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500"
                      : "bg-[#17468C] hover:bg-[#0F3672] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]",
                  )}
                >
                  {executing && (
                    <LoaderCircle
                      className="size-4 animate-spin"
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
