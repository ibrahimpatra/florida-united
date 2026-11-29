import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { cleanCart, mergeCart } from '@/lib/cart-sync';
import { limited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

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
    if (JSON.stringify(merged) !== JSON.stringify(cleanCart(cur.cart))) await ref.set({ cart: merged, cartAt: Date.now() }, { merge: true });
    return NextResponse.json({ items: merged }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const items = cleanCart(body?.items);
  await ref.set({ cart: items, cartAt: Date.now() }, { merge: true });
  return NextResponse.json({ ok: true, count: items.length });
}
export const PUT = withLog('PUT', '/api/account/cart', __PUT);
