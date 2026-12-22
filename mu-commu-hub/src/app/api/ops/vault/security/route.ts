import { z } from "zod";

import {
  enforceRateLimit,
  enforceSameOrigin,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import {
  apiErrorResponse,
  buildVaultCookieOptions,
  ensureServerVaultConfig,
  getVaultCookieSecret,
  hashVaultPasscodeServer,
  jsonNoStore,
  requireOpsSession,
  saveServerVaultConfig,
  signVaultCookie,
  verifyVaultPasscodeServer,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import type { UpdateConsoleSecurityResult } from "@/services/contracts";
import type { ConsoleSecurityConfig } from "@/types";

const securityUpdateSchema = z
  .object({
    currentPassword: z.string().max(256).optional(),
    newPassword: z.string().max(256).optional(),
    sessionTimeoutMinutes: z
      .union([z.literal(15), z.literal(30), z.literal(60)])
      .optional(),
  })
  .refine(
    (val) =>
      val.newPassword !== undefined || val.sessionTimeoutMinutes !== undefined,
    { message: "No security changes were supplied." },
  );

export async function PATCH(request: Request) {
  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireOpsSession({ requireAdmin: true });
  if (!guard.ok) return guard.response;

  const rateLimitError = enforceRateLimit({
    namespace: "vault_security_patch",
    key: guard.session.userId,
    limit: 8,
    windowMs: 5 * 60 * 1000,
    message: "Too many security configuration updates. Please wait a few minutes.",
  });
  if (rateLimitError) return rateLimitError;

  try {
    const bodyResult = await readBoundedJsonBody(request, 4 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = securityUpdateSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid security update payload.",
        400,
      );
    }

    const { currentPassword, newPassword, sessionTimeoutMinutes } = parsed.data;
    const config = await ensureServerVaultConfig();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let nextHash = config.passwordHash;
    let nextPasswordUpdatedAt = config.passwordUpdatedAt;
    let passwordRotated = false;

    if (newPassword !== undefined) {
      if (!currentPassword) {
        return apiErrorResponse(
          "INVALID_CURRENT_PASSWORD",
          "Please enter the current console passcode.",
          400,
        );
      }

      const matchesCurrent = verifyVaultPasscodeServer(
        currentPassword,
        config.passwordHash,
      );
      if (!matchesCurrent) {
        return apiErrorResponse(
          "INVALID_CURRENT_PASSWORD",
          "Current console passcode is incorrect.",
          400,
        );
      }

      if (newPassword.length < 8) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          "New console passcode must be at least 8 characters long.",
          400,
        );
      }

      nextHash = hashVaultPasscodeServer(newPassword);
      nextPasswordUpdatedAt = nowIso;
      passwordRotated = true;
    }

    let nextTimeout = config.sessionTimeoutMinutes;
    let timeoutUpdated = false;
    if (
      sessionTimeoutMinutes !== undefined &&
      sessionTimeoutMinutes !== config.sessionTimeoutMinutes
    ) {
      nextTimeout = sessionTimeoutMinutes;
      timeoutUpdated = true;
    }

    const nextConfig: ConsoleSecurityConfig = {
      ...config,
      passwordHash: nextHash,
      passwordUpdatedAt: nextPasswordUpdatedAt,
      updatedByUserId: guard.session.userId,
      sessionTimeoutMinutes: nextTimeout,
      ...(passwordRotated ? { failedAttempts: 0, lockedUntil: null } : {}),
    };

    await saveServerVaultConfig(nextConfig, guard.session.userId);

    if (passwordRotated) {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.security.password_rotate",
        severity: "critical",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: "Rotated Operations Vault passcode",
        route: "/api/ops/vault/security",
        metadata: {
          passwordUpdatedAt: nextPasswordUpdatedAt,
        },
      });
    }

    if (timeoutUpdated) {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.security.config_update",
        severity: "warn",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: `Updated Operations Vault timeout to ${nextTimeout}m`,
        route: "/api/ops/vault/security",
        metadata: {
          previousTimeoutMinutes: config.sessionTimeoutMinutes,
          sessionTimeoutMinutes: nextTimeout,
        },
      });
    }

    // Refresh cookie with updated session expiry & new passcode version token
    // (immediately invalidating all previously issued cookies from other sessions/devices)
    const maxAgeSeconds = nextTimeout * 60;
    const expMs = nowMs + maxAgeSeconds * 1000;
    const refreshedCookie = signVaultCookie(
      {
        userId: guard.session.userId,
        role: guard.session.role,
        exp: expMs,
        pwdVer: nextPasswordUpdatedAt,
      },
      getVaultCookieSecret(),
    );

    const result: UpdateConsoleSecurityResult = {
      passwordRotated,
      sessionTimeoutMinutes: nextTimeout,
      passwordUpdatedAt: nextPasswordUpdatedAt,
    };

    const res = jsonNoStore({
      success: true,
      data: result,
      meta: { timestamp: nowIso },
    });
    res.cookies.set({
      ...buildVaultCookieOptions(maxAgeSeconds),
      value: refreshedCookie,
    });
    return res;
  } catch (error) {
    return safeServerError(
      "VAULT_SECURITY_UPDATE_ERROR",
      "Could not update Operations Vault security settings.",
      error,
      500,
    );
  }
}
