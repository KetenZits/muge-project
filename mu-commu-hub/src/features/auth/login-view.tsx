"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  LoaderCircle,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { useTranslation } from "@/hooks/use-translation";
import {
  isMahidolEmailEnforced,
  isSupabaseMode,
} from "@/lib/config/data-mode";
import { isMahidolEmail } from "@/lib/security/email-policy";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { cn } from "@/lib/utils";
import { adminService, userService } from "@/services";
import {
  useAuthStore,
  type ResendOtpErrorCode,
  type SignInErrorCode,
  type SignUpErrorCode,
  type VerifyOtpErrorCode,
} from "@/stores/auth-store";
import type { EntityId, UserProfile } from "@/types";
import { OtpCodeInput } from "./components/otp-code-input";
import { isUserOnboarded } from "./onboarding-storage";

type AuthTabMode = "signin" | "signup";

const OTP_RESEND_COOLDOWN_SECONDS = 60;

const CAPACITY_TICKS = Array.from({ length: 12 }, (_, idx) => idx);
const FEATURED_DEMO_IDS: readonly EntityId[] = ["u0", "u1", "u2"];

const INPUT_CLASS =
  "h-11 w-full rounded-[12px] border border-[#D4E2F4] bg-[#F8FBFF] px-3.5 text-sm text-[#0F2952] placeholder:text-slate-400 transition-colors focus-visible:border-[#17468C] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17468C]/20 dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-50 dark:placeholder:text-zinc-500 dark:focus-visible:border-white/25 dark:focus-visible:bg-[#18181B] dark:focus-visible:ring-white/25";

const LABEL_CLASS =
  "block text-xs font-medium tracking-wide text-slate-700 dark:text-zinc-300";

const PRIMARY_BTN_CLASS =
  "inline-flex h-11 min-h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-[#17468C] px-4 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(23,70,140,0.6)] transition-all hover:bg-[#123770] active:scale-[0.99] active:bg-[#0E2C5A] disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:shadow-none dark:hover:bg-zinc-200 dark:active:bg-zinc-200";

