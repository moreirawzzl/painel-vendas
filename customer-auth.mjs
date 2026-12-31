import crypto from 'node:crypto';
import { promisify } from 'node:util';
import Descope from '@descope/node-sdk';

const scrypt = promisify(crypto.scrypt);
const keyOptions = { N: 32768, r: 8, p: 3, maxmem: 80 * 1024 * 1024 };
// The store holds a 30s database lock during a request, so a slow provider must give up well before that.
const quick = call => {
  let timer;
  return Promise.race([call, new Promise((_, no) => { timer = setTimeout(() => no(Error('timeout')), 8000); })]).finally(() => clearTimeout(timer));
};
const token = () => crypto.randomBytes(32).toString('hex');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const minute = 60_000;
const challengeTTL = 5 * minute;
const retryDelay = minute;
const sessionTTL = 30 * 86400;
const secure = !!process.env.VERCEL || process.env.NODE_ENV === 'production';
const projectId = process.env.DESCOPE_PROJECT_ID || process.env.NEXT_PUBLIC_DESCOPE_PROJECT_ID;
export const identity = projectId ? Descope({ projectId, baseUrl: process.env.NEXT_PUBLIC_DESCOPE_BASE_URL || 'https://api.descope.com' }) : null;
export const callbackPath = '/api/customer/google/callback';

