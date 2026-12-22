import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  assertSupabasePublicEnv,
  isSupabaseMode,
} from "@/lib/config/data-mode";
import { sanitizeNextPath } from "@/lib/security/redirect";

const PROTECTED_STUDENT_PREFIXES = [
  "/home",
  "/communities",
  "/connect",
  "/messages",
  "/profile",
  "/onboarding",
] as const;

const OPS_CONSOLE_PREFIX = "/wingardiumleviosa";

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isProtectedStudentRoute(pathname: string): boolean {
  return PROTECTED_STUDENT_PREFIXES.some((prefix) =>
    matchesRoutePrefix(pathname, prefix),
  );
}

function isOpsConsoleRoute(pathname: string): boolean {
  return matchesRoutePrefix(pathname, OPS_CONSOLE_PREFIX);
}

/**
 * Next.js 16 Proxy (`src/proxy.ts`) for Supabase session refresh & route guards.
 *
 * - In default `"local"` Dexie mode, returns `NextResponse.next()` immediately with zero overhead.
 * - In `"supabase"` mode, synchronizes `@supabase/ssr` auth cookies and guards student routes
 *   and `/wingardiumleviosa/*` without revealing staff privileges while unauthenticated.
 */
export async function proxy(request: NextRequest) {
  if (!isSupabaseMode()) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  const allCookies = request.cookies.getAll();
  const hasSupabaseAuthCookie = allCookies.some(
    (c) => c.name.startsWith("sb-") && c.value.length > 0,
  );

  // Fast-path: anonymous visitors hitting public entry (`/`, `/login`) without any
  // Supabase session cookie skip a needless network round-trip to GoTrue.
  if (
    !hasSupabaseAuthCookie &&
    !isProtectedStudentRoute(pathname) &&
    !isOpsConsoleRoute(pathname)
  ) {
    return NextResponse.next();
  }

  const { url, anonKey } = assertSupabasePublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectPreservingCookies = (targetUrl: URL): NextResponse => {
    const redirectResponse = NextResponse.redirect(targetUrl);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return redirectResponse;
  };

  // Unauthenticated access to Operations Console -> neutral login redirect
  if (!user && isOpsConsoleRoute(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", OPS_CONSOLE_PREFIX);
    return redirectPreservingCookies(loginUrl);
  }

  // Unauthenticated access to protected student routes -> redirect to /login?next=...
  if (!user && isProtectedStudentRoute(pathname)) {
    const loginUrl = new URL("/login", request.url);
    const requestedPath = sanitizeNextPath(`${pathname}${search}`, "/home");
    loginUrl.searchParams.set("next", requestedPath);
    return redirectPreservingCookies(loginUrl);
  }

  // Already authenticated user visiting /login -> redirect safely to ?next= or /home,
  // EXCEPT never bounce suspended accounts or `?error=account_suspended` into a loop.
  if (user && pathname === "/login") {
    if (request.nextUrl.searchParams.get("error") === "account_suspended") {
      await supabase.auth.signOut();
      return response;
    }

    // Verify account standing before redirecting away from /login
    let isSuspended = false;
    try {
      const { data: ownRow } = await supabase
        .rpc("get_my_profile")
        .maybeSingle<{ moderation_status?: string }>();
      if (ownRow?.moderation_status === "suspended") {
        isSuspended = true;
      }
    } catch {
      // Ignore transient RPC lookup failure; client auth store also enforces standing
    }

    if (isSuspended) {
      await supabase.auth.signOut();
      const suspendedUrl = new URL("/login?error=account_suspended", request.url);
      return redirectPreservingCookies(suspendedUrl);
    }

    const nextPath = sanitizeNextPath(
      request.nextUrl.searchParams.get("next"),
      "/home",
    );
    return redirectPreservingCookies(new URL(nextPath, request.url));
  }

  return response;
}

export const config = {
  matcher: [
    // Exclude `/api/**` because every API route handler enforces its own
    // authoritative server-side JWT/RBAC/Vault verification (cuts 1 Auth RTT per API call).
    "/((?!_next/static|_next/image|api/|favicon\\.ico|logo/|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
