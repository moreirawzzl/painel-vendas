import { notFound } from 'next/navigation';
import Image from 'next/image';
import { createUserSupabase } from '@/lib/supabase/server';
import { titleText, formatBRL } from '@/lib/format';
import { hasSupabaseConfig } from '@/lib/env';
import { BuyButton } from '@/components/buy-button';

export const dynamic = 'force-dynamic';
export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!hasSupabaseConfig()) notFound();
  const { slug } = await params;
  const supabase = await createUserSupabase();
  const { data: product } = await supabase.from('kz_products').select('*').eq('slug', slug).eq('status', 'published').maybeSingle();
  if (!product) notFound();
  const media = supabase.storage.from('kz-previews');
  const cover = product.preview_cover_path ? media.getPublicUrl(product.preview_cover_path).data.publicUrl : null;
  const description = titleText(product.description_segments);
  const title = titleText(product.title_segments);
  return <main className="container product-detail">
    <div className="product-detail-media">{cover ? <Image src={cover} alt={`Prévia de ${title}`} fill priority sizes="(max-width: 700px) 100vw, 55vw" /> : <div className="preview-placeholder"><span>KZ</span><small>PRÉVIA EM BREVE</small></div>}</div>
    <div className="product-detail-copy">
      <span className="eyebrow">Produto digital</span><h1>{(product.title_segments as Array<{text:string;color?:string|null}>).map((segment,index)=><span key={index} style={segment.color?{color:segment.color}:undefined}>{segment.text}</span>)}</h1>
      <p>{description}</p>
      <div className="product-detail-price"><strong>{formatBRL(product.price_cents)}</strong>{product.old_price_cents != null && <del>{formatBRL(product.old_price_cents)}</del>}</div>
      {product.stock === 0 ? <p>Produto indisponível no momento.</p> : <BuyButton productId={product.id} slug={product.slug} label={product.button_text || 'Comprar agora'} />}
      <div className="content-card trust-list"><strong>Como funciona</strong><p>1. Gere o pedido com valor e prazo visíveis.</p><p>2. Faça o Pix e envie o comprovante para análise.</p><p>3. Depois da confirmação no extrato, o arquivo aparece em Minhas compras e pode ser entregue pelo WhatsApp.</p><p>O comprovante, sozinho, nunca confirma o pagamento.</p></div>
    </div>
  </main>;
}
