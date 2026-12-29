import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { getPaymentProvider } from '@/lib/payments';
import { formatBRL, formatDate } from '@/lib/format';
import { env } from '@/lib/env';
import { OrderStatus } from '@/components/order-status';
import { PixCopyButton } from '@/components/pix-copy-button';

export const dynamic = 'force-dynamic';
export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('/minhas-compras');
  const { id } = await params;
  const { data: order } = await user.supabase.from('kz_orders').select('id,code,status,total_cents,expires_at,created_at,refused_reason').eq('id', id).maybeSingle();
  if (!order) notFound();
  const { data: aal } = await user.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (env.KZ_REQUIRE_2FA_CHECKOUT !== 'false' && aal.currentLevel !== 'aal2') redirect(`/seguranca?next=${encodeURIComponent(`/checkout/${id}`)}`);
  const payment = order.status === 'aguardando_pagamento' ? await getPaymentProvider().createCharge({ orderCode: order.code, amountCents: Number(order.total_cents), expiresAt: order.expires_at }) : null;
  const txPhone = (env.KZ_BOT_WHATSAPP || '').replace(/\D/g, '');
  const supportPhone = env.KZ_SUPPORT_WHATSAPP.replace(/\D/g, '');
  const message = `.confirmar ${order.code}`;
  const botUrl = txPhone ? `https://wa.me/${txPhone}?text=${encodeURIComponent(message)}` : null;
  const supportUrl = `https://wa.me/${supportPhone}?text=${encodeURIComponent(`Não consegui confirmar pelo bot. Pedido ${order.code}`)}`;
  return <main className="form-shell checkout-page">
    <span className="eyebrow">Pedido criado</span><h1>Finalize seu Pix.</h1>
    <p>Este pedido expira em {formatDate(order.expires_at)}. Envie a foto do comprovante como evidência; a confirmação depende da conferência do pagamento.</p>
    <div className="content-card">
      <span className="order-code">{order.code}</span>
      <div className="checkout-total"><small>Total</small><strong>{formatBRL(order.total_cents)}</strong></div>
      <p>Status: <OrderStatus orderId={order.id} initialStatus={order.status} initialRefusedReason={order.refused_reason} /></p>
      {payment?.qrDataUrl && payment.copyPaste ? <div className="pix-panel"><img src={payment.qrDataUrl} alt="QR Code Pix" /><div><strong>Pix copia e cola</strong><p className="pix-payload">{payment.copyPaste}</p><p className="muted-note">Identificador: {payment.txid}</p></div></div> : <p>{payment?.instructions ?? 'Este pedido está em processamento.'}</p>}
      {payment?.copyPaste && <div className="copy-pix"><PixCopyButton value={payment.copyPaste} /></div>}
      {botUrl && <a className="button button-primary button-large" href={botUrl} target="_blank" rel="noreferrer">Enviar comprovante no WhatsApp</a>}
      {botUrl && <p><strong>Anexe a foto do comprovante nessa mensagem e envie.</strong></p>}
      <a className="button button-ghost" href={supportUrl} target="_blank" rel="noreferrer">Não consegui confirmar pelo bot</a>
      <p className="muted-note">Uma imagem nunca confirma automaticamente o pagamento. Com o bot indisponível, a equipe pode conferir o extrato e validar o pedido pelo painel.</p>
    </div>
    <p><Link href="/minhas-compras">Ver minhas compras</Link></p>
  </main>;
}
