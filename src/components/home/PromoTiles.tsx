'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/ui/LocLink';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStoreSettings } from '@/lib/useStoreSettings';
import { DEFAULT_TILES } from '@/lib/home-defaults';

/**
 * Picture tiles. Tiles added in Admin > Promo tiles come first; the built-in ones (drawn pictures, working links) follow unless the admin
 * hid them, so the home page never has a blank gap. Each tile carries a glass label bar.
 */
export function PromoTiles() {
  const { t, L } = useLanguage();
  const { homeHiddenDefaults } = useStoreSettings();
  const [tiles, setTiles] = useState<any[]>([]);
  useEffect(() => { fetch('/api/promo-tiles').then(r => (r.ok ? r.json() : [])).then(d => setTiles(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  const hidden = new Set(homeHiddenDefaults || []);
  const all = [
    ...tiles.slice(0, 12).map(x => ({ key: x.id, title: L(x, 'title'), badge: L(x, 'badge'), link: x.link || '/shop', image: x.image, color: x.color || '#b91c1c', alt: L(x, 'imageAlt') })),
    ...DEFAULT_TILES.filter(d => !hidden.has(d.key)).map(d => ({ key: 'd-' + d.key, title: t(d.t), badge: t(d.b), link: d.link, image: d.image, color: d.color, alt: '' })),
  ].slice(0, 12);
  if (!all.length) return null;
  return (
    <section className="container-wide mt-4 md:mt-5" aria-label={t('c5_home.tilesAria')}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3 lg:grid-cols-6">
        {all.map(x => (
          <Link key={x.key} href={x.link} className="group relative aspect-[4/3] overflow-hidden rounded-2xl text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-hover" style={{ backgroundColor: x.color }}>
            {x.image && <img src={x.image} alt={x.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
            {x.badge && <span className="lg absolute start-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-gray-900">{x.badge}</span>}
            <span className="lg-dark absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 rounded-xl px-2.5 py-1.5">
              <span className="truncate text-[13px] font-bold">{x.title}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
