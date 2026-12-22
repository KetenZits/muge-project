import { z } from "zod";

import {
  clearVaultLockoutCycles,
  enforceRateLimit,
  enforceSameOrigin,
  getClientIp,
  readBoundedJsonBody,
  recordVaultLockoutAndGetSeconds,
  safeServerError,
} from "@/lib/security/api-guards";
import { MAX_CONSOLE_FAILED_ATTEMPTS } from "@/lib/security/console-crypto";
import {
  apiErrorResponse,
  buildVaultCookieOptions,
  ensureServerVaultConfig,
  ensureSupabaseApiEnabled,
  getVaultCookieSecret,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
  saveServerVaultConfig,
  signVaultCookie,
  verifyVaultPasscodeServer,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import type { VerifyConsolePasswordResult } from "@/services/contracts";
import type { ConsoleUnlockSession } from "@/types";

const unlockBodySchema = z.object({
  password: z.string().min(1, "Passcode is required.").max(256),
});

export async function POST(request: Request) {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const clientIp = getClientIp(request);
  const ipRateLimit = enforceRateLimit({
    namespace: "vault_unlock_ip",
    key: clientIp,
    limit: 15,
    windowMs: 5 * 60 * 1000,
    message: "Too many unlock attempts. Please wait before trying again.",
  });
  if (ipRateLimit) return ipRateLimit;

  try {
    const bodyResult = await readBoundedJsonBody(request, 4 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = unlockBodySchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Passcode is required.",
        400,
      );
    }

    const identity = await resolveAuthenticatedServerIdentity();
    if (!identity) {
      return apiErrorResponse(
        "UNAUTHORIZED",
        "Sign in before unlocking the Operations Vault.",
        401,
      );
    }

    const userRateLimit = enforceRateLimit({
      namespace: "vault_unlock_user",
      key: identity.id,
      limit: 12,
      windowMs: 5 * 60 * 1000,
      message: "Too many unlock attempts. Please wait before trying again.",
    });
    if (userRateLimit) return userRateLimit;

    if (
      (identity.role !== "admin" && identity.role !== "personnel") ||
      identity.moderationStatus === "suspended"
    ) {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.access.denied",
        severity: "warn",
        actorId: identity.id,
        actorName: identity.displayName,
        actorFaculty: identity.faculty,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: `Blocked vault unlock attempt (${identity.role}, ${identity.moderationStatus})`,
        route: "/api/ops/vault/unlock",
      });
      return apiErrorResponse(
        "FORBIDDEN",
        "Authorized staff role required to unlock the Operations Vault.",
        403,
      );
    }

    const config = await ensureServerVaultConfig();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const lockMs = config.lockedUntil ? Date.parse(config.lockedUntil) : null;
    if (lockMs !== null && !Number.isNaN(lockMs) && lockMs > nowMs) {
      const result: VerifyConsolePasswordResult = {
        unlocked: false,
        failedAttempts: config.failedAttempts,
        remainingAttempts: 0,
        lockedUntil: config.lockedUntil,
        reason: "locked_out",
      };
      return jsonNoStore({
        success: true,
        data: result,
        meta: { timestamp: nowIso },
      });
    }

    const baseFailedAttempts = config.lockedUntil ? 0 : config.failedAttempts;
    const isValid = verifyVaultPasscodeServer(
      parsed.data.password,
      config.passwordHash,
    );

    if (!isValid) {
      const nextFailed = baseFailedAttempts + 1;
      if (nextFailed >= MAX_CONSOLE_FAILED_ATTEMPTS) {
        const lockoutSeconds = recordVaultLockoutAndGetSeconds(
          `${identity.id}:${clientIp}`,
        );
        const nextLockedUntil = new Date(
          nowMs + lockoutSeconds * 1000,
        ).toISOString();

        await saveServerVaultConfig(
          {
            ...config,
            failedAttempts: nextFailed,
            lockedUntil: nextLockedUntil,
          },
          identity.id,
        );

        await writeServerAuditLog({
          category: "admin",
          action: "admin.gate.lockout",
          severity: "critical",
          actorId: identity.id,
          actorName: identity.displayName,
          actorFaculty: identity.faculty,
          targetType: "system",
          targetId: "console_vault",
          targetLabel: `Operations Vault locked out for ${lockoutSeconds}s`,
          route: "/api/ops/vault/unlock",
          metadata: {
            failedAttempts: nextFailed,
            lockoutSeconds,
            lockedUntil: nextLockedUntil,
          },
        });

        const result: VerifyConsolePasswordResult = {
          unlocked: false,
          failedAttempts: nextFailed,
          remainingAttempts: 0,
          lockedUntil: nextLockedUntil,
          reason: "locked_out",
        };
        return jsonNoStore({
          success: true,
          data: result,
          meta: { timestamp: nowIso },
        });
      }

      const remaining = Math.max(0, MAX_CONSOLE_FAILED_ATTEMPTS - nextFailed);
      await saveServerVaultConfig(
        {
          ...config,
          failedAttempts: nextFailed,
          lockedUntil: null,
        },
        identity.id,
      );

      await writeServerAuditLog({
        category: "admin",
        action: "admin.gate.unlock_failed",
        severity: "warn",
        actorId: identity.id,
        actorName: identity.displayName,
        actorFaculty: identity.faculty,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: `Failed Operations Vault unlock (${nextFailed}/${MAX_CONSOLE_FAILED_ATTEMPTS})`,
        route: "/api/ops/vault/unlock",
        metadata: {
          failedAttempts: nextFailed,
          remainingAttempts: remaining,
        },
      });

      const result: VerifyConsolePasswordResult = {
        unlocked: false,
        failedAttempts: nextFailed,
        remainingAttempts: remaining,
        lockedUntil: null,
        reason: "invalid_password",
      };
      return jsonNoStore({
        success: true,
        data: result,
        meta: { timestamp: nowIso },
      });
    }

    // Verified — reset failure counter & exponential backoff, issue HMAC-SHA256 signed httpOnly cookie
    clearVaultLockoutCycles(`${identity.id}:${clientIp}`);
    await saveServerVaultConfig(
      {
        ...config,
        failedAttempts: 0,
        lockedUntil: null,
      },
      identity.id,
    );

    const maxAgeSeconds = config.sessionTimeoutMinutes * 60;
    const expMs = nowMs + maxAgeSeconds * 1000;
    const expiresAt = new Date(expMs).toISOString();
    const staffRole = identity.role;

    const signedCookie = signVaultCookie(
      {
        userId: identity.id,
        role: staffRole,
        exp: expMs,
        pwdVer: config.passwordUpdatedAt,
      },
      getVaultCookieSecret(),
    );

    const session: ConsoleUnlockSession = {
      userId: identity.id,
      role: staffRole,
      unlockedAt: nowIso,
      expiresAt,
    };

    await writeServerAuditLog({
      category: "admin",
      action: "admin.gate.unlock_success",
      severity: "info",
      actorId: identity.id,
      actorName: identity.displayName,
      actorFaculty: identity.faculty,
      targetType: "system",
      targetId: "console_vault",
      targetLabel: `Operations Vault unlocked (${staffRole})`,
      route: "/api/ops/vault/unlock",
      metadata: {
        role: staffRole,
        sessionTimeoutMinutes: config.sessionTimeoutMinutes,
        expiresAt,
      },
    });

    const result: VerifyConsolePasswordResult = {
      unlocked: true,
      session,
      failedAttempts: 0,
      remainingAttempts: MAX_CONSOLE_FAILED_ATTEMPTS,
      lockedUntil: null,
    };

    const res = jsonNoStore({
      success: true,
      data: result,
      meta: { timestamp: nowIso },
    });
    res.cookies.set({
      ...buildVaultCookieOptions(maxAgeSeconds),
      value: signedCookie,
    });
    return res;
  } catch (error) {
    return safeServerError(
      "VAULT_UNLOCK_ERROR",
      "Could not verify Operations Vault passcode.",
      error,
      500,
    );
  }
}
