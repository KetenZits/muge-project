const INTERNAL_BASE_ORIGIN = "https://muconnect.local";
const FORBIDDEN_CHARS_RE = /[\\\r\n\t\x00-\x1f]/;

/**
 * Strict internal redirect path sanitizer.
 *
 * Prevents open-redirect attacks on `?next=` parameters — including dot-segment
 * normalization bypasses (`/.//evil.com`, `/..//evil.com`, `/%2e%2e//evil.com`) —
 * by validating BOTH before and after WHATWG URL normalization and ensuring the
 * final normalized path remains strictly single-slash same-origin.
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
  if (FORBIDDEN_CHARS_RE.test(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, INTERNAL_BASE_ORIGIN);
    if (
      parsed.origin !== INTERNAL_BASE_ORIGIN ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      FORBIDDEN_CHARS_RE.test(parsed.pathname)
    ) {
      return fallback;
    }

    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;

    // Re-parse the normalized output to guarantee `new URL(normalized, request.url)`
    // can never resolve to an external origin (blocks dot-segment collapses to `//host`).
    const reparsed = new URL(normalized, INTERNAL_BASE_ORIGIN);
    if (
      reparsed.origin !== INTERNAL_BASE_ORIGIN ||
      !reparsed.pathname.startsWith("/") ||
      reparsed.pathname.startsWith("//") ||
      FORBIDDEN_CHARS_RE.test(reparsed.pathname)
    ) {
      return fallback;
    }

    if (
      reparsed.pathname === "/login" ||
      reparsed.pathname.startsWith("/login/") ||
      reparsed.pathname === "/auth/callback" ||
      reparsed.pathname.startsWith("/auth/callback/")
    ) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}
