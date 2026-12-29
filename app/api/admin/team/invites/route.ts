import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, createHash } from 'node:crypto';
import { teamInviteSchema } from '@/lib/validation';
import { requireAdminApi } from '@/lib/auth';
import { assertSameOrigin, consumeRateLimit, tooManyRequests } from '@/lib/http';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { env } from '@/lib/env';

export async function POST(request: NextRequest) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const owner = await requireAdminApi(); if (!owner.ok) return owner.response;
  if (owner.profile.role !== 'owner') return NextResponse.json({ error: 'Somente o proprietário pode convidar a equipe.' }, { status: 403 });
  const limited = await consumeRateLimit(request, 'admin_action', 30, 60, owner.user.id);
  if (!limited.allowed) return tooManyRequests(limited.retry_after);
  const parsed = teamInviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Convite inválido.' }, { status: 400 });
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const admin = createAdminSupabase();
  await admin.from('kz_admin_invites').update({ revoked_at: new Date().toISOString() }).eq('email', parsed.data.email).is('redeemed_at', null).is('revoked_at', null).lte('expires_at', new Date().toISOString());
  const { error } = await admin.from('kz_admin_invites').insert({ email: parsed.data.email, role: parsed.data.role, invited_by: owner.user.id, token_hash: tokenHash, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
  if (error) return NextResponse.json({ error: 'Já existe um convite ativo ou não foi possível criá-lo.' }, { status: 409 });
  await admin.from('kz_audit_log').insert({ actor_user_id: owner.user.id, action: 'team.invite_created', entity_type: 'invite', metadata: { email: parsed.data.email, role: parsed.data.role } });
  return NextResponse.json({ ok: true, email: parsed.data.email, role: parsed.data.role, expiresInDays: 7, inviteUrl: `${env.NEXT_PUBLIC_SITE_URL}/login?invite=${encodeURIComponent(token)}` });
}
