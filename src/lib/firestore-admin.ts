import { reportIssue } from './issues';
/**
 * firestore-admin.ts
 * Server-side only — uses Firebase Admin SDK.
 * Import this in API routes (/app/api/**) ONLY.
 * Never import in 'use client' components.
 *
 * QUERY STRATEGY: Firestore composite indexes must be pre-created in the
 * console. To avoid "missing index" silent errors we use a simple base query
 * (isActive + orderBy createdAt) and perform secondary filtering in-memory.
 * For a catalog of up to ~10 000 products this is perfectly fast.
 */
import { getAdminDb } from './firebase-admin';
import { queueFill } from './bg';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { matchScore, computeCoupon, suggestQuery, normSearch } from './pricing';
import type {
  Product, Category, Order, User, Review, Coupon,
  Banner, ReturnRequest, ProductFilters, PaginatedResponse, DashboardStats
} from '@/types';

// ── helpers ──────────────────────────────────────────────────
import { fixImageUrl } from './image-url';
import { memo, dropMemo, cfgMemo, dropCfg } from './memo';

function toData<T>(snap: FirebaseFirestore.DocumentSnapshot): T | null {
  if (!snap.exists) return null;
  const d = snap.data()!;
  const convert = (obj: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [
        k,
        (k === 'images' && Array.isArray(v)) ? (v as any[]).map(fixImageUrl)
        : (k === 'image' || k === 'imageUrl' || k === 'logoUrl') ? fixImageUrl(v)
        : v && typeof v === 'object' && 'toDate' in (v as object)
          ? (v as { toDate: () => Date }).toDate().toISOString()
          : v && typeof v === 'object' && !Array.isArray(v)
          ? convert(v as Record<string, unknown>)
          : v,
      ])
    );
  return { id: snap.id, ...convert(d) } as T;
}

function toList<T>(snaps: FirebaseFirestore.QuerySnapshot): T[] {
  return snaps.docs.map(d => toData<T>(d)).filter(Boolean) as T[];
}

// ── CATEGORIES ───────────────────────────────────────────────
// NOTE: no Firestore orderBy here — orderBy silently DROPS documents that lack the
// field (e.g. categories created without sortOrder). We sort in memory instead.
export async function adminGetCategories(activeOnly = true, fresh = false): Promise<Category[]> {
  if (!fresh) await syncCatalog();
  if (fresh || !catCache) {
    const snap = await getAdminDb().collection('categories').get();
    catCache = { at: Date.now(), items: toList<Category>(snap) };
    if (!syncedVer) { try { syncedVer = (await readMarker()).v; versionCheckedAt = Date.now(); } catch {} }
  }
  let list = [...catCache.items];
  if (activeOnly) list = list.filter(c => c.isActive !== false);
  return list.sort((x, y) => (x.sortOrder ?? 999) - (y.sortOrder ?? 999) || x.name.localeCompare(y.name));
}

export async function adminCreateCategory(data: Omit<Category, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const db = getAdminDb();
  const clean: any = { ...data };
  delete clean.id; delete clean.createdAt; delete clean.updatedAt;
  if (!String(clean.name || '').trim()) throw new ProductError(400, 'Category name is required.');
  clean.name = String(clean.name).trim();
  if (typeof clean.nameAr === 'string') clean.nameAr = clean.nameAr.trim();
  if (clean.parentId) {
    const p = await db.collection('categories').doc(clean.parentId).get();
    if (!p.exists) throw new ProductError(400, 'The selected parent category no longer exists.');
    clean.parentName = (p.data() as any).name || '';
    clean.parentNameAr = (p.data() as any).nameAr || '';
  }
  clean.slug = String(clean.slug || clean.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `category-${Date.now().toString(36)}`;
  const dup = await db.collection('categories').where('slug', '==', clean.slug).limit(1).get();
  if (!dup.empty) clean.slug = `${clean.slug}-${Date.now().toString(36).slice(-4)}`;
  const ref = await db.collection('categories').add({
    ...clean,
    isActive: clean.isActive ?? true,
    sortOrder: Number(clean.sortOrder) || 0,
    showOnHome: clean.showOnHome ?? true,
    showOnNav:  clean.showOnNav  ?? true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  invalidateProductCache(false, { cats: true });
  queueFill('categories', ref.id);
  return ref.id;
}

export async function adminUpdateCategory(id: string, data: Partial<Category>): Promise<void> {
  const db = getAdminDb();
  const clean: any = { ...data };
  delete clean.id; delete clean.createdAt; delete clean.updatedAt; delete clean.productCount;
  if ('name' in clean) {
    if (!String(clean.name || '').trim()) throw new ProductError(400, 'Category name is required.');
    clean.name = String(clean.name).trim();
  }
  if (typeof clean.nameAr === 'string') clean.nameAr = clean.nameAr.trim();
  if (clean.parentId === id) throw new ProductError(400, 'A category cannot be its own parent.');
  if (clean.parentId) {
    // refuse cycles: the new parent must not be this category's descendant
    let cur: string | undefined = clean.parentId; const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (cur === id) throw new ProductError(400, 'A category cannot be moved under one of its own sub-categories.');
      seen.add(cur);
      const d: any = (await db.collection('categories').doc(cur).get()).data();
      if (!d && cur === clean.parentId) throw new ProductError(400, 'The selected parent category no longer exists.');
      cur = d?.parentId;
    }
    const p: any = (await db.collection('categories').doc(clean.parentId).get()).data();
    clean.parentName = p?.name || ''; clean.parentNameAr = p?.nameAr || '';
  } else if ('parentId' in clean) { clean.parentId = ''; clean.parentName = ''; clean.parentNameAr = ''; }
  await db.collection('categories').doc(id).update({ ...clean, updatedAt: FieldValue.serverTimestamp() });
  queueFill('categories', id);

  // Keep denormalised names in sync (products + child categories) when renamed.
  if ('name' in clean || 'nameAr' in clean) {
    const patchP: any = {}, patchC: any = {};
    if ('name' in clean) { patchP.categoryName = clean.name; patchC.parentName = clean.name; }
    if ('nameAr' in clean) { patchP.categoryNameAr = clean.nameAr || ''; patchC.parentNameAr = clean.nameAr || ''; }
    const [prods, kids] = await Promise.all([
      db.collection('products').where('categoryId', '==', id).get(),
      db.collection('categories').where('parentId', '==', id).get(),
    ]);
    const targets = [...prods.docs.map(d => [d.ref, patchP] as const), ...kids.docs.map(d => [d.ref, patchC] as const)];
    for (let i = 0; i < targets.length; i += 400) {
      const batch = db.batch();
      targets.slice(i, i + 400).forEach(([ref, patch]) => batch.update(ref, patch));
      await batch.commit();
    }
    invalidateProductCache(false, { ids: prods.docs.map(d => d.id), cats: true });   // only the renamed products are re-read, by every server
    return;
  }
  invalidateProductCache(false, { cats: true });
}

export async function adminDeleteCategory(id: string): Promise<void> {
  const db = getAdminDb();
  const [kids, prods] = await Promise.all([
    db.collection('categories').where('parentId', '==', id).limit(1).get(),
    db.collection('products').where('categoryId', '==', id).limit(1).get(),
  ]);
  if (!kids.empty) throw new ProductError(409, 'This category has sub-categories. Move or delete them first.');
  if (!prods.empty) throw new ProductError(409, 'This category still has products. Move them to another category first.');
  await db.collection('categories').doc(id).delete();
  invalidateProductCache(false, { cats: true });
}

export class ProductError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// ── PRODUCTS ─────────────────────────────────────────────────
// WHY NO orderBy/where HERE: Firestore silently omits any document that is missing
// the ordered/filtered field (imported products without totalSold/createdAt, etc.)
// which made products "sometimes show, sometimes not". We read the collection with
// no query constraints (always returns every doc, needs no index) and filter/sort in
// memory. A 60s cache keeps reads cheap for the storefront; admin requests bypass it.
// Ceiling: PRODUCT_CAP docs. Beyond that, move search/filter to Algolia/Typesense —
// everything goes through this one function so the swap is local.
const PRODUCT_CAP = 6000;   // routes ask for up to 5,000 per page: the cap must not be lower or products silently vanish
// The change log (catalog-sync.ts) keeps the list current, so it is NOT thrown away on a short timer (that used to re-read every product every 10 minutes).
// The long limit is only a safety net for edits made directly in the Firebase console, which bypass the log; the Refresh button covers those at once.
const PRODUCT_CACHE_MS = 3 * 60 * 60_000;
const VERSION_CHECK_MS = 60_000;      // one small marker read per minute per server while it is being used
let productCache: { at: number; items: Product[] } | null = null;
let catCache: { at: number; items: Category[] } | null = null;
let syncedVer = 0;                 // marker version both caches are current with
let versionCheckedAt = 0;
let pendingIds = new Set<string>();   // changed on this server: re-read just these on the next load
let syncing: Promise<void> | null = null;
let cacheDb: unknown = null;       // the database the lists belong to (a different one = start over)

/**
 * Tells this server's lists that something changed.
 *  - { ids }  : only those products changed (re-read just them, 1 read each)
 *  - { cats } : categories changed
 *  - nothing  : everything may have changed (re-read all once)
 * Without `local`, every other server and the product pages are told too (catalog-sync.ts).
 */
export function invalidateProductCache(local = false, e: { ids?: string[]; cats?: boolean; full?: boolean } = {}) {
  const full = e.full || (!e.ids?.length && !e.cats);
  if (full) { productCache = null; catCache = null; pendingIds.clear(); }
  else { (e.ids || []).forEach(id => pendingIds.add(id)); if (e.cats) catCache = null; }
  versionCheckedAt = 0;
  if (!local) import('./catalog-sync').then(m => m.catalogChanged(e.ids || [], { delayMs: 0, cats: e.cats, full: e.full })).catch(() => {});
}

async function readMarker(): Promise<{ v: number; base: number; log: any[] }> {
  const d: any = (await getAdminDb().collection('config').doc('catalog').get()).data() || {};
  return { v: Number(d.v) || 0, base: Number(d.base) || 0, log: Array.isArray(d.log) ? d.log : [] };
}

/** Re-reads only the given products into the cached list (removes the ones that no longer exist). */
async function applyIds(ids: string[]) {
  if (!productCache || !ids.length) return;
  const db = getAdminDb(); const list = [...ids];
  const byId = new Map(productCache.items.map(p => [p.id, p]));
  for (let i = 0; i < list.length; i += 100) {
    const snaps = await db.getAll(...list.slice(i, i + 100).map(id => db.collection('products').doc(id)));
    for (const sn of snaps) { const d = toData<Product>(sn); if (d) byId.set(sn.id, d); else byId.delete(sn.id); }
  }
  productCache = { at: productCache.at, items: [...byId.values()] };
}

/**
 * Keeps the in-memory lists current at the lowest cost: one small marker read (at most every 20 s) and, when something changed,
 * only the products named in the marker's history. A full re-read happens only when this server is cold, too far behind, or told "everything".
 */
async function syncCatalog(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    if (cacheDb !== getAdminDb()) { cacheDb = getAdminDb(); productCache = null; catCache = null; pendingIds.clear(); syncedVer = 0; versionCheckedAt = 0; }
    const stale = (c: { at: number } | null) => !c || Date.now() - c.at > PRODUCT_CACHE_MS;
    if (stale(productCache)) productCache = null;
    if (stale(catCache)) catCache = null;
    if ((productCache || catCache) && Date.now() - versionCheckedAt > VERSION_CHECK_MS) {
      versionCheckedAt = Date.now();
      try {
        const m = await readMarker();
        if (m.v !== syncedVer) {
          const news = m.log.filter(x => Number(x.v) > syncedVer);
          if (syncedVer < m.base || (syncedVer === 0 && m.v) || news.some(x => x.full)) { productCache = null; catCache = null; pendingIds.clear(); }
          else {
            news.forEach(x => (x.ids || []).forEach((id: string) => pendingIds.add(id)));
            if (news.some(x => x.cats)) catCache = null;
          }
          syncedVer = m.v;
        }
      } catch { /* keep what we have */ }
    }
    if (productCache && pendingIds.size) { const ids = [...pendingIds]; pendingIds.clear(); try { await applyIds(ids); } catch { productCache = null; } }
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Reads the whole products collection straight from the database, with the marker version read first so a snapshot is never older than its number says. */
async function readAllFromDb(): Promise<{ v: number; items: Product[] }> {
  let v = 0; try { v = (await readMarker()).v; } catch {}
  const snap = await getAdminDb().collection('products').limit(PRODUCT_CAP).get();
  return { v, items: toList<Product>(snap) };
}

/**
 * One copy of the catalog shared by EVERY server instance (Vercel data cache), so a cold instance starts from it instead of re-reading
 * every product. It may be up to an hour old; the marker's change log (syncCatalog) then brings it up to date with a handful of reads.
 * Returns null outside the Next runtime (tests, scripts) or when the platform cache is unavailable: callers then read the database.
 */
let snapshotOverride: null | (() => Promise<{ v: number; items: Product[] } | null>) = null;
export function __setSnapshotProvider(f: typeof snapshotOverride) { snapshotOverride = f; }   // tests only

const SNAP_KEY = 'system/catalog-snapshot.json.gz';   // private object in the image bucket (never served by /media)
let lastSnapWrite = 0;

async function readR2Snapshot(): Promise<{ v: number; items: Product[] } | null> {
  try {
    const { GetObjectCommand } = await import('@aws-sdk/client-s3');
    const { r2Client } = await import('./r2');
    const out: any = await r2Client().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: SNAP_KEY }), { abortSignal: AbortSignal.timeout(6000) });
    const zlib = await import('node:zlib');
    const j = JSON.parse(zlib.gunzipSync(Buffer.from(await out.Body.transformToByteArray())).toString('utf8'));
    return Array.isArray(j?.items) ? { v: Number(j.v) || 0, items: j.items } : null;
  } catch { return null; }   // missing (first run) or unreachable: the caller reads the database
}

