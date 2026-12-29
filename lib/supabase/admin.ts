import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

let singleton: ReturnType<typeof createClient> | undefined;

export function createAdminSupabase() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY ausente. Ela só pode existir no servidor da loja.');
  }
  singleton ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { 'x-application-name': 'kz-cheats-store-server' } },
  });
  return singleton;
}
