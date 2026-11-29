/**
 * Server problems saved for Admin > Issues, so an admin can read them without opening Vercel logs.
 * This is the only place that works for login and register failures, because nobody is signed in as admin then.
 * Same problem repeated = one row with a counter. Writes are throttled and can never break a request.
 */
import { getAdminDb } from './firebase-admin';
import { keepAlive } from './bg';

export const ISSUE_RETENTION_DAYS = 30;

export interface Issue { id: string; route: string; method: string; status: number; message: string; user: string; count: number; firstAt: string; lastAt: string }
const recent = new Map<string, number>();
let browserWindowAt = 0, browserNew = 0;
const idOf = (route: string, message: string) => Buffer.from(`${route}|${message}`.slice(0, 300)).toString('base64url').slice(0, 90);

/** Records a technical problem from anywhere (catch blocks, background jobs, webhooks). Fire and forget: it finishes after the response via waitUntil and never throws. */
export function reportIssue(scope: string, err: any, extra: { status?: number; method?: string; user?: string; note?: string } = {}) {
  const msg = String(err?.message || err || 'Unknown error');
  return keepAlive(recordIssue({ route: scope, method: extra.method || 'APP', status: extra.status ?? 500, message: extra.note ? `${extra.note}: ${msg}` : msg, user: extra.user }));
}

export async function recordIssue(i: { route: string; method: string; status: number; message: string; user?: string }) {
  try {
    const message = i.message.replace(/\s+/g, ' ').slice(0, 400);
    const id = idOf(i.route, message);
    const now = Date.now();
    if ((recent.get(id) || 0) > now - 60_000) return;          // at most once a minute per distinct problem per server instance
    recent.set(id, now); if (recent.size > 500) recent.clear();
    const { FieldValue } = await import('firebase-admin/firestore');
    const ref = getAdminDb().collection('errorLog').doc(id);
    if (i.route.startsWith('browser:')) {   // anyone can send these: a flood of different messages must not fill the database
      if (now - browserWindowAt > 10 * 60_000) { browserWindowAt = now; browserNew = 0; }
      if (++browserNew > 40) return;
    }
    const iso = new Date().toISOString();
    // update first: a repeated problem costs one write and no read; only a new problem falls through to create the row
    try { await ref.update({ count: FieldValue.increment(1), lastAt: iso, status: i.status, user: i.user || '' }); }
    catch (e: any) {
      if (!(e?.code === 5 || /NOT_FOUND|No document|not found/i.test(String(e?.message)))) throw e;
      await ref.set({ route: i.route, method: i.method, status: i.status, message, user: i.user || '', count: 1, firstAt: iso, lastAt: iso });
    }
  } catch { /* logging must never fail the request */ }
}

let lastPurge = 0;
export async function listIssues(limit = 200): Promise<Issue[]> {
  // newest first and capped: opening the page reads at most `limit` rows, however many problems were ever logged
  const snap = await getAdminDb().collection('errorLog').orderBy('lastAt', 'desc').limit(limit).get();
  const all = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) } as Issue));
  // 30-day retention: old rows are deleted when the list is opened, at most once an hour per server (no extra cron needed)
  const cutoff = new Date(Date.now() - ISSUE_RETENTION_DAYS * 86400_000).toISOString();
  if (Date.now() - lastPurge > 3600_000) {
    lastPurge = Date.now();
    try {
      const old = await getAdminDb().collection('errorLog').where('lastAt', '<', cutoff).limit(400).get();
      if (!old.empty) { const b = getAdminDb().batch(); old.docs.forEach(d => b.delete(d.ref)); await b.commit(); }
    } catch { /* try again next time */ }
  }
  return all.filter(i => (i.lastAt || '') >= cutoff);
}
export async function clearIssues(id?: string) {
  const col = getAdminDb().collection('errorLog');
  if (id) { await col.doc(id).delete(); return; }
  // in chunks of 400 (one batch holds at most 500 changes)
  for (let guard = 0; guard < 50; guard++) {
    const snap = await col.limit(400).get(); if (snap.empty) break;
    const b = getAdminDb().batch(); snap.docs.forEach(d => b.delete(d.ref)); await b.commit();
  }
}
