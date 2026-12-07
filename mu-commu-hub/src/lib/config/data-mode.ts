/**
 * Dual-mode data layer configuration for MU Connect V7.
 *
 * - Defaults to `"local"` (Dexie v3 IndexedDB) whenever `NEXT_PUBLIC_DATA_MODE`
 *   is unset or `"local"`, so offline demos, local builds, and Playwright E2E
 *   suites run without requiring any Supabase environment variables.
 * - Remote Supabase mode activates strictly when `NEXT_PUBLIC_DATA_MODE=supabase`.
 */

export type DataMode = "local" | "supabase";

export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

/**
 * Resolve the active data mode.
 * Always falls back to `"local"` unless explicitly set to `"supabase"`.
 */
export function getDataMode(): DataMode {
  const raw = process.env.NEXT_PUBLIC_DATA_MODE?.trim().toLowerCase();
  return raw === "supabase" ? "supabase" : "local";
}

/** Returns `true` strictly when `NEXT_PUBLIC_DATA_MODE=supabase`. */
export function isSupabaseMode(): boolean {
  return getDataMode() === "supabase";
}

/** Returns `true` when running in default local Dexie v3 mode (`!isSupabaseMode()`). */
export function isLocalMode(): boolean {
  return !isSupabaseMode();
}

/**
 * Returns `true` when real signup should enforce official Mahidol University email domains
 * (`@mahidol.ac.th`, `@mahidol.edu`, `@student.mahidol.ac.th`, `@alumni.mahidol.ac.th`).
 * Defaults to `false`.
 */
export function isMahidolEmailEnforced(): boolean {
  return process.env.NEXT_PUBLIC_ENFORCE_MAHIDOL_EMAIL?.trim().toLowerCase() === "true";
}

/**
 * Validate and return public Supabase environment variables.
 *
 * Throws a clear, actionable error ONLY when `NEXT_PUBLIC_DATA_MODE=supabase`
 * and one or more required public env vars are missing. In `"local"` mode,
 * returns the trimmed values (possibly empty strings) without throwing.
 */
export function assertSupabasePublicEnv(): SupabasePublicEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

  if (!isSupabaseMode()) {
    return { url, anonKey };
  }

  const missing: string[] = [];
  if (!url) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!anonKey) {
    missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }

  if (missing.length > 0) {
    throw new Error(
      `[MU Connect] Supabase mode is enabled (NEXT_PUBLIC_DATA_MODE=supabase), ` +
        `but required public environment variable(s) are missing: ${missing.join(", ")}. ` +
        `Copy mu-commu-hub/.env.example to mu-commu-hub/.env.local and configure your Supabase project credentials, ` +
        `or set NEXT_PUBLIC_DATA_MODE=local for offline Dexie mode.`,
    );
  }

  return { url, anonKey };
}
