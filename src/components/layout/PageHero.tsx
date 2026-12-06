'use client';
import Link from '@/components/ui/LocLink';
import { Check, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStoreSettings } from '@/lib/useStoreSettings';
import { formatPrice } from '@/lib/utils';

function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  const { t } = useLanguage();
  return (
    <nav className="flex items-center flex-wrap gap-1 text-xs text-gray-500" aria-label={t('c1_page.breadcrumb')}>
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <ChevronRight className="w-3 h-3 rtl:rotate-180" />}
          {it.href ? <Link href={it.href} className="hover:text-brand-600">{it.label}</Link> : <span className="text-gray-800 font-medium">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function ShopHero() {
  const { t } = useLanguage();
  return (
    <div className="page-hero"><div className="container-wide !max-w-[1760px]">
      <Crumbs items={[{ label: t('c1_page.home'), href: '/' }, { label: t('c1_page.shop') }]} />
      <h1 className="mt-0.5 text-xl md:text-2xl font-extrabold leading-tight text-gray-900 font-display">{t('c1_page.allProducts')}</h1>
    </div></div>
  );
}

export function CategoryHero({ cat, fallbackName }: { cat: any | null; fallbackName: string }) {
  const { t, L } = useLanguage();
  const name = cat ? L(cat, 'name') : fallbackName;
  return (
    <div className="page-hero"><div className="container-wide !max-w-[1760px]">
      <Crumbs items={[{ label: t('c1_page.home'), href: '/' }, { label: t('c1_page.shop'), href: '/shop' }, { label: name }]} />
      <h1 className="mt-0.5 text-xl md:text-2xl font-extrabold leading-tight text-gray-900 font-display">{name}</h1>
      {cat && L(cat, 'description') && <p className="line-clamp-1 text-sm text-gray-500">{L(cat, 'description')}</p>}
    </div></div>
  );
}

export function BrandHero({ brand }: { brand: any }) {
  const { t, L } = useLanguage();
  const name = L(brand, 'name');
  return (
    <div className="page-hero"><div className="container-wide !max-w-[1760px]">
      <Crumbs items={[{ label: t('c1_page.home'), href: '/' }, { label: name }]} />
      <div className="mt-1 flex items-center gap-3">
        {brand.image && <img src={brand.image} alt={L(brand, 'imageAlt') || name} className="h-10 w-auto max-w-[110px] shrink-0 object-contain rounded-xl bg-white border p-1 shadow-soft" />}
        <div className="min-w-0"><h1 className="text-xl md:text-2xl font-extrabold leading-tight text-gray-900 font-display">{name}</h1>
          {L(brand, 'description') && <p className="line-clamp-1 text-sm text-gray-500 max-w-2xl">{L(brand, 'description')}</p>}</div>
      </div>
    </div></div>
  );
}

export function DealsHero() {
  const { t } = useLanguage();
  const { freeShippingThreshold } = useStoreSettings();
  const chips = [freeShippingThreshold ? t('c1_page.dealsShip', { amount: formatPrice(freeShippingThreshold) }) : '', t('c1_page.dealsRet'), t('c1_page.dealsQ')].filter(Boolean);
  return (
    <div className="container-wide !max-w-[1760px] pt-2 md:pt-3">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-900 to-brand-700 px-4 py-3 text-white shadow-card md:rounded-3xl md:px-6 md:py-4"><div className="hero-art" aria-hidden="true"><span className="aurora a1" /><span className="aurora a2" /></div>
        <div className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="min-w-0"><h1 className="text-xl font-black leading-tight font-display md:text-3xl">{t('c1_page.dealsTitle')}</h1>
            <p className="line-clamp-1 text-sm text-brand-100">{t('c1_page.dealsSub')}</p></div>
          <div className="hidden flex-wrap gap-2 text-xs md:flex">
            {chips.map(b => <span key={b} className="lg-dark flex items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold"><Check className="h-3.5 w-3.5" />{b}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SearchHero({ q }: { q: string }) {
  const { t } = useLanguage();
  return (
    <div className="page-hero"><div className="container-wide !max-w-[1760px]">
      <h1 className="text-xl md:text-2xl font-bold text-gray-900 font-display">
        {q ? <>{t('c1_page.searchFor')} &quot;<span className="text-brand-600">{q}</span>&quot;</> : t('c1_page.searchTitle')}
      </h1>
    </div></div>
  );
}
