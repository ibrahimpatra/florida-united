import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { cleanCart, mergeCart } from '@/lib/cart-sync';
import { limited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/** GET ?since=<time>: the saved cart when it changed after `since` (another device edited it), otherwise {unchanged:true}. One read of the user document. */
async function __GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (limited('cartget:' + session.user.id, 30, 60_000)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const since = Number(req.nextUrl.searchParams.get('since')) || 0;
  const u: any = (await getAdminDb().collection('users').doc(session.user.id).get()).data() || {};
  const at = Number(u.cartAt) || 0;
  if (!at || at <= since) return NextResponse.json({ unchanged: true, at }, { headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ items: cleanCart(u.cart), at }, { headers: { 'Cache-Control': 'no-store' } });
}

/** PUT { items, mode }: mode "merge" (first sync after login) combines the saved cart with the browser's and returns the result;
 *  mode "replace" (every later change) stores the browser's cart as it is, so removed items stay removed. One read for merge, one write, none when unchanged. */
async function __PUT(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (limited('cart:' + session.user.id, 60, 60_000)) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const ref = getAdminDb().collection('users').doc(session.user.id);
  if (body?.mode === 'merge') {
    const cur: any = (await ref.get()).data() || {};
    const merged = mergeCart(cur.cart, body?.items);
    let at = Number(cur.cartAt) || 0;
    if (JSON.stringify(merged) !== JSON.stringify(cleanCart(cur.cart))) { at = Date.now(); await ref.set({ cart: merged, cartAt: at }, { merge: true }); }
    return NextResponse.json({ items: merged, at }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const items = cleanCart(body?.items);
  const at = Date.now();
  await ref.set({ cart: items, cartAt: at }, { merge: true });
  return NextResponse.json({ ok: true, count: items.length, at });
}
export const GET = withLog('GET', '/api/account/cart', __GET);
export const PUT = withLog('PUT', '/api/account/cart', __PUT);
