import "server-only";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { isSupabaseMode } from "@/lib/config/data-mode";
import {
  CONSOLE_SECURITY_SETTING_KEY,
  DEFAULT_CONSOLE_PASSCODE,
  DEFAULT_CONSOLE_TIMEOUT_MINUTES,
  MAX_CONSOLE_FAILED_ATTEMPTS,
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
  ConsoleGateStatus,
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
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (normalized === "admin" || normalized === "personnel") {
    return normalized;
  }
  return "user";
}

function normalizeModerationStatus(
  raw: string | null | undefined,
): "active" | "warned" | "suspended" {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (normalized === "warned" || normalized === "suspended") {
    return normalized;
  }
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
  const envDefaultPasscode = process.env.OPS_VAULT_DEFAULT_PASSCODE?.trim() ?? "";
  if (
    process.env.NODE_ENV === "production" &&
    envDefaultPasscode.length < 8
  ) {
    throw new Error(
      "[MU Connect] Missing or weak OPS_VAULT_DEFAULT_PASSCODE in production (minimum 8 characters required; local demo fallback is disabled in production).",
    );
  }
  const defaultPasscode =
    envDefaultPasscode.length >= 8
      ? envDefaultPasscode
      : DEFAULT_CONSOLE_PASSCODE;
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
    const grantHint =
      error.code === "42501"
        ? " Run `supabase/migrations/004_service_role_grants.sql` in Supabase SQL Editor to grant `service_role` table privileges."
        : "";
    throw new Error(
      `Failed to persist server vault security config: ${error.message}.${grantHint}`,
    );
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
    const { error } = await admin.from("audit_logs").insert(row);
    if (error) {
      // Fallback to authenticated server client when `service_role` lacks direct table GRANTs
      const supabase = await createSupabaseServerClient();
      const { error: fallbackError } = await supabase
        .from("audit_logs")
        .insert(row);
      if (fallbackError) {
        console.error(
          "[MU Connect] Failed to write server audit log:",
          error.message,
          fallbackError.message,
        );
      }
    }
  } catch {
    // Non-blocking audit log writer
  }
}

interface RawServerProfileRow {
  id: string;
  username: string;
  display_name: string;
  faculty: string;
  role: string;
  moderation_status: string;
}

/**
 * Resolves the authenticated Supabase JWT user + authoritative live `public.profiles`
 * record (`role`, `moderation_status`).
 *
 * Strategy:
 * 1. Verify caller's JWT via request-scoped `createSupabaseServerClient().auth.getUser()`.
 * 2. Read the caller's live `public.profiles` row using the authenticated server client
 *    (explicitly permitted by RLS policy `profiles_select_authenticated`).
 * 3. Fall back to `getSupabaseAdminClient()` only if the user-scoped read fails or
 *    returns no row, logging permission errors (`42501`) rather than silently swallowing them.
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

  let profileRow: RawServerProfileRow | null = null;

  // Primary lookup: privileged `service_role` client for the already-verified JWT `user.id`.
  // Works reliably even when column-level privileges revoke `role`/`moderation_status`
  // from direct `authenticated` client queries on `public.profiles`.
  let adminErrorMessage: string | null = null;
  try {
    const admin = getSupabaseAdminClient();
    const { data: adminRow, error: adminError } = await admin
      .from("profiles")
      .select("id, username, display_name, faculty, role, moderation_status")
      .eq("id", user.id)
      .maybeSingle<RawServerProfileRow>();

    if (adminRow) {
      profileRow = adminRow;
    } else if (adminError) {
      adminErrorMessage = adminError.message;
    }
  } catch (adminInitErr) {
    adminErrorMessage =
      adminInitErr instanceof Error ? adminInitErr.message : String(adminInitErr);
  }

  // Secondary fallback: request-scoped `get_my_profile` RPC if `service_role` lookup failed
  if (!profileRow) {
    const { data: rpcRow, error: rpcError } = await supabase
      .rpc("get_my_profile")
      .maybeSingle<RawServerProfileRow>();

    if (rpcRow) {
      profileRow = rpcRow;
    } else if (adminErrorMessage || rpcError) {
      console.error(
        "[MU Connect] Could not load public.profiles row in resolveAuthenticatedServerIdentity:",
        {
          userId: user.id,
          adminError: adminErrorMessage,
          rpcError: rpcError?.message ?? null,
        },
      );
    }
  }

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

function toServerProfileIdentity(
  profileRow: RawServerProfileRow,
): ServerProfileIdentity {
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
 *
 * Fast path: when a valid HMAC vault cookie is present, we parallelize `auth.getUser()`
 * with the live `public.profiles` lookup for `payload.userId` (cutting 2 sequential RTTs to 1)
 * while still verifying JWT authenticity, live role, and non-suspended standing authoritatively.
 */
