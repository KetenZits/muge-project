import { cookies } from "next/headers";

import { MAX_CONSOLE_FAILED_ATTEMPTS } from "@/lib/security/console-crypto";
import {
  OPS_VAULT_COOKIE_NAME,
  apiErrorResponse,
  buildVaultCookieOptions,
  ensureServerVaultConfig,
  ensureSupabaseApiEnabled,
  getVaultCookieSecret,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
  verifyVaultCookie,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import type { ConsoleGateStatus } from "@/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  try {
    const identity = await resolveAuthenticatedServerIdentity();
    const config = await ensureServerVaultConfig();

    if (!identity) {
      const status: ConsoleGateStatus = {
        userId: null,
        username: null,
        displayName: null,
        role: "user",
        isAuthorizedRole: false,
        isSuspended: false,
        isUnlocked: false,
        sessionExpiresAt: null,
        sessionTimeoutMinutes: config.sessionTimeoutMinutes,
        failedAttempts: 0,
        remainingAttempts: 0,
        lockedUntil: null,
        passwordUpdatedAt: config.passwordUpdatedAt,
      };
      return jsonNoStore({
        success: true,
        data: status,
        meta: { timestamp: new Date().toISOString() },
      });
    }

    const isSuspended = identity.moderationStatus === "suspended";
    const isStaff = identity.role === "admin" || identity.role === "personnel";
    const isAuthorizedRole = isStaff && !isSuspended;

    if (!isAuthorizedRole) {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.access.denied",
        severity: "warn",
        actorId: identity.id,
        actorName: identity.displayName,
        actorFaculty: identity.faculty,
        targetType: "route",
        targetId: "/wingardiumleviosa",
        targetLabel: `Blocked /wingardiumleviosa (${identity.role}${isSuspended ? ", suspended" : ""})`,
        route: "/api/ops/vault/status",
        metadata: {
          layer: "server_layer2_role_gate",
          role: identity.role,
          isSuspended,
        },
      });

      const status: ConsoleGateStatus = {
        userId: identity.id,
        username: identity.username,
        displayName: identity.displayName,
        role: identity.role,
        isAuthorizedRole: false,
        isSuspended,
        isUnlocked: false,
        sessionExpiresAt: null,
        sessionTimeoutMinutes: config.sessionTimeoutMinutes,
        failedAttempts: 0,
        remainingAttempts: 0,
        lockedUntil: null,
        passwordUpdatedAt: config.passwordUpdatedAt,
      };
      const res = jsonNoStore({
        success: true,
        data: status,
        meta: { timestamp: new Date().toISOString() },
      });
      res.cookies.set({
        ...buildVaultCookieOptions(0),
        value: "",
      });
      return res;
    }

    const nowMs = Date.now();
    const lockMs = config.lockedUntil ? Date.parse(config.lockedUntil) : null;
    const isLockedOut = Boolean(
      lockMs !== null && !Number.isNaN(lockMs) && lockMs > nowMs,
    );
    const effectiveLockedUntil = isLockedOut ? config.lockedUntil : null;
    const effectiveFailedAttempts =
      !isLockedOut && config.lockedUntil ? 0 : config.failedAttempts;
    const remainingAttempts = isLockedOut
      ? 0
      : Math.max(0, MAX_CONSOLE_FAILED_ATTEMPTS - effectiveFailedAttempts);

    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(OPS_VAULT_COOKIE_NAME)?.value;
    const payload = verifyVaultCookie(rawCookie, getVaultCookieSecret(), nowMs);

    const isUnlocked = Boolean(
      payload &&
        payload.userId === identity.id &&
        payload.role === identity.role,
    );
    const sessionExpiresAt =
      isUnlocked && payload ? new Date(payload.exp).toISOString() : null;

    const status: ConsoleGateStatus = {
      userId: identity.id,
      username: identity.username,
      displayName: identity.displayName,
      role: identity.role,
      isAuthorizedRole: true,
      isSuspended: false,
      isUnlocked,
      sessionExpiresAt,
      sessionTimeoutMinutes: config.sessionTimeoutMinutes,
      failedAttempts: effectiveFailedAttempts,
      remainingAttempts,
      lockedUntil: effectiveLockedUntil,
      passwordUpdatedAt: config.passwordUpdatedAt,
    };

    const res = jsonNoStore({
      success: true,
      data: status,
      meta: { timestamp: new Date().toISOString() },
    });

    if (rawCookie && !isUnlocked) {
      res.cookies.set({
        ...buildVaultCookieOptions(0),
        value: "",
      });
    }

    return res;
  } catch (error) {
    return apiErrorResponse(
      "VAULT_STATUS_ERROR",
      error instanceof Error
        ? error.message
        : "Could not inspect server operations vault status.",
      500,
    );
  }
}
