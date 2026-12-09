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

/** Floating bottom bar for phones: Home, Shop, Cart, Saved, Account. A clear glass lens glides to the tab you are on. */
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
  const idx = Math.max(0, tabs.findIndex(x => x.on));
  const anyOn = tabs.some(x => x.on);
  const d = dir === 'rtl' ? -1 : 1;
  return (
    <nav dir={dir} aria-label="Main" className="md:hidden fixed inset-x-3 z-40 no-print" style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
      <div className="mx-auto max-w-md rounded-full lg-bar p-1.5">
        <ul className="relative grid grid-cols-5">
          {anyOn && <span aria-hidden className="lens top-0 h-full w-1/5 start-0" style={{ transform: `translateX(${idx * d * 100}%) scale(1.06)` }} />}
          {tabs.map(({ href, label, Icon, on, badge }) => (
            <li key={href} className="relative z-10">
              <Link href={href} aria-current={on ? 'page' : undefined}
                className={`relative flex h-[3.1rem] flex-col items-center justify-center gap-0.5 rounded-full transition-colors duration-200 active:scale-90 ${on ? 'text-white' : 'text-white/65'}`}>
                <Icon className="h-[1.2rem] w-[1.2rem] shrink-0" strokeWidth={on ? 2.4 : 2} />
                <span className="max-w-full truncate px-0.5 text-[10px] font-semibold leading-none">{label}</span>
                {!!badge && badge > 0 && (
                  <span className="absolute end-3 top-1 flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-extrabold text-brand-950 shadow">{badge > 9 ? '9+' : badge}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
