import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizePopup, popupMatches } from '../src/lib/popups';
import { buildPopupDraft, matchProducts } from '../src/lib/popup-ai';

const products = [
  { id: 'm1', name: 'Samsung Galaxy A15 Mobile Phone', categoryId: 'c-mob', categoryName: 'Mobile Phones', slug: 'galaxy-a15', stock: 5, totalSold: 9 },
  { id: 'm2', name: 'iPhone 13 Mobile', categoryId: 'c-mob', categoryName: 'Mobile Phones', slug: 'iphone-13', stock: 3, totalSold: 20 },
  { id: 'c1', name: 'Fast Phone Charger 25W', categoryId: 'c-acc', categoryName: 'Accessories', slug: 'charger-25w', stock: 40, totalSold: 50 },
  { id: 'c2', name: 'Phone Charger Cable', categoryId: 'c-acc', categoryName: 'Accessories', slug: 'cable', stock: 0, totalSold: 99 },
  { id: 'd1', name: 'Hand Drill 500W', categoryId: 'c-tools', categoryName: 'Tools', slug: 'drill', stock: 4, totalSold: 3 },
];

test('popup: admin words -> every time the main page opens', () => {
  const { popup } = buildPopupDraft({ title: 'Welcome', pages: ['home'], frequency: 'always', trigger: 'delay', delaySeconds: 0 }, products);
  assert.deepEqual(popup.pages, ['home']); assert.equal(popup.frequency, 'always'); assert.equal(popup.delaySeconds, 0);
  assert.ok(popupMatches(popup, { page: 'home', auth: 'guest' })); assert.ok(!popupMatches(popup, { page: 'cart', auth: 'guest' }));
});
test('popup: cart page every visit', () => {
  const { popup } = buildPopupDraft({ title: 'Check your items', pages: ['cart'], frequency: 'always', trigger: 'delay', delaySeconds: 1 }, products);
  assert.ok(popupMatches(popup, { page: 'cart', auth: 'customer' })); assert.ok(!popupMatches(popup, { page: 'home', auth: 'customer' }));
});
test('popup: phone pages show an in-stock charger (never the sold-out cable), only on matching products', () => {
  const { popup, notes } = buildPopupDraft({ title: 'Need a charger?', targetQuery: 'mobile phones', featuredQuery: 'phone charger' }, products);
  assert.deepEqual(popup.categoryIds, ['c-mob']); assert.equal(popup.featuredProductId, 'c1'); assert.deepEqual(popup.pages, ['product']);
  assert.ok(notes.some(n => /Add to cart/.test(n)));
  assert.ok(popupMatches(popup, { page: 'product', auth: 'guest', productId: 'm1', categoryId: 'c-mob' }));
  assert.ok(!popupMatches(popup, { page: 'product', auth: 'guest', productId: 'd1', categoryId: 'c-tools' }));
  assert.ok(!popupMatches(popup, { page: 'home', auth: 'guest' }));
});
test('popup: unknown product words fall back safely and bad values are cleaned', () => {
  const { popup, notes } = buildPopupDraft({ title: 'x', targetQuery: 'zzzz qqqq', pages: ['evil'], frequency: 'sometimes', delaySeconds: 9999 }, products);
  assert.deepEqual(popup.productIds, []); assert.equal(popup.frequency, 'once'); assert.equal(popup.delaySeconds, 120);
  assert.ok(notes.some(n => /No product matched/.test(n)));
  assert.throws(() => sanitizePopup({ title: '' }));
  assert.equal(matchProducts('drill', products)[0].id, 'd1');
});
test('popup: audience rule still applies', () => {
  assert.ok(!popupMatches({ pages: [], audience: 'guests' }, { page: 'home', auth: 'customer' }));
  assert.ok(popupMatches({ pages: [], audience: 'customers' }, { page: 'shop', auth: 'customer' }));
});
