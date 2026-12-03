import type { CartItem } from '@/store/cartStore';
/** The ONE place that turns a shop product into a cart line (used by cards, suggestions, popups, wishlist). Variants and bundles build their own. */
export function toCartItem(p: any): Omit<CartItem, 'quantity'> {
  return { id: p.id, productId: p.id, categoryId: p.categoryId, name: p.name, nameAr: p.nameAr, slug: p.slug, price: p.price, comparePrice: p.comparePrice, image: p.images?.[0] || '', sku: p.sku, stock: p.stock, isReturnable: p.isReturnable, freeShipping: p.freeShipping };
}
