import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { customerAuth, customerForRequest, callbackPath, identity, originFor } from './customer-auth.mjs';
import { paymentsReady, missingKeys, webhookPath, createCheckout, getPayment, findPayments, account, validSignature, applyPayment, inReview } from './payments.mjs';

const DB = 'data/db.json', SUPPORT = '5511978912732', BOT_CONFIRM = '5511978986345', ORDER_TTL = 30 * 60 * 1000;
const rnd = n => crypto.randomBytes(n).toString('hex');
const freshHomeSlides = () => [
  { id: 'kz-home-1', title: 'SEU PRÓXIMO MOD COMEÇA AQUI', text: 'Explore os destaques da KZ CHEATS e encontre o conteúdo certo para o seu jogo.', image: '', button: 'Conhecer produtos', href: '#produtos' },
  { id: 'kz-home-2', title: 'ESCOLHA O QUE COMBINA COM VOCÊ', text: 'Uma seleção de opções para diferentes jogos e estilos.', image: '', button: 'Ver produtos', href: '#produtos' },
  { id: 'kz-home-3', title: 'FIQUE DE OLHO NAS NOVIDADES', text: 'Acompanhe os destaques e novidades publicados pela equipe KZ.', image: '', button: 'Explorar agora', href: '#produtos' }
];
const safeHomeImage = value => {
  try { const u = new URL(String(value || '').trim()); return u.protocol === 'https:' ? u.href.slice(0, 1200) : ''; } catch { return ''; }
};
const safeHomeLink = value => {
  const v = String(value || '#produtos').trim().slice(0, 600);
  if (/^#[A-Za-z][\w-]*$/.test(v)) return v;
  try { const u = new URL(v); return u.protocol === 'https:' ? u.href : '#produtos'; } catch { return '#produtos'; }
};
const cleanHomeSlides = value => (Array.isArray(value) ? value : []).slice(0, 8).map((item, i) => ({
  id: /^[\w-]{1,48}$/.test(String(item?.id || '')) ? String(item.id) : 'home-' + i,
  title: String(item?.title || '').trim().slice(0, 90),
  text: String(item?.text || '').trim().slice(0, 280),
  image: safeHomeImage(item?.image),
  button: String(item?.button || 'Ver produtos').trim().slice(0, 40) || 'Ver produtos',
  href: safeHomeLink(item?.href)
})).filter(item => item.title);

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const KV = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, KT = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const VERCEL = !!process.env.VERCEL;
const catalogOnly = VERCEL && (!KV || !KT);
const redis = async (...c) => { const j = await (await fetch(KV, { method: 'POST', headers: { authorization: 'Bearer ' + KT }, body: JSON.stringify(c), signal: AbortSignal.timeout(8000) })).json(); if (j.error) throw Error(j.error); return j.result; };
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
// E-mails com acesso total ao painel: definidos só no ambiente, nunca no código.
const owners = () => (process.env.OWNER_EMAILS || '').toLowerCase().split(/[,;\s]+/).filter(e => e.includes('@'));
const isOwner = user => user === 'dono' || owners().includes(user);
let db, dirty = false;
const fresh = () => ({
  secret: rnd(32), pix: 'CONFIGURE-SUA-CHAVE-PIX', orders: [], events: {},
  admins: [{ user: 'dono', totp: [...crypto.randomBytes(32)].map(b => B32[b % 32]).join('') }],
  products: [{ id: 'p1', title: 'Produto de exemplo', word: 'exemplo', price: 2990, delivery: 'Seu link aqui', frames: [],
    text: '#f4f7fb', wordColor: '#f4c45a', bg: '#10141c', border: '#e0263e', bar: '#1f7a4d' }],
  homeSlides: freshHomeSlides()
});
const init = d => {
  d ??= fresh();
  d.customers ??= []; d.customerSessions ??= []; d.sessions ??= [];
  if (d.products.length === 1 && d.products[0].title === 'Produto de exemplo') d.products = [['Pack Inferno',4990],['Pack Rubi',2990],['Kit Carmesim',3990],['Combo Vulcão',7990],['Passe VIP',9990],['Pack Noturno',1990]]
  .map(([title, price], i) => ({ id: 'demo' + i, demo: true, title, word: title.split(' ')[1], price, delivery: 'Entrega de demonstração', frames: [], text: '#ffffff', wordColor: '#e61c2b', bg: '#12070a', border: '#32141a', bar: '#e61c2b' }));
  d.homeSlides = cleanHomeSlides(d.homeSlides ?? freshHomeSlides());
  for (const a of d.admins) {
    a.totp ||= secret();
    if (Object.hasOwn(a, 'pass')) { delete a.pass; save(); }
  }
  for (const user of owners()) if (!d.admins.some(a => a.user === user)) { d.admins.push({ user, totp: secret() }); save(); }
  return d;
};
const save = () => { dirty = true; };
const load = async () => {
  if (!KV) { if (VERCEL) throw Error('Configure o Upstash Redis'); db ??= init(fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB)) : null); return; }
  let raw = await redis('GET', 'kz:db');
  if (!raw) { await redis('SET', 'kz:db', JSON.stringify(init()), 'NX'); raw = await redis('GET', 'kz:db'); }
  db = init(JSON.parse(raw));
};
const flush = async () => {
  if (!dirty) return; dirty = false;
  if (KV) return redis('SET', 'kz:db', JSON.stringify(db));
  fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB);
};
const hits = new Map();
const limit = (key, max, ms) => {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < ms);
  list.push(now); hits.set(key, list);
  return list.length > max;
};
const totp = (secret, step) => {
  const bits = [...secret].map(c => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
};
const secret = () => [...crypto.randomBytes(32)].map(b => B32[b % 32]).join('');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a), 'hex'), Buffer.from(sha(b), 'hex'));
// Cada código vale uma vez só; 6 erros seguidos bloqueiam a conta por 15 minutos.
const okTotp = (a, code) => {
  const now = Date.now();
  if (a.lockedUntil > now) return false;
  const s = Math.floor(now / 3e4);
  const step = [s - 1, s, s + 1].find(x => x > (a.lastStep || 0) && same(totp(a.totp, x), code));
  if (step === undefined) {
    a.fails = (a.fails || 0) + 1;
    if (a.fails >= 6) { a.fails = 0; a.lockedUntil = now + 9e5; }
    save(); return false;
  }
  a.lastStep = step; a.fails = 0; save(); return true;
};
const googleEmail = async credential => {
  if (typeof credential !== 'string' || !credential || credential.length > 8192 || !process.env.GOOGLE_CLIENT_ID) return null;
  try {
    const response = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential), { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const t = await response.json();
    const email = typeof t.email === 'string' ? t.email.trim().toLowerCase() : '';
    const issuerOk = ['accounts.google.com', 'https://accounts.google.com'].includes(t.iss);
    const exp = Number(t.exp);
    const emailOk = new RegExp('^[^\\s@<>;,]+@[^\\s@<>;,]+\\.[^\\s@<>;,]+$').test(email);
    return t.aud === process.env.GOOGLE_CLIENT_ID && t.email_verified === 'true' && issuerOk && Number.isFinite(exp) &&
      exp > Math.floor(Date.now() / 1000) && typeof t.sub === 'string' && t.sub.length >= 10 && emailOk ? email : null;
  } catch { return null; }
};
const body = (req, max = 6e6) => req.parsed !== undefined ? Promise.resolve(req.parsed) : req.body !== undefined ? Promise.resolve(req.body) : new Promise((ok, no) => {
  let s = '';
  req.on('data', d => { s += d; if (s.length > max) { no(Error('grande')); req.destroy(); } });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } });
});
const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff';
const img = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v);
const pub = ({ delivery, video, affiliateUrl, ...p }) => ({ ...p, video: !!video, hasAffiliate: !!affiliateUrl, sold: db.orders.filter(o => o.product === p.id && o.status === 'pago').length });
const expirePendingOrders = () => {
  const now = Date.now();
  let changed = false;
  for (const order of db.orders) {
    if (order.status === 'pendente' && !inReview(order) && now >= (order.expiresAt || order.at + ORDER_TTL)) {
      order.status = 'expirado';
      order.expiredAt = now;
      changed = true;
    }
  }
  if (changed) save();
};

