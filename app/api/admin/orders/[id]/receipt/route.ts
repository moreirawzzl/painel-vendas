import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, createHash } from 'node:crypto';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { uuidSchema } from '@/lib/validation';

function detect(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.subarray(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { mime: 'image/png', ext: 'png' };
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, user.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Arquivo inválido ou maior que 5 MB.' }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer()); const type = detect(bytes);
  if (!type) return NextResponse.json({ error: 'Formato não reconhecido. Use JPG, PNG, WEBP ou PDF.' }, { status: 400 });
  const admin = createAdminSupabase();
  const { data: order } = await admin.from('kz_orders').select('id').eq('id', id).maybeSingle();
  if (!order) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const path = `admin/${randomUUID()}.${type.ext}`;
  const { error: uploadError } = await admin.storage.from('kz-receipts').upload(path, bytes, { contentType: type.mime, upsert: false });
  if (uploadError) return NextResponse.json({ error: 'Não foi possível armazenar o comprovante.' }, { status: 503 });
  const { error: insertError } = await admin.from('kz_receipts').insert({ order_id: id, storage_path: path, sha256: createHash('sha256').update(bytes).digest('hex'), source: 'admin', uploaded_by: user.user.id });
  if (insertError) return NextResponse.json({ error: 'Comprovante repetido ou não foi possível registrar o arquivo.' }, { status: 409 });
  const { data: signed } = await admin.storage.from('kz-receipts').createSignedUrl(path, 300);
  return NextResponse.json({ ok: true, url: signed?.signedUrl ?? null });
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await import('@/lib/auth').then(m => m.requireStaffApi());
  if (!user.ok) return user.response;
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  const admin = createAdminSupabase();
  const { data: receipts, error } = await admin.from('kz_receipts').select('id,storage_path,sha256,source,uploaded_by,created_at').eq('order_id', id).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Não foi possível consultar os comprovantes.' }, { status: 500 });
  const files = await Promise.all((receipts ?? []).map(async receipt => {
    const { data } = await admin.storage.from('kz-receipts').createSignedUrl(receipt.storage_path, 180);
    return { ...receipt, signedUrl: data?.signedUrl ?? null };
  }));
  return NextResponse.json({ receipts: files }, { headers: { 'Cache-Control': 'no-store' } });
}
