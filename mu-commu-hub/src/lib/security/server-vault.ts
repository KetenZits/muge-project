import "server-only";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { isSupabaseMode } from "@/lib/config/data-mode";
import {
  CONSOLE_SECURITY_SETTING_KEY,
  DEFAULT_CONSOLE_PASSCODE,
  DEFAULT_CONSOLE_TIMEOUT_MINUTES,
} from "@/lib/security/console-crypto";
import {
  OPS_VAULT_COOKIE_NAME,
  hashVaultPasscodeServer,
  signVaultCookie,
  verifyVaultCookie,
  verifyVaultPasscodeServer,
  type OpsStaffRole,
  type VaultCookiePayload,
} from "@/lib/security/vault-crypto-node";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapAuditLogToInsertRow,
  type SystemSettingRow,
} from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ApiResponse,
  AuditCategory,
  AuditClientContext,
  AuditSeverity,
  AuditTargetType,
  ConsoleSecurityConfig,
  Locale,
  UserRole,
} from "@/types";

export {
  OPS_VAULT_COOKIE_NAME,
  hashVaultPasscodeServer,
  signVaultCookie,
  verifyVaultCookie,
  verifyVaultPasscodeServer,
  type OpsStaffRole,
  type VaultCookiePayload,
};

export interface ServerProfileIdentity {
  id: string;
  username: string;
  displayName: string;
  faculty: string;
  role: UserRole;
  moderationStatus: "active" | "warned" | "suspended";
}

export interface OpsSessionContext {
  userId: string;
  role: OpsStaffRole;
  profile: ServerProfileIdentity;
  cookiePayload: VaultCookiePayload;
}

export type RequireOpsSessionResult =
  | { ok: true; session: OpsSessionContext }
  | { ok: false; response: NextResponse<ApiResponse<never>> };

export function jsonNoStore<T>(
  body: ApiResponse<T>,
  status = 200,
): NextResponse<ApiResponse<T>> {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function apiErrorResponse(
  code: string,
  message: string,
  status: number,
): NextResponse<ApiResponse<never>> {
  return jsonNoStore(
    {
      success: false,
      error: { code, message },
      meta: { timestamp: new Date().toISOString() },
    },
    status,
  );
}

export function ensureSupabaseApiEnabled(): NextResponse<
  ApiResponse<never>
> | null {
  if (!isSupabaseMode()) {
    return apiErrorResponse(
      "SUPABASE_MODE_DISABLED",
      "Server Operations Vault API is only active when NEXT_PUBLIC_DATA_MODE=supabase.",
      404,
    );
  }
  return null;
}

export function getVaultCookieSecret(): string {
  const secret = process.env.OPS_VAULT_COOKIE_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new Error(
      "[MU Connect] Missing or short OPS_VAULT_COOKIE_SECRET (must be at least 32 characters; generate via `openssl rand -hex 32`).",
    );
  }
  return secret;
}

export function buildVaultCookieOptions(maxAgeSeconds: number) {
  return {
    name: OPS_VAULT_COOKIE_NAME,
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  };
}

function normalizeUserRole(raw: string | null | undefined): UserRole {
  if (raw === "admin" || raw === "personnel") return raw;
  return "user";
}

function normalizeModerationStatus(
  raw: string | null | undefined,
): "active" | "warned" | "suspended" {
  if (raw === "warned" || raw === "suspended") return raw;
  return "active";
}

function parseServerVaultConfig(raw: unknown): ConsoleSecurityConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<ConsoleSecurityConfig>;
  if (
    typeof obj.passwordHash !== "string" ||
    !obj.passwordHash.startsWith("scrypt$") ||
    typeof obj.passwordUpdatedAt !== "string" ||
    typeof obj.sessionTimeoutMinutes !== "number" ||
    typeof obj.failedAttempts !== "number"
  ) {
    return null;
  }
  return {
    passwordHash: obj.passwordHash,
    passwordUpdatedAt: obj.passwordUpdatedAt,
    updatedByUserId:
      typeof obj.updatedByUserId === "string" ? obj.updatedByUserId : null,
    sessionTimeoutMinutes:
      obj.sessionTimeoutMinutes > 0
        ? obj.sessionTimeoutMinutes
        : DEFAULT_CONSOLE_TIMEOUT_MINUTES,
    failedAttempts: Math.max(0, Math.floor(obj.failedAttempts)),
    lockedUntil: typeof obj.lockedUntil === "string" ? obj.lockedUntil : null,
  };
}

/**
 * Reads `public.system_settings['console_security']` via `SUPABASE_SERVICE_ROLE_KEY`.
 * If missing, bootstraps it once using `OPS_VAULT_DEFAULT_PASSCODE` hashed with `scrypt`.
 */
export async function ensureServerVaultConfig(): Promise<ConsoleSecurityConfig> {
  const admin = getSupabaseAdminClient();
  const { data: existing } = await admin
    .from("system_settings")
    .select("*")
    .eq("key", CONSOLE_SECURITY_SETTING_KEY)
    .maybeSingle<SystemSettingRow>();

  const parsed = existing ? parseServerVaultConfig(existing.value) : null;
  if (parsed) {
    return parsed;
  }

  const nowIso = new Date().toISOString();
  const defaultPasscode =
    process.env.OPS_VAULT_DEFAULT_PASSCODE?.trim() || DEFAULT_CONSOLE_PASSCODE;
  const initialConfig: ConsoleSecurityConfig = {
    passwordHash: hashVaultPasscodeServer(defaultPasscode),
    passwordUpdatedAt: nowIso,
    updatedByUserId: null,
    sessionTimeoutMinutes: DEFAULT_CONSOLE_TIMEOUT_MINUTES,
    failedAttempts: 0,
    lockedUntil: null,
  };

  await admin.from("system_settings").upsert(
    {
      key: CONSOLE_SECURITY_SETTING_KEY,
      value: initialConfig,
      updated_by_id: null,
    },
    { onConflict: "key", ignoreDuplicates: true },
  );

  // Re-read in case a concurrent bootstrap won the insert
  const { data: reloaded } = await admin
    .from("system_settings")
    .select("*")
    .eq("key", CONSOLE_SECURITY_SETTING_KEY)
    .maybeSingle<SystemSettingRow>();

  return (reloaded ? parseServerVaultConfig(reloaded.value) : null) ?? initialConfig;
}

