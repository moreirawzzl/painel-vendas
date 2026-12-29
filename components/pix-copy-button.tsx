'use client';
import { useState } from 'react';
export function PixCopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="button button-ghost" onClick={async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setCopied(false); }
  }}>{copied ? 'Código copiado' : 'Copiar código Pix'}</button>;
}
