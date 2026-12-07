const MAHIDOL_EMAIL_PATTERN = /^[^\s@]+@(?:student\.)?mahidol\.ac\.th$/i;

/**
 * Validate whether an email belongs to Mahidol University domains
 * (`@student.mahidol.ac.th` or `@mahidol.ac.th`).
 */
export function isMahidolEmail(email: string): boolean {
  return MAHIDOL_EMAIL_PATTERN.test(email.trim());
}
