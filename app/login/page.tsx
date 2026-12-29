import Link from 'next/link';
import { safeNextPath } from '@/lib/http';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; invite?: string }> }) {
  const params = await searchParams;
  const next = safeNextPath(params.next ?? null, '/minhas-compras');
  const invite = typeof params.invite === 'string' ? params.invite.slice(0,128) : '';
  const loginUrl = `/api/auth/google?next=${encodeURIComponent(next)}${invite?`&invite=${encodeURIComponent(invite)}`:''}`;
  const errors: Record<string, string> = { oauth: 'Não foi possível concluir o login Google. Tente novamente.', email: 'O Google não confirmou o e-mail desta conta.', profile: 'A conta entrou, mas não foi possível preparar o perfil.' };
  return <main className="form-shell">
    <span className="eyebrow">Conta KZ</span><h1>Entre para continuar.</h1>
    <p>A vitrine continua pública. O login é pedido somente para comprar, acompanhar pedidos ou consultar suas compras.</p>
    {params.error && <p className="form-error" role="alert">{errors[params.error] ?? 'Não foi possível entrar.'}</p>}
    <a className="button button-primary button-large" href={loginUrl}>Continuar com Google <span aria-hidden="true">↗</span></a>
    <p className="muted-note">Ao continuar, você concorda com os <Link href="/termos">termos de uso</Link> e a <Link href="/privacidade">política de privacidade</Link>.</p>
  </main>;
}
