'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cachedJson } from '@/lib/client-cache';
import { useInView } from '@/lib/useInView';
import { useLanguage } from '@/contexts/LanguageContext';
import { ProductTile } from '@/components/product/ProductTile';
import { HomeHead } from './HomeHead';

/**
 * One home block of products from a cached list query. `layout="rail"` scrolls sideways with glass arrows, `layout="grid"` fills rows
 * (2 columns on a phone up to 6 on a desktop). Below-the-fold blocks (`lazy`) read products only when the shopper scrolls near them.
 * Shows nothing at all when the list is empty (no empty heading).
 */
export function ProductRail({ titleKey, subKey, href, query, limit = 12, layout = 'rail', lazy = false, icon, tone = 'plain', rows }: {
  titleKey: string; subKey?: string; href: string; query: string; limit?: number; layout?: 'rail' | 'grid'; lazy?: boolean; icon?: React.ReactNode; tone?: 'plain' | 'warm'; rows?: number;
}) {
  const { t } = useLanguage();
  const title = t(`c5_home.${titleKey}`); const sub = subKey ? t(`c5_home.${subKey}`) : undefined;
  const [box, seen] = useInView<HTMLElement>();
  const [items, setItems] = useState<any[] | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const go = lazy ? seen : true;
  useEffect(() => {
    if (!go) return; let live = true;
    cachedJson(`/api/products?${query}&limit=${limit}`, { ttlMs: 2 * 60_000 }).then((d: any) => { if (live) setItems((d.items || []).slice(0, limit)); }).catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, [go, query, limit]);
  const slide = (dir: number) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.85, behavior: 'smooth' });
  if (items && !items.length) return null;
  const arrows = layout === 'rail' && (
    <span className="hidden gap-1.5 md:flex">
      <button type="button" onClick={() => slide(-1)} aria-label={t('c5_home.prev')} className="lg-btn flex h-7 w-7 items-center justify-center rounded-full"><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></button>
      <button type="button" onClick={() => slide(1)} aria-label={t('c5_home.next')} className="lg-btn flex h-7 w-7 items-center justify-center rounded-full"><ChevronRight className="h-4 w-4 rtl:rotate-180" /></button>
    </span>
  );
  const shown = rows && layout === 'grid' ? (items || []).slice(0, rows * 6) : items;
  return (
    <section ref={box} className={`container-wide mt-4 md:mt-5`}>
      <div className={`rounded-3xl border p-2.5 shadow-card md:p-3.5 ${tone === 'warm' ? 'border-accent-200/70 bg-gradient-to-br from-accent-50 via-white to-white' : 'border-gray-100 bg-white/90'}`}>
        <HomeHead title={title} sub={sub} href={href} icon={icon} right={arrows} />
        {layout === 'rail' ? (
          <div ref={scroller} className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 scrollbar-hide md:gap-2.5">
            {(shown || Array.from({ length: 8 })).map((p: any, i: number) => p
              ? <ProductTile key={p.id} product={p} className="w-[8.6rem] shrink-0 snap-start sm:w-[10rem] lg:w-[11.4rem]" />
              : <div key={i} className="aspect-[3/4] w-[8.6rem] shrink-0 animate-pulse rounded-2xl bg-gray-100 sm:w-[10rem] lg:w-[11.4rem]" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 md:gap-2.5 lg:grid-cols-6">
            {(shown || Array.from({ length: 12 })).map((p: any, i: number) => p ? <ProductTile key={p.id} product={p} /> : <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-gray-100" />)}
          </div>
        )}
      </div>
    </section>
  );
}
