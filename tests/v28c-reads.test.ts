import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { FakeDb } from './fakeFirestore';
import { __setAdminDbForTests } from '../src/lib/firebase-admin';
import { loyaltyView, releaseDue, pendingFor } from '../src/lib/loyalty';
import { limited, __resetRateLimit } from '../src/lib/rate-limit';
import { findUserByEmail } from '../src/lib/user-lookup';
import { recordIssue, listIssues } from '../src/lib/issues';
import { adminGetOrders, dropOrderMemo, adminGetUsers, dropUsersMemo } from '../src/lib/firestore-admin';
import { recordRoute, flushMeter, resetMeter, meterDay } from '../src/lib/read-meter';
import { dropMemo } from '../src/lib/memo';

let db: any;
beforeEach(() => { db = new FakeDb(); __setAdminDbForTests(db); process.env.LOG_LEVEL = 'silent'; dropOrderMemo(); dropUsersMemo(); dropMemo(''); resetMeter(); __resetRateLimit(); });

const past = new Date(Date.now() - 86400000).toISOString();
const future = new Date(Date.now() + 5 * 86400000).toISOString();

test('loyalty: only orders that hold points are read, due points are released once, history is not needed', async () => {
  db.seed('users', 'u1', { loyaltyJoined: true, loyaltyPoints: 10, totalSpent: 50 });
  for (let i = 0; i < 60; i++) db.seed('orders', `old${i}`, { userId: 'u1', status: 'delivered', loyaltyEarned: 5 });          // old orders, already credited
  db.seed('orders', 'due', { userId: 'u1', orderNumber: 'AAA-1111', status: 'delivered', loyaltyPending: 7, loyaltyReleaseAt: past });
  db.seed('orders', 'wait', { userId: 'u1', orderNumber: 'AAA-2222', status: 'delivered', loyaltyPending: 3, loyaltyReleaseAt: future });
  db.seed('orders', 'held', { userId: 'u1', orderNumber: 'AAA-3333', status: 'return_requested', loyaltyPending: 4, loyaltyReleaseAt: past });
  const first = await loyaltyView('u1');                       // first use migrates the old orders once
  assert.equal(first.points, 17); assert.equal(first.pending.total, 7); assert.equal(first.pending.rows.length, 2);
  assert.ok(first.pending.rows.find(r => r.orderNumber === 'AAA-3333')!.onHold);
  assert.equal(db.read('users', 'u1').loyaltyOpenMig, true);
  assert.equal(db.read('orders', 'due').loyaltyOpen, false);
  db.readCount = 0;
  const second = await loyaltyView('u1');                       // afterwards: user doc + the 2 open orders, never the 60 old ones
  assert.equal(second.points, 17);
  assert.ok(db.readCount <= 4, `expected a handful of reads, got ${db.readCount}`);
  assert.equal(await releaseDue('u1'), 0);                      // nothing credited twice
  assert.equal((await pendingFor('u1')).total, 7);
});

test('loyalty: non-members get nothing and cost one read', async () => {
  db.seed('users', 'u2', {}); db.seed('orders', 'o', { userId: 'u2', status: 'delivered', loyaltyPending: 5, loyaltyReleaseAt: past });
  db.readCount = 0; const v = await loyaltyView('u2');
  assert.equal(v.joined, false); assert.equal(v.points, 0); assert.equal(db.readCount, 1);
});

test('rate limiter: allows the budget, then refuses until the window ends', () => {
  for (let i = 0; i < 3; i++) assert.equal(limited('k', 3, 60_000), false);
  assert.equal(limited('k', 3, 60_000), true);
  assert.equal(limited('other', 3, 60_000), false);
});

test('email lookup ignores capital letters but still finds old mixed-case accounts', async () => {
  db.seed('users', 'a', { email: 'ali@x.com' }); db.seed('users', 'b', { email: 'Sara@X.com' });
  assert.equal((await findUserByEmail(db, 'Ali@X.com'))!.id, 'a');
  assert.equal((await findUserByEmail(db, 'Sara@X.com'))!.id, 'b');   // saved with capitals before this fix
  assert.equal(await findUserByEmail(db, 'nobody@x.com'), null);
});

test('issues: a repeat is one write with a counter, a flood of browser messages is capped', async () => {
  const a = { route: '/api/x', method: 'GET', status: 500, message: 'boom' };
  await recordIssue(a); assert.equal((await listIssues()).length, 1);
  for (let i = 0; i < 80; i++) await recordIssue({ route: 'browser:/p', method: 'JS', status: 0, message: `m${i}` });
  assert.ok((await listIssues(500)).length <= 41);
});

