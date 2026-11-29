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
