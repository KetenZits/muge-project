"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  Minus,
  Search,
  ShieldAlert,
  ShieldCheck,
  User as UserIcon,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { useAdminGate } from "@/components/admin/admin-access-gate";
import { ADMIN_BASE_PATH } from "@/components/admin/admin-shell";
import { RoleBadge } from "@/components/admin/role-badge";
import { PageSkeleton } from "@/components/shared/loading-skeleton";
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
import type { AdminModerationUserRow } from "@/services/contracts";
import { useAuthStore } from "@/stores/auth-store";
import {
  dedupeOpsRequest,
  isOpsCacheFresh,
  isOpsCacheUsable,
  useOpsCacheStore,
} from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type { AuditLogEntry, AuditSeverity, UserRole } from "@/types";
import {
  AnimatedNumber,
  BentoCard,
  buildBentoStyle,
  useBentoSpotlight,
} from "./components/ops-motion";
import { formatAdminDateTime, getInitials } from "./utils";

const URL_DEFAULTS = {
  role: "all",
  q: "",
};

const ROLE_OPTIONS: readonly UserRole[] = ["admin", "personnel", "user"];
const TIMEOUT_OPTIONS: readonly (15 | 30 | 60)[] = [15, 30, 60];

const INPUT_CLASS =
  "h-11 rounded-[8px] border border-zinc-200 bg-zinc-50 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]";

const TILE_INPUT_CLASS =
  "h-11 w-full rounded-[8px] border border-zinc-200 bg-white px-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25";

function normalizeRole(role?: UserRole): UserRole {
  if (role === "admin" || role === "personnel") return role;
  return "user";
}

function isSecurityAuditAction(action: string): boolean {
  return (
    action.startsWith("admin.gate.") ||
    action.startsWith("admin.role.") ||
    action.startsWith("admin.access.") ||
    action.startsWith("admin.security.")
  );
}

function severityPillClass(severity: AuditSeverity): string {
  if (severity === "critical") {
    return "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (severity === "warn") {
    return "border-orange-200/90 bg-orange-50/70 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300";
  }
  return "border-blue-200/80 bg-blue-50/70 text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300";
}

function severityDotClass(severity: AuditSeverity): string {
  if (severity === "critical") return "bg-rose-500";
  if (severity === "warn") return "bg-orange-400";
  return "bg-blue-500";
}

