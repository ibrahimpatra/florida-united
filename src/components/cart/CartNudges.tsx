'use client';
import { useEffect, useState } from 'react';
import { Flame, Gift, Timer, TrendingDown } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCartStore, type CartItem } from '@/store/cartStore';
import { useDeals, type DealLine } from '@/lib/useDeals';
import { nextRuleHint, dealRuleText, round3 } from '@/lib/pricing';
import { formatPrice } from '@/lib/utils';
import { playSound } from '@/lib/sounds';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Honest "reasons to buy now" for the cart. Every line of text comes from real data: a rule the customer is 1-2 units away from,
 * a deal's real end time (only when under 24 hours), the real stock when 3 or fewer are left, and the real saving on this order.
 * Nothing is invented: no fake "people are looking at this", no made-up timers.
 */
export function CartNudges({ items, lines, saving }: { items: CartItem[]; lines: DealLine[]; saving: number }) {
  const { isArabic: ar, L } = useLanguage();
  const deals = useDeals();
  const addMore = useCartStore(s => s.updateQuantity);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const out: React.ReactNode[] = [];
  // 1. one tap to unlock a quantity rule
  for (const it of items) {
    if (it.unavailable) continue;
    const h = nextRuleHint(deals, { productId: it.productId, categoryId: it.categoryId, price: it.price, quantity: it.quantity, bundleItems: it.productId.startsWith('bundle:') ? [] : undefined }, now);
    if (!h || it.quantity + h.need > it.stock) continue;
    out.push(
      <div key={'r' + it.productId + (it.variantId || '')} className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 backdrop-blur px-3 py-2.5">
        <Gift className="w-5 h-5 shrink-0 text-emerald-600" />
        <p className="flex-1 min-w-0 text-sm text-emerald-900">{ar ? `أضف ${h.need} إضافي من ${L(it as any, 'name')} واحصل على` : `Add ${h.need} more ${L(it as any, 'name')} to get`} <b>{dealRuleText(h.deal, ar)}</b></p>
        <button type="button" onClick={() => { addMore(it.productId, it.quantity + h.need, it.variantId); playSound('add'); }} className="shrink-0 rounded-full bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 active:scale-95">{ar ? `+${h.need}` : `Add ${h.need}`}</button>
      </div>);
  }
  // 2. a real deal that ends within a day
  const ends = lines.filter(l => l.dealId).map(l => deals.find(d => d.id === l.dealId)).filter(Boolean).map(d => new Date((d as any).endAt).getTime()).filter(t => t > now && t - now < 24 * 3600_000).sort((a, b) => a - b)[0];
  if (ends) {
    const left = Math.floor((ends - now) / 1000);
    out.push(
      <div key="t" className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 backdrop-blur px-3 py-2.5">
        <Timer className="w-5 h-5 shrink-0 text-rose-600" />
        <p className="flex-1 text-sm text-rose-900">{ar ? 'ينتهي العرض خلال' : 'Your offer ends in'} <b className="tabular-nums" dir="ltr">{pad(Math.floor(left / 3600))}:{pad(Math.floor(left % 3600 / 60))}:{pad(left % 60)}</b></p>
      </div>);
  }
  // 3. real low stock
  const low = items.filter(i => !i.unavailable && i.stock > 0 && i.stock <= 3)[0];
  if (low) out.push(
    <div key="s" className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 backdrop-blur px-3 py-2.5">
      <Flame className="w-5 h-5 shrink-0 text-amber-600" />
      <p className="flex-1 text-sm text-amber-900">{ar ? `بقي ${low.stock} فقط من ${L(low as any, 'name')}` : <>Only <b>{low.stock}</b> left of {L(low as any, 'name')}</>}</p>
    </div>);
  // 4. real saving
  if (saving > 0) out.push(
    <div key="v" className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/80 backdrop-blur px-3 py-2.5">
      <TrendingDown className="w-5 h-5 shrink-0 text-brand-600" />
      <p className="flex-1 text-sm text-brand-900">{ar ? 'أنت توفر' : "You're saving"} <b>{formatPrice(round3(saving))}</b> {ar ? 'في هذا الطلب' : 'on this order'}</p>
    </div>);
  if (!out.length) return null;
  return <div className="space-y-2 mb-4">{out.slice(0, 4)}</div>;
}
