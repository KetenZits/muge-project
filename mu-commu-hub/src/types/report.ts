import type { EntityId, ISODateString } from "./common";

/** Entity types that students can report for moderation review. */
export type ReportTargetType =
  | "user"
  | "event"
  | "community_post"
  | "connect_listing"
  | "conversation"
  | "gallery_item";

/** Standardized bilingual campus safety & moderation reasons. */
export type ReportReason =
  | "spam"
  | "harassment"
  | "inappropriate_content"
  | "misleading_info"
  | "scam_or_commercial"
  | "impersonation"
  | "other";

/** Moderation workflow status lifecycle for a report ticket. */
export type ReportStatus = "open" | "investigating" | "resolved" | "dismissed";

/** Severity/triage priority assigned to a report ticket. */
export type ReportPriority = "low" | "medium" | "high" | "critical";

/** Concrete moderation action executed when resolving a report or moderating content. */
export type ModerationActionType =
  | "none"
  | "warn_user"
  | "suspend_user"
  | "cancel_event"
  | "close_listing"
  | "delete_post"
  | "delete_gallery_item";

/**
 * Normalized user-submitted safety / moderation report record (table: `reports`).
 * Primary key: `id`.
 */
export interface ContentReport {
  id: EntityId;
  reporterId: EntityId;
  targetType: ReportTargetType;
  targetId: EntityId;
  targetLabel: string;
  targetOwnerId?: EntityId;
  reason: ReportReason;
  details: string;
  priority: ReportPriority;
  status: ReportStatus;
  resolutionAction?: ModerationActionType;
  adminNote?: string;
  reviewedById?: EntityId;
  reviewedAt?: ISODateString;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
