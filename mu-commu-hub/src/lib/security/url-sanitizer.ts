import type { SocialLinks } from "@/types";

export type SocialPlatform =
  | "instagram"
  | "line"
  | "github"
  | "linkedin"
  | "portfolio";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const SAFE_HANDLE_RE = /^@?[a-zA-Z0-9._-]{1,80}$/;
const MAX_EXTERNAL_URL_LENGTH = 2048;

/**
 * Strictly validates and normalizes a user-supplied external URL.
 *
 * Allows ONLY `https:` and `http:` protocols. Explicitly rejects `javascript:`,
 * `vbscript:`, `data:`, `blob:`, `file:`, protocol-relative (`//`), control
 * characters, malformed URLs, and embedded credentials (`user:pass@host`).
 */
export function sanitizeExternalUrl(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(CONTROL_CHARS_RE, "").trim();
  if (!cleaned || cleaned.length > MAX_EXTERNAL_URL_LENGTH) return null;
  if (cleaned.startsWith("//")) return null;

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates a social handle (e.g. `@pun.dev`, `punnawat-j`) OR a strict
 * `http://`/`https://` profile URL while blocking every dangerous URI scheme
 * (`javascript:`, `vbscript:`, `data:`, `file:`, `blob:`, etc.).
 */
export function isSafeSocialHandleOrUrl(raw: string): boolean {
  const cleaned = raw.replace(CONTROL_CHARS_RE, "").trim();
  if (!cleaned || cleaned.length > 120) return false;

  if (cleaned.includes(":") || cleaned.startsWith("//")) {
    return sanitizeExternalUrl(cleaned) !== null;
  }
  return SAFE_HANDLE_RE.test(cleaned);
}

/**
 * Sanitizes a `SocialLinks` object on both save and read/render paths so
 * unsafe schemes or malformed links can never persist or execute.
 */
export function sanitizeSocialLinks(
  links: SocialLinks | null | undefined,
): SocialLinks {
  if (!links || typeof links !== "object") return {};
  const out: SocialLinks = {};

  const sanitizeHandleField = (raw: string | undefined): string | undefined => {
    if (typeof raw !== "string") return undefined;
    const cleaned = raw.replace(CONTROL_CHARS_RE, "").trim();
    if (!cleaned) return undefined;
    if (cleaned.includes(":") || cleaned.startsWith("//")) {
      return sanitizeExternalUrl(cleaned) ?? undefined;
    }
    return SAFE_HANDLE_RE.test(cleaned) ? cleaned : undefined;
  };

  const instagram = sanitizeHandleField(links.instagram);
  if (instagram) out.instagram = instagram;

  const line = sanitizeHandleField(links.line);
  if (line) out.line = line;

  const github = sanitizeHandleField(links.github);
  if (github) out.github = github;

  const linkedin = sanitizeExternalUrl(links.linkedin);
  if (linkedin) out.linkedin = linkedin;

  const portfolio = sanitizeExternalUrl(links.portfolio);
  if (portfolio) out.portfolio = portfolio;

  return out;
}

/**
 * Resolves a safe external `href` for a student's social profile chip,
 * returning `null` (rendered as plain non-clickable text) whenever the value
 * is not a valid `http(s)` URL or safe Instagram/GitHub handle.
 */
export function buildSafeSocialHref(
  platform: SocialPlatform,
  raw: string,
): string | null {
  const cleaned = raw.replace(CONTROL_CHARS_RE, "").trim();
  if (!cleaned) return null;

  if (cleaned.includes(":") || cleaned.startsWith("//")) {
    return sanitizeExternalUrl(cleaned);
  }

  if (!SAFE_HANDLE_RE.test(cleaned)) {
    return null;
  }

  const cleanHandle = cleaned.replace(/^@/, "");
  if (!cleanHandle) return null;

  if (platform === "instagram") {
    return sanitizeExternalUrl(
      `https://instagram.com/${encodeURIComponent(cleanHandle)}`,
    );
  }
  if (platform === "github") {
    return sanitizeExternalUrl(
      `https://github.com/${encodeURIComponent(cleanHandle)}`,
    );
  }
  return null;
}
