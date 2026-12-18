import {
  ArrowRight,
  Coffee,
  Flame,
  GlassWater,
  MapPin,
  Milk,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  Sprout,
  Tag,
  Truck,
  Utensils,
  Wallet,
  Wheat,
} from 'lucide-react';
import {FormEvent, useMemo, useState} from 'react';
import {
  formatRupiah,
  getVariantDiscountPercent,
  isVariantDiscounted,
  parseStoreOpenStatus,
  resolveStorefrontContent,
  STORE_CATEGORIES,
} from '../lib/storeData';
import type {Product, ProductCategory, ProductVariant, StoreSettings} from '../types/store';
import {ResilientImage} from './ResilientImage';

const HIGHLIGHT_ICONS = [PackageCheck, Truck, Wallet, ShieldCheck];

const HERO_QUICK_CATEGORIES: {
  category: Exclude<ProductCategory, 'Semua'>;
  subtitle: string;
  icon: typeof Wheat;
}[] = [
  {category: 'Sayur & Buah', subtitle: 'Segar tiap pagi', icon: Sprout},
  {category: 'Sembako', subtitle: 'Beras, minyak, telur', icon: Wheat},
  {category: 'Lauk & Frozen', subtitle: 'Tahu, tempe, sosis', icon: Snowflake},
  {category: 'Dapur & Bumbu', subtitle: 'Mie, kecap, bawang', icon: Utensils},
  {category: 'Kopi & Gula', subtitle: 'Robusta & gula pasir', icon: Coffee},
  {category: 'Galon & Minuman', subtitle: 'Air galon & gas LPG', icon: GlassWater},
  {category: 'Susu & Bayi', subtitle: 'UHT, susu & popok', icon: Milk},
  {category: 'Rokok & Korek', subtitle: 'Kretek, mild & korek', icon: Flame},
];

interface HeroSectionProps {
  settings: StoreSettings;
  products?: Product[];
  onSelectSection: (section: 'katalog' | 'lokasi') => void;
  onOpenCategoryCatalog: (category: ProductCategory, initialQuery?: string) => void;
  onSelectProduct?: (product: Product) => void;
  onQuickAdd?: (product: Product, variant: ProductVariant) => void;
}

