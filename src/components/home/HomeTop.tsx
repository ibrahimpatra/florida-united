'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/ui/LocLink';
import { Package, LayoutGrid, Truck, Headphones, ChevronRight, ArrowRight } from 'lucide-react';
import { cachedJson } from '@/lib/client-cache';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStoreSettings } from '@/lib/useStoreSettings';
import { formatPrice } from '@/lib/utils';
import { HeroBanner } from './HeroBanner';

/** Top of the home page in one band: category list | hero | two info cards (desktop); hero then two cards side by side (phone). */
export function HomeTop() {
  const { t, L } = useLanguage();
  const { freeShippingThreshold } = useStoreSettings();
  const [cats, setCats] = useState<any[]>([]);
  useEffect(() => { cachedJson<any[]>('/api/categories').then(d => setCats((Array.isArray(d) ? d : []).filter(c => c.isActive !== false && !c.parentId))).catch(() => {}); }, []);
  const list = cats.slice(0, 9);
  return (
    <section className="container-wide pt-2 md:pt-4" aria-label={t('c1_home.heroAria')}>
      <div className="grid gap-2.5 lg:grid-cols-[13.5rem_minmax(0,1fr)_16.5rem] lg:gap-3">
        <nav aria-label={t('c5_home.allCats')} className="lg hidden rounded-3xl p-2 lg:block">
          <p className="flex items-center gap-2 px-2.5 pb-1.5 pt-1 text-xs font-extrabold uppercase tracking-wide text-brand-800"><LayoutGrid className="h-3.5 w-3.5" />{t('c5_home.allCats')}</p>
          <ul>
            {list.map(c => (
              <li key={c.id}>
                <Link href={`/shop/${c.slug}`} className="group flex items-center gap-2 rounded-xl px-2.5 py-[7px] text-[13px] font-semibold text-gray-800 transition hover:bg-white/80 hover:text-brand-700">
                  {c.image ? <img src={c.image} alt="" className="h-5 w-5 rounded-md object-cover" /> : <Package className="h-4 w-4 text-brand-500" />}
                  <span className="min-w-0 flex-1 truncate">{L(c, 'name')}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-gray-400 transition group-hover:text-brand-600 rtl:rotate-180" />
                </Link>
              </li>
            ))}
            {!list.length && Array.from({ length: 7 }).map((_, i) => <li key={i} className="m-1.5 h-6 animate-pulse rounded-lg bg-white/60" />)}
          </ul>
          <Link href="/shop" className="lg-brand mt-1.5 flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold">{t('c5_home.allCats')}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" /></Link>
        </nav>

        <HeroBanner />

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1 lg:grid-rows-2 lg:gap-3">
          <Link href="/deals" className="lg-brand group relative flex flex-col justify-between overflow-hidden rounded-3xl p-3.5 lg:p-4">
            <span className="pointer-events-none absolute -end-6 -top-6 h-24 w-24 rounded-full bg-accent-400/50 blur-2xl" />
            <Truck className="h-6 w-6 text-accent-300 lg:h-7 lg:w-7" />
            <div className="mt-3"><p className="text-sm font-extrabold leading-tight lg:text-base">{t('c5_home.freeDel')}</p>
              <p className="mt-0.5 text-[11px] text-white/80 lg:text-xs">{freeShippingThreshold ? t('c5_home.freeDelOver', { amount: formatPrice(freeShippingThreshold) }) : t('c5_home.freeDelAll')}</p></div>
            <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-accent-300">{t('c1_home.shopDeals')}<ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5 rtl:rotate-180" /></span>
          </Link>
          <Link href="/contact" className="lg-dark group relative flex flex-col justify-between overflow-hidden rounded-3xl p-3.5 lg:p-4">
            <span className="pointer-events-none absolute -start-6 -top-6 h-24 w-24 rounded-full bg-brand-400/50 blur-2xl" />
            <Headphones className="h-6 w-6 text-accent-300 lg:h-7 lg:w-7" />
            <div className="mt-3"><p className="text-sm font-extrabold leading-tight lg:text-base">{t('c5_home.helpTitle')}</p>
              <p className="mt-0.5 text-[11px] text-white/75 lg:text-xs">{t('c5_home.helpSub')}</p></div>
            <span className="lg-btn mt-2 inline-flex w-fit items-center rounded-full px-3 py-1 text-[11px] font-bold">{t('c5_home.helpBtn')}</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
