import { createBrowserClient } from '@supabase/ssr';

let clientInstance: ReturnType<typeof createBrowserClient> | null = null;

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.invalid';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'missing-supabase-anon-key';

  if (typeof window !== 'undefined' && clientInstance) {
    return clientInstance;
  }

  const client = createBrowserClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        apikey: supabaseAnonKey,
      },
      fetch: (input, init) => {
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
          return Promise.reject(new Error('MISSING_SUPABASE_ENV: يرجى ضبط متغيرات بيئة Supabase في ملف .env.local'));
        }
        const headers = new Headers(init?.headers);
        if (!headers.has('apikey')) {
          headers.set('apikey', supabaseAnonKey);
        }
        return fetch(input, { ...init, headers });
      },
    },
  });

  if (typeof window !== 'undefined') {
    clientInstance = client;
  }

  return client;
}
