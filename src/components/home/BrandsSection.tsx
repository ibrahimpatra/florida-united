'use client';
import Link from '@/components/ui/LocLink';
import { useLanguage } from '@/contexts/LanguageContext';
import { HomeHead } from './HomeHead';

export interface HomeBrand { name: string; nameAr?: string; slug: string; image?: string; imageAlt?: string; imageAltAr?: string }

/** Brand logos in a tight grid: twelve across on a desktop, four on a phone. */
export function BrandsSection({ brands }: { brands: HomeBrand[] }) {
  const { t, L } = useLanguage();
  if (!brands.length) return null;
  return (
    <section className="container-wide mt-4 md:mt-5" aria-label={t('c5_home.brandsAria')}>
      <div className="rounded-3xl border border-gray-100 bg-white/90 p-2.5 shadow-card md:p-3.5">
        <HomeHead title={t('c1_home.brands')} />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
          {brands.map(b => (
            <Link key={b.slug} href={`/brands/${b.slug}`} className="flex h-12 items-center justify-center rounded-xl border border-gray-100 bg-gray-50/70 px-2 text-xs font-bold text-gray-600 transition hover:-translate-y-0.5 hover:border-brand-300 hover:bg-white hover:text-brand-700 hover:shadow-md md:h-14">
              {b.image ? <img src={b.image} alt={L(b, 'imageAlt') || b.name} loading="lazy" className="max-h-8 w-auto max-w-full object-contain md:max-h-9" /> : <span dir="ltr" className="truncate">{L(b, 'name')}</span>}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
