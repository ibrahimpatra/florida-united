'use client';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Home, LayoutGrid, ShoppingBag, Heart, User } from 'lucide-react';
import Link from '@/components/ui/LocLink';
import { useCartStore } from '@/store/cartStore';
import { useWishlistStore } from '@/store/wishlistStore';
import { useLanguage } from '@/contexts/LanguageContext';

/** Pages where a bottom bar would only get in the way (focused flows and the admin area). */
const HIDE = ['/admin', '/checkout', '/auth', '/order-success'];
/** Product pages show their own bottom bar (price + Add to cart) instead of the tabs */
const OWN_BAR = ['/shop/products'];

/** Plain bottom tab bar for phones: Home, Shop, Cart, Saved, Account. The tab you are on is coloured. */
export function MobileNav() {
  const raw = usePathname() || '/';
  const path = raw.replace(/^\/ar(?=\/|$)/, '') || '/';
  const { t, dir } = useLanguage();
  const { data: session } = useSession();
  const cart = useCartStore(s => s.items.reduce((n, i) => (i.unavailable ? n : n + i.quantity), 0));
  const saved = useWishlistStore(s => s.items.length);
  const hidden = HIDE.some(h => path === h || path.startsWith(h + '/'));
  const ownBar = OWN_BAR.some(h => path.startsWith(h + '/'));

  useEffect(() => {
    document.body.classList.toggle('has-bottom-nav', !hidden);
    return () => document.body.classList.remove('has-bottom-nav');
  }, [hidden]);
  if (hidden || ownBar) return null;

  const tabs = [
    { href: '/', label: t('bnav.home'), Icon: Home, on: path === '/' },
    { href: '/shop', label: t('bnav.shop'), Icon: LayoutGrid, on: path.startsWith('/shop') || path.startsWith('/search') || path.startsWith('/p/') },
    { href: '/cart', label: t('bnav.cart'), Icon: ShoppingBag, on: path.startsWith('/cart'), badge: cart },
    { href: '/account/wishlist', label: t('bnav.saved'), Icon: Heart, on: path.startsWith('/account/wishlist'), badge: saved },
    { href: session ? '/account' : '/auth/login', label: t('bnav.account'), Icon: User, on: (path.startsWith('/account') && !path.startsWith('/account/wishlist')) || path.startsWith('/auth') },
  ];
  return (
    <nav dir={dir} aria-label="Main" className="md:hidden fixed inset-x-0 bottom-0 z-40 no-print lg-bar" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {tabs.map(({ href, label, Icon, on, badge }) => (
          <li key={href}>
            <Link href={href} aria-current={on ? 'page' : undefined}
              className={`relative flex h-14 flex-col items-center justify-center gap-0.5 transition-colors ${on ? 'text-white' : 'text-white/75'}`}>
              <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${on ? 'bg-accent-500 text-brand-950' : ''}`}><Icon className="h-[1.25rem] w-[1.25rem] shrink-0" strokeWidth={on ? 2.4 : 1.9} /></span>
              <span className={`max-w-full truncate px-0.5 text-[10px] leading-none ${on ? 'font-extrabold' : 'font-semibold'}`}>{label}</span>
              {!!badge && badge > 0 && (
                <span className="absolute end-[22%] top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-white px-1 text-[10px] font-extrabold text-brand-900 ring-2 ring-brand-800">{badge > 9 ? '9+' : badge}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
