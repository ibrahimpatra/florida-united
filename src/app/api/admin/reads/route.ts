import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { denyUnlessSuper } from '@/lib/api-error';
import { resetMeter, flushMeter, meterDay } from '@/lib/read-meter';

export const dynamic = 'force-dynamic';

/**
 * Super admin only. Database reads across ALL servers for one day (default today), per route, busiest first.
 * Costs ONE document read: every server adds its counts to readMeter/<day> once a minute (read-meter.ts).
 */
async function __GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const deny = await denyUnlessSuper(session); if (deny) return deny;
  await flushMeter(true);   // include what this server has counted so far
  const asked = new URL(req.url).searchParams.get('day') || '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : meterDay();
  const { getAdminDb } = await import('@/lib/firebase-admin');
  const d: any = (await getAdminDb().collection('readMeter').doc(day).get()).data() || {};
  const routes = Object.values(d.routes || {}).map((r: any) => ({ route: String(r.name || ''), calls: Number(r.calls) || 0, reads: Number(r.reads) || 0, avg: Math.round(((Number(r.reads) || 0) / Math.max(1, Number(r.calls) || 0)) * 10) / 10 }))
    .sort((a: any, b: any) => b.reads - a.reads).slice(0, 80);
  return NextResponse.json({ day, today: meterDay(), total: Number(d.total) || 0, other: Number(d.other) || 0, routes }, { headers: { 'Cache-Control': 'no-store' } });
}
async function __DELETE() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'admin') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const deny = await denyUnlessSuper(session); if (deny) return deny;
  resetMeter();
  const { getAdminDb } = await import('@/lib/firebase-admin'); await getAdminDb().collection('readMeter').doc(meterDay()).delete();
  return NextResponse.json({ success: true });
}
export const GET = withLog('GET', '/api/admin/reads', __GET);
export const DELETE = withLog('DELETE', '/api/admin/reads', __DELETE);
