import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isAdminRole } from '@/lib/api-error';
import { limited } from '@/lib/rate-limit';
import { draftPopup } from '@/lib/popup-ai';
import { getCachedProducts } from '@/lib/firestore-admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** POST { text } -> { popup, notes }: a DRAFT for the admin to review. Nothing is saved here. Uses the shared product list, so no database reads. */
async function __POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!isAdminRole(session)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (limited('popup-ai:' + session!.user.id, 20, 60_000)) return NextResponse.json({ error: 'Too many requests, wait a minute.' }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  try { return NextResponse.json(await draftPopup(String(b?.text || ''), (await getCachedProducts()) as any[])); }
  catch (e: any) { return NextResponse.json({ error: e?.message || 'Could not draft the popup.' }, { status: 400 }); }
}
export const POST = withLog('POST', '/api/admin/popups/ai', __POST);
