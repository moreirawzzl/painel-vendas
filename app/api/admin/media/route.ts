import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const requestSchema = z.object({
  productId: z.string().uuid(), kind: z.enum(['cover','frame','video']),
  contentType: z.enum(['image/webp','video/mp4']), size: z.number().int().positive(),
});
export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await requireAdminApi(); if (!adminUser.ok) return adminUser.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, adminUser.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Solicitação de mídia inválida.' }, { status: 400 });
  const { productId, kind, contentType, size } = parsed.data;
  if ((kind === 'video' && (contentType !== 'video/mp4' || size > 100 * 1024 * 1024)) || (kind !== 'video' && (contentType !== 'image/webp' || size > 5 * 1024 * 1024))) {
    return NextResponse.json({ error: 'Tipo ou tamanho da mídia não permitido.' }, { status: 400 });
  }
  const admin = createAdminSupabase();
  const { data: product } = await admin.from('kz_products').select('id').eq('id', productId).maybeSingle();
  if (!product) return NextResponse.json({ error: 'Produto não encontrado.' }, { status: 404 });
  const bucket = kind === 'video' ? 'kz-private-previews' : 'kz-previews';
  const path = `${productId}/${randomUUID()}.${kind === 'video' ? 'mp4' : 'webp'}`;
  const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path, { upsert: false });
  if (error || !data) return NextResponse.json({ error: 'Não foi possível preparar o upload.' }, { status: 503 });
  return NextResponse.json({ bucket, path, token: data.token, signedUrl: data.signedUrl });
}
