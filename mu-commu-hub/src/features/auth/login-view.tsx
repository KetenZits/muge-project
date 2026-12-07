"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  LoaderCircle,
  MailCheck,
  RotateCcw,
  Sparkles,
  Target,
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
  type SignInErrorCode,
  type SignUpErrorCode,
} from "@/stores/auth-store";
import type { EntityId, UserProfile } from "@/types";
import { isUserOnboarded } from "./onboarding-storage";

type AuthTabMode = "signin" | "signup";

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
  const clearSuspendedNotice = useAuthStore((s) => s.clearSuspendedNotice);

  // Local demo state
  const [email, setEmail] = useState(
    supabaseMode ? "" : "tester@student.mahidol.ac.th",
  );
  const [password, setPassword] = useState(supabaseMode ? "" : "demo1234");
  const [showPassword, setShowPassword] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [demoUsers, setDemoUsers] = useState<UserProfile[]>([]);
  const [selectedDemoUserId, setSelectedDemoUserId] = useState<EntityId>("");
  const [submitting, setSubmitting] = useState(false);

  // Supabase auth state
  const [authTab, setAuthTab] = useState<AuthTabMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(
    null,
  );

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

  const handleSelectDemoStudent = (userId: EntityId) => {
    setSelectedDemoUserId(userId);
    const chosen = demoUsers.find((u) => u.id === userId);
    if (chosen) {
      setEmail(chosen.email);
    }
  };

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
    setConfirmationEmail(null);
    if (suspendedNotice) {
      clearSuspendedNotice();
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      if (!useAuthStore.getState().isInitialized) {
        await initialize();
      }

      let activeUser = useAuthStore.getState().currentUser;
      if (effectiveUserId && effectiveUserId !== activeUser?.id) {
        const switched = await switchDemoUser(effectiveUserId);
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

  const handleSupabaseSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    setFormError(null);
    if (suspendedNotice) {
      clearSuspendedNotice();
    }

    const trimmedEmail = email.trim();

    if (authTab === "signin") {
      setSubmitting(true);
      try {
        const res = await signInWithEmail(trimmedEmail, password);
        if (!res.ok) {
          setFormError(mapSignInError(res.errorCode));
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
        setConfirmationEmail(trimmedEmail);
        setPassword("");
        setConfirmPassword("");
        return;
      }

      router.push("/onboarding");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="login-page"
      className="grid min-h-dvh w-full grid-cols-1 overflow-x-clip bg-canvas lg:grid-cols-12"
    >
      {/* Left Visual Story Column (Desktop >= 1024px) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1F3A] p-10 text-white dark:border-r dark:border-white/[0.08] dark:bg-[#0D0D10] lg:col-span-6 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20 dark:opacity-15"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />

        <div className="relative z-10 flex items-center">
          <BrandLogo
            size="lg"
            wordmarkClassName="text-white"
            markClassName="ring-white/25 shadow-sm"
          />
        </div>

        <div className="relative z-10 my-auto max-w-lg space-y-6 py-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mode-casual/20 px-3 py-1 text-xs font-semibold text-teal-200 ring-1 ring-teal-400/30 dark:bg-[#18181B] dark:text-zinc-200 dark:ring-white/10">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {t.modes.casual}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mode-serious/30 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/35 dark:bg-[#18181B] dark:text-zinc-200 dark:ring-white/10">
              <Target className="size-3.5" aria-hidden="true" />
              {t.modes.serious}
            </span>
          </div>

          <h2 className="text-balance text-3xl font-bold tracking-[-0.03em] text-white xl:text-4xl">
            {t.login.storyHeadline}
          </h2>
          <p className="text-sm leading-relaxed text-slate-300 dark:text-zinc-400 xl:text-base">
            {t.login.storySubtitle}
          </p>

          <figure className="overflow-hidden rounded-[20px] border border-white/15 bg-slate-900 shadow-2xl dark:border-white/[0.08] dark:bg-[#121216]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/welcome/photo-collaboration.webp"
              alt={t.login.storyHeadline}
              className="aspect-[16/10] w-full object-cover"
            />
            <figcaption className="border-t border-white/10 bg-[#0B1F3A]/90 px-4 py-2.5 text-xs text-slate-300 dark:border-white/[0.08] dark:bg-[#121216] dark:text-zinc-400">
              {t.login.storyCaption}
            </figcaption>
          </figure>
        </div>

        <p className="relative z-10 text-xs text-slate-400 dark:text-zinc-500">
          {t.common.independentDemoNotice}
        </p>
      </aside>

      {/* Right Sign-In Column */}
      <main className="flex flex-col justify-between px-4 py-6 sm:px-8 lg:col-span-6 lg:px-12">
        {/* Top Utility Row */}
        <div className="mx-auto flex w-full max-w-[440px] items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-muted-ink transition-colors hover:bg-surface-card hover:text-ink"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.login.backToWelcome}</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" data-testid="login-theme-toggle" />
            <button
              type="button"
              data-testid="login-locale-toggle"
              onClick={toggleLocale}
              aria-label={t.actions.switchLanguage}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.09] dark:bg-[#141418] dark:text-zinc-200 dark:hover:border-white/20 dark:hover:bg-[#1E1E24] dark:hover:text-white"
            >
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span>{locale.toUpperCase()}</span>
            </button>
          </div>
        </div>

        {/* Center Auth Card */}
        <div className="mx-auto my-8 w-full max-w-[420px]">
          {/* Compact Mobile Brand Header */}
          <div className="mb-5 flex items-center lg:hidden">
            <BrandLogo size="md" />
          </div>

          <div className="rounded-[24px] border border-border-subtle bg-surface-card p-6 shadow-xs sm:p-7">
            {supabaseMode ? (
              confirmationEmail ? (
                /* Calm Email Confirmation Card */
                <div
                  data-testid="login-confirm-email-card"
                  className="space-y-5 py-2 text-center"
                >
                  <div className="mx-auto flex size-12 items-center justify-center rounded-[12px] border border-border-subtle bg-brand-blue-tint text-brand-blue dark:border-white/[0.09] dark:bg-[#18181B] dark:text-white">
                    <MailCheck className="size-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-2">
                    <h1 className="text-xl font-bold tracking-[-0.02em] text-ink">
                      {t.login.confirmEmailTitle}
                    </h1>
                    <p className="text-sm leading-relaxed text-muted-ink">
                      {t.login.confirmEmailBodyPrefix}{" "}
                      <span className="font-semibold text-ink">
                        {confirmationEmail}
                      </span>
                      . {t.login.confirmEmailBodySuffix}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="login-back-to-signin-btn"
                    onClick={() => handleSwitchAuthTab("signin")}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue dark:border-white/[0.09] dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-white/25 dark:hover:bg-[#222227]"
                  >
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    <span>{t.login.backToSignIn}</span>
                  </button>
                </div>
              ) : (
                /* Real Supabase Sign In / Create Account Experience */
                <>
                  {/* Concentric Segmented Mode Toggle (14px outer, 4px pad, 10px active pill) */}
                  <div
                    role="tablist"
                    aria-label={t.login.tabSignIn}
                    className="mb-5 grid grid-cols-2 rounded-[14px] border border-border-subtle bg-canvas p-1 dark:border-white/[0.08] dark:bg-[#141418]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === "signin"}
                      data-testid="login-mode-signin"
                      onClick={() => handleSwitchAuthTab("signin")}
                      className={cn(
                        "min-h-11 rounded-[10px] px-3 text-sm font-semibold transition-colors",
                        authTab === "signin"
                          ? "bg-brand-blue text-white shadow-xs dark:bg-white dark:text-zinc-950"
                          : "text-muted-ink hover:text-ink dark:text-zinc-400 dark:hover:text-white",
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
                        "min-h-11 rounded-[10px] px-3 text-sm font-semibold transition-colors",
                        authTab === "signup"
                          ? "bg-brand-blue text-white shadow-xs dark:bg-white dark:text-zinc-950"
                          : "text-muted-ink hover:text-ink dark:text-zinc-400 dark:hover:text-white",
                      )}
                    >
                      {t.login.tabSignUp}
                    </button>
                  </div>

                  <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink">
                    {authTab === "signin"
                      ? t.login.supabaseSignInTitle
                      : t.login.supabaseSignUpTitle}
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
                    {authTab === "signin"
                      ? t.login.supabaseSignInSubtitle
                      : t.login.supabaseSignUpSubtitle}
                  </p>

                  {activeSupabaseError && (
                    <div
                      role="alert"
                      data-testid="login-auth-error"
                      className="mt-4 flex items-start gap-2 rounded-[10px] border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-xs font-medium text-destructive"
                    >
                      <AlertCircle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{activeSupabaseError}</span>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      void handleSupabaseSubmit(e);
                    }}
                    className="mt-5 space-y-4"
                  >
                    {authTab === "signup" && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-display-name"
                          className="block text-sm font-semibold text-ink"
                        >
                          {t.login.displayNameLabel}
                        </label>
                        <input
                          id="login-display-name"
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
                          className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink/70 focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
                        />
                      </div>
                    )}

                    {/* Email */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="login-email"
                        className="block text-sm font-semibold text-ink"
                      >
                        {t.login.emailLabel}
                      </label>
                      <input
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder={t.login.emailPlaceholder}
                        value={email}
                        onChange={(e) => {
                          setFormError(null);
                          setEmail(e.target.value);
                        }}
                        className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card px-3.5 text-sm text-ink placeholder:text-muted-ink/70 focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
                      />
                      {authTab === "signup" && mahidolEmailEnforced && (
                        <p className="text-[11px] text-muted-ink">
                          {t.login.mahidolEmailHint}
                        </p>
                      )}
                    </div>

                    {/* Password */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-semibold text-ink"
                      >
                        {t.login.passwordLabel}
                      </label>
                      <div className="relative">
                        <input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={authTab === "signup" ? 8 : 1}
                          autoComplete={
                            authTab === "signin"
                              ? "current-password"
                              : "new-password"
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
                          className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card pr-12 pl-3.5 text-sm text-ink placeholder:text-muted-ink/70 focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword
                              ? t.login.hidePassword
                              : t.login.showPassword
                          }
                          className="absolute top-0 right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-[10px] text-muted-ink hover:text-ink"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {authTab === "signup" && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-confirm-password"
                          className="block text-sm font-semibold text-ink"
                        >
                          {t.login.confirmPasswordLabel}
                        </label>
                        <div className="relative">
                          <input
                            id="login-confirm-password"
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
                            className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card pr-12 pl-3.5 text-sm text-ink placeholder:text-muted-ink/70 focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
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
                            className="absolute top-0 right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-[10px] text-muted-ink hover:text-ink"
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

                    <button
                      type="submit"
                      data-testid="login-submit-btn"
                      disabled={submitting}
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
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
                  </form>
                </>
              )
            ) : (
              /* Local Demo Mode — Preserved 100% Unchanged */
              <>
                <h1 className="text-2xl font-bold tracking-[-0.025em] text-ink">
                  {t.login.title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
                  {t.login.subtitle}
                </p>

                {/* IndexedDB Initialization Error Recovery */}
                {authError && (
                  <div
                    role="alert"
                    className="mt-4 space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-sm text-destructive"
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
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-destructive px-3.5 text-xs font-semibold text-white"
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
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-semibold text-ink"
                    >
                      {t.login.emailLabel}
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card px-3.5 text-sm text-ink focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
                    />
                  </div>

                  {/* Password with Show/Hide Toggle */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-semibold text-ink"
                    >
                      {t.login.passwordLabel}
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="min-h-11 w-full rounded-[10px] border border-input bg-surface-card pr-12 pl-3.5 text-sm text-ink focus:border-brand-blue dark:bg-[#18181B] dark:focus:border-white/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? t.login.hidePassword
                            : t.login.showPassword
                        }
                        className="absolute top-0 right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-[10px] text-muted-ink hover:text-ink"
                      >
                        {showPassword ? (
                          <EyeOff className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Optional Collapsible Demo Student Picker */}
                  <div className="rounded-[10px] border border-border-subtle bg-canvas/70 dark:bg-[#18181B]">
                    <button
                      type="button"
                      data-testid="login-demo-picker-toggle"
                      aria-expanded={pickerOpen}
                      onClick={() => setPickerOpen((prev) => !prev)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 text-left text-xs font-semibold text-ink"
                    >
                      <span className="flex items-center gap-2">
                        <Users
                          className="size-4 text-brand-blue dark:text-zinc-300"
                          aria-hidden="true"
                        />
                        <span>{t.login.demoPickerToggle}</span>
                      </span>
                      <ChevronDown
                        className={`size-4 text-muted-ink transition-transform ${pickerOpen ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>

                    {pickerOpen && (
                      <div className="space-y-1.5 border-t border-border-subtle px-3.5 py-3">
                        <label
                          htmlFor="login-demo-student-select"
                          className="block text-xs font-semibold text-muted-ink"
                        >
                          {t.login.demoPickerLabel}
                        </label>
                        <select
                          id="login-demo-student-select"
                          data-testid="login-demo-student-select"
                          value={effectiveUserId}
                          onChange={(e) =>
                            handleSelectDemoStudent(e.target.value)
                          }
                          className="min-h-11 w-full rounded-[8px] border border-input bg-surface-card px-3 text-xs text-ink focus:border-brand-blue dark:bg-[#121216] dark:focus:border-white/30"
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
                        <p className="text-[11px] text-muted-ink">
                          {t.login.demoPickerHint}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Honest Local Demo Notice */}
                  <p className="rounded-[10px] bg-brand-blue-tint/70 px-3.5 py-2.5 text-xs leading-relaxed text-brand-blue dark:border dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-300">
                    {t.login.demoNotice}
                  </p>

                  {/* Primary CTA */}
                  <button
                    type="submit"
                    data-testid="login-submit-btn"
                    disabled={submitting}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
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

                  {/* Secondary Skip Link */}
                  <div className="text-center">
                    <Link
                      href="/home"
                      data-testid="login-skip-calendar"
                      className="inline-flex min-h-11 items-center justify-center rounded-[10px] px-3 text-xs font-semibold text-muted-ink transition-colors hover:text-brand-blue dark:hover:text-white"
                    >
                      {t.login.skipToCalendar}
                    </Link>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>

        <p className="mx-auto max-w-[420px] text-center text-xs text-muted-ink lg:hidden">
          {t.common.independentDemoNotice}
        </p>
      </main>
    </div>
  );
}
