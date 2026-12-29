'use client';

import { useEffect, useState } from 'react';

export function CookieBanner() {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setVisible(!localStorage.getItem('kz-cookie-choice')); }, []);
  if (!visible) return null;
  const choose = (value: 'essential' | 'all') => {
    localStorage.setItem('kz-cookie-choice', value);
    setVisible(false);
  };
  return (
    <aside className="cookie-banner" aria-label="Preferências de cookies">
      <div><strong>Cookies e privacidade</strong><p>Usamos cookies essenciais para login e segurança. Métricas de navegação são agregadas e pseudonimizadas.</p></div>
      <div className="cookie-actions"><button className="button button-ghost" onClick={() => choose('essential')}>Somente essenciais</button><button className="button button-primary" onClick={() => choose('all')}>Aceitar</button></div>
    </aside>
  );
}
