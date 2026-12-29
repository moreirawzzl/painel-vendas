import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { formatBRL, formatDate } from '@/lib/format';
import { OrderStatus } from '@/components/order-status';

export const dynamic = 'force-dynamic';
export default async function PurchasesPage() {
  const current = await requireUser('/minhas-compras');
  const { data: orders, error } = await current.supabase.from('kz_orders').select('id,code,status,total_cents,created_at,expires_at,paid_at,delivered_at,refused_reason,kz_order_items(product_slug,title_snapshot,quantity)').eq('user_id', current.user.id).order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error('Não foi possível carregar suas compras.');
  return <main className="container purchases-page">
    <section className="page-hero"><span className="eyebrow">Área do cliente</span><h1>Minhas compras.</h1><p>Consulte os pedidos, acompanhe a confirmação e acesse os arquivos que já foram entregues.</p></section>
    {!orders?.length ? <div className="empty-catalog"><strong>Nenhuma compra ainda</strong><p>Quando fizer seu primeiro pedido, ele aparecerá aqui.</p><Link className="button button-primary" href="/#catalogo">Ver produtos</Link></div> : <div className="purchase-list">{orders.map(order => <article className="content-card purchase-row" key={order.id}>
      <div><span className="order-code">{order.code}</span><p>{(order.kz_order_items ?? []).map(i => i.product_slug).join(', ')}</p><small>Criado em {formatDate(order.created_at)}</small></div>
      <div className="purchase-meta"><strong>{formatBRL(order.total_cents)}</strong><OrderStatus orderId={order.id} initialStatus={order.status} initialRefusedReason={order.refused_reason} />
      {['pago','entregue'].includes(order.status) ? <a className="button button-primary" href={`/api/purchases/${order.id}/download`}>Baixar arquivo</a> : <Link className="button button-ghost" href={`/checkout/${order.id}`}>Ver pedido</Link>}</div>
    </article>)}</div>}
  </main>;
}
