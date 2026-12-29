'use client';

import { useEffect, useState } from 'react';

type Props = { orderId: string; initialStatus: string; initialRefusedReason?: string | null };
const labels: Record<string, string> = {
  aguardando_pagamento: 'Aguardando pagamento', em_analise: 'Comprovante em análise', pago: 'Pagamento confirmado', entregue: 'Pedido entregue',
  expirado: 'Pedido expirado', recusado: 'Pagamento recusado', cancelado: 'Pedido cancelado', reembolsado: 'Reembolsado',
};

export function OrderStatus({ orderId, initialStatus, initialRefusedReason = null }: Props) {
  const [status, setStatus] = useState(initialStatus);
  const [refusedReason, setRefusedReason] = useState(initialRefusedReason);
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(`/api/orders/${orderId}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (active && typeof data.status === 'string') { setStatus(data.status); setRefusedReason(typeof data.refused_reason === 'string' ? data.refused_reason : null); }
      } catch { /* The order page remains usable if polling is briefly unavailable. */ }
    };
    const timer = setInterval(poll, 8000);
    void poll();
    return () => { active = false; clearInterval(timer); };
  }, [orderId]);
  return <span className="order-status-wrap"><span className={`order-status status-${status}`} aria-live="polite">{labels[status] ?? 'Status indisponível'}</span>{status === 'recusado' && refusedReason && <small className="refused-reason">Motivo: {refusedReason}</small>}</span>;
}
