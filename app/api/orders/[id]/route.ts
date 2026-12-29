import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { uuidSchema } from '@/lib/validation';

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ login: true }, { status: 401 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const { data, error } = await current.supabase.from('kz_orders').select('id,code,status,total_cents,expires_at,paid_at,delivered_at,created_at,refused_reason').eq('id', id).maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
