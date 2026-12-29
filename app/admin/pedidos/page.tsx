import Link from 'next/link';
import { requireAdminPage } from '@/lib/admin-page';
import { AdminOrdersManager } from '@/components/admin-orders-manager';
export const dynamic = 'force-dynamic';
export default async function AdminOrdersPage(){await requireAdminPage('staff');return <main className="container admin-page"><section className="page-hero"><span className="eyebrow">Operação</span><h1>Pedidos e pagamentos.</h1><p>Confira os comprovantes e compare com o extrato bancário antes de confirmar.</p><Link href="/admin" className="button button-ghost">← Painel</Link></section><AdminOrdersManager /></main>;}
