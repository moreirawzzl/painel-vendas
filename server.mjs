import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const DB = 'data/db.json', SUPPORT = '5511978986345', ORDER_TTL = 30 * 60 * 1000;
const rnd = n => crypto.randomBytes(n).toString('hex');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
fs.mkdirSync('data', { recursive: true });
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB)) : {
  secret: rnd(32), pix: 'CONFIGURE-SUA-CHAVE-PIX', orders: [], events: {},
  admins: [{ user: 'dono', pass: rnd(8), totp: [...crypto.randomBytes(32)].map(b => B32[b % 32]).join('') }],
  products: [{ id: 'p1', title: 'Produto de exemplo', word: 'exemplo', price: 2990, delivery: 'Seu link aqui', frames: [],
    text: '#f4f7fb', wordColor: '#f4c45a', bg: '#10141c', border: '#e0263e', bar: '#1f7a4d' }]
};
const save = () => { fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB); };
if (db.products.length === 1 && db.products[0].title === 'Produto de exemplo') db.products = [['Pack Inferno',4990],['Pack Rubi',2990],['Kit Carmesim',3990],['Combo Vulcão',7990],['Passe VIP',9990],['Pack Noturno',1990]]
  .map(([title, price], i) => ({ id: 'demo' + i, demo: true, title, word: title.split(' ')[1], price, delivery: 'Entrega de demonstração', frames: [], text: '#ffffff', wordColor: '#e61c2b', bg: '#12070a', border: '#32141a', bar: '#e61c2b' }));
save();

