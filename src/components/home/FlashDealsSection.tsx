'use client';
import { dealRuleText } from '@/lib/pricing';
import { useEffect, useState } from 'react';
import Link from '@/components/ui/LocLink';
import { Timer, Percent, Gift, Tag, Sparkles } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatPrice } from '@/lib/utils';
import type { FlashDeal } from '@/lib/shipping';

/** Seconds left until endAt, ticking every second. */
function useRemaining(endAt: string) {
  const [left, setLeft] = useState(() => Math.max(0, Math.floor((new Date(endAt).getTime() - Date.now()) / 1000)));
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(endAt).getTime() - Date.now()) / 1000)));
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, [endAt]);
  return left;
}

function Countdown({ endAt }: { endAt: string }) {
  const { t } = useLanguage();
  const left = useRemaining(endAt);
  const parts = [
    { v: Math.floor(left / 86400), l: t('c2_deal.days') }, { v: Math.floor((left % 86400) / 3600), l: t('c2_deal.hrs') },
    { v: Math.floor((left % 3600) / 60), l: t('c2_deal.min') }, { v: left % 60, l: t('c2_deal.sec') },
  ];
  return (
    <div className="flex items-end gap-2" dir="ltr" aria-label={t('c2_deal.endsIn')}>
      {parts.map((p, i) => (
        <div key={i} className="text-center">
          <div className="min-w-[2.75rem] rounded-lg bg-black/25 px-2 py-1.5 text-xl font-black tabular-nums leading-none">{String(p.v).padStart(2, '0')}</div>
          <div className="mt-1 text-[10px] uppercase tracking-wider opacity-70">{p.l}</div>
        </div>
      ))}
    </div>
  );
}

function bigText(deal: FlashDeal, t: (k: string, v?: any) => string) {
  if (deal.type === 'percentage') return { num: `${deal.discountValue}%`, sub: t('c2_deal.off') };
  if (deal.type === 'fixed') return { num: formatPrice(deal.discountValue), sub: t('c2_deal.offFixed') };
  if (deal.type === 'bxgy') return { num: `${Number((deal as any).buyQty) || 1}+${Number((deal as any).getQty) || 1}`, sub: dealRuleText(deal as any, document.documentElement.lang === 'ar') };
  if (deal.type === 'tier') return { num: `${deal.discountValue}%`, sub: dealRuleText(deal as any, document.documentElement.lang === 'ar') };
  return { num: t('c2_deal.bogoBig'), sub: t('c2_deal.bogoSub') };
}
const Icon = (d: FlashDeal) => (d.type === 'percentage' ? Percent : d.type === 'bogo' || d.type === 'bxgy' ? Gift : d.type === 'tier' ? Percent : Tag);

// /deals lists the products each live deal covers (product pages are addressed by slug, not by the ids stored on a deal)
function target(deal: FlashDeal) { return `/deals?deal=${encodeURIComponent(deal.id)}`; }

/**
 * Home-page offer banners. Fully automatic: every live flash deal that is marked "show on homepage" appears here,
 * and disappears again when it ends. Text, badge and numbers follow the visitor's language.
 */
export function FlashDealsSection() {
  const { t, L } = useLanguage();
  const [deals, setDeals] = useState<FlashDeal[]>([]);
  useEffect(() => {
    fetch('/api/flash-deals').then(r => r.json()).then(d => setDeals(Array.isArray(d) ? d.filter((x: FlashDeal) => x.showOnHomepage !== false && x.type !== 'bundle') : [])).catch(() => {});
  }, []);
  if (!deals.length) return null;
  const single = deals.length === 1;
  return (
    <section className="container-wide mt-3 md:mt-4" aria-label={t('c1_home.flash')}>
      <div className={single ? '' : 'flex snap-x gap-2.5 overflow-x-auto scrollbar-hide sm:grid sm:grid-cols-2 lg:grid-cols-3 md:gap-3'}>
        {deals.slice(0, 6).map((d, i) => {
          const b = bigText(d, t); const I = Icon(d);
          const wide = single;
          const scope = d.minCartAmount ? t('c2_deal.minCart', { amount: formatPrice(d.minCartAmount) }) : d.scope === 'all' ? t('c2_deal.allStore') : '';
          return (
            <Link key={d.id} href={target(d)} className={`group relative block overflow-hidden rounded-3xl text-white shadow-card ${single ? '' : 'min-w-[84%] snap-start sm:min-w-0'} transition hover:-translate-y-0.5 hover:shadow-hover`} style={{ backgroundColor: d.bannerColor || (i % 2 ? '#1d4ed8' : '#b91c1c') }}>
              {d.image && d.imageMode !== 'side' && <><img src={d.image} alt={L(d as any, 'imageAlt')} className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-black/55" /></>}
              <div className="absolute inset-y-0 end-0 w-1/2 bg-black/15 [clip-path:polygon(22%_0,100%_0,100%_100%,0_100%)] rtl:[clip-path:polygon(0_0,78%_0,100%_100%,0_100%)]" />
              <span className="pointer-events-none absolute -start-8 -top-10 h-32 w-32 rounded-full bg-white/25 blur-3xl" />
              <div className={`relative flex items-center justify-between gap-3 p-4 ${wide ? 'md:px-8 md:py-6' : ''}`}>
                <div className="min-w-0">
                  <span className="lg-dark inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"><Sparkles className="h-3 w-3" />{L(d as any, 'badgeText') || t('c2_deal.liveNow')}</span>
                  <h3 className={`mt-1.5 font-black leading-tight ${wide ? 'text-2xl md:text-3xl' : 'text-base md:text-lg'}`}>{L(d as any, 'title')}</h3>
                  {(L(d as any, 'subtitle') || scope) && <p className="mt-0.5 line-clamp-1 text-xs text-white/80">{L(d as any, 'subtitle') || scope}</p>}
                  {d.showCountdown !== false && (wide ? <div className="mt-3 scale-90 origin-left rtl:origin-right"><Countdown endAt={d.endAt} /></div> : <p className="mt-1.5 flex items-center gap-1 text-xs text-white/85"><Timer className="h-3.5 w-3.5" /><MiniLeft endAt={d.endAt} /></p>)}
                </div>
                <div className="shrink-0 text-center">
                  {d.image && d.imageMode === 'side' ? <img src={d.image} alt={L(d as any, 'imageAlt')} className="mb-1 h-14 w-14 rounded-xl bg-white/10 object-contain p-1" /> : <I className="mx-auto mb-0.5 h-4 w-4 opacity-80" />}
                  <div className={`font-black leading-none tracking-tight ${wide ? 'text-6xl md:text-7xl' : 'text-4xl md:text-5xl'}`}>{b.num}</div>
                  <div className="mt-1 max-w-[7rem] text-[10px] font-bold uppercase leading-tight tracking-wider opacity-90">{b.sub}</div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function MiniLeft({ endAt }: { endAt: string }) {
  const { t } = useLanguage();
  const left = useRemaining(endAt);
  const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60);
  return <span dir="ltr">{d > 0 ? `${d} ${t('c2_deal.days')} ` : ''}{h} {t('c2_deal.hrs')} {m} {t('c2_deal.min')}</span>;
}
