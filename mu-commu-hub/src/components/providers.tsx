"use client";

import { createContext, useEffect } from "react";
import { TelemetryTracker } from "@/components/telemetry-tracker";
import { registerV7WindowBridge } from "@/lib/db/v7-dev-bridge";
import {
  DEFAULT_LOCALE,
  getClientLocaleCookie,
  setClientLocaleCookie,
} from "@/lib/locale-cookie";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { Locale } from "@/types";

/**
 * Carries the SSR-resolved locale (read from the `mu-connect-locale` cookie in
 * `RootLayout`) down to `useTranslation()` so SSR HTML and initial client
 * hydration match 100% with 0ms language flash and 0 React hydration warnings.
 */
export const InitialLocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export interface ClientProvidersProps {
  children: React.ReactNode;
  initialLocale: Locale;
}

/**
 * Root client providers for MU Connect V7.
 * - Provides SSR-resolved `initialLocale` via `InitialLocaleContext`.
 * - Initializes IndexedDB (`mu-connect-v7`) & active local demo session once on mount.
 * - Reconciles the `mu-connect-locale` cookie with persisted Zustand `useUiStore`.
 * - Syncs active bilingual locale (`th` / `en`) to `<html lang="...">`.
 */
export function ClientProviders({
  children,
  initialLocale,
}: ClientProvidersProps) {
  const v7Ready = useAuthStore((s) => s.isInitialized);
  const locale = useUiStore((s) => s.locale);

  useEffect(() => {
    registerV7WindowBridge();
    void useAuthStore.getState().initialize();

    const cookieLocale = getClientLocaleCookie();
    const storeState = useUiStore.getState();
    if (cookieLocale !== null) {
      if (storeState.locale !== cookieLocale) {
        storeState.setLocale(cookieLocale);
      }
    } else {
      setClientLocaleCookie(storeState.locale);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <InitialLocaleContext.Provider value={initialLocale}>
      <TelemetryTracker />
      <div data-v7-ready={v7Ready}>{children}</div>
    </InitialLocaleContext.Provider>
  );
}
