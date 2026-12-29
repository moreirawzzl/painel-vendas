import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { eventSchema } from '@/lib/validation';
import { assertSameOrigin, consumeRateLimit, getTrustedClientIp, hmac, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createUserSupabase } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const agent = request.headers.get('user-agent') ?? '';
  if (!agent || /bot|crawler|spider|preview|headless|facebookexternalhit|whatsapp/i.test(agent)) return NextResponse.json({ counted: false });
  try {
    const client = await createUserSupabase();
    const { data: { user } } = await client.auth.getUser();
    if (user) {
      const admin = createAdminSupabase();
      const { data: profile } = await admin.from('kz_profiles').select('role,status').eq('user_id', user.id).maybeSingle();
      if (profile?.status === 'active' && ['staff','admin','owner'].includes(profile.role)) return NextResponse.json({ counted: false });
    }
  } catch { /* anonymous analytics can continue; no identity is inferred from the body */ }
  const limited = await consumeRateLimit(request, 'events', 60, 60);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = eventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Evento inválido.' }, { status: 400 });
  const existing = request.cookies.get('kz_visitor')?.value;
  const visitor = existing && /^[a-f0-9-]{36}$/i.test(existing) ? existing : randomUUID();
  const visitorHash = hmac(`visitor:${visitor}`);
  const ipHash = hmac(`ip:${getTrustedClientIp(request)}`);
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('kz_record_event', {
    p_product_id: parsed.data.productId, p_event_type: parsed.data.eventType,
    p_visitor_hash: visitorHash, p_ip_hash: ipHash,
  });
  if (error) return NextResponse.json({ error: 'Evento não registrado.' }, { status: 400 });
  const response = NextResponse.json({ counted: Boolean(data) });
  if (!existing) response.cookies.set('kz_visitor', visitor, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 365 });
  return response;
}
