import crypto from 'node:crypto';

// As chaves ficam só no ambiente do servidor. Sem as duas, a loja continua no Pix manual.
const TOKEN = (process.env.MP_ACCESS_TOKEN || '').trim(), SECRET = (process.env.MP_WEBHOOK_SECRET || '').trim();
const API = process.env.MP_API_URL || 'https://api.mercadopago.com';
export const webhookPath = '/api/mercadopago/webhook';
export const paymentsReady = !!(TOKEN && SECRET);
export const missingKeys = [!TOKEN && 'MP_ACCESS_TOKEN', !SECRET && 'MP_WEBHOOK_SECRET'].filter(Boolean);

async function call(path, options = {}) {
  const r = await fetch(API + path, { ...options, signal: AbortSignal.timeout(8000), redirect: 'error',
    headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json', ...options.headers } });
  if (r.status === 404) return null;
  if (!r.ok) throw Error('Mercado Pago respondeu ' + r.status);
  return r.json();
}
// Horário de Brasília, no formato com fuso que a API usa.
const date = ms => new Date(ms - 3 * 36e5).toISOString().replace('Z', '-03:00');

export async function createCheckout(order, origin) {
  const back = origin + '/meus-pedidos?pedido=' + order.code, https = origin?.startsWith('https:');
  const pref = await call('/checkout/preferences', { method: 'POST', headers: { 'x-idempotency-key': crypto.randomUUID() }, body: JSON.stringify({
    items: [{ id: order.product, title: order.title, quantity: 1, currency_id: 'BRL', unit_price: order.price / 100 }],
    external_reference: order.code,
    expires: true, expiration_date_to: date(order.expiresAt),
    // Boleto e lotérica levam dias; o pedido vale 30 minutos.
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
    // O Mercado Pago só aceita endereços https (em localhost, use "Já paguei").
    ...(https && { back_urls: { success: back, pending: back, failure: back }, auto_return: 'approved', notification_url: origin + webhookPath })
  }) });
  const url = new URL(pref?.init_point);
  if (url.protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname)) throw Error('Endereço de pagamento inesperado');
  return { id: String(pref.id), url: url.href };
}
export const getPayment = id => call('/v1/payments/' + encodeURIComponent(id));
export const findPayments = async code =>
  (await call('/v1/payments/search?sort=date_created&criteria=asc&external_reference=' + encodeURIComponent(code)))?.results || [];
export const account = () => call('/users/me');

// Mesma regra do WebhookSignatureValidator do SDK oficial.
export function validSignature(req, id) {
  const parts = Object.fromEntries(String(req.headers['x-signature'] || '').split(',').map(p => p.trim().split('=')));
  if (!SECRET || !/^\d+$/.test(parts.ts || '') || !/^[0-9a-f]{64}$/.test(parts.v1 || '')) return false;
  const request = req.headers['x-request-id'];
  const text = `id:${id};${request ? `request-id:${request};` : ''}ts:${parts.ts};`;
  return crypto.timingSafeEqual(crypto.createHmac('sha256', SECRET).update(text).digest(), Buffer.from(parts.v1, 'hex'));
}

// Recebe um pagamento LIDO NA API (nunca o corpo do aviso) e atualiza o pedido. Repetir o mesmo aviso não muda nada.
export function applyPayment(db, payment) {
  const order = db.orders.find(o => o.mp && o.code === payment.external_reference);
  if (!order) return false;
  const mp = order.mp, id = String(payment.id), before = JSON.stringify(order);
  if (payment.status === 'approved') {
    const cents = Math.round(Number(payment.transaction_amount) * 100);
    if (payment.currency_id !== 'BRL' || !(cents >= order.price)) mp.alert = `Pagamento ${id} com valor ou moeda diferente do pedido`;
    else if (order.status === 'pago') {
      if (mp.payment !== id) { mp.extra = [...new Set([...(mp.extra || []), id])]; }
    } else {
      // Um Pix pago no último minuto pode ser avisado depois do prazo: o dinheiro entrou, a entrega é liberada.
      Object.assign(order, { status: 'pago', paidAt: Date.now(), by: 'Mercado Pago' });
      mp.payment = id; mp.status = 'approved'; delete mp.alert;
    }
  } else if (['refunded', 'charged_back'].includes(payment.status)) {
    if (mp.payment === id && order.status === 'pago') Object.assign(order, { status: 'estornado', refundedAt: Date.now() });
    if (mp.extra) mp.extra = mp.extra.filter(x => x !== id);
  } else if (['pendente', 'expirado'].includes(order.status)) mp.status = payment.status;
  return JSON.stringify(order) !== before;
}
// Cartão em análise: o pedido não pode vencer enquanto o Mercado Pago decide.
export const inReview = order => ['in_process', 'authorized'].includes(order.mp?.status);
