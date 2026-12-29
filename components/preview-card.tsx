'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatBRL } from '@/lib/format';
import { ProductViewTracker } from '@/components/product-view-tracker';

type Props = { product: {
  id: string; slug: string; title: string; price_cents: number; old_price_cents: number | null;
  badge: string | null; buttonText?: string; preview_cover_url: string | null; preview_frame_urls: string[]; is_featured: boolean;
  titleSegments?: Array<{text:string;color?:string|null}>;
  theme?: { background?: string; text?: string; border?: string; borderWidth?: number; glow?: number; barColor?: string; barPosition?: 'top'|'bottom'; buttonColor?: string; badgeColor?: string };
} };

export function PreviewCard({ product, autoStart = false }: Props & { autoStart?: boolean }) {
  const [previewing, setPreviewing] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasFrames = product.preview_frame_urls.length >= 2;

  const stopPreview = () => {
    if (startTimer.current) clearTimeout(startTimer.current);
    if (interval.current) clearInterval(interval.current);
    startTimer.current = null;
    interval.current = null;
    setPreviewing(false);
    setFrameIndex(0);
  };

  const startPreview = () => {
    if (!hasFrames || window.matchMedia('(prefers-reduced-motion: reduce)').matches || previewing) return;
    if (startTimer.current) clearTimeout(startTimer.current);
    startTimer.current = setTimeout(() => {
      setPreviewing(true);
      setFrameIndex(0);
      interval.current = setInterval(() => setFrameIndex((index) => (index + 1) % product.preview_frame_urls.length), 600);
    }, 120);
  };

  useEffect(() => { if (autoStart) startPreview(); return () => stopPreview(); }, [autoStart, product.preview_frame_urls.length]);
  const imageUrl = previewing && hasFrames ? product.preview_frame_urls[frameIndex] : product.preview_cover_url;
  const theme = product.theme ?? {};

  return (
    <article className={`product-card ${product.is_featured ? 'product-card-featured' : ''}`} style={{ '--card-bg': theme.background ?? '#090b0d', '--card-text': theme.text ?? '#f4f7fb', '--card-border': theme.border ?? '#26312d', '--card-border-width': `${theme.borderWidth ?? 1}px`, '--card-glow': String(theme.glow ?? 0.08), '--card-bar': theme.barColor ?? '#1f7a4d', '--card-bar-top': theme.barPosition === 'bottom' ? 'auto' : '0px', '--card-bar-bottom': theme.barPosition === 'bottom' ? '0px' : 'auto', '--card-button': theme.buttonColor ?? '#e0263e' } as CSSProperties}>
      <ProductViewTracker productId={product.id} />
      <div className="product-card-media" onMouseEnter={startPreview} onMouseLeave={stopPreview} onFocus={startPreview} onBlur={stopPreview}>
        <Link href={`/produto/${product.slug}`} className="product-media-link" aria-label={`Ver ${product.title}`}>
          {imageUrl ? <Image src={imageUrl} alt={`Prévia de ${product.title}`} fill sizes="(max-width: 700px) 92vw, (max-width: 1200px) 45vw, 30vw" priority={product.is_featured} /> : <div className="preview-placeholder"><span>KZ</span><small>PRÉVIA EM BREVE</small></div>}
        </Link>
        {product.badge && <span className="product-badge">{product.badge}</span>}
        {hasFrames && <button className="preview-toggle" type="button" aria-pressed={previewing} onClick={() => previewing ? stopPreview() : startPreview()}>{previewing ? 'Parar prévia' : '▶ Prévia'}</button>}
        {previewing && <div className="preview-progress"><span style={{ width: `${((frameIndex + 1) / product.preview_frame_urls.length) * 100}%` }} /></div>}
      </div>
      <div className="product-card-copy">
        <Link href={`/produto/${product.slug}`} className="product-title">{product.titleSegments?.length ? product.titleSegments.map((segment,index)=><span key={index} style={segment.color?{color:segment.color}:undefined}>{segment.text}</span>) : product.title}</Link>
        <div className="product-price-row"><strong>{formatBRL(product.price_cents)}</strong>{product.old_price_cents && <del>{formatBRL(product.old_price_cents)}</del>}</div>
        <Link className="button button-card" href={`/produto/${product.slug}`}>{product.buttonText || 'Ver produto'} <span aria-hidden="true">↗</span></Link>
      </div>
    </article>
  );
}
