import { z } from "zod";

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
  // Strictly Admin-only (rejects `personnel` and `user` with 403 + audit log)
  const guard = await requireOpsSession({ requireAdmin: true });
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

    const parsed = changeRoleBodySchema.safeParse(rawBody);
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
      return apiErrorResponse(
        "ROLE_CHANGE_ERROR",
        fetchError.message || "Could not load target user profile.",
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
      return apiErrorResponse(
        "ROLE_CHANGE_ERROR",
        updateError.message || "Could not update user role.",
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
    return apiErrorResponse(
      "ROLE_CHANGE_ERROR",
      error instanceof Error ? error.message : "Could not update user role.",
      500,
    );
  }
}
