import type {
  AdminOverviewStats,
  ApiResponse,
  AuditCategory,
  AuditClientContext,
  AuditLogEntry,
  AuditSeverity,
  AuditTargetType,
  CampusEvent,
  CommunityPost,
  ConnectListing,
  ConsoleGateStatus,
  ConsoleUnlockSession,
  ContentReport,
  EntityId,
  GalleryItem,
  ISODateString,
  Locale,
  ModerationActionType,
  PaginatedResult,
  ReportTargetType,
  UserProfile,
  UserRole,
} from "@/types";
import type { ListReportsFilters } from "./report";

export interface RecordAuditLogInput {
  category: AuditCategory;
  action: string;
  severity?: AuditSeverity;
  actorId?: string | null;
  actorName?: string;
  actorFaculty?: string;
  targetType?: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  route?: string;
  locale?: Locale;
  metadata?: Record<string, unknown>;
  clientContext?: AuditClientContext;
}

export interface ListAuditLogsFilters {
  category?: AuditCategory | "all";
  severity?: AuditSeverity | "all";
  actorId?: string | "all";
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export type AdminExportKind = "logs" | "reports" | "stats";

export interface AdminExportPayload {
  kind: AdminExportKind;
  exportedAt: string;
  recordCount: number;
  filenameBase: string;
  json: string;
  csv?: string;
  data: AuditLogEntry[] | ContentReport[] | AdminOverviewStats;
}

export interface ModerateContentResult {
  targetType: ReportTargetType;
  targetId: EntityId;
  action: ModerationActionType;
  applied: boolean;
  summary: string;
}

export interface ReportTargetPreview {
  exists: boolean;
  targetType: ReportTargetType;
  targetId: EntityId;
  title: string;
  subtitle?: string;
  body?: string;
  status?: string;
  imageUrl?: string | null;
  ownerId?: EntityId;
  ownerName?: string;
  ownerUsername?: string;
  ownerFaculty?: string;
  ownerModerationStatus?: "active" | "warned" | "suspended";
  metaPairs: { label: string; value: string }[];
  deepLink?: string;
}

export interface AdminModerationUserRow extends UserProfile {
  openReportsCount: number;
  totalReportsCount: number;
}

export interface AdminModerationEventRow extends CampusEvent {
  hostName: string;
  hostFaculty: string;
  communityName?: string;
}

export interface AdminModerationPostRow extends CommunityPost {
  communityName: string;
  communitySlug: string;
  authorName: string;
  authorUsername: string;
  authorFaculty: string;
}

export interface AdminModerationListingRow extends ConnectListing {
  authorName: string;
  authorUsername: string;
  authorFaculty: string;
}

export interface AdminModerationGalleryRow extends GalleryItem {
  authorName: string;
  authorUsername: string;
  authorFaculty: string;
  isLocalBlob: boolean;
}

export interface AdminModerationContentSnapshot {
  users: AdminModerationUserRow[];
  events: AdminModerationEventRow[];
  posts: AdminModerationPostRow[];
  listings: AdminModerationListingRow[];
  gallery: AdminModerationGalleryRow[];
}

export interface AdminSidebarCounts {
  activeReports: number;
  urgentReports: number;
  logs24h: number;
}

export interface ExportDatasetOptions {
  rangeDays?: 7 | 14 | 30;
  logFilters?: Omit<ListAuditLogsFilters, "page" | "pageSize">;
  reportFilters?: Omit<ListReportsFilters, "limit">;
}

export interface VerifyConsolePasswordResult {
  unlocked: boolean;
  session?: ConsoleUnlockSession;
  failedAttempts: number;
  remainingAttempts: number;
  lockedUntil: ISODateString | null;
  reason?: "invalid_password" | "locked_out";
}

export interface UpdateConsoleSecurityInput {
  currentPassword?: string;
  newPassword?: string;
  sessionTimeoutMinutes?: 15 | 30 | 60;
}

export interface UpdateConsoleSecurityResult {
  passwordRotated: boolean;
  sessionTimeoutMinutes: number;
  passwordUpdatedAt: ISODateString;
}

export interface IAdminService {
  /** Lightweight non-throwing client/service audit log writer. */
  recordLog(input: RecordAuditLogInput): Promise<ApiResponse<AuditLogEntry | null>>;

  /** Evaluates multi-layer RBAC + sessionStorage console vault gate status. */
  getConsoleGateStatus(
    actorId?: EntityId,
  ): Promise<ApiResponse<ConsoleGateStatus>>;

  /** Verifies secondary Operations Vault passcode, enforcing 5-strike 60s lockout. */
  verifyConsolePassword(
    password: string,
  ): Promise<ApiResponse<VerifyConsolePasswordResult>>;

  /** Immediately clears the ephemeral console unlock session and records `admin.gate.lock`. */
  lockConsole(): Promise<ApiResponse<{ locked: true }>>;

  /** Admin-only: updates a user's platform RBAC role with self-change and last-admin protection. */
  changeUserRole(
    targetUserId: EntityId,
    newRole: UserRole,
    note: string,
  ): Promise<ApiResponse<UserProfile>>;

  /** Admin-only: rotates console vault passcode and/or updates auto-lock timeout policy. */
  updateConsoleSecurity(
    input: UpdateConsoleSecurityInput,
  ): Promise<ApiResponse<UpdateConsoleSecurityResult>>;

  /** Lists paginated audit logs with category, severity, actor, text, and date-range filters. */
  listLogs(
    filters?: ListAuditLogsFilters,
  ): Promise<ApiResponse<PaginatedResult<AuditLogEntry>>>;

  /** Computes comprehensive live platform statistics across all tables. */
  getOverviewStats(
    rangeDays?: 7 | 14 | 30,
  ): Promise<ApiResponse<AdminOverviewStats>>;

  /** Lightweight 3-count query for Operations Console sidebar notification badges. */
  getSidebarCounts(): Promise<ApiResponse<AdminSidebarCounts>>;

  /** Admin-only lightweight user directory for Role Management (avoids fetching all content tables). */
  listRoleUsers(): Promise<ApiResponse<AdminModerationUserRow[]>>;

  /** Resolves live target content preview for a moderation report without exposing DB tables to UI. */
  resolveReportTargetPreview(
    targetType: ReportTargetType,
    targetId: EntityId,
  ): Promise<ApiResponse<ReportTargetPreview>>;

  /** Loads joined users, events, community posts, Connect listings, and gallery media for governance. */
  listModerationContent(): Promise<ApiResponse<AdminModerationContentSnapshot>>;

  /** Updates a student's moderation standing (`active` / `warned` / `suspended`) and logs the action. */
  moderateUser(
    userId: EntityId,
    status: "active" | "warned" | "suspended",
    note?: string,
  ): Promise<ApiResponse<UserProfile>>;

  /** Executes a concrete moderation action on a target entity and records an `admin.content.moderate` log. */
  moderateContent(
    targetType: ReportTargetType,
    targetId: EntityId,
    action: ModerationActionType,
    note?: string,
  ): Promise<ApiResponse<ModerateContentResult>>;

  /** Builds a structured JSON/CSV-ready dataset export and records an `admin.export` audit log. */
  exportDataset(
    kind: AdminExportKind,
    options?: ExportDatasetOptions,
  ): Promise<ApiResponse<AdminExportPayload>>;
}
