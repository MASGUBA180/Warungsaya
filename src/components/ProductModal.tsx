import {Layers, Minus, Plus, Scale, ShoppingBag, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useState} from 'react';
import {
  calculatePriceFromGrams,
  convertInputToGrams,
  formatGramsSummary,
  formatRupiahInt,
  RETAIL_SCALE_MAX_GRAMS,
  SCALE_UNIT_SHORT,
  type ScaleUnit,
} from '../lib/scaleCalculator';
import {
  formatRupiah,
  formatStockCountWithUnit,
  getDiscountReasonBadge,
  getVariantDiscountPercent,
  getVariantStockGrams,
  isVariantDiscounted,
} from '../lib/storeData';
import type {Product, ProductVariant, WarehouseUnitOption} from '../types/store';
import {ResilientImage} from './ResilientImage';

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, variant: ProductVariant, quantity: number) => void;
  onAddWeighedToCart?: (
    product: Product,
    weightGrams: number,
    weightDisplay: string,
    unitPrice: number,
    quantity: number
  ) => void;
  cartQuantities?: Record<string, number>;
  unitOptions?: WarehouseUnitOption[];
}

const ONS_GRAM_PRESETS: {grams: number; label: string; shortNote?: string}[] = [
  {grams: 100, label: '1 ons', shortNote: '100 g'},
  {grams: 200, label: '2 ons', shortNote: '200 g'},
  {grams: 250, label: '2,5 ons', shortNote: '250 g'},
  {grams: 300, label: '3 ons', shortNote: '300 g'},
  {grams: 500, label: '5 ons', shortNote: '500 g'},
  {grams: 750, label: '7,5 ons', shortNote: '750 g'},
  {grams: 1000, label: '1 kg', shortNote: '1.000 g'},
];

const KG_PRESETS: {grams: number; label: string; shortNote?: string}[] = [
  {grams: 2000, label: '2 kg', shortNote: '20 ons'},
  {grams: 5000, label: '5 kg', shortNote: '50 ons'},
  {grams: 10000, label: '10 kg', shortNote: '100 ons'},
  {grams: 25000, label: '25 kg', shortNote: '250 ons'},
];

const WEIGHT_PRESET_BUTTONS = [...ONS_GRAM_PRESETS, ...KG_PRESETS];

