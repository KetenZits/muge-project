import type { IChatService } from "./chat.service";
import type { ICommunityService } from "./community.service";
import type { IConnectService } from "./connect.service";
import type { IEventService } from "./event.service";
import type { IUserService } from "./user.service";

export type {
  UserSearchFilters,
  UpdateProfileInput,
  AddGalleryItemInput,
  IUserService,
} from "./user.service";

export type {
  EventListFilters,
  EventParticipantsFilters,
  CreateEventInput,
  IEventService,
} from "./event.service";

export type {
  CommunityListFilters,
  CommunityPostListFilters,
  CommunityMemberListFilters,
  ToggleCommunityJoinResult,
  CreateCommunityPostInput,
  ICommunityService,
} from "./community.service";

export type {
  ConnectListingFilters,
  MyListingsFilters,
  MyRequestsFilters,
  CreateConnectListingInput,
  RequestToJoinInput,
  IConnectService,
} from "./connect.service";

export type {
  ConversationListFilters,
  MessageListFilters,
  SendMessageInput,
  MarkConversationReadResult,
  IChatService,
} from "./chat.service";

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
}
