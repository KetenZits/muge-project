import type { Locale } from "@/types";

export const LOCALE_COOKIE_NAME = "mu-connect-locale";
export const DEFAULT_LOCALE: Locale = "th";

const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * Normalizes any raw locale string into a valid bilingual `Locale` (`"th"` | `"en"`).
 */
export function parseLocale(value: string | undefined | null): Locale {
  return value === "en" ? "en" : "th";
}

/**
 * Reads the persisted `mu-connect-locale` cookie in the browser.
 * Returns `null` during SSR or when the cookie has not been set yet.
 */
export function getClientLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  try {
    const entries = document.cookie ? document.cookie.split(";") : [];
    const prefix = `${LOCALE_COOKIE_NAME}=`;
    for (const entry of entries) {
      const trimmed = entry.trim();
      if (trimmed.startsWith(prefix)) {
        const raw = trimmed.slice(prefix.length);
        return parseLocale(decodeURIComponent(raw));
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Persists the active locale into the `mu-connect-locale` cookie so Next.js SSR
 * renders the matching language immediately on Frame 0 with 0ms flash.
 */
export function setClientLocaleCookie(locale: Locale): void {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  } catch {
    // Ignore cookie write errors in restricted browsing contexts
  }
}
