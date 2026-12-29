import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';

const schema = z.object({
  brand: z.object({ name: z.string().trim().min(1).max(60), shortName: z.string().trim().min(1).max(8), tagline: z.string().max(160), logoPath: z.string().url().max(500).refine(value => value.startsWith('https://'), 'A logo deve usar HTTPS.').nullable(), theme: z.enum(['natal','ano_novo','padrao']) }).optional(),
  home: z.object({ headline: z.string().trim().min(2).max(100), subheadline: z.string().trim().max(300), footer: z.string().max(300) }).optional(),
  seasonal: z.object({ theme: z.enum(['natal','ano_novo','padrao']), snowIntensity: z.number().min(0).max(1) }).optional(),
  promotions: z.array(z.object({ title: z.string().trim().min(3).max(80), endsAt: z.string().datetime(), productId: z.string().uuid().optional(), enabled: z.boolean().default(true) })).max(10).optional(),
  social_proof: z.object({ minimum: z.number().int().min(1).max(10000) }).optional(),
});
export async function GET() {
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const admin = createAdminSupabase();
  const { data, error } = await admin.from('kz_settings').select('key,value,is_public').order('key');
  if (error) return NextResponse.json({ error: 'Não foi possível carregar as configurações.' }, { status: 500 });
  return NextResponse.json({ settings: data ?? [] });
}
export async function PUT(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await requireAdminApi(); if (!user.ok) return user.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Configuração inválida.' }, { status: 400 });
  const admin = createAdminSupabase();
  const updates = Object.entries(parsed.data).map(([key,value]) => ({ key, value, is_public: true, updated_by: user.user.id, updated_at: new Date().toISOString() }));
  if (updates.length) {
    const { error } = await admin.from('kz_settings').upsert(updates, { onConflict: 'key' });
    if (error) return NextResponse.json({ error: 'Não foi possível salvar as configurações.' }, { status: 409 });
  }
  await admin.from('kz_audit_log').insert({ actor_user_id: user.user.id, action: 'settings.updated', entity_type: 'settings', metadata: { keys: Object.keys(parsed.data) } });
  return NextResponse.json({ ok: true });
}
