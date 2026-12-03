import { withLog } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isAdminRole, denyUnlessSuper } from '@/lib/api-error';
import { getAdminDb } from '@/lib/firebase-admin';
import { listJobsPage, jobCounts, jobsPaused, setJobsPaused, pauseJobs, resumeJobs, runNow, runQueued, retryJob, queueAllMissing, runJob } from '@/lib/jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function guard() {
  const s = await getServerSession(authOptions);
  if (!isAdminRole(s)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return denyUnlessSuper(s);
}
/** GET ?status=all|queued|running|paused|done|failed &after=<cursor> &counts=1: one page of 20, plus the totals when asked (first load and after an action). */
async function __GET(req: NextRequest) {
  const no = await guard(); if (no) return no;
  const sp = req.nextUrl.searchParams;
  const page = await listJobsPage({ status: sp.get('status') || 'all', after: sp.get('after') || undefined, limit: 20 });
  const withCounts = sp.get('counts') === '1';
  const counts = withCounts ? await jobCounts() : undefined;
  return NextResponse.json({ ...page, ...(counts ? { counts, queued: counts.queued } : {}), paused: withCounts ? await jobsPaused() : undefined });
}
/** POST { action: 'run' | 'retry' | 'run-now' | 'pause' | 'resume' | 'pause-all' | 'resume-all' | 'queue-missing', id? } */
async function __POST(req: NextRequest) {
  const no = await guard(); if (no) return no;
  const b = await req.json().catch(() => ({}));
  const id = b.id ? String(b.id) : undefined;
  if (b.action === 'retry' && id) { await retryJob(id); await runJob(id); return NextResponse.json({ success: true }); }
  if (b.action === 'run-now' && id) return NextResponse.json({ success: true, job: await runNow(id) });
  if (b.action === 'pause') return NextResponse.json({ changed: await pauseJobs(id) });
  if (b.action === 'resume') return NextResponse.json({ changed: await resumeJobs(id) });
  if (b.action === 'pause-all') { await setJobsPaused(true); return NextResponse.json({ paused: true }); }
  if (b.action === 'resume-all') { await setJobsPaused(false); return NextResponse.json({ paused: false }); }
  if (b.action === 'queue-missing') return NextResponse.json({ queued: await queueAllMissing() });
  return NextResponse.json(await runQueued());
}
export const GET = withLog('GET', '/api/admin/jobs', __GET);
export const POST = withLog('POST', '/api/admin/jobs', __POST);
