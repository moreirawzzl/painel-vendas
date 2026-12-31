// Servidor real em modo Vercel; Redis e Descope são servidores locais simulados.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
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
let googleReturn, descopeOAuthFailure = false;
const descope = await start(async (req, res) => {
  const url = new URL(req.url, 'http://x'), b = await read(req);
  const json = (code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/v1/auth/otp/signup-in/email') { sent.push(b.loginId); return json(200, { maskedEmail: 'x' }); }
  if (url.pathname === '/v1/auth/otp/verify/email') return b.code === '123456'
    ? json(200, { sessionJwt: 'SEGREDO-JWT', refreshJwt: 'SEGREDO-JWT', user: { userId: 'U-' + b.loginId, email: b.loginId, verifiedEmail: true } })
    : json(401, { errorCode: 'E061102' });
  if (url.pathname === '/v1/auth/oauth/authorize') {
    if (descopeOAuthFailure) return json(400, { errorCode: 'E_OAUTH_NOT_CONFIGURED', errorDescription: 'OAuth provider is not enabled' });
    googleReturn = new URL(url.searchParams.get('redirectURL') || url.searchParams.get('redirectUrl'));
    return json(200, { url: 'https://accounts.example/auth' });
  }
  if (url.pathname === '/v1/auth/oauth/exchange') return json(200, { sessionJwt: 'SEGREDO-JWT', user: { userId: 'G1', email: 'bia@example.com', OAuth: { google: true } } });
  json(404, {});
});
Object.assign(process.env, { VERCEL: '1', KV_REST_API_URL: kv, KV_REST_API_TOKEN: 'test', ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
  GOOGLE_CLIENT_ID: 'kz-test-client.apps.googleusercontent.com', OWNER_EMAILS: 'gui9451aa@gmail.com',
  DESCOPE_PROJECT_ID: 'P2aaaaaaaaaaaaaaaaaaaaaaaaaaa', NEXT_PUBLIC_DESCOPE_BASE_URL: descope });
delete process.env.SITE_ORIGIN; delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.origin === 'https://oauth2.googleapis.com') {
    const email = url.searchParams.get('id_token') === 'not-allowed' ? 'bloqueado@gmail.com' : 'gui9451aa@gmail.com';
    return new Response(JSON.stringify({ aud: process.env.GOOGLE_CLIENT_ID, email_verified: 'true', iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 3600), sub: 'google-test-subject-123', email }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return nativeFetch(input, init);
};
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
  for (const p of ['/', '/painel', '/meus-pedidos'])
    for (const [, code] of (await go(p)).text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(code);
  const missing = await go('/rota-que-nao-existe', { status: 404 });
  assert.match(missing.res.headers.get('content-type') || '', /text\/html/);
  assert.match(missing.text, /KZ CHEATS/);
  assert.match(missing.text, /404/);
  const hiddenAdmin = await go('/admin', { status: 404 });
  assert.match(hiddenAdmin.text, /KZ CHEATS/);
  const ids = readFileSync('public/index.html', 'utf8');
  for (const [, id] of ids.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.includes('id="' + id + '"'), id);
});

test('cadastro, compra, saída e novo login', async () => {
  const go = browser('10.0.0.2'), credentials = { email: 'ana@example.com', password: randomBytes(20).toString('hex') };
  values.set('kz:db', JSON.stringify({ secret: 'test-secret', pix: 'test-pix', orders: [], events: {},
    admins: [{ user: 'dono', pass: 'LEGACY_ADMIN_FIXTURE', totp: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' }],
    products: [{ id: 'p1', title: 'Produto de exemplo', word: 'exemplo', price: 2990, delivery: 'Seu link aqui', frames: [],
      text: '#ffffff', wordColor: '#f4c45a', bg: '#10141c', border: '#e0263e', bar: '#1f7a4d' }], homeSlides: [] }));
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
  assert.ok(!saved.includes('LEGACY_ADMIN_FIXTURE'), 'legacy admin pass is removed and persisted');
  assert.ok(!values.has('kz:lock'));
});

test('falha ao iniciar Google informa configuração do Descope sem vazar detalhes', async () => {
  const go = browser('10.0.0.6');
  descopeOAuthFailure = true;
  try {
    const response = await go('/api/customer/google/start', { body: {}, status: 503 });
    assert.match(response.json().error, /Google.*Descope/i);
    assert.match(response.json().error, /Approved Domains/);
    assert.doesNotMatch(response.text, /E_OAUTH_NOT_CONFIGURED|OAuth provider is not enabled/);
  } finally {
    descopeOAuthFailure = false;
  }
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

test('somente o painel administrativo oculta o caminho na barra de endereço', () => {
  const home = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../views/painel.html', import.meta.url), 'utf8');
  const orders = readFileSync(new URL('../public/pedidos.html', import.meta.url), 'utf8');
  const server = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.ok(home.includes("sessionStorage.getItem('kz:view')"));
  assert.ok(home.includes("new DOMParser()"));
  assert.ok(home.includes('href="/painel"'));
  assert.ok(!home.includes('href="/admin"'));
  assert.ok(panel.includes("sessionStorage.setItem('kz:view', 'painel')"));
  assert.ok(panel.includes("history.replaceState"));
  assert.ok(!orders.includes("sessionStorage.setItem('kz:view'"));
  assert.ok(server.includes("'/meus-pedidos'"));
});



test('painel usa apenas Google autorizado, remove /admin e mantém TOTP nas ações sensíveis', async () => {
  const blocked = browser('10.0.0.4');
  await blocked('/admin', { status: 404 });
  await blocked('/admin.html', { status: 404 });
  await blocked('/api/login', { body: { user: 'dono', pass: process.env.ADMIN_PASSWORD }, status: 404 });
  await blocked('/api/google', { body: { credential: 'not-allowed' }, status: 401 });
  await blocked('/api/admin', { status: 401 });

  const go = browser('10.0.0.5');
  const html = (await go('/painel')).text;
  for (const [, code] of html.matchAll(new RegExp('<script[^>]*>([\\s\\S]*?)</script>', 'gi'))) new vm.Script(code);
  await go('/api/google', { body: { credential: 'valid-google-token' } });
  const panel = (await go('/api/admin')).json();
  assert.equal(panel.me, 'gui9451aa@gmail.com');
  assert.ok(panel.totpSetup?.secret, 'primeiro acesso recebe configuração do autenticador após o login Google');

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...panel.totpSetup.secret].map(c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac('sha1', key).update(message).digest();
  const code = String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
  await go('/api/totp/activate', { body: { code } });
  const activated = (await go('/api/admin')).json();
  assert.equal(activated.totpSetup, null);
  assert.equal(activated.team.find(member => member.user === panel.me).ok, true);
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
