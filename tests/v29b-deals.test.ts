import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceUnderDeal, applyFlashDeals, bestDealFor, dealRuleText, dealRuleError, nextRuleHint, type DealLike } from '../src/lib/pricing';

const live = { startAt: '2020-01-01', endAt: '2099-01-01', isActive: true, scope: 'all' as const };
const bxgy: DealLike = { id: 'b', type: 'bxgy', buyQty: 2, getQty: 1, ...live };
const tier3: DealLike = { id: 't3', type: 'tier', minQty: 3, discountValue: 10, ...live };
const tier6: DealLike = { id: 't6', type: 'tier', minQty: 6, discountValue: 20, ...live };
const line = (q: number, price = 2): any => ({ productId: 'p', name: 'P', sku: 's', price, quantity: q, total: price * q, freeShipping: false, isReturnable: true });

test('buy 2 get 1 free: every third unit is free', () => {
  assert.equal(priceUnderDeal(bxgy, 2, 2).saving, 0);
  assert.equal(priceUnderDeal(bxgy, 2, 3).total, 4);
  assert.equal(priceUnderDeal(bxgy, 2, 6).total, 8);
  assert.equal(priceUnderDeal(bxgy, 2, 5).total, 8);   // 5 units: one free
});
test('quantity tier: below the minimum nothing, at or above the discount applies to every unit', () => {
  assert.equal(priceUnderDeal(tier3, 10, 2).saving, 0);
  assert.equal(priceUnderDeal(tier3, 10, 3).total, 27);
  assert.equal(priceUnderDeal(tier3, 10, 4).price, 9);
});
test('several tiers: the customer automatically gets the best one', () => {
  const r2 = applyFlashDeals([line(4, 10)], [tier3, tier6]); assert.equal(r2.lines[0].dealId, 't3'); assert.equal(r2.totalSaving, 4);
  const r6 = applyFlashDeals([line(6, 10)], [tier3, tier6]); assert.equal(r6.lines[0].dealId, 't6'); assert.equal(r6.totalSaving, 12);
});
test('limits still apply to the new rules (cap per order, expired, off)', () => {
  const capped = { ...tier3, maxQtyPerOrder: 3 };
  assert.equal(priceUnderDeal(capped, 10, 5).total, 27 + 20);
  assert.equal(applyFlashDeals([line(3, 10)], [{ ...tier3, endAt: '2020-02-01' }]).totalSaving, 0);
  assert.equal(applyFlashDeals([line(3, 10)], [{ ...tier3, isActive: false }]).totalSaving, 0);
});
test('cards show a badge for quantity rules, text is right in both languages, admin input is validated', () => {
  const hit = bestDealFor([bxgy], 'p', undefined, 5); assert.ok(hit && hit.price === 5);
  assert.equal(dealRuleText(bxgy), 'Buy 2 get 1 free'); assert.equal(dealRuleText(tier3), 'Buy 3+, get 10% off');
  assert.match(dealRuleText(tier3, true), /3/);
  assert.ok(dealRuleError({ type: 'bxgy', buyQty: 0, getQty: 1 })); assert.ok(dealRuleError({ type: 'tier', minQty: 1, discountValue: 10 }));
  assert.ok(dealRuleError({ type: 'tier', minQty: 3, discountValue: 150 })); assert.equal(dealRuleError({ type: 'bxgy', buyQty: 2, getQty: 1 }), null);
  assert.equal(dealRuleError({ type: 'bogo' }), null);
});
test('cart nudge: tells how many more units unlock a rule, only when close', () => {
  assert.equal(nextRuleHint([tier3], { productId: 'p', price: 2, quantity: 2 })?.need, 1);
  assert.equal(nextRuleHint([tier3], { productId: 'p', price: 2, quantity: 3 }), null);
  assert.equal(nextRuleHint([bxgy], { productId: 'p', price: 2, quantity: 2 })?.need, 1);
  assert.equal(nextRuleHint([tier6], { productId: 'p', price: 2, quantity: 1 }), null);   // 5 away: too far to nudge
});