function RoleDirectoryRow({
  user,
  isSelf,
  onSelectChangeRole,
}: {
  user: AdminModerationUserRow;
  isSelf: boolean;
  onSelectChangeRole: (user: AdminModerationUserRow) => void;
}) {
  const { t } = useTranslation();
  const avatarSrc = useMediaUrl(user.avatarUrl);
  const role = normalizeRole(user.role);
  const standing = user.moderationStatus ?? "active";

  return (
    <li
      data-testid={`roles-user-row-${user.id}`}
      data-role={role}
      className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-zinc-50/80 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_116px_104px_184px] md:items-center md:gap-4 dark:hover:bg-white/[0.03]"
    >
      {/* Account */}
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-10 shrink-0 ring-1 ring-zinc-200/80 dark:ring-white/[0.08]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-zinc-900 text-xs font-semibold text-white dark:bg-white/10 dark:text-zinc-100">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            {user.displayName}
          </p>
          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
            @{user.username} · {user.email}
          </p>
        </div>
      </div>

      {/* Faculty & Year */}
      <div className="min-w-0 text-xs text-zinc-600 dark:text-zinc-300">
        <p className="truncate font-medium text-zinc-800 dark:text-zinc-200">
          {user.faculty}
        </p>
        <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
          {user.major} · {t.common.yearPrefix} {user.year}
        </p>
      </div>

      {/* Role + Standing */}
      <div className="flex flex-wrap items-center gap-2 md:contents">
        <div>
          <RoleBadge
            role={role}
            surface="light"
            size="md"
            data-testid={`roles-user-badge-${user.id}`}
          />
        </div>

        <div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold",
              standing === "suspended"
                ? "border-rose-200/90 bg-rose-50/70 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
                : standing === "warned"
                  ? "border-orange-200/90 bg-orange-50/70 text-orange-800 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300"
                  : "border-emerald-200/90 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
            )}
          >
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                standing === "suspended"
                  ? "bg-rose-500"
                  : standing === "warned"
                    ? "bg-orange-400"
                    : "bg-emerald-500",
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
      </div>

      {/* Governance Action */}
      <div className="flex md:justify-end">
        {isSelf ? (
          <button
            type="button"
            disabled
            data-testid={`roles-change-btn-${user.id}`}
            className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-[8px] border border-zinc-200/80 bg-zinc-100/80 px-3 text-[11px] font-medium text-zinc-500 md:w-auto dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-500"
          >
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t.admin.roles.currentSessionProtected}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid={`roles-change-btn-${user.id}`}
            onClick={() => onSelectChangeRole(user)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-zinc-200/90 bg-white px-3.5 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-400 hover:bg-zinc-100 hover:text-zinc-950 md:w-auto dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:border-white/25 dark:hover:bg-[#1F1F26] dark:hover:text-[#FAFAFA]"
          >
            <UserCog className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t.admin.roles.changeRoleBtn}</span>
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Admin-Only Role Management & Console Security Console (`/wingardiumleviosa/roles`).
 * Strictly blocked for `'personnel'` with audit logging and zero mutation UI rendered.
 */
export function AdminRolesView() {
  const { t, locale } = useTranslation();
  const gate = useAdminGate();
  const [urlState, setUrlState] = useUrlState(URL_DEFAULTS);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);

  const operatorRole: UserRole =
    gate?.gateStatus.role ?? normalizeRole(currentUser?.role);
  const isAdmin = operatorRole === "admin";
  const opsUserId = gate?.gateStatus.userId ?? currentUser?.id ?? "u0";
  const canFetchOps =
    isInitialized || (isSupabaseMode() && Boolean(gate?.gateStatus.isUnlocked));

  const [users, setUsers] = useState<AdminModerationUserRow[]>(() => {
    const entry = useOpsCacheStore.getState().rolesUsers;
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : [];
  });
  const [securityLogs, setSecurityLogs] = useState<AuditLogEntry[]>(() => {
    const entry = useOpsCacheStore.getState().rolesSecurityLogs;
    return isOpsCacheUsable(entry, opsUserId) ? entry.data : [];
  });
  const [loading, setLoading] = useState(() => {
    const entry = useOpsCacheStore.getState().rolesUsers;
    return !isOpsCacheUsable(entry, opsUserId);
  });
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  const searchInputValue = searchDraft ?? urlState.q;

  // Change Role Dialog state
  const [roleTarget, setRoleTarget] = useState<AdminModerationUserRow | null>(
    null,
  );
  const [selectedRole, setSelectedRole] = useState<UserRole>("user");
  const [roleNote, setRoleNote] = useState("");
  const [roleNoteError, setRoleNoteError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState(false);

  // Rotate Passcode Form state
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscodes, setShowPasscodes] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [rotatingPasscode, setRotatingPasscode] = useState(false);
  const [updatingTimeout, setUpdatingTimeout] = useState(false);
  const handleKpiSpotlight = useBentoSpotlight<HTMLButtonElement>();

  const deniedRouteLoggedRef = useRef<string | null>(null);

  // Deduplicated audit log if a non-admin (`personnel`) hits `/wingardiumleviosa/roles` directly
  useEffect(() => {
    if (!canFetchOps || isAdmin) return;
    const actorId = gate?.gateStatus.userId ?? currentUser?.id ?? "unknown";
    const dedupeKey = `${actorId}:${operatorRole}:/wingardiumleviosa/roles`;
    if (deniedRouteLoggedRef.current === dedupeKey) return;
    deniedRouteLoggedRef.current = dedupeKey;

    void adminService.recordLog({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: gate?.gateStatus.userId ?? currentUser?.id ?? "anonymous",
      targetType: "route",
      targetId: "/wingardiumleviosa/roles",
      targetLabel: `Admin-only route blocked for ${operatorRole}`,
      route: "/wingardiumleviosa/roles",
      metadata: {
        layer: "layer4_admin_only_route",
        requiredRole: "admin",
        actorRole: operatorRole,
      },
    });
  }, [canFetchOps, isAdmin, gate?.gateStatus.userId, currentUser?.id, operatorRole]);

  // Debounced URL search sync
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

  // Load directory (lightweight users-only scope) + security audit logs ONLY when operator is confirmed Admin
  useEffect(() => {
    if (!canFetchOps || !isAdmin) return;
    let cancelled = false;
    void (async () => {
      const store = useOpsCacheStore.getState();
      const cachedUsers = store.rolesUsers;
      const cachedSecLogs = store.rolesSecurityLogs;

      if (isOpsCacheUsable(cachedUsers, opsUserId)) {
        setUsers(cachedUsers.data);
        setLoading(false);
      }
      if (isOpsCacheUsable(cachedSecLogs, opsUserId)) {
        setSecurityLogs(cachedSecLogs.data);
      }

      const usersFresh = isOpsCacheFresh(cachedUsers, opsUserId, dataRevision);
      const logsFresh = isOpsCacheFresh(cachedSecLogs, opsUserId, dataRevision);
      if (usersFresh && logsFresh) {
        setLoading(false);
        return;
      }

      const [usersRes, logsRes] = await Promise.all([
        usersFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `roles-users:${opsUserId}:${dataRevision}`,
              () => adminService.listRoleUsers(),
            ),
        logsFresh
          ? Promise.resolve(null)
          : dedupeOpsRequest(
              `roles-security-logs:${opsUserId}:${dataRevision}`,
              () =>
                adminService.listLogs({
                  category: "admin",
                  page: 1,
                  pageSize: 50,
                }),
            ),
      ]);
      if (cancelled) return;
      if (usersRes?.success) {
        setUsers(usersRes.data);
        useOpsCacheStore
          .getState()
          .setRolesUsers(usersRes.data, opsUserId, dataRevision);
      }
      if (logsRes?.success) {
        const filtered = logsRes.data.items
          .filter((entry) => isSecurityAuditAction(entry.action))
          .slice(0, 12);
        setSecurityLogs(filtered);
        useOpsCacheStore
          .getState()
          .setRolesSecurityLogs(filtered, opsUserId, dataRevision);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [canFetchOps, isAdmin, opsUserId, dataRevision]);

  const roleCounts = useMemo(() => {
    const counts = { admin: 0, personnel: 0, user: 0 };
    for (const u of users) {
      counts[normalizeRole(u.role)]++;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const qLower = urlState.q.trim().toLocaleLowerCase();
    return [...users]
      .filter((u) => {
        const role = normalizeRole(u.role);
        if (urlState.role !== "all" && role !== urlState.role) return false;
        if (qLower) {
          const hay =
            `${u.displayName} ${u.username} ${u.faculty} ${u.major} ${u.email} ${role}`.toLocaleLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank: Record<UserRole, number> = {
          admin: 0,
          personnel: 1,
          user: 2,
        };
        const diff = rank[normalizeRole(a.role)] - rank[normalizeRole(b.role)];
        if (diff !== 0) return diff;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [users, urlState.role, urlState.q]);

  // ============================================================================
  // STRICT ADMIN-ONLY ROUTE GUARD (Personnel blocked cleanly)
  // ============================================================================
  if (canFetchOps && !isAdmin) {
    return (
      <BentoCard
        as="section"
        delayIndex={0}
        outerRadius={24}
        padPx={24}
        data-testid="admin-roles-forbidden"
        className="mx-auto max-w-xl rounded-[24px] p-7 text-center sm:p-9"
      >
        <div className="mx-auto flex size-14 items-center justify-center rounded-[12px] border border-orange-200/90 bg-orange-50 text-orange-700 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-300">
          <ShieldAlert className="size-7" aria-hidden="true" />
        </div>
        <div className="mt-4 flex justify-center">
          <RoleBadge role={operatorRole} surface="light" size="md" />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
          {t.admin.rbac.adminOnlyTitle}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          {t.admin.rbac.adminOnlyDescription}
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href={ADMIN_BASE_PATH}
            data-testid="admin-roles-back-overview"
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-zinc-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.admin.rbac.backToOverview}</span>
          </Link>
        </div>
      </BentoCard>
    );
  }

  if (loading && users.length === 0) {
    return <PageSkeleton cards={4} columns={3} />;
  }

  const openChangeRoleDialog = (target: AdminModerationUserRow) => {
    setRoleTarget(target);
    setSelectedRole(normalizeRole(target.role));
    setRoleNote("");
    setRoleNoteError(null);
  };

  const handleConfirmRoleChange = async () => {
    if (!roleTarget || savingRole) return;
    const trimmed = roleNote.trim();
    if (trimmed.length < 5) {
      setRoleNoteError(t.admin.roles.dialogNoteMinError);
      return;
    }
    setSavingRole(true);
    setRoleNoteError(null);
    try {
      const res = await adminService.changeUserRole(
        roleTarget.id,
        selectedRole,
        trimmed,
      );
      if (!res.success) {
        toast.error(res.error.message || t.admin.roles.roleChangeErrorToast);
        return;
      }
      toast.success(t.admin.roles.roleChangedToast);
      setRoleTarget(null);
      setRoleNote("");
      bumpDataRevision();
    } finally {
      setSavingRole(false);
    }
  };

  const handleRotatePasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (rotatingPasscode) return;
    setPasscodeError(null);

    if (!currentPasscode) {
      setPasscodeError(t.admin.roles.currentPasscodeRequiredError);
      return;
    }
    if (newPasscode.length < 8) {
      setPasscodeError(t.admin.roles.passcodeMinError);
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPasscodeError(t.admin.roles.passcodeMismatchError);
      return;
    }

    setRotatingPasscode(true);
    try {
      const res = await adminService.updateConsoleSecurity({
        currentPassword: currentPasscode,
        newPassword: newPasscode,
      });
      if (!res.success) {
        setPasscodeError(res.error.message);
        return;
      }
      setCurrentPasscode("");
      setNewPasscode("");
      setConfirmPasscode("");
      toast.success(t.admin.roles.passcodeRotatedToast);
      await gate?.refreshGateStatus();
      bumpDataRevision();
    } finally {
      setRotatingPasscode(false);
    }
  };

  const handleSelectTimeout = async (minutes: 15 | 30 | 60) => {
    if (updatingTimeout || gate?.gateStatus.sessionTimeoutMinutes === minutes) {
      return;
    }
    setUpdatingTimeout(true);
    try {
      const res = await adminService.updateConsoleSecurity({
        sessionTimeoutMinutes: minutes,
      });
      if (!res.success) {
        toast.error(res.error.message);
        return;
      }
      toast.success(t.admin.roles.timeoutUpdatedToast);
      await gate?.refreshGateStatus();
      bumpDataRevision();
    } finally {
      setUpdatingTimeout(false);
    }
  };

  const capabilityRows: readonly {
    label: string;
    admin: boolean;
    personnel: boolean;
    user: boolean;
  }[] = [
    {
      label: t.admin.roles.matrixCapConsoleAccess,
      admin: true,
      personnel: true,
      user: false,
    },
    {
      label: t.admin.roles.matrixCapModerateContent,
      admin: true,
      personnel: true,
      user: false,
    },
    {
      label: t.admin.roles.matrixCapViewLogs,
      admin: true,
      personnel: true,
      user: false,
    },
    {
      label: t.admin.roles.matrixCapManageRoles,
      admin: true,
      personnel: false,
      user: false,
    },
    {
      label: t.admin.roles.matrixCapRotatePasscode,
      admin: true,
      personnel: false,
      user: false,
    },
  ];

  const activeTimeout = gate?.gateStatus.sessionTimeoutMinutes ?? 30;
  const targetCurrentRole = roleTarget
    ? normalizeRole(roleTarget.role)
    : "user";
  const isGrantingPrivilege =
    targetCurrentRole === "user" &&
    (selectedRole === "admin" || selectedRole === "personnel");
  const isDemotingStaff =
    targetCurrentRole !== "user" && selectedRole === "user";

  return (
    <div data-testid="admin-roles-view" className="space-y-6">
      {/* Header */}
      <BentoCard
        as="div"
        delayIndex={0}
        outerRadius={20}
        padPx={20}
        className="rounded-[20px] p-5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
            {t.admin.roles.pageTitle}
          </h2>
          <RoleBadge role="admin" surface="light" size="sm" />
        </div>
        {t.admin.roles.pageSubtitle ? (
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {t.admin.roles.pageSubtitle}
          </p>
        ) : null}
      </BentoCard>

      {/* ====================================================================
          SECTION 1: 3 CLICKABLE ROLE KPI CARDS + CAPABILITIES MATRIX
         ==================================================================== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {(
          [
            {
              role: "admin" as const,
              label: t.admin.roles.kpiAdmins,
              count: roleCounts.admin,
              icon: ShieldCheck,
              dotClass: "bg-zinc-950 dark:bg-white",
            },
            {
              role: "personnel" as const,
              label: t.admin.roles.kpiPersonnel,
              count: roleCounts.personnel,
              icon: UserCog,
              dotClass: "bg-blue-500",
            },
            {
              role: "user" as const,
              label: t.admin.roles.kpiUsers,
              count: roleCounts.user,
              icon: UserIcon,
              dotClass: "bg-zinc-400 dark:bg-zinc-500",
            },
          ] as const
        ).map((card, idx) => {
          const Icon = card.icon;
          const active = urlState.role === card.role;
          return (
            <button
              key={card.role}
              type="button"
              data-testid={`roles-kpi-${card.role}`}
              aria-pressed={active}
              onPointerMove={handleKpiSpotlight}
              style={buildBentoStyle({ delayIndex: idx + 1, outerRadius: 20, padPx: 20 })}
              onClick={() =>
                setUrlState({ role: active ? "all" : card.role })
              }
              className={cn(
                "ops-card ops-enter ops-bento-spotlight concentric-card flex min-h-11 flex-col rounded-[20px] p-5 text-left transition-colors",
                active
                  ? "border-zinc-950 ring-1 ring-zinc-950/15 dark:border-white/40 dark:ring-white/15"
                  : "hover:border-zinc-300 dark:hover:border-white/15",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <span
                    className={cn("size-1.5 shrink-0 rounded-full", card.dotClass)}
                    aria-hidden="true"
                  />
                  <span>{card.label}</span>
                </span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-zinc-200/80 bg-zinc-100/80 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums text-zinc-950 dark:text-[#FAFAFA]">
                <AnimatedNumber value={card.count} />
              </p>
              <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                {t.admin.roles.kpiClickToFilter}
              </p>
            </button>
          );
        })}
      </div>

      {/* Compact Role Capabilities Matrix */}
      <BentoCard
        as="section"
        delayIndex={4}
        outerRadius={20}
        padPx={20}
        className="overflow-hidden rounded-[20px]"
      >
        <div className="border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.06]">
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
            {t.admin.roles.matrixTitle}
          </h3>
          {t.admin.roles.matrixSubtitle ? (
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.roles.matrixSubtitle}
            </p>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-xs">
            <thead className="border-b border-zinc-200/70 bg-zinc-50/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3">
                  {t.admin.roles.matrixCapabilityCol}
                </th>
                <th className="px-4 py-3 text-center">
                  {t.admin.rbac.roleNames.admin}
                </th>
                <th className="px-4 py-3 text-center">
                  {t.admin.rbac.roleNames.personnel}
                </th>
                <th className="px-4 py-3 text-center">
                  {t.admin.rbac.roleNames.user}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {capabilityRows.map((row) => (
                <tr
                  key={row.label}
                  className="transition-colors hover:bg-zinc-50/80 dark:hover:bg-white/[0.02]"
                >
                  <td className="px-5 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                    {row.label}
                  </td>
                  {([row.admin, row.personnel, row.user] as const).map(
                    (allowed, idx) => (
                      <td key={idx} className="px-4 py-3 text-center">
                        {allowed ? (
                          <span
                            aria-label={t.admin.roles.matrixAllowed}
                            className="inline-flex size-6 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                          >
                            <Check className="size-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <span
                            aria-label={t.admin.roles.matrixRestricted}
                            className="inline-flex size-6 items-center justify-center rounded-full border border-zinc-200/80 bg-zinc-100 text-zinc-400 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-600"
                          >
                            <Minus className="size-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </BentoCard>

      {/* ====================================================================
          SECTION 2: SEARCHABLE USER ROLE DIRECTORY
         ==================================================================== */}
      <BentoCard
        as="section"
        delayIndex={5}
        outerRadius={20}
        padPx={20}
        data-testid="roles-directory-section"
        className="overflow-hidden rounded-[20px]"
      >
        <div className="flex flex-col gap-3 border-b border-zinc-200/70 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.roles.directoryTitle}
            </h3>
            {t.admin.roles.directorySubtitle ? (
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t.admin.roles.directorySubtitle}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInputValue}
                onChange={(e) => setSearchDraft(e.target.value)}
                data-testid="roles-search-input"
                placeholder={t.admin.roles.searchPlaceholder}
                aria-label={t.admin.roles.searchPlaceholder}
                className={cn(INPUT_CLASS, "w-full pr-3.5 pl-10")}
              />
            </div>

            <select
              aria-label={t.admin.roles.filterAllRoles}
              data-testid="roles-filter-select"
              value={urlState.role}
              onChange={(e) => setUrlState({ role: e.target.value })}
              className={cn(INPUT_CLASS, "w-full px-3 sm:w-40")}
            >
              <option value="all">{t.admin.roles.filterAllRoles}</option>
              <option value="admin">{t.admin.rbac.roleNames.admin}</option>
              <option value="personnel">
                {t.admin.rbac.roleNames.personnel}
              </option>
              <option value="user">{t.admin.rbac.roleNames.user}</option>
            </select>
          </div>
        </div>

        {/* Desktop Column Headers */}
        <div className="hidden border-b border-zinc-200/70 bg-zinc-50/80 px-5 py-2.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_116px_104px_184px] md:gap-4 dark:border-white/[0.06] dark:bg-white/[0.02] dark:text-zinc-400">
          <span>{t.admin.roles.colUser}</span>
          <span>{t.admin.roles.colFacultyYear}</span>
          <span>{t.admin.roles.colRole}</span>
          <span>{t.admin.roles.colStanding}</span>
          <span className="text-right">{t.admin.roles.colActions}</span>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.roles.emptyDirectoryTitle}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.roles.emptyDirectoryDescription}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
            {filteredUsers.map((user) => (
              <RoleDirectoryRow
                key={user.id}
                user={user}
                isSelf={user.id === (gate?.gateStatus.userId ?? currentUser?.id)}
                onSelectChangeRole={openChangeRoleDialog}
              />
            ))}
          </ul>
        )}
      </BentoCard>

      {/* ====================================================================
          SECTION 3: CONSOLE SECURITY POLICY + RECENT SECURITY AUDIT LOGS
         ==================================================================== */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Console Security & Password Policy */}
        <BentoCard
          as="section"
          delayIndex={6}
          outerRadius={22}
          padPx={20}
          data-testid="roles-security-policy-card"
          className="space-y-5 rounded-[22px] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-zinc-200/80 bg-zinc-100/80 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-200">
              <KeyRound className="size-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.roles.securityTitle}
              </h3>
              {t.admin.roles.securitySubtitle ? (
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t.admin.roles.securitySubtitle}
                </p>
              ) : null}
            </div>
          </div>

          {/* Rotate Passcode Form */}
          <form
            onSubmit={handleRotatePasscode}
            className="ops-tile space-y-3.5 rounded-[12px] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.roles.rotatePasscodeHeading}
              </h4>
              <button
                type="button"
                onClick={() => setShowPasscodes((prev) => !prev)}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-[#FAFAFA]"
              >
                {showPasscodes ? (
                  <>
                    <EyeOff className="size-3.5" aria-hidden="true" />
                    <span>{t.admin.gate.hidePasscode}</span>
                  </>
                ) : (
                  <>
                    <Eye className="size-3.5" aria-hidden="true" />
                    <span>{t.admin.gate.showPasscode}</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="rotate-current-passcode"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  {t.admin.roles.currentPasscodeLabel}
                </label>
                <input
                  id="rotate-current-passcode"
                  type={showPasscodes ? "text" : "password"}
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  data-testid="security-current-passcode"
                  autoComplete="current-password"
                  className={TILE_INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rotate-new-passcode"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {t.admin.roles.newPasscodeLabel}
                  </label>
                  <input
                    id="rotate-new-passcode"
                    type={showPasscodes ? "text" : "password"}
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                    data-testid="security-new-passcode"
                    autoComplete="new-password"
                    className={TILE_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="rotate-confirm-passcode"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {t.admin.roles.confirmPasscodeLabel}
                  </label>
                  <input
                    id="rotate-confirm-passcode"
                    type={showPasscodes ? "text" : "password"}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    data-testid="security-confirm-passcode"
                    autoComplete="new-password"
                    className={TILE_INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {passcodeError && (
              <p
                role="alert"
                data-testid="security-password-error"
                className="flex items-center gap-1.5 rounded-lg border border-rose-200/90 bg-rose-50/80 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300"
              >
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{passcodeError}</span>
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              {gate?.gateStatus.passwordUpdatedAt && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {t.admin.roles.passcodeLastUpdatedPrefix}:{" "}
                  <strong className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                    {formatAdminDateTime(
                      gate.gateStatus.passwordUpdatedAt,
                      locale,
                    )}
                  </strong>
                </p>
              )}

              <button
                type="submit"
                disabled={rotatingPasscode}
                data-testid="security-rotate-submit"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {rotatingPasscode ? (
                  <>
                    <LoaderCircle
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <span>{t.admin.roles.rotatingPasscodeBtn}</span>
                  </>
                ) : (
                  <span>{t.admin.roles.rotatePasscodeBtn}</span>
                )}
              </button>
            </div>
          </form>

          {/* Auto-Lock Session Timeout Selector */}
          <div className="ops-tile space-y-2.5 rounded-[12px] p-4">
            <div className="flex items-center gap-2">
              <Clock
                className="size-4 text-zinc-600 dark:text-zinc-300"
                aria-hidden="true"
              />
              <h4 className="text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.roles.timeoutHeading}
              </h4>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.roles.timeoutDescription}
            </p>
            <div
              role="group"
              aria-label={t.admin.roles.timeoutHeading}
              className="grid grid-cols-3 gap-2 pt-1"
            >
              {TIMEOUT_OPTIONS.map((mins) => {
                const selected = activeTimeout === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    disabled={updatingTimeout}
                    aria-pressed={selected}
                    data-testid={`security-timeout-${mins}`}
                    onClick={() => {
                      void handleSelectTimeout(mins);
                    }}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center rounded-[8px] border px-3 text-xs font-semibold tabular-nums transition-colors",
                      selected
                        ? "border-zinc-950 bg-zinc-950 text-white shadow-2xs dark:border-white dark:bg-white dark:text-zinc-950"
                        : "border-zinc-200/90 bg-white text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#121216] dark:text-zinc-300 dark:hover:bg-[#1F1F26] dark:hover:text-[#FAFAFA]",
                    )}
                  >
                    {mins} {t.admin.roles.timeoutMinutesUnit}
                  </button>
                );
              })}
            </div>
          </div>
        </BentoCard>

        {/* Recent Access & Role Security Logs */}
        <BentoCard
          as="section"
          delayIndex={7}
          outerRadius={22}
          padPx={20}
          data-testid="roles-security-logs-card"
          className="flex flex-col overflow-hidden rounded-[22px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.06]">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.roles.securityLogsTitle}
              </h3>
              {t.admin.roles.securityLogsSubtitle ? (
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t.admin.roles.securityLogsSubtitle}
                </p>
              ) : null}
            </div>
            <Link
              href={`${ADMIN_BASE_PATH}/logs?category=admin`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[8px] border border-zinc-200/90 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-300 dark:hover:bg-[#1F1F26] dark:hover:text-[#FAFAFA]"
            >
              <span>{t.admin.roles.viewAllSecurityLogs}</span>
              <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {securityLogs.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-10 text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.roles.securityLogsEmpty}
            </div>
          ) : (
            <ul
              data-testid="roles-security-logs-list"
              className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]"
            >
              {securityLogs.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 px-5 py-3.5 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-center sm:justify-between sm:gap-3 dark:hover:bg-white/[0.03]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                          severityPillClass(entry.severity),
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            severityDotClass(entry.severity),
                          )}
                          aria-hidden="true"
                        />
                        <span>{t.admin.auditSeverities[entry.severity]}</span>
                      </span>
                      <code className="rounded-md border border-zinc-200/80 bg-zinc-100/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-zinc-800 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-200">
                        {entry.action}
                      </code>
                    </div>
                    <p className="truncate text-xs text-zinc-700 dark:text-zinc-200">
                      {entry.targetLabel || entry.targetId || "—"}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {entry.actorName ??
                        entry.actorId ??
                        t.admin.labels.systemActor}
                    </p>
                  </div>

                  <time
                    dateTime={entry.timestamp}
                    className="shrink-0 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500"
                  >
                    {formatAdminDateTime(entry.timestamp, locale)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>
      </div>

      {/* ====================================================================
          CHANGE ROLE DIALOG
         ==================================================================== */}
      <Dialog
        open={Boolean(roleTarget)}
        onOpenChange={(open) => {
          if (!open && !savingRole) {
            setRoleTarget(null);
            setRoleNote("");
            setRoleNoteError(null);
          }
        }}
      >
        <DialogContent
          data-testid="change-role-dialog"
          className="ops-console w-[calc(100vw-1.5rem)] max-w-lg rounded-[20px] border border-zinc-200/80 bg-white p-6 dark:border-white/[0.08] dark:bg-[#121216]"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.roles.dialogTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
              {t.admin.roles.dialogDescription}
            </DialogDescription>
          </DialogHeader>

          {roleTarget && (
            <div className="mt-2 space-y-4">
              {/* Target Account Card */}
              <div className="ops-tile flex items-center justify-between gap-3 rounded-[8px] p-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    {t.admin.roles.dialogTargetLabel}
                  </p>
                  <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {roleTarget.displayName}
                  </p>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                    @{roleTarget.username} · {roleTarget.faculty}
                  </p>
                </div>
                <RoleBadge
                  role={targetCurrentRole}
                  surface="light"
                  size="md"
                />
              </div>

              {/* 3 Tactile Role Option Cards */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {t.admin.roles.dialogSelectRoleLabel}
                </p>
                <div className="space-y-2">
                  {ROLE_OPTIONS.map((roleOpt) => {
                    const checked = selectedRole === roleOpt;
                    return (
                      <button
                        key={roleOpt}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        data-testid={`role-option-${roleOpt}`}
                        onClick={() => setSelectedRole(roleOpt)}
                        className={cn(
                          "flex min-h-11 w-full items-start justify-between gap-3 rounded-[8px] border p-3 text-left transition-colors",
                          checked
                            ? "border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950/15 dark:border-white/35 dark:bg-white/[0.06] dark:ring-white/15"
                            : "border-zinc-200/80 bg-white hover:bg-zinc-50 dark:border-white/[0.07] dark:bg-[#18181D] dark:hover:bg-[#1F1F26]",
                        )}
                      >
                        <div className="min-w-0 space-y-1">
                          <RoleBadge role={roleOpt} surface="light" size="sm" />
                          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                            {t.admin.rbac.roleShortDescriptions[roleOpt]}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                            checked
                              ? "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                              : "border-zinc-300 bg-white dark:border-white/20 dark:bg-[#121216]",
                          )}
                        >
                          {checked && (
                            <Check className="size-3" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Contextual Privilege Grant / Demote Warning */}
              {(isGrantingPrivilege || isDemotingStaff) && (
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-[8px] border px-3.5 py-2.5 text-xs",
                    isGrantingPrivilege
                      ? "border-orange-200/90 bg-orange-50/80 text-orange-900 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-200"
                      : "border-rose-200/90 bg-rose-50/80 text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200",
                  )}
                >
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {isGrantingPrivilege
                      ? t.admin.roles.dialogPrivilegeWarning
                      : t.admin.roles.dialogDemoteWarning}
                  </span>
                </div>
              )}

              {/* Mandatory Audit Reason */}
              <div className="space-y-1.5">
                <label
                  htmlFor="role-change-note"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  {t.admin.roles.dialogNoteLabel}
                </label>
                <textarea
                  id="role-change-note"
                  rows={3}
                  value={roleNote}
                  onChange={(e) => {
                    setRoleNote(e.target.value);
                    if (roleNoteError) setRoleNoteError(null);
                  }}
                  data-testid="role-change-note-input"
                  placeholder={t.admin.roles.dialogNotePlaceholder}
                  className="w-full rounded-[8px] border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/25 dark:focus:bg-[#1F1F26]"
                />
                {roleNoteError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    {roleNoteError}
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={savingRole}
                  onClick={() => setRoleTarget(null)}
                  className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-zinc-200/90 bg-white px-4 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.09] dark:bg-[#18181D] dark:text-zinc-200 dark:hover:bg-[#1F1F26]"
                >
                  {t.admin.roles.dialogCancel}
                </button>
                <button
                  type="button"
                  disabled={
                    savingRole ||
                    selectedRole === targetCurrentRole ||
                    roleNote.trim().length < 5
                  }
                  data-testid="role-change-submit"
                  onClick={() => {
                    void handleConfirmRoleChange();
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-zinc-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  {savingRole ? (
                    <>
                      <LoaderCircle
                        className="size-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <span>{t.admin.roles.dialogSaving}</span>
                    </>
                  ) : (
                    <span>{t.admin.roles.dialogConfirm}</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
