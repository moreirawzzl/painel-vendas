import { NextRequest, NextResponse } from 'next/server';
import { createUserSupabase } from '@/lib/supabase/server';
import { env } from '@/lib/env';
import { promoteConfiguredOwner, redeemInvite } from '@/lib/auth';
import { safeNextPath } from '@/lib/http';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const next = safeNextPath(request.nextUrl.searchParams.get('next'), '/minhas-compras');
  const invite = request.nextUrl.searchParams.get('invite') ?? undefined;
  if (!code) return NextResponse.redirect(new URL('/login?error=oauth', env.NEXT_PUBLIC_SITE_URL));
  const supabase = await createUserSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL('/login?error=oauth', env.NEXT_PUBLIC_SITE_URL));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email || !user.email_confirmed_at) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL('/login?error=email', env.NEXT_PUBLIC_SITE_URL));
  }
  try {
    await promoteConfiguredOwner(user.id, user.email);
    await redeemInvite(user.id, user.email, invite);
  } catch {
    return NextResponse.redirect(new URL('/login?error=profile', env.NEXT_PUBLIC_SITE_URL));
  }
  return NextResponse.redirect(new URL(next, env.NEXT_PUBLIC_SITE_URL));
}
