import { requireUser } from '@/lib/auth';
import { MfaSetup } from '@/components/mfa-setup';

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = params.next && params.next.startsWith('/') && !params.next.startsWith('//') ? params.next : '/minhas-compras';
  await requireUser('/seguranca');
  return <main className="form-shell">
    <span className="eyebrow">Segurança da conta</span><h1>Ative o autenticador.</h1>
    <p>O checkout e as ações administrativas usam TOTP com exigência de AAL2. Guarde a chave de configuração em local seguro.</p>
    <MfaSetup next={next} />
  </main>;
}
