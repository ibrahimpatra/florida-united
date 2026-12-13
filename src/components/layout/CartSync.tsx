'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useCartStore } from '@/store/cartStore';

const sig = (l: any[]) => JSON.stringify(l.filter(i => !i.unavailable).map(i => [i.productId, i.variantId || '', i.quantity]));
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const OWNER = 'florida-cart-owner', MERGED = 'florida-cart-merged', DIRTY = 'florida-cart-dirty';

/**
 * Keeps the basket the same on every device without ever bringing back something you removed.
 * The rule: the account's saved basket is the truth, and the browser only wins while it holds changes that are not saved yet ("dirty").
 *  - first time this account is used in this browser: the guest basket is merged into the account once;
 *  - every later page load: if nothing is waiting to be saved, the saved basket replaces the browser's copy; if something is, it is saved first;
 *  - every tap is marked "waiting" at once, saved 1 second later, and saved immediately when the page is hidden or closed (so a delete is never lost on phones);
 *  - coming back to the tab, and every 30 seconds on the cart / checkout pages, the saved basket is checked, so other devices show up live;
 *  - another tab of the same browser is followed through the storage event.
 * Signed out: nothing is sent.
 */
export function CartSync() {
  const { status, data } = useSession();
  const uid = data?.user?.id;
  const path = usePathname() || '';
  const ready = useRef<string | null>(null);   // the first sync for this account has started
  const synced = useRef<string | null>(null);  // ...and finished: only now do edits count as "waiting to be saved"
  const last = useRef('');       // signature of what the account holds
  const lastAt = useRef(0);
  const lastPull = useRef(0);
  const timer = useRef<any>(null);
  const items = useCartStore(s => s.items);

  const save = (keepalive = false) => {
    const cur = useCartStore.getState().items; const s = sig(cur);
    if (s === last.current) { ls.del(DIRTY); return Promise.resolve(); }
    return fetch('/api/account/cart', { method: 'PUT', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'replace', items: cur }) })
      .then(async r => { if (r.ok) { const d = await r.json().catch(() => ({})); last.current = s; lastAt.current = Number(d.at) || Date.now(); if (sig(useCartStore.getState().items) === s) ls.del(DIRTY); } })
      .catch(() => { /* stays dirty, retried on the next change or page load */ });
  };

  // 1. once per page load: decide who wins
  useEffect(() => {
    if (status !== 'authenticated' || !uid || ready.current === uid) return;
    ready.current = uid;
    (async () => {
      try {
        const owner = ls.get(OWNER);
        if (owner && owner !== uid) { useCartStore.setState({ items: [], couponCode: null, discountAmount: 0 }); ls.del(DIRTY); ls.del(MERGED); }   // a different customer must not inherit the basket
        // someone who already used this account in this browser before this version was merged long ago: no second merge, or old items could return once more
        if (owner === uid && ls.get(MERGED) !== uid) ls.set(MERGED, uid);
        ls.set(OWNER, uid);
        const local = useCartStore.getState().items;
        if (ls.get(MERGED) !== uid) {
          const r = await fetch('/api/account/cart', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'merge', items: local }) });
          if (!r.ok) { ready.current = null; return; }
          const d = await r.json(); const merged: any[] = d.items || [];
          useCartStore.setState({ items: merged }); last.current = sig(merged); lastAt.current = Number(d.at) || 0; lastPull.current = Date.now();
          ls.set(MERGED, uid); ls.del(DIRTY); synced.current = uid; return;
        }
        if (ls.get(DIRTY) === '1') {   // changes made here that never reached the account (page closed too fast, offline): they win
          last.current = '';
          const r = await fetch('/api/account/cart', { cache: 'no-store' }); const d = r.ok ? await r.json().catch(() => ({})) : {};
          if (Array.isArray(d.items)) { last.current = sig(d.items); lastAt.current = Number(d.at) || 0; }
          await save(); lastPull.current = Date.now(); synced.current = uid; return;
        }
        const r = await fetch('/api/account/cart?since=0', { cache: 'no-store' });
        if (!r.ok) { ready.current = null; return; }
        const d = await r.json(); lastPull.current = Date.now();
        if (Array.isArray(d.items) && sig(useCartStore.getState().items) !== sig(local)) {   // the customer tapped while we were asking: their tap wins
          last.current = sig(d.items); lastAt.current = Number(d.at) || 0; ls.set(DIRTY, '1'); synced.current = uid; await save(); return;
        }
        if (Array.isArray(d.items)) { useCartStore.setState({ items: d.items }); last.current = sig(d.items); lastAt.current = Number(d.at) || 0; }
        else { last.current = ''; lastAt.current = 0; synced.current = uid; if (local.length) { ls.set(DIRTY, '1'); await save(); } }   // nothing saved yet but this browser has items: keep them and save
        synced.current = uid;
      } catch { ready.current = null; /* try again on the next page */ }
    })();
  }, [status, uid]);

  // 2. every change: mark waiting at once, save soon
  useEffect(() => {
    if (status !== 'authenticated' || !uid || synced.current !== uid) return;
    if (sig(items) === last.current) return;
    ls.set(DIRTY, '1');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { save(); }, 1000);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, status, uid]);

  // 3. never lose a tap: save when the page is hidden or closed
  useEffect(() => {
    if (status !== 'authenticated' || !uid) return;
    const flush = () => { if (synced.current === uid && ls.get(DIRTY) === '1') { clearTimeout(timer.current); save(true); } };
    const vis = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', flush); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, uid]);

  // 4. pick up changes made on another device (and another tab)
  useEffect(() => {
    if (status !== 'authenticated' || !uid) return;
    const pull = async (min: number) => {
      if (document.hidden || synced.current !== uid || Date.now() - lastPull.current < min) return;
      if (ls.get(DIRTY) === '1' || sig(useCartStore.getState().items) !== last.current) return;   // unsaved local changes win; they are being saved
      lastPull.current = Date.now();
      try {
        const r = await fetch('/api/account/cart?since=' + lastAt.current, { cache: 'no-store' });
        if (!r.ok) return; const d = await r.json();
        if (d.unchanged || !Array.isArray(d.items)) return;
        if (ls.get(DIRTY) === '1' || sig(useCartStore.getState().items) !== last.current) return;   // changed while we were asking
        lastAt.current = Number(d.at) || lastAt.current; last.current = sig(d.items);
        useCartStore.setState({ items: d.items });
      } catch { /* next time */ }
    };
    const onFocus = () => { pull(10_000); };
    const onStorage = (e: StorageEvent) => { if (e.key === 'florida-united-cart') { (useCartStore as any).persist?.rehydrate?.(); } };
    document.addEventListener('visibilitychange', onFocus); window.addEventListener('focus', onFocus); window.addEventListener('online', onFocus); window.addEventListener('storage', onStorage);
    const live = /^\/(ar\/)?(cart|checkout)/.test(path) ? setInterval(() => { pull(25_000); }, 30_000) : null;   // live updates only where the basket is on screen
    return () => { document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('focus', onFocus); window.removeEventListener('online', onFocus); window.removeEventListener('storage', onStorage); if (live) clearInterval(live); };
  }, [status, uid, path]);
  return null;
}
