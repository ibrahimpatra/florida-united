/** Browser-safe (no server imports): used by the storefront popup manager and by the tests. */
/** Does this popup belong on this page for this visitor? (the frequency rule is checked separately in the browser). Pure, so it is tested. */
export function popupMatches(p: { pages?: string[]; productIds?: string[]; categoryIds?: string[]; audience?: string }, ctx: { page: string; auth: 'guest' | 'customer'; productId?: string; categoryId?: string }): boolean {
  const pages = p.pages || [];
  const targeted = !!(p.productIds?.length || p.categoryIds?.length);
  // a popup aimed at certain products only ever shows on their product pages
  if (targeted) {
    if (ctx.page !== 'product' || (pages.length && !pages.includes('product'))) return false;
    if (!((ctx.productId && p.productIds?.includes(ctx.productId)) || (ctx.categoryId && p.categoryIds?.includes(ctx.categoryId)))) return false;
  } else if (pages.length && !pages.includes(ctx.page)) return false;
  return p.audience === 'everyone' || (p.audience === 'guests' && ctx.auth === 'guest') || (p.audience === 'customers' && ctx.auth === 'customer');
}

