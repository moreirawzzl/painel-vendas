import Link from 'next/link';
import { requireAdminPage } from '@/lib/admin-page';
import { AdminSettingsManager } from '@/components/admin-settings-manager';
export const dynamic='force-dynamic';
export default async function AdminSettingsPage(){await requireAdminPage('owner');return <main className="container admin-page"><section className="page-hero"><span className="eyebrow">Personalização</span><h1>Configurações.</h1><p>Edite textos da home, tema sazonal e intensidade da neve.</p><Link className="button button-ghost" href="/admin">← Painel</Link></section><AdminSettingsManager/></main>;}
