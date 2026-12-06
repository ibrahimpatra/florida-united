'use client';
import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRecentStore } from '@/store/recentStore';
import { ProductTile } from './ProductTile';

/** Horizontal strip of products this shopper opened recently. `exclude` hides the page's own product. Renders nothing when empty. */
export function RecentlyViewed({ exclude, title }: { exclude?: string[]; title?: string }) {
  const { t } = useLanguage();
  const ids = useRecentStore(s => s.ids);
  const [items, setItems] = useState<any[]>([]);
  const want = ids.filter(i => !(exclude || []).includes(i)).slice(0, 10);
  const key = want.join(',');

  useEffect(() => {
    if (!key) { setItems([]); return; }
    let live = true;
    fetch(`/api/products/by-ids?ids=${encodeURIComponent(key)}`).then(r => r.json()).then(d => { if (live) setItems(d.items || []); }).catch(() => {});
    return () => { live = false; };
  }, [key]);

  if (!items.length) return null;
  return (
    <section className="mt-4 md:mt-5">
      <div className="rounded-3xl border border-gray-100 bg-white/90 p-2.5 shadow-card md:p-3.5">
        <div className="mb-2.5 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-sm"><Clock className="h-4 w-4" /></span>
          <h2 className="text-base font-extrabold text-brand-900 md:text-lg font-display">{title || t('c4_recent.title')}</h2>
        </div>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 scrollbar-hide md:gap-2.5">
          {items.map(p => <ProductTile key={p.id} product={p} className="w-[8.6rem] shrink-0 snap-start sm:w-[10rem] lg:w-[11.4rem]" />)}
        </div>
      </div>
    </section>
  );
}
