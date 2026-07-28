import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// These values are intentionally public browser configuration, not secrets.
// Environment variables can override them for local or preview deployments.
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ??
  "https://xksvbdxivgxxdgvmzzhb.supabase.co";
const supabasePublishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "sb_publishable_RDIPae8pIk-jk1qqpZ9KoA_vJCwY_qV";

let browserClient: SupabaseClient | null | undefined;

export function isSupabaseConfigured() {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

export function isTrustedSupabaseUrl(candidate: string) {
  try {
    const expected = new URL(supabaseUrl);
    const received = new URL(candidate);
    return (
      received.origin === expected.origin &&
      received.protocol === expected.protocol &&
      (received.protocol === "https:" ||
        expected.hostname === "localhost" ||
        expected.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (browserClient !== undefined) return browserClient;

  if (!supabaseUrl || !supabasePublishableKey) {
    browserClient = null;
    return browserClient;
  }

  browserClient = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });

  return browserClient;
}
