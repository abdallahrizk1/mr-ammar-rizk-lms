import 'server-only';
import { createClient } from '@supabase/supabase-js';

function getSupabasePublicEnv(): { supabaseUrl: string; supabaseAnonKey: string } {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('MISSING_SUPABASE_ENV: Supabase public environment is not configured');
  }
  return { supabaseUrl, supabaseAnonKey };
}

export function createStatelessBearerClient(accessToken: string) {
  const { supabaseUrl, supabaseAnonKey } = getSupabasePublicEnv();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(12_000),
        }),
    },
  });
}

export function createStatelessAnonClient() {
  const { supabaseUrl, supabaseAnonKey } = getSupabasePublicEnv();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        apikey: supabaseAnonKey,
      },
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(12_000),
        }),
    },
  });
}
