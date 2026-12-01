import {
  ArrowUpDown,
  Coffee,
  Cookie,
  GlassWater,
  HeartPulse,
  LayoutGrid,
  Milk,
  Minus,
  Package,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  ShoppingBasket,
  Snowflake,
  Sparkles,
  SprayCan,
  Sprout,
  Utensils,
  Wheat,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useMemo, useState} from 'react';
import {formatRupiah, STORE_CATEGORIES} from '../lib/storeData';
import type {Product, ProductCategory, ProductVariant} from '../types/store';
import {ResilientImage} from './ResilientImage';

type CatalogSortMode = 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'STOCK_DESC';

const CATEGORY_ICONS: Record<ProductCategory, typeof LayoutGrid> = {
  Semua: LayoutGrid,
  Sembako: Wheat,
  'Sayur & Buah': Sprout,
  'Lauk & Frozen': Snowflake,
  'Dapur & Bumbu': Utensils,
  'Kopi & Gula': Coffee,
  'Snack & Roti': Cookie,
  'Galon & Minuman': GlassWater,
  'Susu & Bayi': Milk,
  'Perawatan Diri': Sparkles,
  Kebersihan: SprayCan,
  'Obat & P3K': HeartPulse,
};

interface ProductCatalogProps {
  products: Product[];
  loading: boolean;
  selectedCategory: ProductCategory;
  onSelectCategory: (category: ProductCategory) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variant: ProductVariant) => void;
  cartQuantities?: Record<string, number>;
  onUpdateCartQuantity?: (key: string, delta: number) => void;
}

