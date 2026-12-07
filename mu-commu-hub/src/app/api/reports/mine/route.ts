import {
  apiErrorResponse,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapReportRowToDomain, type ReportRow } from "@/lib/supabase/mappers";

export async function GET() {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  try {
    const identity = await resolveAuthenticatedServerIdentity();
    if (!identity) {
      return apiErrorResponse(
        "UNAUTHORIZED",
        "Sign in to view your submitted reports.",
        401,
      );
    }

    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("reports")
      .select("*")
      .eq("reporter_id", identity.id)
      .order("created_at", { ascending: false })
      .returns<ReportRow[]>();

    if (error) {
      return apiErrorResponse(
        "REPORTS_LOAD_ERROR",
        error.message || "Could not load your submitted reports.",
        500,
      );
    }

    return jsonNoStore({
      success: true,
      data: (data ?? []).map(mapReportRowToDomain),
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return apiErrorResponse(
      "REPORTS_LOAD_ERROR",
      error instanceof Error
        ? error.message
        : "Could not load your submitted reports.",
      500,
    );
  }
}
