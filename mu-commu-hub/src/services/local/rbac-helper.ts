import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import type { ApiResponse, EntityId, UserProfile, UserRole } from "@/types";
import { recordAuditLogSafe } from "./audit-writer";
import { fail } from "./helpers";

export type StaffRole = Extract<UserRole, "admin" | "personnel">;

/** Resolves a profile's effective platform RBAC role (defaults to `'user'`). */
export function getEffectiveUserRole(
  user: Pick<UserProfile, "role"> | null | undefined,
): UserRole {
  if (user?.role === "admin" || user?.role === "personnel") {
    return user.role;
  }
  return "user";
}

/** Type guard for staff roles allowed inside `/wingardiumleviosa`. */
export function isStaffRole(role: UserRole): role is StaffRole {
  return role === "admin" || role === "personnel";
}

/** Loads the active (or specified) actor profile from Dexie. */
export async function resolveActorProfile(
  actorId?: EntityId,
): Promise<UserProfile | null> {
  const db = getV7Db();
  const id = actorId ?? getActiveDemoUserId();
  return (await db.users.get(id)) ?? null;
}

export type StaffGuardResult =
  | { ok: true; actor: UserProfile; role: StaffRole }
  | { ok: false; response: ApiResponse<never> };

export type AdminGuardResult =
  | { ok: true; actor: UserProfile }
  | { ok: false; response: ApiResponse<never> };

/**
 * Defense-in-depth Service Layer guard requiring an active (non-suspended)
 * `'admin'` or `'personnel'` operator. Records `admin.access.denied` on rejection.
 */
export async function requireStaffActor(
  attemptedAction: string,
): Promise<StaffGuardResult> {
  const actorId = getActiveDemoUserId();
  const actor = await resolveActorProfile(actorId);
  const role = getEffectiveUserRole(actor);
  const isSuspended = (actor?.moderationStatus ?? "active") === "suspended";

  if (!actor || !isStaffRole(role) || isSuspended) {
    recordAuditLogSafe({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: actor?.id ?? actorId,
      targetType: "system",
      targetId: attemptedAction,
      targetLabel: `Denied ${attemptedAction} (${role}${isSuspended ? ", suspended" : ""})`,
      metadata: {
        attemptedAction,
        requiredRole: "personnel|admin",
        actorRole: role,
        isSuspended,
      },
    });
    return {
      ok: false,
      response: fail(
        "FORBIDDEN",
        isSuspended
          ? "Suspended accounts cannot perform operations console actions."
          : "Staff permission (Admin or Personnel) is required for this action.",
      ),
    };
  }

  return { ok: true, actor, role };
}

/**
 * Strict Admin-only Service Layer guard requiring an active (non-suspended)
 * `'admin'` operator. Records `admin.access.denied` on rejection.
 */
export async function requireAdminActor(
  attemptedAction: string,
): Promise<AdminGuardResult> {
  const actorId = getActiveDemoUserId();
  const actor = await resolveActorProfile(actorId);
  const role = getEffectiveUserRole(actor);
  const isSuspended = (actor?.moderationStatus ?? "active") === "suspended";

  if (!actor || role !== "admin" || isSuspended) {
    recordAuditLogSafe({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: actor?.id ?? actorId,
      targetType: "system",
      targetId: attemptedAction,
      targetLabel: `Admin-only action denied: ${attemptedAction} (${role})`,
      metadata: {
        attemptedAction,
        requiredRole: "admin",
        actorRole: role,
        isSuspended,
      },
    });
    return {
      ok: false,
      response: fail(
        "FORBIDDEN",
        "Admin permission is required for this operation.",
      ),
    };
  }

  return { ok: true, actor };
}
