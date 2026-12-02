import { deleteImageBlob, isBlobDbUri } from "@/lib/db/media-store";
import { getV7Db } from "@/lib/db/v7-db";
import { getActiveDemoUserId } from "@/lib/db/v7-session";
import { ensureSeeded } from "@/lib/seed/v7-seed";
import {
  createReportSchema,
  updateReportStatusSchema,
} from "@/lib/validation";
import type {
  IReportService,
  ListReportsFilters,
  SubmitReportInput,
  UpdateReportInput,
} from "@/services/contracts";
import type {
  ApiResponse,
  ContentReport,
  EntityId,
  ModerationActionType,
  ReportPriority,
  ReportReason,
  ReportTargetType,
} from "@/types";
import { recordAuditLogSafe } from "./audit-writer";
import {
  fail,
  generateId,
  handleServiceError,
  matchesAnyText,
  ok,
  zodFail,
} from "./helpers";
import { getEffectiveUserRole, requireStaffActor } from "./rbac-helper";

function deriveInitialPriority(reason: ReportReason): ReportPriority {
  if (reason === "impersonation") return "critical";
  if (reason === "harassment" || reason === "scam_or_commercial") return "high";
  if (reason === "inappropriate_content" || reason === "misleading_info") {
    return "medium";
  }
  return "low";
}

function mapReportTargetToAuditTarget(
  targetType: ReportTargetType,
):
  | "user"
  | "event"
  | "community_post"
  | "connect_listing"
  | "conversation"
  | "gallery_item" {
  return targetType;
}

