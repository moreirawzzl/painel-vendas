// Servidor real em modo Vercel; Redis e Descope são servidores locais simulados.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';

const values = new Map(), sent = [], servers = [];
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
let googleReturn;
const descope = await start(async (req, res) => {
  const url = new URL(req.url, 'http://x'), b = await read(req);
  const json = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/v1/auth/otp/signup-in/email') { sent.push(b.loginId); return json(200, { maskedEmail: 'x' }); }
  if (url.pathname === '/v1/auth/otp/verify/email') return b.code === '123456'
    ? json(200, { sessionJwt: 'SEGREDO-JWT', refreshJwt: 'SEGREDO-JWT', user: { userId: 'U-' + b.loginId, email: b.loginId, verifiedEmail: true } })
    : json(401, { errorCode: 'E061102' });
  if (url.pathname === '/v1/auth/oauth/authorize') { googleReturn = new URL(url.searchParams.get('redirectURL') || url.searchParams.get('redirectUrl')); return json(200, { url: 'https://accounts.example/auth' }); }
  if (url.pathname === '/v1/auth/oauth/exchange') return json(200, { sessionJwt: 'SEGREDO-JWT', user: { userId: 'G1', email: 'bia@example.com', OAuth: { google: true } } });
  json(404, {});
});
Object.assign(process.env, { VERCEL: '1', KV_REST_API_URL: kv, KV_REST_API_TOKEN: 'test', ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
  DESCOPE_PROJECT_ID: 'P2aaaaaaaaaaaaaaaaaaaaaaaaaaa', NEXT_PUBLIC_DESCOPE_BASE_URL: descope });
delete process.env.SITE_ORIGIN; delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
const base = await start((await import('../api/index.mjs')).default);

function browser(ip) {
  const jar = {};
  return async (path, { status = 200, body } = {}) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', redirect: 'manual', body: body && JSON.stringify(body), headers: {
      'content-type': 'application/json', 'x-forwarded-for': ip, origin: base.replace('http:', 'https:'), cookie: Object.entries(jar).map(x => x.join('=')).join('; ') } });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0].split('=');
      assert.match(k, /^(__Host-|sid$)/); assert.match(c, /HttpOnly/); assert.match(c, /Secure/);
      v ? jar[k] = v : delete jar[k];
    }
    const text = await res.text();
    assert.equal(res.status, status, path + ' ' + text.slice(0, 200));
    assert.ok(!text.includes('SEGREDO-JWT'));
    return { text, res, json: () => JSON.parse(text) };
  };
}

test('páginas carregam com JavaScript válido', async () => {
  const go = browser('10.0.0.1');
  for (const p of ['/', '/admin', '/meus-pedidos'])
    for (const [, code] of (await go(p)).text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(code);
  const ids = readFileSync('public/index.html', 'utf8');
  for (const [, id] of ids.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.includes('id="' + id + '"'), id);
});

test('cadastro, compra, saída e novo login', async () => {
  const go = browser('10.0.0.2'), credentials = { email: 'ana@example.com', password: randomBytes(20).toString('hex') };
  await go('/api/customer/register', { body: credentials, status: 202 });
  assert.equal((await go('/api/customer/pending')).json().destination, 'a•••@example.com');
  assert.equal((await go('/api/me')).json().user, null);
  await go('/api/my-orders', { status: 401 });
  await go('/api/customer/verify', { body: { code: '000000' }, status: 401 });
  await go('/api/customer/verify', { body: { code: '123456' }, status: 201 });
  assert.equal((await go('/api/me')).json().user.email, credentials.email);
  const [product] = (await go('/api/products')).json();
  const order = (await go('/api/buy', { body: { id: product.id } })).json();
  await go('/api/customer/logout', { body: {} });
  await go('/api/my-orders', { status: 401 });
  await go('/api/customer/login', { body: credentials, status: 202 });
  await go('/api/customer/verify', { body: { code: '123456' } });
  assert.equal((await go('/api/my-orders')).json().orders[0].code, order.code);
  const saved = values.get('kz:db');
  assert.ok(!saved.includes(credentials.password) && !saved.includes('SEGREDO-JWT') && !saved.includes(process.env.ADMIN_PASSWORD));
  assert.ok(!values.has('kz:lock'));
});

test('retorno do Google é gravado e leva à tela do código', async () => {
  const go = browser('10.0.0.3');
  await go('/api/customer/google/start', { body: {} });
  const back = await go(googleReturn.pathname + googleReturn.search + '&code=abc', { status: 303 });
  assert.equal(back.res.headers.get('location'), '/#codigo');
  assert.equal(sent.at(-1), 'bia@example.com');
  await go('/api/customer/verify', { body: { code: '123456' }, status: 201 });
  assert.equal((await go('/api/me')).json().user.email, 'bia@example.com');
});

test('rotas antigas sem código não existem mais; painel continua com 2FA', async () => {
  const go = browser('10.0.0.4');
  await go('/api/customer/google', { body: { credential: 'x' }, status: 404 });
  assert.equal((await go('/api/login', { body: { user: 'dono', pass: process.env.ADMIN_PASSWORD } })).json().need, 'setup');
  await go('/api/admin', { status: 401 });
});

test('exclusão de conta exige OTP e mantém pedidos sem vínculo', async () => {
  const go = browser('10.0.0.5'), credentials = { email: 'excluir@example.com', password: randomBytes(20).toString('hex') };
  await go('/api/customer/register', { body: credentials, status: 202 });
  const { user } = (await go('/api/customer/verify', { body: { code: '123456' }, status: 201 })).json();
  const [product] = (await go('/api/products')).json();
  const { code } = (await go('/api/buy', { body: { id: product.id } })).json();
  await go('/api/customer/delete/start', { body: {}, status: 202 });
  await go('/api/customer/verify', { body: { code: '123456' }, status: 200 });
  assert.equal((await go('/api/me')).json().user, null);
  const saved = JSON.parse(values.get('kz:db'));
  assert.equal(saved.customers.some(c => c.email === credentials.email), false);
  const order = saved.orders.find(o => o.code === code);
  assert.ok(order, 'o pedido continua registrado');
  assert.equal(order.customerId, undefined);
  assert.equal(saved.customerSessions.some(session => session.customerId === user.id), false);
});