async function writeR2Snapshot(r: { v: number; items: Product[] }, force = false) {
  if (!force && Date.now() - lastSnapWrite < 60_000) return;   // at most one upload a minute per server (a full database read always saves)
  lastSnapWrite = Date.now();
  try {
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    const { r2Client } = await import('./r2');
    const zlib = await import('node:zlib');
    await r2Client().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: SNAP_KEY, Body: zlib.gzipSync(Buffer.from(JSON.stringify({ v: r.v, at: Date.now(), items: r.items }))), ContentType: 'application/gzip', CacheControl: 'no-store' }));
  } catch (e) { console.warn('[catalog] could not save the shared snapshot', (e as any)?.message); }
}

/** Saves a fresh full read so the next cold server can start from it. */
async function saveSharedSnapshot(r: { v: number; items: Product[] }, force = false) {
  if (snapshotOverride) return;
  const { r2Enabled } = await import('./r2');
  if (r2Enabled()) await writeR2Snapshot(r, force); else await dropSharedSnapshot();
}

/**
 * Saves the CURRENT list (after the change log was applied) as the shared copy. Before, the copy was only saved after a full database read,
 * so it fell behind the 40-entry log within hours and every cold server then re-read all products. Now it follows the changes.
 */
export async function publishSnapshot(): Promise<void> {
  if (snapshotOverride) return;
  await syncCatalog();
  if (productCache && syncedVer) await saveSharedSnapshot({ v: syncedVer, items: productCache.items });
}

/** The shared in-memory product list (every product, active or not). Read-only: callers must not modify it. */
export async function getCachedProducts(): Promise<Product[]> { return loadAllProducts(false); }

async function sharedSnapshot(): Promise<{ v: number; items: Product[] } | null> {
  if (snapshotOverride) return snapshotOverride();
  try {
    const { r2Enabled } = await import('./r2');
    if (r2Enabled()) return await readR2Snapshot();   // any size, no platform limits, no Firestore reads
    const { unstable_cache } = await import('next/cache');
    const get = unstable_cache(async () => {
      const r = await readAllFromDb();
      const kb = Math.round(JSON.stringify(r).length / 1024);
      if (kb > 1800) console.warn(`[catalog] snapshot is ${kb} KB: the platform cache keeps entries up to 2 MB only, so sharing will stop working soon`);
      return r;
    }, ['catalog-snapshot-v1'], { revalidate: 3600, tags: ['catalog-snapshot'] });
    return await get();
  } catch { return null; }
}

/** Tells the shared copy to refresh on its next use (after a full re-read, so cold servers do not start from an old one). */
async function dropSharedSnapshot() {
  try { const { revalidateTag } = await import('next/cache'); revalidateTag('catalog-snapshot'); } catch { /* not in the Next runtime */ }
}

