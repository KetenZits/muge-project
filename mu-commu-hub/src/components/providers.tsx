"use client";

import { useEffect } from "react";
import { registerV7WindowBridge } from "@/lib/db/v7-dev-bridge";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";

/**
 * Root client providers for MU Connect V7.
 * - Initializes IndexedDB (`mu-connect-v7`) & active local demo session once on mount.
 * - Syncs persisted bilingual locale (`th` / `en`) to `<html lang="...">`.
 */
export function ClientProviders({ children }: { children: React.ReactNode }) {
  const v7Ready = useAuthStore((s) => s.isInitialized);
  const locale = useUiStore((s) => s.locale);

  useEffect(() => {
    registerV7WindowBridge();
    void useAuthStore.getState().initialize();
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <div data-v7-ready={v7Ready}>{children}</div>;
}
