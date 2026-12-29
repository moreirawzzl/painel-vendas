import Link from 'next/link';
import { ProductGrid, type StoreProduct } from '@/components/product-grid';
import { createUserSupabase } from '@/lib/supabase/server';
import { hasSupabaseConfig, hasAdminSupabaseConfig, env } from '@/lib/env';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { PreviewCard } from '@/components/preview-card';

export const dynamic = 'force-dynamic';

type SocialProof = { confirmedCount:number; minimum:number; recentConfirmed:boolean; weeklyBestSeller:string|null };
type Promotion = { title:string; endsAt:string; productId?:string; enabled:boolean };

async function loadStore() {
  if (!hasSupabaseConfig()) return { products: [] as StoreProduct[], intensity: 0.65, headline: 'Veja antes de levar', subheadline: 'Prévia real antes de comprar.', social: {confirmedCount:0,minimum:5,recentConfirmed:false,weeklyBestSeller:null} as SocialProof, promotions:[] as Promotion[] };
  const supabase = await createUserSupabase();
  const [{ data: products }, { data: settings }] = await Promise.all([
    supabase.from('kz_products').select('id,slug,title_segments,button_text,price_cents,old_price_cents,badge,preview_cover_path,preview_frames,is_featured,theme,display_order').eq('status','published').order('display_order').order('created_at'),
    supabase.from('kz_settings').select('key,value').in('key',['home','seasonal','social_proof']),
  ]);
  const settingsMap = Object.fromEntries((settings ?? []).map(row => [row.key, row.value as Record<string, unknown>]));
  const home = settingsMap.home ?? {};
  const seasonal = settingsMap.seasonal ?? {};
  let social:SocialProof={confirmedCount:0,minimum:typeof (settingsMap.social_proof as Record<string,unknown>|undefined)?.minimum==='number'?Number((settingsMap.social_proof as Record<string,unknown>).minimum):5,recentConfirmed:false,weeklyBestSeller:null};
  if(hasAdminSupabaseConfig()){
    try{
      const admin=createAdminSupabase();
      const {count}=await admin.from('kz_orders').select('id',{count:'exact',head:true}).in('status',['pago','entregue']);
      social.confirmedCount=count??0;
      const recentSince=new Date(Date.now()-24*60*60*1000).toISOString();
      const {count:recentCount}=await admin.from('kz_orders').select('id',{count:'exact',head:true}).in('status',['pago','entregue']).gte('paid_at',recentSince);
      social.recentConfirmed=(recentCount??0)>0 && social.confirmedCount>=social.minimum;
      const since=new Date(Date.now()-7*86400000).toISOString();
      const {data:items}=await admin.from('kz_order_items').select('product_slug,kz_orders!inner(status,paid_at)').in('kz_orders.status',['pago','entregue']).gte('kz_orders.paid_at',since).limit(1000);
      const counts=new Map<string,number>();for(const item of items??[])counts.set(item.product_slug,(counts.get(item.product_slug)??0)+1);
      const best=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0];if(best&&best[1]>=social.minimum){const bestProduct=(products??[]).find((product:any)=>product.slug===best[0]);social.weeklyBestSeller=bestProduct?bestProduct.title_segments.map((segment:any)=>segment.text).join(''):best[0];}
    }catch{/* social proof stays hidden if authoritative data is unavailable */}
  }
  return {
    products: (products ?? []) as StoreProduct[],
    intensity: typeof seasonal.snowIntensity === 'number' ? seasonal.snowIntensity : 0.65,
    headline: typeof home.headline === 'string' ? home.headline : 'Veja antes de levar',
    subheadline: typeof home.subheadline === 'string' ? home.subheadline : 'Prévia real antes de comprar.',
    social,
    promotions: (Array.isArray(settingsMap.promotions) ? settingsMap.promotions as Promotion[] : []).filter(p=>p.enabled===true && Number.isFinite(Date.parse(p.endsAt)) && Date.parse(p.endsAt)>Date.now()),
  };
}

