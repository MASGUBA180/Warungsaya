import {
  Clock,
  HardDrive,
  Mail,
  MapPin,
  Phone,
  Store,
} from 'lucide-react';
import {normalizePhoneDigits} from '../lib/qrisHelpers';
import {formatRupiah, parseStoreOpenStatus, resolveStorefrontContent} from '../lib/storeData';
import type {StoreSettings} from '../types/store';
import {PWAInstallButton} from './PWAInstallButton';

interface FooterProps {
  settings: StoreSettings;
  onOpenAppStatus?: () => void;
}

export function Footer({settings, onOpenAppStatus}: FooterProps) {
  const displayPhone =
    normalizePhoneDigits(settings.whatsappNumber || '6285769535733') || '085769535733';
  const storeEmail = (settings.email || 'kontak@tokodimasjaya.id').trim();
  const content = resolveStorefrontContent(settings.storefrontContent);
  const openStatus = parseStoreOpenStatus(settings.hours, settings.daysOpen);

  return (
    <footer className="bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 transition-colors print:hidden">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-7 space-y-2.5">
          <div className="inline-flex items-center gap-2.5">
            {settings.logoImage ? (
              <img
                src={settings.logoImage}
                alt={`Logo ${settings.name}`}
                className="w-7 h-7 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
            ) : (
              <span className="w-7 h-7 rounded-md bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
            <div>
              <p className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
                {settings.name}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {settings.tagline}
              </p>
            </div>
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-400 flex items-start gap-2 pt-1">
            <MapPin className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{settings.fullAddress}</span>
          </p>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-2 tabular-price">
            <Clock className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
            <span>
              {settings.daysOpen} · {settings.hours}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                openStatus.isOpen
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  openStatus.isOpen ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600 dark:bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>{openStatus.statusLabel}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-zinc-600 dark:text-zinc-400">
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

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <PWAInstallButton variant="banner" storeName={settings.name} />
            {onOpenAppStatus && (
              <button
                type="button"
                onClick={onOpenAppStatus}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Info Offline &amp; Sinkron</span>
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-5 space-y-2.5">
          <p className="text-xs font-semibold tracking-wide text-zinc-900 dark:text-zinc-100">
            Ringkasan Ongkir Antar
          </p>
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 tabular-price">
              <span className="text-zinc-600 dark:text-zinc-400">
                Gang Makam (≤ {settings.localDeliveryRadiusKm ?? 1.5} km)
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {formatRupiah(settings.deliveryFee)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 tabular-price">
              <span className="text-zinc-600 dark:text-zinc-400">
                Luar Gang ({settings.localDeliveryRadiusKm ?? 1.5}–{settings.maxDeliveryRadiusKm ?? 7} km)
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {formatRupiah(settings.outsideDeliveryFee ?? 10000)}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1 border-t border-zinc-200 dark:border-zinc-800 tabular-price">
              Gratis ongkir min. {formatRupiah(settings.freeDeliveryMin)} (dekat) /{' '}
              {formatRupiah(settings.outsideFreeDeliveryMin ?? 150000)} (luar).
            </p>
          </div>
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
