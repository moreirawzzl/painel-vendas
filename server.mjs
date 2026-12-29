import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import argon2 from 'argon2';
import path from 'node:path';

const DB = 'data/db.json', VIDEO_DIR = 'data/videos', MAX_VIDEO_BYTES = 200 * 1024 * 1024, SUPPORT = '5511978912732', BOT_CONFIRM = '5511978986345', ORDER_TTL = 30 * 60 * 1000, CUSTOMER_SESSION_TTL = 30 * 864e5;
const rnd = n => crypto.randomBytes(n).toString('hex');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
fs.mkdirSync('data', { recursive: true, mode: 0o700 });
fs.mkdirSync(VIDEO_DIR, { recursive: true });
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB)) : {
  secret: rnd(32), pix: 'CONFIGURE-SUA-CHAVE-PIX', orders: [], events: {},
  admins: [{ user: 'dono', pass: rnd(16) }], adminSessions: [], adminChallenges: [], authAttempts: {},
  products: [{ id: 'p1', title: 'Produto de exemplo', word: 'exemplo', price: 2990, delivery: 'Seu link aqui', frames: [],
    text: '#f4f7fb', wordColor: '#f4c45a', bg: '#10141c', border: '#e0263e', bar: '#1f7a4d' }]
};
db.customers ??= [];
db.customerSessions ??= [];
db.admins ??= [];
db.adminSessions ??= [];
db.adminChallenges ??= [];
db.authAttempts ??= {};
const save = () => { fs.writeFileSync(DB + '.tmp', JSON.stringify(db), { mode: 0o600 }); fs.renameSync(DB + '.tmp', DB); };