async function loadAllProducts(fresh: boolean): Promise<Product[]> {
  let usedShared = false;
  if (!fresh) {
    await syncCatalog(); if (productCache) return productCache.items;
    // cold server: start from the shared copy (0 database reads), then catch up through the change log
    const snap = await sharedSnapshot();
    usedShared = !!snap;
    if (snap?.items.length) {
      productCache = { at: Date.now(), items: snap.items }; pendingIds.clear(); syncedVer = snap.v; versionCheckedAt = 0;
      await syncCatalog();
      if (productCache) {
        if (syncedVer !== snap.v) void saveSharedSnapshot({ v: syncedVer, items: productCache.items });   // we caught up through the log: save that so the next cold server starts closer
        return productCache.items;
      }   // (null = the log said "reload everything": fall through to the database)
    }
  }
  const r = await readAllFromDb();
  productCache = { at: Date.now(), items: r.items }; pendingIds.clear(); syncedVer = r.v || syncedVer; versionCheckedAt = Date.now();
  void saveSharedSnapshot(r, true);   // the shared copy was missing, too old or is being replaced: save this fresh read for the next cold server
  return r.items;
}

/** Checks a saved product for missing SEO text and queues the background job. Runs after the response (waitUntil on Vercel). */
function queueSeoJob(productId: string) {
  const work = import('./jobs').then(m => m.enqueueSeoIfMissing(productId)).catch(e => reportIssue('seo job enqueue', e));
  import('@vercel/functions').then(v => v.waitUntil(work)).catch(() => {});
}

/** sku / slug / stock of every product from the in-memory list (no database reads while the list is fresh). Used by the import preview. */
/** Products by id from the shared in-memory list (no database reads). For display-only uses such as the delivery quote; placing an order still reads fresh. */
export async function getProductsByIdsCached(ids: string[]): Promise<Map<string, any>> {
  const want = new Set(ids);
  return new Map((await loadAllProducts(false)).filter(p => want.has(p.id)).map(p => [p.id, p as any]));
}

export async function getProductIndex(fresh = false): Promise<{ id: string; sku?: string; slug?: string; stock?: number }[]> {
  return (await loadAllProducts(fresh)).map((p: any) => ({ id: p.id, sku: p.sku, slug: p.slug, stock: p.stock }));
}

/** categoryId + all of its descendants, so picking a parent also shows sub-category products. */
export function categoryFamily(cats: Category[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of cats) if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) { ids.add(c.id); grew = true; }
  }
  return ids;
}

/** Fields only the store owner may see. Applied to everything sent to shoppers (API responses and page props). */
export const SHOPPER_QTY_CAP = 10;
/**
 * Shoppers never see the real stock number: it is capped at what they can reasonably order (10 of the largest pack), and the low-stock threshold is removed.
 * The screens only say "In stock" / "Out of stock"; the exact check happens again on the server when the order is placed.
 */
export function publicProduct<T extends Record<string, any>>(p: T): T {
  const { costPrice, lowStockAlert, ...rest } = p as any;
  const maxFactor = Math.max(1, ...((rest.units || []) as any[]).map(u => Number(u?.factor) || 1));
  rest.stock = Math.max(0, Math.min(Math.floor(Number(rest.stock) || 0), SHOPPER_QTY_CAP * maxFactor));
  return rest as T;
}

/** Availability for a handful of products at once, from the in-memory list (no per-product reads). Shoppers get yes/no plus a capped quantity, never the real stock. */
export async function stockForIds(ids: string[]): Promise<Record<string, { inStock: boolean; cap: number; factors: Record<string, number> }>> {
  const all = await loadAllProducts(false);
  const by = new Map(all.map(p => [p.id, p]));
  const out: Record<string, { inStock: boolean; cap: number; factors: Record<string, number> }> = {};
  for (const id of ids.slice(0, 40)) {
    const p: any = by.get(id);
    if (!p || p.isActive === false) { out[id] = { inStock: false, cap: 0, factors: {} }; continue; }
    const pub = publicProduct(p);
    out[id] = { inStock: pub.stock > 0, cap: pub.stock, factors: Object.fromEntries(((p.units || []) as any[]).map(u => [String(u.id), Number(u.factor) || 1])) };
  }
  return out;
}

export async function adminGetProducts(
  filters: ProductFilters & { admin?: boolean; fresh?: boolean; stockStatus?: 'in' | 'out' | 'low'; status?: 'active' | 'inactive' | 'archived' } = {}
): Promise<PaginatedResponse<Product>> {
  const { sortBy = 'newest', page = 1, pageSize = 24 } = filters;
  // admin lists use the same in-memory list as the shop (kept current by the catalog marker); only the Refresh button forces a full re-read
  let items = await loadAllProducts(!!filters.admin && !!filters.fresh);

  if (!filters.admin) items = items.filter(p => p.isActive !== false);

  // category (+ sub-categories)
  let catId = filters.categoryId;
  if (catId || filters.categorySlug) {
    const cats = await adminGetCategories(false);
    if (!catId && filters.categorySlug) catId = cats.find(c => c.slug === filters.categorySlug)?.id;
    if (catId) { const fam = categoryFamily(cats, catId); items = items.filter(p => p.categoryId && fam.has(p.categoryId)); }
    else items = [];
  }
  // typo-tolerant, synonym-aware search (see pricing.ts → fuzzyScore)
  let scores: Map<string, number> | null = null;
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    scores = new Map();
    items = items.filter(p => {
      const sc = matchScore({ name: p.name, nameAr: p.nameAr, short: p.shortDescription, shortAr: p.shortDescriptionAr, extra: filters.admin ? p.sku : undefined }, q);
      if (sc > 0) scores!.set(p.id, sc);
      return sc > 0;
    });
  }
  // brands present in this category/search (before the brand, price and stock filters) so the shop can offer them as filters
  const brandCount = new Map<string, number>();
  if (!filters.admin) items.forEach(p => { const b = String(p.brand || '').trim(); if (b) brandCount.set(b, (brandCount.get(b) || 0) + 1); });
  if (filters.brand) items = items.filter(p => p.brand?.toLowerCase() === filters.brand!.toLowerCase());
  if (filters.admin && filters.status === 'active') items = items.filter(p => p.isActive !== false && !(p as any).isArchived);
  if (filters.admin && filters.status === 'inactive') items = items.filter(p => p.isActive === false && !(p as any).isArchived);
  if (filters.admin && filters.status === 'archived') items = items.filter(p => !!(p as any).isArchived);
  if (filters.inStock) items = items.filter(p => (p.stock ?? 0) > 0);
  if (filters.stockStatus === 'out') items = items.filter(p => (p.stock ?? 0) <= 0);
  if (filters.stockStatus === 'low') items = items.filter(p => (p.stock ?? 0) > 0 && (p.stock ?? 0) <= (p.lowStockAlert ?? 5));
  if (filters.isFeatured)   items = items.filter(p => p.isFeatured);
  if (filters.isNewArrival) items = items.filter(p => p.isNewArrival);
  if (filters.isOnSale)     items = items.filter(p => p.isOnSale);
  if (filters.minPrice !== undefined) items = items.filter(p => p.price >= filters.minPrice!);
  if (filters.maxPrice !== undefined) items = items.filter(p => p.price <= filters.maxPrice!);

  const num = (v: unknown) => (typeof v === 'number' ? v : 0);
  const by: Record<string, (a: Product, b: Product) => number> = {
    price_asc:  (a, b) => a.price - b.price,
    price_desc: (a, b) => b.price - a.price,
    popular:    (a, b) => num(b.totalSold) - num(a.totalSold),
    rating:     (a, b) => num(b.avgRating) - num(a.avgRating),
    name_asc:   (a, b) => (a.name || '').localeCompare(b.name || ''),
    name_desc:  (a, b) => (b.name || '').localeCompare(a.name || ''),
    stock_asc:  (a, b) => (a.stock ?? 0) - (b.stock ?? 0),
    stock_desc: (a, b) => (b.stock ?? 0) - (a.stock ?? 0),
    newest:     (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  };
  if (scores && sortBy === 'newest') items = [...items].sort((a, b) => (scores!.get(b.id)! - scores!.get(a.id)!) || by.newest(a, b));
  else items = [...items].sort(by[sortBy] || by.newest);

  const total = items.length;
  const offset = (page - 1) * pageSize;
  const pageItems = items.slice(offset, offset + pageSize);
  const out: any = { items: filters.admin ? pageItems : pageItems.map(publicProduct), total, page, pageSize, hasMore: offset + pageSize < total };
  if (!filters.admin) {
    if (brandCount.size) out.brands = [...brandCount.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 30).map(([name, count]) => ({ name, count }));
    // nothing found for what was typed: offer the closest spelling that does match products
    if (total === 0 && filters.search?.trim() && page === 1) {
      const vocab: string[] = [];
      (await loadAllProducts(false)).filter(p => p.isActive !== false).forEach(p => {
        for (const t of [p.name, p.nameAr, p.brand]) if (t) vocab.push(...String(t).toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/).filter(w => w.length >= 3));
      });
      const sug = suggestQuery(vocab, filters.search.trim());
      if (sug && sug !== normSearch(filters.search.trim())) {
        const hit = (await loadAllProducts(false)).some(p => p.isActive !== false && matchScore({ name: p.name, nameAr: p.nameAr, short: p.shortDescription, shortAr: p.shortDescriptionAr }, sug) > 0);
        if (hit) out.didYouMean = sug;
      }
    }
  }
  return out;
}

