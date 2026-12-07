import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { assertSupabasePublicEnv } from "@/lib/config/data-mode";

/**
 * Create a request-scoped Supabase server client for Server Components,
 * Server Actions, and Route Handlers using Next.js `cookies()`.
 *
 * Cookie writes inside read-only Server Component contexts are safely caught
 * so session refresh persists via middleware / route handlers without throwing.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const { url, anonKey } = assertSupabasePublicEnv();

  if (!url || !anonKey) {
    throw new Error(
      "[MU Connect] Cannot initialize Supabase server client without NEXT_PUBLIC_SUPABASE_URL " +
        "and NEXT_PUBLIC_SUPABASE_ANON_KEY. Set NEXT_PUBLIC_DATA_MODE=supabase and configure .env.local.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Invoked from a Server Component where response headers are immutable.
          // Middleware / Route Handlers persist refreshed auth cookies cleanly.
        }
      },
    },
  });
}
