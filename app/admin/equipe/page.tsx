import Link from 'next/link';
import { requireAdminPage } from '@/lib/admin-page';
import { AdminTeamManager } from '@/components/admin-team-manager';
export const dynamic='force-dynamic';
export default async function AdminTeamPage(){await requireAdminPage('owner');return <main className="container admin-page"><section className="page-hero"><span className="eyebrow">Controle de acesso</span><h1>Equipe.</h1><p>Somente o proprietário promove, rebaixa, bloqueia e convida contas.</p><Link className="button button-ghost" href="/admin">← Painel</Link></section><AdminTeamManager/></main>;}
