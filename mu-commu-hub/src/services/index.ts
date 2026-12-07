import { isSupabaseMode } from "@/lib/config/data-mode";
import type {
  IAdminService,
  IChatService,
  ICommunityService,
  IConnectService,
  IEventService,
  IReportService,
  IServiceRegistry,
  IUserService,
} from "@/services/contracts";
import { LocalAdminService } from "./local/admin-service";
import { LocalChatService } from "./local/chat-service";
import { LocalCommunityService } from "./local/community-service";
import { LocalConnectService } from "./local/connect-service";
import { LocalEventService } from "./local/event-service";
import { LocalReportService } from "./local/report-service";
import { LocalUserService } from "./local/user-service";
import { SupabaseChatService } from "./supabase/chat-service";
import { SupabaseCommunityService } from "./supabase/community-service";
import { SupabaseConnectService } from "./supabase/connect-service";
import { SupabaseEventService } from "./supabase/event-service";
import { SupabaseUserService } from "./supabase/user-service";

/**
 * MU Connect V7 — Single Dual-Mode Service Facade.
 *
 * - Default (`NEXT_PUBLIC_DATA_MODE=local` or unset): binds every contract to
 *   Dexie/IndexedDB (`mu-connect-v7`) with zero Supabase env vars required.
 * - Cloud (`NEXT_PUBLIC_DATA_MODE=supabase`): switches the 5 core student services
 *   (`users`, `events`, `communities`, `connect`, `chat`) to PostgreSQL + RLS + RPCs
 *   with zero UI rewrites. (Operations Vault methods on `adminService` already route
 *   to `/api/ops/vault/*`; Phase 6.4 completes remote Reports & Admin endpoints.)
 */
const useSupabase = isSupabaseMode();

export const userService: IUserService = useSupabase
  ? new SupabaseUserService()
  : new LocalUserService();

export const eventService: IEventService = useSupabase
  ? new SupabaseEventService()
  : new LocalEventService();

export const communityService: ICommunityService = useSupabase
  ? new SupabaseCommunityService()
  : new LocalCommunityService();

export const connectService: IConnectService = useSupabase
  ? new SupabaseConnectService()
  : new LocalConnectService();

export const chatService: IChatService = useSupabase
  ? new SupabaseChatService()
  : new LocalChatService();

export const reportService: IReportService = new LocalReportService();
export const adminService: IAdminService = new LocalAdminService();

export const services: IServiceRegistry = {
  users: userService,
  events: eventService,
  communities: communityService,
  connect: connectService,
  chat: chatService,
  reports: reportService,
  admin: adminService,
};

export type {
  IAdminService,
  IChatService,
  ICommunityService,
  IConnectService,
  IEventService,
  IReportService,
  IServiceRegistry,
  IUserService,
} from "@/services/contracts";
