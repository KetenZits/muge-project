import "server-only";

import { NextResponse } from "next/server";

import { CONSOLE_LOCKOUT_SECONDS } from "@/lib/security/console-crypto";
import type { ApiResponse } from "@/types";

const MAX_TRACKED_KEYS = 4096;
const MAX_EXPONENTIAL_LOCKOUT_SECONDS = 900; // 15 minutes cap

interface RateLimitBucket {
  timestamps: number[];
  lastSeen: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();
const vaultLockoutCycles = new Map<string, { cycles: number; updatedAt: number }>();

function makeErrorResponse(
  code: string,
  message: string,
  status: number,
  extraHeaders?: Record<string, string>,
): NextResponse<ApiResponse<never>> {
  return NextResponse.json(
    {
      success: false,
      error: { code, message },
      meta: { timestamp: new Date().toISOString() },
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(extraHeaders ?? {}),
      },
    },
  );
}

/**
 * Extract best-effort client IP from reverse-proxy headers (`x-forwarded-for` / `x-real-ip`)
 * for per-IP abuse throttling.
 */
export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return "unknown";
}

function getExpectedHost(request: Request): string | null {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedHost) return forwardedHost;

  const hostHeader = request.headers.get("host")?.trim().toLowerCase();
  if (hostHeader) return hostHeader;

  try {
    return new URL(request.url).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Defense-in-depth CSRF guard for all state-changing `/api/**` routes (POST/PATCH/DELETE).
 * - Rejects `Sec-Fetch-Site: cross-site`.
 * - If `Origin` is present, strictly requires its host to match the request host.
 * - Otherwise if `Referer` is present, strictly requires its host to match the request host.
 */
export function enforceSameOrigin(
  request: Request,
): NextResponse<ApiResponse<never>> | null {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    return makeErrorResponse(
      "CSRF_FORBIDDEN",
      "Cross-site state-changing requests are not allowed.",
      403,
    );
  }

  const expectedHost = getExpectedHost(request);
  if (!expectedHost) {
    return makeErrorResponse(
      "CSRF_FORBIDDEN",
      "Could not verify request origin.",
      403,
    );
  }

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    if (origin === "null") {
      return makeErrorResponse(
        "CSRF_FORBIDDEN",
        "Requests from opaque origins are not allowed.",
        403,
      );
    }
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== expectedHost) {
        return makeErrorResponse(
          "CSRF_FORBIDDEN",
          "Request origin does not match server host.",
          403,
        );
      }
      return null;
    } catch {
      return makeErrorResponse(
        "CSRF_FORBIDDEN",
        "Malformed request Origin header.",
        403,
      );
    }
  }

  const referer = request.headers.get("referer")?.trim();
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      if (refererHost !== expectedHost) {
        return makeErrorResponse(
          "CSRF_FORBIDDEN",
          "Request referer does not match server host.",
          403,
        );
      }
    } catch {
      return makeErrorResponse(
        "CSRF_FORBIDDEN",
        "Malformed request Referer header.",
        403,
      );
    }
  }

  return null;
}

function pruneRateLimitStore(nowMs: number, maxWindowMs: number): void {
  if (rateLimitStore.size < MAX_TRACKED_KEYS) return;
  for (const [key, bucket] of rateLimitStore.entries()) {
    if (nowMs - bucket.lastSeen > maxWindowMs) {
      rateLimitStore.delete(key);
    }
  }
  if (rateLimitStore.size >= MAX_TRACKED_KEYS) {
    // Evict oldest entries to cap memory usage
    const overflow = rateLimitStore.size - Math.floor(MAX_TRACKED_KEYS * 0.75);
    let removed = 0;
    for (const key of rateLimitStore.keys()) {
      rateLimitStore.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

/**
 * Sliding-window in-memory rate limiter for abuse & CPU-exhaustion protection.
 */
export function enforceRateLimit(options: {
  namespace: string;
  key: string;
  limit: number;
  windowMs: number;
  message?: string;
}): NextResponse<ApiResponse<never>> | null {
  const nowMs = Date.now();
  const compositeKey = `${options.namespace}:${options.key}`;
  pruneRateLimitStore(nowMs, Math.max(options.windowMs, 60_000));

  const cutoff = nowMs - options.windowMs;
  const existing = rateLimitStore.get(compositeKey);
  const activeTimestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (activeTimestamps.length >= options.limit) {
    const oldest = activeTimestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + options.windowMs - nowMs) / 1000),
    );
    rateLimitStore.set(compositeKey, {
      timestamps: activeTimestamps,
      lastSeen: nowMs,
    });
    return makeErrorResponse(
      "RATE_LIMITED",
      options.message ?? "Too many requests. Please wait a moment and try again.",
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  activeTimestamps.push(nowMs);
  rateLimitStore.set(compositeKey, {
    timestamps: activeTimestamps,
    lastSeen: nowMs,
  });
  return null;
}

/**
 * Computes exponential backoff lockout duration (60s -> 120s -> 240s -> 480s -> 900s cap)
 * across consecutive Operations Vault lockout cycles for a given actor/IP key.
 */
export function recordVaultLockoutAndGetSeconds(actorKey: string): number {
  const nowMs = Date.now();
  const entry = vaultLockoutCycles.get(actorKey);
  const withinWindow = entry && nowMs - entry.updatedAt < 60 * 60 * 1000;
  const nextCycles = withinWindow ? Math.min(entry.cycles + 1, 6) : 1;
  vaultLockoutCycles.set(actorKey, { cycles: nextCycles, updatedAt: nowMs });

  const multiplier = Math.pow(2, nextCycles - 1);
  return Math.min(
    MAX_EXPONENTIAL_LOCKOUT_SECONDS,
    CONSOLE_LOCKOUT_SECONDS * multiplier,
  );
}

export function clearVaultLockoutCycles(actorKey: string): void {
  vaultLockoutCycles.delete(actorKey);
}

export type BoundedJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse<ApiResponse<never>> };

/**
 * Reads and parses a JSON request body while strictly capping raw UTF-8 byte length
 * to prevent memory/payload-stuffing DoS attacks.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBytes = 32 * 1024,
): Promise<BoundedJsonResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: makeErrorResponse(
          "PAYLOAD_TOO_LARGE",
          "Request payload exceeds the maximum allowed size.",
          413,
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: makeErrorResponse(
        "VALIDATION_ERROR",
        "Could not read request body.",
        400,
      ),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return {
      ok: false,
      response: makeErrorResponse(
        "PAYLOAD_TOO_LARGE",
        "Request payload exceeds the maximum allowed size.",
        413,
      ),
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return {
      ok: false,
      response: makeErrorResponse(
        "VALIDATION_ERROR",
        "Invalid JSON request body.",
        400,
      ),
    };
  }
}

/**
 * Logs full internal diagnostics server-side ONLY and returns a clean,
 * sanitized error payload to the client (zero raw PostgreSQL/stack/secret leakage).
 */
export function safeServerError(
  code: string,
  safePublicMessage: string,
  error?: unknown,
  status = 500,
): NextResponse<ApiResponse<never>> {
  if (error !== undefined) {
    console.error(`[MU Connect API] ${code}:`, error);
  }
  return makeErrorResponse(code, safePublicMessage, status);
}
