import 'server-only';
import { createHmac } from 'node:crypto';
import { env } from '@/lib/env';

export function assertSameOrigin(request: Request): Response | null {
  const origin = request.headers.get('origin');
  if (!origin) return Response.json({ error: 'Origem ausente.' }, { status: 403 });
  const allowed = new Set([env.NEXT_PUBLIC_SITE_URL, ...env.KZ_ALLOWED_ORIGINS.split(',').map(v => v.trim()).filter(Boolean)]);
  if (!allowed.has(origin)) return Response.json({ error: 'Origem inválida.' }, { status: 403 });
  return null;
}

export function getTrustedClientIp(request: Request): string {
  // Vercel terminates TLS and supplies this platform header. Never accept an IP from JSON/body.
  const platform = request.headers.get('x-vercel-forwarded-for');
  if (platform) return platform.split(',')[0]?.trim() || 'unknown';
  // Fallback for local development / supported reverse proxies; production should set Vercel's header.
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return 'unknown';
}

export function hmac(value: string): string {
  if (!env.KZ_SECRET) throw new Error('KZ_SECRET não configurado.');
  return createHmac('sha256', env.KZ_SECRET).update(value).digest('hex');
}

export async function consumeRateLimit(request: Request, action: string, max: number, windowSeconds: number, userKey?: string) {
  const ipHash = hmac(userKey ?? getTrustedClientIp(request));
  const admin = (await import('@/lib/supabase/admin')).createAdminSupabase();
  const { data, error } = await admin.rpc('kz_consume_rate_limit', {
    p_key_hash: ipHash, p_action: action, p_max: max, p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  return data as { allowed: boolean; retry_after: number; count: number };
}

export function tooManyRequests(retryAfter: number) {
  return Response.json({ error: 'Muitas tentativas. Tente novamente mais tarde.' }, {
    status: 429,
    headers: { 'Retry-After': String(Math.max(1, retryAfter)) },
  });
}

export function safeNextPath(value: string | null, fallback = '/') {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
