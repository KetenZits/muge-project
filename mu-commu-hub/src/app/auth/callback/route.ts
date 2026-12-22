import { NextResponse, type NextRequest } from "next/server";

import { isSupabaseMode } from "@/lib/config/data-mode";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase Auth PKCE callback handler (`/auth/callback`).
 *
 * Exchanges the one-time `code` from email confirmation or OAuth redirects for a
 * session cookie, inspects `public.profiles.onboarded` and `moderation_status`,
 * and routes cleanly to `/onboarding`, the validated `?next=` path, or `/home`.
 */
export async function GET(request: NextRequest) {
  if (!isSupabaseMode()) {
    return NextResponse.redirect(new URL("/home", request.url));
  }

  const code = request.nextUrl.searchParams.get("code");
  const nextPath = sanitizeNextPath(
    request.nextUrl.searchParams.get("next"),
    "/home",
  );

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=auth_callback", request.url),
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error: exchangeError } =
      await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      return NextResponse.redirect(
        new URL("/login?error=auth_callback", request.url),
      );
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.redirect(
        new URL("/login?error=auth_callback", request.url),
      );
    }

    let profileRow: { onboarded: boolean; moderation_status: string } | null =
      null;
    try {
      const admin = getSupabaseAdminClient();
      const { data } = await admin
        .from("profiles")
        .select("onboarded, moderation_status")
        .eq("id", user.id)
        .maybeSingle<{ onboarded: boolean; moderation_status: string }>();
      profileRow = data ?? null;
    } catch {
      const { data } = await supabase
        .rpc("get_my_profile")
        .maybeSingle<{ onboarded: boolean; moderation_status: string }>();
      profileRow = data ?? null;
    }

    if (profileRow?.moderation_status === "suspended") {
      await supabase.auth.signOut();
      return NextResponse.redirect(
        new URL("/login?error=account_suspended", request.url),
      );
    }

    if (!profileRow || !profileRow.onboarded) {
      return NextResponse.redirect(new URL("/onboarding", request.url));
    }

    return NextResponse.redirect(new URL(nextPath, request.url));
  } catch {
    return NextResponse.redirect(
      new URL("/login?error=auth_callback", request.url),
    );
  }
}