const AUTH_KEY = (() => {
  const raw = String(process.env.KZ_AUTH_ENCRYPTION_KEY || '').trim();
  if (/^[a-f0-9]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  try { const value = Buffer.from(raw, 'base64'); return value.length === 32 ? value : null; } catch { return null; }
})();
const encryptTotp = value => {
  if (!AUTH_KEY) throw new Error('KZ_AUTH_ENCRYPTION_KEY ausente');
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', AUTH_KEY, iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
};
const decryptTotp = value => {
  if (!AUTH_KEY || !value?.iv || !value?.tag || !value?.data) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', AUTH_KEY, Buffer.from(value.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(value.data, 'base64')), decipher.final()]).toString('utf8');
  } catch { return null; }
};
const sha256 = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const verifyTotpStep = (value, code, lastStep = -1) => {
  if (!/^\d{6}$/.test(String(code || ''))) return -1;
  const current = Math.floor(Date.now() / 30000);
  for (let step = current - 1; step <= current + 1; step++) {
    if (step > lastStep && safeEqual(totp(value, step), code)) return step;
  }
  return -1;
};
const newRecoveryCodes = () => Array.from({ length: 10 }, () => {
  const raw = crypto.randomBytes(16).toString('hex').toUpperCase();
  return raw.match(/.{1,8}/g).join('-');
});
const recoveryDigest = code => sha256(String(code || '').replace(/[^a-f0-9]/gi, '').toUpperCase());
const consumeSecondFactor = (account, code) => {
  const value = decryptTotp(account?.totpEncrypted);
  const step = value ? verifyTotpStep(value, code, Number(account.lastTotpStep ?? -1)) : -1;
  if (step >= 0) { account.lastTotpStep = step; return true; }
  const digest = recoveryDigest(code);
  const index = (account?.recoveryCodes || []).findIndex(item => safeEqual(item, digest));
  if (index >= 0) { account.recoveryCodes.splice(index, 1); return true; }
  return false;
};
const cookieName = process.env.NODE_ENV === 'production' ? '__Host-kz_admin' : 'kz_admin';
const adminCookie = token => cookieName + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' + (process.env.NODE_ENV === 'production' ? '; Secure' : '');
const clearAdminCookie = () => cookieName + '=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' + (process.env.NODE_ENV === 'production' ? '; Secure' : '');
const readCookie = (req, name) => new RegExp('(?:^|; )' + name + '=([a-f0-9]{64})(?:;|$)', 'i').exec(req.headers.cookie || '')?.[1] || '';
const adminSessionForRequest = req => {
  const token = readCookie(req, cookieName);
  if (!token) return null;
  const tokenHash = sha256(token), now = Date.now();
  const session = db.adminSessions.find(item => item.tokenHash === tokenHash && item.expiresAt > now);
  if (!session) return null;
  const account = db.admins.find(item => item.user === session.user);
  return account ? { user: account.user, tokenHash, session } : null;
};
const authLimit = (key, max, windowMs) => {
  const now = Date.now(), rows = (db.authAttempts[key] || []).filter(t => now - t < windowMs);
  if (Object.keys(db.authAttempts).length > 5000) {
    for (const [storedKey, timestamps] of Object.entries(db.authAttempts)) {
      if (!Array.isArray(timestamps) || !timestamps.length || now - timestamps[timestamps.length - 1] > 24 * 60 * 60 * 1000) delete db.authAttempts[storedKey];
    }
    const keys = Object.keys(db.authAttempts);
    if (keys.length > 5000) for (const staleKey of keys.slice(0, keys.length - 4500)) delete db.authAttempts[staleKey];
  }
  if (rows.length >= max) { db.authAttempts[key] = rows; save(); return true; }
  rows.push(now); db.authAttempts[key] = rows; save(); return false;
};
const beginAdminChallenge = (req, account) => {
  if (!AUTH_KEY) return null;
  const raw = rnd(32), now = Date.now(), setup = !account.twoFactorEnabled;
  const pendingSecret = setup ? secret() : null;
  db.adminChallenges = db.adminChallenges.filter(item => item.expiresAt > now);
  db.adminChallenges.push({
    tokenHash: sha256(raw), user: account.user, createdAt: now, expiresAt: now + 5 * 60 * 1000,
    attempts: 0, ipHash: sha256(req.socket.remoteAddress || ''), uaHash: sha256(req.headers['user-agent'] || ''),
    pendingSecret: pendingSecret ? encryptTotp(pendingSecret) : null
  });
  save();
  return setup
    ? { need: 'setup', challenge: raw, secret: pendingSecret, uri: 'otpauth://totp/KZ%20CHEATS:' + encodeURIComponent(account.user) + '?secret=' + pendingSecret + '&issuer=KZ%20CHEATS' }
    : { need: 'code', challenge: raw };
};
const finishAdminLogin = (req, challenge, code) => {
  const tokenHash = sha256(challenge || ''), now = Date.now();
  const pending = db.adminChallenges.find(item => item.tokenHash === tokenHash && item.expiresAt > now);
  if (!pending || pending.ipHash !== sha256(req.socket.remoteAddress || '') || pending.uaHash !== sha256(req.headers['user-agent'] || '')) return null;
  const account = db.admins.find(item => item.user === pending.user);
  if (!account) return null;
  let recoveryCodes = [];
  if (pending.pendingSecret) {
    const pendingSecret = decryptTotp(pending.pendingSecret);
    const step = pendingSecret ? verifyTotpStep(pendingSecret, code, -1) : -1;
    if (step < 0) { pending.attempts++; if (pending.attempts >= 5) db.adminChallenges = db.adminChallenges.filter(item => item !== pending); save(); return false; }
    account.totpEncrypted = pending.pendingSecret;
    account.twoFactorEnabled = true;
    account.lastTotpStep = step;
    recoveryCodes = newRecoveryCodes();
    account.recoveryCodes = recoveryCodes.map(recoveryDigest);
  } else {
    if (!consumeSecondFactor(account, code)) {
      pending.attempts++;
      if (pending.attempts >= 5) db.adminChallenges = db.adminChallenges.filter(item => item !== pending);
      save(); return false;
    }
  }
  db.adminChallenges = db.adminChallenges.filter(item => item !== pending);
  db.adminSessions = db.adminSessions.filter(item => item.expiresAt > now);
  const rawSession = rnd(32);
  db.adminSessions.push({ tokenHash: sha256(rawSession), user: account.user, createdAt: now, expiresAt: now + 8 * 60 * 60 * 1000, lastSeenAt: now });
  save();
  return { recoveryCodes, cookie: adminCookie(rawSession) };
};
const migrateAdminCredentials = async () => {
  let changed = false, initialPassword = null;
  for (const account of db.admins) {
    if (typeof account.pass === 'string' && account.pass) {
      if (account.user === 'dono' && !account.passwordHash) initialPassword = account.pass;
      account.passwordHash = await argon2.hash(account.pass, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
      delete account.pass; changed = true;
    }
    account.twoFactorEnabled = typeof account.twoFactorEnabled === 'boolean' ? account.twoFactorEnabled : !!account.ok;
    delete account.ok;
    account.recoveryCodes ??= [];
    if (account.totp && AUTH_KEY) {
      account.totpEncrypted = encryptTotp(account.totp);
      delete account.totp; changed = true;
    }
  }
  if (changed) save();
  if (initialPassword) console.log('KZ CHEATS — senha inicial do painel (copie agora; ela não será exibida novamente): ' + initialPassword);
};
await migrateAdminCredentials();

if (db.products.length === 1 && db.products[0].title === 'Produto de exemplo') db.products = [['Pack Inferno',4990],['Pack Rubi',2990],['Kit Carmesim',3990],['Combo Vulcão',7990],['Passe VIP',9990],['Pack Noturno',1990]]
  .map(([title, price], i) => ({ id: 'demo' + i, demo: true, title, word: title.split(' ')[1], price, delivery: 'Entrega de demonstração', frames: [], text: '#ffffff', wordColor: '#e61c2b', bg: '#12070a', border: '#32141a', bar: '#e61c2b' }));
save();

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
const customerCookieName = process.env.NODE_ENV === 'production' ? '__Host-kz_customer' : 'kz_customer';
const customerToken = req => new RegExp('(?:^|; )' + customerCookieName + '=([a-f0-9]{64})(?:;|$)', 'i').exec(req.headers.cookie || '')?.[1] || '';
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
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  save();
  return { 'set-cookie': customerCookieName + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + Math.floor(CUSTOMER_SESSION_TTL / 1000) + secure };
};
const publicCustomer = account => ({ id: account.id, email: account.email, createdAt: account.createdAt });

