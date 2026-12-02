"use client";

import { toast } from "sonner";
import { create } from "zustand";
import {
  DEFAULT_DEMO_USER_ID,
  setActiveDemoUserId,
} from "@/lib/db/v7-session";
import { clearConsoleUnlockSession } from "@/lib/security/console-crypto";
import { ensureSeeded, resetLocalDatabase } from "@/lib/seed/v7-seed";
import { dictionaries } from "@/locales";
import { adminService, userService } from "@/services";
import { useUiStore } from "@/stores/ui-store";
import type { EntityId, UserProfile } from "@/types";

export interface AuthState {
  currentUser: UserProfile | null;
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  refreshCurrentUser: () => Promise<UserProfile | null>;
  switchDemoUser: (userId: EntityId) => Promise<UserProfile | null>;
  resetDemoData: () => Promise<boolean>;
}

let initInFlight: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set) => ({
  currentUser: null,
  isInitialized: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    if (initInFlight) return initInFlight;

    initInFlight = (async () => {
      set({ isLoading: true, error: null });
      try {
        await ensureSeeded();
        const res = await userService.getCurrentUser();
        if (res.success) {
          set({
            currentUser: res.data,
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
              : "Could not initialize local student session.",
        });
      }
    })().finally(() => {
      initInFlight = null;
    });

    return initInFlight;
  },

  refreshCurrentUser: async () => {
    set({ isLoading: true, error: null });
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
  },

  switchDemoUser: async (userId: EntityId) => {
    const previousUserId = useAuthStore.getState().currentUser?.id ?? null;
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
              metadata: { fromUserId: previousUserId, toUserId: res.data.id },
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
}));