const sessions = new Map(), hits = new Map();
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
const okTotp = (a, code) => { const s = Math.floor(Date.now() / 3e4); return [s - 1, s, s + 1].some(x => totp(a.totp, x) === code); };
for (const a of db.admins) if (!a.ok) a.totp = secret();
save();
const body = req => new Promise((ok, no) => {
  let s = '';
  req.on('data', d => { s += d; if (s.length > 6e6) { no(Error('grande')); req.destroy(); } });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } });
});
const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff';
const img = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v);
const pub = ({ delivery, ...p }) => ({ ...p, sold: db.orders.filter(o => o.product === p.id && o.status === 'pago').length });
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

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), path = url.pathname, ip = req.socket.remoteAddress;
  const send = (code, data, type = 'application/json', head = {}) => {
    res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', ...head });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  try {
    if (req.method === 'GET' && ['/', '/admin'].includes(path))
      return send(200, fs.readFileSync(path === '/' ? 'public/index.html' : 'public/admin.html'), 'text/html');
    if (limit(ip + 'all', 120, 6e4)) return send(429, { error: 'Muitas requisições' });
    expirePendingOrders();
    if (req.method === 'GET' && path === '/api/products') return send(200, db.products.map(pub));
    if (req.method === 'GET' && path === '/api/order') {
      const o = db.orders.find(o => o.code === url.searchParams.get('code') && o.token === url.searchParams.get('token'));
      if (!o) return send(404, { error: 'Não encontrado' });
      return send(200, { status: o.status, expiresAt: o.expiresAt || o.at + ORDER_TTL, delivery: o.status === 'pago' ? db.products.find(p => p.id === o.product)?.delivery : null });
    }
    const admin = sessions.get(/sid=(\w+)/.exec(req.headers.cookie || '')?.[1]);
    const logged = admin && admin.until > Date.now() && db.admins.some(a => a.user === admin.user);
    if (req.method === 'GET' && path === '/api/config') return send(200, { google: process.env.GOOGLE_CLIENT_ID || null });
    if (req.method === 'GET' && path === '/api/admin') {
      if (!logged) return send(401, { error: 'Entre' });
      return send(200, { stats: stats(), products: db.products, orders: db.orders.map(({ token, ...o }) => o).reverse(), pix: db.pix, events: Object.keys(db.events), me: admin.user, team: db.admins.map(a => ({ user: a.user, ok: !!a.ok })) });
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
      if (limit(ip + 'buy', 5, 6e5)) return send(429, { error: 'Aguarde alguns minutos' });
      const p = db.products.find(p => p.id === b.id);
      if (!p) return send(404, { error: 'Produto não existe' });
      const code = 'KZ-' + rnd(4).toUpperCase(), token = rnd(16);
      const at = Date.now();
      db.orders.push({ code, token, product: p.id, title: p.title, price: p.price, status: 'pendente', at, expiresAt: at + ORDER_TTL }); save();
      return send(200, { code, token, price: p.price, pix: db.pix, support: SUPPORT, expiresAt: at + ORDER_TTL });
    }
    if (path === '/api/login' || path === '/api/google') {
      if (limit(ip + 'login', 10, 3e5)) return send(429, { error: 'Muitas tentativas. Aguarde 5 minutos.' });
      let a;
      if (path === '/api/login') a = db.admins.find(a => a.user === b.user && a.pass && a.pass === b.pass);
      else {
        const t = await (await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(b.credential))).json();
        if (process.env.GOOGLE_CLIENT_ID && t.aud === process.env.GOOGLE_CLIENT_ID && t.email_verified === 'true') a = db.admins.find(a => a.user === t.email.toLowerCase());
      }
      if (!a) return send(401, { error: 'Conta ou senha sem acesso ao painel' });
      if (!b.code) return send(200, a.ok ? { need: 'code' } : { need: 'setup', secret: a.totp, uri: `otpauth://totp/KZ:${a.user}?secret=${a.totp}&issuer=KZ` });
      if (!okTotp(a, b.code)) return send(401, { error: 'Código de 6 dígitos incorreto' });
      a.ok = true; save();
      const sid = rnd(32); sessions.set(sid, { user: a.user, until: Date.now() + 36e5 });
      return send(200, {}, 'application/json', { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600` });
    }
    if (!logged) return send(401, { error: 'Entre' });
    if (path === '/api/logout') { for (const [k, v] of sessions) if (v === admin) sessions.delete(k); return send(200, {}); }
    if (path === '/api/team') {
      const email = String(b.email).trim().toLowerCase();
      if (admin.user !== 'dono') return send(403, { error: 'Só o dono altera a equipe' });
      if (!/^[^@\s]+@gmail\.com$/.test(email)) return send(400, { error: 'Informe um Gmail válido' });
      db.admins = db.admins.filter(a => a.user !== email);
      if (!b.remove) db.admins.push({ user: email, totp: secret() });
      save(); return send(200, {});
    }
    if (path === '/api/confirm' && !okTotp(db.admins.find(a => a.user === admin.user), b.otp)) return send(401, { error: 'Código 2FA incorreto' });
    if (path === '/api/product') {
      const p = { id: b.id || 'p' + rnd(4), title: String(b.title).slice(0, 80), word: String(b.word || '').slice(0, 30),
        price: Math.max(1, Math.round(Number(b.price)) || 1), delivery: String(b.delivery || '').slice(0, 1000),
        frames: (b.frames || []).filter(img).slice(0, 8) };
      for (const k of ['text', 'wordColor', 'bg', 'border', 'bar']) p[k] = color(b[k]);
      const i = db.products.findIndex(x => x.id === p.id);
      if (i < 0) db.products.push(p); else db.products[i] = p;
      db.products = db.products.filter(x => !x.demo || x.id === p.id);
    } else if (path === '/api/confirm') {
      const o = db.orders.find(o => o.code === b.code && o.status === 'pendente');
      if (!o || !img(b.receipt)) return send(400, { error: 'Pedido pendente e comprovante são obrigatórios' });
      Object.assign(o, { status: 'pago', paidAt: Date.now(), by: admin.user, receipt: b.receipt });
    } else if (path === '/api/pix') db.pix = String(b.pix).slice(0, 200);
    else return send(404, {});
    save(); send(200, {});
  } catch { send(400, { error: 'Requisição inválida' }); }
}).listen(Number(process.env.PORT) || 3000, process.env.HOST || '0.0.0.0', () => {
  const port = Number(process.env.PORT) || 3000;
  console.log(`Loja: http://localhost:${port}  |  Painel: http://localhost:${port}/admin`);
  console.log(`usuário: dono  senha: ${db.admins[0].pass}`);
});
