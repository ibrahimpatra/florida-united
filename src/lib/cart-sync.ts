/** Cart kept on the account (users/{id}.cart): the lines only, at most 50, so a customer finds the same basket on every device. */
export const CART_MAX = 50;

const num = (v: any, d = 0) => Number.isFinite(Number(v)) ? Number(v) : d;
const str = (v: any, n = 300) => typeof v === 'string' ? v.slice(0, n) : undefined;

/** Keep only well-formed lines with the fields the cart needs; drops sold-out lines and junk. */
export function cleanCart(list: any): any[] {
  if (!Array.isArray(list)) return [];
  const out: any[] = [];
  for (const i of list) {
    const productId = str(i?.productId, 80); const quantity = Math.floor(num(i?.quantity));
    if (!productId || quantity < 1 || i?.unavailable) continue;
    out.push({
      id: str(i.id, 120) || productId, productId, name: str(i.name) || '', nameAr: str(i.nameAr), slug: str(i.slug, 200) || '',
      price: num(i.price), comparePrice: i.comparePrice == null ? undefined : num(i.comparePrice), image: str(i.image, 600) || '',
      quantity: Math.min(quantity, 10), sku: str(i.sku, 80) || '', variantId: str(i.variantId, 80), variantName: str(i.variantName), variantNameAr: str(i.variantNameAr),
      stock: Math.max(0, Math.floor(num(i.stock, 10))), isReturnable: i.isReturnable !== false, freeShipping: i.freeShipping ? true : undefined, categoryId: str(i.categoryId, 80),
    });
    if (out.length >= CART_MAX) break;
  }
  return JSON.parse(JSON.stringify(out)); // no undefined values for Firestore
}

/** Union of the saved cart and the browser's cart: one line per product+variant, the larger quantity wins (capped by stock). The browser's copy of a line is the newer one. */
export function mergeCart(saved: any, local: any): any[] {
  const map = new Map<string, any>();
  for (const i of cleanCart(saved)) map.set(i.productId + '|' + (i.variantId || ''), i);
  for (const i of cleanCart(local)) {
    const k = i.productId + '|' + (i.variantId || ''); const o = map.get(k);
    map.set(k, o ? { ...i, quantity: Math.min(Math.max(o.quantity, i.quantity), Math.max(1, Math.min(i.stock || 10, 10))) } : i);
  }
  return [...map.values()].slice(0, CART_MAX);
}
