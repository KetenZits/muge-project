import { z } from "zod";

import {
  enforceRateLimit,
  enforceSameOrigin,
  readBoundedJsonBody,
  safeServerError,
} from "@/lib/security/api-guards";
import {
  buildRfc4180Csv,
  computeServerOverviewStats,
  queryServerAuditLogs,
  queryServerReports,
} from "@/lib/security/ops-server-queries";
import {
  apiErrorResponse,
  jsonNoStore,
  requireOpsSession,
  writeServerAuditLog,
} from "@/lib/security/server-vault";
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from "@/lib/validation/report";
import type { AdminExportPayload } from "@/services/contracts";

const exportBodySchema = z.object({
  kind: z.enum(["logs", "reports", "stats"]),
  options: z
    .object({
      rangeDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
      logFilters: z
        .object({
          category: z
            .enum([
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
            ])
            .optional(),
          severity: z.enum(["all", "info", "warn", "critical"]).optional(),
          actorId: z.string().optional(),
          q: z.string().optional(),
          from: z.string().optional(),
          to: z.string().optional(),
        })
        .optional(),
      reportFilters: z
        .object({
          status: z.enum(["all", ...REPORT_STATUSES]).optional(),
          priority: z.enum(["all", ...REPORT_PRIORITIES]).optional(),
          targetType: z.enum(["all", ...REPORT_TARGET_TYPES]).optional(),
          reason: z.enum(["all", ...REPORT_REASONS]).optional(),
          q: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireOpsSession();
  if (!guard.ok) return guard.response;

  const rateLimitError = enforceRateLimit({
    namespace: "ops_export_post",
    key: guard.session.userId,
    limit: 10,
    windowMs: 5 * 60 * 1000,
    message: "Too many export requests. Please wait a few minutes.",
  });
  if (rateLimitError) return rateLimitError;

  try {
    const bodyResult = await readBoundedJsonBody(request, 16 * 1024);
    if (!bodyResult.ok) return bodyResult.response;

    const parsed = exportBodySchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid export request payload.",
        400,
      );
    }

    const { kind, options } = parsed.data;
    const exportedAt = new Date().toISOString();
    const stamp = exportedAt.slice(0, 10);

    if (kind === "logs") {
      const { all: logs } = await queryServerAuditLogs(options?.logFilters, {
        unpaginated: true,
      });

      const csv = buildRfc4180Csv(
        [
          "id",
          "timestamp",
          "category",
          "action",
          "severity",
          "actorId",
          "actorName",
          "actorFaculty",
          "targetType",
          "targetId",
          "targetLabel",
          "route",
          "locale",
        ],
        logs.map((l) => [
          l.id,
          l.timestamp,
          l.category,
          l.action,
          l.severity,
          l.actorId ?? "",
          l.actorName ?? "",
          l.actorFaculty ?? "",
          l.targetType ?? "",
          l.targetId ?? "",
          l.targetLabel ?? "",
          l.route ?? "",
          l.locale ?? "",
        ]),
      );

      await writeServerAuditLog({
        category: "admin",
        action: "admin.export",
        severity: "info",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: "system",
        targetId: "export_logs",
        targetLabel: `Exported ${logs.length} audit logs`,
        route: "/api/ops/export",
        metadata: { kind, recordCount: logs.length },
      });

      const payload: AdminExportPayload = {
        kind,
        exportedAt,
        recordCount: logs.length,
        filenameBase: `mu-connect-logs-${stamp}`,
        json: JSON.stringify(logs, null, 2),
        csv,
        data: logs,
      };
      return jsonNoStore({
        success: true,
        data: payload,
        meta: { timestamp: exportedAt },
      });
    }

    if (kind === "reports") {
      const reports = await queryServerReports(options?.reportFilters);

      const csv = buildRfc4180Csv(
        [
          "id",
          "status",
          "priority",
          "targetType",
          "targetId",
          "targetLabel",
          "reason",
          "reporterId",
          "targetOwnerId",
          "resolutionAction",
          "createdAt",
          "updatedAt",
        ],
        reports.map((r) => [
          r.id,
          r.status,
          r.priority,
          r.targetType,
          r.targetId,
          r.targetLabel,
          r.reason,
          r.reporterId,
          r.targetOwnerId ?? "",
          r.resolutionAction ?? "",
          r.createdAt,
          r.updatedAt,
        ]),
      );

      await writeServerAuditLog({
        category: "admin",
        action: "admin.export",
        severity: "info",
        actorId: guard.session.userId,
        actorName: guard.session.profile.displayName,
        actorFaculty: guard.session.profile.faculty,
        targetType: "system",
        targetId: "export_reports",
        targetLabel: `Exported ${reports.length} reports`,
        route: "/api/ops/export",
        metadata: { kind, recordCount: reports.length },
      });

      const payload: AdminExportPayload = {
        kind,
        exportedAt,
        recordCount: reports.length,
        filenameBase: `mu-connect-reports-${stamp}`,
        json: JSON.stringify(reports, null, 2),
        csv,
        data: reports,
      };
      return jsonNoStore({
        success: true,
        data: payload,
        meta: { timestamp: exportedAt },
      });
    }

    const rangeDays = options?.rangeDays ?? 14;
    const s = await computeServerOverviewStats(rangeDays);
    const statsCsvRows: unknown[][] = [
      ["users", "total", s.users.total],
      ["users", "active", s.users.active],
      ["users", "warned", s.users.warned],
      ["users", "suspended", s.users.suspended],
      ["events", "total", s.events.total],
      ["events", "casual", s.events.casual],
      ["events", "serious", s.events.serious],
      ["events", "totalRsvps", s.events.totalRsvps],
      ["events", "avgFillRatePercent", s.events.avgFillRate],
      ["communities", "total", s.communities.total],
      ["communities", "totalMemberships", s.communities.totalMemberships],
      ["communities", "totalPosts", s.communities.totalPosts],
      ["communities", "pinnedPosts", s.communities.pinnedPosts],
      ["connect", "totalListings", s.connect.totalListings],
      ["connect", "casual", s.connect.casual],
      ["connect", "serious", s.connect.serious],
      ["connect", "totalRequests", s.connect.totalRequests],
      ["connect", "acceptedRequests", s.connect.acceptedRequests],
      ["connect", "pendingRequests", s.connect.pendingRequests],
      ["connect", "rejectedRequests", s.connect.rejectedRequests],
      ["connect", "withdrawnRequests", s.connect.withdrawnRequests],
      ["chat", "totalConversations", s.chat.totalConversations],
      ["chat", "totalMessages", s.chat.totalMessages],
      ["chat", "photoMessages", s.chat.photoMessages],
      ["media", "totalGalleryItems", s.media.totalGalleryItems],
      ["media", "totalMediaBlobs", s.media.totalMediaBlobs],
      ["media", "estimatedStorageBytes", s.media.estimatedStorageBytes],
      ["reports", "total", s.reports.total],
      ["reports", "open", s.reports.open],
      ["reports", "investigating", s.reports.investigating],
      ["reports", "resolved", s.reports.resolved],
      ["reports", "dismissed", s.reports.dismissed],
      ["reports", "highOrCriticalOpen", s.reports.highOrCriticalOpen],
      ["logs", "total", s.logs.total],
      ["logs", "last24h", s.logs.last24h],
      ["logs", "last7d", s.logs.last7d],
      ["logs", "localeTh", s.logs.localeSplit.th],
      ["logs", "localeEn", s.logs.localeSplit.en],
      [
        "crossFaculty",
        "eventParticipationRatePercent",
        s.crossFacultyMetrics.crossFacultyEventParticipationRate,
      ],
      [
        "crossFaculty",
        "multiFacultyCommunitiesCount",
        s.crossFacultyMetrics.multiFacultyCommunitiesCount,
      ],
      ...s.dailyTrends.map((d) => [
        "dailyTrend",
        d.date,
        `total=${d.totalActions};views=${d.pageViews};events=${d.eventsCreated};rsvps=${d.rsvps};posts=${d.posts};messages=${d.messages};listings=${d.listings};reports=${d.reports}`,
      ]),
    ];

    const statsCsv = buildRfc4180Csv(
      ["section", "metric", "value"],
      statsCsvRows,
    );

    await writeServerAuditLog({
      category: "admin",
      action: "admin.export",
      severity: "info",
      actorId: guard.session.userId,
      actorName: guard.session.profile.displayName,
      actorFaculty: guard.session.profile.faculty,
      targetType: "system",
      targetId: "export_stats",
      targetLabel: `Exported overview statistics (${rangeDays}d)`,
      route: "/api/ops/export",
      metadata: { kind, rangeDays },
    });

    const payload: AdminExportPayload = {
      kind,
      exportedAt,
      recordCount: statsCsvRows.length,
      filenameBase: `mu-connect-stats-${stamp}`,
      json: JSON.stringify(s, null, 2),
      csv: statsCsv,
      data: s,
    };
    return jsonNoStore({
      success: true,
      data: payload,
      meta: { timestamp: exportedAt },
    });
  } catch (error) {
    return safeServerError(
      "OPS_EXPORT_ERROR",
      "Could not export admin dataset.",
      error,
      500,
    );
  }
}
