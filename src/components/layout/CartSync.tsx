'use client';
import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useCartStore } from '@/store/cartStore';

const key = (i: any) => i.productId + '|' + (i.variantId || '');
const sig = (l: any[]) => JSON.stringify(l.filter(i => !i.unavailable).map(i => [i.productId, i.variantId || '', i.quantity]));

/**
 * Signed in:
 *  - once per login the browser's cart is merged with the saved one (one read, one write only if different);
 *  - every change is saved 3 seconds after the last tap (one write, skipped when nothing changed);
 *  - when you come back to this tab or window (or it goes online again) the saved cart is checked once, at most once a minute,
 *    so a change made on another device shows up here without a page reload (one read of the user document).
 * Signed out: nothing is sent.
 */
export function CartSync() {
  const { status, data } = useSession();
  const uid = data?.user?.id;
  const synced = useRef<string | null>(null);
  const last = useRef('');        // what the account holds, as a signature
  const lastAt = useRef(0);       // time of the saved copy we hold
  const lastPull = useRef(0);
  const timer = useRef<any>(null);
  const items = useCartStore(s => s.items);

  useEffect(() => {
    if (status !== 'authenticated' || !uid || synced.current === uid) return;
    synced.current = uid;
    (async () => {
      try {
        // A different customer on the same browser must not inherit the previous customer's basket.
        try { const o = localStorage.getItem('florida-cart-owner'); if (o && o !== uid) useCartStore.setState({ items: [], couponCode: null, discountAmount: 0 }); localStorage.setItem('florida-cart-owner', uid); } catch { /* storage blocked */ }
        const r = await fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'merge', items: useCartStore.getState().items }) });
        if (!r.ok) { synced.current = null; return; }
        const d = await r.json(); const merged: any[] = d.items || [];
        const local = useCartStore.getState().items;
        const mine = new Map(local.map(i => [key(i), i]));
        const next = local.map(l => { const m = merged.find(x => key(x) === key(l)); return m && m.quantity > l.quantity ? { ...l, quantity: m.quantity } : l; });
        for (const m of merged) if (!mine.has(key(m))) next.push(m);
        if (sig(next) !== sig(local)) useCartStore.setState({ items: next });
        // what we hold now is what the account holds, except when the merge added nothing to the account side (then the next change saves it)
        last.current = sig(merged); lastAt.current = Number(d.at) || 0; lastPull.current = Date.now();
      } catch { synced.current = null; /* try again on the next page */ }
    })();
  }, [status, uid]);

  // save changes
  useEffect(() => {
    if (status !== 'authenticated' || !uid || synced.current !== uid) return;
    if (sig(items) === last.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const cur = useCartStore.getState().items; const s = sig(cur);
      if (s === last.current) return;
      fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'replace', items: cur }) })
        .then(async r => { if (r.ok) { const d = await r.json().catch(() => ({})); last.current = s; lastAt.current = Number(d.at) || Date.now(); } }).catch(() => {});
    }, 3000);
    return () => clearTimeout(timer.current);
  }, [items, status, uid]);

  // pick up changes made on another device
  useEffect(() => {
    if (status !== 'authenticated' || !uid) return;
    const pull = async () => {
      if (document.hidden || synced.current !== uid || Date.now() - lastPull.current < 60_000) return;
      if (sig(useCartStore.getState().items) !== last.current) return;   // unsaved local changes win; they are being saved
      lastPull.current = Date.now();
      try {
        const r = await fetch('/api/account/cart?since=' + lastAt.current, { cache: 'no-store' });
        if (!r.ok) return; const d = await r.json();
        if (d.unchanged || !Array.isArray(d.items)) return;
        if (sig(useCartStore.getState().items) !== last.current) return;   // changed while we were asking
        lastAt.current = Number(d.at) || lastAt.current; last.current = sig(d.items);
        useCartStore.setState({ items: d.items });
      } catch { /* next time */ }
    };
    document.addEventListener('visibilitychange', pull); window.addEventListener('focus', pull); window.addEventListener('online', pull);
    return () => { document.removeEventListener('visibilitychange', pull); window.removeEventListener('focus', pull); window.removeEventListener('online', pull); };
  }, [status, uid]);
  return null;
}
