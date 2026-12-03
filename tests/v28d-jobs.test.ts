import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { FakeDb } from './fakeFirestore';
import { __setAdminDbForTests } from '../src/lib/firebase-admin';
import { dropCfg } from '../src/lib/memo';
import { listJobsPage, jobCounts, pauseJobs, resumeJobs, setJobsPaused, jobsPaused, runJob, runNow, runQueued } from '../src/lib/jobs';

let db: FakeDb;
const job = (i: number, status = 'queued') => ({ type: 'seo', status, productId: 'gone' + i, productName: 'P' + i, attempts: 0, createdAt: 'x', updatedAt: new Date(2026, 0, 1, 0, 0, i).toISOString() });
beforeEach(() => { db = new FakeDb(); __setAdminDbForTests(db); dropCfg(); });

test('jobs list: pages of the requested size with a cursor, newest first, nothing repeated or lost', async () => {
  for (let i = 0; i < 45; i++) db.seed('jobs', 'j' + String(i).padStart(2, '0'), job(i, i % 2 ? 'done' : 'queued'));
  const seen: string[] = []; let after: string | undefined; let pages = 0;
  do { const p = await listJobsPage({ after, limit: 20 }); seen.push(...p.jobs.map(j => j.id)); after = p.next || undefined; pages++; } while (after);
  assert.equal(pages, 3); assert.equal(new Set(seen).size, 45); assert.equal(seen[0], 'j44');
  const f = await listJobsPage({ status: 'done', limit: 10 }); assert.equal(f.jobs.length, 10); assert.ok(f.jobs.every(j => j.status === 'done')); assert.ok(f.next);
  const f2 = await listJobsPage({ status: 'done', after: f.next!, limit: 20 }); assert.equal(f2.jobs.length, 12); assert.equal(f2.next, null);
  assert.deepEqual(await jobCounts(), { queued: 23, running: 0, paused: 0, done: 22, failed: 0 });
});
test('pause and resume one job or all waiting ones', async () => {
  db.seed('jobs', 'a', job(1)); db.seed('jobs', 'b', job(2)); db.seed('jobs', 'c', job(3, 'done'));
  assert.equal(await pauseJobs('a'), 1); assert.equal(db.read('jobs', 'a').status, 'paused');
  assert.equal(await pauseJobs('c'), 0);          // only waiting jobs can be paused
  assert.equal(await pauseJobs(), 1); assert.equal(db.read('jobs', 'b').status, 'paused');
  assert.equal(await resumeJobs(), 2); assert.equal(db.read('jobs', 'a').status, 'queued');
});
test('a paused job is not started by the runner, "run now" starts it anyway', async () => {
  db.seed('jobs', 'a', job(1, 'paused'));
  await runJob('a'); assert.equal(db.read('jobs', 'a').status, 'paused');
  assert.equal((await runQueued()).ran, 0);
  await runNow('a'); assert.equal(db.read('jobs', 'a').status, 'failed');   // ran: the product it points at does not exist
});
test('global pause: nothing starts by itself, run now still works, resume restores', async () => {
  db.seed('jobs', 'a', job(1)); db.seed('jobs', 'b', job(2));
  await setJobsPaused(true); assert.equal(await jobsPaused(), true);
  assert.equal((await runQueued()).paused, true);
  await runJob('a'); assert.equal(db.read('jobs', 'a').status, 'queued');
  await runNow('b'); assert.equal(db.read('jobs', 'b').status, 'failed');
  await setJobsPaused(false); assert.equal(await jobsPaused(), false);
  assert.equal((await runQueued()).ran, 1);
});