function stats() {
  const now = Date.now(), sp = new Date(now - 3 * 36e5);
  const y = sp.getUTCFullYear(), m = sp.getUTCMonth(), d = sp.getUTCDate();
  const paid = db.orders.filter(o => o.status === 'pago');
  const sum = from => paid.filter(o => o.paidAt >= from).reduce((a, o) => a + o.price, 0);
  const days = Array(d).fill(0);
  for (const o of paid) { const x = new Date(o.paidAt - 3 * 36e5); if (x.getUTCMonth() === m && x.getUTCFullYear() === y) days[x.getUTCDate() - 1] += o.price; }
  return { team: db.admins.length, hour: sum(now - 36e5), day: sum(Date.UTC(y, m, d, 3)),
    week: sum(now - 7 * 864e5), month: sum(Date.UTC(y, m, 1, 3)), days };
}

const run = async (req, res) => {
  const url = new URL(req.url, 'http://x'), path = url.pathname, ip = VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',')[0] : req.socket.remoteAddress;
  const mutates = req.method === 'POST' || path === callbackPath;
  const send = async (code, data, type = 'application/json', head = {}) => {
    if (mutates || !KV) await flush();
    res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'cache-control': 'no-store', 'referrer-policy': 'strict-origin-when-cross-origin',
      'content-security-policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'", ...head });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  try {
    if (req.method === 'GET' && path === '/favicon.svg') return send(200, fs.readFileSync('public/favicon.svg'), 'image/svg+xml', { 'cache-control': 'public, max-age=86400' });
    if (['/admin', '/admin/', '/admin.html', '/painel.html'].includes(path)) return send(404, { error: 'Não encontrado' });
    if (req.method === 'GET' && ['/', '/painel', '/loja', '/meus-pedidos'].includes(path)) {
      const file = ({ '/': 'public/index.html', '/painel': 'views/painel.html', '/loja': 'public/index.html', '/meus-pedidos': 'public/pedidos.html' })[path];
      return send(200, fs.readFileSync(file), 'text/html', path === '/painel' ? { 'x-robots-tag': 'noindex, nofollow, noarchive' } : {});
    }
    // URLs de páginas desconhecidas recebem o 404 visual da KZ; rotas de API mantêm respostas JSON.
    if (req.method === 'GET' && !path.startsWith('/api/'))
      return send(404, fs.readFileSync('public/404.html', 'utf8'), 'text/html');
    if (!req.payment && limit(ip + 'all', 120, 6e4)) return send(429, { error: 'Muitas requisições' });
    // Until the store has persistent storage, serve only the built-in catalogue.
    if (catalogOnly) {
      if (req.method === 'GET') {
        if (path === '/api/config') return send(200, { google: null, customerAuth: false, catalogOnly: true, homeSlides: freshHomeSlides() });
        if (path === '/api/me') return send(200, { user: null });
        if (path === '/api/products') {
          db ??= init();
          return send(200, db.products.map(pub));
        }
      }
      return send(503, { error: 'Loja em demonstração. Acesso e pedidos ainda não estão disponíveis.', catalogOnly: true });
    }
    dirty = false;
    await load();
    if (req.payment) { if (applyPayment(db, req.payment)) save(); return await send(200, {}); }
    expirePendingOrders();
    if (req.method === 'GET' && path === '/api/products') return send(200, db.products.map(pub));
    if (req.method === 'GET' && path === '/api/order') {
      const o = db.orders.find(o => o.code === url.searchParams.get('code') && o.token === url.searchParams.get('token'));
      if (!o) return send(404, { error: 'Não encontrado' });
      return send(200, { status: o.status, expiresAt: o.expiresAt || o.at + ORDER_TTL, delivery: o.status === 'pago' ? o.delivery || db.products.find(p => p.id === o.product)?.delivery : null });
    }
    const sid = sha(/(?:^|; )sid=(\w+)/.exec(req.headers.cookie || '')?.[1]);
    const admin = db.sessions.find(x => x.h === sid);
    const logged = admin && admin.until > Date.now() && db.admins.some(a => a.user === admin.user);
    const customer = customerForRequest(req, db);
    if (req.method === 'GET' && path === '/api/affiliate') {
      if (!customer) return send(401, { error: 'Entre ou crie uma conta para acessar esta oferta.' });
      const p = db.products.find(item => item.id === url.searchParams.get('id'));
      if (!p?.affiliateUrl) return send(404, { error: 'Oferta não encontrada.' });
      return send(302, '', 'text/plain', { location: p.affiliateUrl, 'cache-control': 'no-store' });
    }
    if (req.method === 'GET' && path === '/api/me')
      return send(200, { user: customer ? { id: customer.id, email: customer.email, createdAt: customer.createdAt } : null });
    if (req.method === 'GET' && path === '/api/my-orders') {
      if (!customer) return send(401, { error: 'Entre na sua conta para ver seus pedidos.' });
      const orders = db.orders.filter(o => o.customerId === customer.id).sort((a,b) => b.at-a.at).map(o => ({
        code: o.code, title: o.title, price: o.price, status: o.status, at: o.at, paidAt: o.paidAt || null,
        expiresAt: o.expiresAt || o.at + ORDER_TTL, method: o.mp ? 'mercadopago' : 'pix', payUrl: o.status === 'pendente' && !inReview(o) ? o.mp?.url || null : null, review: o.status === 'pendente' && inReview(o),
        pixKey: !o.mp && o.status === 'pendente' && (o.pixKey || db.pix) !== 'CONFIGURE-SUA-CHAVE-PIX' ? (o.pixKey || db.pix) : null,
        delivery: o.status === 'pago' ? (o.delivery || db.products.find(p => p.id === o.product)?.delivery || null) : null
      }));
      return send(200, { orders });
    }
    if (req.method === 'GET' && path === '/api/config') return send(200, { google: process.env.GOOGLE_CLIENT_ID || null, customerAuth: !!identity, payments: paymentsReady ? 'mercadopago' : 'pix', homeSlides: cleanHomeSlides(db.homeSlides) });
    if (path.startsWith('/api/customer/')) {
      const json = req.headers['content-type']?.startsWith('application/json');
      if (req.method === 'POST' && !json) return send(415, { error: 'Formato inválido.' });
      const result = await customerAuth({ req, url, db, ip, body: req.method === 'POST' ? await body(req) : null });
      if (mutates) save();
      return send(result.status, result.data, 'application/json', { 'set-cookie': result.cookies, ...(result.location && { location: result.location }) });
    }
    if (req.method === 'GET' && path === '/api/admin') {
      if (!logged) return send(401, { error: 'Entre' });
      const me = db.admins.find(a => a.user === admin.user);
      return send(200, { stats: stats(), products: db.products, homeSlides: cleanHomeSlides(db.homeSlides), orders: db.orders.map(({ token, ...o }) => o).reverse(), pix: db.pix, mercadoPago: { ready: paymentsReady, missing: missingKeys, webhook: (originFor(req) || '') + webhookPath }, events: Object.keys(db.events), me: admin.user, owner: isOwner(admin.user), team: db.admins.map(a => ({ user: a.user, ok: !!a.ok, owner: isOwner(a.user) })), totpSetup: me && !me.ok ? { secret: me.totp, uri: `otpauth://totp/KZ:${encodeURIComponent(me.user)}?secret=${me.totp}&issuer=KZ` } : null });
    }
    if (req.method === 'POST' && path === '/api/video') {
      const p = logged && db.products.find(x => x.id === url.searchParams.get('id'));
      if (!p || VERCEL || req.headers['content-type'] !== 'video/mp4') return send(400, { error: VERCEL ? 'Na Vercel, cole o link https do vídeo.' : 'Envio não permitido' });
      fs.mkdirSync('data/videos', { recursive: true });
      const tmp = 'data/videos/' + p.id + '.tmp'; let size = 0;
      await pipeline(req, async function* (src) { for await (const c of src) { if ((size += c.length) > 300e6) throw Error('grande'); yield c; } }, fs.createWriteStream(tmp));
      fs.renameSync(tmp, 'data/videos/' + p.id); p.video = 'local'; save();
      return send(200, {});
    }
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return send(404, { error: 'Nada aqui' });
    const b = await body(req);
    if (path === '/api/event') {
      if (!['view', 'click'].includes(b.type) || !db.products.some(p => p.id === b.id)) return send(400, {});
      const hash = crypto.createHmac('sha256', db.secret).update(ip).digest('hex').slice(0, 16);
      const key = [b.type, b.id, hash, new Date().toISOString().slice(0, 10)].join('|');
      if (!db.events[key]) { db.events[key] = 1; save(); }
      return send(200, {});
    }
    if (path === '/api/buy') {
      if (!customer) return send(401, { error: 'Entre ou crie uma conta para continuar a compra.' });
      if (limit(ip + 'buy', 5, 6e5)) return send(429, { error: 'Aguarde alguns minutos' });
      const p = db.products.find(p => p.id === b.id);
      if (!p) return send(404, { error: 'Produto não existe' });
      if (paymentsReady && p.demo) return send(409, { error: 'Este item é só um exemplo e não está à venda.' });
      const code = 'KZ-' + rnd(4).toUpperCase(), token = rnd(16);
      const at = Date.now();
      const order = { code, token, customerId: customer.id, product: p.id, title: p.title, price: p.price, status: 'pendente', at, expiresAt: at + ORDER_TTL };
      if (paymentsReady) {
        try { order.mp = await createCheckout(order, originFor(req)); }
        catch (e) { console.error('Mercado Pago (criar pagamento):', e.message); return send(502, { error: 'O pagamento está indisponível agora. Tente novamente em instantes.' }); }
        db.orders.push(order); save();
        return send(200, { code, token, price: p.price, payUrl: order.mp.url, support: SUPPORT, expiresAt: order.expiresAt });
      }
      db.orders.push({ ...order, pixKey: db.pix }); save();
      return send(200, { code, token, price: p.price, pix: db.pix, support: SUPPORT, botNumber: BOT_CONFIRM, expiresAt: at + ORDER_TTL });
    }
    // "Já paguei" e volta do Mercado Pago: consulta direto na API, caso o aviso automático atrase.
    if (path === '/api/payment/check') {
      if (!customer) return send(401, { error: 'Entre na sua conta para ver seus pedidos.' });
      const o = db.orders.find(o => o.code === b.code && o.customerId === customer.id);
      if (!o?.mp || !paymentsReady) return send(404, { error: 'Pedido não encontrado' });
      if (['pendente', 'expirado'].includes(o.status)) {
        if (limit(customer.id + 'check', 10, 6e4)) return send(429, { error: 'Aguarde um minuto e tente de novo.' });
        try { for (const payment of await findPayments(o.code)) if (applyPayment(db, payment)) save(); }
        catch (e) { console.error('Mercado Pago (consultar):', e.message); return send(502, { error: 'Não foi possível consultar o pagamento agora.' }); }
      }
      return send(200, { status: o.status, review: o.status === 'pendente' && inReview(o) });
    }
    if (path === '/api/login') return send(404, { error: 'Não encontrado' });
    if (path === '/api/google') {
      if (req.method !== 'POST') return send(405, { error: 'Método inválido' });
      if (!process.env.GOOGLE_CLIENT_ID) return send(503, { error: 'Login Google não configurado no servidor.' });
      if (limit(ip + 'login', 10, 3e5)) return send(429, { error: 'Muitas tentativas. Aguarde 5 minutos.' });
      const email = await googleEmail(b.credential);
      const account = email && db.admins.find(a => a.user === email);
      if (!account) return send(401, { error: 'Esta conta Google não tem acesso ao painel.' });
      const id = rnd(32);
      db.sessions = db.sessions.filter(x => x.until > Date.now() && x.user !== account.user);
      db.sessions.push({ h: sha(id), user: account.user, until: Date.now() + 36e5 });
      save();
      return send(200, {}, 'application/json', { 'set-cookie': `sid=${id}; ${VERCEL ? 'Secure; ' : ''}HttpOnly; SameSite=Strict; Path=/; Max-Age=3600` });
    }
    if (!logged) return send(401, { error: 'Entre' });
    if (path === '/api/totp/activate') {
      if (req.method !== 'POST') return send(405, { error: 'Método inválido' });
      const account = db.admins.find(a => a.user === admin.user);
      if (!account) return send(403, { error: 'Conta sem acesso ao painel' });
      if (account.ok) return send(409, { error: 'O autenticador já está ativo.' });
      if (!okTotp(account, b.code)) return send(401, { error: 'Código inválido. Confira o horário e tente novamente.' });
      account.ok = true; save();
      return send(200, {});
    }
    if (path === '/api/home-slides') {
      if (!Array.isArray(b.slides) || b.slides.length > 8) return send(400, { error: 'Envie até 8 destaques.' });
      if (b.slides.some(item => String(item?.title || '').trim().length > 90 || String(item?.text || '').length > 280 || String(item?.image || '').length > 1200 || String(item?.button || '').length > 40)) return send(400, { error: 'Revise os limites de texto e foto dos destaques.' });
      db.homeSlides = cleanHomeSlides(b.slides);
      save();
      return send(200, { homeSlides: db.homeSlides });
    }
    if (path === '/api/logout') { db.sessions = db.sessions.filter(x => x !== admin); save(); return send(200, {}); }
    if (path === '/api/team') {
      const email = String(b.email).trim().toLowerCase();
      if (!isOwner(admin.user)) return send(403, { error: 'Só o dono altera a equipe' });
      if (isOwner(email)) return send(400, { error: 'Esse acesso é definido no servidor' });
      if (!/^[^@\s]+@gmail\.com$/.test(email)) return send(400, { error: 'Informe um Gmail válido' });
      if (!okTotp(db.admins.find(a => a.user === admin.user), b.otp)) return send(401, { error: 'Código 2FA incorreto ou já usado' });
      db.sessions = db.sessions.filter(s => s.user !== email);
      db.admins = db.admins.filter(a => a.user !== email);
      if (!b.remove) db.admins.push({ user: email, totp: secret() });
      save(); return send(200, {});
    }
    if (path === '/api/payment/test') {
      if (!isOwner(admin.user)) return send(403, { error: 'Só o dono testa a conexão' });
      if (!paymentsReady) return send(400, { error: 'Falta configurar: ' + missingKeys.join(', ') });
      try { const a = await account(); return send(200, { name: String(a?.nickname || a?.id || '') }); }
      catch { return send(502, { error: 'O Mercado Pago recusou a chave ou não respondeu. Confira o MP_ACCESS_TOKEN.' }); }
    }
    if (path === '/api/pix' && !isOwner(admin.user)) return send(403, { error: 'Só o dono altera a chave Pix' });
    if (['/api/confirm', '/api/pix', '/api/product/delete'].includes(path) && !okTotp(db.admins.find(a => a.user === admin.user), b.otp)) return send(401, { error: 'Código 2FA incorreto ou já usado' });
    if (path === '/api/product/delete') {
      const p = db.products.find(x => x.id === b.id);
      if (!p) return send(404, { error: 'Produto não existe' });
      for (const o of db.orders) if (o.product === p.id) o.delivery = p.delivery;
      db.products = db.products.filter(x => x !== p);
      if (!VERCEL) fs.rmSync('data/videos/' + p.id, { force: true });
    } else if (path === '/api/product') {
      const affiliateUrl = (() => { try { const u = new URL(String(b.affiliateUrl || '')); return u.protocol === 'https:' && u.hostname.includes('.') ? u.href.slice(0, 1000) : ''; } catch { return ''; } })();
      if (b.affiliateUrl && !affiliateUrl) return send(400, { error: 'O link de afiliado precisa ser um endereço HTTPS válido.' });
      const p = { id: /^[\w-]{1,40}$/.test(b.id) ? b.id : 'p' + rnd(4), desc: String(b.desc || '').slice(0, 3000), video: b.video === 'local' || /^https:\/\/\S+$/.test(b.video) ? String(b.video).slice(0, 500) : '', affiliateUrl, title: String(b.title).slice(0, 80), word: String(b.word || '').slice(0, 30),
        price: Math.max(1, Math.round(Number(b.price)) || 1), delivery: String(b.delivery || '').slice(0, 1000),
        frames: (b.frames || []).filter(img).slice(0, 8) };
      for (const k of ['text', 'wordColor', 'bg', 'border', 'bar']) p[k] = color(b[k]);
      p.colors = Object.fromEntries(Object.entries(b.colors || {}).slice(0, 40).filter(([k, v]) => /^\d{1,2}$/.test(k) && /^#[0-9a-f]{6}$/i.test(v)));
      const i = db.products.findIndex(x => x.id === p.id);
      if (p.delivery !== (i < 0 ? '' : db.products[i].delivery) && !okTotp(db.admins.find(a => a.user === admin.user), b.otp))
        return send(401, { error: 'Para alterar a entrega, informe um código 2FA novo', needOtp: true });
      if (i < 0) db.products.push(p); else db.products[i] = p;
      db.products = db.products.filter(x => !x.demo || x.id === p.id);
    } else if (path === '/api/confirm') {
      const o = db.orders.find(o => o.code === b.code && o.status === 'pendente');
      if (!o || !img(b.receipt)) return send(400, { error: 'Pedido pendente e comprovante são obrigatórios' });
      Object.assign(o, { status: 'pago', paidAt: Date.now(), by: admin.user, receipt: b.receipt });
    } else if (path === '/api/pix') db.pix = String(b.pix).slice(0, 200);
    else return send(404, {});
    save(); await send(200, {});
  } catch { send(400, { error: 'Requisição inválida' }); }
};

const publicHttps = v => {
  try {
    const u = new URL(v), h = u.hostname;
    return u.protocol === 'https:' && h.includes('.') && !/^[\d.]+$/.test(h) && !h.startsWith('[') && !/\.(local|internal|localhost)\.?$/.test(h) ? u : null;
  } catch { return null; }
};
// segue no máximo 3 redirecionamentos, validando cada destino
const fetchVideo = async (target, headers) => {
  for (let i = 0; i < 4; i++) {
    const u = publicHttps(target); if (!u) break;
    const r = await fetch(u, { headers, redirect: 'manual' });
    if (r.status < 300 || r.status >= 400) return r;
    target = new URL(r.headers.get('location'), u).href;
  }
  throw Error('fonte');
};

// vídeo de demonstração: é PÚBLICO (quem abre a loja consegue baixar). Não coloque aqui o conteúdo pago.
async function video(req, res, url) {
  const ip = VERCEL ? String(req.headers['x-forwarded-for'] || '').split(',')[0] : req.socket.remoteAddress;
  if (limit(ip + 'video', 180, 6e4)) { res.writeHead(429); return res.end(); }
  const data = KV ? JSON.parse(await redis('GET', 'kz:db')) : db;
  const p = data.products.find(x => x.id === url.searchParams.get('id')), dest = req.headers['sec-fetch-dest'], range = req.headers.range;
  if (!p?.video || (dest && dest !== 'video')) { res.writeHead(404); return res.end(); }
  const head = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'content-disposition': 'inline', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' };
  if (p.video !== 'local') {
    const r = await fetchVideo(p.video, range ? { range } : {});
    if (!r.ok) throw Error('fonte');
    for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) head[h] = r.headers.get(h);
    res.writeHead(r.status, head); return pipeline(Readable.fromWeb(r.body), res);
  }
  const file = 'data/videos/' + p.id, size = fs.statSync(file).size;
  const [, a, z] = /bytes=(\d*)-(\d*)/.exec(range || '') || [];
  const start = Number(a || 0), end = Math.min(z ? Number(z) : size - 1, size - 1);
  if (start > end) { res.writeHead(416, { 'content-range': 'bytes */' + size }); return res.end(); }
  res.writeHead(range ? 206 : 200, { ...head, 'content-length': end - start + 1, ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }) });
  return pipeline(fs.createReadStream(file, { start, end }), res);
}

