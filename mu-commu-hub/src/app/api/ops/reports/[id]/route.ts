import {
  enforceSameOrigin,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import { executeServerModerationAction } from "@/lib/security/ops-server-queries";
import {
  apiErrorResponse,
  jsonNoStore,
  requireOpsSession,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapReportRowToDomain, type ReportRow } from "@/lib/supabase/mappers";
import { updateReportStatusSchema } from "@/lib/validation";

interface ReportRouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: ReportRouteContext) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("reports")
      .select("*")
      .eq("id", id)
      .maybeSingle<ReportRow>();

    if (error) {
      return safeServerError(
        "OPS_REPORT_GET_ERROR",
        "Could not load report details.",
        error,
        500,
      );
    }
    if (!data) {
      return apiErrorResponse("NOT_FOUND", "Report not found.", 404);
    }

    return jsonNoStore({
      success: true,
      data: mapReportRowToDomain(data),
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_REPORT_GET_ERROR",
      "Could not load report details.",
      error,
      500,
    );
  }
}

export async function PATCH(request: Request, context: ReportRouteContext) {
  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const { id } = await context.params;

    const bodyResult = await readBoundedJsonBody(request, 16 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = updateReportStatusSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid report update payload.",
        400,
      );
    }

    const admin = getSupabaseAdminClient();
    const { data: existingRow, error: fetchError } = await admin
      .from("reports")
      .select("*")
      .eq("id", id)
      .maybeSingle<ReportRow>();

    if (fetchError) {
      return safeServerError(
        "OPS_REPORT_UPDATE_ERROR",
        "Could not load report.",
        fetchError,
        500,
      );
    }
    if (!existingRow) {
      return apiErrorResponse("NOT_FOUND", "Report not found.", 404);
    }

    const existing = mapReportRowToDomain(existingRow);
    const resolutionAction =
      parsed.data.resolutionAction ?? existing.resolutionAction ?? "none";

    // Execute moderation action with server-side RBAC hierarchy enforcement first
    if (resolutionAction !== "none") {
      const outcome = await executeServerModerationAction({
        session: guard.session,
        targetType: existing.targetType,
        targetId: existing.targetId,
        targetOwnerId: existing.targetOwnerId,
        action: resolutionAction,
        route: `/api/ops/reports/${id}`,
        reportId: id,
      });

      if (!outcome.ok) {
        return apiErrorResponse(outcome.code, outcome.message, outcome.status);
      }
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRow, error: updateError } = await admin
      .from("reports")
      .update({
        status: parsed.data.status,
        priority: parsed.data.priority ?? existing.priority,
        resolution_action: resolutionAction,
        admin_note:
          parsed.data.adminNote !== undefined
            ? parsed.data.adminNote
            : (existing.adminNote ?? null),
        reviewed_by_id: guard.session.userId,
        reviewed_at: nowIso,
      })
      .eq("id", id)
      .select("*")
      .single<ReportRow>();

    if (updateError) {
      return safeServerError(
        "OPS_REPORT_UPDATE_ERROR",
        "Could not update this report.",
        updateError,
        500,
      );
    }

    const finalReport = mapReportRowToDomain(updatedRow);

    await writeServerAuditLog({
      category: "admin",
      action: "admin.report.update",
      severity: "info",
      actorId: guard.session.userId,
      actorName: guard.session.profile.displayName,
      actorFaculty: guard.session.profile.faculty,
      targetType: "report",
      targetId: finalReport.id,
      targetLabel: `${finalReport.id} -> ${finalReport.status}`,
      route: `/api/ops/reports/${id}`,
      metadata: {
        previousStatus: existing.status,
        newStatus: finalReport.status,
        priority: finalReport.priority,
        resolutionAction: finalReport.resolutionAction ?? "none",
        hasNote: Boolean(finalReport.adminNote),
      },
    });

    if (resolutionAction !== "none") {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.content.moderate",
        severity: resolutionAction === "suspend_user" ? "critical" : "warn",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: finalReport.targetType,
        targetId: finalReport.targetId,
        targetLabel: finalReport.targetLabel,
        route: `/api/ops/reports/${id}`,
        metadata: {
          reportId: finalReport.id,
          action: resolutionAction,
          adminNote: finalReport.adminNote,
        },
      });
    }

    return jsonNoStore({
      success: true,
      data: finalReport,
      meta: { timestamp: nowIso },
    });
  } catch (error) {
    return safeServerError(
      "OPS_REPORT_UPDATE_ERROR",
      "Could not update this report.",
      error,
      500,
    );
  }
}
