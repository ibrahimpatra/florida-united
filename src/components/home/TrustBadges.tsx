'use client';
import { Truck, ShieldCheck, RotateCcw, Headphones, BadgeCheck, PackageCheck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useStoreSettings } from '@/lib/useStoreSettings';
import { formatPrice } from '@/lib/utils';

/** One slim strip of reasons to buy: scrolls sideways on a phone, six across on a desktop. */
export function TrustBadges() {
  const { t } = useLanguage();
  const { freeShippingThreshold } = useStoreSettings();
  const badges = [
    { icon: Truck, title: t('c1_home.tbShip'), desc: freeShippingThreshold ? t('c1_home.tbShipDesc', { amount: formatPrice(freeShippingThreshold) }) : t('c1_home.tbShipDescNone') },
    { icon: ShieldCheck, title: t('c1_home.tbSecure'), desc: t('c1_home.tbSecureDesc') },
    { icon: RotateCcw, title: t('c1_home.tbReturns'), desc: t('c1_home.tbReturnsDesc') },
    { icon: Headphones, title: t('c1_home.tbSupport'), desc: t('c1_home.tbSupportDesc') },
    { icon: BadgeCheck, title: t('c1_home.tbGenuine'), desc: t('c1_home.tbGenuineDesc') },
    { icon: PackageCheck, title: t('c1_home.tbFast'), desc: t('c1_home.tbFastDesc') },
  ];
  return (
    <div className="container-wide mt-3 md:mt-4" aria-label={t('c5_home.trust')}>
      <div className="lg rounded-3xl px-2 py-1.5">
        <div className="flex gap-1 overflow-x-auto scrollbar-hide lg:grid lg:grid-cols-6">
          {badges.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="flex min-w-[10.5rem] shrink-0 items-center gap-2 px-2 py-1.5 lg:min-w-0">
              <span className="lg-brand flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"><Icon className="h-4 w-4" /></span>
              <span className="min-w-0"><span className="block truncate text-xs font-bold leading-tight text-gray-900">{title}</span><span className="block truncate text-[11px] leading-tight text-gray-600">{desc}</span></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
