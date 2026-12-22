import type { EntityId, ISODateString, Locale } from "@/types";

const DRAFT_KEY_PREFIX = "mu-connect-v7-chat-drafts:";

function getStorageKey(userId: EntityId): string {
  return `${DRAFT_KEY_PREFIX}${userId}`;
}

export function readChatDrafts(userId: EntityId): Record<EntityId, string> {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<EntityId, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.length > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveChatDraft(
  userId: EntityId,
  conversationId: EntityId,
  text: string,
): Record<EntityId, string> {
  const current = readChatDrafts(userId);
  if (text.length === 0) {
    delete current[conversationId];
  } else {
    current[conversationId] = text;
  }

  if (typeof window !== "undefined" && userId) {
    try {
      window.localStorage.setItem(
        getStorageKey(userId),
        JSON.stringify(current),
      );
    } catch {
      // Ignore storage quota issues in local demo mode
    }
  }
  return current;
}

export function clearChatDraft(
  userId: EntityId,
  conversationId: EntityId,
): Record<EntityId, string> {
  return saveChatDraft(userId, conversationId, "");
}

/**
 * Removes all persisted chat draft entries (`mu-connect-v7-chat-drafts:*`)
 * from `localStorage` on sign-out, account switch, suspension, or demo reset.
 */
export function clearAllChatDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(DRAFT_KEY_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getCalendarDayKey(iso: ISODateString): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatMessageTime(iso: ISODateString, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatConversationTimestamp(
  iso: ISODateString,
  locale: Locale,
  yesterdayLabel: string,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();

  if (isSameCalendarDay(d, now)) {
    return formatMessageTime(iso, locale);
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameCalendarDay(d, yesterday)) {
    return yesterdayLabel;
  }

  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
  }).format(d);
}

export function formatDateDividerLabel(
  iso: ISODateString,
  locale: Locale,
  todayLabel: string,
  yesterdayLabel: string,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();

  if (isSameCalendarDay(d, now)) {
    return todayLabel;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameCalendarDay(d, yesterday)) {
    return yesterdayLabel;
  }

  return new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(d);
}
