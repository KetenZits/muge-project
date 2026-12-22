import type { ConsoleUnlockSession } from "@/types";

export const CONSOLE_SESSION_STORAGE_KEY = "mu-connect-v7-ops-session";

/** Reads the ephemeral local console unlock token from `sessionStorage`, or `null` if absent/invalid. */
export function readConsoleUnlockSession(): ConsoleUnlockSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CONSOLE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConsoleUnlockSession>;
    if (
      typeof parsed.userId === "string" &&
      (parsed.role === "admin" || parsed.role === "personnel") &&
      typeof parsed.unlockedAt === "string" &&
      typeof parsed.expiresAt === "string"
    ) {
      return {
        userId: parsed.userId,
        role: parsed.role,
        unlockedAt: parsed.unlockedAt,
        expiresAt: parsed.expiresAt,
      };
    }
    window.sessionStorage.removeItem(CONSOLE_SESSION_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

/** Persists an ephemeral local console unlock session token into `sessionStorage`. */
export function writeConsoleUnlockSession(session: ConsoleUnlockSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      CONSOLE_SESSION_STORAGE_KEY,
      JSON.stringify(session),
    );
  } catch {
    // Ignore storage restriction errors in private browsing modes.
  }
}

/** Clears any ephemeral console unlock session token from `sessionStorage`. */
export function clearConsoleUnlockSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CONSOLE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors.
  }
}
