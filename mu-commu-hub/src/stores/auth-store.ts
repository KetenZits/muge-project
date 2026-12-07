"use client";

import { toast } from "sonner";
import { create } from "zustand";
import {
  isMahidolEmailEnforced,
  isSupabaseMode,
} from "@/lib/config/data-mode";
import {
  DEFAULT_DEMO_USER_ID,
  setActiveDemoUserId,
} from "@/lib/db/v7-session";
import { clearConsoleUnlockSession } from "@/lib/security/console-crypto";
import { isMahidolEmail } from "@/lib/security/email-policy";
import { ensureSeeded, resetLocalDatabase } from "@/lib/seed/v7-seed";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  mapProfileRowToUserProfile,
  type ProfileRow,
} from "@/lib/supabase/mappers";
import { dictionaries } from "@/locales";
import { adminService, userService } from "@/services";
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
  errorCode?: SignUpErrorCode;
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
let supabaseListenerAttached = false;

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
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle<ProfileRow>();

  if (error || !data) {
    return { profile: null, onboarded: false, suspended: false };
  }

  const profile = mapProfileRowToUserProfile(data);
  const suspended = profile.moderationStatus === "suspended";
  return {
    profile,
    onboarded: Boolean(data.onboarded),
    suspended,
  };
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

export const useAuthStore = create<AuthState>((set, get) => {
  const syncSupabaseSession = async (): Promise<UserProfile | null> => {
    const supabase = getSupabaseBrowserClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      set({
        currentUser: null,
        isOnboarded: false,
        isInitialized: true,
        isLoading: false,
        error: null,
      });
      return null;
    }

    const loaded = await fetchSupabaseProfile(user.id);
    if (loaded.suspended) {
      clearConsoleUnlockSession();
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
      return null;
    }

    set({
      currentUser: loaded.profile,
      isOnboarded: loaded.onboarded,
      isInitialized: true,
      isLoading: false,
      error: null,
    });
    return loaded.profile;
  };

  const attachSupabaseAuthListener = () => {
    if (supabaseListenerAttached || typeof window === "undefined") return;
    supabaseListenerAttached = true;

    const supabase = getSupabaseBrowserClient();
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        clearConsoleUnlockSession();
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
        });
        return;
      }

      if (
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
      ) {
        void syncSupabaseSession();
      }
    });
  };

  const runHydrate = async (): Promise<void> => {
    if (initInFlight) return initInFlight;

    initInFlight = (async () => {
      set({ isLoading: true, error: null });
      try {
        if (isSupabaseMode()) {
          attachSupabaseAuthListener();
          await syncSupabaseSession();
          return;
        }

        await ensureSeeded();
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
          return await syncSupabaseSession();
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
          clearConsoleUnlockSession();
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
      const normalizedEmail = input.email.trim();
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
          return { ok: true, needsEmailConfirmation: true };
        }

        const loaded = await fetchSupabaseProfile(data.user.id);
        set({
          currentUser: loaded.profile,
          isOnboarded: loaded.onboarded,
          isInitialized: true,
          isLoading: false,
          error: null,
        });
        useUiStore.getState().bumpDataRevision();
        return { ok: true, needsEmailConfirmation: false };
      } catch {
        set({ isLoading: false });
        return { ok: false, errorCode: "UNKNOWN" };
      }
    },

    signOut: async () => {
      clearConsoleUnlockSession();
      if (!isSupabaseMode()) {
        set({ error: null });
        return;
      }

      set({ isLoading: true, error: null });
      try {
        await bestEffortLockServerVault();
        const supabase = getSupabaseBrowserClient();
        await supabase.auth.signOut();
      } finally {
        set({
          currentUser: null,
          isOnboarded: false,
          isInitialized: true,
          isLoading: false,
          error: null,
        });
        useUiStore.getState().bumpDataRevision();
      }
    },

    switchDemoUser: async (userId: EntityId) => {
      if (isSupabaseMode()) {
        return get().currentUser;
      }

      const previousUserId = get().currentUser?.id ?? null;
      // Immediately invalidate any unlocked Operations Console session when switching accounts.
      clearConsoleUnlockSession();
      set({ isLoading: true, error: null });
      try {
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
    },

    resetDemoData: async () => {
      if (isSupabaseMode()) {
        return false;
      }

      const locale = useUiStore.getState().locale;
      const t = dictionaries[locale];

      clearConsoleUnlockSession();
      set({ isLoading: true, error: null });
      try {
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
    },
  };
});
