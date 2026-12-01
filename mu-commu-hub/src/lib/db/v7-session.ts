import type { EntityId } from "@/types";

export const V7_USER_ID_STORAGE_KEY = "mu-connect-v7-user-id";
export const DEFAULT_DEMO_USER_ID: EntityId = "u0";

export function getActiveDemoUserId(): EntityId {
  if (typeof window === "undefined") {
    return DEFAULT_DEMO_USER_ID;
  }
  try {
    const stored = window.localStorage.getItem(V7_USER_ID_STORAGE_KEY);
    return stored && stored.trim().length > 0
      ? stored.trim()
      : DEFAULT_DEMO_USER_ID;
  } catch {
    return DEFAULT_DEMO_USER_ID;
  }
}

export function setActiveDemoUserId(userId: EntityId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(V7_USER_ID_STORAGE_KEY, userId);
  } catch {
    // Ignore storage quota or private-mode restrictions; fallback stays in-memory/default.
  }
}

export function resetActiveDemoUserId(): void {
  setActiveDemoUserId(DEFAULT_DEMO_USER_ID);
}
