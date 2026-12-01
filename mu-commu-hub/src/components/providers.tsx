"use client";

import { useEffect } from "react";
import { registerV7WindowBridge } from "@/lib/db/v7-dev-bridge";
import { useApp } from "@/stores/app";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";

/**
 * Root client providers.
 * - Initializes MU Connect V7 IndexedDB (`mu-connect-v7`) & auth session once on mount.
 * - Syncs persisted bilingual locale (`th` / `en`) to `<html lang="...">`.
 * - Preserves legacy entry-flow session bootstrap for untouched `/login` & `/onboarding`
 *   until Phase 5 replaces them.
 */
export function ClientProviders({ children }: { children: React.ReactNode }) {
  const ready = useApp((s) => s.ready);
  const sessionStatus = useApp((s) => s.sessionStatus);
  const initializeSession = useApp((s) => s.initializeSession);
  const load = useApp((s) => s.load);

  const v7Ready = useAuthStore((s) => s.isInitialized);
  const locale = useUiStore((s) => s.locale);

  useEffect(() => {
    registerV7WindowBridge();
    void useAuthStore.getState().initialize();
    initializeSession();
    void load();
  }, [initializeSession, load]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <div
      data-mock-ready={ready}
      data-session-status={sessionStatus}
      data-v7-ready={v7Ready}
    >
      {children}
    </div>
  );
}
