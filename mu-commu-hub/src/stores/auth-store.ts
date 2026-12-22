"use client";

import { toast } from "sonner";
import { create } from "zustand";
import { clearAllChatDrafts } from "@/features/messages/draft-storage";
import { clearSignedUrlCache } from "@/hooks/use-media-url";
import { resetUnreadCountStore } from "@/hooks/use-unread-count";
import {
  isMahidolEmailEnforced,
  isSupabaseMode,
} from "@/lib/config/data-mode";
import {
  DEFAULT_DEMO_USER_ID,
  V7_USER_ID_STORAGE_KEY,
  setActiveDemoUserId,
} from "@/lib/db/v7-session";
import { clearConsoleUnlockSession } from "@/lib/security/console-session";
import { isMahidolEmail } from "@/lib/security/email-policy";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapProfileRowToUserProfile,
  type ProfileRow,
} from "@/lib/supabase/mappers";
import { dictionaries } from "@/locales";
import { adminService, userService } from "@/services";
import { useDataCacheStore } from "@/stores/data-cache-store";
import { useOpsCacheStore } from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type { EntityId, UserProfile } from "@/types";

export type SignInErrorCode =
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_CONFIRMED"
  | "ACCOUNT_SUSPENDED"
  | "UNKNOWN";

export type SignUpErrorCode =
  | "MAHIDOL_EMAIL_REQUIRED"
  | "EMAIL_ALREADY_REGISTERED"
  | "WEAK_PASSWORD"
  | "UNKNOWN";

export type VerifyOtpErrorCode =
  | "INVALID_OR_EXPIRED_OTP"
  | "ACCOUNT_SUSPENDED"
  | "UNKNOWN";

export type ResendOtpErrorCode = "RATE_LIMITED" | "UNKNOWN";

export interface SignInWithEmailResult {
  ok: boolean;
  onboarded?: boolean;
  errorCode?: SignInErrorCode;
}

export interface SignUpWithEmailInput {
  displayName: string;
  email: string;
  password: string;
}

export interface SignUpWithEmailResult {
  ok: boolean;
  needsEmailConfirmation?: boolean;
  email?: string;
  errorCode?: SignUpErrorCode;
}

export interface VerifySignupOtpResult {
  ok: boolean;
  onboarded?: boolean;
  errorCode?: VerifyOtpErrorCode;
}

export interface ResendSignupOtpResult {
  ok: boolean;
  errorCode?: ResendOtpErrorCode;
}

export interface AuthState {
  currentUser: UserProfile | null;
  isOnboarded: boolean;
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;
  suspendedNotice: boolean;
  hydrate: () => Promise<void>;
  initialize: () => Promise<void>;
  refreshCurrentUser: () => Promise<UserProfile | null>;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<SignInWithEmailResult>;
  signUpWithEmail: (
    input: SignUpWithEmailInput,
  ) => Promise<SignUpWithEmailResult>;
  verifySignupOtp: (
    email: string,
    token: string,
  ) => Promise<VerifySignupOtpResult>;
  resendSignupOtp: (email: string) => Promise<ResendSignupOtpResult>;
  signOut: () => Promise<void>;
  clearSuspendedNotice: () => void;
  switchDemoUser: (userId: EntityId) => Promise<UserProfile | null>;
  resetDemoData: () => Promise<boolean>;
}

interface LoadedSupabaseProfile {
  profile: UserProfile | null;
  onboarded: boolean;
  suspended: boolean;
}

let initInFlight: Promise<void> | null = null;
let syncInFlight: Promise<UserProfile | null> | null = null;
let supabaseListenerAttached = false;
let lastFocusSyncAtMs = 0;
let lastSyncedUserId: string | null = null;
let lastProfileSyncAtMs = 0;
const profileFetchInFlight = new Map<string, Promise<LoadedSupabaseProfile>>();

const FOCUS_SYNC_MIN_INTERVAL_MS = 4_000;
const INITIAL_SYNC_DEDUP_MS = 3_000;

