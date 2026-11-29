import { reportIssue } from '@/lib/issues';
import { withLog } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';

import { NextRequest, NextResponse } from 'next/server';
import { popupEvent } from '@/lib/popups';

export const dynamic = 'force-dynamic';

/** Anonymous view/click counter for the admin's numbers. Best effort: errors are swallowed. */
async function __POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (limited(`popup:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ ok: true });   // counted nothing, cost nothing
  const { type } = await req.json().catch(() => ({}));
  if (type === 'view' || type === 'click') { try { await popupEvent(params.id, type); } catch (e) { reportIssue('popup event', e); } }
  return NextResponse.json({ ok: true });
}
export const POST = withLog('POST', '/api/popups/[id]/event', __POST);