export class LocalReportService implements IReportService {
  async submitReport(
    input: SubmitReportInput,
  ): Promise<ApiResponse<ContentReport>> {
    try {
      await ensureSeeded();

      const parsed = createReportSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const reporterId = getActiveDemoUserId();
      const nowIso = new Date().toISOString();

      const existingByReporter = await db.reports
        .where("reporterId")
        .equals(reporterId)
        .toArray();

      const duplicateOpen = existingByReporter.find(
        (rep) =>
          rep.targetType === parsed.data.targetType &&
          rep.targetId === parsed.data.targetId &&
          (rep.status === "open" || rep.status === "investigating"),
      );

      if (duplicateOpen) {
        return fail(
          "DUPLICATE_REPORT",
          "You have already submitted an open report for this item.",
        );
      }

      const priority = deriveInitialPriority(parsed.data.reason);

      const report: ContentReport = {
        id: generateId("rep"),
        reporterId,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        targetLabel: parsed.data.targetLabel,
        ...(parsed.data.targetOwnerId
          ? { targetOwnerId: parsed.data.targetOwnerId }
          : {}),
        reason: parsed.data.reason,
        details: parsed.data.details,
        priority,
        status: "open",
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await db.reports.put(report);

      const severity =
        parsed.data.reason === "harassment" ||
        parsed.data.reason === "impersonation"
          ? "critical"
          : "warn";

      recordAuditLogSafe({
        category: "report",
        action: "report.submit",
        severity,
        actorId: reporterId,
        targetType: "report",
        targetId: report.id,
        targetLabel: report.targetLabel,
        metadata: {
          reportedTargetType: report.targetType,
          reportedTargetId: report.targetId,
          reason: report.reason,
          priority: report.priority,
        },
      });

      return ok(report);
    } catch (error) {
      return handleServiceError(error, "Could not submit your report.");
    }
  }

  async listReports(
    filters?: ListReportsFilters,
  ): Promise<ApiResponse<ContentReport[]>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.reports.list");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      let rows = await db.reports.toArray();

      if (filters?.status && filters.status !== "all") {
        rows = rows.filter((r) => r.status === filters.status);
      }
      if (filters?.priority && filters.priority !== "all") {
        rows = rows.filter((r) => r.priority === filters.priority);
      }
      if (filters?.targetType && filters.targetType !== "all") {
        rows = rows.filter((r) => r.targetType === filters.targetType);
      }
      if (filters?.reason && filters.reason !== "all") {
        rows = rows.filter((r) => r.reason === filters.reason);
      }

      const q = filters?.q?.trim() ?? "";
      if (q) {
        rows = rows.filter((r) =>
          matchesAnyText(
            [
              r.id,
              r.targetId,
              r.targetLabel,
              r.details,
              r.adminNote,
              r.reporterId,
              r.targetOwnerId,
              r.reason,
            ],
            q,
          ),
        );
      }

      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      if (
        typeof filters?.limit === "number" &&
        Number.isFinite(filters.limit) &&
        filters.limit > 0
      ) {
        rows = rows.slice(0, Math.floor(filters.limit));
      }

      return ok(rows);
    } catch (error) {
      return handleServiceError(error, "Could not load moderation reports.");
    }
  }

  async getReportById(
    id: EntityId,
  ): Promise<ApiResponse<ContentReport | null>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.reports.get");
      if (!guard.ok) return guard.response;

      const db = getV7Db();
      const report = (await db.reports.get(id)) ?? null;
      return ok(report);
    } catch (error) {
      return handleServiceError(error, "Could not load report details.");
    }
  }

  async updateReport(
    id: EntityId,
    input: UpdateReportInput,
  ): Promise<ApiResponse<ContentReport>> {
    try {
      await ensureSeeded();
      const guard = await requireStaffActor("admin.report.update");
      if (!guard.ok) return guard.response;

      const parsed = updateReportStatusSchema.safeParse(input);
      if (!parsed.success) {
        return zodFail(parsed.error);
      }

      const db = getV7Db();
      const existingPre = await db.reports.get(id);
      if (!existingPre) {
        return fail("NOT_FOUND", "Report not found.");
      }

      const requestedAction =
        parsed.data.resolutionAction ?? existingPre.resolutionAction ?? "none";
      if (
        requestedAction === "warn_user" ||
        requestedAction === "suspend_user"
      ) {
        const targetUserId =
          existingPre.targetType === "user"
            ? existingPre.targetId
            : existingPre.targetOwnerId;
        if (targetUserId) {
          if (
            targetUserId === guard.actor.id &&
            requestedAction === "suspend_user"
          ) {
            return fail(
              "SELF_MODERATION_FORBIDDEN",
              "You cannot suspend your own account.",
            );
          }
          const targetUser = await db.users.get(targetUserId);
          if (
            guard.role === "personnel" &&
            targetUser &&
            getEffectiveUserRole(targetUser) === "admin"
          ) {
            recordAuditLogSafe({
              category: "admin",
              action: "admin.access.denied",
              severity: "warn",
              actorId: guard.actor.id,
              targetType: "user",
              targetId: targetUser.id,
              targetLabel: `${targetUser.displayName} (@${targetUser.username})`,
              metadata: {
                attemptedAction: requestedAction,
                reportId: id,
                actorRole: guard.role,
                targetRole: "admin",
              },
            });
            return fail(
              "ROLE_HIERARCHY_FORBIDDEN",
              "Personnel cannot warn or suspend an Admin account.",
            );
          }
        }
      }

      const reviewerId = guard.actor.id;
      const nowIso = new Date().toISOString();

      let updatedReport: ContentReport | null = null;
      let previousStatus: string | null = null;
      let appliedAction: ModerationActionType = "none";
      let blobUrlToDelete: string | null = null;

      await db.transaction(
        "rw",
        [
          db.reports,
          db.users,
          db.events,
          db.connectListings,
          db.communityPosts,
          db.galleryItems,
        ],
        async () => {
          const existing = await db.reports.get(id);
          if (!existing) return;

          previousStatus = existing.status;
          const resolutionAction =
            parsed.data.resolutionAction ?? existing.resolutionAction ?? "none";

          // Atomically apply requested moderation action on the target entity
          if (resolutionAction !== "none") {
            appliedAction = resolutionAction;
            if (resolutionAction === "warn_user") {
              const targetUserId =
                existing.targetType === "user"
                  ? existing.targetId
                  : existing.targetOwnerId;
              if (targetUserId) {
                await db.users.update(targetUserId, {
                  moderationStatus: "warned",
                  updatedAt: nowIso,
                });
              }
            } else if (resolutionAction === "suspend_user") {
              const targetUserId =
                existing.targetType === "user"
                  ? existing.targetId
                  : existing.targetOwnerId;
              if (targetUserId) {
                await db.users.update(targetUserId, {
                  moderationStatus: "suspended",
                  updatedAt: nowIso,
                });
              }
            } else if (
              resolutionAction === "cancel_event" &&
              existing.targetType === "event"
            ) {
              await db.events.update(existing.targetId, {
                status: "cancelled",
                updatedAt: nowIso,
              });
            } else if (
              resolutionAction === "close_listing" &&
              existing.targetType === "connect_listing"
            ) {
              await db.connectListings.update(existing.targetId, {
                status: "closed",
                updatedAt: nowIso,
              });
            } else if (
              resolutionAction === "delete_post" &&
              existing.targetType === "community_post"
            ) {
              await db.communityPosts.delete(existing.targetId);
            } else if (
              resolutionAction === "delete_gallery_item" &&
              existing.targetType === "gallery_item"
            ) {
              const galleryItem = await db.galleryItems.get(existing.targetId);
              if (galleryItem) {
                if (isBlobDbUri(galleryItem.imageUrl)) {
                  blobUrlToDelete = galleryItem.imageUrl;
                }
                await db.galleryItems.delete(existing.targetId);
              }
            }
          }

          const next: ContentReport = {
            ...existing,
            status: parsed.data.status,
            priority: parsed.data.priority ?? existing.priority,
            resolutionAction,
            ...(parsed.data.adminNote !== undefined
              ? { adminNote: parsed.data.adminNote }
              : existing.adminNote !== undefined
                ? { adminNote: existing.adminNote }
                : {}),
            reviewedById: reviewerId,
            reviewedAt: nowIso,
            updatedAt: nowIso,
          };

          await db.reports.put(next);
          updatedReport = next;
        },
      );

      if (!updatedReport) {
        return fail("NOT_FOUND", "Report not found.");
      }

      if (blobUrlToDelete) {
        await deleteImageBlob(blobUrlToDelete);
      }

      const finalReport: ContentReport = updatedReport;

      recordAuditLogSafe({
        category: "admin",
        action: "admin.report.update",
        severity: "info",
        actorId: reviewerId,
        targetType: "report",
        targetId: finalReport.id,
        targetLabel: `${finalReport.id} -> ${finalReport.status}`,
        metadata: {
          previousStatus,
          newStatus: finalReport.status,
          priority: finalReport.priority,
          resolutionAction: finalReport.resolutionAction ?? "none",
          hasNote: Boolean(finalReport.adminNote),
        },
      });

      if (appliedAction !== "none") {
        recordAuditLogSafe({
          category: "admin",
          action: "admin.content.moderate",
          severity: appliedAction === "suspend_user" ? "critical" : "warn",
          actorId: reviewerId,
          targetType: mapReportTargetToAuditTarget(finalReport.targetType),
          targetId: finalReport.targetId,
          targetLabel: finalReport.targetLabel,
          metadata: {
            reportId: finalReport.id,
            action: appliedAction,
            adminNote: finalReport.adminNote,
          },
        });
      }

      return ok(finalReport);
    } catch (error) {
      return handleServiceError(error, "Could not update this report.");
    }
  }

  async getMyReports(): Promise<ApiResponse<ContentReport[]>> {
    try {
      await ensureSeeded();
      const db = getV7Db();
      const reporterId = getActiveDemoUserId();
      const rows = await db.reports
        .where("reporterId")
        .equals(reporterId)
        .toArray();
      rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return ok(rows);
    } catch (error) {
      return handleServiceError(error, "Could not load your submitted reports.");
    }
  }
}
