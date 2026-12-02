import { z } from "zod";
import type {
  ModerationActionType,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from "@/types";
import { entityIdSchema } from "./shared";

export const REPORT_TARGET_TYPES = [
  "user",
  "event",
  "community_post",
  "connect_listing",
  "conversation",
  "gallery_item",
] as const satisfies readonly ReportTargetType[];

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "inappropriate_content",
  "misleading_info",
  "scam_or_commercial",
  "impersonation",
  "other",
] as const satisfies readonly ReportReason[];

export const REPORT_STATUSES = [
  "open",
  "investigating",
  "resolved",
  "dismissed",
] as const satisfies readonly ReportStatus[];

export const REPORT_PRIORITIES = [
  "low",
  "medium",
  "high",
  "critical",
] as const satisfies readonly ReportPriority[];

export const MODERATION_ACTION_TYPES = [
  "none",
  "warn_user",
  "suspend_user",
  "cancel_event",
  "close_listing",
  "delete_post",
  "delete_gallery_item",
] as const satisfies readonly ModerationActionType[];

export const createReportSchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: entityIdSchema,
  targetLabel: z
    .string()
    .trim()
    .min(1, "Target summary is required")
    .max(200, "Target summary is too long"),
  targetOwnerId: entityIdSchema.optional(),
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .trim()
    .min(10, "Please provide at least 10 characters of context")
    .max(1000, "Report details must be at most 1000 characters"),
});

export const updateReportStatusSchema = z.object({
  status: z.enum(REPORT_STATUSES),
  priority: z.enum(REPORT_PRIORITIES).optional(),
  resolutionAction: z.enum(MODERATION_ACTION_TYPES).optional(),
  adminNote: z
    .string()
    .trim()
    .max(1000, "Admin note must be at most 1000 characters")
    .optional(),
});

export type CreateReportSchemaInput = z.infer<typeof createReportSchema>;
export type UpdateReportStatusSchemaInput = z.infer<
  typeof updateReportStatusSchema
>;
