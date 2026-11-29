/**
 * Keeps product pages and lists fresh WITHOUT reading the database on every visit.
 *  - Pages are cached for a long time (ISR) and refreshed only when something changes: a product goes out of stock, comes back, or an admin edits it.
 *  - The product list is held in server memory; a tiny marker document (config/catalog) tells other server instances to drop it. Each instance looks at that
 *    marker at most every 20 seconds (1 read), instead of re-reading every product.
 */
import { getAdminDb } from './firebase-admin';
import { keepAlive } from './bg';

const sleep = (ms: number) => new Promise<void>(r => { const t: any = setTimeout(r, ms); t?.unref?.(); });

export interface CatalogEntry { ids?: string[]; cats?: boolean; full?: boolean }
const MAX_IDS = 1000;     // more changed products than this: just say "everything"
const MAX_LOG = 300;      // entries kept (a server that was idle through up to this many changes still catches up with a few reads)
const MAX_LOG_IDS = 6000; // total product ids kept in the history (keeps the marker far below the 1 MB document limit)

/**
 * The marker keeps a short history of WHAT changed (product ids / categories), not only "something changed".
 * A server that is behind reads just those products (1 read each) instead of the whole catalogue.
 * A server that is too far behind (history trimmed) or sees a "full" entry reloads everything once.
 */
async function bump(e: CatalogEntry): Promise<number> {
  let out = 0;
  try {
    const db = getAdminDb(); const ref = db.collection('config').doc('catalog');
    await db.runTransaction(async (tx: any) => {
      const d: any = (await tx.get(ref)).data() || {};
      const prev = Number(d.v) || 0;
      const v = Math.max(Date.now(), prev + 1);
      let log: any[] = Array.isArray(d.log) ? d.log : [];
      let base = Number(d.base);
      if (!Number.isFinite(base)) base = prev;                     // older marker without history: anything before it needs a full reload
      const ids = Array.from(new Set(e.ids || []));
      log = [...log, { v, ids: e.full || ids.length > MAX_IDS ? [] : ids, cats: !!e.cats, full: !!e.full || ids.length > MAX_IDS }];
      let total = log.reduce((a, x) => a + (x.ids?.length || 0), 0);
      while (log.length > MAX_LOG || (total > MAX_LOG_IDS && log.length > 1)) { total -= log[0].ids?.length || 0; base = Number(log[0].v) || base; log = log.slice(1); }
      tx.set(ref, { v, base, log });
      out = v;
    });
  } catch { /* instances still refresh on their own after 3 hours */ }
  return out;
}

/** Call after stock or a product changed. Pass ids for the products that changed (their pages are refreshed); no ids = all product pages. Never throws. */
export function catalogChanged(ids: string[] = [], opts: { delayMs?: number; cats?: boolean; full?: boolean } = {}) {
  return keepAlive((async () => {
    await sleep(opts.delayMs ?? 1500);                // let the database write that triggered this finish first
    const entry: CatalogEntry = { ids, cats: opts.cats, full: opts.full || (!ids.length && !opts.cats) };
    const fe = await import('./firestore-admin'); fe.invalidateProductCache(true, entry);
    const v = await bump(entry);
    // Save a current copy of the catalogue for servers that start cold (throttled; costs only the changed products' reads)
    if (v) { try { await fe.publishSnapshot(); } catch { /* cold servers fall back to the log */ } }
    let cache: typeof import('next/cache') | null = null;
    try { cache = await import('next/cache'); } catch { return; }
    try {
      // bundle pages take their stock from the parts, so they are refreshed whenever any product's stock flips
      for (const base of ['/shop/bundles/[slug]', '/ar/shop/bundles/[slug]']) cache.revalidatePath(base, 'page');
      if (!ids.length) { for (const base of ['/shop/products/[slug]', '/ar/shop/products/[slug]']) cache.revalidatePath(base, 'page'); return; }
      // slugs come from the shared in-memory list (it already holds these products): no extra database reads
      const want = new Set(ids.slice(0, 50));
      for (const p of (await fe.getCachedProducts()) as any[]) {
        if (!want.has(p.id) || !p.slug) continue;
        cache.revalidatePath(`/shop/products/${p.slug}`); cache.revalidatePath(`/ar/shop/products/${p.slug}`);
      }
    } catch { /* outside Next (tests) or revalidation unavailable: the hourly refresh still applies */ }
  })());
}
