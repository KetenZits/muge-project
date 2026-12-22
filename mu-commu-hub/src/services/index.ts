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

/**
 * MU Connect V7 — Compile-Time Split Dual-Mode Service Facade (All 7 Domain Contracts).
 *
 * Uses inline `process.env.NEXT_PUBLIC_DATA_MODE === "supabase"` branching so Next.js /
 * Webpack dead-code-eliminates the unused adapter graph at build time:
 * - In `supabase` production builds: ZERO `Local*Service`, `Dexie`, or `v7-seed.ts` code
 *   is bundled into client chunks.
 * - In `local` builds: ZERO `Supabase*Service` client code is bundled.
 */
let resolvedRegistry: IServiceRegistry | null = null;
let registryPromise: Promise<IServiceRegistry> | null = null;

function loadRegistry(): Promise<IServiceRegistry> {
  if (resolvedRegistry) {
    return Promise.resolve(resolvedRegistry);
  }
  if (!registryPromise) {
    const loader =
      process.env.NEXT_PUBLIC_DATA_MODE === "supabase"
        ? import("./registry-supabase").then((m) => m.supabaseServices)
        : import("./registry-local").then((m) => m.localServices);

    registryPromise = loader.then((reg) => {
      resolvedRegistry = reg;
      return reg;
    });
  }
  return registryPromise;
}

function createAsyncServiceProxy<K extends keyof IServiceRegistry>(
  domain: K,
): IServiceRegistry[K] {
  return new Proxy({} as IServiceRegistry[K], {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      return (...args: unknown[]) => {
        if (resolvedRegistry) {
          const service = resolvedRegistry[domain] as unknown as Record<
            string,
            (...methodArgs: unknown[]) => unknown
          >;
          const method = service[prop];
          if (typeof method !== "function") {
            return Promise.reject(
              new Error(
                `[MU Connect] Service method ${String(domain)}.${prop} is not a function.`,
              ),
            );
          }
          return method.apply(service, args);
        }

        return loadRegistry().then((registry) => {
          const service = registry[domain] as unknown as Record<
            string,
            (...methodArgs: unknown[]) => unknown
          >;
          const method = service[prop];
          if (typeof method !== "function") {
            throw new Error(
              `[MU Connect] Service method ${String(domain)}.${prop} is not a function.`,
            );
          }
          return method.apply(service, args);
        });
      };
    },
  });
}

export const userService: IUserService = createAsyncServiceProxy("users");
export const eventService: IEventService = createAsyncServiceProxy("events");
export const communityService: ICommunityService =
  createAsyncServiceProxy("communities");
export const connectService: IConnectService =
  createAsyncServiceProxy("connect");
export const chatService: IChatService = createAsyncServiceProxy("chat");
export const reportService: IReportService = createAsyncServiceProxy("reports");
export const adminService: IAdminService = createAsyncServiceProxy("admin");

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
