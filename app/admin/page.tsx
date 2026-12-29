import Link from 'next/link';
import { requireAdminPage } from '@/lib/admin-page';
import { AdminDashboard } from '@/components/admin-dashboard';

export const dynamic = 'force-dynamic';
export default async function AdminHomePage(){
  const current=await requireAdminPage('staff');
  return <main className="container admin-page"><section className="page-hero"><span className="eyebrow">Painel administrativo</span><h1>Visão geral.</h1><p>Olá, {current.profile.email}. Indicadores calculados no banco e atualizados por pedidos reais.</p></section>
    <nav className="admin-nav"><Link href="/admin/pedidos">Pedidos e pagamentos</Link>{current.profile.role!=='staff'&&<Link href="/admin/produtos">Editor de produtos</Link>}{current.profile.role==='owner'&&<><Link href="/admin/equipe">Equipe</Link><Link href="/admin/configuracoes">Configurações</Link></>}</nav>
    <AdminDashboard />
  </main>;
}
