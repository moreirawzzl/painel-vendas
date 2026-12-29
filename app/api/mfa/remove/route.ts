import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';

const schema = z.object({ factorId: z.string().uuid() });
export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const current = await getCurrentUser(); if (!current) return NextResponse.json({ login: true }, { status: 401 });
  const limited = await consumeRateLimit(request, 'mfa_remove', 5, 300, current.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Autenticador inválido.' }, { status: 400 });
  const { data: factors, error: listError } = await current.supabase.auth.mfa.listFactors();
  if (listError) return NextResponse.json({ error: 'Não foi possível consultar os autenticadores.' }, { status: 400 });
  const factor = factors.totp.find(item => item.id === parsed.data.factorId);
  if (!factor || factor.status !== 'unverified') return NextResponse.json({ error: 'Somente um cadastro pendente pode ser removido por esta tela.' }, { status: 403 });
  const { error } = await current.supabase.auth.mfa.unenroll({ factorId: factor.id });
  if (error) return NextResponse.json({ error: 'Não foi possível remover o cadastro pendente.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