export function ProductModal({
  product,
  onClose,
  onAddToCart,
  onAddWeighedToCart,
  cartQuantities,
  unitOptions,
}: ProductModalProps) {
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [selectedPresetGrams, setSelectedPresetGrams] = useState<number>(100);
  const [useCustomWeight, setUseCustomWeight] = useState(false);
  const [customWeightInput, setCustomWeightInput] = useState('1,5');
  const [customWeightUnit, setCustomWeightUnit] = useState<ScaleUnit>('ons');

  useEffect(() => {
    if (product) {
      const available = product.variants.find((v) => v.stock > 0) ?? product.variants[0];
      setSelectedVariant(available);
      setQuantity(1);
      setUseCustomWeight(false);
      setCustomWeightInput('1,5');
      setCustomWeightUnit('ons');
      const availGrams = available ? getVariantStockGrams(available) : 0;
      const firstFitting = WEIGHT_PRESET_BUTTONS.find((p) => p.grams <= availGrams)?.grams ?? 100;
      setSelectedPresetGrams(firstFitting);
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

  const pricePerKg = product ? (product.pricePerKg ?? activeVariant?.price ?? 0) : 0;
  const isWeighable = Boolean(product?.sellByWeight && pricePerKg >= 500 && onAddWeighedToCart);
  const availableGrams = activeVariant ? getVariantStockGrams(activeVariant) : 0;
  const totalInCartGrams = useMemo(() => {
    if (!product || !isWeighable || !cartQuantities) return 0;
    return Object.entries(cartQuantities).reduce((sum, [key, qty]) => {
      if (!key.startsWith(`${product.id}__`)) return sum;
      const match = key.match(/__w(\d+)$/);
      return match ? sum + Number(match[1]) * Number(qty || 0) : sum;
    }, 0);
  }, [product, isWeighable, cartQuantities]);
  const remainingGrams = Math.max(0, availableGrams - totalInCartGrams);

  const weighedSelection = useMemo(() => {
    if (!isWeighable) {
      return {
        valid: false,
        grams: 0,
        weightDisplay: '',
        unitPrice: 0,
        error: '',
      };
    }
    const rawGrams = useCustomWeight
      ? convertInputToGrams(customWeightInput, customWeightUnit)
      : selectedPresetGrams;
    if (!rawGrams || rawGrams < 1) {
      return {
        valid: false,
        grams: 0,
        weightDisplay: '',
        unitPrice: 0,
        error: 'Masukkan angka berat minimal 1 gram.',
      };
    }
    const calc = calculatePriceFromGrams({
      grossGrams: rawGrams,
      pricePerKg,
    });
    if (!calc.ok) {
      return {
        valid: false,
        grams: rawGrams,
        weightDisplay: '',
        unitPrice: 0,
        error: calc.error || 'Berat tidak valid.',
      };
    }
    if (calc.netGrams < 10 || calc.finalSubtotal < 100) {
      return {
        valid: false,
        grams: calc.netGrams,
        weightDisplay: calc.weightDisplay,
        unitPrice: calc.finalSubtotal,
        error: 'Berat minimal pembelian online 10 gram (min. Rp 100).',
      };
    }
    if (calc.netGrams > RETAIL_SCALE_MAX_GRAMS) {
      return {
        valid: false,
        grams: calc.netGrams,
        weightDisplay: calc.weightDisplay,
        unitPrice: calc.finalSubtotal,
        error: 'Pembelian timbangan online maksimal 50 kg per item.',
      };
    }
    if (calc.netGrams > remainingGrams) {
      const remSummary = formatGramsSummary(remainingGrams);
      return {
        valid: false,
        grams: calc.netGrams,
        weightDisplay: calc.weightDisplay,
        unitPrice: calc.finalSubtotal,
        error:
          remainingGrams <= 0
            ? 'Semua sisa stok timbang produk ini sudah masuk ke keranjang Anda.'
            : `Sisa stok tersedia ${remSummary.compactWeightLabel} (setelah dikurangi keranjang). Kurangi berat timbangan.`,
      };
    }
    return {
      valid: true,
      grams: calc.netGrams,
      weightDisplay: calc.weightDisplay,
      unitPrice: calc.finalSubtotal,
      error: '',
    };
  }, [
    isWeighable,
    useCustomWeight,
    customWeightInput,
    customWeightUnit,
    selectedPresetGrams,
    pricePerKg,
    remainingGrams,
  ]);

  const inCartQty =
    product && activeVariant
      ? isWeighable && weighedSelection.valid
        ? cartQuantities?.[`${product.id}__${activeVariant.id}__w${weighedSelection.grams}`] || 0
        : cartQuantities?.[`${product.id}__${activeVariant.id}`] || 0
      : 0;

  const maxStock = isWeighable
    ? weighedSelection.valid && weighedSelection.grams > 0
      ? Math.min(50, Math.floor(remainingGrams / weighedSelection.grams))
      : 0
    : activeVariant
      ? Math.max(0, activeVariant.stock - inCartQty)
      : 0;

  const safeQuantity = maxStock > 0 ? Math.min(quantity, maxStock) : 1;
  const subtotal = isWeighable
    ? weighedSelection.unitPrice * safeQuantity
    : activeVariant
      ? activeVariant.price * safeQuantity
      : 0;

  const visibleKgPresets = KG_PRESETS.filter(
    (preset) => preset.grams <= 5000 || remainingGrams >= preset.grams
  );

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
            className="bg-white dark:bg-zinc-900 w-full max-w-2xl rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12 max-h-[92vh] overflow-y-auto"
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
                    {isWeighable ? (
                      <span
                        className={
                          availableGrams < 100
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : 'tabular-price'
                        }
                      >
                        {availableGrams < 100
                          ? 'Stok Habis'
                          : `Stok ${formatGramsSummary(availableGrams).compactWeightLabel}`}
                      </span>
                    ) : (
                      <span className={maxStock <= 0 ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
                        {maxStock > 0
                          ? `Stok ${formatStockCountWithUnit(maxStock, activeVariant.label, unitOptions)}`
                          : 'Stok Habis'}
                      </span>
                    )}
                    {isWeighable && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#14532D] dark:text-emerald-400 font-medium tabular-price">
                          {formatRupiah(pricePerKg)}/kg
                        </span>
                      </>
                    )}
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

                {isVariantDiscounted(activeVariant) && (() => {
                  const badge = getDiscountReasonBadge(activeVariant.discountReason);
                  const pct = getVariantDiscountPercent(activeVariant);
                  return (
                    <div
                      className={`mt-2.5 rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                        badge.tone === 'expiry'
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-[#14532D] dark:text-emerald-200'
                      }`}
                    >
                      <div>
                        <p className="font-semibold">
                          {badge.label} · Hemat {pct}%
                        </p>
                        {activeVariant.discountNote && (
                          <p className="text-[11px] opacity-90 mt-0.5">{activeVariant.discountNote}</p>
                        )}
                      </div>
                      {activeVariant.compareAtPrice && (
                        <span className="font-mono text-xs line-through opacity-75 tabular-price">
                          {formatRupiah(activeVariant.compareAtPrice)}
                          {isWeighable ? '/kg' : ''}
                        </span>
                      )}
                    </div>
                  );
                })()}

                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mt-2">
                  {product.description}
                </p>

                {isWeighable ? (
                  <div className="mt-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <span>Pilih Timbangan (1 Ons – Maks. 50 Kg)</span>
                      </p>
                      <span className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400 tabular-price">
                        {formatRupiah(Math.round(pricePerKg / 10))}/ons
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Takaran Ons &amp; Gram (100 g – 1.000 g)
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {ONS_GRAM_PRESETS.map((preset) => {
                          const presetCalc = calculatePriceFromGrams({
                            grossGrams: preset.grams,
                            pricePerKg,
                          });
                          const isSelected = !useCustomWeight && selectedPresetGrams === preset.grams;
                          const disabled = preset.grams > remainingGrams;
                          return (
                            <button
                              key={preset.grams}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setUseCustomWeight(false);
                                setSelectedPresetGrams(preset.grams);
                                setQuantity(1);
                              }}
                              className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isSelected
                                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                                  : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:border-[#14532D] dark:hover:border-emerald-500'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                                <span>{preset.label}</span>
                                {preset.shortNote && (
                                  <span
                                    className={`text-[10px] font-normal ${
                                      isSelected ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {preset.shortNote}
                                  </span>
                                )}
                              </div>
                              <p
                                className={`text-[11px] tabular-price mt-0.5 ${
                                  isSelected ? 'text-white/95' : 'text-[#14532D] dark:text-emerald-400 font-medium'
                                }`}
                              >
                                {formatRupiahInt(presetCalc.finalSubtotal)}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        Takaran Kiloan (2 kg – 25 kg)
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {visibleKgPresets.map((preset) => {
                          const presetCalc = calculatePriceFromGrams({
                            grossGrams: preset.grams,
                            pricePerKg,
                          });
                          const isSelected = !useCustomWeight && selectedPresetGrams === preset.grams;
                          const disabled = preset.grams > remainingGrams;
                          return (
                            <button
                              key={preset.grams}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setUseCustomWeight(false);
                                setSelectedPresetGrams(preset.grams);
                                setQuantity(1);
                              }}
                              className={`px-2.5 py-2 rounded-lg text-left border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isSelected
                                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                                  : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:border-[#14532D] dark:hover:border-emerald-500'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                                <span>{preset.label}</span>
                                {preset.shortNote && (
                                  <span
                                    className={`text-[10px] font-normal ${
                                      isSelected ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {preset.shortNote}
                                  </span>
                                )}
                              </div>
                              <p
                                className={`text-[11px] tabular-price mt-0.5 ${
                                  isSelected ? 'text-white/95' : 'text-[#14532D] dark:text-emerald-400 font-medium'
                                }`}
                              >
                                {formatRupiahInt(presetCalc.finalSubtotal)}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setUseCustomWeight((v) => !v);
                          setQuantity(1);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          useCustomWeight
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-[#14532D] dark:border-emerald-500 text-[#14532D] dark:text-emerald-300'
                            : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span>Timbang Berat Sendiri (Ons / Gram / Pon / Kg)</span>
                        <span className="font-semibold">
                          {useCustomWeight ? 'Aktif' : 'Pilih'}
                        </span>
                      </button>

                      {useCustomWeight && (
                        <div className="mt-2 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label
                                htmlFor="modal-custom-weight"
                                className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1"
                              >
                                Berat (pakai koma/titik)
                              </label>
                              <input
                                id="modal-custom-weight"
                                type="text"
                                inputMode="decimal"
                                value={customWeightInput}
                                onChange={(e) => {
                                  setCustomWeightInput(e.target.value);
                                  setQuantity(1);
                                }}
                                placeholder="Contoh: 2,5"
                                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="modal-custom-unit"
                                className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1"
                              >
                                Satuan Timbang
                              </label>
                              <select
                                id="modal-custom-unit"
                                value={customWeightUnit}
                                onChange={(e) => {
                                  setCustomWeightUnit(e.target.value as ScaleUnit);
                                  setQuantity(1);
                                }}
                                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                              >
                                <option value="ons">ons (100 g)</option>
                                <option value="gram">gram (g)</option>
                                <option value="pon">pon (500 g)</option>
                                <option value="kg">kg (maks. 50 kg)</option>
                              </select>
                            </div>
                          </div>
                          {weighedSelection.valid ? (
                            <p className="text-xs text-[#14532D] dark:text-emerald-300 tabular-price">
                              Timbangan: <strong>{weighedSelection.weightDisplay}</strong> (
                              {customWeightInput.trim() || '0'} {SCALE_UNIT_SHORT[customWeightUnit]}) ={' '}
                              <strong>{formatRupiahInt(weighedSelection.unitPrice)}</strong>
                            </p>
                          ) : (
                            <p className="text-xs text-red-600 dark:text-red-400">
                              {weighedSelection.error}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {!useCustomWeight && weighedSelection.error && (
                      <p className="text-xs text-red-600 dark:text-red-400">{weighedSelection.error}</p>
                    )}
                  </div>
                ) : (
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
                            <span className="relative z-10 inline-flex items-center gap-1.5">
                              <span>
                                {variant.label} · {formatRupiah(variant.price)}
                              </span>
                              {isVariantDiscounted(variant) && variant.compareAtPrice && (
                                <span
                                  className={`line-through text-[10px] ${
                                    isSelected ? 'text-white/70' : 'text-zinc-400 dark:text-zinc-500'
                                  }`}
                                >
                                  {formatRupiah(variant.compareAtPrice)}
                                </span>
                              )}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}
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
                      {safeQuantity}
                    </span>
                    <motion.button
                      type="button"
                      whileTap={{scale: 0.92}}
                      disabled={safeQuantity >= maxStock}
                      onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                      aria-label="Tambah jumlah"
                      className="p-2.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 rounded-r-lg cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </motion.button>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {isWeighable && weighedSelection.valid
                        ? `${weighedSelection.weightDisplay} × ${safeQuantity}`
                        : 'Total Harga'}
                    </p>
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
                    Sudah ada {inCartQty} {isWeighable ? 'bungkus timbangan ini' : 'unit'} di keranjang Anda.
                  </p>
                )}

                <motion.button
                  type="button"
                  whileTap={{scale: 0.985}}
                  disabled={
                    isWeighable ? !weighedSelection.valid || maxStock <= 0 : maxStock <= 0
                  }
                  onClick={() => {
                    if (isWeighable && onAddWeighedToCart && weighedSelection.valid) {
                      onAddWeighedToCart(
                        product,
                        weighedSelection.grams,
                        weighedSelection.weightDisplay,
                        weighedSelection.unitPrice,
                        safeQuantity
                      );
                    } else {
                      onAddToCart(product, activeVariant, safeQuantity);
                    }
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-50 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {availableGrams <= 0 || (!isWeighable && maxStock <= 0)
                      ? 'Stok Sedang Habis'
                      : isWeighable
                        ? `Tambah ${weighedSelection.weightDisplay || 'Timbangan'} ke Keranjang`
                        : 'Tambah ke Keranjang'}
                  </span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

