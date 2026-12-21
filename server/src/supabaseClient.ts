import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from './config/env.js';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (client) return client;
  const env = loadEnv();
  client = createClient(env.supabaseUrl, env.supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return client;
}
