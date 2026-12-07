import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { mapAuditLogToInsertRow } from "@/lib/supabase/mappers";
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

interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

function asPostgrestError(error: unknown): PostgrestLikeError | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as PostgrestLikeError;
  if (typeof candidate.message === "string" || typeof candidate.code === "string") {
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
  if (
    upper.includes("FORBIDDEN") ||
    pg?.code === "42501"
  ) {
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

  return fail<T>("SUPABASE_ERROR", rawMessage || fallbackMessage);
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
 * Writes directly to `public.audit_logs` under RLS (`actor_id = auth.uid()`).
 * Strictly non-blocking — never delays or fails user mutations.
 */
export function recordSupabaseUserAudit(input: SupabaseUserAuditInput): void {
  const route =
    typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : undefined;
  const locale = useUiStore.getState().locale;
  const clientContext = captureClientContext();

  const row = mapAuditLogToInsertRow({
    ...input,
    route,
    locale,
    clientContext,
  });

  void Promise.resolve(
    getSupabaseBrowserClient().from("audit_logs").insert(row),
  ).catch(() => {});
}
