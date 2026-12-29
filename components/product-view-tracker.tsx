'use client';
import { useEffect, useRef } from 'react';

export function ProductViewTracker({ productId }: { productId: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const target = ref.current; if (!target) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = false;
    const observer = new IntersectionObserver(entries => {
      const visible = entries[0]?.intersectionRatio >= 0.5;
      if (visible && !sent && !timer) {
        timer = setTimeout(() => {
          sent = true;
          if (localStorage.getItem('kz-cookie-choice') !== 'all') return;
          void fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productId, eventType: 'view' }), keepalive: true }).catch(() => undefined);
        }, 1000);
      } else if (!visible && timer) { clearTimeout(timer); timer = undefined; }
    }, { threshold: [0, 0.5, 1] });
    observer.observe(target);
    return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
  }, [productId]);
  return <span ref={ref} className="tracker-anchor" aria-hidden="true" />;
}