test('admin orders: after-cursor continues without paying for skipped orders; counts are remembered', async () => {
  for (let i = 0; i < 50; i++) db.seed('orders', `o${String(i).padStart(2, '0')}`, { orderNumber: `ZZZ-${1000 + i}`, status: 'pending', createdAt: new Date(2026, 0, 1, 0, i).toISOString() });
  const p1 = await adminGetOrders({ page: 1, pageSize: 10 });
  assert.equal(p1.items.length, 10); assert.equal(p1.total, 50);
  const last = (p1.items[9] as any).createdAt;
  db.readCount = 0;
  const p2 = await adminGetOrders({ page: 2, pageSize: 10, after: last });
  assert.equal(p2.items.length, 10);
  assert.ok(db.readCount <= 10, `page 2 read ${db.readCount} (offset would read 20)`);
  assert.equal((p2.items[0] as any).orderNumber, 'ZZZ-1039');
  // search: one bounded pass, then remembered
  db.readCount = 0; await adminGetOrders({ search: 'zzz-10' }); const first = db.readCount;
  await adminGetOrders({ search: 'zzz-101' }); await adminGetOrders({ search: 'zzz-102' });
  assert.equal(db.readCount, first, 'typing more letters must not read again');
});

test('customers list is read once, then remembered until refresh', async () => {
  for (let i = 0; i < 30; i++) db.seed('users', `u${i}`, { email: `u${i}@x.com`, role: 'customer', password: 'secret' });
  db.readCount = 0; const a = await adminGetUsers({ page: 1 }); const n1 = db.readCount;
  const b = await adminGetUsers({ page: 2 }); await adminGetUsers({ search: 'u1' });
  assert.equal(db.readCount, n1); assert.equal(a.total, 30); assert.equal(b.items.length, 10);
  assert.ok(!JSON.stringify(a).includes('secret'));
  await adminGetUsers({ page: 1, fresh: true }); assert.ok(db.readCount > n1);
});

test('read meter: servers add their counts to one shared daily document', async () => {
  recordRoute('GET /api/a', 12); recordRoute('GET /api/a', 8); recordRoute('GET /api/b', 3);
  await flushMeter(true);
  const d = db.read('readMeter', meterDay());
  assert.equal(d.routes['GET_api_a'].calls, 2); assert.equal(d.routes['GET_api_a'].reads, 20); assert.equal(d.routes['GET_api_b'].name, 'GET /api/b');
  recordRoute('GET /api/a', 5); await flushMeter(true);     // a second server / minute adds on top
  assert.equal(db.read('readMeter', meterDay()).routes['GET_api_a'].reads, 25);
});

import { adminGetProductBySlug, getProductByIdCached, getCachedProducts, invalidateProductCache } from '../src/lib/firestore-admin';

test('product lookups by address come from the shared list: no query per page, a brand-new product is still found', async () => {
  for (let i = 0; i < 20; i++) db.seed('products', `p${i}`, { name: `Item ${i}`, slug: `item-${i}`, sku: `S${i}`, price: 1, stock: 5, isActive: true });
  invalidateProductCache(true);
  await getCachedProducts();
  db.readCount = 0;
  assert.equal((await adminGetProductBySlug('item-7'))!.id, 'p7');
  assert.equal((await getProductByIdCached('p3'))!.slug, 'item-3');
  assert.equal(db.readCount, 0, 'known products cost no reads');
  assert.equal(await adminGetProductBySlug('does-not-exist'), null);
  db.seed('products', 'pNew', { name: 'Fresh', slug: 'fresh', sku: 'F', price: 2, stock: 1, isActive: true });
  invalidateProductCache(false, { ids: ['pNew'] });          // created a moment ago (maybe on another server)
  assert.equal((await adminGetProductBySlug('fresh'))!.id, 'pNew');
});

test('change log keeps hundreds of entries and stays small; job changes are announced once per run', async () => {
  for (let i = 0; i < 5; i++) db.seed('products', `p${i}`, { name: `Item ${i}`, slug: `i${i}`, sku: `S${i}`, price: 1, stock: 5, isActive: true });
  invalidateProductCache(true); await getCachedProducts();
  for (let i = 0; i < 320; i++) invalidateProductCache(false, { ids: [`p${i % 5}`] });
  await new Promise(r => setTimeout(r, 300));
  const m = db.read('config', 'catalog');
  assert.ok(m.v >= 300, 'markers were written'); assert.ok(m.log.length <= 300, `log has ${m.log.length}`); assert.ok(m.log.length >= 250, 'long history kept so servers rarely reload everything');
});
