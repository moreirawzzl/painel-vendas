import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';

const bodySchema = z.object({ factorId: z.string().uuid(), code: z.string().regex(/^\d{6,8}$/) });
export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ login: true }, { status: 401 });
  const limited = await consumeRateLimit(request, 'mfa_verify', 5, 300, current.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Código inválido.' }, { status: 400 });
  const { data: challenge, error: challengeError } = await current.supabase.auth.mfa.challenge({ factorId: parsed.data.factorId });
  if (challengeError || !challenge) return NextResponse.json({ error: 'Não foi possível validar o autenticador.' }, { status: 400 });
  const { error } = await current.supabase.auth.mfa.verify({ factorId: parsed.data.factorId, challengeId: challenge.id, code: parsed.data.code });
  if (error) return NextResponse.json({ error: 'Código incorreto ou expirado.' }, { status: 400 });
  const { data: level } = await current.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.currentLevel !== 'aal2') return NextResponse.json({ error: 'O nível AAL2 não foi alcançado.' }, { status: 403 });
  return NextResponse.json({ ok: true, aal: level.currentLevel });
}
