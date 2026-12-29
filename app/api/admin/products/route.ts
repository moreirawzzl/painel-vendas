import { NextRequest, NextResponse } from 'next/server';
import { productSchema } from '@/lib/validation';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET() {
  const adminUser = await requireAdminApi(); if (!adminUser.ok) return adminUser.response;
  const admin = createAdminSupabase();
  const { data, error } = await admin.from('kz_products').select('*').order('display_order').order('created_at');
  if (error) return NextResponse.json({ error: 'Não foi possível listar produtos.' }, { status: 500 });
  return NextResponse.json({ products: data ?? [] });
}

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await requireAdminApi(); if (!adminUser.ok) return adminUser.response;
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, adminUser.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = productSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dados do produto inválidos.', details: parsed.error.flatten() }, { status: 400 });
  const p = parsed.data;
  const mediaPathIsSafe = (value: string | null | undefined, ext: string) => value == null || Boolean(p.id && new RegExp(`^${p.id}/[a-f0-9-]{36}\\.${ext}$`).test(value));
  if (!mediaPathIsSafe(p.previewCoverPath, 'webp') || !mediaPathIsSafe(p.previewVideoPath, 'mp4') || p.previewFrames.some(path => !mediaPathIsSafe(path, 'webp'))) return NextResponse.json({ error: 'Caminho de prévia inválido.' }, { status: 400 });
  if (p.oldPriceCents != null && p.oldPriceCents < p.priceCents) return NextResponse.json({ error: 'O preço anterior não pode ser menor que o atual.' }, { status: 400 });
  const admin = createAdminSupabase();
  const payload = {
    ...(p.id ? { id: p.id } : {}), slug: p.slug,
    title_segments: p.titleSegments, description_segments: p.descriptionSegments,
    price_cents: p.priceCents, old_price_cents: p.oldPriceCents ?? null,
    badge: p.badge ?? null, button_text: p.buttonText, theme: p.theme,
    preview_cover_path: p.previewCoverPath ?? null, preview_video_path: p.previewVideoPath ?? null,
    preview_frames: p.previewFrames, is_featured: p.isFeatured, stock: p.stock ?? null,
    status: p.status, display_order: p.displayOrder, published_at: p.status === 'published' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await admin.from('kz_products').upsert(payload, { onConflict: 'id' }).select('*').single();
  if (error) return NextResponse.json({ error: 'Não foi possível salvar o produto.' }, { status: 409 });
  await admin.from('kz_audit_log').insert({ actor_user_id: adminUser.user.id, action: 'product.saved', entity_type: 'product', entity_id: data.id, metadata: { slug: p.slug, status: p.status } });
  return NextResponse.json({ product: data });
}
