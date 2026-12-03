/** Most units of ONE item a customer can order at a time. Bigger orders go through "Contact for bulk order" (WhatsApp). Enforced in the cart, on the product page and again on the server. */
export const MAX_QTY_PER_ITEM = 10;
export const capQty = (q: number, stock?: number) => !Number.isFinite(q) ? 0 : Math.max(0, Math.min(Math.floor(q), MAX_QTY_PER_ITEM, stock === undefined ? MAX_QTY_PER_ITEM : Math.max(0, stock)));
