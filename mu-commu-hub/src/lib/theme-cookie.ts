export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_COOKIE_NAME = "mu-connect-theme";
export const DEFAULT_THEME: ThemePreference = "light";

const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/** Normalizes any raw theme string into a valid `ThemePreference`. */
export function parseThemePreference(
  value: string | undefined | null,
): ThemePreference {
  if (value === "dark" || value === "system" || value === "light") {
    return value;
  }
  return DEFAULT_THEME;
}

/** Resolves a `ThemePreference` into concrete `"light"` or `"dark"`. */
export function resolveThemePreference(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "dark") return "dark";
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return "light";
}

/** Checks current OS dark preference safely on the client. */
export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Synchronously applies the resolved theme class & dataset attributes to `<html>`.
 * Safe to invoke from store actions and effects.
 */
export function applyThemeToDocument(
  preference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark(),
): ResolvedTheme {
  const resolved = resolveThemePreference(preference, systemPrefersDark);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.toggle("dark", resolved === "dark");
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference;
  }
  return resolved;
}

/**
 * Reads the persisted `mu-connect-theme` cookie in the browser.
 * Returns `null` during SSR or when the cookie has not been written yet.
 */
export function getClientThemeCookie(): ThemePreference | null {
  if (typeof document === "undefined") return null;
  try {
    const entries = document.cookie ? document.cookie.split(";") : [];
    const prefix = `${THEME_COOKIE_NAME}=`;
    for (const entry of entries) {
      const trimmed = entry.trim();
      if (trimmed.startsWith(prefix)) {
        const raw = trimmed.slice(prefix.length);
        return parseThemePreference(decodeURIComponent(raw));
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Persists the active theme preference into the `mu-connect-theme` cookie so Next.js SSR
 * and the pre-paint `<head>` script render Dark Mode on Frame 0 with 0ms white flash.
 */
export function setClientThemeCookie(preference: ThemePreference): void {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${THEME_COOKIE_NAME}=${preference}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
  } catch {
    // Ignore cookie write errors in restricted browsing contexts
  }
}
