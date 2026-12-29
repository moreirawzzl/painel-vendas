import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const initSchema = z.object({ step: z.literal('init'), fileName: z.string().trim().min(1).max(180), size: z.number().int().positive().max(100 * 1024 * 1024) });
const completeSchema = z.object({ step: z.literal('complete'), fileName: z.string().trim().min(1).max(180), sourcePath: z.string().max(500) });
function cleanName(name: string) { return name.replace(/[\\/\0-\x1f\x7f]/g, '_').replace(/\.\.+/g, '.').slice(0, 180) || 'arquivo'; }
function detect(bytes: Buffer, ext: string): string | null {
  if (ext === 'zip' && bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03,0x05,0x07].includes(bytes[2])) return 'application/zip';
  if (ext === 'pdf' && bytes.subarray(0,5).toString() === '%PDF-') return 'application/pdf';
  if (ext === 'exe' && bytes[0] === 0x4d && bytes[1] === 0x5a) return 'application/x-msdownload';
  if (ext === '7z' && bytes.subarray(0,6).equals(Buffer.from([0x37,0x7a,0xbc,0xaf,0x27,0x1c]))) return 'application/x-7z-compressed';
  if (ext === 'rar' && bytes.subarray(0,7).toString('ascii') === 'Rar!\x1a\x07') return 'application/vnd.rar';
  return null;
}
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, user.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Produto inválido.' }, { status: 400 });
  const raw = await request.json().catch(() => null);
  const step = (raw as { step?: unknown } | null)?.step;
  const admin = createAdminSupabase();
  const { data: product } = await admin.from('kz_products').select('id').eq('id', id).maybeSingle();
  if (!product) return NextResponse.json({ error: 'Produto não encontrado.' }, { status: 404 });

  if (step === 'init') {
    const parsed = initSchema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: 'Arquivo inválido ou maior que 100 MB.' }, { status: 400 });
    const extension = parsed.data.fileName.toLowerCase().split('.').pop() ?? '';
    if (!['zip','pdf','exe','7z','rar'].includes(extension)) return NextResponse.json({ error: 'Use ZIP, PDF, EXE, 7Z ou RAR.' }, { status: 400 });
    const path = `products/${id}/upload-${randomUUID()}.${extension}`;
    const contentTypes: Record<string,string> = { zip:'application/zip', pdf:'application/pdf', exe:'application/x-msdownload', '7z':'application/x-7z-compressed', rar:'application/vnd.rar' };
    const { data, error } = await admin.storage.from('kz-deliverables').createSignedUploadUrl(path, { upsert: false });
    if (error || !data) return NextResponse.json({ error: 'Não foi possível preparar o envio.' }, { status: 503 });
    return NextResponse.json({ bucket: 'kz-deliverables', path, token: data.token, signedUrl: data.signedUrl, contentType: contentTypes[extension] });
  }

  const parsed = completeSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'Finalização inválida.' }, { status: 400 });
  const extension = cleanName(parsed.data.fileName).toLowerCase().split('.').pop() ?? '';
  if (!['zip','pdf','exe','7z','rar'].includes(extension) || !parsed.data.sourcePath.startsWith(`products/${id}/upload-`)) return NextResponse.json({ error: 'Caminho de arquivo inválido.' }, { status: 400 });
  const { data: blob, error: downloadError } = await admin.storage.from('kz-deliverables').download(parsed.data.sourcePath);
  if (downloadError || !blob) return NextResponse.json({ error: 'Upload não encontrado.' }, { status: 404 });
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (bytes.length < 8 || bytes.length > 100 * 1024 * 1024) return NextResponse.json({ error: 'Arquivo vazio ou acima do limite.' }, { status: 400 });
  const mime = detect(bytes, extension);
  if (!mime) return NextResponse.json({ error: 'O conteúdo real não corresponde à extensão do arquivo.' }, { status: 400 });
  const finalPath = `products/${id}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await admin.storage.from('kz-deliverables').upload(finalPath, bytes, { contentType: mime, upsert: false });
  if (uploadError) return NextResponse.json({ error: 'Não foi possível gravar a versão definitiva.' }, { status: 503 });
  const { data: published, error: publishError } = await admin.rpc('kz_publish_deliverable', {
    p_product_id: id, p_storage_path: finalPath, p_file_name: cleanName(parsed.data.fileName), p_mime_type: mime, p_actor_user_id: user.user.id,
  });
  if (publishError) {
    await admin.storage.from('kz-deliverables').remove([finalPath]);
    return NextResponse.json({ error: 'Não foi possível publicar esta versão do produto.' }, { status: 409 });
  }
  await admin.storage.from('kz-deliverables').remove([parsed.data.sourcePath]);
  return NextResponse.json({ ok: true, deliverable: published });
}
