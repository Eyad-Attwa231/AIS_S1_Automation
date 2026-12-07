import { createClient } from '@supabase/supabase-js';

// Access Supabase credentials ONLY from environment variables
// NEVER use service_role key in client-side code!
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('your-project') &&
  !supabaseUrl.includes('mock-hms-project')
);

// Initialize client only when valid credentials exist; otherwise provide safe fallback wrapper
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/**
 * Diagnostic helper to safely verify Supabase connection state
 * without ever exposing secret tokens.
 */
export function getSupabaseStatus(): { configured: boolean; url: string; hasKey: boolean } {
  return {
    configured: isSupabaseConfigured,
    url: supabaseUrl ? supabaseUrl.replace(/^(https?:\/\/[^/]+).*/, '$1') : 'Not set',
    hasKey: Boolean(supabaseAnonKey && supabaseAnonKey.length > 20),
  };
}
