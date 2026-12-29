'use client';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { createBrowserSupabase } from '@/lib/supabase/client';
import { formatBRL } from '@/lib/format';

type Product = {
  id: string; slug: string; title_segments: Array<{text:string;color?:string|null}>; description_segments:Array<{text:string;color?:string|null}>;
  price_cents:number; old_price_cents:number|null; badge:string|null; button_text:string; theme:Record<string, any>;
  preview_cover_path:string|null; preview_video_path:string|null; preview_frames:string[]; is_featured:boolean; stock:number|null; status:'draft'|'published'|'archived'; display_order:number;
};
type Editor = {
  id?:string; slug:string; title:string; description:string; price:string; oldPrice:string; badge:string; buttonText:string;
  textColor:string; background:string; border:string; borderWidth:number; glow:number; barColor:string; buttonColor:string; badgeColor:string;
  highlightWords:string; highlightColor:string; barPosition:'top'|'bottom'; coverPath:string|null; videoPath:string|null; frames:string[]; featured:boolean; stock:string; status:'draft'|'published'|'archived'; displayOrder:string;
};
const blank: Editor = { slug:'',title:'',description:'',price:'',oldPrice:'',badge:'',buttonText:'Comprar agora',textColor:'#f4f7fb',background:'#090b0d',border:'#26312d',borderWidth:1,glow:.08,barColor:'#1f7a4d',buttonColor:'#e0263e',badgeColor:'#f4c45a',highlightWords:'',highlightColor:'#f4c45a',barPosition:'top',coverPath:null,videoPath:null,frames:[],featured:false,stock:'',status:'draft',displayOrder:'0' };

function toEditor(p:Product):Editor {
  return { id:p.id,slug:p.slug,title:(p.title_segments??[]).map(x=>x.text).join(''),description:(p.description_segments??[]).map(x=>x.text).join(''),price:(p.price_cents/100).toFixed(2).replace('.',','),oldPrice:p.old_price_cents==null?'':(p.old_price_cents/100).toFixed(2).replace('.',','),badge:p.badge??'',buttonText:p.button_text??'Comprar agora',textColor:p.theme?.text??'#f4f7fb',background:p.theme?.background??'#090b0d',border:p.theme?.border??'#26312d',borderWidth:p.theme?.borderWidth??1,glow:p.theme?.glow??.08,barColor:p.theme?.barColor??'#1f7a4d',buttonColor:p.theme?.buttonColor??'#e0263e',badgeColor:p.theme?.badgeColor??'#f4c45a',highlightWords:'',highlightColor:'#f4c45a',barPosition:p.theme?.barPosition==='bottom'?'bottom':'top',coverPath:p.preview_cover_path,videoPath:p.preview_video_path,frames:p.preview_frames??[],featured:p.is_featured,stock:p.stock==null?'':String(p.stock),status:p.status,displayOrder:String(p.display_order) };
}
function cents(value:string):number { const n=Number(value.replace(/\./g,'').replace(',','.')); if(!Number.isFinite(n)||n<0)throw new Error('Preço inválido.'); return Math.round(n*100); }
function luminance(hex:string):number{const values=hex.replace('#','').match(/.{2}/g)?.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)??[0,0,0];return .2126*values[0]+.7152*values[1]+.0722*values[2];}
function contrastRatio(a:string,b:string):number{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}

