import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const schema = z.object({ productId: z.string().uuid(), kind: z.enum(['cover','frame','video']), sourcePath: z.string().max(500) });
export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, user.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Mídia inválida.' }, { status: 400 });
  const { productId, kind, sourcePath } = parsed.data;
  const extension = kind === 'video' ? 'mp4' : 'webp';
  if (!new RegExp(`^${productId}/[a-f0-9-]{36}\\.${extension}$`).test(sourcePath)) return NextResponse.json({ error: 'Caminho inválido.' }, { status: 400 });
  const admin = createAdminSupabase();
  const sourceBucket = kind === 'video' ? 'kz-private-previews' : 'kz-previews';
  const { data: blob, error } = await admin.storage.from(sourceBucket).download(sourcePath);
  if (error || !blob) return NextResponse.json({ error: 'Upload não encontrado.' }, { status: 404 });
  const raw = Buffer.from(await blob.arrayBuffer());
  if (kind === 'video') {
    if (raw.length < 12 || raw.length > 100 * 1024 * 1024 || raw.toString('ascii', 4, 8) !== 'ftyp') return NextResponse.json({ error: 'O arquivo não é um MP4 válido.' }, { status: 400 });
    return NextResponse.json({ path: sourcePath, kind });
  }
  if (raw.length < 16 || raw.length > 5 * 1024 * 1024) return NextResponse.json({ error: 'Imagem inválida ou maior que 5 MB.' }, { status: 400 });
  let normalized: Buffer;
  try {
    const processor = sharp(raw, { failOn: 'error', limitInputPixels: 40_000_000 });
    const metadata = await processor.metadata();
    if (!['jpeg','png','webp'].includes(metadata.format ?? '')) throw new Error('Formato não permitido');
    normalized = await processor.rotate().resize({ width: kind === 'frame' ? 480 : 1280, withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer();
  } catch {
    return NextResponse.json({ error: 'Imagem corrompida ou formato não permitido.' }, { status: 400 });
  }
  if (normalized.length > 5 * 1024 * 1024) return NextResponse.json({ error: 'Imagem convertida excedeu o limite.' }, { status: 400 });
  const targetPath = `${productId}/${randomUUID()}.webp`;
  const { error: uploadError } = await admin.storage.from('kz-previews').upload(targetPath, normalized, { contentType: 'image/webp', upsert: false });
  if (uploadError) return NextResponse.json({ error: 'Não foi possível finalizar a imagem.' }, { status: 503 });
  await admin.storage.from(sourceBucket).remove([sourcePath]);
  return NextResponse.json({ path: targetPath, kind });
}
