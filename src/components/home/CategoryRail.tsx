'use client';
import { useEffect, useState } from 'react';
import Link from '@/components/ui/LocLink';
import { Package } from 'lucide-react';
import { cachedJson } from '@/lib/client-cache';
import { useLanguage } from '@/contexts/LanguageContext';
import { HomeHead } from './HomeHead';

const TONES = ['from-brand-500 to-brand-700', 'from-amber-500 to-orange-600', 'from-teal-500 to-teal-700', 'from-indigo-500 to-indigo-700', 'from-rose-500 to-pink-600', 'from-emerald-500 to-green-700', 'from-sky-500 to-blue-700', 'from-fuchsia-500 to-purple-700'];

/** One scrolling row of round category pictures: many categories in one line instead of a tall grid. */
export function CategoryRail() {
  const { t, L } = useLanguage();
  const [cats, setCats] = useState<any[] | null>(null);
  useEffect(() => { cachedJson<any[]>('/api/categories').then(d => setCats((Array.isArray(d) ? d : []).filter(c => c.isActive !== false && !c.parentId && (c.showOnHome ?? true)).slice(0, 20))).catch(() => setCats([])); }, []);
  if (cats && !cats.length) return null;
  return (
    <section className="container-wide mt-3 md:mt-4">
      <div className="rounded-3xl border border-gray-100 bg-white/90 p-2.5 shadow-card md:p-3.5">
        <HomeHead title={t('c5_home.popular')} href="/shop" />
        <div className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1 scrollbar-hide md:gap-4">
          {(cats || Array.from({ length: 10 })).map((c: any, i: number) => c ? (
            <Link key={c.id} href={`/shop/${c.slug}`} className="group w-[4.4rem] shrink-0 snap-start text-center md:w-[5.8rem]">
              <span className={`mx-auto flex h-[3.6rem] w-[3.6rem] items-center justify-center overflow-hidden rounded-full bg-gradient-to-br shadow-md ring-2 ring-white transition group-hover:-translate-y-0.5 group-hover:shadow-lg md:h-[4.6rem] md:w-[4.6rem] ${TONES[i % TONES.length]}`}>
                {c.image ? <img src={c.image} alt={L(c, 'name')} loading="lazy" className="h-full w-full object-cover" /> : <Package className="h-6 w-6 text-white md:h-7 md:w-7" />}
              </span>
              <span className="mt-1 line-clamp-2 block text-[11px] font-bold leading-tight text-gray-800 group-hover:text-brand-700 md:text-xs">{L(c, 'name')}</span>
            </Link>
          ) : <div key={i} className="h-16 w-[4.4rem] shrink-0 animate-pulse rounded-2xl bg-gray-100 md:w-[5.8rem]" />)}
        </div>
      </div>
    </section>
  );
}
