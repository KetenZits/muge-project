import { z } from "zod";

import {
  enforceRateLimit,
  enforceSameOrigin,
  getClientIp,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import {
  apiErrorResponse,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import type { AuditCategory, AuditSeverity, AuditTargetType, Locale } from "@/types";

const MAX_TELEMETRY_BODY_BYTES = 16 * 1024;
const MAX_TELEMETRY_METADATA_KEYS = 24;

const AUDIT_CATEGORIES = [
  "auth",
  "navigation",
  "event",
  "community",
  "connect",
  "chat",
  "profile",
  "media",
  "search",
  "report",
  "admin",
  "system",
] as const satisfies readonly AuditCategory[];

const AUDIT_SEVERITIES = [
  "info",
  "warn",
  "critical",
] as const satisfies readonly AuditSeverity[];

const AUDIT_TARGET_TYPES = [
  "user",
  "event",
  "community",
  "community_post",
  "connect_listing",
  "connect_request",
  "conversation",
  "message",
  "gallery_item",
  "report",
  "route",
  "system",
] as const satisfies readonly AuditTargetType[];

const LOCALES = ["th", "en"] as const satisfies readonly Locale[];

const PUBLIC_ANONYMOUS_ACTIONS = new Set<string>([
  "navigation.page_view",
  "ui.locale.switch",
  "ui.theme.switch",
  "auth.login",
]);

const telemetryBodySchema = z.object({
  category: z.enum(AUDIT_CATEGORIES),
  action: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9._-]+$/i, "Invalid telemetry action format."),
  severity: z.enum(AUDIT_SEVERITIES).optional(),
  targetType: z.enum(AUDIT_TARGET_TYPES).optional(),
  targetId: z.string().trim().max(160).optional(),
  targetLabel: z.string().trim().max(240).optional(),
  route: z.string().trim().max(320).optional(),
  locale: z.enum(LOCALES).optional(),
  metadata: z
    .record(z.string().max(64), z.unknown())
    .refine(
      (obj) => Object.keys(obj).length <= MAX_TELEMETRY_METADATA_KEYS,
      "Telemetry metadata contains too many keys.",
    )
    .optional(),
  clientContext: z
    .object({
      viewport: z.string().trim().max(40).optional(),
      userAgentShort: z.string().trim().max(160).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const clientIp = getClientIp(request);

  try {
    const bodyResult = await readBoundedJsonBody(
      request,
      MAX_TELEMETRY_BODY_BYTES,
    );
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = telemetryBodySchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid telemetry payload.",
        400,
      );
    }

    const identity = await resolveAuthenticatedServerIdentity();

    const rateLimitError = enforceRateLimit({
      namespace: identity ? "telemetry_auth" : "telemetry_anon",
      key: identity ? identity.id : clientIp,
      limit: identity ? 60 : 20,
      windowMs: 60 * 1000,
      message: "Too many telemetry events submitted.",
    });
    if (rateLimitError) return rateLimitError;
    const isStaff = Boolean(
      identity &&
        (identity.role === "admin" || identity.role === "personnel") &&
        identity.moderationStatus !== "suspended",
    );

    // Block spoofed `admin.*` actions or `admin` category logs from non-staff / anonymous clients
    if (
      (parsed.data.category === "admin" ||
        parsed.data.action.startsWith("admin.")) &&
      !isStaff
    ) {
      return apiErrorResponse(
        "FORBIDDEN",
        "Admin telemetry actions cannot be submitted by non-staff clients.",
        403,
      );
    }

    if (identity && identity.moderationStatus === "suspended") {
      return apiErrorResponse(
        "FORBIDDEN",
        "Suspended accounts cannot submit telemetry events.",
        403,
      );
    }

    // Anonymous visitors may only log lightweight public navigation/theme/locale telemetry
    if (!identity && !PUBLIC_ANONYMOUS_ACTIONS.has(parsed.data.action)) {
      return apiErrorResponse(
        "UNAUTHORIZED",
        "Sign in required to submit authenticated telemetry actions.",
        401,
      );
    }

    // Always derive actor identity strictly from verified server JWT + profiles row
    await writeServerAuditLog({
      category: parsed.data.category,
      action: parsed.data.action,
      severity: parsed.data.severity ?? "info",
      actorId: identity ? identity.id : null,
      actorName: identity ? identity.displayName : undefined,
      actorFaculty: identity ? identity.faculty : undefined,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      targetLabel: parsed.data.targetLabel,
      route: parsed.data.route,
      locale: parsed.data.locale,
      metadata: parsed.data.metadata,
      clientContext: parsed.data.clientContext,
    });

    return jsonNoStore(
      {
        success: true,
        data: { ok: true as const },
        meta: { timestamp: new Date().toISOString() },
      },
      201,
    );
  } catch (error) {
    return safeServerError(
      "TELEMETRY_ERROR",
      "Could not record telemetry log.",
      error,
      500,
    );
  }
}
