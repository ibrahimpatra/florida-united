import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capQty, MAX_QTY_PER_ITEM } from '../src/lib/limits';
import { mergeCart, cleanCart } from '../src/lib/cart-sync';

test('quantity limit: never above 10 or above stock, never negative', () => {
  assert.equal(MAX_QTY_PER_ITEM, 10);
  assert.equal(capQty(25, 99), 10); assert.equal(capQty(5, 3), 3); assert.equal(capQty(-4, 8), 0); assert.equal(capQty(7), 7); assert.equal(capQty(Infinity as any, 50), 0);
});
test('cart store: adding, stepping and syncing all stop at 10', async () => {
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const { useCartStore } = await import('../src/store/cartStore');
  const st = useCartStore.getState(); st.clearCart();
  const item: any = { id: 'a', productId: 'a', name: 'A', slug: 'a', price: 1, image: '', sku: 'x', stock: 50, isReturnable: true };
  st.addItem({ ...item, quantity: 8 }); st.addItem({ ...item, quantity: 8 });
  assert.equal(useCartStore.getState().items[0].quantity, 10);
  useCartStore.getState().updateQuantity('a', 40); assert.equal(useCartStore.getState().items[0].quantity, 10);
  assert.equal(cleanCart([{ ...item, quantity: 500 }])[0].quantity, 10);
  assert.equal(mergeCart([{ ...item, quantity: 9 }], [{ ...item, quantity: 10 }])[0].quantity, 10);
});
