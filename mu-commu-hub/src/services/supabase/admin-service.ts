import { clearConsoleUnlockSession } from "@/lib/security/console-session";
import type {
  AdminExportKind,
  AdminExportPayload,
  AdminModerationContentSnapshot,
  AdminModerationUserRow,
  AdminSidebarCounts,
  ExportDatasetOptions,
  IAdminService,
  ListAuditLogsFilters,
  ModerateContentResult,
  RecordAuditLogInput,
  ReportTargetPreview,
  UpdateConsoleSecurityInput,
  UpdateConsoleSecurityResult,
  VerifyConsolePasswordResult,
} from "@/services/contracts";
import { ok } from "@/services/local/helpers";
import { useOpsCacheStore } from "@/stores/ops-cache-store";
import { useUiStore } from "@/stores/ui-store";
import type {
  AdminOverviewStats,
  ApiResponse,
  AuditClientContext,
  AuditLogEntry,
  ConsoleGateStatus,
  EntityId,
  ModerationActionType,
  PaginatedResult,
  ReportTargetType,
  UserProfile,
  UserRole,
} from "@/types";
import { callServerApi } from "./helpers";

function captureBrowserClientContext(): AuditClientContext | undefined {
  if (typeof window === "undefined") return undefined;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    ...(ua ? { userAgentShort: ua.slice(0, 120) } : {}),
  };
}

export class SupabaseAdminService implements IAdminService {
  async recordLog(
    input: RecordAuditLogInput,
  ): Promise<ApiResponse<AuditLogEntry | null>> {
    try {
      const route =
        input.route ??
        (typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : undefined);
      const locale = input.locale ?? useUiStore.getState().locale;
      const clientContext =
        input.clientContext ?? captureBrowserClientContext();

      await fetch("/api/telemetry/log", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: input.category,
          action: input.action,
          severity: input.severity ?? "info",
          ...(input.targetType ? { targetType: input.targetType } : {}),
          ...(input.targetId ? { targetId: input.targetId } : {}),
          ...(input.targetLabel ? { targetLabel: input.targetLabel } : {}),
          ...(route ? { route } : {}),
          locale,
          ...(input.metadata ? { metadata: input.metadata } : {}),
          ...(clientContext ? { clientContext } : {}),
        }),
      }).catch(() => {});
    } catch {
      // Telemetry must never disrupt UI flows
    }
    return ok(null);
  }

  async getConsoleGateStatus(): Promise<ApiResponse<ConsoleGateStatus>> {
    return callServerApi<ConsoleGateStatus>("/api/ops/vault/status", {
      method: "GET",
    });
  }

  async verifyConsolePassword(
    password: string,
  ): Promise<ApiResponse<VerifyConsolePasswordResult>> {
    return callServerApi<VerifyConsolePasswordResult>("/api/ops/vault/unlock", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
  }

  async lockConsole(): Promise<ApiResponse<{ locked: true }>> {
    clearConsoleUnlockSession();
    useOpsCacheStore.getState().clearAll();
    return callServerApi<{ locked: true }>("/api/ops/vault/lock", {
      method: "POST",
    });
  }

  async changeUserRole(
    targetUserId: EntityId,
    newRole: UserRole,
    note: string,
  ): Promise<ApiResponse<UserProfile>> {
    return callServerApi<UserProfile>("/api/ops/roles", {
      method: "POST",
      body: JSON.stringify({ targetUserId, newRole, note }),
    });
  }

  async updateConsoleSecurity(
    input: UpdateConsoleSecurityInput,
  ): Promise<ApiResponse<UpdateConsoleSecurityResult>> {
    return callServerApi<UpdateConsoleSecurityResult>(
      "/api/ops/vault/security",
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  }

  async listLogs(
    filters?: ListAuditLogsFilters,
  ): Promise<ApiResponse<PaginatedResult<AuditLogEntry>>> {
    const params = new URLSearchParams();
    if (filters?.category && filters.category !== "all") {
      params.set("category", filters.category);
    }
    if (filters?.severity && filters.severity !== "all") {
      params.set("severity", filters.severity);
    }
    if (filters?.actorId && filters.actorId !== "all") {
      params.set("actorId", filters.actorId);
    }
    if (filters?.q?.trim()) {
      params.set("q", filters.q.trim());
    }
    if (filters?.from) {
      params.set("from", filters.from);
    }
    if (filters?.to) {
      params.set("to", filters.to);
    }
    if (typeof filters?.page === "number") {
      params.set("page", String(filters.page));
    }
    if (typeof filters?.pageSize === "number") {
      params.set("pageSize", String(filters.pageSize));
    }

    const qs = params.toString();
    return callServerApi<PaginatedResult<AuditLogEntry>>(
      `/api/ops/logs${qs ? `?${qs}` : ""}`,
      { method: "GET" },
    );
  }

  async getOverviewStats(
    rangeDays: 7 | 14 | 30 = 14,
  ): Promise<ApiResponse<AdminOverviewStats>> {
    return callServerApi<AdminOverviewStats>(
      `/api/ops/stats?range=${encodeURIComponent(String(rangeDays))}`,
      { method: "GET" },
    );
  }

  async getSidebarCounts(): Promise<ApiResponse<AdminSidebarCounts>> {
    return callServerApi<AdminSidebarCounts>("/api/ops/sidebar-counts", {
      method: "GET",
    });
  }

  async listRoleUsers(): Promise<ApiResponse<AdminModerationUserRow[]>> {
    return callServerApi<AdminModerationUserRow[]>(
      "/api/ops/content?scope=users",
      { method: "GET" },
    );
  }

  async resolveReportTargetPreview(
    targetType: ReportTargetType,
    targetId: EntityId,
  ): Promise<ApiResponse<ReportTargetPreview>> {
    const params = new URLSearchParams({ targetType, targetId });
    return callServerApi<ReportTargetPreview>(
      `/api/ops/reports/preview?${params.toString()}`,
      { method: "GET" },
    );
  }

  async listModerationContent(): Promise<
    ApiResponse<AdminModerationContentSnapshot>
  > {
    return callServerApi<AdminModerationContentSnapshot>("/api/ops/content", {
      method: "GET",
    });
  }

  async moderateUser(
    userId: EntityId,
    status: "active" | "warned" | "suspended",
    note?: string,
  ): Promise<ApiResponse<UserProfile>> {
    return callServerApi<UserProfile>("/api/ops/moderate/user", {
      method: "POST",
      body: JSON.stringify({
        userId,
        status,
        ...(note ? { note } : {}),
      }),
    });
  }

  async moderateContent(
    targetType: ReportTargetType,
    targetId: EntityId,
    action: ModerationActionType,
    note?: string,
  ): Promise<ApiResponse<ModerateContentResult>> {
    return callServerApi<ModerateContentResult>("/api/ops/moderate/content", {
      method: "POST",
      body: JSON.stringify({
        targetType,
        targetId,
        action,
        ...(note ? { note } : {}),
      }),
    });
  }

  async exportDataset(
    kind: AdminExportKind,
    options?: ExportDatasetOptions,
  ): Promise<ApiResponse<AdminExportPayload>> {
    return callServerApi<AdminExportPayload>("/api/ops/export", {
      method: "POST",
      body: JSON.stringify({
        kind,
        ...(options ? { options } : {}),
      }),
    });
  }
}