const EYE_BTN_CLASS =
  "absolute top-1/2 right-1 inline-flex min-h-9 min-w-9 -translate-y-1/2 items-center justify-center rounded-[8px] text-slate-500 transition-colors hover:bg-[#EEF4FC] hover:text-[#17468C] dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100";

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale, toggleLocale } = useTranslation();

  const supabaseMode = isSupabaseMode();
  const mahidolEmailEnforced = isMahidolEmailEnforced();
  const safeNextPath = sanitizeNextPath(searchParams.get("next"), "/home");
  const queryError = searchParams.get("error");

  const currentUser = useAuthStore((s) => s.currentUser);
  const authInitialized = useAuthStore((s) => s.isInitialized);
  const authError = useAuthStore((s) => s.error);
  const suspendedNotice = useAuthStore((s) => s.suspendedNotice);
  const initialize = useAuthStore((s) => s.initialize);
  const switchDemoUser = useAuthStore((s) => s.switchDemoUser);
  const signInWithEmail = useAuthStore((s) => s.signInWithEmail);
  const signUpWithEmail = useAuthStore((s) => s.signUpWithEmail);
  const verifySignupOtp = useAuthStore((s) => s.verifySignupOtp);
  const resendSignupOtp = useAuthStore((s) => s.resendSignupOtp);
  const clearSuspendedNotice = useAuthStore((s) => s.clearSuspendedNotice);

  // Strictly empty initial state in BOTH supabase and local modes
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Local demo quick-switch state (rendered only when !supabaseMode)
  const [pickerOpen, setPickerOpen] = useState(false);
  const [demoUsers, setDemoUsers] = useState<UserProfile[]>([]);
  const [selectedDemoUserId, setSelectedDemoUserId] = useState<EntityId>("");
  const [submitting, setSubmitting] = useState(false);

  // Supabase auth & 6-digit OTP verification state
  const [authTab, setAuthTab] = useState<AuthTabMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [signInUnconfirmedEmail, setSignInUnconfirmedEmail] = useState<
    string | null
  >(null);
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [otpResentNotice, setOtpResentNotice] = useState(false);
  const verifyingOtpRef = useRef(false);

  useEffect(() => {
    if (!otpEmail || otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [otpEmail, otpCooldown]);

  useEffect(() => {
    if (supabaseMode || !authInitialized) return;
    let cancelled = false;
    void (async () => {
      const res = await userService.searchUsers({
        pageSize: 50,
        sortBy: "name_asc",
      });
      if (cancelled || !res.success) return;
      setDemoUsers(res.data.items);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabaseMode, authInitialized]);

  const effectiveUserId = selectedDemoUserId || currentUser?.id || "u0";
  const featuredDemoUsers = FEATURED_DEMO_IDS.map((id) =>
    demoUsers.find((u) => u.id === id),
  ).filter((u): u is UserProfile => Boolean(u));

  const mapSignInError = (code?: SignInErrorCode): string => {
    switch (code) {
      case "INVALID_CREDENTIALS":
        return t.login.errors.invalidCredentials;
      case "EMAIL_NOT_CONFIRMED":
        return t.login.errors.emailNotConfirmed;
      case "ACCOUNT_SUSPENDED":
        return t.login.errors.accountSuspended;
      default:
        return t.login.errors.unknown;
    }
  };

  const mapSignUpError = (code?: SignUpErrorCode): string => {
    switch (code) {
      case "MAHIDOL_EMAIL_REQUIRED":
        return t.login.errors.mahidolEmailRequired;
      case "EMAIL_ALREADY_REGISTERED":
        return t.login.errors.emailAlreadyRegistered;
      case "WEAK_PASSWORD":
        return t.login.errors.weakPassword;
      default:
        return t.login.errors.unknown;
    }
  };

  const mapVerifyOtpError = (code?: VerifyOtpErrorCode): string => {
    switch (code) {
      case "INVALID_OR_EXPIRED_OTP":
        return t.login.errors.invalidOrExpiredOtp;
      case "ACCOUNT_SUSPENDED":
        return t.login.errors.accountSuspended;
      default:
        return t.login.errors.unknown;
    }
  };

  const mapResendOtpError = (code?: ResendOtpErrorCode): string => {
    switch (code) {
      case "RATE_LIMITED":
        return t.login.errors.otpRateLimited;
      default:
        return t.login.errors.unknown;
    }
  };

  const externalBannerError =
    supabaseMode && (suspendedNotice || queryError === "account_suspended")
      ? t.login.errors.accountSuspended
      : supabaseMode && queryError === "auth_callback"
        ? t.login.errors.authCallbackFailed
        : null;

  const activeSupabaseError = formError ?? externalBannerError;

  const handleSwitchAuthTab = (nextTab: AuthTabMode) => {
    setAuthTab(nextTab);
    setFormError(null);
    setSignInUnconfirmedEmail(null);
    setOtpEmail(null);
    setOtpCode("");
    setOtpCooldown(0);
    setOtpResentNotice(false);
    if (suspendedNotice) {
      clearSuspendedNotice();
    }
  };

  const openOtpVerificationStep = (
    targetEmail: string,
    initialCooldownSeconds: number,
  ) => {
    setOtpEmail(targetEmail.trim().toLowerCase());
    setOtpCode("");
    setOtpCooldown(initialCooldownSeconds);
    setOtpResentNotice(false);
    setFormError(null);
    setSignInUnconfirmedEmail(null);
    setPassword("");
    setConfirmPassword("");
  };

  const handleChangeOtpEmail = () => {
    setOtpEmail(null);
    setOtpCode("");
    setOtpCooldown(0);
    setOtpResentNotice(false);
    setFormError(null);
    setAuthTab("signup");
  };

  const handleVerifyOtp = async (overrideCode?: string) => {
    if (!otpEmail || verifyingOtpRef.current || submitting) return;
    const sanitized = (overrideCode ?? otpCode).replace(/\D/g, "");
    if (sanitized.length !== 6) {
      setFormError(t.login.errors.invalidOrExpiredOtp);
      return;
    }

    verifyingOtpRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setOtpResentNotice(false);

    try {
      const res = await verifySignupOtp(otpEmail, sanitized);
      if (!res.ok) {
        setFormError(mapVerifyOtpError(res.errorCode));
        return;
      }
      router.push(res.onboarded ? safeNextPath : "/onboarding");
    } finally {
      verifyingOtpRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpEmail || resendingOtp || otpCooldown > 0) return;
    setResendingOtp(true);
    setFormError(null);
    setOtpResentNotice(false);

    try {
      const res = await resendSignupOtp(otpEmail);
      if (!res.ok) {
        setFormError(mapResendOtpError(res.errorCode));
        return;
      }
      setOtpCode("");
      setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      setOtpResentNotice(true);
    } finally {
      setResendingOtp(false);
    }
  };

  const enterLocalDemoAccount = async (requestedUserId?: EntityId) => {
    if (submitting) return;
    setSubmitting(true);

    try {
      if (!useAuthStore.getState().isInitialized) {
        await initialize();
      }

      const normalizedTypedEmail = email.trim().toLowerCase();
      const matchedByEmail =
        !requestedUserId && normalizedTypedEmail
          ? demoUsers.find(
              (student) =>
                student.email.toLowerCase() === normalizedTypedEmail ||
                student.username.toLowerCase() ===
                  normalizedTypedEmail.split("@")[0],
            )
          : undefined;

      const resolvedTargetId =
        requestedUserId ?? matchedByEmail?.id ?? effectiveUserId;

      let activeUser = useAuthStore.getState().currentUser;
      if (resolvedTargetId && resolvedTargetId !== activeUser?.id) {
        const switched = await switchDemoUser(resolvedTargetId);
        if (switched) activeUser = switched;
      }

      const targetUserId = activeUser?.id ?? "u0";
      void adminService
        .recordLog({
          category: "auth",
          action: "auth.login",
          severity: "info",
          actorId: targetUserId,
          ...(activeUser
            ? {
                actorName: activeUser.displayName,
                actorFaculty: activeUser.faculty,
              }
            : {}),
          targetType: "user",
          targetId: targetUserId,
          targetLabel: activeUser?.displayName ?? targetUserId,
          metadata: { onboarded: isUserOnboarded(targetUserId) },
        })
        .catch(() => {});

      if (isUserOnboarded(targetUserId)) {
        router.push("/home");
      } else {
        router.push("/onboarding");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await enterLocalDemoAccount();
  };

  const handleSupabaseSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    setFormError(null);
    setSignInUnconfirmedEmail(null);
    if (suspendedNotice) {
      clearSuspendedNotice();
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (authTab === "signin") {
      setSubmitting(true);
      try {
        const res = await signInWithEmail(trimmedEmail, password);
        if (!res.ok) {
          setFormError(mapSignInError(res.errorCode));
          if (res.errorCode === "EMAIL_NOT_CONFIRMED" && trimmedEmail) {
            setSignInUnconfirmedEmail(trimmedEmail);
          }
          return;
        }
        router.push(res.onboarded ? safeNextPath : "/onboarding");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Create Account validation
    if (displayName.trim().length < 2) {
      setFormError(t.login.errors.displayNameShort);
      return;
    }
    if (mahidolEmailEnforced && !isMahidolEmail(trimmedEmail)) {
      setFormError(t.login.errors.mahidolEmailRequired);
      return;
    }
    if (password.length < 8) {
      setFormError(t.login.errors.weakPassword);
      return;
    }
    if (password !== confirmPassword) {
      setFormError(t.login.errors.passwordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      const res = await signUpWithEmail({
        displayName: displayName.trim(),
        email: trimmedEmail,
        password,
      });

      if (!res.ok) {
        setFormError(mapSignUpError(res.errorCode));
        return;
      }

      if (res.needsEmailConfirmation) {
        openOtpVerificationStep(
          res.email ?? trimmedEmail,
          OTP_RESEND_COOLDOWN_SECONDS,
        );
        return;
      }

      router.push("/onboarding");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedStudent = demoUsers.find((u) => u.id === effectiveUserId);

  return (
    <div
      data-testid="login-page"
      className="grid min-h-dvh w-full grid-cols-1 overflow-x-clip bg-[#F7FAFE] p-0 text-[#0F2952] dark:bg-[#09090B] dark:text-zinc-50 lg:grid-cols-12 lg:gap-4 lg:p-4"
    >
      {/* ====================================================================
          Left Editorial Showcase Stage (Desktop >= 1024px)
          Mahidol Blue & Dual-Mode Light Theme / Obsidian Carbon Dark Mode
         ==================================================================== */}
      <aside
        data-testid="login-editorial-stage"
        className="relative hidden flex-col justify-between overflow-hidden rounded-[24px] border border-[#D4E2F4] bg-gradient-to-br from-[#F0F6FF] via-[#F7FAFF] to-[#E8F1FD] p-8 text-[#0F2952] dark:border-white/[0.07] dark:bg-none dark:bg-[#111114] dark:text-zinc-50 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] lg:col-span-6 lg:flex xl:p-10"
      >
        {/* Subtle Architectural Backdrop Layers */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden select-none"
        >
          <div className="login-stage-glow absolute inset-x-[-10%] top-0 h-[55%]" />
          <div className="login-stage-dots absolute inset-0 opacity-85" />
          <svg
            viewBox="0 0 800 900"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 size-full"
            fill="none"
          >
            <circle
              cx="400"
              cy="470"
              r="340"
              className="stroke-[#17468C]/[0.09] dark:stroke-white/[0.055]"
              strokeWidth="1"
            />
            <circle
              cx="400"
              cy="470"
              r="470"
              className="stroke-[#17468C]/[0.06] dark:stroke-white/[0.038]"
              strokeWidth="1"
              strokeDasharray="4 8"
            />
          </svg>
        </div>

        {/* Stage Top Bar: Brand Logo + Campus Coordinates */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-[12px] transition-opacity hover:opacity-85"
          >
            <BrandLogo size="md" />
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4E2F4] bg-white/90 px-3 py-1.5 text-[11px] font-medium tracking-[0.12em] text-[#17468C] backdrop-blur-xs dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
            <MapPin className="size-3 shrink-0" aria-hidden="true" />
            <span>{t.login.stageCoordinates}</span>
          </span>
        </div>

        {/* Center-Aligned Editorial Content & Layered Campus Preview */}
        <div
          data-testid="login-editorial-content"
          className="relative z-10 mx-auto my-auto w-full max-w-[500px] space-y-7 py-8"
        >
          {/* Dual-Mode Semantic Pills (Teal & Indigo in Light; Monochrome in Dark) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-teal-50/90 px-3 py-1 text-xs font-medium text-teal-800 shadow-2xs dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
              <span
                className="size-1.5 rounded-full bg-[#0D9488] dark:bg-zinc-200"
                aria-hidden="true"
              />
              {t.modes.casual}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-indigo-50/90 px-3 py-1 text-xs font-medium text-indigo-800 shadow-2xs dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
              <span
                className="size-1.5 rounded-full bg-[#4F46E5] dark:bg-zinc-500"
                aria-hidden="true"
              />
              {t.modes.serious}
            </span>
          </div>

          {/* Headline & Tight Description */}
          <div className="space-y-3">
            <h2 className="text-balance text-[30px] leading-[1.16] font-bold tracking-[-0.03em] text-[#0F2952] dark:text-zinc-50 xl:text-[36px]">
              {t.login.storyHeadline}
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400 xl:text-[15px]">
              {t.login.storySubtitle}
            </p>
          </div>

          {/* Layered Product Preview Composition (3 Concentric Micro-Cards) */}
          <div
            data-testid="login-preview-composition"
            aria-hidden="true"
            className="relative pt-1"
          >
            {/* Card 1: Primary Campus Event Preview (rounded-[20px] p-4 -> inner rounded-[6px]) */}
            <div className="login-float-a rounded-[20px] border border-[#D8E5F5] bg-white/95 p-4 shadow-[0_12px_32px_-16px_rgba(23,70,140,0.14)] dark:border-white/[0.08] dark:bg-[#16161B] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_22px_44px_-22px_rgba(0,0,0,0.8)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-[6px] border border-teal-100 bg-teal-50 text-teal-700 dark:border-white/[0.08] dark:bg-[#202027] dark:text-zinc-100">
                    <CalendarDays className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F2952] dark:text-zinc-50">
                      {t.login.previewEventTitle}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                      {t.login.previewEventMeta}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-teal-200/70 bg-teal-50 px-2.5 py-0.5 text-[11px] font-medium text-teal-700 dark:border-white/[0.08] dark:bg-[#202027] dark:text-zinc-300">
                  {t.modes.casual}
                </span>
              </div>

              {/* Segmented Capacity Tick Bar (Mahidol Blue in Light; Monochrome in Dark) */}
              <div className="mt-4 flex items-center gap-3">
                <div className="flex flex-1 items-center gap-1">
                  {CAPACITY_TICKS.map((tick) => (
                    <span
                      key={tick}
                      className={cn(
                        "h-1.5 flex-1 rounded-full",
                        tick < 10
                          ? "bg-[#17468C] dark:bg-zinc-100"
                          : "bg-[#DCE6F3] dark:bg-white/[0.1]",
                      )}
                    />
                  ))}
                </div>
                <span className="shrink-0 text-xs font-medium tabular-nums text-slate-600 dark:text-zinc-300">
                  {t.login.previewEventGoing}
                </span>
              </div>
            </div>

            {/* Card 2: Secondary Cross-Faculty Team Match (rounded-[16px] p-3 -> inner rounded-[6px]) */}
            <div className="login-float-b relative z-10 -mt-2 ml-6 rounded-[16px] border border-[#D8E5F5] bg-white/95 p-3 shadow-[0_12px_32px_-16px_rgba(23,70,140,0.14)] backdrop-blur-sm dark:border-white/[0.09] dark:bg-[#121216]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_18px_36px_-20px_rgba(0,0,0,0.85)] xl:ml-8">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-[6px] border border-indigo-100 bg-indigo-50 text-indigo-700 dark:border-white/[0.08] dark:bg-[#1B1B22] dark:text-zinc-200">
                    <Users className="size-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0F2952] dark:text-zinc-100">
                      {t.login.previewTeamTitle}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                      {t.login.previewTeamFaculties}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-[6px] border border-indigo-200/70 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-indigo-700 dark:border-white/[0.08] dark:bg-[#1C1C22] dark:text-zinc-300">
                  {t.login.previewTeamRoles}
                </span>
              </div>
            </div>

            {/* Card 3: Live Pulse Strip (rounded-[14px] px-3.5 py-2.5) */}
            <div className="mt-3 flex items-center justify-between gap-3 rounded-[14px] border border-[#D8E5F5] bg-white/90 px-3.5 py-2.5 shadow-[0_8px_24px_-16px_rgba(23,70,140,0.12)] dark:border-white/[0.07] dark:bg-[#16161B]/80 dark:shadow-none">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="relative flex size-2 shrink-0">
                  <span className="size-2 rounded-full bg-emerald-500" />
                </span>
                <span className="truncate text-xs font-medium text-[#0F2952] dark:text-zinc-300">
                  {t.login.previewPulseText}
                </span>
              </div>
              <span className="shrink-0 rounded-full border border-[#D4E2F4] bg-[#EEF4FC] px-2 py-0.5 text-[10px] font-medium text-[#17468C] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-400">
                {t.login.previewPulseCampus}
              </span>
            </div>
          </div>
        </div>

        {/* Stage Bottom Attribution */}
        <p className="relative z-10 text-xs text-slate-500 dark:text-zinc-400">
          {t.login.stageFooter}
        </p>
      </aside>

      {/* ====================================================================
          Right Auth Workspace
          Top utility bar + Dead-center Auth Card + Balanced bottom spacer
         ==================================================================== */}
      <main className="flex min-h-dvh flex-col justify-between px-4 py-5 sm:px-8 lg:col-span-6 lg:min-h-0 lg:px-10 lg:py-4">
        {/* Top Utility Bar */}
        <div className="flex min-h-11 w-full items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-[12px] px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-[#EEF4FC] hover:text-[#17468C] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 sm:px-2.5 sm:text-sm"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t.login.backToWelcome}</span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle
              variant="icon"
              data-testid="login-theme-toggle"
              className="border-[#D8E5F5]"
            />
            <button
              type="button"
              data-testid="login-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[12px] border border-[#D8E5F5] bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#17468C]/35 hover:bg-[#EEF4FC] hover:text-[#17468C] dark:border-white/[0.08] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white sm:px-3"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span>{locale.toUpperCase()}</span>
            </button>
          </div>
        </div>

        {/* Perfectly Centered Auth Card Container */}
        <div className="mx-auto my-auto w-full max-w-[440px] py-6">
          {/* Mobile Brand Header (< 1024px) */}
          <div className="mb-5 flex items-center justify-center lg:hidden">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-[12px]"
            >
              <BrandLogo size="md" />
            </Link>
          </div>

          <div
            data-testid="login-auth-card"
            className="rounded-[24px] border border-[#D8E5F5] bg-white p-6 shadow-[0_24px_60px_-24px_rgba(23,70,140,0.16)] dark:border-white/[0.08] dark:bg-[#121216] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.65)] sm:p-7"
          >
            {supabaseMode ? (
              otpEmail ? (
                /* 6-Digit Email OTP Verification Step */
                <div
                  data-testid="login-otp-card"
                  className="space-y-5 py-1 text-center"
                >
                  <div className="mx-auto flex size-12 items-center justify-center rounded-[12px] border border-[#D4E2F4] bg-[#EEF4FC] text-[#17468C] dark:border-white/[0.09] dark:bg-[#18181B] dark:text-zinc-100">
                    <ShieldCheck className="size-6" aria-hidden="true" />
                  </div>

                  <div className="space-y-2">
                    <h1 className="text-[22px] font-bold tracking-[-0.025em] text-[#0F2952] dark:text-zinc-50">
                      {t.login.otpTitle}
                    </h1>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                      {t.login.otpSubtitlePrefix}
                    </p>
                    <p
                      data-testid="login-otp-target-email"
                      className="mx-auto inline-block max-w-full truncate rounded-full border border-[#D4E2F4] bg-[#F8FBFF] px-3 py-1 text-xs font-semibold text-[#17468C] dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-100"
                    >
                      {otpEmail}
                    </p>
                  </div>

                  {activeSupabaseError && (
                    <div
                      role="alert"
                      data-testid="login-otp-error"
                      className="flex items-start gap-2 rounded-[12px] border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-left text-xs font-medium text-destructive"
                    >
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{activeSupabaseError}</span>
                    </div>
                  )}

                  {otpResentNotice && !activeSupabaseError && (
                    <div
                      role="status"
                      data-testid="login-otp-resent-notice"
                      className="flex items-center justify-center gap-2 rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t.login.otpResentNotice}</span>
                    </div>
                  )}

                  <form
                    autoComplete="off"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleVerifyOtp();
                    }}
                    className="space-y-4 pt-1"
                  >
                    <OtpCodeInput
                      value={otpCode}
                      onChange={(next) => {
                        setFormError(null);
                        setOtpCode(next);
                      }}
                      onComplete={(completedCode) => {
                        void handleVerifyOtp(completedCode);
                      }}
                      disabled={submitting}
                      hasError={Boolean(activeSupabaseError)}
                      ariaLabel={t.login.otpGroupLabel}
                      digitLabelPrefix={t.login.otpDigitLabel}
                    />

                    <button
                      type="submit"
                      data-testid="login-otp-submit-btn"
                      disabled={
                        submitting || otpCode.replace(/\D/g, "").length !== 6
                      }
                      className={PRIMARY_BTN_CLASS}
                    >
                      {submitting ? (
                        <LoaderCircle
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowRight className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {submitting
                          ? t.login.otpVerifyingCta
                          : t.login.otpVerifyCta}
                      </span>
                    </button>
                  </form>

                  {/* 60s Resend Cooldown Control */}
                  <div className="pt-1">
                    {otpCooldown > 0 ? (
                      <p
                        data-testid="login-otp-cooldown"
                        className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400"
                      >
                        {t.login.otpResendCooldown.replace(
                          "{seconds}",
                          String(otpCooldown),
                        )}
                      </p>
                    ) : (
                      <button
                        type="button"
                        data-testid="login-otp-resend-btn"
                        disabled={resendingOtp || submitting}
                        onClick={() => {
                          void handleResendOtp();
                        }}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] disabled:opacity-60 dark:text-zinc-200 dark:hover:bg-white/[0.06] dark:hover:text-white"
                      >
                        {resendingOtp && (
                          <LoaderCircle
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {resendingOtp
                            ? t.login.otpResendingCta
                            : t.login.otpResendCta}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Secondary Navigation: Change Email / Back to Sign In */}
                  <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#DCE6F3] pt-3 dark:border-white/[0.08]">
                    <button
                      type="button"
                      data-testid="login-otp-change-email-btn"
                      onClick={handleChangeOtpEmail}
                      className="inline-flex min-h-11 items-center justify-center rounded-[10px] px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-[#EEF4FC] hover:text-[#17468C] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
                    >
                      {t.login.otpChangeEmail}
                    </button>
                    <span
                      aria-hidden="true"
                      className="text-xs text-slate-300 dark:text-zinc-700"
                    >
                      ·
                    </span>
                    <button
                      type="button"
                      data-testid="login-back-to-signin-btn"
                      onClick={() => handleSwitchAuthTab("signin")}
                      className="inline-flex min-h-11 items-center justify-center gap-1 rounded-[10px] px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-[#EEF4FC] hover:text-[#17468C] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
                    >
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      <span>{t.login.backToSignIn}</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Production Supabase Sign In / Create Account Experience */
                <>
                  {/* Concentric Segmented Mode Toggle (14px outer, 4px pad, 10px active pill) */}
                  <div
                    role="tablist"
                    aria-label={t.login.tabSignIn}
                    className="mb-6 grid grid-cols-2 rounded-[14px] border border-[#D8E5F5] bg-[#EEF4FC] p-1 dark:border-white/[0.06] dark:bg-[#18181B]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === "signin"}
                      data-testid="login-mode-signin"
                      onClick={() => handleSwitchAuthTab("signin")}
                      className={cn(
                        "min-h-11 rounded-[10px] px-3 text-sm transition-all",
                        authTab === "signin"
                          ? "bg-white font-semibold text-[#17468C] shadow-[0_2px_8px_-2px_rgba(23,70,140,0.16)] dark:bg-white dark:text-zinc-950 dark:shadow-sm"
                          : "font-medium text-slate-500 hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-200",
                      )}
                    >
                      {t.login.tabSignIn}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === "signup"}
                      data-testid="login-mode-signup"
                      onClick={() => handleSwitchAuthTab("signup")}
                      className={cn(
                        "min-h-11 rounded-[10px] px-3 text-sm transition-all",
                        authTab === "signup"
                          ? "bg-white font-semibold text-[#17468C] shadow-[0_2px_8px_-2px_rgba(23,70,140,0.16)] dark:bg-white dark:text-zinc-950 dark:shadow-sm"
                          : "font-medium text-slate-500 hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-200",
                      )}
                    >
                      {t.login.tabSignUp}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <h1 className="text-[22px] font-bold tracking-[-0.025em] text-[#0F2952] dark:text-zinc-50">
                      {authTab === "signin"
                        ? t.login.supabaseSignInTitle
                        : t.login.supabaseSignUpTitle}
                    </h1>
                    <p className="text-sm leading-relaxed text-slate-500 dark:text-zinc-400">
                      {authTab === "signin"
                        ? t.login.supabaseSignInSubtitle
                        : t.login.supabaseSignUpSubtitle}
                    </p>
                  </div>

                  {activeSupabaseError && (
                    <div
                      role="alert"
                      data-testid="login-auth-error"
                      className="mt-4 space-y-2.5 rounded-[12px] border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-xs font-medium text-destructive"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 size-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{activeSupabaseError}</span>
                      </div>
                      {signInUnconfirmedEmail && (
                        <button
                          type="button"
                          data-testid="login-recover-otp-btn"
                          onClick={() =>
                            openOtpVerificationStep(signInUnconfirmedEmail, 0)
                          }
                          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#D4E2F4] bg-white px-3 text-xs font-semibold text-[#17468C] transition-colors hover:bg-[#EEF4FC] dark:border-white/[0.12] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:bg-[#222229]"
                        >
                          <span>{t.login.otpRecoverCta}</span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      void handleSupabaseSubmit(e);
                    }}
                    className="mt-6 space-y-4"
                  >
                    {authTab === "signup" && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-display-name"
                          className={LABEL_CLASS}
                        >
                          {t.login.displayNameLabel}
                        </label>
                        <input
                          id="login-display-name"
                          name="displayName"
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          autoComplete="name"
                          placeholder={t.login.displayNamePlaceholder}
                          value={displayName}
                          onChange={(e) => {
                            setFormError(null);
                            setDisplayName(e.target.value);
                          }}
                          className={INPUT_CLASS}
                        />
                      </div>
                    )}

                    {/* Email */}
                    <div className="space-y-1.5">
                      <label htmlFor="login-email" className={LABEL_CLASS}>
                        {t.login.emailLabel}
                      </label>
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder={t.login.emailPlaceholder}
                        value={email}
                        onChange={(e) => {
                          setFormError(null);
                          setSignInUnconfirmedEmail(null);
                          setEmail(e.target.value);
                        }}
                        className={INPUT_CLASS}
                      />
                      {authTab === "signup" && mahidolEmailEnforced && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {t.login.mahidolEmailHint}
                        </p>
                      )}
                    </div>

                    {/* Password */}
                    <div className="space-y-1.5">
                      <label htmlFor="login-password" className={LABEL_CLASS}>
                        {t.login.passwordLabel}
                      </label>
                      <div className="relative">
                        <input
                          id="login-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={authTab === "signup" ? 8 : 1}
                          autoComplete={
                            authTab === "signup"
                              ? "new-password"
                              : "current-password"
                          }
                          placeholder={
                            authTab === "signin"
                              ? t.login.passwordPlaceholder
                              : t.login.passwordMinPlaceholder
                          }
                          value={password}
                          onChange={(e) => {
                            setFormError(null);
                            setPassword(e.target.value);
                          }}
                          className={cn(INPUT_CLASS, "pr-12")}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword
                              ? t.login.hidePassword
                              : t.login.showPassword
                          }
                          className={EYE_BTN_CLASS}
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {authTab === "signup" && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {t.login.passwordHint}
                        </p>
                      )}
                    </div>

                    {authTab === "signup" && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-confirm-password"
                          className={LABEL_CLASS}
                        >
                          {t.login.confirmPasswordLabel}
                        </label>
                        <div className="relative">
                          <input
                            id="login-confirm-password"
                            name="confirmPassword"
                            type={showConfirmPassword ? "text" : "password"}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder={t.login.confirmPasswordPlaceholder}
                            value={confirmPassword}
                            onChange={(e) => {
                              setFormError(null);
                              setConfirmPassword(e.target.value);
                            }}
                            className={cn(INPUT_CLASS, "pr-12")}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowConfirmPassword((prev) => !prev)
                            }
                            aria-label={
                              showConfirmPassword
                                ? t.login.hidePassword
                                : t.login.showPassword
                            }
                            className={EYE_BTN_CLASS}
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="size-4" aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="pt-1">
                      <button
                        type="submit"
                        data-testid="login-submit-btn"
                        disabled={submitting}
                        className={PRIMARY_BTN_CLASS}
                      >
                        {submitting ? (
                          <LoaderCircle
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <ArrowRight className="size-4" aria-hidden="true" />
                        )}
                        <span>
                          {authTab === "signin"
                            ? submitting
                              ? t.login.signingInCta
                              : t.login.signInCta
                            : submitting
                              ? t.login.creatingAccountCta
                              : t.login.createAccountCta}
                        </span>
                      </button>
                    </div>
                  </form>
                </>
              )
            ) : (
              /* Local Demo Mode — Strictly Clean Empty Inputs + Subtle Quick Demo Switch */
              <>
                <div className="space-y-1.5">
                  <h1 className="text-[22px] font-bold tracking-[-0.025em] text-[#0F2952] dark:text-zinc-50">
                    {t.login.title}
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-500 dark:text-zinc-400">
                    {t.login.subtitle}
                  </p>
                </div>

                {/* IndexedDB Initialization Error Recovery */}
                {authError && (
                  <div
                    role="alert"
                    className="mt-4 space-y-3 rounded-[12px] border border-destructive/30 bg-destructive/5 p-3.5 text-sm text-destructive"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold">
                          {t.login.initErrorTitle}
                        </p>
                        <p className="text-xs opacity-90">{authError}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void initialize();
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-destructive px-3.5 text-xs font-semibold text-white"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      <span>{t.login.retryInit}</span>
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    void handleLocalSubmit(e);
                  }}
                  className="mt-6 space-y-4"
                >
                  {/* Email */}
                  <div className="space-y-1.5">
                    <label htmlFor="login-email" className={LABEL_CLASS}>
                      {t.login.emailLabel}
                    </label>
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder={t.login.emailPlaceholder}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  {/* Password */}
                  <div className="space-y-1.5">
                    <label htmlFor="login-password" className={LABEL_CLASS}>
                      {t.login.passwordLabel}
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        placeholder={t.login.passwordPlaceholder}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={cn(INPUT_CLASS, "pr-12")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? t.login.hidePassword
                            : t.login.showPassword
                        }
                        className={EYE_BTN_CLASS}
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Primary CTA */}
                  <div className="pt-1">
                    <button
                      type="submit"
                      data-testid="login-submit-btn"
                      disabled={submitting}
                      className={PRIMARY_BTN_CLASS}
                    >
                      {submitting ? (
                        <LoaderCircle
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowRight className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {submitting ? t.login.continuing : t.login.continueCta}
                      </span>
                    </button>
                  </div>
                </form>

                {/* Subtle Hairline Divider */}
                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#DCE6F3] dark:bg-white/[0.08]" />
                  <span className="text-[11px] font-medium tracking-wider text-slate-500 uppercase dark:text-zinc-400">
                    {t.login.orDivider}
                  </span>
                  <div className="h-px flex-1 bg-[#DCE6F3] dark:bg-white/[0.08]" />
                </div>

                {/* Compact Local Mode Demo Student Quick-Switch */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                    {t.login.demoQuickTitle}
                  </p>

                  {featuredDemoUsers.length > 0 && (
                    <div
                      data-testid="login-demo-quick-grid"
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {featuredDemoUsers.map((student) => (
                        <button
                          key={student.id}
                          type="button"
                          data-testid={`login-demo-quick-${student.id}`}
                          disabled={submitting}
                          onClick={() => {
                            void enterLocalDemoAccount(student.id);
                          }}
                          className="flex min-h-11 flex-col items-start justify-center rounded-[10px] border border-[#D8E5F5] bg-[#F8FBFF] px-2.5 py-1.5 text-left transition-colors hover:border-[#17468C]/40 hover:bg-[#EEF4FC] disabled:opacity-60 dark:border-white/[0.07] dark:bg-[#18181B] dark:hover:border-white/20 dark:hover:bg-[#202026]"
                        >
                          <span className="w-full truncate text-xs font-semibold text-[#0F2952] dark:text-zinc-100">
                            @{student.username}
                          </span>
                          <span className="w-full truncate text-[10px] text-slate-500 dark:text-zinc-400">
                            {student.faculty}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Collapsible All-Students Selector */}
                  <div className="rounded-[14px] border border-[#D8E5F5] bg-[#F8FBFF] p-1.5 dark:border-white/[0.07] dark:bg-[#16161B]">
                    <button
                      type="button"
                      data-testid="login-demo-picker-toggle"
                      aria-expanded={pickerOpen}
                      onClick={() => setPickerOpen((prev) => !prev)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[8px] px-2.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-[#EEF4FC] hover:text-[#17468C] dark:text-zinc-300 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100"
                    >
                      <span className="flex items-center gap-2">
                        <Users
                          className="size-3.5 text-[#17468C] dark:text-zinc-400"
                          aria-hidden="true"
                        />
                        <span>{t.login.demoPickerToggle}</span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "size-4 text-slate-400 transition-transform dark:text-zinc-400",
                          pickerOpen && "rotate-180",
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    {pickerOpen && (
                      <div className="mt-1.5 space-y-2 border-t border-[#D8E5F5] px-2 pt-2.5 pb-1.5 dark:border-white/[0.07]">
                        <label
                          htmlFor="login-demo-student-select"
                          className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                        >
                          {t.login.demoPickerLabel}
                        </label>
                        <select
                          id="login-demo-student-select"
                          data-testid="login-demo-student-select"
                          value={effectiveUserId}
                          onChange={(e) =>
                            setSelectedDemoUserId(e.target.value)
                          }
                          className="h-11 w-full rounded-[8px] border border-[#D4E2F4] bg-white px-3 text-xs text-[#0F2952] focus-visible:border-[#17468C] focus-visible:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-zinc-100 dark:focus-visible:border-white/25"
                        >
                          {demoUsers.length === 0 ? (
                            <option value="u0">Tester (@tester) — ICT</option>
                          ) : (
                            demoUsers.map((student) => (
                              <option key={student.id} value={student.id}>
                                {student.displayName} (@{student.username}) —{" "}
                                {student.faculty}
                              </option>
                            ))
                          )}
                        </select>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {t.login.demoPickerHint}
                        </p>
                        <button
                          type="button"
                          data-testid="login-demo-enter-btn"
                          disabled={submitting}
                          onClick={() => {
                            void enterLocalDemoAccount(effectiveUserId);
                          }}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#D4E2F4] bg-white px-3 text-xs font-semibold text-[#17468C] transition-colors hover:border-[#17468C]/40 hover:bg-[#EEF4FC] disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#1E1E24] dark:text-zinc-100 dark:hover:bg-[#27272F]"
                        >
                          <span>
                            {t.login.demoEnterAsPrefix}{" "}
                            {selectedStudent
                              ? `@${selectedStudent.username}`
                              : "@tester"}
                          </span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Secondary Skip Link */}
                  <div className="text-center">
                    <Link
                      href="/home"
                      data-testid="login-skip-calendar"
                      className="inline-flex min-h-11 items-center justify-center rounded-[10px] px-3 text-xs font-medium text-slate-500 transition-colors hover:text-[#17468C] dark:text-zinc-400 dark:hover:text-zinc-100"
                    >
                      {t.login.skipToCalendar}
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Balanced Bottom Spacer (matches Top Utility Bar h-11 so Auth Card sits dead-center) */}
        <div className="flex min-h-11 items-center justify-center">
          <p className="text-center text-[11px] text-slate-500 dark:text-zinc-400">
            {t.login.footerNote}
          </p>
        </div>
      </main>
    </div>
  );
}
