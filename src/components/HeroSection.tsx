import {
  ArrowRight,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import {STORE_HIGHLIGHTS} from '../lib/storeData';
import type {StoreSettings} from '../types/store';
import {ResilientImage} from './ResilientImage';

const HIGHLIGHT_ICONS = [PackageCheck, Truck, Wallet, ShieldCheck];

interface HeroSectionProps {
  settings: StoreSettings;
  onSelectSection: (section: 'katalog' | 'lokasi') => void;
}

export function HeroSection({settings, onSelectSection}: HeroSectionProps) {
  return (
    <section
      id="beranda"
      className="bg-white dark:bg-zinc-950 transition-colors"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10 sm:pt-10 sm:pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-1">
            <div>
              <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-400 mb-3 sm:mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
                <MapPin className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Gang Makam</span>
                <span aria-hidden="true">·</span>
                <span>Gunung Batin Udik</span>
                <span aria-hidden="true">·</span>
                <span>Lampung Tengah</span>
              </p>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12] [text-wrap:balance] max-w-xl">
                Belanja Sembako &amp; Kebutuhan Harian Dekat Rumah
              </h1>

              <p className="mt-4 sm:mt-5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                {settings.name} melayani warga Gang Makam dan Kampung Gunung Batin Udik setiap hari.
                Tersedia beras, minyak goreng, telur segar, kopi Lampung, bumbu dapur, hingga air
                galon siap antar langsung ke rumah.
              </p>
            </div>

            <div className="mt-7 sm:mt-8">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => onSelectSection('katalog')}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-offset-zinc-950"
                >
                  <span>Lihat Katalog Produk</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onSelectSection('lokasi')}
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-950"
                >
                  <MapPin className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Lokasi &amp; Jam Buka</span>
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative w-full aspect-16/10 lg:aspect-auto lg:h-full min-h-[250px] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <ResilientImage
                src={settings.heroImage}
                alt="Suasana rak sembako dan pelayanan di Toko Dimas Jaya Gang Makam Gunung Batin Udik"
                className="w-full h-full object-cover"
                fallbackLabel="Toko Dimas Jaya · Gang Makam"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5">
                <p className="text-xs font-medium text-white/90">
                  {settings.daysOpen} · {settings.hours}
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {settings.streetAddress}, {settings.province}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column highlights strip below the split */}
        <div
          id="layanan"
          className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8"
        >
          {STORE_HIGHLIGHTS.map((item, idx) => {
            const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
            return (
              <div key={item.index} className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-mono font-medium text-[#14532D] dark:text-emerald-400 tabular-price">
                    {item.index}
                  </span>
                </div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
