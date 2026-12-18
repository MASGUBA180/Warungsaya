import {
  ChevronRight,
  ExternalLink,
  HardDrive,
  Home,
  LogOut,
  MapPinned,
  Menu,
  MessageCircle,
  Moon,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Sun,
  Truck,
  User,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useRef, useState} from 'react';
import {useTheme} from '../lib/themeContext';
import type {CustomerProfile, StoreSection} from '../types/store';
import {PWAInstallButton} from './PWAInstallButton';

interface HeaderProps {
  storeName?: string;
  logoImage?: string;
  cartCount: number;
  customer: CustomerProfile | null;
  activeSection: StoreSection;
  whatsappHref?: string;
  onSelectSection: (section: StoreSection) => void;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenAccount: () => void;
  onCustomerLogout?: () => void;
  onOpenPortal: () => void;
  onOpenAppStatus?: () => void;
}

export function Header({
  storeName = 'Toko Dimas Jaya',
  logoImage,
  cartCount,
  customer,
  activeSection,
  whatsappHref,
  onSelectSection,
  onOpenCart,
  onOpenTracker,
  onOpenAccount,
  onCustomerLogout,
  onOpenPortal,
  onOpenAppStatus,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const prevCartCountRef = useRef(cartCount);
  const [cartPulseKey, setCartPulseKey] = useState(0);
  const [isCartPulsing, setIsCartPulsing] = useState(false);
  const {theme, toggleTheme} = useTheme();
  const isDark = theme === 'dark';

  useEffect(() => {
    const prev = prevCartCountRef.current;
    prevCartCountRef.current = cartCount;
    if (cartCount > prev) {
      setCartPulseKey((k) => k + 1);
      setIsCartPulsing(true);
      const timer = window.setTimeout(() => {
        setIsCartPulsing(false);
      }, 650);
      return () => window.clearTimeout(timer);
    }
    setIsCartPulsing(false);
    return undefined;
  }, [cartCount]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectSection = (section: StoreSection) => {
    setMobileMenuOpen(false);
    onSelectSection(section);
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-b border-zinc-200 dark:border-zinc-800 transition-colors">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Zone 1: Brand wordmark with store logo or icon */}
          <button
            type="button"
            onClick={() => handleSelectSection('beranda')}
            className="inline-flex items-center gap-2 min-w-0 font-display text-base sm:text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500 rounded-md px-1 -ml-1"
          >
            {logoImage ? (
              <img
                src={logoImage}
                alt={`Logo ${storeName}`}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
            ) : (
              <span className="w-7 h-7 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
            <span className="truncate max-w-[130px] sm:max-w-[200px] lg:max-w-[170px] xl:max-w-none">{storeName}</span>
          </button>

          {/* Zone 2: Concise single-line desktop nav links with crisp icons & active underline */}
          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-2.5 xl:gap-4 text-sm font-medium text-zinc-600 dark:text-zinc-300"
          >
            <button
              type="button"
              onClick={() => handleSelectSection('beranda')}
              aria-current={activeSection === 'beranda' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'beranda'
                  ? 'border-[#14532D] dark:border-emerald-400 text-[#14532D] dark:text-emerald-400 font-semibold'
                  : 'border-transparent hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Beranda</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSection('katalog')}
              aria-current={activeSection === 'katalog' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'katalog'
                  ? 'border-[#14532D] dark:border-emerald-400 text-[#14532D] dark:text-emerald-400 font-semibold'
                  : 'border-transparent hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <ShoppingBasket className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Katalog</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectSection('lokasi')}
              aria-current={activeSection === 'lokasi' ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'lokasi'
                  ? 'border-[#14532D] dark:border-emerald-400 text-[#14532D] dark:text-emerald-400 font-semibold'
                  : 'border-transparent hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <MapPinned className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Lokasi</span>
            </button>

            <span className="h-4 w-px bg-zinc-200 dark:bg-zinc-800" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenTracker}
              className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
              <span>Lacak Pesanan</span>
            </button>

            <button
              type="button"
              onClick={onOpenAccount}
              className="inline-flex items-center gap-1.5 text-[#14532D] dark:text-emerald-400 hover:text-[#166534] dark:hover:text-emerald-300 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {customer?.avatarPhoto ? (
                <img
                  src={customer.avatarPhoto}
                  alt={customer.name}
                  className="w-5 h-5 rounded-full object-cover border border-emerald-200 dark:border-emerald-700 shrink-0"
                />
              ) : (
                <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-[120px] truncate">
                {customer
                  ? `Akun: ${customer.nickname || customer.name.split(' ')[0]}`
                  : 'Akun Saya'}
              </span>
            </button>

            {customer && onCustomerLogout && (
              <button
                type="button"
                onClick={onCustomerLogout}
                aria-label="Keluar dari akun pelanggan"
                title="Keluar dari akun pelanggan"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenPortal}
              className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
              <span>Portal Staf</span>
            </button>
          </nav>

          {/* Zone 3: Theme toggle + Cart + Clear mobile hamburger menu button */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Buka keranjang belanja${cartCount > 0 ? `, ${cartCount} barang` : ''}`}
              className={`relative inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-medium hover:bg-[#166534] dark:hover:bg-emerald-600 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-offset-zinc-950 ${
                isCartPulsing ? 'scale-105' : 'scale-100'
              }`}
            >
              {isCartPulsing && cartPulseKey > 0 && (
                <motion.span
                  key={`ring-${cartPulseKey}`}
                  aria-hidden="true"
                  initial={{opacity: 0.55, scale: 0.95}}
                  animate={{opacity: 0, scale: 1.28}}
                  transition={{duration: 0.55, ease: 'easeOut'}}
                  className="absolute inset-0 rounded-lg border-2 border-emerald-400 dark:border-emerald-300 pointer-events-none"
                />
              )}
              <motion.span
                key={`bag-${cartPulseKey}`}
                initial={cartPulseKey > 0 ? {y: 0, scale: 1, rotate: 0} : false}
                animate={
                  cartPulseKey > 0
                    ? {
                        y: [0, -5, 1, -2, 0],
                        scale: [1, 1.26, 0.94, 1.08, 1],
                        rotate: [0, -10, 8, -4, 0],
                      }
                    : undefined
                }
                transition={{duration: 0.55, ease: 'easeOut'}}
                className="inline-flex items-center justify-center shrink-0"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              </motion.span>
              <span className="hidden sm:inline">Keranjang</span>
              {cartCount > 0 && (
                <motion.span
                  key={`count-${cartPulseKey}-${cartCount}`}
                  initial={cartPulseKey > 0 ? {scale: 1} : false}
                  animate={cartPulseKey > 0 ? {scale: [1, 1.28, 1]} : undefined}
                  transition={{duration: 0.35, ease: 'easeOut'}}
                  className="tabular-price font-mono text-xs bg-white/20 px-1.5 py-0.5 rounded"
                >
                  {cartCount}
                </motion.span>
              )}
            </button>

            {customer && onCustomerLogout && (
              <button
                type="button"
                onClick={onCustomerLogout}
                aria-label="Keluar dari akun pelanggan"
                title="Keluar dari akun"
                className="lg:hidden inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-storefront-drawer"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              className={`lg:hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500 ${
                mobileMenuOpen
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              {mobileMenuOpen ? (
                <>
                  <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Tutup</span>
                </>
              ) : (
                <>
                  <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Menu</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Mobile & tablet navigation drawer — categorized with lucide-react icons & helper subtitles */}
        {mobileMenuOpen && (
          <nav
            id="mobile-storefront-drawer"
            aria-label="Menu navigasi mobile"
            className="lg:hidden border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-4 max-h-[calc(100dvh-4rem)] overflow-y-auto space-y-4 shadow-xl"
          >
            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
                Layanan &amp; Akun
              </p>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenTracker();
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">Lacak Pesanan</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Cek status &amp; posisi kurir pengiriman
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAccount();
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/70 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  {customer?.avatarPhoto ? (
                    <img
                      src={customer.avatarPhoto}
                      alt={customer.name}
                      className="w-9 h-9 rounded-lg object-cover border border-emerald-200 dark:border-emerald-700 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-[#14532D] dark:text-emerald-300 inline-flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">
                      {customer
                        ? `Akun: ${customer.nickname || customer.name}`
                        : 'Akun Saya & Riwayat'}
                    </span>
                    <span className="block text-xs text-[#14532D]/80 dark:text-emerald-300/80 truncate">
                      Profil, riwayat belanja &amp; pesan ulang cepat
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#14532D]/70 dark:text-emerald-400/70 shrink-0" aria-hidden="true" />
              </button>

              {customer && onCustomerLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onCustomerLogout();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300 inline-flex items-center justify-center shrink-0">
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold truncate">Keluar dari Akun</span>
                      <span className="block text-xs text-red-600/80 dark:text-red-300/80 truncate">
                        Akhiri sesi pelanggan {customer.nickname || customer.name}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-red-500/80 dark:text-red-400/80 shrink-0" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenPortal();
                }}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 inline-flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">Portal Staf &amp; Pemilik</span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Kelola kasir POS, stok gudang &amp; kurir
                    </span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
              </button>

              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors text-left"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold truncate">Pesan via WhatsApp</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        Tanya stok atau pesan langsung ke toko
                      </span>
                    </span>
                  </span>
                  <ExternalLink className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <PWAInstallButton
                variant="drawer"
                storeName={storeName}
                onInstalled={() => setMobileMenuOpen(false)}
              />

              {onOpenAppStatus && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAppStatus();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                      <HardDrive className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold truncate">
                        Status Offline &amp; Penyimpanan
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        Antrean sinkron, cache lokal &amp; pemeliharaan
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
                    {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">
                      Tampilan: {isDark ? 'Mode Gelap' : 'Mode Terang'}
                    </span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Ketuk untuk ganti tema layar
                    </span>
                  </span>
                </span>
                <span className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 shrink-0">
                  Ubah
                </span>
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* Backdrop overlay when mobile menu is open */}
      {mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 top-14 lg:top-16 z-30 bg-black/40 backdrop-blur-[1px] lg:hidden"
        />
      )}
    </>
  );
}
