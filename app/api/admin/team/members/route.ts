import { NextRequest, NextResponse } from 'next/server';
import { teamChangeSchema } from '@/lib/validation';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET() {
  const owner = await requireAdminApi(); if (!owner.ok) return owner.response;
  if (owner.profile.role !== 'owner') return NextResponse.json({ error: 'Apenas o proprietário pode gerenciar a equipe.' }, { status: 403 });
  const admin = createAdminSupabase();
  const { data, error } = await admin.from('kz_profiles').select('user_id,email,display_name,role,status,created_at').in('role', ['staff','admin','owner']).order('created_at');
  if (error) return NextResponse.json({ error: 'Não foi possível consultar a equipe.' }, { status: 500 });
  return NextResponse.json({ members: data ?? [] });
}

export async function PATCH(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const owner = await requireAdminApi(); if (!owner.ok) return owner.response;
  if (owner.profile.role !== 'owner') return NextResponse.json({ error: 'Apenas o proprietário pode alterar a equipe.' }, { status: 403 });
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, owner.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = teamChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Alteração inválida.' }, { status: 400 });
  const admin = createAdminSupabase();
  const { error } = await admin.rpc('kz_change_team_member', { p_actor_user_id: owner.user.id, p_target_user_id: parsed.data.userId, p_role: parsed.data.role, p_status: parsed.data.status });
  if (error) return NextResponse.json({ error: 'A alteração não foi aplicada. Não é permitido remover o último proprietário.' }, { status: 409 });
  await admin.auth.admin.signOut(parsed.data.userId, 'global').catch(() => undefined);
  return NextResponse.json({ ok: true });
}
