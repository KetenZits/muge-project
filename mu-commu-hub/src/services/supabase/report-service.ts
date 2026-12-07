import type {
  IReportService,
  ListReportsFilters,
  SubmitReportInput,
  UpdateReportInput,
} from "@/services/contracts";
import { ok } from "@/services/local/helpers";
import type { ApiResponse, ContentReport, EntityId } from "@/types";
import { callServerApi } from "./helpers";

export class SupabaseReportService implements IReportService {
  async submitReport(
    input: SubmitReportInput,
  ): Promise<ApiResponse<ContentReport>> {
    return callServerApi<ContentReport>("/api/reports", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async listReports(
    filters?: ListReportsFilters,
  ): Promise<ApiResponse<ContentReport[]>> {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    if (filters?.priority && filters.priority !== "all") {
      params.set("priority", filters.priority);
    }
    if (filters?.targetType && filters.targetType !== "all") {
      params.set("targetType", filters.targetType);
    }
    if (filters?.reason && filters.reason !== "all") {
      params.set("reason", filters.reason);
    }
    if (filters?.q?.trim()) {
      params.set("q", filters.q.trim());
    }
    if (typeof filters?.limit === "number" && filters.limit > 0) {
      params.set("limit", String(Math.floor(filters.limit)));
    }

    const qs = params.toString();
    return callServerApi<ContentReport[]>(
      `/api/ops/reports${qs ? `?${qs}` : ""}`,
      { method: "GET" },
    );
  }

  async getReportById(
    id: EntityId,
  ): Promise<ApiResponse<ContentReport | null>> {
    const res = await callServerApi<ContentReport>(
      `/api/ops/reports/${encodeURIComponent(id)}`,
      { method: "GET" },
    );
    if (!res.success && res.error.code === "NOT_FOUND") {
      return ok(null);
    }
    return res;
  }

  async updateReport(
    id: EntityId,
    input: UpdateReportInput,
  ): Promise<ApiResponse<ContentReport>> {
    return callServerApi<ContentReport>(
      `/api/ops/reports/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  }

  async getMyReports(): Promise<ApiResponse<ContentReport[]>> {
    return callServerApi<ContentReport[]>("/api/reports/mine", {
      method: "GET",
    });
  }
}
