import { NextRequest, NextResponse } from 'next/server';
import { createUserSupabase } from '@/lib/supabase/server';
import { assertSameOrigin } from '@/lib/http';
import { env } from '@/lib/env';

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const supabase = await createUserSupabase();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/', env.NEXT_PUBLIC_SITE_URL), 303);
}
