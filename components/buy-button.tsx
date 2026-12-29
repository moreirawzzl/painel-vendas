'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function BuyButton({ productId, slug, label = 'Comprar agora' }: { productId: string; slug: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  async function buy() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (localStorage.getItem('kz-cookie-choice') === 'all') void fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productId, eventType: 'click' }), keepalive: true }).catch(() => undefined);
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productId, idempotencyKey }) });
      const data = await response.json();
      if (response.status === 401 || data.login) { router.push(`/login?next=${encodeURIComponent(`/produto/${slug}`)}`); return; }
      if (response.status === 403 && data.mfaRequired) { router.push(`/seguranca?next=${encodeURIComponent(`/produto/${slug}`)}`); return; }
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível iniciar a compra.');
      router.push(`/checkout/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao iniciar compra.');
    } finally { setBusy(false); }
  }
  return <div className="buy-action"><button className="button button-primary button-large" disabled={busy} onClick={buy}>{busy ? 'Criando pedido…' : label}</button>{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
