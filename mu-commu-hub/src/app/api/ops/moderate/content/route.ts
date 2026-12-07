import { z } from "zod";

import { executeServerModerationAction } from "@/lib/security/ops-server-queries";
import {
  apiErrorResponse,
  jsonNoStore,
  requireOpsSession,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import {
  MODERATION_ACTION_TYPES,
  REPORT_TARGET_TYPES,
} from "@/lib/validation/report";
import type { ModerateContentResult } from "@/services/contracts";

const moderateContentBodySchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.string().trim().min(1, "Target ID is required.").max(120),
  action: z.enum(MODERATION_ACTION_TYPES),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(request: Request) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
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

    const parsed = moderateContentBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid content moderation payload.",
        400,
      );
    }

    const { targetType, targetId, action, note } = parsed.data;
    const outcome = await executeServerModerationAction({
      session: guard.session,
      targetType,
      targetId,
      action,
      route: "/api/ops/moderate/content",
    });

    if (!outcome.ok) {
      return apiErrorResponse(outcome.code, outcome.message, outcome.status);
    }

    await writeServerAuditLog({
      category: "admin",
      action: "admin.content.moderate",
      severity: action === "suspend_user" ? "critical" : "warn",
      actorId: guard.session.userId,
      actorName: guard.session.profile.displayName,
      actorFaculty: guard.session.profile.faculty,
      targetType,
      targetId,
      targetLabel: outcome.targetLabel,
      route: "/api/ops/moderate/content",
      metadata: {
        action,
        applied: outcome.applied,
        ...(note ? { note } : {}),
      },
    });

    const result: ModerateContentResult = {
      targetType,
      targetId,
      action,
      applied: outcome.applied,
      summary: outcome.summary,
    };

    return jsonNoStore({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return apiErrorResponse(
      "MODERATION_ERROR",
      error instanceof Error
        ? error.message
        : "Could not moderate target content.",
      500,
    );
  }
}
