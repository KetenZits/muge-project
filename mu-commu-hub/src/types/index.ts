// ============================================================================
// MU Connect V7 — Normalized Relational Domain Types (Canonical Exports)
// ============================================================================

export type {
  EntityId,
  ISODateString,
  Locale,
  ActivityMode,
  WorkMode,
  PaginationParams,
  PaginatedResult,
  ApiError,
  ApiResponseMeta,
  ApiResponse,
} from "./common";

export type {
  UserRole,
  OpenToOption,
  SocialLinks,
  UserProfile,
  UserFollow,
  FollowCounts,
  FollowListResult,
  GalleryItem,
  GalleryLike,
  GalleryCommentRecord,
  GalleryComment,
  GalleryInteractionSummary,
  GalleryPhotoInteractions,
} from "./user";

export type {
  EventCategory,
  EventStatus,
  EventParticipationStatus,
  CampusEvent,
  EventParticipation,
} from "./event";

export type {
  CommunityCategory,
  CommunityMemberRole,
  Community,
  CommunityMember,
  CommunityPost,
} from "./community";

export type {
  CasualConnectCategory,
  SeriousConnectCategory,
  ConnectCategory,
  ConnectListingStatus,
  ConnectRequestStatus,
  ConnectListing,
  ConnectRequest,
} from "./connect";

export type {
  ConversationType,
  GroupConversationType,
  Conversation,
  Message,
} from "./chat";

export type {
  ReportTargetType,
  ReportReason,
  ReportStatus,
  ReportPriority,
  ModerationActionType,
  ContentReport,
} from "./report";

export type {
  AuditCategory,
  AuditSeverity,
  AuditTargetType,
  AuditClientContext,
  AuditLogEntry,
  KeyCountItem,
  DailyTrendPoint,
  TopCommunityStat,
  TopActiveUserStat,
  AdminOverviewStats,
  ConsoleSecurityConfig,
  ConsoleUnlockSession,
  ConsoleGateStatus,
} from "./admin";

// ============================================================================
// Legacy V6 Compatibility Re-exports (Scheduled for removal in Phases 1–5)
// New V7 code must use the canonical V7 types exported above.
// ============================================================================

export type {
  Role,
  User,
  Profile,
  Interest,
  Skill,
  Follow,
  Event,
  Club,
} from "./legacy-v6";
export type {
  PostCategory,
  Post,
  Comment,
  Draft,
  Bookmark,
  PostImageMetadata,
  PreparedPostImage,
  StoredPostImage,
} from "./post";
export type { TeamRole, TeamRecruitment } from "./team";
export type { Competition } from "./competition";
export type { Notification } from "./notification";
