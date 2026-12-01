import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Search,
  ShoppingBag,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import {useState} from 'react';
import {DEFAULT_STORE_GALLERY} from '../lib/storeData';
import type {StoreSettings} from '../types/store';
import {DeliveryMap} from './DeliveryMap';
import {ResilientImage} from './ResilientImage';

const ORDER_STEPS = [
  {
    step: '01.',
    icon: ShoppingBag,
    title: 'Pilih Barang di Katalog',
    text: 'Masukkan beras, minyak, telur, galon, atau keperluan rumah tangga ke keranjang belanja.',
  },
  {
    step: '02.',
    icon: MapPin,
    title: 'Isi Alamat Gang atau Patokan',
    text: 'Pilih antar langsung ke rumah sekitar Gang Makam & Gunung Batin Udik, atau ambil sendiri di toko.',
  },
  {
    step: '03.',
    icon: Wallet,
    title: 'Bayar Tunai saat Barang Tiba',
    text: 'Pantau kode pesanan Anda lewat menu Lacak Pesanan lalu bayar tunai di tempat (COD) saat barang sampai.',
  },
];

interface LocationSectionProps {
  settings: StoreSettings;
  onOpenTracker: () => void;
  onSelectSection: (section: 'beranda' | 'katalog') => void;
}

export function LocationSection({settings, onOpenTracker, onSelectSection}: LocationSectionProps) {
  const [copied, setCopied] = useState(false);

  const galleryItems =
    settings.galleryImages && settings.galleryImages.length > 0
      ? settings.galleryImages
      : DEFAULT_STORE_GALLERY;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(settings.fullAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section
      id="lokasi"
      className="py-8 sm:py-10 lg:py-12 bg-white dark:bg-zinc-950 transition-colors"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left: Store address & map route */}
          <div className="lg:col-span-6 space-y-5">
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Lokasi Fisik &amp; Area Layanan
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mt-1 [text-wrap:balance]">
                Alamat {settings.name}
              </h2>
            </div>

            <div className="p-5 sm:p-6 rounded-xl bg-[#F3F4F2] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    {settings.streetAddress}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {settings.district}, {settings.province}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <Clock className="w-5 h-5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {settings.daysOpen}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 tabular-price">
                    Buka pukul {settings.hours}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <Truck className="w-5 h-5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Pengantaran Lokal
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">{settings.deliveryArea}</p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                      <span>Alamat Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Salin Alamat</span>
                    </>
                  )}
                </button>

                <a
                  href={settings.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors whitespace-nowrap"
                >
                  <span>Buka Petunjuk Arah</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            <DeliveryMap
              mapInstanceId="storefront-location-map"
              storeName={settings.name}
              storeAddress={settings.fullAddress}
              storeCoords={settings.storeCoords}
              mapsUrl={settings.mapsUrl}
              heightClass="h-52"
            />
          </div>

          {/* Right: Ordering guide & order tracking shortcut */}
          <div id="cara-pesan" className="lg:col-span-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Panduan Belanja Praktis
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mt-1 [text-wrap:balance]">
                  Cara Pesan &amp; Lacak Pengiriman
                </h2>
              </div>

              <button
                type="button"
                onClick={onOpenTracker}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Lacak Kode Pesanan</span>
              </button>
            </div>

            <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900/60">
              {ORDER_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.step} className="p-5 flex items-start gap-4">
                    <span className="w-9 h-9 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium text-[#14532D] dark:text-emerald-400 tabular-price">
                          {item.step}
                        </span>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.title}
                        </h3>
                      </div>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                        {item.text}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onSelectSection('katalog')}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Mulai Belanja di Katalog</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('beranda')}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Kembali ke Beranda</span>
              </button>
            </div>
          </div>
        </div>

        {/* Store Completeness Photo Gallery (Owner-editable) */}
        {galleryItems.length > 0 && (
          <div className="pt-8 border-t border-zinc-200 dark:border-zinc-800 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Kelengkapan Rak &amp; Etalase {settings.name}</span>
                </p>
                <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mt-1">
                  Foto Suasana &amp; Kelengkapan Stok Toko
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectSection('katalog')}
                className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Belanja di Katalog →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {galleryItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="aspect-4/3 w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <ResilientImage
                      src={item.image}
                      alt={item.title}
                      fallbackLabel={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 space-y-1">
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </h4>
                    {item.caption && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                        {item.caption}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
