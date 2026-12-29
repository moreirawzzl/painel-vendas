import { NextRequest, NextResponse } from 'next/server';
import { createUserSupabase } from '@/lib/supabase/server';
import { env } from '@/lib/env';
import { safeNextPath, consumeRateLimit, tooManyRequests } from '@/lib/http';

export async function GET(request: NextRequest) {
  const limited = await consumeRateLimit(request, 'login_start', 5, 60);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const next = safeNextPath(request.nextUrl.searchParams.get('next'), '/minhas-compras');
  const invite = request.nextUrl.searchParams.get('invite')?.slice(0, 128) ?? '';
  const callback = new URL(`${env.NEXT_PUBLIC_SITE_URL}/auth/callback`);
  callback.searchParams.set('next', next);
  if (invite) callback.searchParams.set('invite', invite);
  const supabase = await createUserSupabase();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callback.toString(),
      queryParams: { access_type: 'offline', prompt: 'select_account' },
    },
  });
  if (error || !data.url) return NextResponse.json({ error: 'Não foi possível iniciar o login Google.' }, { status: 500 });
  return NextResponse.redirect(data.url);
}
