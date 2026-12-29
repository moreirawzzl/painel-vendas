import Link from 'next/link';
import { env } from '@/lib/env';

export function SiteFooter({ brand, footer }: { brand?: { name?: string; tagline?: string }; footer?: string }) {
  return (
    <footer className="site-footer">
      <div><strong>{brand?.name || env.NEXT_PUBLIC_SITE_NAME}</strong><p>{footer || brand?.tagline || 'Prévia real, informação clara e compra segura.'}</p></div>
      <nav aria-label="Links legais"><Link href="/termos">Termos</Link><Link href="/reembolso">Reembolso</Link><Link href="/privacidade">Privacidade</Link></nav>
      <small>© {new Date().getFullYear()} {brand?.name || env.NEXT_PUBLIC_SITE_NAME}. Todos os direitos reservados.</small>
    </footer>
  );
}
