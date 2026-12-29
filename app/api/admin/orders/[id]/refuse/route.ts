import { NextRequest, NextResponse } from 'next/server';
import { refuseSchema, uuidSchema } from '@/lib/validation';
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
  const parsed = refuseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Informe o motivo da recusa.' }, { status: 400 });
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('kz_refuse_order', { p_order_id: id, p_actor_user_id: adminUser.user.id, p_reason: parsed.data.reason });
  if (error) return NextResponse.json({ error: 'Não foi possível recusar este pedido.' }, { status: 409 });
  return NextResponse.json(data);
}
