import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { loadLoyaltySettings, history, loyaltyView, joinLoyalty } from '@/lib/loyalty';
import { tierFor } from '@/lib/loyalty-core';

export const dynamic = 'force-dynamic';

/** Signed-in customer: settings, balance, tier and recent history. Guests get { enabled } only. */
async function __GET(req: NextRequest) {
  const s = await loadLoyaltySettings();
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ enabled: s.enabled, settings: s.enabled ? s : undefined });
  const uid = session.user.id;
  const v = await loyaltyView(uid);   // one user read + only the orders that hold points; releases points whose return window has ended
  if (!v.joined) return NextResponse.json({ enabled: s.enabled, settings: s, joined: false, points: 0, valueKwd: 0, tier: null, next: null, history: [], pending: { total: 0, rows: [] } }, { headers: { 'Cache-Control': 'no-store' } });
  const tier = tierFor(s, v.lifetimeSpent);
  const next = s.tiers.find(t => t.minSpent > v.lifetimeSpent) || null;
  // the points history is only needed on the loyalty page (?history=1), not on every checkout
  const wantHistory = s.enabled && new URL(req.url).searchParams.get('history') === '1';
  return NextResponse.json({ enabled: s.enabled, settings: s, points: v.points, valueKwd: Math.round(v.points * s.pointValueKwd * 1000) / 1000, tier, next, joined: true, pending: v.pending, history: wantHistory ? await history(uid, 30) : [] }, { headers: { 'Cache-Control': 'no-store' } });
}
export const GET = withLog('GET', '/api/loyalty', __GET);

/** The customer taps Join on the loyalty page: only then do they become a member. */
async function __POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (!(await loadLoyaltySettings()).enabled) return NextResponse.json({ error: 'The rewards programme is not running right now.' }, { status: 400 });
  await joinLoyalty(session.user.id);
  return NextResponse.json({ success: true });
}
export const POST = withLog('POST', '/api/loyalty', __POST);
