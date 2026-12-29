import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { SnowCanvas } from '@/components/snow-canvas';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CookieBanner } from '@/components/cookie-banner';
import { env, hasSupabaseConfig } from '@/lib/env';
import { createUserSupabase } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: { default: env.NEXT_PUBLIC_SITE_NAME, template: `%s | ${env.NEXT_PUBLIC_SITE_NAME}` },
  description: 'Loja de produtos digitais com prévias reais, pagamento Pix e entrega protegida.',
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#000000' };

async function appearance(){
  const fallback={brand:{name:env.NEXT_PUBLIC_SITE_NAME,shortName:env.NEXT_PUBLIC_SITE_MARK,tagline:'Prévia real, informação clara e compra segura.',logoPath:null as string|null,theme:'natal'},seasonal:{theme:'natal',snowIntensity:.65},footer:'Suporte disponível pelo WhatsApp.'};
  if(!hasSupabaseConfig())return fallback;
  try{
    const supabase=await createUserSupabase();
    const {data}=await supabase.from('kz_settings').select('key,value').in('key',['brand','seasonal','home']);
    const map=Object.fromEntries((data??[]).map(row=>[row.key,row.value as Record<string,unknown>]));
    const brand={...fallback.brand,...map.brand};const seasonal={...fallback.seasonal,...map.seasonal};
    const home=map.home??{};return {brand:{name:String(brand.name||fallback.brand.name),shortName:String(brand.shortName||fallback.brand.shortName),tagline:String(brand.tagline||fallback.brand.tagline),logoPath:typeof brand.logoPath==='string'?brand.logoPath:null,theme:String(brand.theme||'natal')},seasonal:{theme:String(seasonal.theme||brand.theme||'natal'),snowIntensity:typeof seasonal.snowIntensity==='number'?seasonal.snowIntensity:.65},footer:typeof home.footer==='string'?home.footer:fallback.footer};
  }catch{return fallback;}
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const {brand,seasonal,footer}=await appearance();
  return <html lang="pt-BR"><body><SnowCanvas intensity={seasonal.snowIntensity}/><div className="site-shell" data-season={seasonal.theme}><SiteHeader brand={brand}/><div className="site-content">{children}</div><SiteFooter brand={brand} footer={footer}/></div><CookieBanner/></body></html>;
}
