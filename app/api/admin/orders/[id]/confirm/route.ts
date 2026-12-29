import { NextRequest, NextResponse } from 'next/server';
import { manualConfirmSchema, uuidSchema } from '@/lib/validation';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await requireAdminApi(); if (!adminUser.ok) return adminUser.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, adminUser.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const parsed = manualConfirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dados de confirmação inválidos.' }, { status: 400 });
  const { data: factors } = await adminUser.supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find(f => f.status === 'verified');
  if (!factor) return NextResponse.json({ error: 'Registre um autenticador TOTP.' }, { status: 403 });
  const { data: challenge, error: challengeError } = await adminUser.supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError || !challenge) return NextResponse.json({ error: 'Não foi possível iniciar a verificação TOTP.' }, { status: 400 });
  const { error: verifyError } = await adminUser.supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.id, code: parsed.data.totpCode });
  if (verifyError) return NextResponse.json({ error: 'Código TOTP incorreto ou expirado.' }, { status: 403 });
  const { data: aal } = await adminUser.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== 'aal2') return NextResponse.json({ error: 'Sessão não atingiu AAL2.' }, { status: 403 });
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('kz_confirm_manual', {
    p_order_id: id, p_actor_user_id: adminUser.user.id, p_checked_statement: true,
    p_reference: parsed.data.reference, p_note: parsed.data.note ?? null,
  });
  if (error) return NextResponse.json({ error: 'Confirmação recusada. Verifique se o pedido ainda pode ser confirmado.' }, { status: 409 });
  return NextResponse.json(data);
}
