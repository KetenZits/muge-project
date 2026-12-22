import { safeServerError } from "@/lib/security/api-guards";
import {
  apiErrorResponse,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
} from "@/lib/security/server-vault";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapReportRowToDomain, type ReportRow } from "@/lib/supabase/mappers";

type PublicReporterReportRow = Omit<ReportRow, "admin_note" | "reviewed_by_id">;

const REPORTER_SAFE_REPORT_COLUMNS =
  "id, reporter_id, target_type, target_id, target_label, target_owner_id, reason, details, priority, status, resolution_action, reviewed_at, created_at, updated_at";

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
      .select(REPORTER_SAFE_REPORT_COLUMNS)
      .eq("reporter_id", identity.id)
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<PublicReporterReportRow[]>();

    if (error) {
      return safeServerError(
        "REPORTS_LOAD_ERROR",
        "Could not load your submitted reports.",
        error,
        500,
      );
    }

    return jsonNoStore({
      success: true,
      data: (data ?? []).map((row) =>
        mapReportRowToDomain({
          ...row,
          admin_note: null,
          reviewed_by_id: null,
        }),
      ),
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "REPORTS_LOAD_ERROR",
      "Could not load your submitted reports.",
      error,
      500,
    );
  }
}
