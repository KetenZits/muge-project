"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LoaderCircle,
  Lock,
  ShieldBan,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { isSupabaseMode } from "@/lib/config/data-mode";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useOpsCacheStore } from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type { ConsoleGateStatus } from "@/types";
import { RoleBadge } from "./role-badge";

const VAULT_RECHECK_INTERVAL_MS = 60_000;
const VAULT_FOCUS_COOLDOWN_MS = 15_000;

interface AdminGateContextValue {
  gateStatus: ConsoleGateStatus;
  refreshGateStatus: () => Promise<void>;
  lockConsole: () => Promise<void>;
}

const AdminGateContext = createContext<AdminGateContextValue | null>(null);

export function useAdminGate(): AdminGateContextValue | null {
  return useContext(AdminGateContext);
}

function getInitials(name?: string | null): string {
  if (!name) return "OP";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function computeRemainingSeconds(lockedUntil: string | null): number {
  if (!lockedUntil) return 0;
  const ms = Date.parse(lockedUntil) - Date.now();
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}

const VAULT_ICON_BTN_CLASS =
  "border-zinc-200/90 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.09] dark:bg-[#141419] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1C1C23] dark:hover:text-white";

/**
 * Multi-layer security barrier wrapping `/wingardiumleviosa/*`.
 * Zero `AdminShell`, KPI data, or child console routes mount until:
 * - Layer 2 (RBAC Role Gate): active user has role `'admin' | 'personnel'` and is not suspended.
 * - Layer 3 (Operations Vault Password Gate): valid ephemeral `sessionStorage` unlock token.
 */
export function AdminAccessGate({
  children,
  initialGateStatus = null,
}: {
  children: React.ReactNode;
  initialGateStatus?: ConsoleGateStatus | null;
}) {
  const pathname = usePathname();
  const { t, locale, toggleLocale } = useTranslation();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const refreshCurrentUser = useAuthStore((s) => s.refreshCurrentUser);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const avatarSrc = useMediaUrl(currentUser?.avatarUrl);

  const [gateStatus, setGateStatus] = useState<ConsoleGateStatus | null>(
    () => initialGateStatus,
  );
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(() =>
    computeRemainingSeconds(initialGateStatus?.lockedUntil ?? null),
  );

  const deniedLoggedKeyRef = useRef<string | null>(null);
  const wasUnlockedRef = useRef(Boolean(initialGateStatus?.isUnlocked));
  const ssrHydratedRef = useRef(Boolean(initialGateStatus));
  const lastFocusCheckRef = useRef<number>(0);
  const lastVerifiedIdentityRef = useRef<string | null>(
    initialGateStatus?.userId
      ? `${initialGateStatus.userId}:${initialGateStatus.role}:${initialGateStatus.isSuspended}`
      : null,
  );

  const syncFreshProfileIfStale = useCallback(
    (next: ConsoleGateStatus) => {
      if (!isSupabaseMode() || !next.userId) return;
      const storeUser = useAuthStore.getState().currentUser;
      const storeSuspended = storeUser?.moderationStatus === "suspended";
      if (
        !storeUser ||
        storeUser.id !== next.userId ||
        storeUser.role !== next.role ||
        storeSuspended !== next.isSuspended
      ) {
        void refreshCurrentUser();
      }
    },
    [refreshCurrentUser],
  );

  const refreshGateStatus = useCallback(async () => {
    const res = await adminService.getConsoleGateStatus();
    if (!res.success) return;

    const next = res.data;
    if (!next.isAuthorizedRole || !next.isUnlocked) {
      useOpsCacheStore.getState().clearAll();
    }
    if (
      wasUnlockedRef.current &&
      next.isAuthorizedRole &&
      !next.isUnlocked &&
      next.userId === currentUser?.id
    ) {
      toast.info(t.admin.gate.sessionExpiredToast);
    }
    wasUnlockedRef.current = next.isUnlocked;
    lastVerifiedIdentityRef.current = next.userId
      ? `${next.userId}:${next.role}:${next.isSuspended}`
      : null;
    setGateStatus(next);
    setLockoutSeconds(computeRemainingSeconds(next.lockedUntil));
    syncFreshProfileIfStale(next);
  }, [currentUser?.id, syncFreshProfileIfStale, t.admin.gate.sessionExpiredToast]);

  useEffect(() => {
    if (!isInitialized) return;

    // Skip redundant mount round-trip when SSR layout already verified live status for the same identity
    if (ssrHydratedRef.current) {
      ssrHydratedRef.current = false;
      const liveIdentityKey = currentUser
        ? `${currentUser.id}:${currentUser.role ?? "user"}:${currentUser.moderationStatus === "suspended"}`
        : null;
      if (liveIdentityKey === lastVerifiedIdentityRef.current) {
        return;
      }
    }

    let cancelled = false;
    void (async () => {
      const res = await adminService.getConsoleGateStatus();
      if (cancelled || !res.success) return;
      if (!res.data.isAuthorizedRole || !res.data.isUnlocked) {
        useOpsCacheStore.getState().clearAll();
      }
      wasUnlockedRef.current = res.data.isUnlocked;
      lastVerifiedIdentityRef.current = res.data.userId
        ? `${res.data.userId}:${res.data.role}:${res.data.isSuspended}`
        : null;
      setGateStatus(res.data);
      setLockoutSeconds(computeRemainingSeconds(res.data.lockedUntil));
      syncFreshProfileIfStale(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isInitialized,
    currentUser,
    syncFreshProfileIfStale,
  ]);

  useEffect(() => {
    if (!isInitialized && !gateStatus) return;
    if (lastFocusCheckRef.current === 0 && gateStatus) {
      lastFocusCheckRef.current = Date.now();
    }
    const handleFocus = () => {
      const now = Date.now();
      if (now - lastFocusCheckRef.current < VAULT_FOCUS_COOLDOWN_MS) return;
      lastFocusCheckRef.current = now;
      void refreshGateStatus();
    };
    window.addEventListener("focus", handleFocus);
    const interval = window.setInterval(() => {
      void refreshGateStatus();
    }, VAULT_RECHECK_INTERVAL_MS);
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(interval);
    };
  }, [isInitialized, gateStatus, refreshGateStatus]);

  useEffect(() => {
    if (!gateStatus?.lockedUntil) return;
    const targetMs = Date.parse(gateStatus.lockedUntil);
    if (Number.isNaN(targetMs) || targetMs <= Date.now()) return;

    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setLockoutSeconds(remaining);
      if (remaining <= 0) {
        window.clearInterval(tick);
        void refreshGateStatus();
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [gateStatus?.lockedUntil, refreshGateStatus]);

  useEffect(() => {
    if (isSupabaseMode() || !isInitialized || !gateStatus || gateStatus.isAuthorizedRole) return;
    const dedupeKey = `${gateStatus.userId ?? "anonymous"}:${gateStatus.role}:${gateStatus.isSuspended}:${pathname}`;
    if (deniedLoggedKeyRef.current === dedupeKey) return;
    deniedLoggedKeyRef.current = dedupeKey;

    void adminService.recordLog({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: gateStatus.userId ?? "anonymous",
      targetType: "route",
      targetId: pathname,
      targetLabel: `Blocked ${pathname} (${gateStatus.role}${gateStatus.isSuspended ? ", suspended" : ""})`,
      route: pathname,
      metadata: {
        layer: "layer2_role_gate",
        role: gateStatus.role,
        isSuspended: gateStatus.isSuspended,
      },
    });
  }, [isInitialized, gateStatus, pathname]);

  const handleLockConsole = useCallback(async () => {
    useOpsCacheStore.getState().clearAll();
    await adminService.lockConsole();
    wasUnlockedRef.current = false;
    setPasscode("");
    setErrorMessage(null);
    await refreshGateStatus();
    bumpDataRevision();
    toast.info(t.admin.rbac.lockedToast);
  }, [bumpDataRevision, refreshGateStatus, t.admin.rbac.lockedToast]);

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || lockoutSeconds > 0 || !passcode) return;

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await adminService.verifyConsolePassword(passcode);
      if (!res.success) {
        setErrorMessage(res.error.message);
        await refreshGateStatus();
        return;
      }

      if (res.data.unlocked) {
        setPasscode("");
        setErrorMessage(null);
        wasUnlockedRef.current = true;
        await refreshGateStatus();
        bumpDataRevision();
        toast.success(t.admin.gate.unlockedToast);
        return;
      }

      if (res.data.reason === "locked_out" && res.data.lockedUntil) {
        setLockoutSeconds(computeRemainingSeconds(res.data.lockedUntil));
        setErrorMessage(null);
        setPasscode("");
        await refreshGateStatus();
        return;
      }

      setErrorMessage(
        `${t.admin.gate.invalidPasscodePrefix} ${res.data.remainingAttempts} ${t.admin.gate.attemptsRemainingSuffix}`,
      );
      setPasscode("");
      await refreshGateStatus();
    } finally {
      setSubmitting(false);
    }
  };

  // Initial loading shield (never flashes AdminShell).
  // In Supabase mode, SSR `initialGateStatus` unlocks Frame 0 without blocking on client auth init.
  if (!gateStatus || (!isSupabaseMode() && !isInitialized)) {
    return (
      <div
        data-testid="admin-gate-loading"
        className="ops-console flex min-h-dvh w-full flex-col items-center justify-center bg-[#F7F7F8] px-4 text-zinc-900 dark:bg-[#09090B] dark:text-zinc-200"
      >
        <div className="ops-card ops-enter flex items-center gap-3 rounded-[20px] px-5 py-3.5">
          <LoaderCircle
            className="size-4.5 animate-spin text-zinc-700 dark:text-zinc-200 motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="text-sm font-semibold">
            {t.admin.gate.vaultBrandTitle}
          </span>
        </div>
      </div>
    );
  }

  // ============================================================================
  // LAYER 2: 403 ACCESS RESTRICTED WALL (Regular `user` or `suspended` accounts)
  // ============================================================================
  if (!gateStatus.isAuthorizedRole) {
    return (
      <div
        data-testid="admin-access-denied-wall"
        className="ops-console relative flex min-h-dvh w-full flex-col bg-[#F7F7F8] text-zinc-950 dark:bg-[#09090B] dark:bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.05)_0%,transparent_55%)] dark:text-[#FAFAFA]"
      >
        {/* Minimal Vault Header */}
        <header className="flex items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <BrandLogo size="md" showWordmark={false} wordmark="MU Ops" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.gate.vaultBrandTitle}
              </p>
              {t.admin.brandSubtitle ? (
                <p className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.brandSubtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle
              variant="icon"
              data-testid="admin-gate-theme-toggle"
              className={cn("rounded-[10px]", VAULT_ICON_BTN_CLASS)}
            />
            <button
              type="button"
              data-testid="admin-gate-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors sm:px-3.5",
                VAULT_ICON_BTN_CLASS,
              )}
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>
          </div>
        </header>

        {/* Centered 403 Card */}
        <main className="flex flex-1 items-center justify-center px-4 py-8">
          <section className="ops-card ops-enter w-full max-w-md rounded-[24px] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-zinc-200 bg-zinc-100 text-rose-600 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-rose-400">
                <ShieldBan className="size-5" aria-hidden="true" />
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/90 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
                <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" />
                {t.admin.rbac.accessDeniedBadge}
              </span>
            </div>

            <h1 className="mt-5 text-xl font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
              {t.admin.rbac.accessDeniedTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {gateStatus.isSuspended
                ? t.admin.rbac.accessDeniedSuspendedDescription
                : t.admin.rbac.accessDeniedDescription}
            </p>

            {/* Current Account Summary */}
            <div
              data-testid="admin-denied-identity"
              className="ops-tile mt-5 flex items-center justify-between gap-3 rounded-[8px] px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.rbac.signedInAsPrefix}
                </p>
                <p className="truncate text-sm font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                  {gateStatus.username ? `@${gateStatus.username}` : "anonymous"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <RoleBadge role={gateStatus.role} size="md" />
                {gateStatus.isSuspended && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
                    <span className="size-1.5 rounded-full bg-rose-500" aria-hidden="true" />
                    {t.admin.labels.suspendedStanding}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6">
              <Link
                href="/home"
                data-testid="admin-denied-back-home"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-zinc-950 px-4 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span>{t.admin.rbac.backToMuConnect}</span>
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ============================================================================
  // LAYER 3: SECONDARY PASSWORD GATE (Obsidian Operations Vault Unlock Card)
  // ============================================================================
  if (!gateStatus.isUnlocked) {
    const isLockedOut = lockoutSeconds > 0;

    return (
      <div
        data-testid="admin-password-gate"
        className="ops-console relative flex min-h-dvh w-full flex-col bg-[#F7F7F8] text-zinc-950 dark:bg-[#09090B] dark:bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.055)_0%,transparent_55%)] dark:text-[#FAFAFA]"
      >
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <BrandLogo size="md" showWordmark={false} wordmark="MU Ops" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA]">
                {t.admin.gate.vaultBrandTitle}
              </p>
              {t.admin.gate.vaultBrandSubtitle ? (
                <p className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  {t.admin.gate.vaultBrandSubtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle
              variant="icon"
              data-testid="admin-gate-theme-toggle"
              className={cn("rounded-[10px]", VAULT_ICON_BTN_CLASS)}
            />
            <button
              type="button"
              data-testid="admin-gate-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors sm:px-3.5",
                VAULT_ICON_BTN_CLASS,
              )}
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>
          </div>
        </header>

        {/* Centered Operations Vault Unlock Card */}
        <main className="flex flex-1 items-center justify-center px-4 py-8">
          <section
            className={cn(
              "ops-card ops-enter relative w-full max-w-md overflow-hidden rounded-[24px] p-6 transition-colors duration-200 sm:p-8",
              submitting && "border-zinc-400 dark:border-white/25",
            )}
          >
            {/* Subtle top-edge unlock shimmer sweep while verifying */}
            {submitting && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden"
              >
                <span className="ops-vault-shimmer-bar block h-full w-full bg-gradient-to-r from-transparent via-zinc-900/70 to-transparent dark:via-white/80" />
              </div>
            )}

            <div className="flex items-center gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-100">
                {isLockedOut ? (
                  <Lock className="size-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                ) : (
                  <KeyRound className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-zinc-950 dark:text-[#FAFAFA] sm:text-xl">
                  {t.admin.gate.heading}
                </h1>
                {t.admin.brandSubtitle ? (
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.admin.brandSubtitle}
                  </p>
                ) : null}
              </div>
            </div>

            {t.admin.gate.subheading ? (
              <p className="mt-3.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {t.admin.gate.subheading}
              </p>
            ) : null}

            {/* Verified Staff Identity Chip */}
            <div
              data-testid="admin-gate-identity"
              className="ops-tile mt-5 flex items-center justify-between gap-3 rounded-[8px] p-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="size-9 shrink-0 ring-1 ring-zinc-200 dark:ring-white/10">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={gateStatus.displayName ?? "Staff"}
                    />
                  )}
                  <AvatarFallback className="bg-zinc-200 text-xs font-bold text-zinc-900 dark:bg-white/10 dark:text-zinc-100">
                    {getInitials(gateStatus.displayName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <ShieldCheck
                      className="size-3 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {t.admin.gate.verifiedIdentityLabel}
                    </span>
                  </p>
                  <p className="truncate text-xs font-semibold text-zinc-950 dark:text-[#FAFAFA]">
                    {gateStatus.displayName} (@{gateStatus.username})
                  </p>
                </div>
              </div>
              <RoleBadge
                role={gateStatus.role}
                size="md"
                data-testid="admin-gate-role-badge"
              />
            </div>

            {/* Passcode Verification Form */}
            <form onSubmit={handleUnlockSubmit} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="ops-vault-passcode"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  {t.admin.gate.passcodeLabel}
                </label>
                <div className="relative">
                  <input
                    id="ops-vault-passcode"
                    type={showPasscode ? "text" : "password"}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    disabled={submitting || isLockedOut}
                    autoComplete="current-password"
                    autoFocus
                    data-testid="admin-gate-password-input"
                    placeholder={t.admin.gate.passcodePlaceholder}
                    className={cn(
                      "h-11 w-full rounded-[8px] border bg-zinc-50 pr-12 pl-3.5 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#18181D] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:bg-[#1F1F26]",
                      errorMessage || isLockedOut
                        ? "border-rose-400 focus:border-rose-500 dark:border-rose-500/45 dark:focus:border-rose-400"
                        : "border-zinc-200 focus:border-zinc-900 dark:border-white/[0.09] dark:focus:border-white/30",
                    )}
                  />
                  <button
                    type="button"
                    data-testid="admin-gate-toggle-visibility"
                    onClick={() => setShowPasscode((prev) => !prev)}
                    disabled={isLockedOut}
                    aria-label={
                      showPasscode
                        ? t.admin.gate.hidePasscode
                        : t.admin.gate.showPasscode
                    }
                    className="absolute top-0 right-0 inline-flex h-11 w-11 items-center justify-center rounded-r-[8px] text-zinc-500 transition-colors hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    {showPasscode ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Lockout Alert Banner */}
              {isLockedOut && (
                <div
                  role="alert"
                  data-testid="admin-gate-lockout-alert"
                  className="flex items-start gap-2.5 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200"
                >
                  <Clock
                    className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">{t.admin.gate.lockoutTitle}</p>
                    <p className="mt-0.5 tabular-nums opacity-90">
                      {t.admin.gate.lockoutMessagePrefix}{" "}
                      <strong data-testid="admin-gate-lockout-countdown">
                        {lockoutSeconds}
                      </strong>
                      {t.admin.gate.lockoutSecondsSuffix}
                    </p>
                  </div>
                </div>
              )}

              {/* Wrong Passcode Inline Error */}
              {!isLockedOut && errorMessage && (
                <div
                  role="alert"
                  data-testid="admin-gate-error"
                  className="flex items-start gap-2 rounded-[8px] border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-xs font-medium text-orange-950 dark:border-orange-500/25 dark:bg-orange-500/10 dark:text-orange-200"
                >
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-orange-600 dark:text-orange-400"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                data-testid="admin-gate-submit"
                disabled={submitting || isLockedOut || passcode.length === 0}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-zinc-950 px-4 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                {submitting ? (
                  <>
                    <LoaderCircle
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    <span>{t.admin.gate.unlockingCta}</span>
                  </>
                ) : (
                  <>
                    <span>{t.admin.gate.unlockCta}</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            {/* Vault Security Mode Badge / Local Demo Hint & Campus Return */}
            <div className="mt-5 space-y-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
              {isSupabaseMode() ? (
                t.admin.gate.serverVaultBadge ? (
                  <div
                    data-testid="admin-gate-server-vault-badge"
                    className="flex items-center justify-center gap-2 rounded-[8px] border border-zinc-200/90 bg-zinc-100/90 px-3 py-2 text-center text-[11px] font-medium text-zinc-700 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300"
                  >
                    <ShieldCheck
                      className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{t.admin.gate.serverVaultBadge}</span>
                  </div>
                ) : null
              ) : t.admin.gate.demoPasscodeHint ? (
                <p className="rounded-[8px] bg-zinc-100 px-3 py-2 text-center font-mono text-[11px] text-zinc-600 dark:bg-[#18181D] dark:text-zinc-400">
                  {t.admin.gate.demoPasscodeHint}
                </p>
              ) : null}

              <Link
                href="/home"
                data-testid="admin-gate-back-home"
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#18181D] dark:text-zinc-300 dark:hover:bg-[#1F1F26] dark:hover:text-white"
              >
                <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.admin.gate.returnToCampusApp}</span>
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ============================================================================
  // LAYER 4: UNLOCKED STAFF CONSOLE
  // ============================================================================
  return (
    <AdminGateContext.Provider
      value={{
        gateStatus,
        refreshGateStatus,
        lockConsole: handleLockConsole,
      }}
    >
      {children}
    </AdminGateContext.Provider>
  );
}