const okTotp = (a, code) => consumeSecondFactor(a, code);
const body = req => new Promise((ok, no) => {
  let s = '';
  req.on('data', d => { s += d; if (s.length > 6e6) { no(Error('grande')); req.destroy(); } });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } });
});
const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff';
const requireSafeVideoPath = filename => {
  if (typeof filename !== 'string' || !/^[a-f0-9-]+\.(mp4|mov|webm)$/.test(filename)) return null;
  return path.join(VIDEO_DIR, filename);
};
const img = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v);
const pub = ({ delivery, videoFile, ...p }) => ({ ...p, videoUrl: videoFile ? '/media/' + encodeURIComponent(p.id) : null, sold: db.orders.filter(o => o.product === p.id && o.status === 'pago').length });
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
    const production = process.env.NODE_ENV === 'production';
    res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': type === 'application/json' ? 'no-store' : 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()', 'cross-origin-opener-policy': 'same-origin', ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}), ...head });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    const origin = req.headers.origin;
    if (origin) {
      try { const parsed = new URL(origin); if (parsed.host !== req.headers.host || (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')) return send(403, { error: 'Origem da requisição não permitida.' }); }
      catch { return send(403, { error: 'Origem da requisição inválida.' }); }
    } else if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Origem da requisição não permitida.' });
  }
  try {
    if (req.method === 'GET' && path === '/') return send(200, fs.readFileSync('public/index.html'), 'text/html');
    if (req.method === 'GET' && path === '/meus-pedidos')
      return send(200, fs.readFileSync('public/pedidos.html'), 'text/html', { 'cache-control': 'no-store, private', 'referrer-policy': 'strict-origin-when-cross-origin' });
    if (req.method === 'GET' && ['/admin', '/login'].includes(path))
      return send(200, fs.readFileSync('public/admin.html'), 'text/html', { 'cache-control': 'no-store, private', 'referrer-policy': 'strict-origin-when-cross-origin' });
    if (req.method === 'GET' && path.startsWith('/media/')) {
      let productId;
      try { productId = decodeURIComponent(path.slice('/media/'.length)); } catch { return send(404, { error: 'Vídeo não encontrado' }); }
      const product = db.products.find(item => item.id === productId && item.videoFile);
      if (!product) return send(404, { error: 'Vídeo não encontrado' });
      const filePath = requireSafeVideoPath(product.videoFile);
      if (!filePath || !fs.existsSync(filePath)) return send(404, { error: 'Vídeo não encontrado' });
      const stat = fs.statSync(filePath);
      const ext = product.videoFile.split('.').pop();
      const mime = ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' })[ext] || 'application/octet-stream';
      const headers = { 'content-type': mime, 'accept-ranges': 'bytes', 'content-length': stat.size,
        'content-disposition': 'inline', 'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' };
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!match) return send(416, { error: 'Intervalo inválido' }, 'application/json', { 'content-range': 'bytes */' + stat.size });
        let start = match[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match[2]));
        let end = match[2] && match[1] ? Number(match[2]) : stat.size - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stat.size)
          return send(416, { error: 'Intervalo inválido' }, 'application/json', { 'content-range': 'bytes */' + stat.size });
        end = Math.min(end, stat.size - 1);
        res.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': 'bytes ' + start + '-' + end + '/' + stat.size });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(filePath).pipe(res);
    }
    if (limit(ip + 'all', 120, 6e4)) return send(429, { error: 'Muitas requisições' });
    expirePendingOrders();
    if (req.method === 'GET' && path === '/api/products') return send(200, db.products.map(pub));
    if (req.method === 'GET' && path === '/api/order') {
      const o = db.orders.find(o => o.code === url.searchParams.get('code') && o.token === url.searchParams.get('token'));
      if (!o) return send(404, { error: 'Não encontrado' });
      return send(200, { status: o.status, expiresAt: o.expiresAt || o.at + ORDER_TTL, delivery: o.status === 'pago' ? db.products.find(p => p.id === o.product)?.delivery : null });
    }
    const admin = adminSessionForRequest(req);
    const logged = !!admin;

    if (req.method === 'POST' && path === '/api/product-video') {
      if (!logged) return send(401, { error: 'Entre no painel para enviar o vídeo.' });
      const productId = String(url.searchParams.get('productId') || '');
      const product = db.products.find(item => item.id === productId);
      if (!product) return send(404, { error: 'Produto não encontrado. Salve o anúncio antes de enviar o vídeo.' });
      const mime = String(req.headers['content-type'] || '').split(';')[0].toLowerCase();
      const ext = ({ 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' })[mime];
      if (!ext) return send(415, { error: 'Use um vídeo MP4, MOV ou WEBM.' });
      const filename = crypto.randomUUID() + '.' + ext;
      const tempName = filename + '.upload';
      const finalPath = requireSafeVideoPath(filename);
      const tempPath = path.join(VIDEO_DIR, tempName);
      let bytes = 0, failed = false, responded = false;
      const output = fs.createWriteStream(tempPath, { flags: 'wx' });
      const fail = (code, message) => {
        if (responded) return;
        responded = true;
        try { fs.unlinkSync(tempPath); } catch {}
        if (!res.headersSent && !res.destroyed) send(code, { error: message });
      };
      req.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > MAX_VIDEO_BYTES && !failed) {
          failed = true;
          req.unpipe(output);
          output.destroy();
          fail(413, 'O vídeo ultrapassa o limite de 200 MB.');
        }
      });
      output.on('error', () => { if (!failed) fail(500, 'Falha ao salvar o vídeo.'); });
      output.on('finish', () => {
        if (failed || responded) return;
        try {
          const handle = fs.openSync(tempPath, 'r'), header = Buffer.alloc(16);
          const count = fs.readSync(handle, header, 0, 16, 0); fs.closeSync(handle);
          const mp4 = count >= 12 && header.toString('ascii', 4, 8) === 'ftyp';
          const webm = count >= 4 && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
          if (!(mp4 || webm) || (ext === 'webm' && !webm) || (ext !== 'webm' && !mp4)) return fail(415, 'O arquivo não parece ser um vídeo ' + ext.toUpperCase() + ' válido.');
          fs.renameSync(tempPath, finalPath);
          const old = product.videoFile;
          product.videoFile = filename;
          save();
          if (old && old !== filename) {
            const oldPath = requireSafeVideoPath(old);
            if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          }
          responded = true;
          send(200, { videoUrl: '/media/' + encodeURIComponent(product.id), size: bytes });
        } catch { fail(500, 'Não foi possível finalizar o envio do vídeo.'); }
      });
      req.on('aborted', () => { failed = true; output.destroy(); fail(400, 'Envio interrompido.'); });
      req.pipe(output);
      return;
    }
    const customer = customerForRequest(req);
    if (req.method === 'GET' && path === '/api/me')
      return send(200, { user: customer ? { id: customer.id, email: customer.email, createdAt: customer.createdAt } : null });
    if (req.method === 'GET' && path === '/api/my-orders') {
      if (!customer) return send(401, { error: 'Entre na sua conta para ver seus pedidos.' });
      const orders = db.orders.filter(o => o.customerId === customer.id).sort((a,b) => b.at-a.at).map(o => ({
        code: o.code, title: o.title, price: o.price, status: o.status, at: o.at, paidAt: o.paidAt || null,
        expiresAt: o.expiresAt || o.at + ORDER_TTL, pixKey: o.status === 'pendente' && (o.pixKey || db.pix) !== 'CONFIGURE-SUA-CHAVE-PIX' ? (o.pixKey || db.pix) : null,
        delivery: o.status === 'pago' ? (db.products.find(p => p.id === o.product)?.delivery || null) : null
      }));
      return send(200, { orders });
    }
    if (req.method === 'GET' && path === '/api/config') return send(200, { google: process.env.GOOGLE_CLIENT_ID || null });
    if (req.method === 'GET' && path === '/api/admin') {
      if (!logged) return send(401, { error: 'Entre' });
      return send(200, { stats: stats(), products: db.products, orders: db.orders.map(({ token, ...o }) => o).reverse(), pix: db.pix, events: Object.keys(db.events), me: admin.user, team: db.admins.map(a => ({ user: a.user, ok: !!a.twoFactorEnabled })) });
    }
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return send(404, { error: 'Nada aqui' });
    const b = await body(req);
    if (path === '/api/customer/register' || path === '/api/customer/login') {
      const email = String(b.email || '').trim().toLowerCase();
      const password = String(b.password || '');
      if (authLimit('customer-ip:' + sha256(ip), 12, 10 * 60 * 1000) || authLimit('customer-email:' + sha256(email), 8, 10 * 60 * 1000))
        return send(429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      if (!emailPattern.test(email) || email.length > 254) return send(400, { error: 'Informe um e-mail válido.' });
      if (path === '/api/customer/register') {
        if (password.length < 12 || password.length > 128) return send(400, { error: 'A senha precisa ter entre 12 e 128 caracteres.' });
        if (db.customers.some(item => item.email === email)) return send(400, { error: 'Não foi possível concluir o cadastro. Entre na sua conta ou revise os dados informados.' });
        const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
        const account = { id: crypto.randomUUID(), email, passwordHash, passwordAlgorithm: 'argon2id', createdAt: Date.now() };
        db.customers.push(account);
        return send(201, { user: publicCustomer(account) }, 'application/json', startCustomerSession(res, account));
      }
      const account = db.customers.find(item => item.email === email);
      let valid = false;
      if (account?.passwordAlgorithm === 'argon2id') { try { valid = await argon2.verify(account.passwordHash, password); } catch {} }
      else if (account?.passwordSalt && account?.passwordHash) {
        valid = passwordMatches(password, account);
        if (valid) {
          account.passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
          account.passwordAlgorithm = 'argon2id'; delete account.passwordSalt; save();
        }
      }
      if (!valid) return send(401, { error: 'E-mail ou senha incorretos.' });
      return send(200, { user: publicCustomer(account) }, 'application/json', startCustomerSession(res, account));
    }
    if (req.method === 'POST' && path === '/api/customer/google') {
      const credential = String(b.credential || '').slice(0, 2048);
      if (!process.env.GOOGLE_CLIENT_ID) return send(503, { error: 'Login Google indisponível no momento.' });
      if (authLimit('customer-google-ip:' + sha256(ip), 12, 10 * 60 * 1000) ||
          authLimit('customer-google-token:' + sha256(credential), 8, 10 * 60 * 1000))
        return send(429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      let email = '';
      try {
        const response = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
        const token = response.ok ? await response.json() : {};
        const validIssuer = ['accounts.google.com', 'https://accounts.google.com'].includes(token.iss);
        const validExpiry = Number(token.exp) * 1000 > Date.now();
        if (credential && token.aud === process.env.GOOGLE_CLIENT_ID &&
            token.email_verified === 'true' && validIssuer && validExpiry)
          email = String(token.email || '').trim().toLowerCase();
      } catch {}
      if (!emailPattern.test(email) || email.length > 254)
        return send(401, { error: 'Não foi possível validar sua conta Google.' });
      let account = db.customers.find(item => item.email === email);
      if (!account) {
        account = { id: crypto.randomUUID(), email, createdAt: Date.now(), authProvider: 'google' };
        db.customers.push(account);
        save();
      }
      return send(200, { user: publicCustomer(account) }, 'application/json', startCustomerSession(res, account));
    }
    if (path === '/api/customer/logout') {
      const tokenHash = customer?.tokenHash;
      if (tokenHash) {
        db.customerSessions = db.customerSessions.filter(item => item.tokenHash !== tokenHash);
        save();
      }
      return send(200, {}, 'application/json', { 'set-cookie': customerCookieName + '=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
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
      const identity = String(path === '/api/login' ? b.user || '' : b.credential || '').slice(0, 2048);
      if (authLimit('ip:' + sha256(ip), 8, 10 * 60 * 1000) || authLimit('identity:' + sha256(identity.toLowerCase()), 5, 10 * 60 * 1000))
        return send(429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      if (!AUTH_KEY) return send(503, { error: 'Login administrativo temporariamente indisponível: falta configurar KZ_AUTH_ENCRYPTION_KEY no servidor.' });
      let account = null;
      if (path === '/api/login') {
        account = db.admins.find(item => item.user === String(b.user || ''));
        let valid = false;
        if (account?.passwordHash) { try { valid = await argon2.verify(account.passwordHash, String(b.pass || '')); } catch {} }
        if (!valid) account = null;
      } else {
        try {
          const response = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(b.credential || '')));
          const token = response.ok ? await response.json() : {};
          const validIssuer = ['accounts.google.com', 'https://accounts.google.com'].includes(token.iss);
          const validExpiry = Number(token.exp) * 1000 > Date.now();
          if (process.env.GOOGLE_CLIENT_ID && token.aud === process.env.GOOGLE_CLIENT_ID && token.email_verified === 'true' && validIssuer && validExpiry)
            account = db.admins.find(item => item.user === String(token.email || '').toLowerCase());
        } catch {}
      }
      if (!account) return send(401, { error: 'Conta ou senha sem acesso ao painel.' });
      const challenge = beginAdminChallenge(req, account);
      if (!challenge) return send(503, { error: 'Não foi possível iniciar a autenticação segura.' });
      return send(200, challenge);
    }
    if (path === '/api/login/verify') {
      if (authLimit('verify:' + sha256(ip), 12, 10 * 60 * 1000)) return send(429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
      const result = finishAdminLogin(req, String(b.challenge || ''), String(b.code || ''));
      if (!result) return send(401, { error: 'Código inválido ou etapa de autenticação expirada.' });
      return send(200, { recoveryCodes: result.recoveryCodes, showRecoveryCodes: result.recoveryCodes.length > 0 }, 'application/json', { 'set-cookie': result.cookie });
    }
    if (!logged) return send(401, { error: 'Entre' });
    if (path === '/api/change-password') {
      const account = db.admins.find(item => item.user === admin.user);
      if (!account?.passwordHash) return send(400, { error: 'Esta conta utiliza login Google e não possui senha local.' });
      const current = String(b.currentPassword || '');
      const next = String(b.newPassword || '');
      if (next.length < 12 || next.length > 128) return send(400, { error: 'A nova senha precisa ter entre 12 e 128 caracteres.' });
      let currentValid = false;
      try { currentValid = await argon2.verify(account.passwordHash, current); } catch {}
      if (!currentValid) return send(401, { error: 'Senha atual incorreta.' });
      if (!okTotp(account, String(b.otp || ''))) { save(); return send(401, { error: 'Código 2FA inválido ou já utilizado.' }); }
      account.passwordHash = await argon2.hash(next, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
      db.adminSessions = db.adminSessions.filter(item => item.user !== admin.user);
      save();
      return send(200, { changed: true }, 'application/json', { 'set-cookie': clearAdminCookie() });
    }
    if (path === '/api/logout') { db.adminSessions = db.adminSessions.filter(item => item.tokenHash !== admin.tokenHash); save(); return send(200, {}, 'application/json', { 'set-cookie': clearAdminCookie() }); }
    if (path === '/api/logout-all') { db.adminSessions = db.adminSessions.filter(item => item.user !== admin.user); save(); return send(200, {}, 'application/json', { 'set-cookie': clearAdminCookie() }); }
    if (path === '/api/team') {
      const email = String(b.email).trim().toLowerCase();
      if (admin.user !== 'dono') return send(403, { error: 'Só o dono altera a equipe' });
      if (!/^[^@\s]+@gmail\.com$/.test(email)) return send(400, { error: 'Informe um Gmail válido' });
      db.admins = db.admins.filter(a => a.user !== email);
      db.adminSessions = db.adminSessions.filter(item => item.user !== email);
      if (!b.remove) db.admins.push({ user: email, twoFactorEnabled: false, recoveryCodes: [] });
      save(); return send(200, {});
    }
    if (path === '/api/confirm' && !okTotp(db.admins.find(a => a.user === admin.user), b.otp)) { save(); return send(401, { error: 'Código 2FA incorreto ou já utilizado.' }); }
    if (path === '/api/product') {
      const existing = db.products.find(item => item.id === b.id);
      const p = { id: b.id || 'p' + rnd(4), title: String(b.title).slice(0, 80), word: String(b.word || '').slice(0, 30),
        description: String(b.description || '').slice(0, 3000),
        price: Math.max(1, Math.round(Number(b.price)) || 1), delivery: String(b.delivery || '').slice(0, 1000),
        frames: (b.frames || []).filter(img).slice(0, 8), ...(existing?.videoFile ? { videoFile: existing.videoFile } : {}) };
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
    save(); send(200, path === '/api/product' ? { id: db.products.find(item => item.id === b.id)?.id || b.id } : {});
  } catch { send(400, { error: 'Requisição inválida' }); }
}).listen(Number(process.env.PORT) || 3000, process.env.HOST || '0.0.0.0', () => {
  const port = Number(process.env.PORT) || 3000;
  console.log(`Loja: http://localhost:${port}  |  Painel: http://localhost:${port}/admin`);
  console.log(`usuário: dono  senha: ${db.admins[0].pass}`);
});
