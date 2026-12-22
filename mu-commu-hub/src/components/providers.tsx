"use client";

import { createContext, useEffect, useSyncExternalStore } from "react";
import { Toaster } from "sonner";
import { TelemetryTracker } from "@/components/telemetry-tracker";
import {
  DEFAULT_LOCALE,
  getClientLocaleCookie,
  setClientLocaleCookie,
} from "@/lib/locale-cookie";
import {
  DEFAULT_THEME,
  applyThemeToDocument,
  getClientThemeCookie,
  resolveThemePreference,
  setClientThemeCookie,
  type ThemePreference,
} from "@/lib/theme-cookie";
import { useAuthStore } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import type { Locale } from "@/types";

/**
 * Carries the SSR-resolved locale (read from the `mu-connect-locale` cookie in
 * `RootLayout`) down to `useTranslation()` so SSR HTML and initial client
 * hydration match 100% with 0ms language flash and 0 React hydration warnings.
 */
export const InitialLocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/**
 * Carries the SSR-resolved theme preference (`mu-connect-theme` cookie) down to
 * `useTheme()` so SSR HTML and initial client hydration stay 100% aligned.
 */
export const InitialThemeContext = createContext<ThemePreference>(DEFAULT_THEME);

function subscribeSystemTheme(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getSystemThemeSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const emptySubscribe = () => () => {};

export interface ClientProvidersProps {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTheme: ThemePreference;
}

/**
 * Root client providers for MU Connect V7.
 * - Provides SSR-resolved `initialLocale` & `initialTheme` contexts.
 * - Initializes IndexedDB (`mu-connect-v7`) & active local demo session once on mount.
 * - Reconciles `mu-connect-locale` and `mu-connect-theme` cookies with Zustand `useUiStore`.
 * - Syncs active bilingual locale (`th` / `en`) and Light/Dark/System theme live to `<html>`
 *   and the themed Sonner `<Toaster />`.
 */
export function ClientProviders({
  children,
  initialLocale,
  initialTheme,
}: ClientProvidersProps) {
  const v7Ready = useAuthStore((s) => s.isInitialized);
  const locale = useUiStore((s) => s.locale);
  const theme = useUiStore((s) => s.theme);
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemTheme,
    getSystemThemeSnapshot,
    () => false,
  );

  useEffect(() => {
    // Only expose the local Dexie/demo diagnostic bridge in non-Supabase local mode;
    // compile-time `process.env.NEXT_PUBLIC_DATA_MODE` check strips `v7-dev-bridge`
    // and `v7-seed` completely from production Supabase client bundles.
    if (process.env.NEXT_PUBLIC_DATA_MODE !== "supabase") {
      void import("@/lib/db/v7-dev-bridge").then((m) =>
        m.registerV7WindowBridge(),
      );
    }
    void useAuthStore.getState().initialize();

    const storeState = useUiStore.getState();

    const cookieLocale = getClientLocaleCookie();
    if (cookieLocale !== null) {
      if (storeState.locale !== cookieLocale) {
        useUiStore.setState({ locale: cookieLocale });
      }
    } else {
      setClientLocaleCookie(storeState.locale);
    }

    const cookieTheme = getClientThemeCookie();
    if (cookieTheme !== null) {
      if (storeState.theme !== cookieTheme) {
        useUiStore.setState({ theme: cookieTheme });
      }
    } else {
      setClientThemeCookie(storeState.theme);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    applyThemeToDocument(theme, systemPrefersDark);
  }, [theme, systemPrefersDark]);

  const effectiveTheme = isHydrated ? theme : initialTheme;
  const resolvedTheme = resolveThemePreference(
    effectiveTheme,
    isHydrated ? systemPrefersDark : false,
  );

  return (
    <InitialLocaleContext.Provider value={initialLocale}>
      <InitialThemeContext.Provider value={initialTheme}>
        <TelemetryTracker />
        <div data-v7-ready={v7Ready}>{children}</div>
        <Toaster position="top-center" richColors theme={resolvedTheme} />
      </InitialThemeContext.Provider>
    </InitialLocaleContext.Provider>
  );
}