export function AdminProductsManager() {
  const [products,setProducts]=useState<Product[]>([]); const [editor,setEditor]=useState<Editor>(blank); const [busy,setBusy]=useState(false); const [message,setMessage]=useState('');
  const supabase=useMemo(()=>createBrowserSupabase(),[]);
  async function refresh() { const r=await fetch('/api/admin/products',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error??'Erro ao carregar catálogo.');setProducts(d.products??[]); }
  useEffect(()=>{void refresh().catch(e=>setMessage(e.message));},[]);
  function set<K extends keyof Editor>(key:K,value:Editor[K]){setEditor(prev=>({...prev,[key]:value}));}
  async function getSignedUpload(productId:string,kind:'cover'|'frame'|'video',file:Blob){
    const contentType=kind==='video'?'video/mp4':'image/webp';
    const response=await fetch('/api/admin/media',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId,kind,contentType,size:file.size})});
    const data=await response.json();if(!response.ok)throw new Error(data.error??'Não foi possível gerar o upload.');
    const {error}=await supabase.storage.from(data.bucket).uploadToSignedUrl(data.path,data.token,file,{contentType,upsert:false});
    if(error)throw new Error('Falha ao enviar mídia para o Storage.');
    const finalized=await fetch('/api/admin/media/finalize',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId,kind,sourcePath:data.path})});
    const result=await finalized.json();if(!finalized.ok)throw new Error(result.error??'Não foi possível validar a mídia.');
    return result.path as string;
  }
  async function uploadCover(file:File){
    if(!editor.id)throw new Error('Salve o produto como rascunho antes de carregar a mídia.');
    const sharpBlob=await createImageBitmap(file).then(bitmap=>{
      const canvas=document.createElement('canvas');const scale=Math.min(1,1280/bitmap.width);canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas indisponível.');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Não foi possível converter a capa.')),'image/webp',.86));
    });
    const path=await getSignedUpload(editor.id,'cover',sharpBlob);set('coverPath',path);setMessage('Capa enviada como WebP. Salve o produto para publicar a alteração.');
  }
  async function uploadVideoAndExtract(file:File){
    if(!editor.id)throw new Error('Salve o produto como rascunho antes de carregar a mídia.');
    const videoPath=await getSignedUpload(editor.id,'video',file);set('videoPath',videoPath);
    const url=URL.createObjectURL(file);const video=document.createElement('video');video.src=url;video.muted=true;video.playsInline=true;video.preload='metadata';
    await new Promise<void>((resolve,reject)=>{video.onloadedmetadata=()=>resolve();video.onerror=()=>reject(new Error('Não foi possível ler o vídeo.'));});
    const duration=video.duration;if(!Number.isFinite(duration)||duration<=0)throw new Error('Duração de vídeo inválida.');
    const count=Math.max(8,Math.min(12,10));const frames:string[]=[];
    const width=480;const height=Math.max(1,Math.round((video.videoHeight/video.videoWidth)*width));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas indisponível.');
    try{
      for(let i=0;i<count;i++){
        video.currentTime=Math.min(Math.max(.05,duration*((i+.5)/count)),Math.max(.05,duration-.05));
        await new Promise<void>((resolve,reject)=>{video.onseeked=()=>resolve();video.onerror=()=>reject(new Error('Falha ao extrair quadro.'));});
        ctx.drawImage(video,0,0,width,height);
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Falha ao converter quadro WebP.')),'image/webp',.78));
        frames.push(await getSignedUpload(editor.id,'frame',blob));
      }
    }finally{URL.revokeObjectURL(url);video.removeAttribute('src');video.load();}
    set('frames',frames);if(!editor.coverPath)set('coverPath',frames[0]??null);setMessage(`${frames.length} quadros WebP enviados. Salve o produto para atualizar a prévia.`);
  }
  async function uploadDeliverable(file:File){
    if(!editor.id)throw new Error('Salve o produto como rascunho antes de enviar o arquivo de entrega.');
    if(file.size<1||file.size>100*1024*1024)throw new Error('O arquivo deve ter até 100 MB.');
    const init=await fetch(`/api/admin/products/${editor.id}/deliverable`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({step:'init',fileName:file.name,size:file.size})});
    const slot=await init.json();if(!init.ok)throw new Error(slot.error??'Não foi possível preparar o envio.');
    const {error}=await supabase.storage.from(slot.bucket).uploadToSignedUrl(slot.path,slot.token,file,{contentType:slot.contentType,upsert:false});
    if(error)throw new Error('Falha ao enviar o arquivo privado.');
    const completed=await fetch(`/api/admin/products/${editor.id}/deliverable`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({step:'complete',fileName:file.name,sourcePath:slot.path})});
    const result=await completed.json();if(!completed.ok)throw new Error(result.error??'Não foi possível publicar a entrega.');
    setMessage(`Arquivo de entrega versão ${result.deliverable.version} publicado em armazenamento privado.`);
  }
  async function save(event:FormEvent){
    event.preventDefault();setBusy(true);setMessage('');
    try{
      const priceCents=cents(editor.price);const oldPriceCents=editor.oldPrice.trim()?cents(editor.oldPrice):null;
      const highlighted=new Set(editor.highlightWords.split(',').map(s=>s.trim().toLocaleLowerCase('pt-BR')).filter(Boolean));
      const titleSegments=editor.title.split(/(\s+)/).filter(Boolean).map(text=>({text,color:highlighted.has(text.trim().toLocaleLowerCase('pt-BR'))?editor.highlightColor:null}));
      const data={id:editor.id,slug:editor.slug.trim(),titleSegments,descriptionSegments:[{text:editor.description,color:null}],priceCents,oldPriceCents,badge:editor.badge||null,buttonText:editor.buttonText,theme:{text:editor.textColor,background:editor.background,border:editor.border,borderWidth:editor.borderWidth,glow:editor.glow,barColor:editor.barColor,barPosition:editor.barPosition,buttonColor:editor.buttonColor,badgeColor:editor.badgeColor},previewCoverPath:editor.coverPath,previewVideoPath:editor.videoPath,previewFrames:editor.frames,isFeatured:editor.featured,stock:editor.stock===''?null:Number(editor.stock),status:editor.status,displayOrder:Number(editor.displayOrder)};
      const response=await fetch('/api/admin/products',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error??'Falha ao salvar.');
      setEditor(toEditor(result.product));setMessage('Produto salvo.');await refresh();
    }catch(e){setMessage(e instanceof Error?e.message:'Falha ao salvar o produto.');}
    finally{setBusy(false);}
  }
  async function duplicate(){const copy={...editor,id:undefined,slug:`${editor.slug}-copia`,title:`${editor.title} — cópia`,status:'draft' as const,featured:false,coverPath:null,videoPath:null,frames:[]};setEditor(copy);setMessage('Cópia preparada como rascunho. Salve para criar o novo produto.');}
  return <div className="admin-products-layout">
    <aside className="admin-product-list"><div className="split-head"><h3>Produtos</h3><button className="button button-ghost" onClick={()=>setEditor(blank)}>+ Novo</button></div>
      {products.map(product=><button key={product.id} className={`admin-product-choice ${editor.id===product.id?'selected':''}`} onClick={()=>setEditor(toEditor(product))}><strong>{product.slug}</strong><small>{product.status} · {formatBRL(product.price_cents)}</small></button>)}
    </aside>
    <form className="content-card admin-product-editor" onSubmit={save}>
      <div className="split-head"><div><span className="eyebrow">Editor de anúncios</span><h3>{editor.id?'Editar produto':'Novo produto'}</h3></div><button className="button button-primary" type="submit" disabled={busy}>{busy?'Salvando…':'Salvar produto'}</button></div>
      <div className="admin-editor-grid">
        <label>Slug<input required value={editor.slug} onChange={e=>set('slug',e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} /></label>
        <label>Preço (R$)<input required inputMode="decimal" placeholder="29,90" value={editor.price} onChange={e=>set('price',e.target.value)} /></label>
        <label>Título<input required maxLength={180} value={editor.title} onChange={e=>set('title',e.target.value)} /></label>
        <label>Preço anterior (R$)<input inputMode="decimal" value={editor.oldPrice} onChange={e=>set('oldPrice',e.target.value)} /><small>Preencha somente se esse preço realmente foi praticado.</small></label>
        <label className="wide">Descrição<textarea rows={3} value={editor.description} onChange={e=>set('description',e.target.value)} /></label>
        <label>Selo<input maxLength={40} value={editor.badge} onChange={e=>set('badge',e.target.value)} /></label>
        <label>Texto do botão<input maxLength={40} value={editor.buttonText} onChange={e=>set('buttonText',e.target.value)} /></label>
        <label>Palavras destacadas (separadas por vírgula)<input value={editor.highlightWords} onChange={e=>set('highlightWords',e.target.value)} placeholder="Premium, VIP" /></label>
        <label>Cor das palavras<input type="color" value={editor.highlightColor} onChange={e=>set('highlightColor',e.target.value)} /></label>
        {(['textColor','background','border','barColor','buttonColor','badgeColor'] as const).map(key=><label key={key}>{({textColor:'Cor do texto',background:'Fundo do card',border:'Borda',barColor:'Barra superior',buttonColor:'Botão',badgeColor:'Selo'} as Record<string,string>)[key]}<input type="color" value={editor[key]} onChange={e=>set(key,e.target.value)} /></label>)}
        <label>Posição da barra<select value={editor.barPosition} onChange={e=>set('barPosition',e.target.value as Editor['barPosition'])}><option value="top">Superior</option><option value="bottom">Inferior</option></select></label>
        <label>Espessura da borda<input type="range" min="0" max="12" step="1" value={editor.borderWidth} onChange={e=>set('borderWidth',Number(e.target.value))} /></label>
        <label>Brilho da borda<input type="range" min="0" max="1" step="0.01" value={editor.glow} onChange={e=>set('glow',Number(e.target.value))} /></label>
        <label>Estoque (vazio = ilimitado)<input type="number" min="0" value={editor.stock} onChange={e=>set('stock',e.target.value)} /></label>
        <label>Ordem<input type="number" value={editor.displayOrder} onChange={e=>set('displayOrder',e.target.value)} /></label>
        <label>Status<select value={editor.status} onChange={e=>set('status',e.target.value as Editor['status'])}><option value="draft">Rascunho</option><option value="published">Publicado</option><option value="archived">Arquivado</option></select></label>
        <label className="check-label"><input type="checkbox" checked={editor.featured} onChange={e=>set('featured',e.target.checked)} /> Produto em destaque</label>
      </div>
      <div className="media-editor"><div><strong>Mídia e prévia</strong><small>Imagens são convertidas para WebP. O vídeo original fica em bucket privado.</small></div>
        <label className="button button-ghost">Carregar capa<input type="file" accept="image/*" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void uploadCover(f).catch(err=>setMessage(err.message));}} /></label>
        <label className="button button-ghost">Carregar vídeo e extrair 8–12 quadros<input type="file" accept="video/mp4" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void uploadVideoAndExtract(f).catch(err=>setMessage(err.message));}} /></label>
        <label className="button button-ghost">Arquivo entregue após pagamento (.zip, .pdf, .exe, .7z, .rar)<input type="file" accept=".zip,.pdf,.exe,.7z,.rar" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void uploadDeliverable(f).catch(err=>setMessage(err.message));}} /></label>
        <small>{editor.frames.length} quadros cadastrados · {editor.coverPath?'capa definida':'sem capa'} · {editor.videoPath?'vídeo privado cadastrado':'sem vídeo'}</small>
        {editor.frames.length>0&&<div className="frame-reorder">{editor.frames.map((frame,index)=><div className="frame-reorder-item" key={frame}><span>Quadro {index+1}</span><button type="button" className="button button-ghost" disabled={index===0} onClick={()=>set('frames',editor.frames.map((v,i)=>i===index?editor.frames[index-1]:i===index-1?frame:v))}>←</button><button type="button" className="button button-ghost" disabled={index===editor.frames.length-1} onClick={()=>set('frames',editor.frames.map((v,i)=>i===index?editor.frames[index+1]:i===index+1?frame:v))}>→</button></div>)}</div>}
      </div>
      <div className="contrast-warning" hidden={contrastRatio(editor.textColor,editor.background)>=4.5}>Atenção: contraste do texto abaixo de 4,5:1. A prévia pode ficar difícil de ler.</div>
      <div className="live-preview" data-bar-position={editor.barPosition} style={{background:editor.background,color:editor.textColor,borderColor:editor.border,borderWidth:editor.borderWidth,boxShadow:`0 0 35px rgba(31,122,77,${editor.glow})`}}>
        <div className="live-preview-bar" style={{background:editor.barColor}} />{editor.badge&&<span style={{color:editor.badgeColor}}>{editor.badge}</span>}<h4>{editor.title||'Título do produto'}</h4><p>{editor.description||'Descrição do produto.'}</p><strong>{editor.price?`R$ ${editor.price}`:'R$ 0,00'}</strong><button type="button" style={{background:editor.buttonColor}}>{editor.buttonText}</button>
      </div>
      {editor.id&&<div className="admin-editor-actions"><button type="button" className="button button-ghost" onClick={duplicate}>Duplicar produto</button><button type="button" className="button button-ghost" onClick={()=>setEditor({...editor,status:editor.status==='published'?'draft':'published'})}>{editor.status==='published'?'Retirar publicação':'Publicar'}</button></div>}
      {message&&<p role="status" className="form-success">{message}</p>}
    </form>
  </div>;
}
