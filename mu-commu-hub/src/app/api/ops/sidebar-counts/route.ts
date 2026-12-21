import { safeServerError } from "@/lib/security/api-guards";
import { computeServerSidebarCounts } from "@/lib/security/ops-server-queries";
import {
  jsonNoStore,
  requireOpsSession,
} from "@/lib/security/server-vault";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const counts = await computeServerSidebarCounts();
    return jsonNoStore({
      success: true,
      data: counts,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_SIDEBAR_COUNTS_ERROR",
      "Could not load sidebar badge counts.",
      error,
      500,
    );
  }
}
