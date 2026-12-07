/**
 * Strict internal redirect path sanitizer.
 *
 * Prevents open-redirect attacks on `?next=` parameters by allowing ONLY
 * relative single-slash internal paths (never `//evil.com`, `https://...`,
 * backslashes, control characters, or recursive `/login` / `/auth/callback` loops).
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/home",
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  if (/[\\\r\n\t\x00-\x1f]/.test(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://muconnect.local");
    if (parsed.origin !== "https://muconnect.local") {
      return fallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (
      parsed.pathname === "/login" ||
      parsed.pathname.startsWith("/login/") ||
      parsed.pathname === "/auth/callback" ||
      parsed.pathname.startsWith("/auth/callback/")
    ) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}
