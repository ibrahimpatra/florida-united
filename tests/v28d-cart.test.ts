import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanCart, mergeCart, CART_MAX } from '../src/lib/cart-sync';

const line = (productId: string, quantity: number, extra: any = {}) => ({ productId, quantity, name: 'N', price: 1.5, slug: 's', image: '', sku: 'k', stock: 10, isReturnable: true, ...extra });

test('cart sync: junk, sold-out lines and huge carts are cleaned', () => {
  assert.deepEqual(cleanCart('x'), []);
  const c = cleanCart([line('a', 2), line('b', 0), line('c', 1, { unavailable: true }), { quantity: 3 }, line('d', 1, { variantId: 'v' })]);
  assert.deepEqual(c.map(i => i.productId), ['a', 'd']);
  assert.equal(cleanCart(Array.from({ length: 80 }, (_, i) => line('p' + i, 1))).length, CART_MAX);
  assert.ok(!('comparePrice' in cleanCart([line('a', 1)])[0]));
});
test('cart sync: merging keeps both carts, larger quantity wins, capped by stock', () => {
  const m = mergeCart([line('a', 2), line('b', 1)], [line('a', 4), line('c', 1), line('b', 50, { stock: 3 })]);
  const q = Object.fromEntries(m.map(i => [i.productId, i.quantity]));
  assert.deepEqual(q, { a: 4, b: 3, c: 1 });
  assert.equal(mergeCart(undefined, undefined).length, 0);
});
test('cart sync: the same product with different variants stays as two lines', () => {
  assert.equal(mergeCart([line('a', 1, { variantId: 'x' })], [line('a', 1, { variantId: 'y' })]).length, 2);
});

import { FakeDb } from './fakeFirestore';
import { __setAdminDbForTests } from '../src/lib/firebase-admin';
import { loadPairCounts, __resetRecommendCache } from '../src/lib/recommend';
test('recommendations: pairs are read from orders once, then from one stored document', async () => {
  const db = new FakeDb(); __setAdminDbForTests(db); __resetRecommendCache();
  for (let i = 0; i < 30; i++) db.seed('orders', 'o' + i, { status: 'delivered', createdAt: '2026-01-' + String(i + 1).padStart(2, '0'), items: [{ productId: 'a' }, { productId: 'b' }] });
  const p1 = await loadPairCounts(); assert.equal(p1.get('a')?.get('b'), 30);
  assert.ok(db.read('statsCache', 'pairs')?.pairs);
  __resetRecommendCache(); (db as any).readCount = 0;      // a different server starts cold
  const p2 = await loadPairCounts(); assert.equal(p2.get('a')?.get('b'), 30);
  assert.equal((db as any).readCount, 1);
});
