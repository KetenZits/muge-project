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
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import type { AdminModerationUserRow } from "@/services/contracts";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { AuditLogEntry, AuditSeverity, UserRole } from "@/types";
import { formatAdminDateTime, getInitials } from "./utils";

const URL_DEFAULTS = {
  role: "all",
  q: "",
};

const ROLE_OPTIONS: readonly UserRole[] = ["admin", "personnel", "user"];
const TIMEOUT_OPTIONS: readonly (15 | 30 | 60)[] = [15, 30, 60];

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
  if (severity === "critical")
    return "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300";
  if (severity === "warn")
    return "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300";
  return "bg-blue-50 text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]";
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
      className="flex flex-col gap-3 px-5 py-4 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_116px_104px_184px] md:items-center md:gap-4"
    >
      {/* Account */}
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="size-10 shrink-0 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
          {avatarSrc && <AvatarImage src={avatarSrc} alt={user.displayName} />}
          <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
            {getInitials(user.displayName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
            {user.displayName}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            @{user.username} · {user.email}
          </p>
        </div>
      </div>

      {/* Faculty & Year */}
      <div className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
        <p className="truncate font-medium text-slate-800 dark:text-slate-200">
          {user.faculty}
        </p>
        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
          {user.major} · {t.common.yearPrefix} {user.year}
        </p>
      </div>

      {/* Role + Standing (grouped cleanly on mobile, separate columns on desktop) */}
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
              "inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold",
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
      </div>

      {/* Governance Action */}
      <div className="flex md:justify-end">
        {isSelf ? (
          <button
            type="button"
            disabled
            data-testid={`roles-change-btn-${user.id}`}
            className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[11px] font-semibold text-slate-500 md:w-auto dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-400"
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
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#17468C]/45 hover:bg-[#EEF4FC] hover:text-[#17468C] md:w-auto dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35 dark:hover:text-[#93C5FD]"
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

  const [users, setUsers] = useState<AdminModerationUserRow[]>([]);
  const [securityLogs, setSecurityLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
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

  const deniedRouteLoggedRef = useRef<string | null>(null);

  // Deduplicated audit log if a non-admin (`personnel`) hits `/wingardiumleviosa/roles` directly
  useEffect(() => {
    if (!isInitialized || isAdmin) return;
    const dedupeKey = `${currentUser?.id ?? "unknown"}:${operatorRole}:/wingardiumleviosa/roles`;
    if (deniedRouteLoggedRef.current === dedupeKey) return;
    deniedRouteLoggedRef.current = dedupeKey;

    void adminService.recordLog({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: currentUser?.id ?? "anonymous",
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
  }, [isInitialized, isAdmin, currentUser?.id, operatorRole]);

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

  // Load directory + security audit logs ONLY when operator is confirmed Admin
  useEffect(() => {
    if (!isInitialized || !isAdmin) return;
    let cancelled = false;
    void (async () => {
      const [contentRes, logsRes] = await Promise.all([
        adminService.listModerationContent(),
        adminService.listLogs({ category: "admin", page: 1, pageSize: 50 }),
      ]);
      if (cancelled) return;
      if (contentRes.success) {
        setUsers(contentRes.data.users);
      }
      if (logsRes.success) {
        setSecurityLogs(
          logsRes.data.items
            .filter((entry) => isSecurityAuditAction(entry.action))
            .slice(0, 12),
        );
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isInitialized, isAdmin, dataRevision]);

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
  if (isInitialized && !isAdmin) {
    return (
      <section
        data-testid="admin-roles-forbidden"
        className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-white p-7 text-center shadow-xs sm:p-9 dark:border-amber-500/35 dark:bg-[#0F172A]"
      >
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/35">
          <ShieldAlert className="size-7" aria-hidden="true" />
        </div>
        <div className="mt-4 flex justify-center">
          <RoleBadge role={operatorRole} surface="light" size="md" />
        </div>
        <h2 className="mt-4 text-xl font-bold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
          {t.admin.rbac.adminOnlyTitle}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t.admin.rbac.adminOnlyDescription}
        </p>
        <div className="mt-6 flex justify-center">
          <Link
            href={ADMIN_BASE_PATH}
            data-testid="admin-roles-back-overview"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#17468C] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0F3672] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.admin.rbac.backToOverview}</span>
          </Link>
        </div>
      </section>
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
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
            {t.admin.roles.pageTitle}
          </h2>
          <RoleBadge role="admin" surface="light" size="sm" />
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t.admin.roles.pageSubtitle}
        </p>
      </div>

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
              iconClass:
                "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
            },
            {
              role: "personnel" as const,
              label: t.admin.roles.kpiPersonnel,
              count: roleCounts.personnel,
              icon: UserCog,
              iconClass:
                "bg-[#EEF4FC] text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]",
            },
            {
              role: "user" as const,
              label: t.admin.roles.kpiUsers,
              count: roleCounts.user,
              icon: UserIcon,
              iconClass:
                "bg-slate-100 text-slate-700 dark:bg-[#17223B] dark:text-slate-300",
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          const active = urlState.role === card.role;
          return (
            <button
              key={card.role}
              type="button"
              data-testid={`roles-kpi-${card.role}`}
              aria-pressed={active}
              onClick={() =>
                setUrlState({ role: active ? "all" : card.role })
              }
              className={cn(
                "flex min-h-11 flex-col rounded-2xl border bg-white p-5 text-left transition-colors dark:bg-[#0F172A]",
                active
                  ? "border-[#17468C] ring-2 ring-[#17468C]/20 dark:border-[#60A5FA] dark:ring-[#60A5FA]/25"
                  : "border-[#E2E8F0] hover:border-[#17468C]/40 dark:border-[#1F2E4A] dark:hover:border-[#60A5FA]/45",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-xl",
                    card.iconClass,
                  )}
                >
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                {card.count}
              </p>
              <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.admin.roles.kpiClickToFilter}
              </p>
            </button>
          );
        })}
      </div>

      {/* Compact Role Capabilities Matrix */}
      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]">
        <div className="border-b border-[#EEF2F7] px-5 py-4 dark:border-[#1F2E4A]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
            {t.admin.roles.matrixTitle}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.admin.roles.matrixSubtitle}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-xs">
            <thead className="border-b border-[#EEF2F7] bg-[#F8FAFC] text-[11px] font-semibold text-slate-500 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">{t.admin.roles.matrixCapabilityCol}</th>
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
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
              {capabilityRows.map((row) => (
                <tr
                  key={row.label}
                  className="hover:bg-[#F8FAFC]/60 dark:hover:bg-[#17223B]/60"
                >
                  <td className="px-5 py-3 font-medium text-slate-800 dark:text-slate-200">
                    {row.label}
                  </td>
                  {([row.admin, row.personnel, row.user] as const).map(
                    (allowed, idx) => (
                      <td key={idx} className="px-4 py-3 text-center">
                        {allowed ? (
                          <span
                            aria-label={t.admin.roles.matrixAllowed}
                            className="inline-flex size-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          >
                            <Check className="size-3.5" aria-hidden="true" />
                          </span>
                        ) : (
                          <span
                            aria-label={t.admin.roles.matrixRestricted}
                            className="inline-flex size-6 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-[#17223B] dark:text-slate-500"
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
      </section>

      {/* ====================================================================
          SECTION 2: SEARCHABLE USER ROLE DIRECTORY
         ==================================================================== */}
      <section
        data-testid="roles-directory-section"
        className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
      >
        <div className="flex flex-col gap-3 border-b border-[#EEF2F7] p-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#1F2E4A]">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
              {t.admin.roles.directoryTitle}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.admin.roles.directorySubtitle}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInputValue}
                onChange={(e) => setSearchDraft(e.target.value)}
                data-testid="roles-search-input"
                placeholder={t.admin.roles.searchPlaceholder}
                aria-label={t.admin.roles.searchPlaceholder}
                className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#131D33]"
              />
            </div>

            <select
              aria-label={t.admin.roles.filterAllRoles}
              data-testid="roles-filter-select"
              value={urlState.role}
              onChange={(e) => setUrlState({ role: e.target.value })}
              className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] px-3 text-sm text-slate-800 sm:w-40 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9]"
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
        <div className="hidden border-b border-[#EEF2F7] bg-[#F8FAFC] px-5 py-2.5 text-[11px] font-semibold text-slate-500 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1.15fr)_116px_104px_184px] md:gap-4 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-400">
          <span>{t.admin.roles.colUser}</span>
          <span>{t.admin.roles.colFacultyYear}</span>
          <span>{t.admin.roles.colRole}</span>
          <span>{t.admin.roles.colStanding}</span>
          <span className="text-right">{t.admin.roles.colActions}</span>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
              {t.admin.roles.emptyDirectoryTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.admin.roles.emptyDirectoryDescription}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]">
            {filteredUsers.map((user) => (
              <RoleDirectoryRow
                key={user.id}
                user={user}
                isSelf={user.id === currentUser?.id}
                onSelectChangeRole={openChangeRoleDialog}
              />
            ))}
          </ul>
        )}
      </section>

      {/* ====================================================================
          SECTION 3: CONSOLE SECURITY POLICY + RECENT SECURITY AUDIT LOGS
         ==================================================================== */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Console Security & Password Policy */}
        <section
          data-testid="roles-security-policy-card"
          className="space-y-6 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FC] text-[#17468C] dark:bg-[#17468C]/35 dark:text-[#93C5FD]">
              <KeyRound className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                {t.admin.roles.securityTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.admin.roles.securitySubtitle}
              </p>
            </div>
          </div>

          {/* Rotate Passcode Form */}
          <form
            onSubmit={handleRotatePasscode}
            className="space-y-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#1F2E4A] dark:bg-[#17223B]/70"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 dark:text-[#F1F5F9]">
                {t.admin.roles.rotatePasscodeHeading}
              </h4>
              <button
                type="button"
                onClick={() => setShowPasscodes((prev) => !prev)}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-[#1E2D4D]"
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
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                  className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-sm text-slate-900 focus:border-[#17468C] dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="rotate-new-passcode"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                    className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-sm text-slate-900 focus:border-[#17468C] dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rotate-confirm-passcode"
                    className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                    className="h-11 w-full rounded-xl border border-[#D8E1EC] bg-white px-3.5 text-sm text-slate-900 focus:border-[#17468C] dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                  />
                </div>
              </div>
            </div>

            {passcodeError && (
              <p
                role="alert"
                data-testid="security-password-error"
                className="flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
              >
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{passcodeError}</span>
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              {gate?.gateStatus.passwordUpdatedAt && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.admin.roles.passcodeLastUpdatedPrefix}:{" "}
                  <strong className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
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
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17468C] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0F3672] disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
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
          <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#1F2E4A] dark:bg-[#17223B]/70">
            <div className="flex items-center gap-2">
              <Clock
                className="size-4 text-[#17468C] dark:text-[#60A5FA]"
                aria-hidden="true"
              />
              <h4 className="text-xs font-bold text-slate-900 dark:text-[#F1F5F9]">
                {t.admin.roles.timeoutHeading}
              </h4>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
                      "inline-flex min-h-11 items-center justify-center rounded-xl border px-3 text-xs font-bold tabular-nums transition-colors",
                      selected
                        ? "border-[#17468C] bg-[#17468C] text-white shadow-2xs dark:border-[#2563EB] dark:bg-[#2563EB]"
                        : "border-[#D8E1EC] bg-white text-slate-700 hover:border-[#17468C]/40 hover:bg-[#EEF4FC] dark:border-[#2A3B5C] dark:bg-[#0F172A] dark:text-slate-300 dark:hover:border-[#60A5FA]/50 dark:hover:bg-[#17468C]/35",
                    )}
                  >
                    {mins} {t.admin.roles.timeoutMinutesUnit}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Recent Access & Role Security Logs */}
        <section
          data-testid="roles-security-logs-card"
          className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white dark:border-[#1F2E4A] dark:bg-[#0F172A]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F7] px-5 py-4 dark:border-[#1F2E4A]">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                {t.admin.roles.securityLogsTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t.admin.roles.securityLogsSubtitle}
              </p>
            </div>
            <Link
              href={`${ADMIN_BASE_PATH}/logs?category=admin`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#93C5FD] dark:hover:bg-[#17468C]/35"
            >
              <span>{t.admin.roles.viewAllSecurityLogs}</span>
              <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {securityLogs.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-10 text-xs text-slate-500 dark:text-slate-400">
              {t.admin.roles.securityLogsEmpty}
            </div>
          ) : (
            <ul
              data-testid="roles-security-logs-list"
              className="divide-y divide-[#EEF2F7] dark:divide-[#1F2E4A]"
            >
              {securityLogs.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          severityPillClass(entry.severity),
                        )}
                      >
                        {t.admin.auditSeverities[entry.severity]}
                      </span>
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:bg-[#17223B] dark:text-[#93C5FD]">
                        {entry.action}
                      </code>
                    </div>
                    <p className="truncate text-xs text-slate-700 dark:text-slate-200">
                      {entry.targetLabel || entry.targetId || "—"}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {entry.actorName ?? entry.actorId ?? t.admin.labels.systemActor}
                    </p>
                  </div>

                  <time
                    dateTime={entry.timestamp}
                    className="shrink-0 text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
                  >
                    {formatAdminDateTime(entry.timestamp, locale)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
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
          className="max-w-lg rounded-2xl border-[#E2E8F0] bg-white p-6 dark:border-[#1F2E4A] dark:bg-[#131D33]"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
              {t.admin.roles.dialogTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              {t.admin.roles.dialogDescription}
            </DialogDescription>
          </DialogHeader>

          {roleTarget && (
            <div className="mt-2 space-y-4">
              {/* Target Account Card */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1F2E4A] dark:bg-[#17223B]">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    {t.admin.roles.dialogTargetLabel}
                  </p>
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-[#F1F5F9]">
                    {roleTarget.displayName}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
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
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                          "flex min-h-11 w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                          checked
                            ? "border-[#17468C] bg-[#EEF4FC]/65 ring-1 ring-[#17468C]/30 dark:border-[#60A5FA] dark:bg-[#17468C]/35 dark:ring-[#60A5FA]/35"
                            : "border-[#E2E8F0] bg-white hover:bg-slate-50 dark:border-[#1F2E4A] dark:bg-[#0F172A] dark:hover:bg-[#17223B]",
                        )}
                      >
                        <div className="min-w-0 space-y-1">
                          <RoleBadge role={roleOpt} surface="light" size="sm" />
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {t.admin.rbac.roleShortDescriptions[roleOpt]}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
                            checked
                              ? "border-[#17468C] bg-[#17468C] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                              : "border-slate-300 bg-white dark:border-[#2A3B5C] dark:bg-[#17223B]",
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
                    "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
                    isGrantingPrivilege
                      ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                      : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200",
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
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                  className="w-full rounded-xl border border-[#D8E1EC] bg-[#F8FAFC] p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#17468C] focus:bg-white dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-[#60A5FA] dark:focus:bg-[#0F172A]"
                />
                {roleNoteError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-700 dark:text-rose-300"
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
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D8E1EC] bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A3B5C] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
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
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17468C] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0F3672] disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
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
