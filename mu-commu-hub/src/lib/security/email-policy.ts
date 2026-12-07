/**
 * Canonical allowlist of official Mahidol University email domains.
 * Single source of truth used across client & auth-store domain enforcement
 * and mirrored in `supabase/migrations/003_mahidol_email_auth_hook.sql`.
 */
export const MAHIDOL_EMAIL_DOMAINS = [
  "mahidol.ac.th",
  "mahidol.edu",
  "student.mahidol.ac.th",
  "alumni.mahidol.ac.th",
] as const;

export type MahidolEmailDomain = (typeof MAHIDOL_EMAIL_DOMAINS)[number];

const MAHIDOL_EMAIL_DOMAIN_SET: ReadonlySet<string> = new Set(
  MAHIDOL_EMAIL_DOMAINS,
);

const LOCAL_PART_PATTERN = /^[^\s@]+$/;

/**
 * Strictly validates that an email address has a valid basic shape
 * (exactly one `@`, non-empty whitespace-free local part) and whose exact
 * normalized domain matches `MAHIDOL_EMAIL_DOMAINS`.
 *
 * Rejects loose suffix spoofs (e.g. `@fakemahidol.ac.th`, `@sub.mahidol.ac.th`,
 * `@mahidol.ac.th.evil.com`) and non-allowlisted domains (e.g. `@student.mahidol.edu`).
 */
export function isMahidolEmail(email: string): boolean {
  if (typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const parts = normalized.split("@");
  if (parts.length !== 2) return false;

  const [localPart, domain] = parts;
  if (!localPart || !LOCAL_PART_PATTERN.test(localPart)) {
    return false;
  }

  return MAHIDOL_EMAIL_DOMAIN_SET.has(domain);
}
