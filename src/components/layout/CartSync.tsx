'use client';
import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useCartStore } from '@/store/cartStore';

/**
 * Signed in: once per login the browser's cart is merged with the saved one (one read, one write only if different),
 * then every change is saved in one batched write 5 seconds after the last tap. Signed out: nothing is sent.
 */
export function CartSync() {
  const { status, data } = useSession();
  const uid = data?.user?.id;
  const synced = useRef<string | null>(null);
  const last = useRef('');
  const timer = useRef<any>(null);
  const items = useCartStore(s => s.items);
  const sig = (l: any[]) => JSON.stringify(l.filter(i => !i.unavailable).map(i => [i.productId, i.variantId || '', i.quantity]));

  useEffect(() => {
    if (status !== 'authenticated' || !uid || synced.current === uid) return;
    synced.current = uid;
    (async () => {
      try {
        // A different customer on the same browser must not inherit the previous customer's basket.
        try { const o = localStorage.getItem('florida-cart-owner'); if (o && o !== uid) useCartStore.setState({ items: [], couponCode: null, discountAmount: 0 }); localStorage.setItem('florida-cart-owner', uid); } catch { /* storage blocked */ }
        const r = await fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'merge', items: useCartStore.getState().items }) });
        if (!r.ok) return;
        const merged = (await r.json()).items || [];
        const local = useCartStore.getState().items;
        const have = new Set(local.map(i => i.productId + '|' + (i.variantId || '')));
        const add = merged.filter((i: any) => !have.has(i.productId + '|' + (i.variantId || '')));
        const bigger = merged.filter((i: any) => have.has(i.productId + '|' + (i.variantId || '')) && i.quantity > (local.find(l => l.productId === i.productId && l.variantId === i.variantId)?.quantity || 0));
        if (add.length || bigger.length) useCartStore.setState({ items: [...local.map(l => bigger.find((b: any) => b.productId === l.productId && b.variantId === l.variantId) ? { ...l, quantity: bigger.find((b: any) => b.productId === l.productId && b.variantId === l.variantId).quantity } : l), ...add] });
        last.current = sig(useCartStore.getState().items);
      } catch { synced.current = null; /* try again on the next page */ }
    })();
  }, [status, uid]);

  useEffect(() => {
    if (status !== 'authenticated' || !uid || synced.current !== uid) return;
    if (sig(items) === last.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const cur = useCartStore.getState().items; const s = sig(cur);
      if (s === last.current) return;
      fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'replace', items: cur }) }).then(r => { if (r.ok) last.current = s; }).catch(() => {});
    }, 5000);
    return () => clearTimeout(timer.current);
  }, [items, status, uid]);
  return null;
}
