import test from 'node:test';
import assert from 'node:assert/strict';
import { customerAuth, customerForRequest, callbackPath } from '../customer-auth.mjs';

const T0 = Date.now(), origin = 'http://localhost:3000', password = 'uma-senha-de-teste';
function setup({ googleEmail = 'ana@example.com', googleId = 'G1' } = {}) {
  const db = { secret: 'x', customers: [], customerSessions: [], orders: [] }, jar = {}, sent = [];
  const ok = data => ({ ok: true, code: 200, data });
  const provider = {
    otp: {
      signUpOrIn: { email: async e => { sent.push(e); return ok({}); } },
      verify: { email: async (e, code) => code === '123456'
        ? ok({ user: { userId: 'U:' + e, email: e, verifiedEmail: true } })
        : { ok: false, code: 401, error: { errorCode: 'E061102' } } }
    },
    oauth: {
      start: { google: async url => { provider.redirect = new URL(url); return ok({ url: 'https://accounts.example/auth' }); } },
      exchange: async () => ok({ user: { userId: googleId, email: googleEmail, OAuth: { google: true } } })
    }
  };
  const call = async (path, body, { now = T0, method = 'POST', headers = {}, ip = '1.1.1.1' } = {}) => {
    const cookie = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
    const url = new URL(path.startsWith('/api') ? path : '/api/customer/' + path, origin);
    const r = await customerAuth({ req: { method, headers: { host: 'localhost:3000', origin, cookie, ...headers } }, url, db, body, ip, provider, now });
    for (const c of r.cookies) { const [k, v] = c.split(';')[0].split('='); v ? jar[k] = v : delete jar[k]; }
    return r;
  };
  const me = () => customerForRequest({ headers: { cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') } }, db);
  const google = async () => {
    await call('google/start', {});
    return call(callbackPath + '?flow=' + provider.redirect.searchParams.get('flow') + '&code=abc', null, { method: 'GET', headers: { origin: undefined } });
  };
  return { db, jar, sent, call, me, google, provider };
}

test('cadastro só cria conta e sessão depois do código', async () => {
  const s = setup(), email = 'ana@example.com';
  const r = await s.call('register', { email: ' Ana@Example.com ', password });
  assert.equal(r.status, 202);
  assert.equal(r.data.destination, 'a•••@example.com');
  assert.equal(s.db.customers.length, 0);
  assert.equal(s.me(), null);
  assert.ok(!JSON.stringify([s.db, r]).includes(password));
  assert.equal((await s.call('verify', { code: '000000' })).status, 401);
  assert.equal(s.me(), null);
  assert.equal((await s.call('verify', { code: '123456' })).status, 201);
  assert.equal(s.me().email, email);
  assert.equal((await s.call('verify', { code: '123456' })).status, 410, 'desafio não pode ser reutilizado');
  await s.call('logout', {});
  assert.equal(s.me(), null);
  assert.equal(s.db.customerSessions.length, 0);
});

test('login exige senha certa antes de enviar o código', async () => {
  const s = setup(), email = 'ana@example.com', now = T0 + 120_000;
  await s.call('register', { email, password }); await s.call('verify', { code: '123456' }); await s.call('logout', {});
  assert.equal((await s.call('login', { email, password: 'senha-errada' }, { now })).status, 401);
  assert.equal((await s.call('login', { email: 'nao@existe.com', password }, { now })).status, 401);
  assert.equal(s.sent.length, 1);
  assert.equal((await s.call('login', { email, password }, { now })).status, 202);
  assert.equal((await s.call('verify', { code: '123456' }, { now })).status, 200);
  assert.equal((await s.call('register', { email, password }, { now })).status, 409);
  assert.equal(s.db.customers.length, 1);
});

test('Google também exige o código e reconhece a mesma conta', async () => {
  const s = setup();
  const r = await s.google();
  assert.equal(r.status, 303);
  assert.equal(r.location, '/#codigo');
  assert.equal(s.me(), null);
  assert.equal((await s.call('verify', { code: '123456' })).status, 201);
  const id = s.me().id;
  await s.call('logout', {});
  s.db.pendingLogins = [];
  assert.equal((await s.google()).location, '/#codigo');
  await s.call('verify', { code: '123456' });
  assert.equal(s.me().id, id);
});

test('outra identidade Google não assume uma conta existente', async () => {
  const s = setup();
  s.db.customers.push({ id: 'a', email: 'ana@example.com', googleId: 'OUTRA', emailVerifiedAt: 1 });
  assert.equal((await s.google()).location, '/#erro-google');
  assert.equal(s.sent.length, 0);
});

test('Google descarta senha antiga de e-mail nunca confirmado', async () => {
  const s = setup();
  s.db.customers.push({ id: 'a', email: 'ana@example.com', passwordHash: 'aa', passwordSalt: 'bb' });
  await s.google(); await s.call('verify', { code: '123456' });
  assert.equal(s.me().id, 'a');
  assert.equal(s.db.customers[0].passwordHash, undefined);
});

test('retorno do Google sem o cookie do início é recusado', async () => {
  const s = setup();
  await s.call('google/start', {});
  const flow = s.provider.redirect.searchParams.get('flow');
  for (const k of Object.keys(s.jar)) delete s.jar[k];
  const r = await s.call(callbackPath + '?flow=' + flow + '&code=abc', null, { method: 'GET' });
  assert.equal(r.location, '/#erro-google');
  assert.equal(s.sent.length, 0);
});

test('cinco erros encerram a verificação', async () => {
  const s = setup();
  await s.call('register', { email: 'ana@example.com', password });
  for (let i = 0; i < 4; i++) assert.equal((await s.call('verify', { code: '000000' })).status, 401);
  assert.equal((await s.call('verify', { code: '000000' })).status, 410);
  assert.equal((await s.call('verify', { code: '123456' })).status, 410);
  assert.equal(s.db.customers.length, 0);
});

test('reenvio espera um minuto e a verificação expira em cinco', async () => {
  const s = setup();
  await s.call('register', { email: 'ana@example.com', password });
  assert.equal((await s.call('resend', {}, { now: T0 + 30_000 })).status, 429);
  assert.equal((await s.call('resend', {}, { now: T0 + 61_000 })).status, 202);
  assert.equal(s.sent.length, 2);
  assert.equal((await s.call('verify', { code: '123456' }, { now: T0 + 61_000 + 300_001 })).status, 410);
});

test('limita envios por e-mail e tentativas por IP', async () => {
  const s = setup(); let r;
  for (let i = 0; i < 6; i++) r = await s.call('register', { email: 'ana@example.com', password }, { now: T0 + i * 61_000, ip: '2.2.2.' + i });
  assert.equal(r.status, 429); assert.equal(s.sent.length, 5);
  for (let i = 0; i < 41; i++) r = await s.call('verify', { code: 'x' }, { ip: '3.3.3.3' });
  assert.equal(r.status, 429);
});

test('recusa outra origem, dados inválidos e provedor fora do ar', async () => {
  const s = setup(), email = 'ana@example.com';
  assert.equal((await s.call('register', { email, password }, { headers: { origin: 'https://golpe.example' } })).status, 403);
  assert.equal((await s.call('register', { email: 'x', password })).status, 400);
  assert.equal((await s.call('register', { email, password: 'curta' })).status, 400);
  assert.equal((await s.call('register', { email: { a: 1 }, password })).status, 400);
  s.provider.otp.signUpOrIn.email = async () => { throw Error('rede'); };
  assert.equal((await s.call('register', { email, password })).status, 503);
});

test('exclusão exige sessão confirmada e código por e-mail', async () => {
  const s = setup(), email = 'ana@example.com';
  assert.equal((await s.call('delete/start', {})).status, 401);
  await s.call('register', { email, password });
  await s.call('verify', { code: '123456' });
  const id = s.me().id;
  s.db.orders.push({ code: 'KZ-TEST', customerId: id, title: 'Produto', price: 1000 });
  assert.equal((await s.call('delete/start', {})).status, 202);
  assert.equal(s.me().id, id, 'a conta continua ativa enquanto a exclusão aguarda confirmação');
  assert.equal((await s.call('verify', { code: '000000' })).status, 401);
  assert.equal((await s.call('verify', { code: '123456' })).status, 200);
  assert.equal(s.me(), null);
  assert.equal(s.db.customers.length, 0);
  assert.equal(s.db.customerSessions.length, 0);
  assert.equal(s.db.orders.length, 1);
  assert.equal(s.db.orders[0].customerId, undefined, 'pedido permanece sem vínculo com a conta excluída');
});
