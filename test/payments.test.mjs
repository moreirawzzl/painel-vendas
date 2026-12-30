// Servidor real em modo Vercel; Redis e Mercado Pago são servidores locais simulados.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';

const values = new Map(), payments = new Map(), prefs = [], servers = [];
let mpDown = false;
const start = async fn => { const s = http.createServer(fn); servers.push(s); s.listen(0, '127.0.0.1'); await once(s, 'listening'); return 'http://127.0.0.1:' + s.address().port; };
const read = async req => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; };
after(() => servers.forEach(s => { s.close(); s.closeAllConnections(); }));
const kv = await start(async (req, res) => {
  const [op, key, v, ...flags] = await read(req); let result = null;
  if (op === 'SET' && !(flags.includes('NX') && values.has(key))) { values.set(key, v); result = 'OK'; }
  else if (op === 'GET') result = values.get(key) ?? null;
  else if (op === 'DEL') result = Number(values.delete(key));
  res.end(JSON.stringify({ result }));
});
const TOKEN = 'APP_USR-' + randomBytes(12).toString('hex'), SECRET = randomBytes(24).toString('hex');
const mp = await start(async (req, res) => {
  const url = new URL(req.url, 'http://x'), b = await read(req);
  const json = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (mpDown) return json(500, {});
  if (req.headers.authorization !== 'Bearer ' + TOKEN) return json(401, {});
  if (url.pathname === '/checkout/preferences') { prefs.push(b); return json(201, { id: 'pref-' + prefs.length, init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=' + prefs.length }); }
  if (url.pathname === '/v1/payments/search') return json(200, { results: [...payments.values()].filter(p => p.external_reference === url.searchParams.get('external_reference')) });
  const p = payments.get(url.pathname.split('/').pop());
  json(p ? 200 : 404, p || {});
});
Object.assign(process.env, { VERCEL: '1', KV_REST_API_URL: kv, KV_REST_API_TOKEN: 'test', ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
  MP_ACCESS_TOKEN: TOKEN, MP_WEBHOOK_SECRET: SECRET, MP_API_URL: mp, SITE_ORIGIN: 'https://loja.example' });
const base = await start((await import('../api/index.mjs')).default);

const store = () => JSON.parse(values.get('kz:db'));
const change = fn => { const db = store(); fn(db); values.set('kz:db', JSON.stringify(db)); };
const orderOf = code => store().orders.find(o => o.code === code);
let people = 0;
async function client() {
  const n = ++people, proof = randomBytes(32).toString('hex'), ip = '10.1.0.' + n;
  await fetch(base + '/api/products');
  change(db => {
    if (!db.products.some(p => p.id === 'real')) db.products.push({ id: 'real', title: 'Pack Real', price: 4990, delivery: 'https://entrega.example/segredo', frames: [] });
    db.customers.push({ id: 'c' + n, email: `c${n}@example.com`, createdAt: 1, emailVerifiedAt: 1 });
    db.customerSessions.push({ tokenHash: createHash('sha256').update(proof).digest('hex'), customerId: 'c' + n, createdAt: 1, expiresAt: Date.now() + 1e7, verified: true });
  });
  return async (path, body, status = 200) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie: '__Host-kz_customer=' + proof } });
    const text = await r.text(); assert.equal(r.status, status, path + ' ' + text.slice(0, 200));
    return JSON.parse(text);
  };
}
let nextId = 1000;
const pay = (code, extra = {}) => { const p = { id: ++nextId, status: 'approved', external_reference: code, transaction_amount: 49.9, currency_id: 'BRL', ...extra }; payments.set(String(p.id), p); return p; };
async function notify(id, { secret = SECRET, signedId = id, type = 'payment' } = {}) {
  const ts = String(Date.now()), rid = randomBytes(8).toString('hex');
  const v1 = createHmac('sha256', secret).update(`id:${signedId};request-id:${rid};ts:${ts};`).digest('hex');
  return (await fetch(`${base}/api/mercadopago/webhook?data.id=${id}&type=${type}`, { method: 'POST', body: JSON.stringify({ type, data: { id: String(id) } }),
    headers: { 'content-type': 'application/json', 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': rid } })).status;
}

test('compra cria o pagamento certo e só entrega depois do aviso assinado', async () => {
  const go = await client(), o = await go('/api/buy', { id: 'real', price: 1 }), pref = prefs.at(-1);
  assert.equal(new URL(o.payUrl).hostname, 'www.mercadopago.com.br'); assert.equal(o.pix, undefined);
  assert.equal(pref.items[0].unit_price, 49.9); assert.equal(pref.external_reference, o.code);
  assert.equal(pref.notification_url, 'https://loja.example/api/mercadopago/webhook');
  assert.equal(Date.parse(pref.expiration_date_to), o.expiresAt);
  let [mine] = (await go('/api/my-orders')).orders;
  assert.equal(mine.payUrl, o.payUrl); assert.equal(mine.delivery, null); assert.equal(mine.pixKey, null);
  const p = pay(o.code);
  assert.equal(await notify(p.id), 200);
  [mine] = (await go('/api/my-orders')).orders;
  assert.equal(mine.status, 'pago'); assert.equal(mine.delivery, 'https://entrega.example/segredo');
  const paidAt = orderOf(o.code).paidAt;
  assert.equal(await notify(p.id), 200);
  assert.equal(orderOf(o.code).paidAt, paidAt); assert.equal(orderOf(o.code).mp.extra, undefined);
  assert.ok(!values.get('kz:db').includes(TOKEN) && !values.get('kz:db').includes(SECRET)); 
  // A trava é solta logo depois da resposta.
  for (let i = 0; i < 40 && values.has('kz:lock'); i++) await new Promise(r => setTimeout(r, 25));
  assert.ok(!values.has('kz:lock'));
});

test('aviso falso, valor menor e moeda errada não liberam a entrega', async () => {
  const go = await client(), { code } = await go('/api/buy', { id: 'real' });
  const p = pay(code);
  assert.equal(await notify(p.id, { secret: 'errado' }), 401);
  assert.equal(await notify(p.id, { signedId: 1 }), 401);
  assert.equal((await fetch(base + '/api/mercadopago/webhook?data.id=' + p.id + '&type=payment', { method: 'POST' })).status, 401);
  assert.equal(orderOf(code).status, 'pendente');
  payments.delete(String(p.id));
  assert.equal(await notify(pay(code, { transaction_amount: 0.01 }).id), 200);
  assert.equal(await notify(pay(code, { currency_id: 'ARS' }).id), 200);
  assert.equal(orderOf(code).status, 'pendente'); assert.match(orderOf(code).mp.alert, /diferente/);
  assert.equal(await notify(123456), 200); // botão "Simular" do painel: pagamento inexistente
});

test('"Já paguei" confirma sem o aviso, só para o dono do pedido', async () => {
  const go = await client(), other = await client(), { code } = await go('/api/buy', { id: 'real' });
  assert.equal((await go('/api/payment/check', { code })).status, 'pendente');
  pay(code, { status: 'rejected' }); pay(code);
  await other('/api/payment/check', { code }, 404);
  assert.equal((await go('/api/payment/check', { code })).status, 'pago');
});

test('análise não vence; pagamento após o prazo vale; estorno tira a entrega', async () => {
  const go = await client(), late = () => change(db => { for (const o of db.orders) if (o.status === 'pendente') o.expiresAt = 1; });
  const a = await go('/api/buy', { id: 'real' }), p = pay(a.code, { status: 'in_process' });
  await notify(p.id); late();
  let mine = (await go('/api/my-orders')).orders.find(o => o.code === a.code);
  assert.equal(mine.status, 'pendente'); assert.equal(mine.review, true);
  p.status = 'approved'; await notify(p.id); assert.equal(orderOf(a.code).status, 'pago');
  const b = await go('/api/buy', { id: 'real' }); late();
  assert.equal((await go('/api/my-orders')).orders.find(o => o.code === b.code).status, 'expirado');
  await notify(pay(b.code).id); assert.equal(orderOf(b.code).status, 'pago');
  const second = pay(a.code); await notify(second.id); assert.deepEqual(orderOf(a.code).mp.extra, [String(second.id)]);
  second.status = 'refunded'; await notify(second.id);
  assert.equal(orderOf(a.code).status, 'pago'); assert.deepEqual(orderOf(a.code).mp.extra, []);
  p.status = 'charged_back'; await notify(p.id);
  mine = (await go('/api/my-orders')).orders.find(o => o.code === a.code);
  assert.equal(mine.status, 'estornado'); assert.equal(mine.delivery, null);
});

test('Mercado Pago fora do ar não cria pedido e pede novo aviso; exemplo não é vendido', async () => {
  const go = await client(), before = store().orders.length;
  await go('/api/buy', { id: 'demo0' }, 409);
  mpDown = true;
  try { await go('/api/buy', { id: 'real' }, 502); assert.equal(await notify(1), 502); } finally { mpDown = false; }
  assert.equal(store().orders.length, before);
  assert.equal((await go('/api/config')).payments, 'mercadopago');
});
