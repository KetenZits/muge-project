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
import { SupabaseAdminService } from "./supabase/admin-service";
import { SupabaseChatService } from "./supabase/chat-service";
import { SupabaseCommunityService } from "./supabase/community-service";
import { SupabaseConnectService } from "./supabase/connect-service";
import { SupabaseEventService } from "./supabase/event-service";
import { SupabaseReportService } from "./supabase/report-service";
import { SupabaseUserService } from "./supabase/user-service";

/**
 * MU Connect V7 — Single Dual-Mode Service Facade (All 7 Domain Contracts).
 *
 * - Default (`NEXT_PUBLIC_DATA_MODE=local` or unset): binds all 7 contracts to
 *   pure Dexie/IndexedDB (`mu-connect-v7`) with zero Supabase env vars required.
 * - Cloud (`NEXT_PUBLIC_DATA_MODE=supabase`): switches all 7 contracts to
 *   PostgreSQL + RLS + atomic RPCs + Realtime + 3-layer server-enforced `/api/ops/*`
 *   with zero changes required in UI pages, components, or stores.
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

export const reportService: IReportService = useSupabase
  ? new SupabaseReportService()
  : new LocalReportService();

export const adminService: IAdminService = useSupabase
  ? new SupabaseAdminService()
  : new LocalAdminService();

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
