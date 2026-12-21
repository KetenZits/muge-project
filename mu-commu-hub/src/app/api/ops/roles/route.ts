import { z } from "zod";

import {
  enforceRateLimit,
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

const changeRoleBodySchema = z.object({
  targetUserId: z
    .string()
    .trim()
    .min(1, "Target user ID is required.")
    .max(120),
  newRole: z.enum(["user", "personnel", "admin"]),
  note: z
    .string()
    .trim()
    .min(5, "Please provide an audit reason of at least 5 characters.")
    .max(500),
});

export async function POST(request: Request) {
  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  // Strictly Admin-only (rejects `personnel` and `user` with 403 + audit log)
  const guard = await requireOpsSession({ requireAdmin: true });
  if (!guard.ok) return guard.response;

  const rateLimitError = enforceRateLimit({
    namespace: "ops_roles_post",
    key: guard.session.userId,
    limit: 20,
    windowMs: 5 * 60 * 1000,
  });
  if (rateLimitError) return rateLimitError;

  try {
    const bodyResult = await readBoundedJsonBody(request, 8 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = changeRoleBodySchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid role change payload.",
        400,
      );
    }

    const { targetUserId, newRole, note } = parsed.data;

    if (targetUserId === guard.session.userId) {
      return apiErrorResponse(
        "SELF_ROLE_CHANGE_FORBIDDEN",
        "You cannot modify your own role while signed in.",
        403,
      );
    }

    const admin = getSupabaseAdminClient();
    const { data: targetRow, error: fetchError } = await admin
      .from("profiles")
      .select("*")
      .eq("id", targetUserId)
      .maybeSingle<ProfileRow>();

    if (fetchError) {
      return safeServerError(
        "ROLE_CHANGE_ERROR",
        "Could not load target user profile.",
        fetchError,
        500,
      );
    }
    if (!targetRow) {
      return apiErrorResponse("NOT_FOUND", "Target user profile not found.", 404);
    }

    const oldRole = targetRow.role;

    // Protect the last remaining active Admin account from demotion
    if (oldRole === "admin" && newRole !== "admin") {
      const { count } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "admin")
        .neq("moderation_status", "suspended")
        .neq("id", targetRow.id);

      if ((count ?? 0) === 0) {
        return apiErrorResponse(
          "LAST_ADMIN_PROTECTED",
          "At least one active Admin must remain on the platform.",
          409,
        );
      }
    }

    const { data: updatedRow, error: updateError } = await admin
      .from("profiles")
      .update({ role: newRole })
      .eq("id", targetUserId)
      .select("*")
      .single<ProfileRow>();

    if (updateError) {
      return safeServerError(
        "ROLE_CHANGE_ERROR",
        "Could not update user role.",
        updateError,
        500,
      );
    }

    const updated = mapProfileRowToUserProfile(updatedRow);

    await writeServerAuditLog({
      category: "admin",
      action: "admin.role.change",
      severity: "critical",
      actorId: guard.session.userId,
      actorName: guard.session.profile.displayName,
      actorFaculty: guard.session.profile.faculty,
      targetType: "user",
      targetId: updated.id,
      targetLabel: `${updated.displayName} (@${updated.username})`,
      route: "/api/ops/roles",
      metadata: {
        oldRole,
        newRole,
        note,
      },
    });

    return jsonNoStore({
      success: true,
      data: updated,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "ROLE_CHANGE_ERROR",
      "Could not update user role.",
      error,
      500,
    );
  }
}
