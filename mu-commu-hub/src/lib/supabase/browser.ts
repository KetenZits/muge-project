import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { assertSupabasePublicEnv } from "@/lib/config/data-mode";

let browserClient: SupabaseClient | null = null;

/**
 * Create a fresh Supabase browser client backed by `@supabase/ssr`.
 * Intended for client-side service adapters and Supabase Realtime channels.
 */
export function createSupabaseBrowserClient(): SupabaseClient {
  const { url, anonKey } = assertSupabasePublicEnv();

  if (!url || !anonKey) {
    throw new Error(
      "[MU Connect] Cannot initialize Supabase browser client without NEXT_PUBLIC_SUPABASE_URL " +
        "and NEXT_PUBLIC_SUPABASE_ANON_KEY. Set NEXT_PUBLIC_DATA_MODE=supabase and configure .env.local.",
    );
  }

  return createBrowserClient(url, anonKey);
}

/**
 * Return the singleton Supabase browser client for client components,
 * client service adapters, and Realtime subscriptions.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createSupabaseBrowserClient();
  }
  return browserClient;
}
