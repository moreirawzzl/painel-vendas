import Link from 'next/link';
import { requireAdminPage } from '@/lib/admin-page';
import { AdminProductsManager } from '@/components/admin-products-manager';
export const dynamic = 'force-dynamic';
export default async function AdminProductsPage(){await requireAdminPage('admin');return <main className="container admin-page"><section className="page-hero"><span className="eyebrow">Catálogo</span><h1>Editor de anúncios.</h1><p>Edite títulos segmentados, cores, prévias, preço, destaque, estoque e publicação.</p><Link href="/admin" className="button button-ghost">← Painel</Link></section><AdminProductsManager /></main>;}
