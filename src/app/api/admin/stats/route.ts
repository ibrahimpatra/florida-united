import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getDashboardStatsCached } from '@/lib/stats-server';

export const dynamic = 'force-dynamic';


async function __GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== 'admin')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    // remembered for 10 minutes per server (stats-server.ts); the Refresh button sends ?fresh=1
    return NextResponse.json(await getDashboardStatsCached(new URL(req.url).searchParams.get('fresh') === '1'));
  } catch (err) {
    console.error('[GET /api/admin/stats]', err);
    return NextResponse.json({ error: 'Failed to load stats' }, { status: 500 });
  }
}

export const GET = withLog('GET', '/api/admin/stats', __GET);