function cookie(name, value, seconds, sameSite = 'Strict') {
  return (secure ? '__Host-' : '') + 'kz_' + name + '=' + value +
    '; HttpOnly; SameSite=' + sameSite + '; Path=/; Max-Age=' + seconds + (secure ? '; Secure' : '');
}
function readCookie(req, name) {
  const prefix = (secure ? '__Host-' : '') + 'kz_' + name + '=';
  const value = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(prefix))?.slice(prefix.length);
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : '';
}
const normalize = email => typeof email === 'string' ? email.trim().toLowerCase() : '';
const valid = email => email.length <= 254 && /^[^\s@<>,";]+@[^\s@<>,";]+\.[^\s@<>,";]+$/.test(email);
const mask = email => email[0] + '•••' + email.slice(email.indexOf('@'));
const reply = (status, data, cookies = []) => ({ status, data, cookies });
const fail = (status, error, extra = {}) => reply(status, { error, ...extra });
const timeout = () => fail(410, 'A verificação expirou. Comece novamente.', { restart: true });
const paused = () => fail(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
const unavailable = () => fail(503, 'O serviço de verificação está indisponível. Tente mais tarde.');
const oauthUnavailable = () => fail(503, 'O login com Google não pôde ser iniciado. Verifique se Google está ativo no Descope e se o domínio deste site está em Approved Domains.');
const providerCode = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(value) ? value : 'UNKNOWN';
const logOAuthFailure = (stage, result) => {
  console.error('[KZ auth] Descope OAuth failed', {
    stage,
    status: Number.isInteger(result?.code) ? result.code : 0,
    errorCode: providerCode(result?.error?.errorCode)
  });
};
const redirect = (hash, cookies = []) => ({
  ...reply(303, {}, [...cookies, cookie('oauth', '', 0, 'Lax')]), location: '/#' + hash
});

export function originFor(req) {
  const site = process.env.SITE_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (site) return new URL(site).origin;
  const host = req.headers.host || '';
  // Vercel only routes hosts that belong to this project.
  if (process.env.VERCEL && host) return 'https://' + host;
  if (!secure && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return 'http://' + host;
  return null;
}

function throttled(db, group, value, max, duration, now) {
  const id = crypto.createHmac('sha256', db.secret).update(group + ':' + value).digest('hex');
  const row = db.authLimits[id] ??= { count: 0, until: now + duration };
  return ++row.count > max;
}

async function hashPassword(password) {
  const passwordSalt = token();
  const hash = await scrypt(password, passwordSalt, 64, keyOptions);
  return { passwordSalt, passwordHash: hash.toString('hex'), passwordVersion: 2 };
}
async function matches(password, account) {
  const opts = account?.passwordVersion === 2 ? keyOptions : { N: 16384, r: 8, p: 1 };
  const attempt = await scrypt(password, account?.passwordSalt || token(), 64, account?.passwordHash ? opts : keyOptions);
  const stored = Buffer.from(account?.passwordHash || '', 'hex');
  return stored.length === attempt.length && crypto.timingSafeEqual(stored, attempt);
}

export function customerForRequest(req, db) {
  const hash = readCookie(req, 'customer');
  if (!hash) return null;
  const session = db.customerSessions.find(s => s.verified && s.tokenHash === hash && s.expiresAt > Date.now());
  const a = session && db.customers.find(c => c.id === session.customerId);
  return a ? { id: a.id, email: a.email, createdAt: a.createdAt, tokenHash: hash } : null;
}

function details(item) {
  return { need: 'email', destination: mask(item.email), expiresAt: item.expiresAt,
    resendAt: item.sentAt + retryDelay, method: item.method };
}

function prune(db, now) {
  db.authLimits ??= {};
  for (const [key, item] of Object.entries(db.authLimits)) if (item.until <= now) delete db.authLimits[key];
  db.pendingLogins = (db.pendingLogins || []).filter(c => c.expiresAt > now);
  db.googleFlows = (db.googleFlows || []).filter(c => c.expiresAt > now);
  db.customerSessions = db.customerSessions.filter(s => s.verified && s.expiresAt > now);
}

// No password, OTP, identity token or session token is returned to the browser as JSON.
export async function customerAuth({ req, url, db, body, ip, provider = identity, now = Date.now() }) {
  const path = url.pathname;
  const isCallback = path === callbackPath && req.method === 'GET';
  const origin = originFor(req);
  const id = readCookie(req, 'challenge');
  const pending = db.pendingLogins?.find(c => c.id === id && c.expiresAt > now);

  if (path === '/api/customer/pending' && req.method === 'GET') {
    return pending ? reply(200, details(pending)) : timeout();
  }
  if (!isCallback && req.method !== 'POST') return fail(405, 'Método inválido.');
  if (!isCallback && (!origin || req.headers.origin !== origin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))) {
    return fail(403, 'Abra a loja no endereço oficial e tente novamente.');
  }
  prune(db, now);
  const clearChallenge = () => { db.pendingLogins = db.pendingLogins.filter(p => p.id !== id); };
  if (path === '/api/customer/logout' || path === '/api/customer/cancel') {
    clearChallenge();
    const cookies = [cookie('challenge', '', 0), cookie('oauth', '', 0, 'Lax')];
    if (path.endsWith('/logout')) {
      db.customerSessions = db.customerSessions.filter(s => s.tokenHash !== readCookie(req, 'customer'));
      cookies.push(cookie('customer', '', 0));
    }
    return reply(200, {}, cookies);
  }
  if (!provider || !origin) {
    if (!provider) console.error('[KZ auth] Descope não inicializado: configure DESCOPE_PROJECT_ID.');
    if (!origin) console.error('[KZ auth] Origem OAuth ausente: configure SITE_ORIGIN ou confira o host do deployment.');
    return isCallback ? redirect('acesso-indisponivel') : unavailable();
  }
  const limit = (key, value, count, window) => throttled(db, key, value, count, window, now);
  const googleFailure = () => redirect('erro-google');
  if (limit('auth-ip', ip, 40, 10 * minute)) return isCallback ? googleFailure() : paused();

  async function deliver(entry) {
    const { email } = entry;
    if (limit('send-ip', ip, 12, 15 * minute) || limit('send-email', email, 5, 15 * minute)) return paused();
    const active = db.pendingLogins.find(p => p.email === email);
    if (active && active.sentAt + retryDelay > now) {
      return fail(429, 'Aguarde um minuto antes de pedir outro código.', { resendAt: active.sentAt + retryDelay });
    }
    const response = await quick(provider.otp.signUpOrIn.email(email));
    if (!response.ok) return response.code === 429 ? paused() : unavailable();
    const proof = token();
    const challenge = { ...entry, id: digest(proof), sentAt: now, expiresAt: now + challengeTTL, attempts: 0 };
    db.pendingLogins = db.pendingLogins.filter(p => p.email !== email && p.id !== id);
    db.pendingLogins.push(challenge);
    return reply(202, details(challenge), [cookie('challenge', proof, challengeTTL / 1000)]);
  }

  if (path === '/api/customer/delete/start') {
    const customer = customerForRequest(req, db);
    if (!customer) return fail(401, 'Entre novamente para confirmar a exclusão da conta.');
    const account = db.customers.find(item => item.id === customer.id);
    if (!account?.descopeId) return fail(401, 'Não foi possível validar a sessão. Entre novamente.');
    if (!provider) return unavailable();
    if (limit('delete-start', account.email, 3, 60 * minute)) return paused();
    return await deliver({ method: 'delete', email: account.email, accountId: account.id });
  }

  try {
    if (path === '/api/customer/google/start') {
      if (limit('google', ip, 12, 10 * minute)) return paused();
      const proof = token();
      const flow = digest(proof);
      let result;
      try {
        result = await quick(provider.oauth.start.google(origin + callbackPath + '?flow=' + flow));
      } catch (error) {
        console.error('[KZ auth] Descope OAuth request error', {
          name: error?.name === 'AbortError' ? 'AbortError' : error?.name === 'Error' ? 'Error' : 'UnknownError'
        });
        return oauthUnavailable();
      }
      if (!result?.ok) {
        logOAuthFailure('start', result);
        return result?.code === 429 ? paused() : oauthUnavailable();
      }
      if (typeof result.data?.url !== 'string') {
        logOAuthFailure('start-no-url', result);
        return oauthUnavailable();
      }
      let destination;
      try { destination = new URL(result.data.url); }
      catch {
        logOAuthFailure('start-invalid-url', result);
        return oauthUnavailable();
      }
      if (destination.protocol !== 'https:') {
        logOAuthFailure('start-non-https-url', result);
        return oauthUnavailable();
      }
      db.googleFlows.push({ id: flow, expiresAt: now + 10 * minute });
      return reply(200, { url: destination.href }, [cookie('oauth', proof, 600, 'Lax')]);
    }

    if (isCallback) {
      const flow = readCookie(req, 'oauth');
      const code = url.searchParams.get('code');
      if (!flow || url.searchParams.get('flow') !== flow || !db.googleFlows.some(f => f.id === flow)) return googleFailure();
      db.googleFlows = db.googleFlows.filter(f => f.id !== flow);
      if (!code || code.length > 4096) return googleFailure();
      const result = await quick(provider.oauth.exchange(code));
      const user = result.data?.user;
      const email = normalize(user?.email);
      if (!result.ok || !user?.userId || !valid(email) || user.test ||
          (user.OAuth && !Object.entries(user.OAuth).some(([k,v]) => k.toLowerCase() === 'google' && v))) return googleFailure();
      const existing = db.customers.find(c => c.email === email);
      if (existing?.googleId && existing.googleId !== user.userId) return googleFailure();
      const next = await deliver({ method: 'google', email, googleId: user.userId });
      if (next.status === 429) return redirect('aguarde-codigo');
      return next.status === 202 ? redirect('codigo', next.cookies) : redirect('acesso-indisponivel');
    }

    if (path === '/api/customer/login' || path === '/api/customer/register') {
      const email = normalize(body?.email);
      const password = body?.password;
      if (!valid(email)) return fail(400, 'Confira o seu endereço de e-mail.');
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        return fail(400, 'A senha precisa ter entre 8 e 128 caracteres.');
      }
      if (limit('password-ip', ip, 15, 10 * minute) || limit('password', email, 10, 10 * minute)) return paused();
      const existing = db.customers.find(c => c.email === email);
      if (path.endsWith('/register')) {
        if (existing) return fail(409, 'Não foi possível criar a conta. Tente entrar com sua senha ou com o Google.');
        return await deliver({ method: 'register', email, credentials: await hashPassword(password) });
      }
      if (!await matches(password, existing)) return fail(401, 'E-mail ou senha incorretos.');
      const upgrade = existing.passwordVersion === 2 ? {} : { credentials: await hashPassword(password) };
      return await deliver({ method: 'login', email, accountId: existing.id, ...upgrade });
    }

    if (path !== '/api/customer/resend' && path !== '/api/customer/verify') return fail(404, 'Opção inválida.');
    if (!pending) return timeout();
    if (path.endsWith('/resend')) {
      if (pending.sentAt + retryDelay > now) return fail(429, 'Aguarde um minuto para reenviar.', { resendAt: pending.sentAt + retryDelay });
      return await deliver(pending);
    }
    if (typeof body?.code !== 'string' || !/^\d{6}$/.test(body.code)) return fail(400, 'Digite os seis números do código.');
    const { email, method } = pending;
    if (limit('verify', email, 10, 15 * minute)) return paused();
    pending.attempts++;
    const result = await quick(provider.otp.verify.email(email, body.code));
    if (!result.ok) {
      if (pending.attempts >= 5 || ['E061103','E061104'].includes(result.error?.errorCode)) {
        clearChallenge();
        return fail(410, 'Código expirado ou limite de tentativas atingido. Comece novamente.', { restart: true });
      }
      if (result.code === 429) return paused();
      if (result.code >= 500 || result.error?.errorCode === 'E061001') return unavailable();
      return fail(401, 'Código inválido ou expirado. Confira o último e-mail recebido.');
    }
    clearChallenge();
    const user = result.data?.user;
    if (!user?.userId || user.verifiedEmail !== true || user.test || normalize(user.email) !== email) return timeout();
    let account = db.customers.find(a => a.email === email);
    const linked = db.customers.find(a => a.descopeId === user.userId);
    if ((linked && linked !== account) || (account?.descopeId && account.descopeId !== user.userId) ||
        (method === 'register' && account) || (method === 'login' && account?.id !== pending.accountId)) return timeout();

    if (method === 'delete') {
      if (!account || account.id !== pending.accountId || account.descopeId !== user.userId) return timeout();
      // Keep order records for business/legal purposes, but sever the customer's account link.
      db.orders = db.orders.map(order => {
        if (order.customerId !== account.id) return order;
        const { customerId, ...anonymized } = order;
        return anonymized;
      });
      db.customerSessions = db.customerSessions.filter(session => session.customerId !== account.id);
      db.customers = db.customers.filter(item => item.id !== account.id);
      db.pendingLogins = db.pendingLogins.filter(item => item.email !== email);
      return reply(200, { deleted: true }, [cookie('customer', '', 0), cookie('challenge', '', 0)]);
    }

    const isNew = !account;
    if (isNew) {
      account = { id: crypto.randomUUID(), email, createdAt: now };
      db.customers.push(account);
    }
    if (pending.credentials) Object.assign(account, pending.credentials);
    if (method === 'google') {
      // A password saved before e-mails were confirmed may belong to someone else.
      if (!isNew && !account.emailVerifiedAt) for (const k of ['passwordHash', 'passwordSalt', 'passwordVersion']) delete account[k];
      account.google = true;
      // The provider may keep separate ids for Google and e-mail codes; both proved this address.
      account.googleId = pending.googleId;
    }
    account.descopeId = user.userId;
    account.emailVerifiedAt ??= now;
    const session = token();
    db.customerSessions = db.customerSessions.filter(s => s.tokenHash !== readCookie(req, 'customer'));
    db.customerSessions.push({ tokenHash: digest(session), customerId: account.id,
      createdAt: now, expiresAt: now + sessionTTL * 1000, verified: true });
    return reply(isNew ? 201 : 200, { user: { id: account.id, email, createdAt: account.createdAt } },
      [cookie('customer', session, sessionTTL), cookie('challenge', '', 0)]);
  } catch {
    if (pending?.attempts >= 5) clearChallenge();
    return isCallback ? redirect('acesso-indisponivel') : unavailable();
  }
}
