import type { NextRequest } from "next/server";

import { safeServerError } from "@/lib/security/api-guards";
import { queryServerReports } from "@/lib/security/ops-server-queries";
import {
  jsonNoStore,
  requireOpsSession,
} from "@/lib/security/server-vault";
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from "@/lib/validation/report";
import type { ListReportsFilters } from "@/services/contracts";
import type {
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from "@/types";

const STATUS_SET = new Set<string>(["all", ...REPORT_STATUSES]);
const PRIORITY_SET = new Set<string>(["all", ...REPORT_PRIORITIES]);
const TARGET_SET = new Set<string>(["all", ...REPORT_TARGET_TYPES]);
const REASON_SET = new Set<string>(["all", ...REPORT_REASONS]);

export async function GET(request: NextRequest) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const params = request.nextUrl.searchParams;
    const rawStatus = params.get("status");
    const rawPriority = params.get("priority");
    const rawTarget = params.get("targetType");
    const rawReason = params.get("reason");
    const rawLimit = params.get("limit");
    const parsedLimit = rawLimit ? Number(rawLimit) : undefined;

    const filters: ListReportsFilters = {
      status:
        rawStatus && STATUS_SET.has(rawStatus)
          ? (rawStatus as ReportStatus | "all")
          : "all",
      priority:
        rawPriority && PRIORITY_SET.has(rawPriority)
          ? (rawPriority as ReportPriority | "all")
          : "all",
      targetType:
        rawTarget && TARGET_SET.has(rawTarget)
          ? (rawTarget as ReportTargetType | "all")
          : "all",
      reason:
        rawReason && REASON_SET.has(rawReason)
          ? (rawReason as ReportReason | "all")
          : "all",
      q: params.get("q") ?? undefined,
      limit:
        typeof parsedLimit === "number" &&
        Number.isFinite(parsedLimit) &&
        parsedLimit > 0
          ? Math.min(200, Math.floor(parsedLimit))
          : undefined,
    };

    const reports = await queryServerReports(filters);
    return jsonNoStore({
      success: true,
      data: reports,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return safeServerError(
      "OPS_REPORTS_ERROR",
      "Could not load moderation reports.",
      error,
      500,
    );
  }
}