export async function saveServerVaultConfig(
  config: ConsoleSecurityConfig,
  updatedById: string | null,
): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.from("system_settings").upsert(
    {
      key: CONSOLE_SECURITY_SETTING_KEY,
      value: config,
      updated_by_id: updatedById,
    },
    { onConflict: "key" },
  );

  if (error) {
    throw new Error(`Failed to persist server vault security config: ${error.message}`);
  }
}

export async function writeServerAuditLog(input: {
  category: AuditCategory;
  action: string;
  severity?: AuditSeverity;
  actorId: string | null;
  actorName?: string;
  actorFaculty?: string;
  targetType?: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  route?: string;
  locale?: Locale;
  metadata?: Record<string, unknown>;
  clientContext?: AuditClientContext;
}): Promise<void> {
  try {
    const admin = getSupabaseAdminClient();
    const row = mapAuditLogToInsertRow(input);
    await admin.from("audit_logs").insert(row);
  } catch {
    // Non-blocking audit log writer
  }
}

/**
 * Resolves the authenticated Supabase JWT user + live `public.profiles` record
 * via service-role query (never trusts client-supplied roles).
 */
export async function resolveAuthenticatedServerIdentity(): Promise<ServerProfileIdentity | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const admin = getSupabaseAdminClient();
  const { data: profileRow } = await admin
    .from("profiles")
    .select("id, username, display_name, faculty, role, moderation_status")
    .eq("id", user.id)
    .maybeSingle<{
      id: string;
      username: string;
      display_name: string;
      faculty: string;
      role: string;
      moderation_status: string;
    }>();

  if (!profileRow) {
    return {
      id: user.id,
      username: user.email?.split("@")[0] ?? "user",
      displayName: user.email ?? "User",
      faculty: "",
      role: "user",
      moderationStatus: "active",
    };
  }

  return {
    id: profileRow.id,
    username: profileRow.username,
    displayName: profileRow.display_name,
    faculty: profileRow.faculty ?? "",
    role: normalizeUserRole(profileRow.role),
    moderationStatus: normalizeModerationStatus(profileRow.moderation_status),
  };
}

/**
 * Reusable 3-layer Operations Console server guard for ALL `/api/ops/*` endpoints:
 * 1. Valid Supabase Auth JWT (`supabase.auth.getUser()`).
 * 2. Live PostgreSQL `public.profiles` check (`role IN ('admin','personnel')`, not suspended;
 *    and `role === 'admin'` when `requireAdmin: true`).
 * 3. Valid HMAC-SHA256 signed `mu_ops_vault` httpOnly cookie matching both `userId` and live `role`.
 */
export async function requireOpsSession(options?: {
  requireAdmin?: boolean;
}): Promise<RequireOpsSessionResult> {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) {
    return { ok: false, response: disabled };
  }

  const identity = await resolveAuthenticatedServerIdentity();
  if (!identity) {
    return {
      ok: false,
      response: apiErrorResponse(
        "UNAUTHORIZED",
        "Authentication required to access Operations Console endpoints.",
        401,
      ),
    };
  }

  const isStaff = identity.role === "admin" || identity.role === "personnel";
  if (!isStaff || identity.moderationStatus === "suspended") {
    await writeServerAuditLog({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: identity.id,
      actorName: identity.displayName,
      actorFaculty: identity.faculty,
      targetType: "system",
      targetId: "ops_api",
      targetLabel: `Blocked server ops request (${identity.role}, ${identity.moderationStatus})`,
      metadata: {
        role: identity.role,
        moderationStatus: identity.moderationStatus,
      },
    });
    return {
      ok: false,
      response: apiErrorResponse(
        "FORBIDDEN",
        "Authorized staff role required for Operations Console.",
        403,
      ),
    };
  }

  if (options?.requireAdmin && identity.role !== "admin") {
    await writeServerAuditLog({
      category: "admin",
      action: "admin.access.denied",
      severity: "warn",
      actorId: identity.id,
      actorName: identity.displayName,
      actorFaculty: identity.faculty,
      targetType: "system",
      targetId: "ops_admin_api",
      targetLabel: `Blocked personnel from admin-only endpoint`,
      metadata: { role: identity.role, requireAdmin: true },
    });
    return {
      ok: false,
      response: apiErrorResponse(
        "ADMIN_ONLY",
        "Admin privilege is required for this security operation.",
        403,
      ),
    };
  }

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(OPS_VAULT_COOKIE_NAME)?.value;
  const payload = verifyVaultCookie(rawCookie, getVaultCookieSecret());

  if (
    !payload ||
    payload.userId !== identity.id ||
    payload.role !== identity.role
  ) {
    return {
      ok: false,
      response: apiErrorResponse(
        "VAULT_LOCKED",
        "Operations Vault session is missing, expired, or invalid. Please unlock again.",
        401,
      ),
    };
  }

  return {
    ok: true,
    session: {
      userId: identity.id,
      role: identity.role,
      profile: identity,
      cookiePayload: payload,
    },
  };
}
