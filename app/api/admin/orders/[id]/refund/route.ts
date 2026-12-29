import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const schema = z.object({ reason: z.string().trim().min(5).max(500), bankRefundConfirmed: z.literal(true), totpCode: z.string().regex(/^\d{6,8}$/) });
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, user.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Motivo ou código TOTP inválido.' }, { status: 400 });
  const { data: factors } = await user.supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find(f => f.status === 'verified');
  if (!factor) return NextResponse.json({ error: 'Registre um autenticador TOTP.' }, { status: 403 });
  const { data: challenge, error: challengeError } = await user.supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError || !challenge) return NextResponse.json({ error: 'Não foi possível iniciar a verificação TOTP.' }, { status: 400 });
  const { error: verifyError } = await user.supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code: parsed.data.totpCode });
  if (verifyError) return NextResponse.json({ error: 'Código TOTP incorreto ou expirado.' }, { status: 403 });
  const { data: aal } = await user.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== 'aal2') return NextResponse.json({ error: 'Sessão não atingiu AAL2.' }, { status: 403 });
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('kz_refund_order', { p_order_id: id, p_actor_user_id: user.user.id, p_reason: parsed.data.reason, p_bank_refund_confirmed: parsed.data.bankRefundConfirmed });
  if (error) return NextResponse.json({ error: 'Reembolso não aplicado. Verifique o estado do pedido.' }, { status: 409 });
  return NextResponse.json(data);
}
