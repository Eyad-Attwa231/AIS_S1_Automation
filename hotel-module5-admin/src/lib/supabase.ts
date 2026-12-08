import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

function isValidSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:')
      && !!url.hostname
      && !url.username
      && !url.password
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

export const supabaseConfigurationError = !isValidSupabaseUrl(supabaseUrl)
  ? 'Supabase URL is missing or invalid. Set VITE_SUPABASE_URL to a valid HTTP(S) project URL.'
  : !supabaseAnonKey.trim()
    ? 'Supabase publishable key is missing. Set VITE_SUPABASE_ANON_KEY.'
    : null;

// Keep module imports safe when configuration is absent. AuthContext and App
// stop before making requests and display the configuration error.
const clientUrl = supabaseConfigurationError ? 'http://127.0.0.1:54321' : supabaseUrl;
const clientKey = supabaseConfigurationError ? 'configuration-missing' : supabaseAnonKey;

// Client singleton initialized strictly with Anon Key (never service_role)
export const supabase = createClient(clientUrl, clientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
