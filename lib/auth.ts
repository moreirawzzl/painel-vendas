import 'server-only';
import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { createUserSupabase } from '@/lib/supabase/server';
import { createAdminSupabase } from '@/lib/supabase/admin';

export type KzRole = 'customer' | 'staff' | 'admin' | 'owner';
export type KzProfile = { user_id: string; email: string; display_name: string | null; role: KzRole; status: string };

export async function getCurrentUser() {
  const supabase = await createUserSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !user.email_confirmed_at) return null;
  return { supabase, user };
}

export async function requireUser(next = '/minhas-compras') {
  const current = await getCurrentUser();
  if (!current) redirect(`/login?next=${encodeURIComponent(next)}`);
  return current;
}

export async function getProfile(userId: string): Promise<KzProfile | null> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.from('kz_profiles').select('user_id,email,display_name,role,status').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data as KzProfile | null) ?? null;
}

export async function requireAal2() {
  const current = await getCurrentUser();
  if (!current) return { ok: false as const, reason: 'login' as const };
  const { data, error } = await current.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || data.currentLevel !== 'aal2') return { ok: false as const, reason: 'aal2' as const, ...current };
  return { ok: true as const, ...current };
}

export async function requireStaffApi() {
  const aal = await requireAal2();
  if (!aal.ok) return { ok: false as const, response: Response.json({ error: 'Acesso administrativo exige login e TOTP (AAL2).' }, { status: aal.reason === 'login' ? 401 : 403 }) };
  const profile = await getProfile(aal.user.id);
  if (!profile || profile.status !== 'active' || !['staff','admin','owner'].includes(profile.role)) {
    return { ok: false as const, response: Response.json({ error: 'Acesso não autorizado.' }, { status: 403 }) };
  }
  return { ...aal, profile };
}

export async function requireAdminApi() {
  const staff = await requireStaffApi();
  if (!staff.ok) return staff;
  if (!['admin','owner'].includes(staff.profile.role)) {
    return { ok: false as const, response: Response.json({ error: 'Permissão administrativa necessária.' }, { status: 403 }) };
  }
  return staff;
}

export async function promoteConfiguredOwner(userId: string, email: string) {
  const configured = process.env.KZ_OWNER_EMAIL?.trim().toLowerCase();
  if (!configured || email.trim().toLowerCase() !== configured) return;
  const admin = createAdminSupabase();
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const providers = (userData.user?.app_metadata?.providers ?? []) as string[];
  const provider = userData.user?.app_metadata?.provider;
  if (userError || !userData.user?.email_confirmed_at || (provider !== 'google' && !providers.includes('google'))) throw new Error('E-mail do proprietário precisa estar verificado pelo Google.');
  const { error } = await admin.from('kz_profiles').upsert({ user_id: userId, email: configured, role: 'owner', status: 'active' }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function redeemInvite(userId: string, verifiedEmail: string, rawToken?: string) {
  const email = verifiedEmail.trim().toLowerCase();
  if (email === process.env.KZ_OWNER_EMAIL?.trim().toLowerCase()) return;
  if (!rawToken || rawToken.length < 32 || rawToken.length > 128) return;
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const admin = createAdminSupabase();
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const providers = (userData.user?.app_metadata?.providers ?? []) as string[];
  const provider = userData.user?.app_metadata?.provider;
  if (userError || !userData.user?.email_confirmed_at || (provider !== 'google' && !providers.includes('google')) || userData.user.email?.toLowerCase() !== email) {
    throw new Error('O convite exige e-mail verificado pelo Google.');
  }
  const { data, error } = await admin.rpc('kz_redeem_invite', { p_user_id: userId, p_email: email, p_token_hash: tokenHash });
  if (error) throw error;
  if (data !== true) throw new Error('Este convite já foi usado ou expirou.');
}
