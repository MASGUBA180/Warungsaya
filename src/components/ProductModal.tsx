import {Layers, Minus, Plus, ShoppingBag, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useState} from 'react';
import {formatRupiah} from '../lib/storeData';
import type {Product, ProductVariant} from '../types/store';
import {ResilientImage} from './ResilientImage';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, variant: ProductVariant, quantity: number) => void;
  cartQuantities?: Record<string, number>;
}

export function ProductModal({product, onClose, onAddToCart, cartQuantities}: ProductModalProps) {
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (product) {
      const available = product.variants.find((v) => v.stock > 0) ?? product.variants[0];
      setSelectedVariant(available);
      setQuantity(1);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  const activeVariant =
    product && selectedVariant && product.variants.some((v) => v.id === selectedVariant.id)
      ? selectedVariant
      : product
        ? (product.variants.find((v) => v.stock > 0) ?? product.variants[0])
        : null;

  const maxStock = activeVariant ? Math.max(0, activeVariant.stock) : 0;
  const subtotal = activeVariant ? activeVariant.price * quantity : 0;
  const inCartQty =
    product && activeVariant ? cartQuantities?.[`${product.id}__${activeVariant.id}`] || 0 : 0;

  return (
    <AnimatePresence>
      {product && activeVariant && (
        <motion.div
          key={product.id}
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.2, ease: 'easeOut'}}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[3px]"
          onClick={onClose}
        >
          <motion.div
            initial={{opacity: 0, scale: 0.95, y: 18}}
            animate={{opacity: 1, scale: 1, y: 0}}
            exit={{opacity: 0, scale: 0.96, y: 12}}
            transition={{type: 'spring', stiffness: 360, damping: 30, mass: 0.85}}
            className="bg-white dark:bg-zinc-900 w-full max-w-2xl rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12"
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              initial={{opacity: 0, scale: 1.03}}
              animate={{opacity: 1, scale: 1}}
              transition={{duration: 0.32, ease: [0.22, 1, 0.36, 1]}}
              className="md:col-span-5 bg-zinc-100 dark:bg-zinc-800 aspect-4/3 md:aspect-auto overflow-hidden"
            >
              <ResilientImage
                src={product.image}
                alt={product.imageAlt}
                fallbackLabel={product.name}
                className="w-full h-full object-cover"
              />
            </motion.div>

            <div className="md:col-span-7 p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{product.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={maxStock <= 0 ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
                      {maxStock > 0 ? `Stok ${maxStock} unit` : 'Stok Habis'}
                    </span>
                    {activeVariant.sku && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">SKU {activeVariant.sku}</span>
                      </>
                    )}
                    {activeVariant.expiryDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Baik s/d {activeVariant.expiryDate}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup detail produk"
                    className="p-1.5 -mr-1.5 -mt-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <h3
                  id="product-modal-title"
                  className="font-display text-xl font-bold text-zinc-900 dark:text-zinc-100 mt-2"
                >
                  {product.name}
                </h3>

                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mt-2">
                  {product.description}
                </p>

                {/* Variant selector */}
                <div className="mt-5">
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Pilih Kemasan / Takaran</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((variant) => {
                      const isSelected = variant.id === activeVariant.id;
                      return (
                        <motion.button
                          key={variant.id}
                          type="button"
                          whileTap={{scale: 0.97}}
                          onClick={() => {
                            setSelectedVariant(variant);
                            setQuantity(1);
                          }}
                          className={`relative px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSelected
                              ? 'text-white border-transparent'
                              : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                          }`}
                        >
                          {isSelected && (
                            <motion.span
                              layoutId={`modal-variant-pill-${product.id}`}
                              transition={{type: 'spring', stiffness: 420, damping: 34}}
                              className="absolute inset-0 rounded-lg bg-[#14532D] dark:bg-emerald-700"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">
                            {variant.label} · {formatRupiah(variant.price)}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800">
                    <motion.button
                      type="button"
                      whileTap={{scale: 0.92}}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Kurangi jumlah"
                      className="p-2.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-l-lg cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </motion.button>
                    <span className="px-3.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-price min-w-[2.5rem] text-center">
                      {quantity}
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{scale: 0.92}}
                      disabled={quantity >= maxStock}
                      onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                      aria-label="Tambah jumlah"
                      className="p-2.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 rounded-r-lg cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </motion.button>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Harga</p>
                    <motion.p
                      key={subtotal}
                      initial={{opacity: 0.55, y: -3}}
                      animate={{opacity: 1, y: 0}}
                      transition={{duration: 0.16}}
                      className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price"
                    >
                      {formatRupiah(subtotal)}
                    </motion.p>
                  </div>
                </div>

                {inCartQty > 0 && (
                  <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 tabular-price">
                    Sudah ada {inCartQty} unit di keranjang Anda.
                  </p>
                )}

                <motion.button
                  type="button"
                  whileTap={{scale: 0.985}}
                  disabled={maxStock <= 0}
                  onClick={() => {
                    onAddToCart(product, activeVariant, quantity);
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-50 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{maxStock <= 0 ? 'Stok Sedang Habis' : 'Tambah ke Keranjang'}</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
