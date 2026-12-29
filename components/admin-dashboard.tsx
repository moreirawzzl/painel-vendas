'use client';
import { useEffect, useState } from 'react';
import { formatBRL } from '@/lib/format';

type Dashboard = {
  team_size:number; pending_orders:number; average_ticket_cents:number; revenue_last_hour:number; revenue_today:number; revenue_week:number; revenue_month:number;
  daily_revenue:Array<{day:string;amount_cents:number}>; last_12_months:Array<{month:string;amount_cents:number}>; product_funnel:Array<{product_id:string;slug:string;title:string;views:number;clicks:number;orders:number;paid:number}>;
};
export function AdminDashboard() {
  const [data,setData]=useState<Dashboard|null>(null);const [range,setRange]=useState<'daily'|'monthly'>('daily');const [error,setError]=useState('');
  useEffect(()=>{void fetch('/api/admin/dashboard',{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error??'Falha nas métricas.');setData(d);}).catch(e=>setError(e.message));},[]);
  const points=range==='daily'?data?.daily_revenue??[]:data?.last_12_months??[];const max=Math.max(1,...points.map(x=>x.amount_cents));
  return <div className="admin-dashboard">
    {error&&<p className="form-error">{error}</p>}
    <div className="admin-grid">
      <Metric title="Equipe ativa" value={data?String(data.team_size):'—'} />
      <Metric title="Pedidos pendentes" value={data?String(data.pending_orders):'—'} />
      <Metric title="Ticket médio" value={data?formatBRL(data.average_ticket_cents):'—'} />
      <Metric title="Receita na última hora" value={data?formatBRL(data.revenue_last_hour):'—'} />
      <Metric title="Receita hoje" value={data?formatBRL(data.revenue_today):'—'} />
      <Metric title="Receita esta semana" value={data?formatBRL(data.revenue_week):'—'} />
      <Metric title="Receita este mês" value={data?formatBRL(data.revenue_month):'—'} />
    </div>
    <section className="content-card chart-card">
      <div className="split-head"><div><span className="eyebrow">Receita confirmada</span><h3>Desempenho</h3></div><div className="segmented"><button className={range==='daily'?'active':''} onClick={()=>setRange('daily')}>Este mês</button><button className={range==='monthly'?'active':''} onClick={()=>setRange('monthly')}>12 meses</button></div></div>
      {!data?<div className="skeleton skeleton-heading"/>:<><div className="revenue-bars">{points.map((p,i)=><div className="revenue-bar-slot" key={p.day??p.month}><div className="revenue-bar" style={{height:`${Math.max(3,(p.amount_cents/max)*100)}%`}} title={formatBRL(p.amount_cents)} /><small>{range==='daily'?new Date(`${p.day}T12:00:00`).getDate():new Intl.DateTimeFormat('pt-BR',{month:'short'}).format(new Date(`${p.month}T12:00:00`))}</small></div>)}</div><p className="muted-note">Somente pagamentos confirmados, menos reembolsos. Datas no fuso de São Paulo. Valores calculados no banco.</p></>}
    </section>
    <section className="content-card funnel-card"><div className="split-head"><div><span className="eyebrow">Últimos 30 dias</span><h3>Funil por produto</h3></div></div>
      <div className="table-wrap"><table><thead><tr><th>Produto</th><th>Views</th><th>Cliques</th><th>Pedidos</th><th>Pagos</th></tr></thead><tbody>
        {(data?.product_funnel ?? []).map(p=><tr key={p.product_id}><td><strong>{p.title || p.slug}</strong><br/><small>{p.slug}</small></td><td>{p.views ?? 0}</td><td>{p.clicks ?? 0}</td><td>{p.orders ?? 0}</td><td>{p.paid ?? 0}</td></tr>)}
        {data && !data.product_funnel?.length && <tr><td colSpan={5}>Ainda não há eventos suficientes.</td></tr>}
      </tbody></table></div><p className="muted-note">Views só são registradas após 50% de visibilidade por um segundo e consentimento de métricas. Os números são conservadores.</p>
    </section>
  </div>;
}
function Metric({title,value}:{title:string;value:string}){return <div className="metric-card"><small>{title}</small><strong>{value}</strong></div>}
