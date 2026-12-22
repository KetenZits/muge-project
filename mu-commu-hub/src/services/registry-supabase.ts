import type { IServiceRegistry } from "@/services/contracts";
import { SupabaseAdminService } from "./supabase/admin-service";
import { SupabaseChatService } from "./supabase/chat-service";
import { SupabaseCommunityService } from "./supabase/community-service";
import { SupabaseConnectService } from "./supabase/connect-service";
import { SupabaseEventService } from "./supabase/event-service";
import { SupabaseReportService } from "./supabase/report-service";
import { SupabaseUserService } from "./supabase/user-service";

export const supabaseServices: IServiceRegistry = {
  users: new SupabaseUserService(),
  events: new SupabaseEventService(),
  communities: new SupabaseCommunityService(),
  connect: new SupabaseConnectService(),
  chat: new SupabaseChatService(),
  reports: new SupabaseReportService(),
  admin: new SupabaseAdminService(),
};
