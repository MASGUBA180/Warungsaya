import {
  Clock,
  Home,
  Mail,
  MapPin,
  MapPinned,
  MessageCircle,
  Phone,
  ShieldCheck,
  ShoppingBasket,
  Store,
  Truck,
  User,
} from 'lucide-react';
import {normalizePhoneDigits} from '../lib/qrisHelpers';
import {resolveStorefrontContent} from '../lib/storeData';
import type {StoreSection, StoreSettings} from '../types/store';

interface FooterProps {
  settings: StoreSettings;
  activeSection: StoreSection;
  whatsappHref?: string;
  onSelectSection: (section: StoreSection) => void;
  onOpenTracker: () => void;
  onOpenAccount: () => void;
  onOpenPortal: () => void;
}

export function Footer({
  settings,
  activeSection,
  whatsappHref,
  onSelectSection,
  onOpenTracker,
  onOpenAccount,
  onOpenPortal,
}: FooterProps) {
  const displayPhone =
    normalizePhoneDigits(settings.whatsappNumber || '6285769535733') || '085769535733';
  const storeEmail = (settings.email || 'pratamathomas929@gmail.com').trim();
  const content = resolveStorefrontContent(settings.storefrontContent);

  return (
    <footer className="bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2">
            {settings.logoImage ? (
              <img
                src={settings.logoImage}
                alt={`Logo ${settings.name}`}
                className="w-6 h-6 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
            ) : (
              <Store className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <p className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100">
              {settings.name}
            </p>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0 mt-1" aria-hidden="true" />
            <span>{settings.fullAddress}</span>
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
            <span>
              {settings.daysOpen} · {settings.hours}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            <a
              href={`tel:${displayPhone}`}
              className="inline-flex items-center gap-1.5 hover:text-[#14532D] dark:hover:text-emerald-400 transition-colors font-mono"
            >
              <Phone className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{displayPhone}</span>
            </a>
            {storeEmail && (
              <a
                href={`mailto:${storeEmail}`}
                className="inline-flex items-center gap-1.5 hover:text-[#14532D] dark:hover:text-emerald-400 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{storeEmail}</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-zinc-600 dark:text-zinc-300">
          <button
            type="button"
            onClick={() => onSelectSection('beranda')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'beranda'
                ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
                : 'hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Beranda</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('katalog')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'katalog'
                ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
                : 'hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <ShoppingBasket className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Katalog</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('lokasi')}
            className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'lokasi'
                ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
                : 'hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <MapPinned className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Lokasi Toko</span>
          </button>
          <button
            type="button"
            onClick={onOpenTracker}
            className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
            <span>Lacak Pesanan</span>
          </button>
          <button
            type="button"
            onClick={onOpenAccount}
            className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" aria-hidden="true" />
            <span>Akun Pelanggan</span>
          </button>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>WhatsApp Toko</span>
            </a>
          )}
          <button
            type="button"
            onClick={onOpenPortal}
            className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-emerald-300 font-medium text-[#14532D] dark:text-emerald-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Portal Staf &amp; Pemilik</span>
          </button>
        </div>
      </div>

      <div className="border-t border-zinc-100 dark:border-zinc-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span>© {new Date().getFullYear()} {settings.name}. {content.footerServiceNote}</span>
          <span>{content.footerPaymentNote}</span>
        </div>
      </div>
    </footer>
  );
}
