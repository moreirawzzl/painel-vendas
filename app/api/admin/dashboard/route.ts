import { NextResponse } from 'next/server';
import { requireStaffApi } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET() {
  const staff = await requireStaffApi(); if (!staff.ok) return staff.response;
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('kz_admin_dashboard', {});
  if (error) return NextResponse.json({ error: 'Não foi possível carregar as métricas.' }, { status: 500 });
  const { data: products } = await admin.from('kz_products').select('id,slug,title_segments');
  const names = new Map((products ?? []).map(p => [p.id, { slug: p.slug, title: (p.title_segments ?? []).map((s: {text:string}) => s.text).join('') }]));
  const funnel = Array.isArray(data?.product_funnel) ? data.product_funnel.map((item: {product_id:string}) => ({ ...item, ...(names.get(item.product_id) ?? { slug: 'produto', title: 'Produto' }) })) : [];
  return NextResponse.json({ ...data, product_funnel: funnel }, { headers: { 'Cache-Control': 'no-store' } });
}