export async function adminGetProductById(id: string): Promise<Product | null> {
  return toData<Product>(await getAdminDb().collection('products').doc(id).get());
}

/**
 * Finds a product in the shared in-memory list. A miss may only mean "created in the last minute on another server", so a miss first
 * forces one marker check (at most every 10 s per server) and looks again. Never reads the products collection: bots asking for
 * made-up addresses used to cost a database query each.
 */
let lastMissSync = 0;
async function findCached(match: (p: Product) => boolean): Promise<Product | null> {
  let hit = (await loadAllProducts(false)).find(match);
  if (!hit && Date.now() - lastMissSync > 10_000) {
    lastMissSync = Date.now(); versionCheckedAt = 0;
    await syncCatalog();
    hit = (productCache?.items || []).find(match);
  }
  return hit || null;
}
export async function adminGetProductBySlug(slug: string): Promise<Product | null> { return findCached(p => p.slug === slug); }
/** Display-only lookup by id (share links, public lookups). Edit screens keep using adminGetProductById, which reads the document itself. */
export async function getProductByIdCached(id: string): Promise<Product | null> { return findCached(p => p.id === id); }

async function resolveCategory(categoryId?: string) {
  if (!categoryId) return { categoryName: '', categoryNameAr: '', categoryPath: [] as string[] };
  const db = getAdminDb();
  const snap = await db.collection('categories').doc(categoryId).get();
  if (!snap.exists) throw new ProductError(400, 'The selected category no longer exists. Please pick another.');
  const c: any = snap.data();
  const path = [categoryId];
  if (c.parentId) path.unshift(c.parentId);
  return { categoryName: c.name || '', categoryNameAr: c.nameAr || '', categoryPath: path };
}

