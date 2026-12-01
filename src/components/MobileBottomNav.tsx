import {Home, ShoppingBag, ShoppingBasket, Truck, User} from 'lucide-react';
import type {StoreSection} from '../types/store';

interface MobileBottomNavProps {
  activeSection: StoreSection;
  cartCount: number;
  hasCustomer: boolean;
  onSelectSection: (section: StoreSection) => void;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenAccount: () => void;
}

export function MobileBottomNav({
  activeSection,
  cartCount,
  hasCustomer,
  onSelectSection,
  onOpenCart,
  onOpenTracker,
  onOpenAccount,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigasi cepat bawah"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-t border-zinc-200 dark:border-zinc-800 px-1 flex items-center justify-around print:hidden"
    >
      <button
        type="button"
        onClick={() => onSelectSection('beranda')}
        aria-current={activeSection === 'beranda' ? 'page' : undefined}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium transition-colors cursor-pointer ${
          activeSection === 'beranda'
            ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
        }`}
      >
        <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">Beranda</span>
      </button>

      <button
        type="button"
        onClick={() => onSelectSection('katalog')}
        aria-current={activeSection === 'katalog' ? 'page' : undefined}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium transition-colors cursor-pointer ${
          activeSection === 'katalog'
            ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
        }`}
      >
        <ShoppingBasket className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">Katalog</span>
      </button>

      <button
        type="button"
        onClick={onOpenCart}
        aria-label={`Buka keranjang belanja${cartCount > 0 ? `, ${cartCount} barang` : ''}`}
        className="relative flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold text-[#14532D] dark:text-emerald-400 cursor-pointer"
      >
        <span className="relative inline-flex">
          <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#14532D] dark:bg-emerald-500 text-white dark:text-zinc-950 font-mono text-[10px] font-bold tabular-price inline-flex items-center justify-center">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </span>
        <span className="whitespace-nowrap">Keranjang</span>
      </button>

      <button
        type="button"
        onClick={onOpenTracker}
        className="flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
      >
        <Truck className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">Lacak</span>
      </button>

      <button
        type="button"
        onClick={onOpenAccount}
        className="flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
      >
        <User className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">{hasCustomer ? 'Akun Saya' : 'Akun'}</span>
      </button>
    </nav>
  );
}
