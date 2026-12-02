import type {
  ApiResponse,
  ContentReport,
  EntityId,
  ModerationActionType,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from "@/types";

export interface SubmitReportInput {
  targetType: ReportTargetType;
  targetId: EntityId;
  targetLabel: string;
  targetOwnerId?: EntityId;
  reason: ReportReason;
  details: string;
}

export interface ListReportsFilters {
  status?: ReportStatus | "all";
  priority?: ReportPriority | "all";
  targetType?: ReportTargetType | "all";
  reason?: ReportReason | "all";
  q?: string;
  limit?: number;
}

export interface UpdateReportInput {
  status: ReportStatus;
  priority?: ReportPriority;
  resolutionAction?: ModerationActionType;
  adminNote?: string;
}

export interface IReportService {
  /** Submits a new report while preventing duplicate open reports from the same reporter on the same target. */
  submitReport(input: SubmitReportInput): Promise<ApiResponse<ContentReport>>;

  /** Lists reports with moderation filters (newest first). */
  listReports(
    filters?: ListReportsFilters,
  ): Promise<ApiResponse<ContentReport[]>>;

  /** Retrieves a single report by ID (`null` if not found). */
  getReportById(id: EntityId): Promise<ApiResponse<ContentReport | null>>;

  /**
   * Updates report status/priority/note, optionally executes the chosen
   * `ModerationActionType` atomically on the target entity, and records audit logs.
   */
  updateReport(
    id: EntityId,
    input: UpdateReportInput,
  ): Promise<ApiResponse<ContentReport>>;

  /** Returns all reports submitted by the currently active student. */
  getMyReports(): Promise<ApiResponse<ContentReport[]>>;
}
