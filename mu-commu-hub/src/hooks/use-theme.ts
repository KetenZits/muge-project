"use client";

import { useContext, useSyncExternalStore } from "react";
import { InitialThemeContext } from "@/components/providers";
import {
  resolveThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme-cookie";
import { useUiStore } from "@/stores/ui-store";

const emptySubscribe = () => () => {};

function subscribeSystemColorScheme(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getSystemColorSchemeSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Hydration-safe theme hook backed by `mu-connect-theme` SSR cookie + Zustand `useUiStore`.
 * Guarantees 0ms FOUC and 0 React 19 hydration warnings while staying live with OS changes
 * whenever `theme === "system"`.
 */
export function useTheme(): {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  isHydrated: boolean;
} {
  const initialTheme = useContext(InitialThemeContext);
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemColorScheme,
    getSystemColorSchemeSnapshot,
    () => false,
  );

  const storedTheme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  const theme: ThemePreference = isHydrated ? storedTheme : initialTheme;
  const resolvedTheme: ResolvedTheme = resolveThemePreference(
    theme,
    isHydrated ? systemPrefersDark : false,
  );

  return {
    theme,
    resolvedTheme,
    setTheme,
    toggleTheme,
    isHydrated,
  };
}
