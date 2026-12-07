import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;

/**
 * Create a privileged server-only Supabase client using `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * SECURITY:
 * - Guarded by `import "server-only"` so Next.js refuses to bundle this file in client code.
 * - Bypasses PostgreSQL RLS — use ONLY inside authenticated server-side Operations Console
 *   routes (`/api/ops/*`) and Operations Vault verification/bootstrap handlers.
 */
export function createSupabaseAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  const missing: string[] = [];
  if (!url) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!serviceRoleKey) {
    missing.push("SUPABASE_SERVICE_ROLE_KEY");
  }

  if (missing.length > 0) {
    throw new Error(
      `[MU Connect] Cannot initialize privileged Supabase admin client: missing server env var(s): ${missing.join(", ")}.`,
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Return a memoized stateless privileged Supabase client for server-side routes.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!adminClient) {
    adminClient = createSupabaseAdminClient();
  }
  return adminClient;
}