export async function requireOpsSession(options?: {
  requireAdmin?: boolean;
}): Promise<RequireOpsSessionResult> {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) {
    return { ok: false, response: disabled };
  }

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(OPS_VAULT_COOKIE_NAME)?.value;
  const payload = verifyVaultCookie(rawCookie, getVaultCookieSecret());

  let identity: ServerProfileIdentity | null = null;
  let preloadedConfig: ConsoleSecurityConfig | null = null;

  if (payload) {
    const supabase = await createSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    const [authRes, profileRes, configRes] = await Promise.all([
      supabase.auth.getUser(),
      admin
        .from("profiles")
        .select("id, username, display_name, faculty, role, moderation_status")
        .eq("id", payload.userId)
        .maybeSingle<RawServerProfileRow>(),
      ensureServerVaultConfig(),
    ]);

    preloadedConfig = configRes;
    const user = authRes.error ? null : authRes.data.user;
    if (!user) {
      return {
        ok: false,
        response: apiErrorResponse(
          "UNAUTHORIZED",
          "Authentication required to access Operations Console endpoints.",
          401,
        ),
      };
    }

    if (user.id === payload.userId && profileRes.data) {
      identity = toServerProfileIdentity(profileRes.data);
    } else {
      // Cookie belongs to a different account or profile lookup missed: resolve cleanly for live JWT user
      identity = await resolveAuthenticatedServerIdentity();
    }
  } else {
    identity = await resolveAuthenticatedServerIdentity();
  }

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

  const activeConfig = preloadedConfig ?? (await ensureServerVaultConfig());

  if (
    !payload ||
    payload.userId !== identity.id ||
    payload.role !== identity.role ||
    !payload.pwdVer ||
    payload.pwdVer !== activeConfig.passwordUpdatedAt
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

/**
 * Shared authoritative Operations Vault status resolver used by BOTH:
 * - `GET /api/ops/vault/status`
 * - SSR `src/app/wingardiumleviosa/layout.tsx` (eliminating the client auth -> vault waterfall)
 *
 * When a valid HMAC vault cookie is present, parallelizes JWT verification,
 * live `public.profiles` check, and `system_settings` lookup into a single RTT.
 */
export async function resolveServerVaultGateStatus(options?: {
  logDeniedAccess?: boolean;
  route?: string;
}): Promise<{ status: ConsoleGateStatus; shouldClearCookie: boolean }> {
  const nowMs = Date.now();
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(OPS_VAULT_COOKIE_NAME)?.value;
  const payload = verifyVaultCookie(rawCookie, getVaultCookieSecret(), nowMs);

  let identity: ServerProfileIdentity | null = null;
  let preloadedConfig: ConsoleSecurityConfig | null = null;

  if (payload) {
    const supabase = await createSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    const [authRes, profileRes, configRes] = await Promise.all([
      supabase.auth.getUser(),
      admin
        .from("profiles")
        .select("id, username, display_name, faculty, role, moderation_status")
        .eq("id", payload.userId)
        .maybeSingle<RawServerProfileRow>(),
      ensureServerVaultConfig(),
    ]);

    preloadedConfig = configRes;
    const user = authRes.error ? null : authRes.data.user;
    if (user) {
      if (user.id === payload.userId && profileRes.data) {
        identity = toServerProfileIdentity(profileRes.data);
      } else {
        identity = await resolveAuthenticatedServerIdentity();
      }
    }
  } else {
    identity = await resolveAuthenticatedServerIdentity();
  }

  if (!identity) {
    return {
      status: {
        userId: null,
        username: null,
        displayName: null,
        role: "user",
        isAuthorizedRole: false,
        isSuspended: false,
        isUnlocked: false,
        sessionExpiresAt: null,
        sessionTimeoutMinutes: DEFAULT_CONSOLE_TIMEOUT_MINUTES,
        failedAttempts: 0,
        remainingAttempts: 0,
        lockedUntil: null,
        passwordUpdatedAt: "",
      },
      shouldClearCookie: Boolean(rawCookie),
    };
  }

  const isSuspended = identity.moderationStatus === "suspended";
  const isStaff = identity.role === "admin" || identity.role === "personnel";
  const isAuthorizedRole = isStaff && !isSuspended;

  if (!isAuthorizedRole) {
    if (options?.logDeniedAccess) {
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
        route: options.route ?? "/api/ops/vault/status",
        metadata: {
          layer: "server_layer2_role_gate",
          role: identity.role,
          isSuspended,
        },
      });
    }

    return {
      status: {
        userId: identity.id,
        username: identity.username,
        displayName: identity.displayName,
        role: identity.role,
        isAuthorizedRole: false,
        isSuspended,
        isUnlocked: false,
        sessionExpiresAt: null,
        sessionTimeoutMinutes: DEFAULT_CONSOLE_TIMEOUT_MINUTES,
        failedAttempts: 0,
        remainingAttempts: 0,
        lockedUntil: null,
        passwordUpdatedAt: "",
      },
      shouldClearCookie: true,
    };
  }

  const config = preloadedConfig ?? (await ensureServerVaultConfig());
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

  const isUnlocked = Boolean(
    payload &&
      payload.userId === identity.id &&
      payload.role === identity.role &&
      payload.pwdVer &&
      payload.pwdVer === config.passwordUpdatedAt,
  );
  const sessionExpiresAt =
    isUnlocked && payload ? new Date(payload.exp).toISOString() : null;

  return {
    status: {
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
    },
    shouldClearCookie: Boolean(rawCookie && !isUnlocked),
  };
}
