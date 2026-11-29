/**
 * Counts Firestore document reads per API route, so "why is the usage so high?" has an answer.
 * Patches the Firestore client once (reads are what Firebase bills for). A route that reads a lot logs one line:
 *   [reads] GET /api/xyz used 120 database reads
 * Each server keeps a small batch in memory and adds it to ONE shared document per day (readMeter/YYYY-MM-DD) at most once a minute, so the
 * Admin > Read meter page shows the total across ALL servers by reading a single document.
 */
import { Query, DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore';
import { reqStore } from './request-context';

interface Row { calls: number; reads: number; max: number }
const g = globalThis as any;
export const meter: { since: number; total: number; other: number; routes: Map<string, Row> } = (g.__fkMeter ??= { since: Date.now(), total: 0, other: 0, routes: new Map() });

export function countReads(n: number) {
  if (!(n > 0)) return;
  meter.total += n; batch.total += n;
  const s = reqStore.getStore() as any;
  if (s) s.reads = (s.reads || 0) + n; else { meter.other += n; batch.other += n; }   // no request around it: a page render or a background job
}

// ── shared (all servers) totals ──
const FLUSH_MS = 60_000;
const batch: { total: number; other: number; routes: Map<string, { calls: number; reads: number }> } = (g.__fkMeterBatch ??= { total: 0, other: 0, routes: new Map() });
let lastFlush = 0; let flushing = false;
const dayKey = (t = Date.now()) => new Date(t + 3 * 3600_000).toISOString().slice(0, 10);   // Kuwait day
export const meterDay = dayKey;
const safeKey = (route: string) => route.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 100) || 'x';

/** Adds this server's batch to today's shared document. Failures keep the batch for the next try. Never throws. */
export async function flushMeter(force = false): Promise<void> {
  if (flushing) return;
  if (!force && Date.now() - lastFlush < FLUSH_MS) return;
  if (!batch.total && !batch.other && !batch.routes.size) return;
  flushing = true; lastFlush = Date.now();
  const snap = { total: batch.total, other: batch.other, routes: new Map(batch.routes) };
  batch.total = 0; batch.other = 0; batch.routes.clear();
  try {
    const { getAdminDb } = await import('./firebase-admin');
    const { FieldValue } = await import('firebase-admin/firestore');
    const routes: Record<string, any> = {};
    for (const [name, r] of snap.routes) routes[safeKey(name)] = { name, calls: FieldValue.increment(r.calls), reads: FieldValue.increment(r.reads) };
    await getAdminDb().collection('readMeter').doc(dayKey()).set({ day: dayKey(), total: FieldValue.increment(snap.total), other: FieldValue.increment(snap.other), routes }, { merge: true });
  } catch {
    batch.total += snap.total; batch.other += snap.other;   // try again next minute
    for (const [k, r] of snap.routes) { const c = batch.routes.get(k) || { calls: 0, reads: 0 }; c.calls += r.calls; c.reads += r.reads; batch.routes.set(k, c); }
  } finally { flushing = false; }
}

export function recordRoute(key: string, reads: number) {
  const r = meter.routes.get(key) || { calls: 0, reads: 0, max: 0 };
  r.calls++; r.reads += reads; r.max = Math.max(r.max, reads);
  meter.routes.set(key, r);
  const b = batch.routes.get(key) || { calls: 0, reads: 0 }; b.calls++; b.reads += reads; batch.routes.set(key, b);
  if (reads >= 40) console.log(`[reads] ${key} used ${reads} database reads`);
  if (!process.env.NODE_TEST_CONTEXT && Date.now() - lastFlush >= FLUSH_MS) {
    import('./bg').then(m => m.keepAlive(flushMeter())).catch(() => {});   // finishes after the response (waitUntil on Vercel)
  }
}

export function resetMeter() { meter.since = Date.now(); meter.total = 0; meter.other = 0; meter.routes.clear(); batch.total = 0; batch.other = 0; batch.routes.clear(); }

if (!g.__fkMeterPatched) {
  g.__fkMeterPatched = true;
  const wrap = (proto: any, name: string, count: (args: any[], out: any) => number) => {
    const orig = proto?.[name]; if (typeof orig !== 'function') return;
    proto[name] = async function (...args: any[]) { const out = await orig.apply(this, args); try { countReads(count(args, out)); } catch { /* never break a read */ } return out; };
  };
  const snapReads = (out: any) => (out && typeof out.size === 'number' ? Math.max(1, out.size) : 1);
  const refs = (args: any[]) => args.filter(a => a && typeof a.path === 'string').length;
  try {
    wrap(Query.prototype, 'get', (_a, out) => snapReads(out));
    wrap(DocumentReference.prototype, 'get', () => 1);
    wrap(Firestore.prototype, 'getAll', a => refs(a));
    wrap(Transaction.prototype, 'get', (a, out) => (a[0] && typeof a[0].path === 'string' && !('docs' in (out || {})) ? 1 : snapReads(out)));
    wrap(Transaction.prototype, 'getAll', a => refs(a));
  } catch { /* the meter is optional */ }
}