export function ProductCatalog({
  products,
  loading,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onSelectProduct,
  onQuickAdd,
  cartQuantities,
  onUpdateCartQuantity,
}: ProductCatalogProps) {
  const [sortBy, setSortBy] = useState<CatalogSortMode>('DEFAULT');
  const [inStockOnly, setInStockOnly] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const baseMatchingProducts = useMemo(
    () =>
      products.filter((product) => {
        const matchesSearch =
          normalizedQuery === '' ||
          product.name.toLowerCase().includes(normalizedQuery) ||
          product.category.toLowerCase().includes(normalizedQuery) ||
          product.description.toLowerCase().includes(normalizedQuery);
        const hasAvailableStock = product.variants.some((v) => v.stock > 0);
        return matchesSearch && (!inStockOnly || hasAvailableStock);
      }),
    [products, normalizedQuery, inStockOnly]
  );

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(
      STORE_CATEGORIES.map((c) => [c, 0])
    ) as Record<ProductCategory, number>;
    counts.Semua = baseMatchingProducts.length;
    for (const product of baseMatchingProducts) {
      counts[product.category] = (counts[product.category] || 0) + 1;
    }
    return counts;
  }, [baseMatchingProducts]);

  const filteredProducts = baseMatchingProducts
    .filter(
      (product) =>
        selectedCategory === 'Semua' || product.category === selectedCategory
    )
    .slice()
    .sort((a, b) => {
      if (sortBy === 'DEFAULT') return 0;
      const aVar = a.variants.find((v) => v.stock > 0) ?? a.variants[0];
      const bVar = b.variants.find((v) => v.stock > 0) ?? b.variants[0];
      if (sortBy === 'PRICE_ASC') return (aVar?.price || 0) - (bVar?.price || 0);
      if (sortBy === 'PRICE_DESC') return (bVar?.price || 0) - (aVar?.price || 0);
      const aStock = a.variants.reduce((s, v) => s + v.stock, 0);
      const bStock = b.variants.reduce((s, v) => s + v.stock, 0);
      return bStock - aStock;
    });

  const hasActiveFilters =
    selectedCategory !== 'Semua' || normalizedQuery !== '' || inStockOnly || sortBy !== 'DEFAULT';

  const handleResetFilters = () => {
    onSearchChange('');
    onSelectCategory('Semua');
    setInStockOnly(false);
    setSortBy('DEFAULT');
  };

  return (
    <section
      id="katalog"
      className="py-8 sm:py-10 lg:py-12 bg-[#FAFAFA] dark:bg-zinc-950 transition-colors"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 pb-8 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <ShoppingBasket className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>Katalog Toko Dimas Jaya · Stok &amp; Harga Real-Time</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mt-1 [text-wrap:balance]">
              Daftar Kebutuhan Pokok, Sayur Segar &amp; Minimarket
            </h2>
          </div>

          <div className="relative w-full md:w-80">
            <Search
              className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari beras, sayur, susu, gas LPG, obat..."
              aria-label="Cari produk di katalog"
              className="w-full min-h-[42px] pl-10 pr-9 py-2 text-sm bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category segmented controls + Sort & Stock Filter */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filter kategori produk"
              className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1.5 sm:pb-0 sm:flex-wrap"
            >
              {STORE_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                const CategoryIcon = CATEGORY_ICONS[category];
                const count = categoryCounts[category] ?? 0;
                return (
                  <motion.button
                    key={category}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    whileTap={{scale: 0.97}}
                    onClick={() => onSelectCategory(category)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500 ${
                      active
                        ? 'border-transparent text-white'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="catalog-active-category-pill"
                        transition={{type: 'spring', stiffness: 420, damping: 34}}
                        className="absolute inset-0 rounded-lg bg-[#14532D] dark:bg-emerald-700 shadow-xs"
                        aria-hidden="true"
                      />
                    )}
                    <CategoryIcon
                      className={`relative z-10 w-3.5 h-3.5 shrink-0 transition-colors ${
                        active ? 'text-white' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{category}</span>
                    <span
                      className={`relative z-10 font-mono text-[11px] tabular-price transition-colors ${
                        active ? 'text-white/85' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      ({count})
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  inStockOnly
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                <PackageCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Stok Tersedia Saja</span>
              </button>

              <div className="relative inline-flex items-center">
                <ArrowUpDown
                  className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <select
                  aria-label="Urutkan produk"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as CatalogSortMode)}
                  className="pl-8 pr-3 py-2 min-h-[38px] text-xs font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                >
                  <option value="DEFAULT">Urutan: Standar Toko</option>
                  <option value="PRICE_ASC">Harga: Termurah</option>
                  <option value="PRICE_DESC">Harga: Termahal</option>
                  <option value="STOCK_DESC">Stok: Terbanyak</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 pt-1">
            <p className="tabular-price">
              Menampilkan <span className="font-semibold text-zinc-800 dark:text-zinc-200">{filteredProducts.length}</span> produk
              {selectedCategory !== 'Semua' && (
                <>
                  {' '}· Kategori:{' '}
                  <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                    {selectedCategory}
                  </span>
                </>
              )}
              {inStockOnly && <> · Stok tersedia</>}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline underline-offset-2 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>
        </div>

        {/* Product Grid */}
        <AnimatePresence mode="wait" initial={false}>
          {loading ? (
            <motion.div
              key="catalog-loading"
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              transition={{duration: 0.18}}
              className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8"
            >
              {Array.from({length: 6}).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-4/3 bg-zinc-200 dark:bg-zinc-800" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-28 bg-zinc-200 dark:bg-zinc-800 rounded" />
                    <div className="h-5 w-44 bg-zinc-200 dark:bg-zinc-800 rounded" />
                    <div className="h-4 w-full bg-zinc-100 dark:bg-zinc-800/70 rounded" />
                  </div>
                </div>
              ))}
            </motion.div>
          ) : filteredProducts.length === 0 ? (
            <motion.div
              key={`empty-${selectedCategory}`}
              initial={{opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.22, ease: [0.22, 1, 0.36, 1]}}
              className="mt-10 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-10 text-center"
            >
              <div className="w-11 h-11 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 inline-flex items-center justify-center mx-auto mb-3">
                <Package className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {searchQuery
                  ? `Produk tidak ditemukan untuk "${searchQuery}"`
                  : 'Belum ada produk di kategori ini'}
              </p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Coba kata kunci lain atau tampilkan semua kategori barang.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-5 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-medium hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua Produk
              </button>
            </motion.div>
          ) : (
            <motion.div
              key={`${selectedCategory}-${inStockOnly ? 'stock' : 'all'}-${sortBy}`}
              initial={{opacity: 0, y: 10}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.22, ease: [0.22, 1, 0.36, 1]}}
              className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8"
            >
              {filteredProducts.map((product, index) => {
                const defaultVariant =
                  product.variants.find((v) => v.stock > 0) ?? product.variants[0];
                const isOutOfStock = !defaultVariant || defaultVariant.stock <= 0;
                const cartKey = defaultVariant ? `${product.id}__${defaultVariant.id}` : '';
                const inCartQty = cartKey ? (cartQuantities?.[cartKey] || 0) : 0;

                return (
                  <motion.article
                    key={product.id}
                    layout="position"
                    initial={{opacity: 0, y: 12}}
                    animate={{opacity: 1, y: 0}}
                    whileHover={{y: -2}}
                    transition={{
                      duration: 0.24,
                      delay: Math.min(index * 0.035, 0.21),
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col justify-between transition-shadow duration-200 hover:shadow-md dark:hover:border-zinc-700"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500"
                      >
                        <div className="aspect-4/3 w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <ResilientImage
                            src={product.image}
                            alt={product.imageAlt}
                            fallbackLabel={product.name}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </div>

                        <div className="p-5 pb-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            <span>{product.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className={isOutOfStock ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
                              {isOutOfStock
                                ? 'Stok Habis'
                                : `Sisa ${defaultVariant.stock} unit`}
                            </span>
                            {product.variants.length > 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#14532D] dark:text-emerald-400 font-medium">
                                  {product.variants.length} kemasan
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="mt-1.5 text-base font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#14532D] dark:group-hover:text-emerald-400 transition-colors">
                            {product.name}
                          </h3>

                          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                            {product.description}
                          </p>
                        </div>
                      </button>
                    </div>

                    <div className="px-5 pb-5 pt-3 mt-auto border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {defaultVariant.label}
                        </p>
                        <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                          {formatRupiah(defaultVariant.price)}
                        </p>
                      </div>

                      {inCartQty > 0 && onUpdateCartQuantity ? (
                        <div className="inline-flex items-center border border-[#14532D] dark:border-emerald-600 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/50 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateCartQuantity(cartKey, -1)}
                            aria-label={`Kurangi ${product.name}`}
                            className="p-2 min-h-[38px] text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-l-lg cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-bold text-[#14532D] dark:text-emerald-300 tabular-price">
                            {inCartQty}
                          </span>
                          <button
                            type="button"
                            disabled={inCartQty >= defaultVariant.stock}
                            onClick={() => onUpdateCartQuantity(cartKey, 1)}
                            aria-label={`Tambah ${product.name}`}
                            className="p-2 min-h-[38px] text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 rounded-r-lg cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <motion.button
                          type="button"
                          whileTap={{scale: 0.95}}
                          disabled={isOutOfStock}
                          onClick={() => onQuickAdd(product, defaultVariant)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-semibold hover:bg-[#14532D] dark:hover:bg-emerald-700 hover:text-white hover:border-[#14532D] dark:hover:border-emerald-700 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] dark:focus-visible:ring-emerald-500"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{isOutOfStock ? 'Habis' : 'Tambah'}</span>
                        </motion.button>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
