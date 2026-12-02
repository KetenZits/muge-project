import { getV7Db, isIndexedDbAvailable } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { DEFAULT_LOCALE, getClientLocaleCookie } from "@/lib/locale-cookie";
import type { RecordAuditLogInput } from "@/services/contracts";
import type { AuditClientContext, AuditLogEntry, Locale } from "@/types";
import { generateId } from "./helpers";

function getShortUserAgent(): string {
  if (typeof navigator === "undefined" || !navigator.userAgent) {
    return "Unknown";
  }
  const ua = navigator.userAgent;
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua)
          ? "Safari"
          : "Browser";
  return `${browser} / ${isMobile ? "Mobile" : "Desktop"}`;
}

function getBrowserClientContext(): AuditClientContext | undefined {
  if (typeof window === "undefined") return undefined;
  return {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    userAgentShort: getShortUserAgent(),
  };
}

function getCurrentRoute(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const { pathname, search } = window.location;
  return search ? `${pathname}${search}` : pathname;
}

function getCurrentLocale(): Locale {
  return getClientLocaleCookie() ?? DEFAULT_LOCALE;
}

/**
 * Lightweight, non-throwing local audit log writer shared by all local services
 * and `LocalAdminService.recordLog()`. Never disrupts user flows if storage fails.
 */
export async function writeAuditLog(
  input: RecordAuditLogInput,
): Promise<AuditLogEntry | null> {
  if (!isIndexedDbAvailable()) return null;

  try {
    const db = getV7Db();
    const resolvedActorId =
      input.actorId !== undefined ? input.actorId : getActiveDemoUserId();

    let actorName = input.actorName;
    let actorFaculty = input.actorFaculty;

    if (
      resolvedActorId &&
      resolvedActorId !== "system" &&
      resolvedActorId !== "anonymous" &&
      (!actorName || !actorFaculty)
    ) {
      const actor = await db.users.get(resolvedActorId);
      if (actor) {
        actorName = actorName ?? actor.displayName;
        actorFaculty = actorFaculty ?? actor.faculty;
      }
    }

    const entry: AuditLogEntry = {
      id: generateId("log"),
      timestamp: new Date().toISOString(),
      category: input.category,
      action: input.action,
      severity: input.severity ?? "info",
      actorId: resolvedActorId,
      ...(actorName ? { actorName } : {}),
      ...(actorFaculty ? { actorFaculty } : {}),
      ...(input.targetType ? { targetType: input.targetType } : {}),
      ...(input.targetId ? { targetId: input.targetId } : {}),
      ...(input.targetLabel ? { targetLabel: input.targetLabel } : {}),
      route: input.route ?? getCurrentRoute(),
      locale: input.locale ?? getCurrentLocale(),
      ...(input.metadata ? { metadata: input.metadata } : {}),
      clientContext: {
        ...getBrowserClientContext(),
        ...(input.clientContext ?? {}),
      },
    };

    await db.auditLogs.put(entry);
    return entry;
  } catch {
    // Telemetry must never break or crash primary user flows.
    return null;
  }
}

/** Fire-and-forget wrapper for non-blocking audit instrumentation inside mutations. */
export function recordAuditLogSafe(input: RecordAuditLogInput): void {
  void writeAuditLog(input);
}
