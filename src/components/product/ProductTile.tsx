'use client';
import Link from '@/components/ui/LocLink';
import { Heart, Package, Star } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWishlistStore } from '@/store/wishlistStore';
import { useDeals } from '@/lib/useDeals';
import { bestDealFor, dealKeepsPrice, dealRuleText } from '@/lib/pricing';
import { formatPrice, calculateDiscount } from '@/lib/utils';
import { QuickAdd } from './QuickAdd';

/**
 * Compact product tile for dense layouts (home rails, category showcases): picture, name, price and a glass "+" in about half the
 * height of a full card. Same deal pricing as ProductCard, same cart behaviour (QuickAdd turns into - 1 + once added).
 */
export function ProductTile({ product, className = '', note }: { product: any; className?: string; note?: string }) {
  const { t, L, isArabic } = useLanguage();
  const deals = useDeals();
  const { isInWishlist, toggleItem } = useWishlistStore();
  const wl = isInWishlist(product.id);
  const hit = bestDealFor(deals, product.id, product.categoryId, product.price);
  const dealPrice = hit && !dealKeepsPrice(hit.deal) ? hit.price : null;
  const was = dealPrice != null ? product.price : product.comparePrice || 0;
  const now = dealPrice ?? product.price;
  const off = was > now ? calculateDiscount(was, now) : 0;
  const oos = Number(product.stock) <= 0;
  return (
    <article className={`group relative flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white transition hover:-translate-y-0.5 hover:shadow-hover ${className}`}>
      <Link href={`/shop/products/${product.slug}`} className="flex flex-1 flex-col">
        <div className="relative aspect-square overflow-hidden bg-gray-50">
          {product.images?.[0]
            ? <img src={product.images[0]} alt={L(product, 'name')} loading="lazy" className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${oos ? 'opacity-50' : ''}`} />
            : <div className="flex h-full w-full items-center justify-center"><Package className="h-9 w-9 text-gray-300" /></div>}
          {off > 0 && <span className="absolute start-1.5 top-1.5 rounded-full bg-gradient-to-r from-red-600 to-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow">{isArabic ? `${off}%-` : `-${off}%`}</span>}
          {!off && product.isNewArrival && <span className="absolute start-1.5 top-1.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">{t('c1_card.new')}</span>}
          <button type="button" aria-label={wl ? t('c1_card.wlRemove') : t('c1_card.wlAdd')}
            onClick={e => { e.preventDefault(); e.stopPropagation(); const added = toggleItem(product.id); toast.success(added ? t('c1_card.wlAdded') : t('c1_card.wlRemoved')); }}
            className={`lg-btn absolute end-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full ${wl ? 'on' : ''}`}><Heart className="h-3.5 w-3.5" fill={wl ? 'currentColor' : 'none'} /></button>
          {note && <span className="lg absolute bottom-1.5 start-1.5 max-w-[90%] truncate rounded-full px-2 py-0.5 text-[10px] font-semibold text-gray-800">{note}</span>}
        </div>
        <div className="flex flex-1 flex-col px-2 pb-2 pt-1.5">
          <h3 className="line-clamp-2 min-h-[2.1rem] text-[12.5px] font-semibold leading-[1.05rem] text-gray-900 group-hover:text-brand-700">{L(product, 'name')}</h3>
          {product.totalReviews > 0 && (
            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-gray-400"><Star className="h-3 w-3 fill-yellow-400 text-yellow-400" /><b className="text-gray-600">{Number(product.avgRating || 0).toFixed(1)}</b>({product.totalReviews})</div>
          )}
          <div className="mt-auto flex flex-wrap items-baseline gap-x-1.5 pt-1">
            <span className="text-[15px] font-extrabold leading-none text-gray-900">{formatPrice(now)}</span>
            {off > 0 && <span className="text-[11px] leading-none text-gray-400 line-through">{formatPrice(was)}</span>}
            {hit && dealKeepsPrice(hit.deal) && <span className="text-[10px] font-bold text-red-600">{dealRuleText(hit.deal, isArabic)}</span>}
          </div>
        </div>
      </Link>
      <div className="px-2 pb-2"><QuickAdd bar product={product} /></div>
    </article>
  );
}
