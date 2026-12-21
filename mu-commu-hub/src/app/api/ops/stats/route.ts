import type { NextRequest } from "next/server";

import { safeServerError } from "@/lib/security/api-guards";
import { computeServerOverviewStats } from "@/lib/security/ops-server-queries";
import {
  jsonNoStore,
  requireOpsSession,
} from "@/lib/security/server-vault";

function parseRangeDays(raw: string | null): 7 | 14 | 30 {
  if (raw === "7") return 7;
  if (raw === "30") return 30;
  return 14;
}

export async function GET(request: NextRequest) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const rangeDays = parseRangeDays(request.nextUrl.searchParams.get("range"));
    const stats = await computeServerOverviewStats(rangeDays);
    return jsonNoStore({
      success: true,
      data: stats,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_STATS_ERROR",
      "Could not compute platform overview statistics.",
      error,
      500,
    );
  }
}
