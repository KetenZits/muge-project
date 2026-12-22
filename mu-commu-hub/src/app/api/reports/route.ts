import {
  enforceRateLimit,
  enforceSameOrigin,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import { resolveAuthoritativeReportTarget } from "@/lib/security/ops-server-queries";
import {
  apiErrorResponse,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapReportRowToDomain,
  mapReportToInsertRow,
  type ReportRow,
} from "@/lib/supabase/mappers";
import { createReportSchema } from "@/lib/validation";
import type { ReportPriority, ReportReason } from "@/types";

const REPORTER_SAFE_REPORT_COLUMNS =
  "id, reporter_id, target_type, target_id, target_label, target_owner_id, reason, details, priority, status, resolution_action, reviewed_at, created_at, updated_at";

function deriveInitialPriority(reason: ReportReason): ReportPriority {
  if (reason === "impersonation") return "critical";
  if (reason === "harassment" || reason === "scam_or_commercial") return "high";
  if (reason === "inappropriate_content" || reason === "misleading_info") {
    return "medium";
  }
  return "low";
}

export async function POST(request: Request) {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  try {
    const identity = await resolveAuthenticatedServerIdentity();
    if (!identity) {
      return apiErrorResponse(
        "UNAUTHORIZED",
        "Sign in before submitting a report.",
        401,
      );
    }
    if (identity.moderationStatus === "suspended") {
      return apiErrorResponse(
        "FORBIDDEN",
        "Suspended accounts cannot submit reports.",
        403,
      );
    }

    const rateLimitError = enforceRateLimit({
      namespace: "reports_submit",
      key: identity.id,
      limit: 10,
      windowMs: 10 * 60 * 1000,
      message: "You have submitted too many reports recently. Please wait before trying again.",
    });
    if (rateLimitError) return rateLimitError;

    const bodyResult = await readBoundedJsonBody(request, 16 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = createReportSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Please check the report fields.",
        400,
      );
    }

    const resolvedTarget = await resolveAuthoritativeReportTarget(
      parsed.data.targetType,
      parsed.data.targetId,
      { requesterId: identity.id },
    );
    if (!resolvedTarget.ok) {
      return apiErrorResponse(
        resolvedTarget.code,
        resolvedTarget.message,
        resolvedTarget.status,
      );
    }

    const priority = deriveInitialPriority(parsed.data.reason);
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("reports")
      .insert(
        mapReportToInsertRow({
          reporterId: identity.id,
          targetType: parsed.data.targetType,
          targetId: parsed.data.targetId,
          targetLabel: resolvedTarget.targetLabel,
          targetOwnerId: resolvedTarget.targetOwnerId ?? undefined,
          reason: parsed.data.reason,
          details: parsed.data.details,
          priority,
        }),
      )
      .select(REPORTER_SAFE_REPORT_COLUMNS)
      .single<Omit<ReportRow, "admin_note" | "reviewed_by_id">>();

    if (error) {
      if (error.code === "23505") {
        return apiErrorResponse(
          "DUPLICATE_REPORT",
          "You have already submitted an open report for this item.",
          409,
        );
      }
      return safeServerError(
        "REPORT_SUBMIT_ERROR",
        "Could not submit your report.",
        error,
        500,
      );
    }

    const report = mapReportRowToDomain({
      ...data,
      admin_note: null,
      reviewed_by_id: null,
    });
    const severity =
      parsed.data.reason === "harassment" ||
      parsed.data.reason === "impersonation"
        ? "critical"
        : "warn";

    await writeServerAuditLog({
      category: "report",
      action: "report.submit",
      severity,
      actorId: identity.id,
      actorName: identity.displayName,
      actorFaculty: identity.faculty,
      targetType: "report",
      targetId: report.id,
      targetLabel: report.targetLabel,
      route: "/api/reports",
      metadata: {
        reportedTargetType: report.targetType,
        reportedTargetId: report.targetId,
        reason: report.reason,
        priority: report.priority,
      },
    });

    return jsonNoStore(
      {
        success: true,
        data: report,
        meta: { timestamp: new Date().toISOString() },
      },
      201,
    );
  } catch (error) {
    return safeServerError(
      "REPORT_SUBMIT_ERROR",
      "Could not submit your report.",
      error,
      500,
    );
  }
}
