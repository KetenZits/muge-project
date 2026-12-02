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

/**
 * MU Connect V7 — Single Service Facade.
 *
 * Phase 2/A1 binds every contract to Dexie/IndexedDB (`mu-connect-v7`).
 * Phase 6 swaps only the implementations instantiated below to Supabase / Prisma / REST API
 * with zero changes required in UI pages, components, or Zustand stores.
 */
export const userService: IUserService = new LocalUserService();
export const eventService: IEventService = new LocalEventService();
export const communityService: ICommunityService = new LocalCommunityService();
export const connectService: IConnectService = new LocalConnectService();
export const chatService: IChatService = new LocalChatService();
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