export default async function HomePage() {
  const store = await loadStore();
  const featured = store.products.find(product => product.is_featured) ?? store.products[0];
  const supabase = hasSupabaseConfig() ? await createUserSupabase() : null;
  const preview = featured && supabase ? supabase.storage.from('kz-previews') : null;
  const cover = featured?.preview_cover_path && preview ? preview.getPublicUrl(featured.preview_cover_path).data.publicUrl : null;
  const frames = featured && preview ? featured.preview_frames.map(path=>preview.getPublicUrl(path).data.publicUrl) : [];
  const featuredCard = featured ? { id:featured.id,slug:featured.slug,title:featured.title_segments.map(segment=>segment.text).join(''),titleSegments:featured.title_segments,buttonText:featured.button_text,price_cents:featured.price_cents,old_price_cents:featured.old_price_cents,badge:featured.badge,preview_cover_url:cover,preview_frame_urls:frames,is_featured:true,theme:featured.theme??{} } : null;
  return (
    <main>
      <section className="container hero">
        <div className="hero-copy">
          <span className="eyebrow">Digital • Prévia real • Pix</span>
          <h1>{store.headline.split(' ').slice(0, -2).join(' ')} <em>{store.headline.split(' ').slice(-2).join(' ')}</em></h1>
          <p className="hero-lede">{store.subheadline} Explore os produtos, veja a prévia e saiba exatamente o que está comprando.</p>
          <div className="hero-actions"><Link href="#catalogo" className="button button-primary button-large">Explorar produtos <span aria-hidden="true">↓</span></Link><span className="hero-note">Sem contadores ou avaliações inventadas.</span></div>
        </div>
        <div className="hero-art" aria-label="Produto em destaque">
          <div className="hero-orbit" />
          {featuredCard ? <><PreviewCard product={featuredCard} autoStart /><Link className="button button-primary button-large hero-buy" href={`/produto/${featured.slug}`}>Comprar agora</Link></> : <div className="hero-product-frame"><div className="hero-product-empty"><strong>KZ</strong><small>PRÉVIA EM BREVE</small></div></div>}
          <div className="hero-stamp">PRÉVIA <small>veja antes de comprar</small></div>
        </div>
      </section>

      {(store.social.recentConfirmed || store.social.weeklyBestSeller) && <section className="container social-proof" aria-label="Compras confirmadas">{store.social.recentConfirmed&&<><span>{store.social.confirmedCount} compras confirmadas</span><span>Compra confirmada nas últimas 24 horas</span></>}{store.social.weeklyBestSeller&&<span>Mais vendido da semana: {store.social.weeklyBestSeller}</span>}</section>}
      {store.promotions.length>0 && <section className="container promotion-strip">{store.promotions.map((promotion,index)=>{const product=store.products.find(item=>item.id===promotion.productId);return <div className="promotion-live" key={`${promotion.title}-${index}`}><strong>{promotion.title}</strong><span>Válida até {new Date(promotion.endsAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</span>{product&&<Link href={`/produto/${product.slug}`}>Ver oferta ↗</Link>}</div>;})}</section>}
      <section id="catalogo" className="container catalog-section">
        <div className="section-head"><div><span className="eyebrow">Catálogo</span><h2>Escolha com clareza.</h2></div><p>As informações, valores e disponibilidade vêm do catálogo publicado. Sem escassez ou prova social simulada.</p></div>
        {store.products.length > 0 && supabase ? <ProductGrid products={store.products} supabase={supabase} /> : <div className="empty-catalog"><strong>Catálogo em preparação</strong><p>Os produtos ainda não foram publicados. Quando o administrador cadastrar os itens e as prévias, eles aparecerão aqui automaticamente.</p></div>}
      </section>

      <section className="container trust-row" aria-label="Como funciona">
        <div className="trust-item"><strong>01 · Escolha</strong><p>Veja a descrição e a prévia antes de fechar a compra.</p></div>
        <div className="trust-item"><strong>02 · Pague</strong><p>Gere o pedido e faça o Pix com o valor exibido.</p></div>
        <div className="trust-item"><strong>03 · Receba</strong><p>O pagamento é conferido e o arquivo fica em Minhas compras.</p></div>
      </section>
    </main>
  );
}
