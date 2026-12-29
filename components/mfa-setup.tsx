'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function MfaSetup({ next = '/minhas-compras' }: { next?: string }) {
  const router = useRouter();
  const [factor, setFactor] = useState('');
  const [pendingFactor, setPendingFactor] = useState(false);
  const [qr, setQr] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function begin() {
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/mfa/enroll', { method: 'POST' }); const d = await r.json();
      if (!r.ok) throw new Error(d.message ?? d.error ?? 'Falha ao iniciar TOTP.');
      if (d.alreadyEnrolled) { setFactor(d.factorId); setPendingFactor(false); setMessage('Você já possui um autenticador verificado. Informe o código atual para elevar a sessão a AAL2.'); return; }
      setFactor(d.factorId); setPendingFactor(Boolean(d.pending)); setQr(d.qrCode ?? ''); setSecret(d.secret ?? ''); if(d.pending)setMessage(d.message ?? 'Existe um cadastro pendente.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Erro ao iniciar.'); }
    finally { setBusy(false); }
  }
  async function removePending() {
    if (!factor) return;
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/mfa/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ factorId: factor }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'Falha ao remover cadastro.');
      setFactor(''); setPendingFactor(false); setQr(''); setSecret(''); setCode(''); setMessage('Cadastro pendente removido. Inicie novamente.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Erro ao remover.'); }
    finally { setBusy(false); }
  }
  async function verify() {
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/mfa/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ factorId: factor, code }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'Código inválido.');
      setMessage('Autenticador verificado. A sessão agora está em AAL2.');
      router.push(next);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Erro ao verificar.'); }
    finally { setBusy(false); }
  }
  return <div className="content-card">
    {!factor && <button className="button button-primary" onClick={begin} disabled={busy}>{busy ? 'Preparando…' : 'Configurar TOTP'}</button>}
    {pendingFactor && <button className="button button-ghost" type="button" onClick={removePending} disabled={busy}>Remover cadastro pendente e recomeçar</button>}
    {qr && <><p>Leia o QR Code no Google Authenticator, 1Password, Authy ou outro aplicativo compatível.</p><img className="mfa-qr" src={qr} alt="QR Code para configurar TOTP" /><div className="form-field"><label>Chave de configuração manual</label><code className="order-code">{secret}</code></div></>}
    {factor && !pendingFactor && <><div className="form-field"><label htmlFor="totp">Código de 6 dígitos do aplicativo</label><input id="totp" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} maxLength={8} /></div><button className="button button-primary" onClick={verify} disabled={busy || !/^\d{6,8}$/.test(code)}>{busy ? 'Verificando…' : 'Verificar autenticador'}</button></>}
    {message && <p role="status">{message}</p>}
    <p className="muted-note">Códigos de recuperação: o suporte nativo a recovery codes do Supabase permanece experimental e precisa ser habilitado no projeto Auth. Este pacote não simula códigos de recuperação nem os apresenta como ativos. Até a configuração, mantenha um segundo autenticador seguro.</p>
  </div>;
}
