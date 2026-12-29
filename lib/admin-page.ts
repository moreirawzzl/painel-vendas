import 'server-only';
import { redirect } from 'next/navigation';
import { getCurrentUser, getProfile } from '@/lib/auth';

export async function requireAdminPage(minimum: 'staff'|'admin'|'owner' = 'staff') {
  const current = await getCurrentUser();
  if (!current) redirect('/login?next=%2Fadmin');
  const { data: aal } = await current.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== 'aal2') redirect('/seguranca?next=%2Fadmin');
  const profile = await getProfile(current.user.id);
  const weights = { customer:0, staff:1, admin:2, owner:3 };
  if (!profile || profile.status !== 'active' || weights[profile.role] < weights[minimum]) redirect('/');
  return { ...current, profile };
}
