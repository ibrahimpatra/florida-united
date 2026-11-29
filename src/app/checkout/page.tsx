'use client';
import { X } from 'lucide-react';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useCartStockCheck } from '@/lib/useCartStockCheck';
import { useCartStore } from '@/store/cartStore';
import { formatPrice } from '@/lib/utils';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { ShippingSelector, type Quote } from '@/components/shipping/ShippingSelector';
import { CouponBox } from '@/components/checkout/CouponBox';
import { KuwaitCheckoutForm } from '@/components/checkout/KuwaitCheckoutForm';
import { CheckoutSuggestions } from '@/components/checkout/CheckoutSuggestions';
import { FreeShippingNudge } from '@/components/cart/FreeShippingNudge';
import { Lock, ShoppingBag } from 'lucide-react';
import { useLoyalty as useLoyaltyInfo } from '@/components/loyalty/useLoyalty';
import { redeemPlan } from '@/lib/loyalty-core';
import { LoyaltyBox } from '@/components/loyalty/LoyaltyBox';
import { QtyStepper } from '@/components/cart/QtyStepper';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ShippingOption } from '@/lib/shipping';

export default function CheckoutPage() {
  const { data: session, status } = useSession();
  const { items: allItems, discountAmount, couponCode, updateQuantity, removeItem } = useCartStore();
  useCartStockCheck();
  const items = useMemo(() => allItems.filter(i => !i.unavailable), [allItems]);   // sold-out lines are never counted or ordered
  const soldOut = allItems.filter(i => i.unavailable);
  const { t, L } = useLanguage();
  const [governorate, setGovernorate] = useState('');
  const [sumOpen, setSumOpen] = useState(false);   // phones: the order summary starts folded so the form is the first thing you see
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [rateId, setRateId] = useState<string | undefined>();
  const [serverSubtotal, setServerSubtotal] = useState<number | null>(null);
  const reqId = useRef(0);

  // Stable key: refetch only when ids/quantities/governorate change.
  const itemsKey = useMemo(() => items.map(i => `${i.productId}:${i.variantId || ''}:${i.quantity}`).join('|') + '|' + (couponCode || ''), [items, couponCode]);

  const fetchQuote = useCallback(async () => {
    if (!governorate || !items.length) { setQuote(null); setQuoteError(null); return; }
    const my = ++reqId.current;
    setQuoteLoading(true); setQuoteError(null);
    try {
      const res = await fetch('/api/shipping/calculate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ governorate, couponCode: couponCode || undefined, items: items.map(i => ({ productId: i.productId, quantity: i.quantity, variantId: i.variantId, variantName: i.variantName })) }),
      });
      const data = await res.json().catch(() => null);
      if (my !== reqId.current) return;
      if (!res.ok || !data?.options) throw new Error(data?.error || t('checkout.quoteFailed'));
      setQuote(data); setServerSubtotal(data.subtotal ?? null);
      // keep the customer's choice if still offered, else take the cheapest
      setRateId(prev => data.options.some((o: ShippingOption) => o.rateId === prev) ? prev : data.defaultOption?.rateId);
    } catch (e: any) {
      if (my !== reqId.current) return;
      setQuote(null); setRateId(undefined); setQuoteError(e?.message || t('checkout.quoteFailed'));
    }
    if (my === reqId.current) setQuoteLoading(false);
  }, [governorate, itemsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchQuote(); }, [fetchQuote]);
  // the summary sheet: page behind it does not scroll, and Escape closes it
  useEffect(() => {
    if (!sumOpen) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSumOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [sumOpen]);

  const clientSubtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const subtotal = serverSubtotal ?? clientSubtotal;
  const chosen = quote?.options.find(o => o.rateId === rateId) || quote?.defaultOption || null;
  const shippingCost = chosen?.price ?? 0;
  // Once the server has quoted, its coupon figure is the truth (it is what placeOrder will charge).
  const discount = quote ? (quote.discount ?? 0) : discountAmount;
  const dealSaving = quote ? Number((quote as any).dealSaving || 0) : 0;
  const [useLoyalty, setUseLoyalty] = useState(false);
  const goodsAfterDiscount = Math.max(0, subtotal - discount);
  const loyaltyPlan = useLoyaltyPlan(goodsAfterDiscount, useLoyalty);
  const total = Math.round(Math.max(0, subtotal - discount - loyaltyPlan.discount + shippingCost) * 1000) / 1000;
  const hasMixedFreeItems = items.some(i => i.freeShipping) && items.some(i => !i.freeShipping);

  if (status === 'loading') return <><Header /><div className="container-custom py-20 text-center text-gray-400">{t('c2_chk.loading')}</div><Footer /></>;

  if (!session) return (
    <><Header />
    <div className="container-custom py-20 text-center">
      <Lock className="w-12 h-12 text-gray-400 mx-auto mb-4" />
      <h2 className="text-xl font-bold text-gray-800 mb-2">{t('checkout.signInTitle')}</h2>
      <Link href="/auth/login?callbackUrl=/checkout" className="btn-primary mt-2">{t('checkout.signInBtn')}</Link>
    </div><Footer /></>
  );

  if (!items.length && soldOut.length) return (
    <><Header />
    <div className="container-custom py-20 text-center">
      <ShoppingBag className="w-12 h-12 text-gray-400 mx-auto mb-4" />
      <h2 className="text-xl font-bold text-gray-800 mb-2">{t('c1_pd.oos')}</h2>
      <Link href="/cart" className="btn-primary mt-2">{t('cart.title') || 'Cart'}</Link>
    </div><Footer /></>
  );

  if (!items.length) return (
    <><Header />
    <div className="container-custom py-20 text-center">
      <ShoppingBag className="w-12 h-12 text-gray-400 mx-auto mb-4" />
      <h2 className="text-xl font-bold text-gray-800 mb-2">{t('checkout.emptyCart')}</h2>
      <Link href="/shop" className="btn-primary mt-2">{t('checkout.continueShopping')}</Link>
    </div><Footer /></>
  );

  return (
    <><Header />
    <div className="container-custom py-4 md:py-8 max-w-6xl pb-28 lg:pb-10">
      <h1 className="text-xl md:text-2xl font-black text-gray-900 mb-3 md:mb-6">{t('checkout.title')}</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-10">
        <div className="min-w-0">
          <KuwaitCheckoutForm
            items={items}
            governorate={governorate}
            onGovernorateChange={setGovernorate}
            rateId={chosen?.rateId}
            quoteReady={!!chosen && !quoteLoading}
            quoteLoading={quoteLoading}
            quoteError={quoteError}
            onRetryQuote={fetchQuote}
            itemCount={items.length}
            onOpenSummary={() => setSumOpen(true)}
            codFee={quote?.codFee ?? 0}
            total={total}
            couponCode={couponCode ?? undefined}
            redeemPoints={loyaltyPlan.points}
            userEmail={session.user.email || ''}
            shippingSlot={
              <ShippingSelector quote={quote} loading={quoteLoading} error={quoteError} hasGovernorate={!!governorate}
                selectedRateId={rateId} onSelect={o => setRateId(o.rateId)} onRetry={fetchQuote} hasMixedFreeItems={hasMixedFreeItems} />
            }
          />
        </div>

        {sumOpen && <div className="fixed inset-0 z-[55] bg-black/40 lg:hidden" onClick={() => setSumOpen(false)} aria-hidden="true" />}
        <div className="lg:sticky lg:top-28 space-y-4 h-fit min-w-0">
          {/* Phones: this card is the sheet that slides up from the bottom bar. Large screens: it stays in the side column. */}
          <div role={sumOpen ? 'dialog' : undefined} aria-label={t('checkout.orderSummary')}
            className={`${sumOpen ? 'fixed inset-x-0 bottom-0 z-[60] max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.25)] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] animate-sheet-up' : 'hidden'} lg:static lg:block lg:max-h-none lg:overflow-visible lg:rounded-2xl lg:bg-gray-50 lg:p-5 lg:shadow-none lg:animate-none`}>
            <div className="lg:hidden">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300" />
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-gray-900 text-lg">{t('checkout.orderSummary')} ({items.length})</h3>
                <button type="button" onClick={() => setSumOpen(false)} aria-label={t('c2_chk.sheetClose')} className="p-2 -me-2 rounded-full text-gray-500 hover:bg-gray-100"><X className="w-5 h-5" /></button>
              </div>
            </div>
            <h3 className="hidden lg:block font-bold text-gray-900 mb-4">{t('checkout.orderSummary')} ({items.length})</h3>
            <div>
            {soldOut.length > 0 && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {soldOut.map(i => (
                  <div key={i.id + (i.variantId || '')} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="line-clamp-1">{L(i as any, 'name')} - {t('c1_pd.oos')}</span>
                    <button onClick={() => removeItem(i.productId, i.variantId)} className="underline font-semibold shrink-0">{t('c1_cart2.removeAria')}</button>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-3 mb-4 max-h-72 overflow-y-auto">
              {items.map(item => (
                <div key={item.id + (item.variantId || '')} className="flex gap-3 items-center">
                  <Link href={`/p/${encodeURIComponent(item.productId || item.id)}`} className="w-12 h-12 bg-white rounded-xl overflow-hidden flex-shrink-0 border border-gray-100 block">
                    {item.image ? <img src={item.image} alt={L(item as any, 'name')} className="w-full h-full object-cover" />
                      : <div className="w-full h-full flex items-center justify-center"><ShoppingBag className="w-5 h-5 text-gray-300" /></div>}
                  </Link>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{L(item as any, 'name')}</p>
                    {item.variantName && <p className="text-xs text-gray-400">{L(item as any, 'variantName')}</p>}
                    <div className="mt-1"><QtyStepper size="sm" qty={item.quantity} max={item.stock || 999} onChange={q => updateQuantity(item.productId, q, item.variantId)} /></div>
                  </div>
                  {(() => {
                    const ql = (quote as any)?.lines?.find((l: any) => l.productId === item.productId && (l.variantId || '') === (item.variantId || ''));
                    const now = ql ? ql.total : item.price * item.quantity;
                    const was = ql && ql.listPrice > ql.price ? ql.listPrice * item.quantity : 0;
                    return <span className="text-sm font-bold text-gray-900 flex-shrink-0 text-end">{was > 0 && <span className="block text-xs font-normal text-gray-400 line-through">{formatPrice(was)}</span>}{formatPrice(now)}</span>;
                  })()}
                </div>
              ))}
            </div>
            <div className="mb-3"><FreeShippingNudge chargeable={items.filter(i => !i.freeShipping).reduce((a, i) => a + i.price * i.quantity, 0)} hidden={items.length > 0 && items.every(i => i.freeShipping)} /></div>
            <CheckoutSuggestions />
            <div className="mb-4 mt-4"><CouponBox subtotal={subtotal} appliedAmount={discount} /></div>
            <LoyaltyBox payable={goodsAfterDiscount} use={useLoyalty} onChange={setUseLoyalty} />
            <div className="border-t pt-3 space-y-2 text-sm">
              {dealSaving > 0 && <div className="flex justify-between text-gray-600"><span>{t('c3_ck.listSubtotal')}</span><span>{formatPrice(subtotal + dealSaving)}</span></div>}
              {dealSaving > 0 && <div className="flex justify-between text-green-600"><span>{t('c3_ck.offerSaving')}</span><span>-{formatPrice(dealSaving)}</span></div>}
              <div className="flex justify-between text-gray-600"><span>{t('checkout.subtotal')}</span><span>{formatPrice(subtotal)}</span></div>
              {discount > 0 && <div className="flex justify-between text-green-600"><span>{t('c3_ck.couponLine', { code: couponCode || '' })}</span><span>-{formatPrice(discount)}</span></div>}
              {loyaltyPlan.discount > 0 && <div className="flex justify-between text-green-600"><span>{t('c4_loy.title')} ({loyaltyPlan.points})</span><span>-{formatPrice(loyaltyPlan.discount)}</span></div>}
              {quote?.couponError && <p className="text-xs text-red-600">{quote.couponError}</p>}
              <div className="flex justify-between text-gray-600">
                <span>{t('checkout.shipping')}</span>
                <span>{chosen ? (chosen.isFree ? <span className="text-green-600 font-semibold">{t('checkout.free')}</span> : formatPrice(chosen.price)) : '-'}</span>
              </div>
              <div className="flex justify-between font-black text-gray-900 text-base border-t pt-2">
                <span>{t('checkout.total')}</span><span className="text-brand-700">{chosen ? formatPrice(total) : '-'}</span>
              </div>
              {dealSaving + discount > 0 && <p className="text-xs font-semibold text-green-700 bg-green-50 rounded-lg px-3 py-2 text-center">{t('c3_ck.saved', { amount: formatPrice(dealSaving + discount) })}</p>}
              <p className="text-xs text-gray-400 text-center">{t('checkout.noVat')}</p>
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <Footer /></>
  );
}

/** Points that will be spent (0 when the switch is off), using the same rules as the server. */
function useLoyaltyPlan(payable: number, on: boolean) {
  const info = useLoyaltyInfo();
  if (!on || !info?.enabled || !info.settings) return { points: 0, discount: 0 };
  return redeemPlan(info.settings, info.points || 0, info.points || 0, payable);
}
