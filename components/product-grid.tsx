import { PreviewCard } from '@/components/preview-card';

export type StoreProduct = {
  id: string; slug: string; title_segments: Array<{ text: string; color?: string | null }>; button_text?: string; price_cents: number; old_price_cents: number | null;
  badge: string | null; preview_cover_path: string | null; preview_frames: string[]; is_featured: boolean;
  theme: { background?: string; text?: string; border?: string; borderWidth?: number; glow?: number; barColor?: string; barPosition?: 'top'|'bottom'; buttonColor?: string; badgeColor?: string } | null;
};

export function ProductGrid({ products, supabase }: { products: StoreProduct[]; supabase: { storage: { from: (bucket: string) => { getPublicUrl: (path: string) => { data: { publicUrl: string } } } } } }) {
  return (
    <div className="product-grid">
      {products.map((product) => {
        const preview = supabase.storage.from('kz-previews');
        const cover = product.preview_cover_path ? preview.getPublicUrl(product.preview_cover_path).data.publicUrl : null;
        const frames = product.preview_frames.map((path) => preview.getPublicUrl(path).data.publicUrl);
        return <PreviewCard key={product.id} product={{
          id: product.id, slug: product.slug,
          title: product.title_segments.map((segment) => segment.text).join(''), titleSegments: product.title_segments,
          price_cents: product.price_cents, old_price_cents: product.old_price_cents,
          badge: product.badge, buttonText: product.button_text ?? 'Ver produto', preview_cover_url: cover, preview_frame_urls: frames,
          is_featured: product.is_featured, theme: product.theme ?? {},
        }} />;
      })}
    </div>
  );
}