const PROFILE_SESSION_COLUMNS =
  "id, username, display_name, email, avatar_url, bio, faculty, major, year, interests, skills, open_to, social_links, preferred_locale, role, moderation_status, onboarded, show_follow_lists, created_at, updated_at";

function clearAllClientSessionCaches(): void {
  clearConsoleUnlockSession();
  useDataCacheStore.getState().clearAll();
  useOpsCacheStore.getState().clearAll();
  clearSignedUrlCache();
  clearAllChatDrafts();
  resetUnreadCountStore();
}

function clearPersistedClientAuthCache(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(V7_USER_ID_STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("mu-connect-v7-onboarded:")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

async function bestEffortLockServerVault(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await fetch("/api/ops/vault/lock", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Best-effort cookie wipe; never blocks sign-out flow
  }
}

async function fetchSupabaseProfile(
  userId: string,
): Promise<LoadedSupabaseProfile> {
  const existing = profileFetchInFlight.get(userId);
  if (existing) return existing;

  const request = (async (): Promise<LoadedSupabaseProfile> => {
    const supabase = getSupabaseBrowserClient();

    // Primary: SECURITY DEFINER `get_my_profile()` RPC (reads own private columns
    // `email`, `role`, `moderation_status`, `onboarded` after migration 010 revokes
    // direct table SELECT on those columns from `authenticated`).
    let row: ProfileRow | null = null;
    const { data: rpcData, error: rpcError } = await supabase
      .rpc("get_my_profile")
      .maybeSingle<ProfileRow>();

    if (!rpcError && rpcData && rpcData.id === userId) {
      row = rpcData;
    } else if (rpcError) {
      // Graceful fallback for environments where migration 010 has not been run yet
      const { data: tableData, error: tableError } = await supabase
        .from("profiles")
        .select(PROFILE_SESSION_COLUMNS)
        .eq("id", userId)
        .maybeSingle<ProfileRow>();
      if (!tableError && tableData) {
        row = tableData;
      }
    }

    if (!row) {
      return { profile: null, onboarded: false, suspended: false };
    }

    const profile = mapProfileRowToUserProfile(row);
    const suspended = profile.moderationStatus === "suspended";
    return {
      profile,
      onboarded: Boolean(row.onboarded),
      suspended,
    };
  })().finally(() => {
    profileFetchInFlight.delete(userId);
  });

  profileFetchInFlight.set(userId, request);
  return request;
}

function classifySignInError(message: string): SignInErrorCode {
  const lower = message.toLowerCase();
  if (lower.includes("email not confirmed")) {
    return "EMAIL_NOT_CONFIRMED";
  }
  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid credentials") ||
    lower.includes("invalid email or password")
  ) {
    return "INVALID_CREDENTIALS";
  }
  return "UNKNOWN";
}

function classifySignUpError(message: string): SignUpErrorCode {
  const lower = message.toLowerCase();
  if (
    lower.includes("mahidol.ac.th") ||
    lower.includes("mahidol.edu") ||
    lower.includes("mahidol university email") ||
    lower.includes("mahidol email") ||
    lower.includes("only @student.mahidol")
  ) {
    return "MAHIDOL_EMAIL_REQUIRED";
  }
  if (
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("user already")
  ) {
    return "EMAIL_ALREADY_REGISTERED";
  }
  if (
    lower.includes("password") &&
    (lower.includes("weak") ||
      lower.includes("least") ||
      lower.includes("short") ||
      lower.includes("characters"))
  ) {
    return "WEAK_PASSWORD";
  }
  return "UNKNOWN";
}

function classifyVerifyOtpError(message: string): VerifyOtpErrorCode {
  const lower = message.toLowerCase();
  if (
    lower.includes("expired") ||
    lower.includes("invalid") ||
    lower.includes("otp") ||
    lower.includes("token") ||
    lower.includes("mismatch") ||
    lower.includes("incorrect") ||
    lower.includes("not found")
  ) {
    return "INVALID_OR_EXPIRED_OTP";
  }
  return "UNKNOWN";
}

function classifyResendOtpError(
  message: string,
  status?: number,
): ResendOtpErrorCode {
  const lower = message.toLowerCase();
  if (
    status === 429 ||
    lower.includes("rate limit") ||
    lower.includes("too many") ||
    lower.includes("once every") ||
    lower.includes("for security purposes") ||
    lower.includes("seconds")
  ) {
    return "RATE_LIMITED";
  }
  return "UNKNOWN";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const useAuthStore = create<AuthState>((set, get) => {
  const syncSupabaseSession = async (options?: {
    force?: boolean;
    expectedUserId?: string;
  }): Promise<UserProfile | null> => {
    const force = options?.force ?? false;
    const expectedUserId = options?.expectedUserId;

    // Deduplicate redundant `INITIAL_SESSION` / `SIGNED_IN` profile fetches right after mount or sign-in
    if (
      !force &&
      expectedUserId &&
      lastSyncedUserId === expectedUserId &&
      get().currentUser?.id === expectedUserId &&
      Date.now() - lastProfileSyncAtMs < INITIAL_SYNC_DEDUP_MS
    ) {
      return get().currentUser;
    }

    if (syncInFlight) return syncInFlight;

    syncInFlight = (async (): Promise<UserProfile | null> => {
      const supabase = getSupabaseBrowserClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user) {
        lastSyncedUserId = null;
        lastProfileSyncAtMs = 0;
        clearAllClientSessionCaches();
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
          error: null,
        });
        return null;
      }

      // Always fetch the freshest `role` and `moderation_status` directly from `public.profiles`
      const loaded = await fetchSupabaseProfile(user.id);
      if (loaded.suspended) {
        lastSyncedUserId = null;
        lastProfileSyncAtMs = 0;
        clearAllClientSessionCaches();
        clearPersistedClientAuthCache();
        await bestEffortLockServerVault();
        await supabase.auth.signOut();
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
          error: null,
          suspendedNotice: true,
        });
        useUiStore.getState().bumpDataRevision();
        return null;
      }

      const prevUser = get().currentUser;
      const roleOrStatusChanged = Boolean(
        prevUser &&
          loaded.profile &&
          (prevUser.role !== loaded.profile.role ||
            prevUser.moderationStatus !== loaded.profile.moderationStatus),
      );

      if (loaded.profile) {
        lastSyncedUserId = loaded.profile.id;
        lastProfileSyncAtMs = Date.now();
      }

      set({
        currentUser: loaded.profile,
        isOnboarded: loaded.onboarded,
        isInitialized: true,
        isLoading: false,
        error: null,
      });

      if (roleOrStatusChanged) {
        useOpsCacheStore.getState().clearAll();
        useUiStore.getState().bumpDataRevision();
      }

      return loaded.profile;
    })().finally(() => {
      syncInFlight = null;
    });

    return syncInFlight;
  };

  const attachSupabaseAuthListener = () => {
    if (supabaseListenerAttached || typeof window === "undefined") return;
    supabaseListenerAttached = true;

    const supabase = getSupabaseBrowserClient();
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        lastSyncedUserId = null;
        lastProfileSyncAtMs = 0;
        clearAllClientSessionCaches();
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
        });
        return;
      }

      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
        void syncSupabaseSession({ expectedUserId: session.user.id });
        return;
      }

      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        void syncSupabaseSession({ force: true });
      }
    });

    const handleVisibilityOrFocusSync = () => {
      if (document.visibilityState === "hidden") return;
      if (!get().currentUser) return;
      const now = Date.now();
      if (now - lastFocusSyncAtMs < FOCUS_SYNC_MIN_INTERVAL_MS) return;
      lastFocusSyncAtMs = now;
      void syncSupabaseSession({ force: true });
    };

    window.addEventListener("focus", handleVisibilityOrFocusSync);
    document.addEventListener("visibilitychange", handleVisibilityOrFocusSync);
  };

  const runHydrate = async (): Promise<void> => {
    if (initInFlight) return initInFlight;

    initInFlight = (async () => {
      set({ isLoading: true, error: null });
      try {
        if (isSupabaseMode()) {
          attachSupabaseAuthListener();
          await syncSupabaseSession({ force: true });
          return;
        }

        if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
          const { ensureSeeded } = await import("@/lib/seed/v7-seed");
          await ensureSeeded();
        }
        const res = await userService.getCurrentUser();
        if (res.success) {
          set({
            currentUser: res.data,
            isOnboarded: true,
            isInitialized: true,
            isLoading: false,
            error: null,
          });
        } else {
          set({
            isInitialized: true,
            isLoading: false,
            error: res.error.message,
          });
        }
      } catch (err) {
        set({
          isInitialized: true,
          isLoading: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not initialize student session.",
        });
      }
    })().finally(() => {
      initInFlight = null;
    });

    return initInFlight;
  };

  return {
    currentUser: null,
    isOnboarded: false,
    isInitialized: false,
    isLoading: false,
    error: null,
    suspendedNotice: false,

    hydrate: runHydrate,
    initialize: runHydrate,

    clearSuspendedNotice: () => set({ suspendedNotice: false }),

    refreshCurrentUser: async () => {
      set({ isLoading: true, error: null });
      try {
        if (isSupabaseMode()) {
          return await syncSupabaseSession({ force: true });
        }
        const res = await userService.getCurrentUser();
        if (res.success) {
          set({
            currentUser: res.data,
            isInitialized: true,
            isLoading: false,
            error: null,
          });
          return res.data;
        }
        set({ isLoading: false, error: res.error.message });
        return null;
      } catch (err) {
        set({
          isLoading: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not refresh student profile.",
        });
        return null;
      }
    },

    signInWithEmail: async (
      email: string,
      password: string,
    ): Promise<SignInWithEmailResult> => {
      if (!isSupabaseMode()) {
        await runHydrate();
        return { ok: true, onboarded: true };
      }

      set({ isLoading: true, error: null, suspendedNotice: false });
      try {
        attachSupabaseAuthListener();
        const supabase = getSupabaseBrowserClient();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error || !data.user) {
          set({ isLoading: false });
          return {
            ok: false,
            errorCode: classifySignInError(error?.message ?? ""),
          };
        }

        const loaded = await fetchSupabaseProfile(data.user.id);
        if (loaded.suspended) {
          clearAllClientSessionCaches();
          clearPersistedClientAuthCache();
          await bestEffortLockServerVault();
          await supabase.auth.signOut();
          set({
            currentUser: null,
            isOnboarded: false,
            isInitialized: true,
            isLoading: false,
            suspendedNotice: true,
          });
          return { ok: false, errorCode: "ACCOUNT_SUSPENDED" };
        }

        if (loaded.profile) {
          lastSyncedUserId = loaded.profile.id;
          lastProfileSyncAtMs = Date.now();
        }

        clearAllClientSessionCaches();
        set({
          currentUser: loaded.profile,
          isOnboarded: loaded.onboarded,
          isInitialized: true,
          isLoading: false,
          error: null,
          suspendedNotice: false,
        });
        useUiStore.getState().bumpDataRevision();
        return { ok: true, onboarded: loaded.onboarded };
      } catch {
        set({ isLoading: false });
        return { ok: false, errorCode: "UNKNOWN" };
      }
    },

    signUpWithEmail: async (
      input: SignUpWithEmailInput,
    ): Promise<SignUpWithEmailResult> => {
      const normalizedEmail = input.email.trim().toLowerCase();
      const trimmedName = input.displayName.trim();

      if (isMahidolEmailEnforced() && !isMahidolEmail(normalizedEmail)) {
        return { ok: false, errorCode: "MAHIDOL_EMAIL_REQUIRED" };
      }

      if (input.password.length < 8) {
        return { ok: false, errorCode: "WEAK_PASSWORD" };
      }

      if (!isSupabaseMode()) {
        return { ok: false, errorCode: "UNKNOWN" };
      }

      set({ isLoading: true, error: null, suspendedNotice: false });
      try {
        attachSupabaseAuthListener();
        const supabase = getSupabaseBrowserClient();
        const emailRedirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback`
            : undefined;

        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password: input.password,
          options: {
            data: {
              display_name: trimmedName,
            },
            ...(emailRedirectTo ? { emailRedirectTo } : {}),
          },
        });

        if (error) {
          set({ isLoading: false });
          return {
            ok: false,
            errorCode: classifySignUpError(error.message),
          };
        }

        // Supabase returns empty `identities` without an error when an email is already registered
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          set({ isLoading: false });
          return { ok: false, errorCode: "EMAIL_ALREADY_REGISTERED" };
        }

        if (!data.session || !data.user) {
          set({ isLoading: false, isInitialized: true });
          return {
            ok: true,
            needsEmailConfirmation: true,
            email: normalizedEmail,
          };
        }

        const loaded = await fetchSupabaseProfile(data.user.id);
        if (loaded.profile) {
          lastSyncedUserId = loaded.profile.id;
          lastProfileSyncAtMs = Date.now();
        }
        set({
          currentUser: loaded.profile,
          isOnboarded: loaded.onboarded,
          isInitialized: true,
          isLoading: false,
          error: null,
        });
        useUiStore.getState().bumpDataRevision();
        return {
          ok: true,
          needsEmailConfirmation: false,
          email: normalizedEmail,
        };
      } catch {
        set({ isLoading: false });
        return { ok: false, errorCode: "UNKNOWN" };
      }
    },

    verifySignupOtp: async (
      email: string,
      token: string,
    ): Promise<VerifySignupOtpResult> => {
      const normalizedEmail = email.trim().toLowerCase();
      const sanitizedToken = token.replace(/\D/g, "");

      if (!normalizedEmail || !/^\d{6}$/.test(sanitizedToken)) {
        return { ok: false, errorCode: "INVALID_OR_EXPIRED_OTP" };
      }

      if (!isSupabaseMode()) {
        return { ok: false, errorCode: "UNKNOWN" };
      }

      set({ isLoading: true, error: null, suspendedNotice: false });
      try {
        attachSupabaseAuthListener();
        const supabase = getSupabaseBrowserClient();
        const { data, error } = await supabase.auth.verifyOtp({
          email: normalizedEmail,
          token: sanitizedToken,
          type: "signup",
        });

        if (error || !data.user) {
          set({ isLoading: false });
          return {
            ok: false,
            errorCode: classifyVerifyOtpError(error?.message ?? ""),
          };
        }

        // Load profile, retrying briefly once if `handle_new_user()` trigger is still committing
        let loaded = await fetchSupabaseProfile(data.user.id);
        if (!loaded.profile) {
          await sleep(280);
          loaded = await fetchSupabaseProfile(data.user.id);
        }

        if (loaded.suspended) {
          clearAllClientSessionCaches();
          clearPersistedClientAuthCache();
          await bestEffortLockServerVault();
          await supabase.auth.signOut();
          set({
            currentUser: null,
            isOnboarded: false,
            isInitialized: true,
            isLoading: false,
            suspendedNotice: true,
          });
          return { ok: false, errorCode: "ACCOUNT_SUSPENDED" };
        }

        if (loaded.profile) {
          lastSyncedUserId = loaded.profile.id;
          lastProfileSyncAtMs = Date.now();
        }

        clearAllClientSessionCaches();
        set({
          currentUser: loaded.profile,
          isOnboarded: loaded.onboarded,
          isInitialized: true,
          isLoading: false,
          error: null,
          suspendedNotice: false,
        });
        useUiStore.getState().bumpDataRevision();

        void adminService
          .recordLog({
            category: "auth",
            action: "auth.signup.verified",
            severity: "info",
            actorId: data.user.id,
            ...(loaded.profile
              ? {
                  actorName: loaded.profile.displayName,
                  actorFaculty: loaded.profile.faculty,
                }
              : {}),
            targetType: "user",
            targetId: data.user.id,
            targetLabel: loaded.profile?.displayName ?? normalizedEmail,
            route: "/login",
            metadata: { method: "email_otp", onboarded: loaded.onboarded },
          })
          .catch(() => {});

        return { ok: true, onboarded: loaded.onboarded };
      } catch {
        set({ isLoading: false });
        return { ok: false, errorCode: "UNKNOWN" };
      }
    },

    resendSignupOtp: async (email: string): Promise<ResendSignupOtpResult> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !isSupabaseMode()) {
        return { ok: false, errorCode: "UNKNOWN" };
      }

      try {
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase.auth.resend({
          type: "signup",
          email: normalizedEmail,
        });

        if (error) {
          return {
            ok: false,
            errorCode: classifyResendOtpError(error.message, error.status),
          };
        }

        return { ok: true };
      } catch {
        return { ok: false, errorCode: "UNKNOWN" };
      }
    },

    signOut: async () => {
      clearAllClientSessionCaches();
      if (!isSupabaseMode()) {
        set({ error: null });
        return;
      }

      set({ isLoading: true, error: null, suspendedNotice: false });
      try {
        lastSyncedUserId = null;
        lastProfileSyncAtMs = 0;
        clearPersistedClientAuthCache();
        await bestEffortLockServerVault();
        const supabase = getSupabaseBrowserClient();
        await supabase.auth.signOut();
      } finally {
        clearPersistedClientAuthCache();
        clearAllClientSessionCaches();
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
          error: null,
          suspendedNotice: false,
        });
        useUiStore.getState().bumpDataRevision();
      }
    },

    switchDemoUser: async (userId: EntityId) => {
      if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
        if (isSupabaseMode()) {
          return get().currentUser;
        }

        const previousUserId = get().currentUser?.id ?? null;
        // Immediately invalidate unlocked Operations Console session, caches, signed URLs & drafts.
        clearAllClientSessionCaches();
        set({ isLoading: true, error: null });
        try {
          const { ensureSeeded } = await import("@/lib/seed/v7-seed");
          await ensureSeeded();
          setActiveDemoUserId(userId);
          const res = await userService.getCurrentUser();
          if (res.success) {
            set({
              currentUser: res.data,
              isInitialized: true,
              isLoading: false,
              error: null,
            });
            useUiStore.getState().bumpDataRevision();
            if (res.data) {
              void adminService
                .recordLog({
                  category: "auth",
                  action: "auth.demo.switch",
                  severity: "info",
                  actorId: res.data.id,
                  actorName: res.data.displayName,
                  actorFaculty: res.data.faculty,
                  targetType: "user",
                  targetId: res.data.id,
                  targetLabel: res.data.displayName,
                  metadata: {
                    fromUserId: previousUserId,
                    toUserId: res.data.id,
                  },
                })
                .catch(() => {});
            }
            return res.data;
          }
          setActiveDemoUserId(DEFAULT_DEMO_USER_ID);
          set({ isLoading: false, error: res.error.message });
          return null;
        } catch (err) {
          set({
            isLoading: false,
            error:
              err instanceof Error
                ? err.message
                : "Could not switch demo student account.",
          });
          return null;
        }
      }

      return get().currentUser;
    },

    resetDemoData: async () => {
      if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
        if (isSupabaseMode()) {
          return false;
        }

        const locale = useUiStore.getState().locale;
        const t = dictionaries[locale];

        clearAllClientSessionCaches();
        set({ isLoading: true, error: null });
        try {
          const { resetLocalDatabase } = await import("@/lib/seed/v7-seed");
          await resetLocalDatabase();
          const res = await userService.getCurrentUser();
          if (res.success) {
            set({
              currentUser: res.data,
              isInitialized: true,
              isLoading: false,
              error: null,
            });
            useUiStore.getState().bumpDataRevision();
            toast.success(t.common.resetDemoDataSuccess);
            void adminService
              .recordLog({
                category: "auth",
                action: "auth.demo.reset",
                severity: "warn",
                actorId: res.data?.id ?? DEFAULT_DEMO_USER_ID,
                targetType: "system",
                targetId: "mu-connect-v7",
                targetLabel: "Reset local demo database",
              })
              .catch(() => {});
            return true;
          }
          set({ isLoading: false, error: res.error.message });
          toast.error(t.common.resetDemoDataError);
          return false;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : t.common.resetDemoDataError;
          set({ isLoading: false, error: message });
          toast.error(t.common.resetDemoDataError);
          return false;
        }
      }

      return false;
    },
  };
});
