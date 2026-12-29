import { NextResponse } from 'next/server';
import { requireStaffApi } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { csv } from '@/lib/format';

export async function GET() {
  const staff = await requireStaffApi(); if (!staff.ok) return staff.response;
  const admin = createAdminSupabase();
  const { data, error } = await admin.from('kz_orders').select('code,status,total_cents,created_at,paid_at,delivered_at,whatsapp_jid,kz_profiles(email),kz_order_items(product_slug,price_cents,quantity)').order('created_at', { ascending: false }).limit(5000);
  if (error) return NextResponse.json({ error: 'Não foi possível exportar.' }, { status: 500 });
  const rows = (data ?? []).map(order => ({
    codigo: order.code, status: order.status, total_centavos: order.total_cents,
    criado_em: order.created_at, pago_em: order.paid_at, entregue_em: order.delivered_at,
    email: Array.isArray(order.kz_profiles) ? order.kz_profiles[0]?.email : (order.kz_profiles as { email?: string } | null)?.email,
    produtos: (order.kz_order_items ?? []).map(item => `${item.product_slug} x${item.quantity}`).join(', '), whatsapp: order.whatsapp_jid,
  }));
  return new NextResponse(csv(rows, ['codigo','status','total_centavos','criado_em','pago_em','entregue_em','email','produtos','whatsapp']), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="kz-pedidos.csv"', 'Cache-Control': 'no-store' },
  });
}
