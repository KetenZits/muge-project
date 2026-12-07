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

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        "Invalid JSON request body.",
        400,
      );
    }

    const parsed = createReportSchema.safeParse(rawBody);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Please check the report fields.",
        400,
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
          targetLabel: parsed.data.targetLabel,
          targetOwnerId: parsed.data.targetOwnerId,
          reason: parsed.data.reason,
          details: parsed.data.details,
          priority,
        }),
      )
      .select("*")
      .single<ReportRow>();

    if (error) {
      if (error.code === "23505") {
        return apiErrorResponse(
          "DUPLICATE_REPORT",
          "You have already submitted an open report for this item.",
          409,
        );
      }
      return apiErrorResponse(
        "REPORT_SUBMIT_ERROR",
        error.message || "Could not submit your report.",
        500,
      );
    }

    const report = mapReportRowToDomain(data);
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
    return apiErrorResponse(
      "REPORT_SUBMIT_ERROR",
      error instanceof Error ? error.message : "Could not submit your report.",
      500,
    );
  }
}
