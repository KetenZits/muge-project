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
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaUrl } from "@/hooks/use-media-url";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { adminService } from "@/services";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { ConsoleGateStatus } from "@/types";
import { RoleBadge } from "./role-badge";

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

/**
 * Multi-layer security barrier wrapping `/wingardiumleviosa/*`.
 * Zero `AdminShell`, KPI data, or child console routes mount until:
 * - Layer 2 (RBAC Role Gate): active user has role `'admin' | 'personnel'` and is not suspended.
 * - Layer 3 (Operations Vault Password Gate): valid ephemeral `sessionStorage` unlock token.
 */
export function AdminAccessGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t, locale, toggleLocale } = useTranslation();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const currentUser = useAuthStore((s) => s.currentUser);
  const dataRevision = useUiStore((s) => s.dataRevision);
  const bumpDataRevision = useUiStore((s) => s.bumpDataRevision);
  const avatarSrc = useMediaUrl(currentUser?.avatarUrl);

  const [gateStatus, setGateStatus] = useState<ConsoleGateStatus | null>(null);
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const deniedLoggedKeyRef = useRef<string | null>(null);
  const wasUnlockedRef = useRef(false);

  const refreshGateStatus = useCallback(async () => {
    const res = await adminService.getConsoleGateStatus();
    if (!res.success) return;

    const next = res.data;
    // Notify if a previously unlocked staff session expired automatically
    if (
      wasUnlockedRef.current &&
      next.isAuthorizedRole &&
      !next.isUnlocked &&
      next.userId === currentUser?.id
    ) {
      toast.info(t.admin.gate.sessionExpiredToast);
    }
    wasUnlockedRef.current = next.isUnlocked;
    setGateStatus(next);
    setLockoutSeconds(computeRemainingSeconds(next.lockedUntil));
  }, [currentUser?.id, t.admin.gate.sessionExpiredToast]);

  // Initial & reactive evaluation whenever auth state or DB data updates
  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;
    void (async () => {
      const res = await adminService.getConsoleGateStatus();
      if (cancelled || !res.success) return;
      wasUnlockedRef.current = res.data.isUnlocked;
      setGateStatus(res.data);
      setLockoutSeconds(computeRemainingSeconds(res.data.lockedUntil));
    })();
    return () => {
      cancelled = true;
    };
  }, [isInitialized, currentUser?.id, currentUser?.role, currentUser?.moderationStatus, dataRevision]);

  // Periodic session expiry + tab focus verification while unlocked
  useEffect(() => {
    if (!isInitialized) return;
    const handleFocus = () => {
      void refreshGateStatus();
    };
    window.addEventListener("focus", handleFocus);
    const interval = window.setInterval(() => {
      void refreshGateStatus();
    }, 15_000);
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(interval);
    };
  }, [isInitialized, refreshGateStatus]);

  // Live 1-second lockout countdown timer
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

  // Deduplicated Layer 2 unauthorized access audit log
  useEffect(() => {
    if (!isInitialized || !gateStatus || gateStatus.isAuthorizedRole) return;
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

  // Initial loading shield (never flashes AdminShell)
  if (!isInitialized || !gateStatus) {
    return (
      <div
        data-testid="admin-gate-loading"
        className="flex min-h-dvh w-full flex-col items-center justify-center bg-[#0B1F3A] px-4 text-slate-200"
      >
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-5 py-3.5">
          <LoaderCircle
            className="size-5 animate-spin text-[#F5BA18] motion-reduce:animate-none"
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
        className="relative flex min-h-dvh w-full flex-col bg-[#0B1F3A] bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:24px_24px] text-slate-900"
      >
        {/* Minimal Vault Header */}
        <header className="flex items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#17468C] text-base font-bold text-white ring-1 ring-white/15">
              M<span className="text-[#F5BA18]">·</span>
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                {t.admin.gate.vaultBrandTitle}
              </p>
              <p className="truncate text-[11px] font-medium text-slate-300">
                {t.admin.brandSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle
              variant="icon"
              surface="dark-surface"
              data-testid="admin-gate-theme-toggle"
            />
            <button
              type="button"
              data-testid="admin-gate-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/15 sm:px-3.5"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>
          </div>
        </header>

        {/* Centered 403 Card */}
        <main className="flex flex-1 items-center justify-center px-4 py-8">
          <section className="w-full max-w-md rounded-2xl border border-white/15 bg-white p-6 shadow-2xl dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/35">
                <ShieldBan className="size-6" aria-hidden="true" />
              </span>
              <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-bold text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300">
                {t.admin.rbac.accessDeniedBadge}
              </span>
            </div>

            <h1 className="mt-5 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.admin.rbac.accessDeniedTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {gateStatus.isSuspended
                ? t.admin.rbac.accessDeniedSuspendedDescription
                : t.admin.rbac.accessDeniedDescription}
            </p>

            {/* Current Account Summary */}
            <div
              data-testid="admin-denied-identity"
              className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 dark:border-[#1F2E4A] dark:bg-[#17223B]"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t.admin.rbac.signedInAsPrefix}
                </p>
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  {gateStatus.username ? `@${gateStatus.username}` : "anonymous"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <RoleBadge role={gateStatus.role} surface="light" size="md" />
                {gateStatus.isSuspended && (
                  <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
                    {t.admin.labels.suspendedStanding}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-6">
              <Link
                href="/home"
                data-testid="admin-denied-back-home"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#17468C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0F3672] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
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
  // LAYER 3: SECONDARY PASSWORD GATE (Operations Vault Unlock Card)
  // ============================================================================
  if (!gateStatus.isUnlocked) {
    const isLockedOut = lockoutSeconds > 0;

    return (
      <div
        data-testid="admin-password-gate"
        className="relative flex min-h-dvh w-full flex-col bg-[#0B1F3A] bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:24px_24px] text-slate-900"
      >
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#17468C] text-base font-bold text-white ring-1 ring-white/15">
              M<span className="text-[#F5BA18]">·</span>
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                {t.admin.gate.vaultBrandTitle}
              </p>
              <p className="truncate text-[11px] font-medium text-slate-300">
                {t.admin.gate.vaultBrandSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle
              variant="icon"
              surface="dark-surface"
              data-testid="admin-gate-theme-toggle"
            />
            <button
              type="button"
              data-testid="admin-gate-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/15 sm:px-3.5"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="uppercase">{locale}</span>
            </button>
          </div>
        </header>

        {/* Centered Operations Vault Unlock Card */}
        <main className="flex flex-1 items-center justify-center px-4 py-8">
          <section className="w-full max-w-md rounded-2xl border border-white/15 bg-white p-6 shadow-2xl dark:border-[#1F2E4A] dark:bg-[#0F172A] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF4FC] text-[#17468C] ring-1 ring-[#17468C]/15 dark:bg-[#17468C]/35 dark:text-[#93C5FD] dark:ring-[#3B82F6]/35">
                {isLockedOut ? (
                  <Lock className="size-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                ) : (
                  <KeyRound className="size-6" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-xl">
                  {t.admin.gate.heading}
                </h1>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.admin.brandSubtitle}
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t.admin.gate.subheading}
            </p>

            {/* Verified Staff Identity Chip */}
            <div
              data-testid="admin-gate-identity"
              className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 dark:border-[#1F2E4A] dark:bg-[#17223B]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar className="size-9 shrink-0 ring-1 ring-slate-200 dark:ring-[#2A3B5C]">
                  {avatarSrc && (
                    <AvatarImage
                      src={avatarSrc}
                      alt={gateStatus.displayName ?? "Staff"}
                    />
                  )}
                  <AvatarFallback className="bg-[#EEF4FC] text-xs font-bold text-[#17468C] dark:bg-[#17468C]/40 dark:text-[#93C5FD]">
                    {getInitials(gateStatus.displayName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-400">
                    <ShieldCheck
                      className="size-3 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {t.admin.gate.verifiedIdentityLabel}
                    </span>
                  </p>
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    {gateStatus.displayName} (@{gateStatus.username})
                  </p>
                </div>
              </div>
              <RoleBadge
                role={gateStatus.role}
                surface="light"
                size="md"
                data-testid="admin-gate-role-badge"
              />
            </div>

            {/* Passcode Verification Form */}
            <form onSubmit={handleUnlockSubmit} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="ops-vault-passcode"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                      "h-11 w-full rounded-xl border bg-[#F8FAFC] pr-12 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#17223B] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-[#131D33]",
                      errorMessage || isLockedOut
                        ? "border-rose-300 focus:border-rose-500 dark:border-rose-500/50 dark:focus:border-rose-400"
                        : "border-[#D8E1EC] focus:border-[#17468C] dark:border-[#2A3B5C] dark:focus:border-[#60A5FA]",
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
                    className="absolute top-0 right-0 inline-flex h-11 w-11 items-center justify-center rounded-r-xl text-slate-500 transition-colors hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-200"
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
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <Clock
                    className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-bold">{t.admin.gate.lockoutTitle}</p>
                    <p className="mt-0.5 tabular-nums">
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
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                data-testid="admin-gate-submit"
                disabled={submitting || isLockedOut || passcode.length === 0}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#17468C] px-4 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-[#0F3672] disabled:cursor-not-allowed disabled:opacity-55 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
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

            {/* Subtle Local Demo Hint & Campus Return */}
            <div className="mt-5 space-y-3 border-t border-[#EEF2F7] pt-4 dark:border-[#1F2E4A]">
              <p className="rounded-lg bg-[#F8FAFC] px-3 py-2 text-center font-mono text-[11px] text-slate-500 dark:bg-[#17223B] dark:text-slate-400">
                {t.admin.gate.demoPasscodeHint}
              </p>

              <Link
                href="/home"
                data-testid="admin-gate-back-home"
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1F2E4A] dark:bg-[#17223B] dark:text-slate-200 dark:hover:bg-[#1E2D4D]"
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
