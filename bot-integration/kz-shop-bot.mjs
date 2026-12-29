import { createHash, randomUUID } from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const CODE_RE = /^KZ-[A-F0-9]{4}-[A-F0-9]{4}$/;
const DIRECT_JID_RE = /^(?:\d+(?::\d+)?@s\.whatsapp\.net|[A-Za-z0-9._-]+@lid)$/;

export function detectReceiptBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.length > MAX_RECEIPT_BYTES) return null;
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return { kind: 'pdf', mime: 'application/pdf', ext: 'pdf' };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  return null;
}

function timeoutSignal(ms = DEFAULT_TIMEOUT_MS) {
  return AbortSignal.timeout(ms);
}

function mediaMessage(message, normalize) {
  const content = normalize ? normalize(message?.message) : message?.message;
  if (content?.imageMessage) return { payload: message, content, kind: 'image' };
  if (content?.documentMessage) return { payload: message, content, kind: 'document' };
  const context = content?.extendedTextMessage?.contextInfo;
  const quoted = normalize ? normalize(context?.quotedMessage) : context?.quotedMessage;
  if (quoted?.imageMessage || quoted?.documentMessage) {
    return {
      payload: {
        key: {
          remoteJid: message.key.remoteJid,
          id: context?.stanzaId,
          participant: context?.participant,
          fromMe: false,
        },
        message: context.quotedMessage,
      },
      content: quoted,
      kind: quoted.imageMessage ? 'image' : 'document',
    };
  }
  return null;
}

