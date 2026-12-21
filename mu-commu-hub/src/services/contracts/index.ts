import type { IAdminService } from "./admin";
import type { IChatService } from "./chat.service";
import type { ICommunityService } from "./community.service";
import type { IConnectService } from "./connect.service";
import type { IEventService } from "./event.service";
import type { IReportService } from "./report";
import type { IUserService } from "./user.service";

export type {
  UserSearchFilters,
  UpdateProfileInput,
  AddGalleryItemInput,
  UpdateGalleryItemInput,
  IUserService,
} from "./user.service";

export type {
  EventListFilters,
  EventParticipantsFilters,
  CreateEventInput,
  UpdateEventInput,
  IEventService,
} from "./event.service";

export type {
  CommunityListFilters,
  CommunityPostListFilters,
  CommunityMemberListFilters,
  ToggleCommunityJoinResult,
  CreateCommunityInput,
  UpdateCommunityInput,
  CreateCommunityPostInput,
  UpdateCommunityPostInput,
  ICommunityService,
} from "./community.service";

export type {
  ConnectListingFilters,
  MyListingsFilters,
  MyRequestsFilters,
  CreateConnectListingInput,
  UpdateConnectListingInput,
  RequestToJoinInput,
  IConnectService,
} from "./connect.service";

export type {
  ConversationListFilters,
  MessageListFilters,
  SendMessageInput,
  MarkConversationReadResult,
  UnreadCountsResult,
  IChatService,
} from "./chat.service";

export type {
  SubmitReportInput,
  ListReportsFilters,
  UpdateReportInput,
  IReportService,
} from "./report";

export type {
  RecordAuditLogInput,
  ListAuditLogsFilters,
  AdminExportKind,
  AdminExportPayload,
  ExportDatasetOptions,
  VerifyConsolePasswordResult,
  UpdateConsoleSecurityInput,
  UpdateConsoleSecurityResult,
  ModerateContentResult,
  ReportTargetPreview,
  AdminModerationUserRow,
  AdminModerationEventRow,
  AdminModerationPostRow,
  AdminModerationListingRow,
  AdminModerationGalleryRow,
  AdminModerationContentSnapshot,
  AdminSidebarCounts,
  IAdminService,
} from "./admin";

/**
 * Unified Service Layer registry consumed by Zustand stores and UI features.
 * - Phase 2 binds this to Dexie/IndexedDB local adapters.
 * - Phase 6 swaps the binding to Supabase/Prisma/REST adapters with zero UI changes.
 */
export interface IServiceRegistry {
  users: IUserService;
  events: IEventService;
  communities: ICommunityService;
  connect: IConnectService;
  chat: IChatService;
  reports: IReportService;
  admin: IAdminService;
}
