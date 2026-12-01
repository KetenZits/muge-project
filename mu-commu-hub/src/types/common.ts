/**
 * Shared foundational primitives for MU Connect V7.
 * Pure TypeScript types designed to mirror relational database primitives
 * (compatible with Dexie/IndexedDB in Phase 2 and PostgreSQL/Supabase/Prisma in Phase 6).
 */

/** Opaque primary / foreign key identifier (UUID or deterministic seed ID). */
export type EntityId = string;

/** ISO-8601 UTC timestamp string (e.g. "2026-12-01T15:30:00.000Z"). */
export type ISODateString = string;

/** Supported UI and preference locales from day one (Thai & English). */
export type Locale = "th" | "en";

/**
 * Core dual-mode axis across Events and Connect listings:
 * - "casual": low-pressure hangouts, sports, board games, hobbies, study buddies
 * - "serious": competitions, hackathons, capstone/research/startup teams
 */
export type ActivityMode = "casual" | "serious";

/** Delivery / participation mode for activities and teams. */
export type WorkMode = "onsite" | "online" | "hybrid";

/** Standard pagination parameters for list/search queries. */
export interface PaginationParams {
  page?: number;
  pageSize?: number;
  cursor?: string;
}

/** Standard paginated list envelope returned by service layer list methods. */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  nextCursor?: string | null;
}

/** Structured error payload shared across local storage and HTTP API adapters. */
export interface ApiError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
}

/** Optional response metadata for tracing and debugging. */
export interface ApiResponseMeta {
  timestamp: ISODateString;
  requestId?: string;
}

/**
 * Discriminated union response wrapper returned by all async Service Layer methods.
 * Guarantees consistent success/error handling across Phase 2 (Local DB) and Phase 6 (Real API).
 */
export type ApiResponse<T> =
  | {
      success: true;
      data: T;
      error?: never;
      meta?: ApiResponseMeta;
    }
  | {
      success: false;
      data?: never;
      error: ApiError;
      meta?: ApiResponseMeta;
    };