export function createKzShopBot({ sock, downloadMediaMessage, normalizeMessageContent, resolveWhatsAppJid, logger = sock?.logger, env = process.env, fetchImpl = fetch }) {
  let cachedAuth = null;
  let loginPromise = null;
  let workerTimer = null;
  let workerBusy = false;
  let stopped = false;

  const supabaseUrl = String(env.BOT_SUPABASE_URL || '').replace(/\/$/, '');
  const publishableKey = String(env.BOT_SUPABASE_KEY || '');
  const botEmail = String(env.BOT_KZ_DB_EMAIL || '');
  const botPassword = String(env.BOT_KZ_DB_PASSWORD || '');
  const configured = Boolean(
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl) &&
    publishableKey && botEmail && botPassword,
  );

  async function accessToken(force = false) {
    if (!configured) throw new Error('KZ store bot credentials are not configured');
    if (!force && cachedAuth && cachedAuth.expiresAt > Date.now() + 60000) return cachedAuth.token;
    if (loginPromise) return loginPromise;
    loginPromise = (async () => {
      const response = await fetchImpl(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: publishableKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email: botEmail, password: botPassword }),
        signal: timeoutSignal(),
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`KZ bot login HTTP ${response.status}`);
      const data = await response.json();
      if (!data.access_token || !data.expires_in) throw new Error('KZ bot login returned no token');
      cachedAuth = { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in) * 1000 };
      return cachedAuth.token;
    })();
    try { return await loginPromise; } finally { loginPromise = null; }
  }

  async function request(route, { method = 'POST', body, headers = {}, retry = true } = {}) {
    const token = await accessToken();
    const response = await fetchImpl(`${supabaseUrl}${route}`, {
      method,
      headers: { apikey: publishableKey, Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : (Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body)),
      signal: timeoutSignal(),
      redirect: 'error',
    });
    if (response.status === 401 && retry) {
      await accessToken(true);
      return request(route, { method, body, headers, retry: false });
    }
    if (!response.ok) throw new Error(`KZ store API HTTP ${response.status}`);
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  const rpc = (name, args = {}) => request(`/rest/v1/rpc/${name}`, { body: args });

  async function downloadBuffer(message, content) {
    if (Number(content?.imageMessage?.fileLength || content?.documentMessage?.fileLength || 0) > MAX_RECEIPT_BYTES) throw new Error('receipt_too_large');
    if (typeof downloadMediaMessage !== 'function') throw new Error('Baileys media downloader is unavailable');
    const buffer = await downloadMediaMessage(message, 'buffer', {}, {
      logger,
      reuploadRequest: typeof sock?.updateMediaMessage === 'function' ? sock.updateMediaMessage.bind(sock) : undefined,
    });
    if (!Buffer.isBuffer(buffer)) throw new Error('Media download did not return a buffer');
    return buffer;
  }

  async function normalizeReceipt(raw) {
    const detected = detectReceiptBuffer(raw);
    if (!detected) throw new Error('unsupported_receipt');
    if (detected.kind === 'pdf') return { bytes: raw, mime: detected.mime, ext: detected.ext };
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default || sharpModule;
    const bytes = await sharp(raw, { failOn: 'error', limitInputPixels: 40000000 })
      .rotate()
      .resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
    if (bytes.length > MAX_RECEIPT_BYTES) throw new Error('receipt_too_large_after_processing');
    return { bytes, mime: 'image/webp', ext: 'webp' };
  }

  async function uploadReceipt(bytes, mime, ext) {
    const path = `bot/${randomUUID()}.${ext}`;
    await request(`/storage/v1/object/kz-receipts/${path}`, {
      method: 'POST',
      body: bytes,
      headers: { 'content-type': mime, 'x-upsert': 'false' },
    });
    return path;
  }

  async function removeReceipt(path) {
    try {
      await request('/storage/v1/object/kz-receipts', { method: 'DELETE', body: { prefixes: [path] } });
    } catch { /* orphaned private files are covered by the retention/cleanup review */ }
  }

  async function boundWhatsAppJid(message, fallback) {
    let resolved = fallback;
    if (typeof resolveWhatsAppJid === 'function') {
      try { resolved = await resolveWhatsAppJid(message) || fallback; } catch { resolved = fallback; }
    }
    return String(resolved || '').replace(/:\d+@/, '@');
  }

  async function sendText(jid, text, quoted) {
    const options = quoted ? { quoted } : undefined;
    await sock.sendMessage(jid, { text }, options);
  }

  async function consumeReceipt(orderCode, jid, sourceMessage, boundJidInput = null) {
    const boundJid = String(boundJidInput || await boundWhatsAppJid(sourceMessage, jid)).replace(/:\d+@/, '@');
    if (!CODE_RE.test(orderCode) || !DIRECT_JID_RE.test(boundJid || '')) {
      await sendText(jid, 'Não foi possível processar o pedido ou o comprovante. Confira o código e tente novamente.', sourceMessage);
      return true;
    }
    let uploadedPath = null;
    try {
      const media = mediaMessage(sourceMessage, normalizeMessageContent);
      if (!media) return false;
      const raw = await downloadBuffer(media.payload, media.content);
      const normalized = await normalizeReceipt(raw);
      const digest = createHash('sha256').update(raw).digest('hex');
      uploadedPath = await uploadReceipt(normalized.bytes, normalized.mime, normalized.ext);
      const result = await rpc('kz_submit_receipt', {
        p_order_code: orderCode,
        p_whatsapp_jid: boundJid,
        p_storage_path: uploadedPath,
        p_sha256: digest,
      });
      if (!result?.ok || result.status === 'not_found') {
        await removeReceipt(uploadedPath);
        uploadedPath = null;
        await sendText(jid, 'Não foi possível processar o pedido ou o comprovante. Confira o código e tente novamente.', sourceMessage);
        return true;
      }
      if (result.status === 'rate_limited') {
        await removeReceipt(uploadedPath);
        uploadedPath = null;
        await sendText(jid, 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.', sourceMessage);
        return true;
      }
      await rpc('kz_clear_pending_confirmation', { p_whatsapp_jid: boundJid }).catch(() => false);
      if (result.status === 'em_analise') {
        await sendText(jid, `✅ Comprovante recebido para o pedido ${orderCode}.\n\nStatus: em análise. A equipe precisa conferir o valor no extrato bancário. A imagem, sozinha, não confirma o pagamento.`, sourceMessage);
      } else if (['pago', 'entregue'].includes(result.status)) {
        await sendText(jid, `✅ O pedido ${orderCode} já consta como ${result.status}. A entrega também está disponível em Minhas compras no site.`, sourceMessage);
      } else {
        await sendText(jid, `Comprovante recebido. Status atual do pedido ${orderCode}: ${String(result.status || 'em análise').replaceAll('_', ' ')}.`, sourceMessage);
      }
      return true;
    } catch (error) {
      if (uploadedPath) await removeReceipt(uploadedPath);
      const invalidReceipt = ['unsupported_receipt', 'receipt_too_large', 'receipt_too_large_after_processing'].includes(error?.message);
      if (invalidReceipt) {
        await sendText(jid, 'Envie JPG, PNG, WEBP ou PDF, com até 5 MB. Não consegui reconhecer o conteúdo real do arquivo.', sourceMessage);
      } else {
        console.error('[KZ Store] Falha ao receber comprovante:', error?.message || 'unknown');
        await sendText(jid, 'Não consegui receber o comprovante agora. Tente novamente mais tarde ou use o suporte do site.', sourceMessage);
      }
      return true;
    }
  }

  async function handleConfirm(message, commandText) {
    const jid = message?.key?.remoteJid;
    if (!DIRECT_JID_RE.test(jid || '')) {
      await sendText(jid, 'O comando .confirmar funciona somente no privado do bot.', message);
      return true;
    }
    if (!configured) {
      await sendText(jid, 'O recebimento de comprovantes está temporariamente indisponível. Use o botão de suporte na página do pedido.', message);
      return true;
    }
    const match = String(commandText || '').trim().match(/^\.confirmar\s+(KZ-[A-F0-9]{4}-[A-F0-9]{4})$/i);
    if (!match) {
      await sendText(jid, 'Use .confirmar KZ-XXXX-XXXX. Você pode anexar a imagem/PDF na legenda ou responder à mídia com esse comando.', message);
      return true;
    }
    const code = match[1].toUpperCase();
    const boundJid = await boundWhatsAppJid(message, jid);
    const media = mediaMessage(message, normalizeMessageContent);
    if (media) return consumeReceipt(code, jid, message, boundJid);
    try {
      const pending = await rpc('kz_set_pending_confirmation', { p_order_code: code, p_whatsapp_jid: boundJid });
      if (pending !== true) {
        await sendText(jid, 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.', message);
        return true;
      }
      await sendText(jid, `Pedido ${code} aguardando comprovante por até 10 minutos. Envie JPG, PNG, WEBP ou PDF (máximo 5 MB) nesta conversa.`, message);
    } catch (error) {
      console.error('[KZ Store] Não foi possível criar confirmação pendente:', error?.message || 'unknown');
      await sendText(jid, 'Não consegui iniciar o recebimento agora. Tente novamente ou use o suporte do site.', message);
    }
    return true;
  }

  async function hasPending(jid, message) {
    const boundJid = message ? await boundWhatsAppJid(message, jid) : String(jid || '').replace(/:\d+@/, '@');
    if (!configured || !DIRECT_JID_RE.test(boundJid || '')) return false;
    try { return Boolean(await rpc('kz_get_pending_confirmation', { p_whatsapp_jid: boundJid })); }
    catch { return false; }
  }

  async function handlePendingMedia(message, content) {
    const jid = message?.key?.remoteJid;
    if (!await hasPending(jid, message)) return false;
    const boundJid = await boundWhatsAppJid(message, jid);
    if (!DIRECT_JID_RE.test(boundJid)) return false;
    const media = mediaMessage({ ...message, message: content ?? message.message }, normalizeMessageContent);
    if (!media) return false;
    try {
      const code = await rpc('kz_get_pending_confirmation', { p_whatsapp_jid: boundJid });
      if (!code) return false;
      return consumeReceipt(String(code).toUpperCase(), jid, { ...message, message: content ?? message.message }, boundJid);
    } catch (error) {
      console.error('[KZ Store] Falha ao consultar confirmação pendente:', error?.message || 'unknown');
      return false;
    }
  }

  async function claimAndDeliver() {
    if (workerBusy || stopped || !configured || !sock?.user) return;
    workerBusy = true;
    let delivery = null;
    try {
      delivery = await rpc('kz_claim_delivery', {});
      if (!delivery?.order_id || !delivery?.lease_token || !delivery?.whatsapp_jid) return;
      // Download the private file with the bot account's authenticated token.
      const token = await accessToken();
      const response = await fetchImpl(`${supabaseUrl}/storage/v1/object/authenticated/kz-deliverables/${delivery.storage_path}`, {
        method: 'GET', headers: { apikey: publishableKey, Authorization: `Bearer ${token}` }, signal: timeoutSignal(60000), redirect: 'error',
      });
      if (!response.ok) throw new Error(`KZ deliverable download HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 100 * 1024 * 1024) throw new Error('invalid_deliverable_size');
      await sock.sendMessage(delivery.whatsapp_jid, {
        document: bytes,
        mimetype: delivery.mime_type || 'application/octet-stream',
        fileName: delivery.file_name || 'produto-kz',
        caption: `✅ Pagamento confirmado — pedido ${delivery.code}. Obrigado pela compra!`,
      });
      const completed = await rpc('kz_complete_delivery', { p_order_id: delivery.order_id, p_lease_token: delivery.lease_token });
      if (completed !== true) throw new Error('delivery_acknowledgement_not_committed');
    } catch (error) {
      if (delivery?.order_id && delivery?.lease_token) {
        await rpc('kz_fail_delivery', {
          p_order_id: delivery.order_id,
          p_lease_token: delivery.lease_token,
          p_error_code: String(error?.message || 'delivery_failed').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 80),
        }).catch(() => false);
      }
      console.error('[KZ Store] Entrega automática interrompida; revisão manual necessária:', error?.message || 'unknown');
    } finally {
      workerBusy = false;
    }
  }

  function startDeliveryWorker(intervalMs = 20000) {
    if (!configured || workerTimer) return;
    stopped = false;
    workerTimer = setInterval(() => { void claimAndDeliver(); }, Math.max(10000, intervalMs));
    workerTimer.unref?.();
    void claimAndDeliver();
  }

  function stop() {
    stopped = true;
    if (workerTimer) clearInterval(workerTimer);
    workerTimer = null;
  }

  return {
    configured,
    handleConfirm,
    handlePendingMedia,
    hasPending,
    startDeliveryWorker,
    stop,
  };
}
