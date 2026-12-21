import { z } from "zod";

import {
  enforceSameOrigin,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import {
  apiErrorResponse,
  jsonNoStore,
  requireOpsSession,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  mapProfileRowToUserProfile,
  type ProfileRow,
} from "@/lib/supabase/mappers";

const moderateUserBodySchema = z.object({
  userId: z.string().trim().min(1, "Target userId is required.").max(120),
  status: z.enum(["active", "warned", "suspended"]),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(request: Request) {
  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const bodyResult = await readBoundedJsonBody(request, 8 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = moderateUserBodySchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid moderation payload.",
        400,
      );
    }

    const { userId, status, note } = parsed.data;
    const admin = getSupabaseAdminClient();

    const { data: existingRow, error: fetchError } = await admin
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle<ProfileRow>();

    if (fetchError) {
      return safeServerError(
        "MODERATION_ERROR",
        "Could not load target student profile.",
        fetchError,
        500,
      );
    }
    if (!existingRow) {
      return apiErrorResponse("NOT_FOUND", "Student profile not found.", 404);
    }

    // Nobody can warn or suspend their own account
    if (userId === guard.session.userId && status !== "active") {
      return apiErrorResponse(
        "SELF_MODERATION_FORBIDDEN",
        "You cannot warn or suspend your own account.",
        403,
      );
    }

    // Role hierarchy: personnel cannot warn/suspend/moderate an admin account
    if (guard.session.role === "personnel" && existingRow.role === "admin") {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.access.denied",
        severity: "warn",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: "user",
        targetId: existingRow.id,
        targetLabel: `${existingRow.display_name} (@${existingRow.username})`,
        route: "/api/ops/moderate/user",
        metadata: {
          attemptedAction: `moderate_user:${status}`,
          actorRole: guard.session.role,
          targetRole: "admin",
        },
      });
      return apiErrorResponse(
        "ROLE_HIERARCHY_FORBIDDEN",
        "Personnel cannot moderate an Admin account.",
        403,
      );
    }

    const previousStatus = existingRow.moderation_status || "active";
    const { data: updatedRow, error: updateError } = await admin
      .from("profiles")
      .update({ moderation_status: status })
      .eq("id", userId)
      .select("*")
      .single<ProfileRow>();

    if (updateError) {
      return safeServerError(
        "MODERATION_ERROR",
        "Could not update user moderation status.",
        updateError,
        500,
      );
    }

    const updated = mapProfileRowToUserProfile(updatedRow);

    await writeServerAuditLog({
      category: "admin",
      action: "admin.content.moderate",
      severity: status === "suspended" ? "critical" : "warn",
      actorId: guard.session.userId,
      actorName: guard.session.profile.displayName,
      actorFaculty: guard.session.profile.faculty,
      targetType: "user",
      targetId: userId,
      targetLabel: `${updated.displayName} (@${updated.username})`,
      route: "/api/ops/moderate/user",
      metadata: {
        action:
          status === "suspended"
            ? "suspend_user"
            : status === "warned"
              ? "warn_user"
              : "restore_user",
        previousStatus,
        newStatus: status,
        ...(note ? { note } : {}),
      },
    });

    return jsonNoStore({
      success: true,
      data: updated,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "MODERATION_ERROR",
      "Could not update user moderation status.",
      error,
      500,
    );
  }
}
