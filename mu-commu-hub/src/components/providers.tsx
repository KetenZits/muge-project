"use client";

import { useEffect } from "react";
import { useApp } from "@/stores/app";
import { useUiStore } from "@/stores/ui-store";

/**
 * Root client providers.
 * - Syncs persisted bilingual locale (`th` / `en`) to `<html lang="...">`.
 * - Preserves legacy entry-flow session bootstrap for `/login` and `/onboarding`
 *   until Phase 2/5 replaces them with V7 services.
 */
export function ClientProviders({ children }: { children: React.ReactNode }) {
  const ready = useApp((s) => s.ready);
  const sessionStatus = useApp((s) => s.sessionStatus);
  const initializeSession = useApp((s) => s.initializeSession);
  const load = useApp((s) => s.load);
  const locale = useUiStore((s) => s.locale);

  useEffect(() => {
    initializeSession();
    void load();
  }, [initializeSession, load]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <div data-mock-ready={ready} data-session-status={sessionStatus}>
      {children}
    </div>
  );
}