async function uniqueSlug(slug: string, excludeId?: string): Promise<string> {
  const db = getAdminDb();
  const base = (slug || 'product').toLowerCase();
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const snap = await db.collection('products').where('slug', '==', candidate).limit(2).get();
    if (snap.docs.every(d => d.id === excludeId)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function assertUniqueSku(sku?: string, excludeId?: string) {
  if (!sku) return;
  const snap = await getAdminDb().collection('products').where('sku', '==', sku).limit(2).get();
  if (snap.docs.some(d => d.id !== excludeId)) throw new ProductError(409, `SKU "${sku}" is already used by another product.`);
}

/** Validates the extra selling units. Throws ProductError on bad input; returns a clean array. */
function cleanUnits(raw: any): any[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.map((u: any, i: number) => {
    const name = String(u?.name || '').trim();
    const factor = Number(u?.factor), price = Number(u?.price);
    if (!name) throw new ProductError(400, `Unit ${i + 1}: name is required.`);
    if (!Number.isFinite(factor) || factor < 1 || !Number.isInteger(factor)) throw new ProductError(400, `Unit "${name}": quantity per unit must be a whole number of 1 or more.`);
    if (!Number.isFinite(price) || price < 0) throw new ProductError(400, `Unit "${name}": price must be a valid number.`);
    const id = String(u?.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || `u${Date.now().toString(36)}${i}`;
    if (seen.has(id)) throw new ProductError(400, `Unit "${name}" is duplicated.`);
    seen.add(id);
    const nameAr = String(u?.nameAr || '').trim();
    return { id, name, ...(nameAr ? { nameAr } : {}), factor, price: Math.round(price * 1000) / 1000 };
  });
}

const stripServerFields = (d: any) => {
  const c = { ...d };
  for (const k of ['id', 'createdAt', 'updatedAt', 'avgRating', 'totalReviews', 'totalSold', 'totalRevenue']) delete c[k];
  return c;
};

export async function adminCreateProduct(
  data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const clean: any = stripServerFields(data);
  if (!clean.name?.trim()) throw new ProductError(400, 'Product name is required.');
  if (!(Number(clean.price) >= 0)) throw new ProductError(400, 'Price must be a valid number.');
  if (clean.stock !== undefined && !(Number(clean.stock) >= 0)) throw new ProductError(400, 'Stock cannot be negative.');
  clean.name = clean.name.trim();
  if ('units' in clean) clean.units = cleanUnits(clean.units);
  if (typeof clean.nameAr === 'string') clean.nameAr = clean.nameAr.trim();
  if (!clean.categoryId) throw new ProductError(400, 'Please choose a category.');
  await assertUniqueSku(clean.sku);
  const cat = await resolveCategory(clean.categoryId);
  const ref = await getAdminDb().collection('products').add({
    ...clean,
    slug: await uniqueSlug((clean.slug || clean.name).toString().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'product'),
    isActive: clean.isActive ?? true,
    freeShipping: !!clean.freeShipping,
    stock: Number(clean.stock) || 0,
    ...cat,
    avgRating: 0, totalReviews: 0, totalSold: 0, totalRevenue: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  invalidateProductCache(false, { ids: [ref.id] });
  if (clean.brand) import('./brands').then(m => m.ensureBrands([clean.brand])).catch(e => reportIssue('brand auto-create', e));
  queueSeoJob(ref.id);
  return ref.id;
}

export async function adminUpdateProduct(id: string, data: Partial<Product>): Promise<void> {
  const clean: any = stripServerFields(data);
  if ('name' in clean && !String(clean.name).trim()) throw new ProductError(400, 'Product name is required.');
  if ('price' in clean && !(Number(clean.price) >= 0)) throw new ProductError(400, 'Price must be a valid number.');
  if ('stock' in clean && !(Number(clean.stock) >= 0)) throw new ProductError(400, 'Stock cannot be negative.');
  if ('units' in clean) clean.units = cleanUnits(clean.units);
  if ('sku' in clean) await assertUniqueSku(clean.sku, id);
  if ('slug' in clean) clean.slug = await uniqueSlug(clean.slug, id);
  // ALWAYS re-derive categoryName from the category doc. The edit form posts the OLD
  // categoryName back, so trusting it made category changes appear not to save.
  if ('categoryId' in clean) {
    if (!clean.categoryId) throw new ProductError(400, 'Please choose a category.');
    Object.assign(clean, await resolveCategory(clean.categoryId));
  }
  await getAdminDb().collection('products').doc(id).update({ ...clean, updatedAt: FieldValue.serverTimestamp() });
  invalidateProductCache(false, { ids: [id] });
  if (clean.brand) import('./brands').then(m => m.ensureBrands([clean.brand])).catch(e => reportIssue('brand auto-create', e));
  queueSeoJob(id);
}

/** True when any order (new or old) contains this product. Orders keep their own copy of name/price, but history must stay linked. */
export async function productHasOrderHistory(id: string): Promise<boolean> {
  const db = getAdminDb();
  const byField = await db.collection('orders').where('productIds', 'array-contains', id).limit(1).get();
  if (!byField.empty) return true;
  // orders placed before the productIds field existed: bounded scan of recent orders
  const old = await db.collection('orders').limit(2000).get();
  return old.docs.some(d => ((d.data() as any).items || []).some((i: any) => i.productId === id || (i.bundleItems || []).some((b: any) => b.productId === id)));
}

/**
 * Deleting a product that was ever ordered would break order history, reports and returns, so it is ARCHIVED instead:
 * hidden from the shop and from carts, kept for history, restorable by switching it back on. A product that was never
 * ordered is really deleted (and removed from any deal that listed it). A product inside a bundle cannot go at all.
 */
export async function adminDeleteProduct(id: string): Promise<{ deleted?: true; archived?: true; message: string }> {
  const db = getAdminDb();
  const ref = db.collection('products').doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ProductError(404, 'Product not found.');

  const bundles = await db.collection('bundles').get();
  const inBundle = bundles.docs.filter(b => ((b.data() as any).items || []).some((i: any) => i.productId === id));
  if (inBundle.length) throw new ProductError(409, `This product is part of the bundle "${(inBundle[0].data() as any).name}". Remove it from the bundle first.`);

  if (await productHasOrderHistory(id)) {
    await ref.update({ isActive: false, isArchived: true, archivedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    invalidateProductCache(false, { ids: [id] });
    return { archived: true, message: 'This product has order history, so it was archived instead of deleted. It is hidden from the shop and can be restored any time.' };
  }
  const deals = await db.collection('flashDeals').where('productIds', 'array-contains', id).get();
  const batch = db.batch();
  deals.docs.forEach(d => batch.update(d.ref, { productIds: FieldValue.arrayRemove(id) }));
  batch.delete(ref);
  await batch.commit();
  invalidateProductCache(false, { ids: [id] });
  return { deleted: true, message: 'Product deleted.' };
}

// ── BULK PRODUCT ACTIONS ─────────────────────────────────────
export type BulkAction =
  | { action: 'activate' | 'deactivate' | 'archive' | 'feature' | 'unfeature' | 'outOfStock' | 'delete' }
  | { action: 'category'; categoryId: string }
  | { action: 'brand'; brand: string }
  | { action: 'price'; mode: 'percent' | 'amount'; value: number }
  | { action: 'stock'; value: number };

/**
 * Applies one change to many products. Uses the shared product list for current prices (no per-product reads), writes in batches of 400,
 * and tells the catalogue once at the end. Delete goes one by one because each product's order history and bundles must be checked.
 */
export async function adminBulkProducts(ids: string[], a: BulkAction): Promise<{ updated: number; skipped: number; archived?: number; deleted?: number; errors: string[] }> {
  const list = [...new Set(ids.filter(Boolean))].slice(0, 500);
  if (!list.length) throw new ProductError(400, 'Select at least one product.');
  const db = getAdminDb();
  const byId = new Map((await loadAllProducts(false)).map(p => [p.id, p as any]));
  const errors: string[] = []; let skipped = 0;
  const known = list.filter(id => { if (byId.has(id)) return true; skipped++; return false; });

  if (a.action === 'delete') {
    let deleted = 0, archived = 0;
    for (const id of known) {
      try { const r = await adminDeleteProduct(id); if (r.deleted) deleted++; else archived++; }
      catch (e: any) { errors.push(`${byId.get(id)?.name || id}: ${e?.message || 'failed'}`); }
    }
    return { updated: deleted + archived, skipped, deleted, archived, errors };
  }

  const patch = new Map<string, any>();
  const now = FieldValue.serverTimestamp();
  if (a.action === 'category') {
    if (!a.categoryId) throw new ProductError(400, 'Choose a category.');
    const cat = await resolveCategory(a.categoryId);
    known.forEach(id => patch.set(id, { categoryId: a.categoryId, ...cat }));
  } else if (a.action === 'brand') {
    const brand = String(a.brand || '').trim();
    known.forEach(id => patch.set(id, { brand }));
  } else if (a.action === 'price') {
    const v = Number(a.value);
    if (!Number.isFinite(v) || v === 0) throw new ProductError(400, 'Enter a price change that is not zero.');
    for (const id of known) {
      const old = Number(byId.get(id).price) || 0;
      const next = Math.round((a.mode === 'percent' ? old * (1 + v / 100) : old + v) * 1000) / 1000;
      if (!(next >= 0)) { errors.push(`${byId.get(id).name}: the new price would be below zero`); continue; }
      patch.set(id, { price: next });
    }
  } else if (a.action === 'stock') {
    const v = Math.floor(Number(a.value));
    if (!(v >= 0)) throw new ProductError(400, 'Stock must be zero or more.');
    known.forEach(id => patch.set(id, { stock: v }));
  } else if (a.action === 'outOfStock') known.forEach(id => patch.set(id, { stock: 0 }));
  else if (a.action === 'activate') known.forEach(id => patch.set(id, { isActive: true, isArchived: false }));
  else if (a.action === 'deactivate') known.forEach(id => patch.set(id, { isActive: false }));
  else if (a.action === 'archive') known.forEach(id => patch.set(id, { isActive: false, isArchived: true, archivedAt: now }));
  else if (a.action === 'feature') known.forEach(id => patch.set(id, { isFeatured: true }));
  else if (a.action === 'unfeature') known.forEach(id => patch.set(id, { isFeatured: false }));
  else throw new ProductError(400, 'Unknown bulk action.');

  const entries = [...patch.entries()];
  for (let i = 0; i < entries.length; i += 400) {
    const batch = db.batch();
    entries.slice(i, i + 400).forEach(([id, data]) => batch.update(db.collection('products').doc(id), { ...data, updatedAt: now }));
    await batch.commit();
  }
  if (entries.length) invalidateProductCache(false, { ids: entries.map(e => e[0]) });
  if (a.action === 'brand' && a.brand?.trim()) import('./brands').then(m => m.ensureBrands([a.brand.trim()])).catch(e => reportIssue('brand auto-create', e));
  return { updated: entries.length, skipped, errors };
}

// ── ORDERS ───────────────────────────────────────────────────
// Counts and search windows are remembered for a minute per server: paging and typing in the search box must not re-read the same orders.
const orderCountMemo = new Map<string, { at: number; n: number }>();
const orderWindowMemo = new Map<string, { at: number; items: Order[] }>();
export const dropOrderMemo = () => { orderCountMemo.clear(); orderWindowMemo.clear(); };

export async function adminGetOrders(filters: {
  status?: string; page?: number; pageSize?: number; search?: string; after?: string;
} = {}): Promise<PaginatedResponse<Order>> {
  const db = getAdminDb();
  const { status, page = 1, pageSize = 20, search, after } = filters;
  const offset = (page - 1) * pageSize;
  const done = (items: Order[], total: number) =>
    ({ items, total, page, pageSize, hasMore: offset + pageSize < total });

  // Exact order-number lookup (ABC-1234) — one indexed read, scales to any size.
  if (search && /^[A-Za-z]{3}-\d{4}$/.test(search.trim())) {
    const s = await db.collection('orders').where('orderNumber', '==', search.trim().toUpperCase()).limit(1).get();
    return done(toList<Order>(s), s.size);
  }

  const filtered = status && status !== 'all';
  if (!search) {
    // Preferred: true paginated query (needs composite index status+createdAt when filtered).
    try {
      let q = db.collection('orders') as FirebaseFirestore.Query;
      if (filtered) q = q.where('status', '==', status!);
      const key = `n:${filtered ? status : 'all'}`; const hit = orderCountMemo.get(key);
      const count = async () => {
        if (hit && Date.now() - hit.at < 60_000) return hit.n;
        const n = (await q.count().get()).data().count; orderCountMemo.set(key, { at: Date.now(), n }); return n;
      };
      // "after" = createdAt of the last order of the previous page: the database jumps straight there. offset() would bill every skipped order.
      const cursor = after && !isNaN(new Date(after).getTime()) ? new Date(after) : null;
      const ordered = q.orderBy('createdAt', 'desc');
      const pageQ = cursor && page > 1 ? ordered.startAfter(Timestamp.fromDate(cursor)).limit(pageSize) : ordered.offset(offset).limit(pageSize);
      const [snap, total] = await Promise.all([pageQ.get(), count()]);
      return done(toList<Order>(snap), total);
    } catch (e: any) {
      if (e?.code !== 9 /* FAILED_PRECONDITION: index missing */) throw e;
      console.warn('[orders] composite index missing — falling back to in-memory sort. Create index status ASC + createdAt DESC.');
    }
  }
  // Fallback / search: bounded in-memory pass over the latest 500 orders, read once a minute (not once per keystroke or page).
  const wKey = filtered ? String(status) : 'all'; const w = orderWindowMemo.get(wKey);
  let all: Order[];
  if (w && Date.now() - w.at < 60_000) all = w.items;
  else {
    let q = db.collection('orders') as FirebaseFirestore.Query;
    if (filtered) q = q.where('status', '==', status!);
    all = toList<Order>(await q.limit(500).get()).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    orderWindowMemo.set(wKey, { at: Date.now(), items: all });
  }
  let items = all;
  if (search) {
    const s = search.toLowerCase();
    items = items.filter(o => o.orderNumber?.toLowerCase().includes(s) || o.userEmail?.toLowerCase().includes(s) || o.userName?.toLowerCase().includes(s));
  }
  return done(items.slice(offset, offset + pageSize), items.length);
}

export async function adminGetOrderById(id: string): Promise<Order | null> {
  return toData<Order>(await getAdminDb().collection('orders').doc(id).get());
}

export async function adminUpdateOrderStatus(id: string, status: string, note?: string, meta?: { skipped?: string[]; correction?: boolean; from?: string }): Promise<void> {
  dropOrderMemo();
  const db = getAdminDb();
  const patch: Record<string, any> = {
    status,
    updatedAt: FieldValue.serverTimestamp(),
    statusHistory: FieldValue.arrayUnion({
      status, note: note || '', createdAt: new Date().toISOString(),
      // staff-only details (the customer tracking page does not send these)
      ...(meta?.skipped?.length ? { skipped: meta.skipped } : {}), ...(meta?.correction ? { correction: true } : {}), ...(meta?.from ? { from: meta.from } : {}),
    }),
  };
  if (status === 'delivered') {
    // cash on delivery is collected at the door: mark it paid once delivered
    const cur: any = (await db.collection('orders').doc(id).get()).data();
    if (cur && String(cur.paymentMethod).toLowerCase() === 'cod' && cur.paymentStatus !== 'paid') {
      patch.paymentStatus = 'paid'; patch.paidAt = new Date().toISOString();
    }
    patch.deliveredAt = new Date().toISOString(); // starts the return window
  }
  await db.collection('orders').doc(id).update(patch);
}

export async function adminUpdateOrderTracking(id: string, trackingNumber: string, carrier: string): Promise<void> {
  await getAdminDb().collection('orders').doc(id).update({
    trackingNumber, shippingCarrier: carrier, status: 'shipped',
    updatedAt: FieldValue.serverTimestamp(),
    statusHistory: FieldValue.arrayUnion({
      status: 'shipped', note: `Tracking: ${trackingNumber} via ${carrier}`, createdAt: new Date().toISOString(),
    }),
  });
}

// ── USERS / ADDRESSES ────────────────────────────────────────
// The customer list is read once per 5 minutes per server (up to 3,000 documents), not on every page change or keystroke. Refresh asks again.
let usersMemo: { at: number; items: User[] } | null = null;
export const dropUsersMemo = () => { usersMemo = null; };
export async function adminGetUsers(filters: {
  search?: string; role?: string; page?: number; pageSize?: number; fresh?: boolean;
} = {}): Promise<PaginatedResponse<User>> {
  const db = getAdminDb();
  const { role, search, page = 1, pageSize = 20 } = filters;

  // Unconstrained read, filtered/sorted in memory: orderBy('createdAt') would drop users without that
  // field and role+orderBy needs a composite index. Capped for safety.
  let items: User[];
  if (!filters.fresh && usersMemo && Date.now() - usersMemo.at < 5 * 60_000) items = usersMemo.items;
  else {
    const snap = await db.collection('users').limit(3000).get();
    const ser = (v: any) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v);
    items = snap.docs.map(d => {
      const u: any = d.data();
      // never send credentials/secrets to the browser
      const { password, passwordHash, resetToken, resetTokenExpiry, verificationToken, ...safe } = u;
      return { id: d.id, ...safe, createdAt: ser(u.createdAt), updatedAt: ser(u.updatedAt) } as unknown as User;
    });
    usersMemo = { at: Date.now(), items };
  }
  if (role) items = items.filter(u => (u as any).role === role);

  if (search) {
    const s = search.toLowerCase().trim();
    items = items.filter(u =>
      u.name?.toLowerCase().includes(s) ||
      u.email?.toLowerCase().includes(s) ||
      String(u.phone || '').toLowerCase().includes(s)
    );
  }
  items.sort((a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const total  = items.length;
  const offset = (page - 1) * pageSize;
  return { items: items.slice(offset, offset + pageSize), total, page, pageSize, hasMore: offset + pageSize < total };
}

export async function adminGetUserAddresses(userId: string) {
  const db = getAdminDb();
  const snap = await db.collection('users').doc(userId).collection('addresses').orderBy('isDefault','desc').get();
  return toList<any>(snap);
}

export async function adminSaveAddress(userId: string, address: any): Promise<string> {
  const db = getAdminDb();
  const addrRef = db.collection('users').doc(userId).collection('addresses');
  if (address.isDefault) {
    const existing = await addrRef.where('isDefault', '==', true).get();
    for (const doc of existing.docs) await doc.ref.update({ isDefault: false });
  }
  if (address.id) {
    await addrRef.doc(address.id).set({ ...address, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return address.id;
  }
  const ref = await addrRef.add({ ...address, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return ref.id;
}

export async function adminDeleteAddress(userId: string, addressId: string): Promise<void> {
  await getAdminDb().collection('users').doc(userId).collection('addresses').doc(addressId).delete();
}

// ── DASHBOARD STATS ──────────────────────────────────────────
export { adminGetDashboardStats, adminRebuildStats } from './stats-server';

// ── COUPONS ──────────────────────────────────────────────────
export async function adminValidateCoupon(code: string, orderAmount: number, userId?: string, items?: Array<{ productId: string; quantity: number; variantId?: string; variantName?: string }>) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return { valid: false, error: 'Enter a coupon code' };
  const snap = await getAdminDb().collection('coupons').where('code', '==', c).limit(1).get();
  const coupon = snap.empty ? null : (toData<Coupon>(snap.docs[0]) as any);
  // same rules placeOrder() applies, so the cart preview and the final charge always agree
  let uses = 0;
  if (coupon?.perUserLimit && userId) uses = Number((await getAdminDb().collection('couponUsage').doc(`${coupon.id}_${userId}`).get()).data()?.count || 0);
  // rules that depend on the cart (scope, buy-X-get-Y) or on the customer (group) are worked out from the real cart lines
  let subtotal = Number(orderAmount) || 0; let ctx: any = {};
  const db = getAdminDb();
  if (coupon && Array.isArray(items) && items.length) {
    const { resolveLinesWithDeals, couponCtx } = await import('./orders-server');
    const { lines } = await resolveLinesWithDeals(db, items.slice(0, 100), { userId });
    subtotal = Math.round(lines.reduce((a, l) => a + l.total, 0) * 1000) / 1000;
    const { customerSegments } = await import('./pricing');
    ctx = couponCtx(lines, coupon.segment && coupon.segment !== 'all' && userId ? customerSegments((await db.collection('users').doc(userId).get()).data()) : undefined);
  } else if (coupon?.segment && coupon.segment !== 'all' && userId) {
    const { customerSegments } = await import('./pricing');
    ctx = { segments: customerSegments((await db.collection('users').doc(userId).get()).data()) };
  }
  const r = computeCoupon(coupon, subtotal, new Date(), uses, ctx);
  if (!r.valid) return { valid: false, error: r.error };
  return { valid: true, discount: r.discount, ...(r.freeShipping ? { freeShipping: true } : {}), coupon: { code: coupon.code, type: coupon.type, value: coupon.value } };
}

// ── BANNERS ──────────────────────────────────────────────────
export async function adminGetBanners(activeOnly = false): Promise<Banner[]> {
  // unconstrained read, sorted in memory: orderBy('sortOrder') would silently drop banners missing that field
  const all = await cfgMemo(getAdminDb(), 'banners', 10 * 60_000, async () => toList<Banner>(await getAdminDb().collection('banners').get()));
  const ser = (v: any) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v);
  return all.filter(b => !activeOnly || b.isActive !== false)
    .map(b => ({ ...b, createdAt: ser(b.createdAt), updatedAt: ser((b as any).updatedAt) }) as Banner)
    .sort((x, y) => (Number(x.sortOrder) || 0) - (Number(y.sortOrder) || 0));
}
export const adminGetAllBanners = adminGetBanners;

function cleanBanner(data: any, partial: boolean) {
  const d: any = { ...data };
  for (const k of ['id', 'createdAt', 'updatedAt']) delete d[k];
  if (!partial || 'title' in d) { if (!String(d.title || '').trim()) throw new ProductError(400, 'Banner title is required.'); d.title = String(d.title).trim(); }
  if (!partial || 'image' in d) { if (!String(d.image || '').trim()) throw new ProductError(400, 'Banner image URL is required.'); d.image = String(d.image).trim(); }
  if ('link' in d && d.link && !/^(\/|https?:\/\/)/.test(String(d.link).trim())) throw new ProductError(400, 'Link must start with "/" or "https://".');
  for (const k of ['subtitle', 'titleAr', 'subtitleAr', 'buttonText', 'buttonTextAr', 'link', 'imageAlt', 'imageAltAr']) if (k in d) d[k] = String(d[k] ?? '').trim().slice(0, 200);
  if ('sortOrder' in d) d.sortOrder = Number(d.sortOrder) || 0;
  if (!partial || 'imageMode' in d) d.imageMode = d.imageMode === 'side' ? 'side' : 'background';
  return d;
}

export async function adminCreateBanner(data: any): Promise<string> { dropCfg();
  const ref = await getAdminDb().collection('banners').add({
    isActive: true, sortOrder: 0, ...cleanBanner(data, false), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  queueFill('banners', ref.id);
  return ref.id;
}

export async function adminUpdateBanner(id: string, data: any): Promise<void> { dropCfg();
  await getAdminDb().collection('banners').doc(id).update({ ...cleanBanner(data, true), updatedAt: FieldValue.serverTimestamp() });
  queueFill('banners', id);
}

export async function adminDeleteBanner(id: string): Promise<void> { dropCfg();
  await getAdminDb().collection('banners').doc(id).delete();
}


// ── RETURN REQUESTS ──────────────────────────────────────────
export async function adminGetReturnRequests(filters: { status?: string } = {}): Promise<ReturnRequest[]> {
  const list = toList<ReturnRequest>(await getAdminDb().collection('returnRequests').get());
  const t = (v: any) => (v ? new Date(v as any).getTime() || 0 : 0);
  return list.filter(r => !filters.status || r.status === filters.status).sort((a, b) => t(b.createdAt) - t(a.createdAt));
}

// ── BUNDLES ──────────────────────────────────────────────────
export async function adminGetBundles(activeOnly = false) {
  // Unconstrained read + in-memory sort/filter: orderBy/where on a field that is
  // missing on some docs would silently drop them (and needs a composite index).
  const read = async () => toList<any>(await getAdminDb().collection('bundles').get());
  const all = activeOnly ? await memo('bundles:all', 60_000, read) : await read();   // the shop shares one read per minute; admin screens always read fresh
  const ts = (v: any) => (v ? new Date(v).getTime() || 0 : 0);
  return all.filter(b => !activeOnly || b.isActive !== false).sort((x, y) => ts(y.createdAt) - ts(x.createdAt));
}

/** Public view: adds live availability (min over components) and free-shipping flag. */
/** A bundle part shown to shoppers: name, picture and price come from the LIVE product (the copy saved with the bundle is only a fallback if the product is gone). */
function liveBundleItem(c: any, p: any) {
  if (!p) return c;
  return { ...c, productName: p.name, name: p.name, productNameAr: p.nameAr || '', nameAr: p.nameAr || '', price: Number(p.price) || 0, image: p.images?.[0] || c.image || '', slug: p.slug || c.slug || '' };
}

export async function getStorefrontBundles() {
  const bundles = await adminGetBundles(true);
  const prods = new Map((await loadAllProducts(false)).map(p => [p.id, p as any]));   // parts come from the shared product list: no extra reads
  return bundles.map((b: any) => {
    const comps = (b.items || []) as any[];
    let available = comps.length ? Infinity : 0, allFree = comps.length > 0, valid = comps.length > 0;
    for (const c of comps) {
      const p = prods.get(c.productId);
      if (!p || p.isActive === false) { valid = false; continue; }
      available = Math.min(available, Math.floor(Number(p.stock || 0) / (Number(c.quantity) || 1)));
      if (!p.freeShipping) allFree = false;
    }
    return { ...b, items: comps.map(c => liveBundleItem(c, prods.get(c.productId))), available: valid && Number.isFinite(available) ? available : 0, freeShipping: allFree };
  });
}

/** One active bundle for its own page: its parts (name, picture, link) and how many can be sold, from the parts' stock. Null when missing or switched off. */
export async function getStorefrontBundle(id: string) {
  if (!id) return null;
  const db = getAdminDb();
  const b: any = toData<any>(await db.collection('bundles').doc(id).get());
  if (!b || b.isActive === false) return null;
  const comps = (b.items || []) as any[];
  const prods = new Map((await loadAllProducts(false)).map(p => [p.id, p as any]));
  let available = comps.length ? Infinity : 0, allFree = comps.length > 0, valid = comps.length > 0;
  const items = comps.map(c => {
    const p = prods.get(c.productId);
    if (!p || p.isActive === false) valid = false;
    else { available = Math.min(available, Math.floor(Number(p.stock || 0) / (Number(c.quantity) || 1))); if (!p.freeShipping) allFree = false; }
    return { ...liveBundleItem(c, p), slug: p?.slug || '' };
  });
  const cap = SHOPPER_QTY_CAP;   // shoppers never see the real number
  return { ...b, items, available: valid && Number.isFinite(available) ? Math.max(0, Math.min(available, cap)) : 0, freeShipping: allFree };
}

export async function adminGetBundleById(id: string) {
  return toData<any>(await getAdminDb().collection('bundles').doc(id).get());
}

/** Validate a bundle and rebuild its component snapshot from the live products (never trust the browser). */
async function normaliseBundle(data: any, partial: boolean) {
  const d: any = { ...data };
  for (const k of ['id', 'createdAt', 'updatedAt', 'available', 'freeShipping']) delete d[k];
  if (!partial || 'name' in d) {
    if (!String(d.name || '').trim()) throw new ProductError(400, 'Bundle name is required.');
    d.name = String(d.name).trim();
  }
  if (typeof d.nameAr === 'string') d.nameAr = d.nameAr.trim();
  if (!partial || 'bundlePrice' in d) {
    d.bundlePrice = Number(d.bundlePrice);
    if (!(d.bundlePrice > 0)) throw new ProductError(400, 'Bundle price must be greater than zero.');
  }
  if (d.comparePrice !== undefined && d.comparePrice !== null && d.comparePrice !== '') d.comparePrice = Number(d.comparePrice) || null;
  if (!partial || 'items' in d) {
    const raw: any[] = Array.isArray(d.items) ? d.items : [];
    if (!raw.length) throw new ProductError(400, 'Add at least one product to the bundle.');
    const db = getAdminDb();
    const merged = new Map<string, number>();
    for (const i of raw) {
      const q = Math.floor(Number(i.quantity));
      if (!i.productId || !(q >= 1)) throw new ProductError(400, 'Every bundle item needs a product and a quantity of at least 1.');
      merged.set(String(i.productId), (merged.get(String(i.productId)) || 0) + q);
    }
    const ids = [...merged.keys()];
    const snaps = await db.getAll(...ids.map(id => db.collection('products').doc(id)));
    d.items = snaps.map((sn, idx) => {
      if (!sn.exists) throw new ProductError(400, 'One of the selected products no longer exists.');
      const p: any = sn.data();
      return {
        productId: ids[idx], quantity: merged.get(ids[idx]),
        productName: p.name, name: p.name, productNameAr: p.nameAr || '', nameAr: p.nameAr || '',
        price: Number(p.price) || 0, image: p.images?.[0] || '',
      };
    });
  }
  if (!d.slug && d.name) d.slug = String(d.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return d;
}

export async function adminCreateBundle(data: any): Promise<string> {
  const clean = await normaliseBundle(data, false);
  const ref = await getAdminDb().collection('bundles').add({
    isActive: true, ...clean,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  dropMemo('bundles'); queueFill('bundles', ref.id);
  return ref.id;
}

export async function adminUpdateBundle(id: string, data: any): Promise<void> {
  const clean = await normaliseBundle(data, true);
  await getAdminDb().collection('bundles').doc(id).update({ ...clean, updatedAt: FieldValue.serverTimestamp() });
  dropMemo('bundles'); queueFill('bundles', id);
}

export async function adminDeleteBundle(id: string): Promise<void> {
  await getAdminDb().collection('bundles').doc(id).delete(); dropMemo('bundles');
}

// ── ALIASES & MISSING EXPORTS ─────────────────────────────────
// These are used by existing API routes and must stay exported.

export const adminGetAllOrders = adminGetOrders;

export async function adminGetOrderByNumber(orderNumber: string): Promise<Order | null> {
  const snap = await getAdminDb().collection('orders').where('orderNumber', '==', orderNumber).limit(1).get();
  if (snap.empty) return null;
  return toData<Order>(snap.docs[0]);
}

export async function adminUpdateOrder(id: string, data: Partial<Order>): Promise<void> {
  await getAdminDb().collection('orders').doc(id).update({ ...data, updatedAt: FieldValue.serverTimestamp() });
}

export async function adminUpdateUser(id: string, data: Partial<User>): Promise<void> {
  usersMemo = null;
  await getAdminDb().collection('users').doc(id).update({ ...data, updatedAt: FieldValue.serverTimestamp() });
}

export const adminGetAllUsers = (filters: Parameters<typeof adminGetUsers>[0] = {}) => adminGetUsers(filters);

export async function adminSearchProducts(query: string, limit = 10): Promise<Product[]> {
  const result = await adminGetProducts({ search: query, pageSize: limit, admin: true });
  return result.items;
}

/** Bundles whose name or short description matches the query (storefront: active bundles only). */
export async function searchBundles(query: string, limit = 6, includeInactive = false) {
  const q = query.trim();
  if (!q) return [];
  const all = await adminGetBundles(!includeInactive);
  return all
    .map((b: any) => ({ b, sc: matchScore({ name: b.name, nameAr: b.nameAr, short: b.description, shortAr: b.descriptionAr }, q) }))
    .filter(x => x.sc > 0).sort((a, c) => c.sc - a.sc).slice(0, limit).map(x => x.b);
}

// ── BANNERS (full CRUD) ───────────────────────────────────────

// ── COUPONS (full CRUD) ───────────────────────────────────────
export async function adminGetAllCoupons(): Promise<Coupon[]> {
  const list = toList<Coupon>(await getAdminDb().collection('coupons').get());
  const t = (v: any) => (v ? new Date(v as any).getTime() || 0 : 0);
  return list.sort((a, b) => t(b.createdAt) - t(a.createdAt));
}

async function normaliseCoupon(data: any, partial: boolean, selfId?: string) {
  const d: any = { ...data };
  for (const k of ['id', 'createdAt', 'updatedAt', 'usedCount']) delete d[k];
  if (!partial || 'code' in d) {
    d.code = String(d.code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{3,30}$/.test(d.code)) throw new ProductError(400, 'Coupon code must be 3-30 letters, numbers, "-" or "_".');
    const dup = await getAdminDb().collection('coupons').where('code', '==', d.code).limit(3).get();
    if (dup.docs.some(x => x.id !== selfId)) throw new ProductError(409, `The code "${d.code}" already exists.`);
  }
  if (!partial || 'type' in d) { if (!['percentage', 'fixed', 'free_shipping', 'buy_x_get_y'].includes(d.type)) throw new ProductError(400, 'Choose a coupon type.'); }
  const typeChanged = !partial || 'type' in d || 'value' in d || 'buyQty' in d || 'getQty' in d;
  let type = d.type;
  if (typeChanged && !type) type = ((await getAdminDb().collection('coupons').doc(String(selfId)).get()).data() as any)?.type;
  if (!typeChanged) { /* a plain on/off or limits edit: leave the discount rules alone */ }
  else if (type === 'free_shipping' || type === 'buy_x_get_y') d.value = 0;
  else if (!partial || 'value' in d) {
    d.value = Number(d.value);
    if (!(d.value > 0)) throw new ProductError(400, 'Discount value must be greater than zero.');
    if (d.type === 'percentage' && d.value > 100) throw new ProductError(400, 'A percentage discount cannot exceed 100.');
  }
  if (typeChanged && type === 'buy_x_get_y') {
    for (const k of ['buyQty', 'getQty']) { d[k] = Math.floor(Number(d[k])); if (!(d[k] >= 1) || d[k] > 100) throw new ProductError(400, 'Enter how many items to buy and how many come free (1 or more).'); }
  }
  for (const k of ['productIds', 'categoryIds']) if (k in d) d[k] = (Array.isArray(d[k]) ? d[k] : []).map((x: any) => String(x)).filter(Boolean).slice(0, 100);
  if ('showInAccount' in d) d.showInAccount = !!d.showInAccount;
  if ('segment' in d) { if (!d.segment) d.segment = 'all'; if (!['all', 'new', 'returning', 'vip', 'inactive'].includes(d.segment)) throw new ProductError(400, 'Choose who can use this coupon.'); }
  if ('startsAt' in d) {
    if (!d.startsAt) d.startsAt = null;
    else {
      const raw = String(d.startsAt);
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00+03:00`).toISOString() : raw;   // a plain date starts at midnight Kuwait time
      if (isNaN(new Date(iso).getTime())) throw new ProductError(400, 'Invalid start date.');
      d.startsAt = iso;
    }
    if (d.startsAt && d.expiresAt && new Date(d.startsAt) > new Date(d.expiresAt)) throw new ProductError(400, 'The start date must be before the expiry date.');
  }
  for (const k of ['minOrderAmount', 'maxDiscount', 'usageLimit', 'perUserLimit']) if (k in d) {
    if (d[k] === '' || d[k] === null || d[k] === undefined) { d[k] = k === 'minOrderAmount' ? 0 : null; continue; }
    d[k] = Number(d[k]);
    if (!(d[k] >= 0)) throw new ProductError(400, `${k} cannot be negative.`);
  }
  if ('expiresAt' in d) {
    if (!d.expiresAt) d.expiresAt = null;
    else {
      // a plain date means "valid through the end of that day" in Kuwait time (UTC+3)
      const raw = String(d.expiresAt);
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T20:59:59.999Z` : raw;
      if (isNaN(new Date(iso).getTime())) throw new ProductError(400, 'Invalid expiry date.');
      d.expiresAt = iso;
    }
  }
  if ('isActive' in d) d.isActive = !!d.isActive;
  return d;
}

export async function adminCreateCoupon(data: any): Promise<string> {
  const clean = await normaliseCoupon(data, false);
  const ref = await getAdminDb().collection('coupons').add({
    isActive: true, minOrderAmount: 0, ...clean, usedCount: 0, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function adminUpdateCoupon(id: string, data: any): Promise<void> {
  const clean = await normaliseCoupon(data, true, id);
  await getAdminDb().collection('coupons').doc(id).update({ ...clean, updatedAt: FieldValue.serverTimestamp() });
}

/** A coupon that customers already used keeps its usage record: it is switched off instead of deleted. */
export async function adminDeleteCoupon(id: string): Promise<{ archived?: true; message: string }> {
  const ref = getAdminDb().collection('coupons').doc(id);
  const snap = await ref.get();
  if (snap.exists && Number((snap.data() as any).usedCount || 0) > 0) {
    await ref.update({ isActive: false });
    return { archived: true, message: 'This coupon was already used in orders, so it was switched off instead of deleted.' };
  }
  await ref.delete();
  return { message: 'Coupon deleted.' };
}

// ── REVIEWS ───────────────────────────────────────────────────
export async function adminGetProductReviews(productId: string): Promise<Review[]> {
  const snap = await getAdminDb().collection('reviews')
    .where('productId', '==', productId).orderBy('createdAt', 'desc').get();
  return toList<Review>(snap);
}

export async function adminAddReview(data: Omit<Review, 'id' | 'createdAt'>): Promise<string> {
  const db  = getAdminDb();
  // one review per customer per product: a second one replaces the first (also stops the same person inflating the average)
  const ref = (data as any).userId ? db.collection('reviews').doc(`${data.productId}_${(data as any).userId}`) : db.collection('reviews').doc();
  await ref.set({ ...data, createdAt: FieldValue.serverTimestamp() });
  // Update product avg rating
  const allReviews = await db.collection('reviews').where('productId', '==', data.productId).get();
  const ratings    = allReviews.docs.map(d => (d.data().rating as number) || 0);
  const avg        = ratings.reduce((s, r) => s + r, 0) / ratings.length;
  await db.collection('products').doc(data.productId).update({
    avgRating: Math.round(avg * 10) / 10,
    totalReviews: ratings.length,
  });
  invalidateProductCache(false, { ids: [data.productId] });   // the shop list shows the new average
  return ref.id;
}

// ── RETURN REQUESTS (full CRUD) ───────────────────────────────
export const adminGetAllReturns = (filters: Parameters<typeof adminGetReturnRequests>[0] = {}) =>
  adminGetReturnRequests(filters);

export async function adminGetUserReturns(userId: string): Promise<ReturnRequest[]> {
  const snap = await getAdminDb().collection('returnRequests').where('userId', '==', userId).get();
  const t = (v: any) => (v ? new Date(v as any).getTime() || 0 : 0);
  return toList<ReturnRequest>(snap).sort((a, b) => t(b.createdAt) - t(a.createdAt));
}

export async function adminCreateReturnRequest(data: Omit<ReturnRequest, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const ref = await getAdminDb().collection('returnRequests').add({
    ...data, status: 'pending',
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function adminUpdateReturnStatus(id: string, status: string, note?: string): Promise<void> {
  await getAdminDb().collection('returnRequests').doc(id).update({
    status, note: note || '', updatedAt: FieldValue.serverTimestamp(),
  });
}

/** Most common brands among active products (for the home page brand strip). */
export async function getTopBrands(limit = 12): Promise<string[]> {
  const all = await loadAllProducts(false);
  const counts = new Map<string, number>();
  all.forEach(d => {
    const x = d as any;
    const b = String(x.brand || '').trim();
    if (b && x.isActive !== false) counts.set(b, (counts.get(b) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([b]) => b);
}
