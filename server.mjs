import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const DB = 'data/db.json', SUPPORT = '5511978912732', BOT_CONFIRM = '5511978986345', ORDER_TTL = 30 * 60 * 1000, CUSTOMER_SESSION_TTL = 30 * 864e5;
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
const redis = async (...c) => { const j = await (await fetch(KV, { method: 'POST', headers: { authorization: 'Bearer ' + KT }, body: JSON.stringify(c) })).json(); if (j.error) throw Error(j.error); return j.result; };
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
let db, dirty = false;
const fresh = () => ({
  secret: rnd(32), pix: 'CONFIGURE-SUA-CHAVE-PIX', orders: [], events: {},
  admins: [{ user: 'dono', pass: rnd(8), totp: [...crypto.randomBytes(32)].map(b => B32[b % 32]).join('') }],
  products: [{ id: 'p1', title: 'Produto de exemplo', word: 'exemplo', price: 2990, delivery: 'Seu link aqui', frames: [],
    text: '#f4f7fb', wordColor: '#f4c45a', bg: '#10141c', border: '#e0263e', bar: '#1f7a4d' }],
  homeSlides: freshHomeSlides()
});
const init = d => {
  d ??= fresh();
  d.customers ??= []; d.customerSessions ??= []; d.sessions ??= []; d.homeSlides = cleanHomeSlides(d.homeSlides ?? freshHomeSlides());
  if (d.products.length === 1 && d.products[0].title === 'Produto de exemplo') d.products = [['Pack Inferno',4990],['Pack Rubi',2990],['Kit Carmesim',3990],['Combo Vulcão',7990],['Passe VIP',9990],['Pack Noturno',1990]]
  .map(([title, price], i) => ({ id: 'demo' + i, demo: true, title, word: title.split(' ')[1], price, delivery: 'Entrega de demonstração', frames: [], text: '#ffffff', wordColor: '#e61c2b', bg: '#12070a', border: '#32141a', bar: '#e61c2b' }));
  for (const a of d.admins) a.totp ||= secret();
  if (process.env.ADMIN_PASSWORD) d.admins[0].pass = process.env.ADMIN_PASSWORD;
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
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashPassword = (password, salt = rnd(16)) => ({
  salt,
  hash: crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex')
});
const passwordMatches = (password, account) => {
  try {
    const candidate = crypto.scryptSync(password, account.passwordSalt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const saved = Buffer.from(account.passwordHash, 'hex');
    return saved.length === candidate.length && crypto.timingSafeEqual(saved, candidate);
  } catch { return false; }
};
const customerToken = req => /(?:^|; )kz_customer=([a-f0-9]{64})(?:;|$)/i.exec(req.headers.cookie || '')?.[1] || '';
const customerForRequest = req => {
  const token = customerToken(req);
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const session = db.customerSessions.find(item => item.tokenHash === tokenHash && item.expiresAt > Date.now());
  if (!session) return null;
  const account = db.customers.find(item => item.id === session.customerId);
  return account ? { id: account.id, email: account.email, createdAt: account.createdAt, tokenHash } : null;
};
const startCustomerSession = (res, account) => {
  const token = rnd(32), now = Date.now();
  db.customerSessions = db.customerSessions.filter(item => item.expiresAt > now);
  db.customerSessions.push({
    tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
    customerId: account.id, createdAt: now, expiresAt: now + CUSTOMER_SESSION_TTL
  });
  const secure = VERCEL || process.env.NODE_ENV === 'production' ? '; Secure' : '';
  save();
  return { 'set-cookie': 'kz_customer=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + Math.floor(CUSTOMER_SESSION_TTL / 1000) + secure };
};
const publicCustomer = account => ({ id: account.id, email: account.email, createdAt: account.createdAt, google: !!account.google });

const okTotp = (a, code) => { const s = Math.floor(Date.now() / 3e4); return [s - 1, s, s + 1].some(x => totp(a.totp, x) === code); };
const googleEmail = async credential => {
  const t = await (await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential))).json();
  return process.env.GOOGLE_CLIENT_ID && t.aud === process.env.GOOGLE_CLIENT_ID && t.email_verified === 'true' ? t.email.toLowerCase() : null;
};
const body = req => req.body !== undefined ? Promise.resolve(req.body) : new Promise((ok, no) => {
  let s = '';
  req.on('data', d => { s += d; if (s.length > 6e6) { no(Error('grande')); req.destroy(); } });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } });
});
const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff';
const img = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v);
const pub = ({ delivery, video, ...p }) => ({ ...p, video: !!video, sold: db.orders.filter(o => o.product === p.id && o.status === 'pago').length });
const expirePendingOrders = () => {
  const now = Date.now();
  let changed = false;
  for (const order of db.orders) {
    if (order.status === 'pendente' && now >= (order.expiresAt || order.at + ORDER_TTL)) {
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
  const send = async (code, data, type = 'application/json', head = {}) => {
    if (req.method === 'POST' || !KV) await flush();
    res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'cache-control': 'no-store', ...head });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  try {
    if (req.method === 'GET' && path === '/favicon.svg') return send(200, fs.readFileSync('public/favicon.svg'), 'image/svg+xml', { 'cache-control': 'public, max-age=86400' });
    if (req.method === 'GET' && ['/', '/admin', '/loja', '/meus-pedidos'].includes(path))
      return send(200, fs.readFileSync('public/' + ({ '/': 'index', '/admin': 'admin', '/loja': 'index', '/meus-pedidos': 'pedidos' })[path] + '.html'), 'text/html');
    if (limit(ip + 'all', 120, 6e4)) return send(429, { error: 'Muitas requisições' });
    dirty = false;
    await load();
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
    const customer = customerForRequest(req);
    if (req.method === 'GET' && path === '/api/me')
      return send(200, { user: customer ? { id: customer.id, email: customer.email, createdAt: customer.createdAt } : null });
    if (req.method === 'GET' && path === '/api/my-orders') {
      if (!customer) return send(401, { error: 'Entre na sua conta para ver seus pedidos.' });
      const orders = db.orders.filter(o => o.customerId === customer.id).sort((a,b) => b.at-a.at).map(o => ({
        code: o.code, title: o.title, price: o.price, status: o.status, at: o.at, paidAt: o.paidAt || null,
        expiresAt: o.expiresAt || o.at + ORDER_TTL, pixKey: o.status === 'pendente' && (o.pixKey || db.pix) !== 'CONFIGURE-SUA-CHAVE-PIX' ? (o.pixKey || db.pix) : null,
        delivery: o.status === 'pago' ? (o.delivery || db.products.find(p => p.id === o.product)?.delivery || null) : null
      }));
      return send(200, { orders });
    }
    if (req.method === 'GET' && path === '/api/config') return send(200, { google: process.env.GOOGLE_CLIENT_ID || null, homeSlides: cleanHomeSlides(db.homeSlides) });
    if (req.method === 'GET' && path === '/api/admin') {
      if (!logged) return send(401, { error: 'Entre' });
      return send(200, { stats: stats(), products: db.products, homeSlides: cleanHomeSlides(db.homeSlides), orders: db.orders.map(({ token, ...o }) => o).reverse(), pix: db.pix, events: Object.keys(db.events), me: admin.user, team: db.admins.map(a => ({ user: a.user, ok: !!a.ok })) });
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
    if (path === '/api/customer/register' || path === '/api/customer/login') {
      if (limit(ip + 'customer-auth', 12, 10 * 60 * 1000)) return send(429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      const email = String(b.email || '').trim().toLowerCase();
      const password = String(b.password || '');
      if (!emailPattern.test(email) || email.length > 254) return send(400, { error: 'Informe um e-mail válido.' });
      if (path === '/api/customer/register') {
        if (password.length < 8 || password.length > 128) return send(400, { error: 'A senha precisa ter entre 8 e 128 caracteres.' });
        if (db.customers.some(item => item.email === email)) return send(409, { error: 'Este e-mail já tem uma conta. Entre com sua senha.' });
        const credentials = hashPassword(password);
        const account = { id: crypto.randomUUID(), email, passwordSalt: credentials.salt, passwordHash: credentials.hash, createdAt: Date.now() };
        db.customers.push(account);
        return send(201, { user: publicCustomer(account) }, 'application/json', startCustomerSession(res, account));
      }
      const account = db.customers.find(item => item.email === email);
      if (!account || !passwordMatches(password, account)) return send(401, { error: 'E-mail ou senha incorretos.' });
      return send(200, { user: publicCustomer(account) }, 'application/json', startCustomerSession(res, account));
    }
    if (path === '/api/customer/delete') {
      if (!customer) return send(401, { error: 'Entre novamente para excluir sua conta.' });
      if (limit(ip + 'customer-delete', 5, 60 * 60 * 1000)) return send(429, { error: 'Muitas tentativas. Aguarde antes de tentar novamente.' });
      const account = db.customers.find(item => item.id === customer.id);
      const email = String(b.email || '').trim().toLowerCase();
      if (!account || email !== account.email) return send(400, { error: 'Confirme o e-mail da conta.' });
      if (account.google) {
        const verified = await googleEmail(b.credential);
        if (verified !== account.email) return send(401, { error: 'Confirme sua identidade com a conta Google vinculada.' });
      } else if (!passwordMatches(String(b.password || ''), account)) {
        return send(401, { error: 'Senha atual incorreta.' });
      }
      // Remove credenciais e sessões. Mantém registros financeiros anonimizados sem vínculo com a conta.
      db.orders = db.orders.map(order => {
        if (order.customerId !== account.id) return order;
        const { customerId, ...anonymized } = order;
        return anonymized;
      });
      db.customerSessions = db.customerSessions.filter(item => item.customerId !== account.id);
      db.customers = db.customers.filter(item => item.id !== account.id);
      save();
      return send(200, { ok: true }, 'application/json', { 'set-cookie': 'kz_customer=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
    if (path === '/api/customer/google') {
      const email = await googleEmail(b.credential);
      if (!email) return send(401, { error: 'Não foi possível validar sua conta Google.' });
      let a = db.customers.find(c => c.email === email);
      if (!a) db.customers.push(a = { id: crypto.randomUUID(), email, google: true, createdAt: Date.now() });
      else if (!a.google) {
        // o cadastro por senha não confirma o e-mail: quem provou ser o dono assume a conta
        delete a.passwordHash; delete a.passwordSalt; a.google = true;
        db.customerSessions = db.customerSessions.filter(x => x.customerId !== a.id);
      }
      return send(200, { user: publicCustomer(a) }, 'application/json', startCustomerSession(res, a));
    }
    if (path === '/api/customer/logout') {
      const tokenHash = customer?.tokenHash;
      if (tokenHash) {
        db.customerSessions = db.customerSessions.filter(item => item.tokenHash !== tokenHash);
        save();
      }
      return send(200, {}, 'application/json', { 'set-cookie': 'kz_customer=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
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
      const code = 'KZ-' + rnd(4).toUpperCase(), token = rnd(16);
      const at = Date.now();
      db.orders.push({ code, token, customerId: customer.id, product: p.id, title: p.title, price: p.price, pixKey: db.pix, status: 'pendente', at, expiresAt: at + ORDER_TTL }); save();
      return send(200, { code, token, price: p.price, pix: db.pix, support: SUPPORT, botNumber: BOT_CONFIRM, expiresAt: at + ORDER_TTL });
    }
    if (path === '/api/login' || path === '/api/google') {
      if (limit(ip + 'login', 10, 3e5)) return send(429, { error: 'Muitas tentativas. Aguarde 5 minutos.' });
      let a;
      if (path === '/api/login') a = db.admins.find(a => a.user === b.user && a.pass && a.pass === b.pass);
      else { const email = await googleEmail(b.credential); a = email && db.admins.find(a => a.user === email); }
      if (!a) return send(401, { error: 'Conta ou senha sem acesso ao painel' });
      if (!b.code) return send(200, a.ok ? { need: 'code' } : { need: 'setup', secret: a.totp, uri: `otpauth://totp/KZ:${a.user}?secret=${a.totp}&issuer=KZ` });
      if (!okTotp(a, b.code)) return send(401, { error: 'Código de 6 dígitos incorreto' });
      a.ok = true; save();
      const id = rnd(32); db.sessions = db.sessions.filter(x => x.until > Date.now()); db.sessions.push({ h: sha(id), user: a.user, until: Date.now() + 36e5 }); save();
      return send(200, {}, 'application/json', { 'set-cookie': `sid=${id}; ${VERCEL ? 'Secure; ' : ''}HttpOnly; SameSite=Strict; Path=/; Max-Age=3600` });
    }
    if (!logged) return send(401, { error: 'Entre' });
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
      if (admin.user !== 'dono') return send(403, { error: 'Só o dono altera a equipe' });
      if (!/^[^@\s]+@gmail\.com$/.test(email)) return send(400, { error: 'Informe um Gmail válido' });
      db.admins = db.admins.filter(a => a.user !== email);
      if (!b.remove) db.admins.push({ user: email, totp: secret() });
      save(); return send(200, {});
    }
    if (['/api/confirm', '/api/pix', '/api/product/delete'].includes(path) && !okTotp(db.admins.find(a => a.user === admin.user), b.otp)) return send(401, { error: 'Código 2FA incorreto' });
    if (path === '/api/product/delete') {
      const p = db.products.find(x => x.id === b.id);
      if (!p) return send(404, { error: 'Produto não existe' });
      for (const o of db.orders) if (o.product === p.id) o.delivery = p.delivery;
      db.products = db.products.filter(x => x !== p);
      if (!VERCEL) fs.rmSync('data/videos/' + p.id, { force: true });
    } else if (path === '/api/product') {
      const p = { id: /^[\w-]{1,40}$/.test(b.id) ? b.id : 'p' + rnd(4), desc: String(b.desc || '').slice(0, 3000), video: b.video === 'local' || /^https:\/\/\S+$/.test(b.video) ? String(b.video).slice(0, 500) : '', title: String(b.title).slice(0, 80), word: String(b.word || '').slice(0, 30),
        price: Math.max(1, Math.round(Number(b.price)) || 1), delivery: String(b.delivery || '').slice(0, 1000),
        frames: (b.frames || []).filter(img).slice(0, 8) };
      for (const k of ['text', 'wordColor', 'bg', 'border', 'bar']) p[k] = color(b[k]);
      p.colors = Object.fromEntries(Object.entries(b.colors || {}).slice(0, 40).filter(([k, v]) => /^\d{1,2}$/.test(k) && /^#[0-9a-f]{6}$/i.test(v)));
      const i = db.products.findIndex(x => x.id === p.id);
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

// vídeo completo: sem link direto para o arquivo e sem abrir como página
async function video(req, res, url) {
  const data = KV ? JSON.parse(await redis('GET', 'kz:db')) : db;
  const p = data.products.find(x => x.id === url.searchParams.get('id')), dest = req.headers['sec-fetch-dest'], range = req.headers.range;
  if (!p?.video || (dest && dest !== 'video')) { res.writeHead(404); return res.end(); }
  const head = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'content-disposition': 'inline', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' };
  if (p.video !== 'local') {
    const r = await fetch(p.video, { headers: range ? { range } : {} });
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
export default function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/api/video') return video(req, res, url).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
  return queue = queue.then(async () => {
    const id = rnd(8), lock = KV && req.method === 'POST';
    try {
      if (lock) { let ok; for (let i = 0; i < 50 && !(ok = await redis('SET', 'kz:lock', id, 'NX', 'PX', 10000)); i++) await new Promise(r => setTimeout(r, 100)); if (!ok) throw Error('ocupado'); }
      await run(req, res);
    } catch { if (!res.writableEnded) { res.writeHead(503); res.end(); } }
    finally { if (lock && await redis('GET', 'kz:lock').catch(() => 0) === id) await redis('DEL', 'kz:lock').catch(() => {}); }
  });
}
if (!VERCEL) {
  await load(); save(); await flush();
  const port = Number(process.env.PORT) || 3000;
  http.createServer(handler).listen(port, process.env.HOST || '0.0.0.0', () => console.log(`Loja: http://localhost:${port}  |  Painel: http://localhost:${port}/admin\nusuário: dono  senha: ${db.admins[0].pass}`));
}
