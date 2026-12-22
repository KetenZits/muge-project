import type { IServiceRegistry } from "@/services/contracts";
import { LocalAdminService } from "./local/admin-service";
import { LocalChatService } from "./local/chat-service";
import { LocalCommunityService } from "./local/community-service";
import { LocalConnectService } from "./local/connect-service";
import { LocalEventService } from "./local/event-service";
import { LocalReportService } from "./local/report-service";
import { LocalUserService } from "./local/user-service";

export const localServices: IServiceRegistry = {
  users: new LocalUserService(),
  events: new LocalEventService(),
  communities: new LocalCommunityService(),
  connect: new LocalConnectService(),
  chat: new LocalChatService(),
  reports: new LocalReportService(),
  admin: new LocalAdminService(),
};
