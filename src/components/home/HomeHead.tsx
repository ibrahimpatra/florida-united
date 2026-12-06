'use client';
import Link from '@/components/ui/LocLink';
import { ChevronRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

/** Compact heading for dense home blocks: title + one-line hint on the left, a glass "See all" pill on the right. */
export function HomeHead({ title, sub, href, icon, right }: { title: string; sub?: string; href?: string; icon?: React.ReactNode; right?: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 text-white shadow-sm">{icon}</span>}
        <div className="min-w-0"><h2 className="truncate text-base font-extrabold leading-tight text-brand-900 md:text-lg font-display">{title}</h2>{sub && <p className="hidden truncate text-xs text-gray-500 sm:block">{sub}</p>}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {right}
        {href && <Link href={href} className="lg-btn inline-flex items-center gap-0.5 rounded-full px-3 py-1 text-xs font-bold">{t('c5_home.seeAll')}<ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" /></Link>}
      </div>
    </div>
  );
}