export function HeroSection({
  settings,
  products = [],
  onSelectSection,
  onOpenCategoryCatalog,
  onSelectProduct,
  onQuickAdd,
}: HeroSectionProps) {
  const [quickSearch, setQuickSearch] = useState('');
  const content = resolveStorefrontContent(settings.storefrontContent);
  const openStatus = parseStoreOpenStatus(settings.hours, settings.daysOpen);

  const featuredProducts = useMemo(() => {
    const inStock = products.filter((p) => p.variants.some((v) => v.stock > 0));
    const discounted = inStock.filter((p) => p.variants.some((v) => v.stock > 0 && isVariantDiscounted(v)));
    const others = inStock.filter((p) => !discounted.includes(p));
    return [...discounted, ...others].slice(0, 8);
  }, [products]);

  const handleQuickSearch = (e: FormEvent) => {
    e.preventDefault();
    onOpenCategoryCatalog('Semua', quickSearch.trim());
  };

  const highlightGridCols =
    content.highlights.length === 1
      ? 'grid-cols-1'
      : content.highlights.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : content.highlights.length === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <section
      id="beranda"
      className="bg-white dark:bg-zinc-950 transition-colors"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-10 sm:pt-10 sm:pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-1">
            <div>
              {content.heroKicker && (
                <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-400 mb-3 sm:mb-4 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>{content.heroKicker}</span>
                </p>
              )}

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.12] [text-wrap:balance] max-w-xl">
                {content.heroTitle}
              </h1>

              <p className="mt-4 sm:mt-5 text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                {content.heroDescription}
              </p>

              <form onSubmit={handleQuickSearch} className="mt-5 flex items-center gap-2 max-w-lg">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={quickSearch}
                    onChange={(e) => setQuickSearch(e.target.value)}
                    placeholder={content.heroSearchPlaceholder}
                    aria-label="Cari produk cepat dari beranda"
                    className="w-full min-h-[42px] pl-10 pr-3 py-2 text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 min-h-[42px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cari
                </button>
              </form>
            </div>

            <div className="mt-6 sm:mt-7">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => onOpenCategoryCatalog('Semua', '')}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-offset-zinc-950"
                >
                  <span>{content.heroPrimaryCta}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onSelectSection('lokasi')}
                  className="inline-flex items-center gap-2 px-4 py-3 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-offset-zinc-950"
                >
                  <MapPin className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>{content.heroSecondaryCta}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative w-full aspect-16/10 lg:aspect-auto lg:h-full min-h-[250px] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <ResilientImage
                src={settings.heroImage}
                alt={`Suasana rak sembako dan pelayanan di ${settings.name}`}
                className="w-full h-full object-cover"
                fallbackLabel={settings.name}
                loading="eager"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                      openStatus.isOpen
                        ? 'bg-emerald-600/90 text-white'
                        : 'bg-amber-600/90 text-white'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        openStatus.isOpen ? 'bg-emerald-200' : 'bg-amber-200'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{openStatus.statusLabel}</span>
                  </span>
                  <p className="text-xs font-medium text-white/90">
                    {content.heroPhotoLabel?.trim()
                      ? content.heroPhotoLabel
                      : `${settings.daysOpen} · ${settings.hours}`}
                  </p>
                </div>
                <p className="text-sm font-semibold text-white mt-1">
                  {settings.streetAddress}, {settings.province}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 1-tap popular category shortcuts */}
        {content.showQuickCategories && (
          <div className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                  {content.quickCategoriesTitle}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {content.quickCategoriesSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenCategoryCatalog('Semua', '')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Semua {STORE_CATEGORIES.length - 1} Kategori</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {HERO_QUICK_CATEGORIES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => onOpenCategoryCatalog(item.category, '')}
                    className="group flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 hover:bg-white dark:hover:bg-zinc-900 hover:border-[#14532D]/50 dark:hover:border-emerald-600/60 transition-colors text-left cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0 group-hover:bg-[#14532D] group-hover:text-white dark:group-hover:bg-emerald-700 transition-colors">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {item.category}
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {item.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Featured & discounted products strip from live store catalog */}
        {featuredProducts.length > 0 && (
          <div className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0">
                  <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                    Sedang Hemat &amp; Pilihan Toko
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tambah cepat kebutuhan harian langsung dari beranda
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenCategoryCatalog('Semua', '')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Lihat semua produk</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex lg:grid lg:grid-cols-4 gap-3 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 snap-x snap-mandatory">
              {featuredProducts.map((product) => {
                const activeVar =
                  product.variants.find((v) => v.stock > 0 && isVariantDiscounted(v)) ??
                  product.variants.find((v) => v.stock > 0) ??
                  product.variants[0];
                if (!activeVar) return null;
                const discounted = isVariantDiscounted(activeVar);
                const discPct = getVariantDiscountPercent(activeVar);
                return (
                  <div
                    key={product.id}
                    className="min-w-[175px] w-[175px] lg:w-auto lg:min-w-0 snap-start rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#14532D]/40 dark:hover:border-emerald-700/60 transition-colors shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSelectProduct
                          ? onSelectProduct(product)
                          : onOpenCategoryCatalog(product.category, product.name)
                      }
                      className="text-left cursor-pointer focus-visible:outline-none"
                    >
                      <div className="relative aspect-[4/3] bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <ResilientImage
                          src={product.image}
                          alt={product.name}
                          className="w-full h-full object-cover"
                          fallbackLabel={product.name}
                        />
                        {discounted && discPct > 0 && (
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-bold tracking-tight tabular-price">
                            Hemat {discPct}%
                          </span>
                        )}
                      </div>
                      <div className="p-3 pb-1.5">
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {product.category} · {activeVar.label}
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 mt-0.5 leading-snug">
                          {product.name}
                        </p>
                      </div>
                    </button>

                    <div className="px-3 pb-3 pt-1 flex items-end justify-between gap-2">
                      <div className="min-w-0 tabular-price">
                        <p className="text-sm font-bold text-[#14532D] dark:text-emerald-400 truncate">
                          {formatRupiah(
                            product.sellByWeight && product.pricePerKg
                              ? product.pricePerKg
                              : activeVar.price
                          )}
                          {product.sellByWeight && (
                            <span className="text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
                              /kg
                            </span>
                          )}
                        </p>
                        {discounted && activeVar.compareAtPrice && (
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through truncate">
                            {formatRupiah(activeVar.compareAtPrice)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (product.sellByWeight && onSelectProduct) {
                            onSelectProduct(product);
                          } else if (onQuickAdd) {
                            onQuickAdd(product, activeVar);
                          } else if (onSelectProduct) {
                            onSelectProduct(product);
                          }
                        }}
                        aria-label={`Tambah ${product.name} ke keranjang`}
                        className="w-8 h-8 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white hover:bg-[#166534] dark:hover:bg-emerald-600 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full-width highlights strip below */}
        {content.showHighlights && content.highlights.length > 0 && (
          <div
            id="layanan"
            className={`mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800 grid ${highlightGridCols} gap-6 lg:gap-8`}
          >
            {content.highlights.map((item, idx) => {
              const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
              return (
                <div key={item.id} className="space-y-2">
                  <span className="w-7 h-7 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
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
        )}
      </div>
    </section>
  );
}
