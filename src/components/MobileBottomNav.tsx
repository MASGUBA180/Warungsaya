import {Home, ShoppingBag, ShoppingBasket, Truck, User} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useRef, useState} from 'react';
import type {StoreSection} from '../types/store';

export type MobileNavItemId = 'beranda' | 'katalog' | 'keranjang' | 'lacak' | 'akun';

interface MobileBottomNavProps {
  activeSection: StoreSection;
  activeOverlay?: 'cart' | 'tracker' | 'account' | null;
  cartCount: number;
  hasCustomer: boolean;
  onSelectSection: (section: StoreSection) => void;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenAccount: () => void;
}

export function MobileBottomNav({
  activeSection,
  activeOverlay = null,
  cartCount,
  hasCustomer,
  onSelectSection,
  onOpenCart,
  onOpenTracker,
  onOpenAccount,
}: MobileBottomNavProps) {
  const prevCartCountRef = useRef(cartCount);
  const [cartPulseKey, setCartPulseKey] = useState(0);
  const [isCartPulsing, setIsCartPulsing] = useState(false);
  const [rippleKey, setRippleKey] = useState<Record<MobileNavItemId, number>>({
    beranda: 0,
    katalog: 0,
    keranjang: 0,
    lacak: 0,
    akun: 0,
  });

  useEffect(() => {
    const prev = prevCartCountRef.current;
    prevCartCountRef.current = cartCount;
    if (cartCount > prev) {
      setCartPulseKey((k) => k + 1);
      setIsCartPulsing(true);
      const timer = window.setTimeout(() => setIsCartPulsing(false), 600);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [cartCount]);

  const activeNavId: MobileNavItemId | null =
    activeOverlay === 'cart'
      ? 'keranjang'
      : activeOverlay === 'tracker'
        ? 'lacak'
        : activeOverlay === 'account'
          ? 'akun'
          : activeSection === 'beranda'
            ? 'beranda'
            : activeSection === 'katalog'
              ? 'katalog'
              : null;

  const triggerRipple = (id: MobileNavItemId) => {
    setRippleKey((prev) => ({...prev, [id]: prev[id] + 1}));
  };

  const navItems: {
    id: MobileNavItemId;
    label: string;
    Icon: typeof Home;
    onClick: () => void;
    ariaLabel?: string;
    isCurrent?: boolean;
    badgeCount?: number;
  }[] = [
    {
      id: 'beranda',
      label: 'Beranda',
      Icon: Home,
      isCurrent: activeNavId === 'beranda',
      onClick: () => {
        triggerRipple('beranda');
        onSelectSection('beranda');
      },
    },
    {
      id: 'katalog',
      label: 'Katalog',
      Icon: ShoppingBasket,
      isCurrent: activeNavId === 'katalog',
      onClick: () => {
        triggerRipple('katalog');
        onSelectSection('katalog');
      },
    },
    {
      id: 'keranjang',
      label: 'Keranjang',
      Icon: ShoppingBag,
      isCurrent: activeNavId === 'keranjang',
      badgeCount: cartCount,
      ariaLabel: `Buka keranjang belanja${cartCount > 0 ? `, ${cartCount} barang` : ''}`,
      onClick: () => {
        triggerRipple('keranjang');
        onOpenCart();
      },
    },
    {
      id: 'lacak',
      label: 'Lacak',
      Icon: Truck,
      isCurrent: activeNavId === 'lacak',
      onClick: () => {
        triggerRipple('lacak');
        onOpenTracker();
      },
    },
    {
      id: 'akun',
      label: hasCustomer ? 'Akun Saya' : 'Akun',
      Icon: User,
      isCurrent: activeNavId === 'akun',
      onClick: () => {
        triggerRipple('akun');
        onOpenAccount();
      },
    },
  ];

  return (
    <nav
      aria-label="Navigasi cepat bawah"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[60px] bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-t border-zinc-200 dark:border-zinc-800 px-1 flex items-center justify-around print:hidden"
    >
      {navItems.map(({id, label, Icon, onClick, ariaLabel, isCurrent, badgeCount}) => {
        const isActive = activeNavId === id;
        const isCartItem = id === 'keranjang';
        const showPulseRing = rippleKey[id] > 0 || (isCartItem && isCartPulsing);
        const ringKey = isCartItem ? `${rippleKey[id]}-${cartPulseKey}` : `${rippleKey[id]}`;

        return (
          <motion.button
            key={id}
            type="button"
            whileTap={{scale: 0.92}}
            transition={{duration: 0.12}}
            onClick={onClick}
            aria-label={ariaLabel}
            aria-current={isCurrent ? 'page' : undefined}
            className={`group flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] transition-colors cursor-pointer select-none ${
              isActive
                ? 'text-[#14532D] dark:text-white font-semibold'
                : 'text-zinc-600 dark:text-zinc-300 font-medium hover:text-[#14532D] dark:hover:text-white'
            }`}
          >
            <span className="relative inline-flex items-center justify-center w-8 h-8 rounded-full">
              {/* Inactive subtle circular backdrop so icons pop cleanly in both light & dark modes */}
              {!isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#14532D]/10 dark:bg-white/12 group-hover:bg-[#14532D]/18 dark:group-hover:bg-white/20 transition-colors"
                />
              )}

              {/* Active sliding circular highlight: green in light mode, white in dark mode */}
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-nav-active-circle"
                  initial={false}
                  transition={{type: 'spring', stiffness: 440, damping: 32}}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#14532D] dark:bg-white shadow-sm shadow-[#14532D]/25 dark:shadow-white/25"
                />
              )}

              {/* Expanding circular pulse ring on tap or cart add (opacity + transform only) */}
              {showPulseRing && (
                <motion.span
                  key={ringKey}
                  initial={{scale: 0.8, opacity: 0.55}}
                  animate={{scale: 1.55, opacity: 0}}
                  transition={{duration: 0.45, ease: 'easeOut'}}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-[#14532D]/35 dark:bg-white/40"
                />
              )}

              <motion.span
                key={isCartItem ? `icon-${cartPulseKey}` : isActive ? 'active' : 'idle'}
                initial={isCartItem && cartPulseKey > 0 ? {scale: 1} : false}
                animate={
                  isCartItem && isCartPulsing
                    ? {scale: [1, 1.25, 0.94, 1]}
                    : isActive
                      ? {scale: 1.06}
                      : {scale: 1}
                }
                transition={{duration: 0.28, ease: 'easeOut'}}
                className={`relative z-10 inline-flex items-center justify-center transition-colors ${
                  isActive
                    ? 'text-white dark:text-zinc-950'
                    : 'text-[#14532D] dark:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              </motion.span>

              {typeof badgeCount === 'number' && badgeCount > 0 && (
                <motion.span
                  key={`badge-${cartPulseKey}`}
                  initial={cartPulseKey > 0 ? {scale: 0.75} : false}
                  animate={{scale: 1}}
                  transition={{type: 'spring', stiffness: 500, damping: 24}}
                  className="z-20 absolute -top-1 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#14532D] dark:bg-white text-white dark:text-zinc-950 ring-2 ring-white dark:ring-zinc-950 font-mono text-[10px] font-bold tabular-price inline-flex items-center justify-center"
                >
                  {badgeCount > 99 ? '99+' : badgeCount}
                </motion.span>
              )}
            </span>
            <span className="whitespace-nowrap leading-none">{label}</span>
          </motion.button>
        );
      })}
    </nav>
  );
}
