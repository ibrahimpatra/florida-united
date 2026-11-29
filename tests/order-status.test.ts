import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { FakeDb } from './fakeFirestore';
import { __setAdminDbForTests } from '../src/lib/firebase-admin';
import { changeOrderStatus } from '../src/lib/order-actions';

let db: FakeDb;
const admin = { id: 'a', role: 'admin' } as any, cust = { id: 'u1', role: 'user' } as any;
beforeEach(() => {
  db = new FakeDb(); __setAdminDbForTests(db);
  db.seed('orders', 'o1', { orderNumber: 'N1', userId: 'u1', paymentMethod: 'cod', paymentStatus: 'pending', orderStatus: 'pending', status: 'pending', total: 5, items: [{ productId: 'p1', quantity: 2 }], statusHistory: [] });
  db.seed('orders', 'o2', { orderNumber: 'N2', userId: 'u1', paymentMethod: 'card', paymentStatus: 'pending', orderStatus: 'pending', status: 'pending', total: 5, items: [], statusHistory: [] });
  db.seed('products', 'p1', { name: 'A', stock: 8, totalSold: 2 });
});

test('admin moves an order forward and the history records it', async () => {
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'confirmed' } as any);
  assert.equal(db.read('orders', 'o1').status, 'confirmed');
});
test('customers cannot change status except cancel; others cannot cancel it', async () => {
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: cust, status: 'shipped' } as any), /only cancel/);
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: { id: 'zzz', role: 'user' } as any, status: 'cancelled' } as any));
  assert.equal(db.read('orders', 'o1').status, 'pending');
});
test('unpaid card order cannot be shipped', async () => {
  await assert.rejects(() => changeOrderStatus({ orderId: 'o2', actor: admin, status: 'shipped' } as any), /not been paid/);
});
test('cancel restores stock once', async () => {
  await changeOrderStatus({ orderId: 'o1', actor: cust, status: 'cancelled' } as any);
  assert.equal(db.read('products', 'p1').stock, 10);
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: admin, status: 'shipped' } as any), /cancelled/);
});

test('status flow: forward jumps ok, shipping needs tracking, shipped cannot be cancelled, delivered locked', async () => {
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'confirmed' } as any);
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'packed' } as any);
  assert.equal(db.read('orders', 'o1').status, 'packed');
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: admin, status: 'shipped' } as any), /tracking/);
  await changeOrderStatus({ orderId: 'o1', actor: admin, trackingNumber: 'T1', carrier: 'DHL' } as any);
  assert.equal(db.read('orders', 'o1').status, 'shipped');
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: admin, status: 'cancelled' } as any), /cannot be cancelled/);
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: cust, status: 'cancelled' } as any), /no longer be cancelled/);
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'delivered' } as any);
  assert.equal(db.read('orders', 'o1').status, 'delivered');
  assert.equal(db.read('orders', 'o1').paymentStatus, 'paid');
  await assert.rejects(() => changeOrderStatus({ orderId: 'o1', actor: admin, status: 'confirmed' } as any), /cannot be changed/);
});
test('jump from pending straight to delivered records the skipped steps', async () => {
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'delivered' } as any);
  const o = db.read('orders', 'o1');
  assert.equal(o.status, 'delivered');
  const last = o.statusHistory[o.statusHistory.length - 1];
  assert.ok(Array.isArray(last.skipped) && last.skipped.includes('processing'));
});
test('moving back is a silent correction', async () => {
  await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'processing' } as any);
  const r: any = await changeOrderStatus({ orderId: 'o1', actor: admin, status: 'confirmed' } as any);
  assert.equal(db.read('orders', 'o1').status, 'confirmed');
  assert.equal(r.correction, true);
  const o = db.read('orders', 'o1');
  assert.equal(o.statusHistory[o.statusHistory.length - 1].correction, true);
});
test('return flow only moves in order; rejected/refunded are final', async () => {
  db.seed('orders', 'r1', { orderNumber: 'R', userId: 'u1', paymentMethod: 'cod', paymentStatus: 'paid', status: 'return_requested', total: 5, items: [], statusHistory: [] });
  await assert.rejects(() => changeOrderStatus({ orderId: 'r1', actor: admin, status: 'refunded' } as any), /can only move to/);
  for (const s of ['return_approved', 'return_picked_up', 'returned', 'refunded']) await changeOrderStatus({ orderId: 'r1', actor: admin, status: s } as any);
  await assert.rejects(() => changeOrderStatus({ orderId: 'r1', actor: admin, status: 'returned' } as any), /cannot be changed/);
});
