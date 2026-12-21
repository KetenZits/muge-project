import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { fail } from "@/services/local/helpers";
import { useUiStore } from "@/stores/ui-store";
import type {
  ApiResponse,
  AuditCategory,
  AuditClientContext,
  AuditSeverity,
  AuditTargetType,
} from "@/types";

export interface AuthenticatedUserResult {
  ok: true;
  userId: string;
}

export interface UnauthenticatedUserResult {
  ok: false;
  response: ApiResponse<never>;
}

/** Resolve the currently authenticated Supabase Auth user ID, or `null` if signed out. */
export async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user.id;
}

/** Require an authenticated Supabase Auth session, returning `UNAUTHORIZED` when signed out. */
export async function requireAuthenticatedUserId(): Promise<
  AuthenticatedUserResult | UnauthenticatedUserResult
> {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return {
      ok: false,
      response: fail("UNAUTHORIZED", "Please sign in to continue."),
    };
  }
  return { ok: true, userId };
}

/**
 * Shared typed JSON client for MU Connect's own Next.js server routes
 * (`/api/ops/*`, `/api/reports/*`, `/api/telemetry/*`) using `same-origin` cookies.
 */
export async function callServerApi<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResponse<T>> {
  try {
    const response = await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });

    const parsed = (await response.json()) as Partial<ApiResponse<T>>;
    if (parsed && typeof parsed.success === "boolean") {
      return parsed as ApiResponse<T>;
    }

    return fail<T>(
      "SERVER_API_ERROR",
      `Unexpected response from ${path} (HTTP ${response.status}).`,
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Could not reach the server API.";
    return fail<T>("NETWORK_ERROR", message);
  }
}

interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

function asPostgrestError(error: unknown): PostgrestLikeError | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as PostgrestLikeError;
  if (
    typeof candidate.message === "string" ||
    typeof candidate.code === "string"
  ) {
    return candidate;
  }
  return null;
}

/**
 * Translate PostgreSQL / PostgREST / RPC exceptions into canonical MU Connect V7
 * domain error codes matching `src/services/local/*`.
 */
export function handleSupabaseError<T = never>(
  error: unknown,
  fallbackMessage: string,
): ApiResponse<T> {
  const pg = asPostgrestError(error);
  const rawMessage = pg?.message ?? (error instanceof Error ? error.message : "");
  const upper = rawMessage.toUpperCase();

  if (upper.includes("EVENT_FULL")) {
    return fail<T>(
      "EVENT_FULL",
      "This event has reached its maximum participant limit.",
    );
  }
  if (upper.includes("EVENT_CLOSED")) {
    return fail<T>(
      "EVENT_CLOSED",
      "You can no longer join an ended or cancelled event.",
    );
  }
  if (upper.includes("EVENT_NOT_FOUND")) {
    return fail<T>("NOT_FOUND", "Event not found.");
  }
  if (upper.includes("USER_SUSPENDED")) {
    return fail<T>(
      "USER_SUSPENDED",
      "Your account is currently suspended from performing this action.",
    );
  }
  if (upper.includes("UNAUTHORIZED")) {
    return fail<T>("UNAUTHORIZED", "Please sign in to continue.");
  }
  if (upper.includes("FORBIDDEN") || pg?.code === "42501") {
    return fail<T>(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  if (pg?.code === "PGRST116") {
    return fail<T>("NOT_FOUND", "Requested record was not found.");
  }
  if (pg?.code === "23505") {
    return fail<T>("CONFLICT", "This record already exists.");
  }

  // Never expose raw PostgreSQL/PostgREST internals to client UI
  if (process.env.NODE_ENV !== "production" && rawMessage) {
    console.warn("[MU Connect Supabase]", pg?.code ?? "ERR", rawMessage);
  }
  return fail<T>("SUPABASE_ERROR", fallbackMessage);
}

function captureClientContext(): AuditClientContext | undefined {
  if (typeof window === "undefined") return undefined;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const shortUa = ua ? ua.slice(0, 120) : undefined;
  return {
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    ...(shortUa ? { userAgentShort: shortUa } : {}),
  };
}

export interface SupabaseUserAuditInput {
  category: AuditCategory;
  action: string;
  severity?: AuditSeverity;
  actorId: string | null;
  actorName?: string;
  actorFaculty?: string;
  targetType?: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Fire-and-forget audit log writer for authenticated student mutations in Supabase mode.
 * Routes strictly through `POST /api/telemetry/log` so actor identity is verified
 * server-side from the Supabase JWT with zero spoofing risk and zero UI latency.
 */
export function recordSupabaseUserAudit(input: SupabaseUserAuditInput): void {
  if (typeof window === "undefined") return;

  const route = `${window.location.pathname}${window.location.search}`;
  const locale = useUiStore.getState().locale;
  const clientContext = captureClientContext();

  void fetch("/api/telemetry/log", {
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
      route,
      locale,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      ...(clientContext ? { clientContext } : {}),
    }),
  }).catch(() => {});
}
