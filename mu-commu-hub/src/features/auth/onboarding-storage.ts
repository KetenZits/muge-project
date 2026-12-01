import type { EntityId } from "@/types";

const ONBOARDED_PREFIX = "mu-connect-v7-onboarded:";

export function isUserOnboarded(userId: EntityId): boolean {
  if (typeof window === "undefined" || !userId) return false;
  try {
    return window.localStorage.getItem(`${ONBOARDED_PREFIX}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function markUserOnboarded(userId: EntityId): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(`${ONBOARDED_PREFIX}${userId}`, "1");
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
}
