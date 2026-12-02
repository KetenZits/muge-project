import type { EntityId, ISODateString, Locale } from "./common";
import type { ReportPriority, ReportReason, ReportTargetType } from "./report";
import type { UserRole } from "./user";

/** Canonical audit event categories covering every domain in MU Connect V7. */
export type AuditCategory =
  | "auth"
  | "navigation"
  | "event"
  | "community"
  | "connect"
  | "chat"
  | "profile"
  | "media"
  | "search"
  | "report"
  | "admin"
  | "system";

/** Audit event severity tier for filtering & anomaly triage. */
export type AuditSeverity = "info" | "warn" | "critical";

/** Entity kind referenced by an audit log entry. */
export type AuditTargetType =
  | "user"
  | "event"
  | "community"
  | "community_post"
  | "connect_listing"
  | "connect_request"
  | "conversation"
  | "message"
  | "gallery_item"
  | "report"
  | "route"
  | "system";

/** Lightweight anonymized client viewport & runtime summary attached to logs. */
export interface AuditClientContext {
  viewport?: string;
  userAgentShort?: string;
}

/**
 * Immutable platform telemetry & audit log entry (table: `auditLogs`).
 * Primary key: `id`. Indexed by `timestamp`, `category`, `action`, `severity`, `actorId`, `targetType`, `targetId`.
 */
export interface AuditLogEntry {
  id: EntityId;
  timestamp: ISODateString;
  category: AuditCategory;
  /** Structured dot-notation action (e.g. `event.create`, `event.rsvp.join`, `report.submit`). */
  action: string;
  severity: AuditSeverity;
  /** Student `UserProfile.id`, or `"anonymous"` / `"system"`, or `null`. */
  actorId: string | null;
  actorName?: string;
  actorFaculty?: string;
  targetType?: AuditTargetType;
  targetId?: string;
  /** Human-readable title or snippet for rapid admin scanning. */
  targetLabel?: string;
  /** Current pathname + query string when the action occurred. */
  route?: string;
  locale?: Locale;
  /** Structured non-PII payload/diff (search query, media size, status transitions, error codes). */
  metadata?: Record<string, unknown>;
  clientContext?: AuditClientContext;
}

export interface KeyCountItem {
  key: string;
  count: number;
}

export interface DailyTrendPoint {
  /** YYYY-MM-DD in local/UTC calendar format. */
  date: string;
  pageViews: number;
  eventsCreated: number;
  rsvps: number;
  posts: number;
  messages: number;
  listings: number;
  reports: number;
  totalActions: number;
}

export interface TopCommunityStat {
  id: EntityId;
  slug: string;
  name: string;
  category: string;
  memberCount: number;
  postCount: number;
  facultyCount: number;
}

export interface TopActiveUserStat {
  id: EntityId;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  faculty: string;
  year: number;
  actionCount: number;
  moderationStatus: "active" | "warned" | "suspended";
}

/**
 * Comprehensive live platform statistics snapshot aggregated across all 15 tables
 * for the secret direct-link Admin Dashboard (`/wingardiumleviosa`).
 */
export interface AdminOverviewStats {
  generatedAt: ISODateString;
  rangeDays: 7 | 14 | 30;
  users: {
    total: number;
    active: number;
    warned: number;
    suspended: number;
    roleBreakdown: {
      admin: number;
      personnel: number;
      user: number;
    };
    byFaculty: KeyCountItem[];
    byYear: KeyCountItem[];
  };
  events: {
    total: number;
    casual: number;
    serious: number;
    upcoming: number;
    ongoing: number;
    ended: number;
    cancelled: number;
    totalRsvps: number;
    avgFillRate: number;
    byCategory: KeyCountItem[];
  };
  communities: {
    total: number;
    totalMemberships: number;
    totalPosts: number;
    pinnedPosts: number;
    byCategory: KeyCountItem[];
  };
  connect: {
    totalListings: number;
    casual: number;
    serious: number;
    open: number;
    full: number;
    closed: number;
    totalRequests: number;
    acceptedRequests: number;
    pendingRequests: number;
    rejectedRequests: number;
    withdrawnRequests: number;
  };
  chat: {
    totalConversations: number;
    directConversations: number;
    eventGroupConversations: number;
    teamGroupConversations: number;
    totalMessages: number;
    photoMessages: number;
  };
  media: {
    totalGalleryItems: number;
    totalMediaBlobs: number;
    estimatedStorageBytes: number;
  };
  reports: {
    total: number;
    open: number;
    investigating: number;
    resolved: number;
    dismissed: number;
    highOrCriticalOpen: number;
    byReason: Record<ReportReason, number>;
    byTargetType: Record<ReportTargetType, number>;
    byPriority: Record<ReportPriority, number>;
  };
  logs: {
    total: number;
    last24h: number;
    last7d: number;
    byCategory: Record<AuditCategory, number>;
    bySeverity: Record<AuditSeverity, number>;
    localeSplit: { th: number; en: number };
    topRoutes: KeyCountItem[];
    topSearchQueries: KeyCountItem[];
  };
  dailyTrends: DailyTrendPoint[];
  topCommunities: TopCommunityStat[];
  topActiveUsers: TopActiveUserStat[];
  crossFacultyMetrics: {
    crossFacultyEventParticipationRate: number;
    crossFacultyEventsCount: number;
    multiFacultyCommunitiesCount: number;
    uniqueFacultiesRepresented: number;
  };
}

/**
 * Stored operations console vault security configuration (`systemSettings['console_security']`).
 * Never stores plaintext passcodes — only SHA-256 hex digest.
 */
export interface ConsoleSecurityConfig {
  passwordHash: string;
  passwordUpdatedAt: ISODateString;
  updatedByUserId: EntityId | null;
  sessionTimeoutMinutes: number;
  failedAttempts: number;
  lockedUntil: ISODateString | null;
}

/** Ephemeral per-tab unlock token persisted in `sessionStorage`. */
export interface ConsoleUnlockSession {
  userId: EntityId;
  role: Extract<UserRole, "admin" | "personnel">;
  unlockedAt: ISODateString;
  expiresAt: ISODateString;
}

/** Evaluated multi-layer gate state for `/wingardiumleviosa`. */
export interface ConsoleGateStatus {
  userId: EntityId | null;
  username: string | null;
  displayName: string | null;
  role: UserRole;
  isAuthorizedRole: boolean;
  isSuspended: boolean;
  isUnlocked: boolean;
  sessionExpiresAt: ISODateString | null;
  sessionTimeoutMinutes: number;
  failedAttempts: number;
  remainingAttempts: number;
  lockedUntil: ISODateString | null;
  passwordUpdatedAt: ISODateString;
}
