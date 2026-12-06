'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/ui/LocLink';
import { ArrowRight, Package } from 'lucide-react';
import { cachedJson } from '@/lib/client-cache';
import { useInView } from '@/lib/useInView';
import { useLanguage } from '@/contexts/LanguageContext';
import { ProductTile } from '@/components/product/ProductTile';

const BG = ['from-brand-700 to-brand-950', 'from-amber-600 to-orange-800', 'from-teal-600 to-teal-900'];

function Block({ cat, tone }: { cat: any; tone: number }) {
  const { t, L } = useLanguage();
  const [box, seen] = useInView<HTMLElement>('250px');
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => { if (!seen) return; let live = true; cachedJson(`/api/products?categorySlug=${encodeURIComponent(cat.slug)}&limit=6`, { ttlMs: 2 * 60_000 }).then((d: any) => live && setItems((d.items || []).slice(0, 6))).catch(() => live && setItems([])); return () => { live = false; }; }, [seen, cat.slug]);
  if (items && !items.length) return null;
  return (
    <section ref={box} className="container-wide mt-4 md:mt-5">
      <div className="grid gap-2.5 rounded-3xl border border-gray-100 bg-white/90 p-2.5 shadow-card md:p-3.5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Link href={`/shop/${cat.slug}`} className={`group relative flex min-h-[5.5rem] items-end overflow-hidden rounded-2xl bg-gradient-to-br p-3 text-white lg:min-h-0 ${BG[tone % BG.length]}`}>
          {cat.image ? <img src={cat.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <Package className="absolute -end-4 -top-4 h-28 w-28 text-white/15" />}
          <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
          <span className="relative flex w-full items-end justify-between gap-2">
            <span className="min-w-0"><span className="block truncate text-lg font-extrabold leading-tight font-display">{L(cat, 'name')}</span>{cat.productCount ? <span className="text-xs text-white/80">{t('c1_home.items', { n: cat.productCount })}</span> : null}</span>
            <span className="lg-btn inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold">{t('c5_home.shopNow')}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></span>
          </span>
        </Link>
        <div className="grid grid-cols-3 gap-2 md:gap-2.5 lg:grid-cols-6">
          {(items || Array.from({ length: 6 })).map((p: any, i: number) => p ? <ProductTile key={p.id} product={p} /> : <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      </div>
    </section>
  );
}

/** Jabel-style blocks: a category banner beside six of its products. Loads each block only when scrolled near. Uses the cached category list (no extra read). */
export function CategoryShowcase({ count = 2 }: { count?: number }) {
  const [cats, setCats] = useState<any[]>([]);
  useEffect(() => { cachedJson<any[]>('/api/categories').then(d => setCats((Array.isArray(d) ? d : []).filter(c => c.isActive !== false && !c.parentId && (c.productCount || 0) > 0).sort((a, b) => (b.productCount || 0) - (a.productCount || 0)).slice(0, count))).catch(() => {}); }, [count]);
  return <>{cats.map((c, i) => <Block key={c.id} cat={c} tone={i} />)}</>;
}
