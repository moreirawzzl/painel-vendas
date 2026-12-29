import Link from 'next/link';
import { env } from '@/lib/env';

type Props = { brand?: { name?: string; shortName?: string; tagline?: string; logoPath?: string | null } };
export function SiteHeader({ brand }: Props) {
  const name = brand?.name || env.NEXT_PUBLIC_SITE_NAME;
  const shortName = brand?.shortName || env.NEXT_PUBLIC_SITE_MARK;
  const tagline = brand?.tagline || 'STORE / DIGITAL';
  return (
    <header className="site-header">
      <Link href="/" className="brand-lockup" aria-label={`${name} - início`}>
        {brand?.logoPath && brand.logoPath.startsWith('https://') ? <span className="brand-mark-image"><img src={brand.logoPath} alt="" /></span> : <span className="brand-mark">{shortName}</span>}
        <span className="brand-copy"><strong>{name}</strong><small>{tagline}</small></span>
      </Link>
      <nav className="header-nav" aria-label="Navegação principal">
        <Link href="/#catalogo">Produtos</Link>
        <Link href="/minhas-compras">Minhas compras</Link>
        <Link href="/login" className="nav-login">Entrar <span aria-hidden="true">↗</span></Link>
      </nav>
    </header>
  );
}
