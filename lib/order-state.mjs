const transitions = {
  aguardando_pagamento: new Set(['em_analise', 'pago', 'expirado', 'recusado', 'cancelado']),
  em_analise: new Set(['pago', 'recusado', 'cancelado', 'expirado']),
  expirado: new Set(['em_analise', 'pago', 'recusado', 'cancelado']),
  pago: new Set(['entregue', 'reembolsado']),
  entregue: new Set(['reembolsado']),
  recusado: new Set([]),
  cancelado: new Set([]),
  reembolsado: new Set([]),
};

export function canTransitionOrder(from, to) {
  return Boolean(transitions[from]?.has(to));
}

export function assertOrderTransition(from, to) {
  if (!canTransitionOrder(from, to)) throw new Error(`Transição inválida: ${from} -> ${to}`);
  return true;
}
