'use client';
import { MAX_QTY_PER_ITEM } from '@/lib/limits';
import { Plus, ShoppingCart } from 'lucide-react';
import { useCartStore } from '@/store/cartStore';
import { toCartItem } from '@/lib/cart-item';
import { QtyStepper } from '@/components/cart/QtyStepper';
import { playSound } from '@/lib/sounds';
import { useLanguage } from '@/contexts/LanguageContext';

/** Small add-to-cart for compact product tiles: a round "+" that turns into  - 1 +  once the item is in the cart. Never navigates (tiles are links). */
export function QuickAdd({ product, className = '', bar = false }: { product: any; className?: string; bar?: boolean }) {
  const { t, isArabic } = useLanguage();
  const line = useCartStore(s => s.items.find(i => i.productId === product.id && !i.variantId));
  const addItem = useCartStore(s => s.addItem); const updateQuantity = useCartStore(s => s.updateQuantity);
  if (!(Number(product.stock) > 0)) return bar ? <span className={`flex h-8 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-400 ${className}`}>{t('c1_card.oos')}</span> : null;
  if (line && bar) return (
    <span className={`lg flex items-center justify-center rounded-full p-0.5 ${className}`}>
      <QtyStepper size="sm" stop qty={line.quantity} max={Math.min(line.stock || product.stock, MAX_QTY_PER_ITEM)} onChange={q => { playSound(q > line.quantity ? 'add' : 'remove'); updateQuantity(product.id, q); }} />
    </span>);
  if (line) return (
    <span className={`lg rounded-2xl p-0.5 ${className}`}>
      <QtyStepper size="sm" stop qty={line.quantity} max={Math.min(line.stock || product.stock, MAX_QTY_PER_ITEM)} onChange={q => { playSound(q > line.quantity ? 'add' : 'remove'); updateQuantity(product.id, q); }} />
    </span>);
  if (bar) return (
    <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); addItem(toCartItem(product)); playSound('add'); }}
      className={`lg-brand flex h-8 w-full items-center justify-center gap-1.5 rounded-full text-xs font-bold active:scale-[0.97] ${className}`}><ShoppingCart className="h-3.5 w-3.5" />{t('c1_card.addCart')}</button>);
  return (
    <button type="button" aria-label={isArabic ? 'أضف للسلة' : 'Add to cart'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); addItem(toCartItem(product)); playSound('add'); }}
      className={`lg-btn on w-9 h-9 rounded-full flex items-center justify-center ${className}`}><Plus className="w-5 h-5" /></button>);
}
