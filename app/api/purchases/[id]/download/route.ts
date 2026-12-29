import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { uuidSchema } from '@/lib/validation';

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const current = await getCurrentUser();
  if (!current) return NextResponse.json({ login: true }, { status: 401 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: 'Compra não encontrada.' }, { status: 404 });
  const { data: order } = await current.supabase.from('kz_orders').select('id,status').eq('id', id).maybeSingle();
  if (!order || !['pago','entregue'].includes(order.status)) return NextResponse.json({ error: 'Arquivo disponível após a confirmação do pagamento.' }, { status: 403 });
  const admin = createAdminSupabase();
  const { data: items, error } = await admin.from('kz_order_items').select('product_id').eq('order_id', id).limit(1);
  if (error || !items?.length) return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 404 });
  const { data: file, error: fileError } = await admin.from('kz_deliverables').select('storage_path,file_name').eq('product_id', items[0].product_id).eq('active', true).order('version', { ascending: false }).limit(1).maybeSingle();
  if (fileError || !file) return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 404 });
  const { data: signed, error: signError } = await admin.storage.from('kz-deliverables').createSignedUrl(file.storage_path, 90, { download: file.file_name });
  if (signError || !signed?.signedUrl) return NextResponse.json({ error: 'Não foi possível gerar o link temporário.' }, { status: 503 });
  return NextResponse.redirect(signed.signedUrl, 303);
}
