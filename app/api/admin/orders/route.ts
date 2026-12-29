import { NextRequest, NextResponse } from 'next/server';
import { requireStaffApi } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { orderCodeSchema } from '@/lib/validation';

export async function GET(request: NextRequest) {
  const staff = await requireStaffApi(); if (!staff.ok) return staff.response;
  const params = request.nextUrl.searchParams;
  const status = params.get('status'); const code = params.get('code'); const email = params.get('email');
  const productId = params.get('productId'); const from = params.get('from'); const to = params.get('to');
  if (code && !orderCodeSchema.safeParse(code).success) return NextResponse.json({ error: 'Código inválido.' }, { status: 400 });
  const admin = createAdminSupabase();
  let query = admin.from('kz_orders').select('id,code,user_id,status,total_cents,expires_at,paid_at,delivered_at,created_at,whatsapp_jid,kz_profiles(email,display_name),kz_order_items(product_slug,title_snapshot,price_cents,quantity)', { count: 'exact' }).order('created_at', { ascending: false }).limit(100);
  if (status) query = query.eq('status', status);
  if (code) query = query.eq('code', code);
  if (from) query = query.gte('created_at', from);
  if (to) query = query.lte('created_at', to);
  if (email) {
    const { data: profiles } = await admin.from('kz_profiles').select('user_id').ilike('email', `%${email}%`).limit(100);
    const ids = (profiles ?? []).map(p => p.user_id);
    query = ids.length ? query.in('user_id', ids) : query.eq('user_id', '00000000-0000-0000-0000-000000000000');
  }
  if (productId) {
    const { data: orders } = await admin.from('kz_order_items').select('order_id').eq('product_id', productId).limit(1000);
    const ids = (orders ?? []).map(o => o.order_id);
    query = ids.length ? query.in('id', ids) : query.eq('id', '00000000-0000-0000-0000-000000000000');
  }
  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: 'Não foi possível consultar os pedidos.' }, { status: 500 });
  return NextResponse.json({ orders: data ?? [], count: count ?? 0 }, { headers: { 'Cache-Control': 'no-store' } });
}
