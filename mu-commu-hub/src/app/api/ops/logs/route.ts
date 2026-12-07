import type { NextRequest } from "next/server";

import { queryServerAuditLogs } from "@/lib/security/ops-server-queries";
import {
  apiErrorResponse,
  jsonNoStore,
  requireOpsSession,
} from "@/lib/security/server-vault";
import type { ListAuditLogsFilters } from "@/services/contracts";
import type { AuditCategory, AuditSeverity } from "@/types";

const VALID_CATEGORIES = new Set<string>([
  "all",
  "auth",
  "navigation",
  "event",
  "community",
  "connect",
  "chat",
  "profile",
  "media",
  "search",
  "report",
  "admin",
  "system",
]);

const VALID_SEVERITIES = new Set<string>(["all", "info", "warn", "critical"]);

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export async function GET(request: NextRequest) {
  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  try {
    const params = request.nextUrl.searchParams;
    const rawCat = params.get("category");
    const rawSev = params.get("severity");
    const actorId = params.get("actorId");
    const q = params.get("q");
    const from = params.get("from");
    const to = params.get("to");

    const filters: ListAuditLogsFilters = {
      category:
        rawCat && VALID_CATEGORIES.has(rawCat)
          ? (rawCat as AuditCategory | "all")
          : "all",
      severity:
        rawSev && VALID_SEVERITIES.has(rawSev)
          ? (rawSev as AuditSeverity | "all")
          : "all",
      actorId: actorId ?? "all",
      q: q ?? undefined,
      from: from ?? undefined,
      to: to ?? undefined,
      page: parsePositiveInt(params.get("page"), 1),
      pageSize: parsePositiveInt(params.get("pageSize"), 25),
    };

    const { paginated } = await queryServerAuditLogs(filters);
    return jsonNoStore({
      success: true,
      data: paginated,
      meta: { timestamp: new Date().toISOString() },
    });
  } catch (error) {
    return apiErrorResponse(
      "OPS_LOGS_ERROR",
      error instanceof Error ? error.message : "Could not load audit logs.",
      500,
    );
  }
}
