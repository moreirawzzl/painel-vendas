export function ProductGridSkeleton() {
  return <div className="product-grid" aria-label="Carregando produtos">{Array.from({ length: 3 }, (_, index) => <div className="product-card skeleton-card" key={index}><div className="skeleton skeleton-media"/><div className="skeleton-lines"><div className="skeleton skeleton-line"/><div className="skeleton skeleton-line short"/><div className="skeleton skeleton-button"/></div></div>)}</div>;
}

export function PageSkeleton() {
  return <main className="container page-loading"><div className="skeleton skeleton-heading"/><div className="skeleton skeleton-line wide"/><ProductGridSkeleton/></main>;
}