let queue = Promise.resolve();
const BIG = ['/api/product', '/api/confirm', '/api/home-slides'];
export default async function handler(req, res) {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  // Recebe o corpo ANTES de entrar na fila: um envio lento não trava o resto da loja.
  if (req.method === 'POST' && url.pathname !== '/api/video' && req.headers['content-type']?.startsWith('application/json')) {
    try { req.parsed = await body(req, BIG.includes(url.pathname) ? 6e6 : 16e3); }
    catch { if (!res.destroyed) { res.writeHead(400); res.end(); } return; }
  }
  // Aviso do Mercado Pago: confere a assinatura e lê o pagamento na API antes de travar o banco.
  if (url.pathname === webhookPath) {
    const id = url.searchParams.get('data.id') || '', done = code => { res.writeHead(code); res.end(); };
    if (req.method !== 'POST' || !paymentsReady) return done(404);
    if (!validSignature(req, id)) return done(401);
    if ((url.searchParams.get('type') || req.parsed?.type) !== 'payment' || !/^\d{1,30}$/.test(id)) return done(200);
    try { req.payment = await getPayment(id); } catch (e) { console.error('Mercado Pago (aviso):', e.message); return done(502); }
    if (!req.payment) return done(200);
  }
  if (req.method === 'GET' && url.pathname === '/api/video') return video(req, res, url).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
  return queue = queue.then(async () => {
    const id = rnd(8), lock = !catalogOnly && KV && (req.method === 'POST' || url.pathname === callbackPath);
    try {
      if (lock) { let ok; for (let i = 0; i < 100 && !(ok = await redis('SET', 'kz:lock', id, 'NX', 'PX', 30000)); i++) await new Promise(r => setTimeout(r, 100)); if (!ok) throw Error('ocupado'); }
      await run(req, res);
    } catch { if (!res.writableEnded) { res.writeHead(503); res.end(); } }
    finally { if (lock && await redis('GET', 'kz:lock').catch(() => 0) === id) await redis('DEL', 'kz:lock').catch(() => {}); }
  });
}
if (!VERCEL) {
  await load(); save(); await flush();
  const port = Number(process.env.PORT) || 3000;
  http.createServer(handler).listen(port, process.env.HOST || '0.0.0.0', () => console.log(`Loja: http://localhost:${port}  |  Painel da equipe: http://localhost:${port}/painel\nAcesso ao painel somente com Google autorizado.`));
}
