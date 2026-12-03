'use client';
import { MAX_QTY_PER_ITEM } from '@/lib/limits';
import { Plus } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { toCartItem } from '@/lib/cart-item';
import { QtyStepper } from '@/components/cart/QtyStepper';
import { playSound } from '@/lib/sounds';
import { useLanguage } from '@/contexts/LanguageContext';

/** Small add-to-cart for compact product tiles: a round "+" that turns into  - 1 +  once the item is in the cart. Never navigates (tiles are links). */
export function QuickAdd({ product, className = '' }: { product: any; className?: string }) {
  const { isArabic } = useLanguage();
  const line = useCartStore(s => s.items.find(i => i.productId === product.id && !i.variantId));
  const addItem = useCartStore(s => s.addItem); const updateQuantity = useCartStore(s => s.updateQuantity);
  if (!(Number(product.stock) > 0)) return null;
  if (line) return (
    <span className={`rounded-xl bg-white/90 backdrop-blur shadow-md p-0.5 ${className}`}>
      <QtyStepper size="sm" stop qty={line.quantity} max={Math.min(line.stock || product.stock, MAX_QTY_PER_ITEM)} onChange={q => { playSound(q > line.quantity ? 'add' : 'remove'); updateQuantity(product.id, q); }} />
    </span>);
  return (
    <button type="button" aria-label={isArabic ? 'أضف للسلة' : 'Add to cart'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); addItem(toCartItem(product)); playSound('add'); }}
      className={`w-9 h-9 rounded-full bg-brand-600 text-white shadow-md flex items-center justify-center active:scale-90 transition hover:bg-brand-700 ${className}`}><Plus className="w-5 h-5" /></button>);
}
