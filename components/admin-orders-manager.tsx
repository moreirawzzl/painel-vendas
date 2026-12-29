'use client';
import { useEffect, useState } from 'react';
import { formatBRL, formatDate } from '@/lib/format';

type Order={id:string;code:string;status:string;total_cents:number;created_at:string;expires_at:string;paid_at:string|null;delivered_at:string|null;refused_reason:string|null;whatsapp_jid:string|null;kz_profiles:{email?:string}|Array<{email?:string}>|null;kz_order_items:Array<{product_slug:string;quantity:number}>};
type Receipt={id:string;source:string;sha256:string;created_at:string;signedUrl:string|null};
export function AdminOrdersManager() {
  const [orders,setOrders]=useState<Order[]>([]);const [filter,setFilter]=useState('');const [code,setCode]=useState('');const [email,setEmail]=useState('');const [from,setFrom]=useState('');const [to,setTo]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [receiptMap,setReceiptMap]=useState<Record<string,Receipt[]>>({});
  const [selected,setSelected]=useState<string|null>(null);const [totp,setTotp]=useState('');const [reference,setReference]=useState('');const [note,setNote]=useState('');const [reason,setReason]=useState('');
  async function load(){const q=new URLSearchParams();if(filter)q.set('status',filter);if(code)q.set('code',code);if(email)q.set('email',email);if(from)q.set('from',new Date(`${from}T00:00:00`).toISOString());if(to)q.set('to',new Date(`${to}T23:59:59`).toISOString());const r=await fetch(`/api/admin/orders?${q}`,{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error??'Falha ao carregar pedidos.');setOrders(d.orders??[]);}
  useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
  async function receipts(id:string){const r=await fetch(`/api/admin/orders/${id}/receipt`,{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error??'Falha ao obter comprovantes.');setReceiptMap(prev=>({...prev,[id]:d.receipts??[]}));}
  async function uploadReceipt(id:string,file:File){const form=new FormData();form.append('file',file);const r=await fetch(`/api/admin/orders/${id}/receipt`,{method:'POST',body:form});const d=await r.json();if(!r.ok)throw new Error(d.error??'Falha no upload.');await receipts(id);}
  async function action(id:string,kind:'confirm'|'refuse'){
    setBusy(true);setError('');try{
      const url=`/api/admin/orders/${id}/${kind}`;const body=kind==='confirm'?{checkedStatement:true,reference,note,totpCode:totp}:{reason};
      const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error??'Ação não concluída.');setSelected(null);setTotp('');setReference('');setNote('');setReason('');await load();
    }catch(e){setError(e instanceof Error?e.message:'Erro na ação.');}finally{setBusy(false);}
  }
  const filtered=orders;
  async function refund(id:string){const reason=prompt('Motivo do reembolso (será registrado na auditoria):');if(!reason||reason.trim().length<5)return;if(!window.confirm('ATENÇÃO: este botão apenas registra o reembolso na loja. Confirme somente depois de ter devolvido o dinheiro pelo banco/PIX. O sistema não transfere nem estorna o Pix automaticamente.'))return;const totpCode=prompt('Digite um novo código TOTP para confirmar o registro do reembolso:');if(!totpCode)return;setBusy(true);setError('');try{const r=await fetch(`/api/admin/orders/${id}/refund`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reason,bankRefundConfirmed:true,totpCode})});const d=await r.json();if(!r.ok)throw new Error(d.error??'Reembolso não aplicado.');await load();setSelected(null);}catch(e){setError(e instanceof Error?e.message:'Falha ao reembolsar.');}finally{setBusy(false);}}
  return <section className="admin-orders">
    <div className="filter-row"><input aria-label="Buscar código do pedido" placeholder="Código KZ-…" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/><input aria-label="Filtrar por e-mail" placeholder="E-mail do cliente" value={email} onChange={e=>setEmail(e.target.value)}/><input aria-label="Data inicial" type="date" value={from} onChange={e=>setFrom(e.target.value)}/><input aria-label="Data final" type="date" value={to} onChange={e=>setTo(e.target.value)}/><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos os estados</option>{['aguardando_pagamento','em_analise','pago','entregue','expirado','recusado','cancelado','reembolsado'].map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select><button className="button button-ghost" onClick={()=>void load().catch(e=>setError(e.message))}>Buscar</button><a className="button button-ghost" href="/api/admin/export">Exportar CSV</a></div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Produto</th><th>Valor</th><th>Status</th><th>Criado</th><th>Ações</th></tr></thead><tbody>
      {filtered.map(order=>{const profile=Array.isArray(order.kz_profiles)?order.kz_profiles[0]:order.kz_profiles;return <tr key={order.id}><td><strong>{order.code}</strong></td><td>{profile?.email??'—'}<br/><small>{order.whatsapp_jid??'WhatsApp pendente'}</small></td><td>{order.kz_order_items?.map(x=>x.product_slug).join(', ')}</td><td>{formatBRL(order.total_cents)}</td><td>{order.status.replaceAll('_',' ')}</td><td>{formatDate(order.created_at)}</td><td><button className="button button-ghost" onClick={()=>{setSelected(order.id);void receipts(order.id).catch(e=>setError(e.message));}}>Abrir</button></td></tr>})}
      {!filtered.length&&<tr><td colSpan={7}>Nenhum pedido encontrado.</td></tr>}
    </tbody></table></div>
    {selected&&<div className="modal-backdrop" role="presentation"><div className="content-card order-modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title"><div className="split-head"><h3 id="order-modal-title">Detalhes do pedido</h3><button className="button button-ghost" onClick={()=>setSelected(null)}>Fechar</button></div>
      <p>Pedido: {orders.find(o=>o.id===selected)?.code}</p><p>Criado em: {formatDate(orders.find(o=>o.id===selected)?.created_at??'')}</p><p>Pago em: {orders.find(o=>o.id===selected)?.paid_at?formatDate(orders.find(o=>o.id===selected)!.paid_at!):'—'} · Entregue em: {orders.find(o=>o.id===selected)?.delivered_at?formatDate(orders.find(o=>o.id===selected)!.delivered_at!):'—'}</p><h4>Comprovantes</h4>
      {(receiptMap[selected]??[]).map(file=><p key={file.id}><a href={file.signedUrl??'#'} target="_blank" rel="noreferrer">{file.source==='bot'?'Enviado pelo bot':'Anexado pelo admin'} · {formatDate(file.created_at)}</a><small> SHA-256: {file.sha256}</small></p>)}
      <label className="button button-ghost">Anexar comprovante recebido<input hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{const file=e.target.files?.[0];if(file)void uploadReceipt(selected,file).catch(err=>setError(err.message));}} /></label>
      <div className="form-field"><label>Confirmação manual — marque somente após conferir o extrato</label><p>O comprovante anexado não confirma o pagamento por si só.</p></div>
      <div className="form-field"><label>Código TOTP novo</label><input inputMode="numeric" value={totp} onChange={e=>setTotp(e.target.value)} maxLength={8}/></div>
      <div className="form-field"><label>Referência do extrato / transação</label><input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120}/></div>
      <div className="form-field"><label>Nota interna (opcional)</label><textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1000}/></div>
      <button className="button button-primary" disabled={busy||!/^\d{6,8}$/.test(totp)||reference.trim().length<3} onClick={()=>void action(selected,'confirm')}>{busy?'Processando…':'Conferi o valor no extrato e confirmar'}</button>
      <div className="form-field"><label>Motivo visível ao cliente para recusar</label><textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></div>
      <button className="button button-ghost" disabled={busy||reason.trim().length<5} onClick={()=>void action(selected,'refuse')}>Recusar pedido</button>
      {['pago','entregue'].includes(orders.find(o=>o.id===selected)?.status??'')&&<button className="button button-danger" disabled={busy} onClick={()=>void refund(selected)}>Registrar reembolso após devolução (TOTP)</button>}
    </div></div>}
  </section>;
}
