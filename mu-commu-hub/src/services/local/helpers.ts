import type { z } from "zod";
import type {
  ApiResponse,
  EntityId,
  PaginatedResult,
  PaginationParams,
} from "@/types";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function ok<T>(data: T): ApiResponse<T> {
  return {
    success: true,
    data,
    meta: {
      timestamp: new Date().toISOString(),
    },
  };
}

export function fail<T = never>(
  code: string,
  message: string,
  fieldErrors?: Record<string, string[]>,
): ApiResponse<T> {
  return {
    success: false,
    error: {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
    meta: {
      timestamp: new Date().toISOString(),
    },
  };
}

export function zodFail<T = never>(
  error: z.ZodError,
  fallbackMessage = "Please check the highlighted fields.",
): ApiResponse<T> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }
  const firstMessage = error.issues[0]?.message ?? fallbackMessage;
  return fail<T>("VALIDATION_ERROR", firstMessage, fieldErrors);
}

export function handleServiceError<T = never>(
  error: unknown,
  fallbackMessage: string,
): ApiResponse<T> {
  if (error instanceof DOMException && error.name === "QuotaExceededError") {
    return fail<T>(
      "STORAGE_QUOTA_EXCEEDED",
      "Local browser storage is full. Try removing old images or resetting demo data.",
    );
  }
  const message =
    error instanceof Error && error.message ? error.message : fallbackMessage;
  return fail<T>("LOCAL_STORAGE_ERROR", message);
}

export function paginate<T>(
  items: readonly T[],
  pagination?: PaginationParams,
): PaginatedResult<T> {
  const rawPage = pagination?.page ?? 1;
  const rawPageSize = pagination?.pageSize ?? DEFAULT_PAGE_SIZE;

  const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(rawPageSize)))
    : DEFAULT_PAGE_SIZE;

  const total = items.length;
  const start = (page - 1) * pageSize;
  const sliced = items.slice(start, start + pageSize);
  const hasMore = start + sliced.length < total;

  return {
    items: sliced,
    total,
    page,
    pageSize,
    hasMore,
    nextCursor: hasMore ? String(page + 1) : null,
  };
}

export function generateId(prefix: string): EntityId {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Unicode NFC + case-insensitive substring matcher supporting both Thai and English. */
export function matchesText(
  haystack: string | null | undefined,
  query: string,
): boolean {
  if (!haystack) return false;
  const needle = query.trim().normalize("NFC").toLocaleLowerCase();
  if (!needle) return true;
  return haystack.normalize("NFC").toLocaleLowerCase().includes(needle);
}

export function matchesAnyText(
  values: readonly (string | null | undefined)[],
  query: string,
): boolean {
  const needle = query.trim();
  if (!needle) return true;
  return values.some((value) => matchesText(value, needle));
}
