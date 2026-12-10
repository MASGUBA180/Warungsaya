import {Minus, Plus, RotateCcw, Scale, Settings2, Table2, Trash2} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  calculateGramsFromNominal,
  calculatePriceFromGrams,
  convertGramsToAllUnits,
  convertInputToGrams,
  DEFAULT_SCALE_PRESETS,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
  formatIndonesianInteger,
  formatRupiahInt,
  FRACTION_PRESETS,
  PRD_FRACTION_ROWS,
  PRD_REFERENCE_ROWS,
  SCALE_UNIT_SHORT,
  type RoundingDirection,
  type RoundingStep,
  type ScalePresetOption,
  type ScaleSettings,
  type ScaleUnit,
  type WeightPart,
  sumMixedWeightParts,
} from '../../lib/scaleCalculator';
import {getVariantStockGrams} from '../../lib/storeData';
import type {Product} from '../../types/store';

export interface WeighedBasketPayload {
  editKey?: string;
  productId?: string;
  productName: string;
  weightGrams: number;
  tareGrams: number;
  weightDisplay: string;
  pricePerKg: number;
  rawSubtotalBeforeRounding: number;
  finalSubtotal: number;
  roundingStep: RoundingStep;
  roundingDirection: RoundingDirection;
  maxGrams: number;
  fromNominalRupiah?: number;
}

interface ScaleCalculatorPanelProps {
  products: Product[];
  usedGramsByProduct?: Map<string, number>;
  editingItem?: WeighedBasketPayload | null;
  preselectedItem?: {
    productId: string;
    productName: string;
    pricePerKg: number;
    key: number;
  } | null;
  onCancelEdit?: () => void;
  onAddWeighedItem: (item: WeighedBasketPayload) => void;
}

type ScaleTabMode = 'WEIGHT' | 'MONEY' | 'MIXED' | 'REFERENCE' | 'SETTINGS';

const SCALE_SETTINGS_STORAGE_KEY = 'tdj_scale_settings_v1';
const SCALE_CUSTOM_PRESETS_KEY = 'tdj_scale_presets_v1';

const QUICK_BULK_ITEMS: {name: string; defaultPricePerKg: number}[] = [
  {name: 'Beras', defaultPricePerKg: 14000},
  {name: 'Telur Ayam', defaultPricePerKg: 28000},
  {name: 'Gula Pasir', defaultPricePerKg: 17500},
  {name: 'Bawang Merah', defaultPricePerKg: 36000},
  {name: 'Cabai Merah', defaultPricePerKg: 48000},
  {name: 'Tepung Terigu', defaultPricePerKg: 12000},
  {name: 'Minyak Curah', defaultPricePerKg: 16500},
];

function inferCatalogKgPrice(product: Product): number | null {
  if (product.sellByWeight && product.pricePerKg && product.pricePerKg >= 500) {
    return product.pricePerKg;
  }
  for (const v of product.variants) {
    const label = v.label.toLowerCase().trim();
    if (/(^|\s)1\s*kg\b|^kg$|^per\s*kg$/i.test(label)) {
      return v.price;
    }
    const gramMatch = label.match(/(\d+(?:[.,]\d+)?)\s*(g|gram)\b/i);
    if (gramMatch) {
      const g = Number(gramMatch[1].replace(',', '.'));
      if (g > 0) return Math.round((v.price * 1000) / g);
    }
    const kgMatch = label.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
    if (kgMatch) {
      const kg = Number(kgMatch[1].replace(',', '.'));
      if (kg > 0) return Math.round(v.price / kg);
    }
    const onsMatch = label.match(/(\d+(?:[.,]\d+)?)\s*ons\b/i);
    if (onsMatch) {
      const ons = Number(onsMatch[1].replace(',', '.'));
      if (ons > 0) return Math.round((v.price * 10) / ons);
    }
  }
  return product.variants[0]?.price ?? null;
}

export function ScaleCalculatorPanel({
  products,
  usedGramsByProduct,
  editingItem = null,
  preselectedItem = null,
  onCancelEdit,
  onAddWeighedItem,
}: ScaleCalculatorPanelProps) {
  const [subTab, setSubTab] = useState<ScaleTabMode>('WEIGHT');

  // Persisted scale settings
  const [settings, setSettings] = useState<ScaleSettings>(() => {
    try {
      const raw = window.localStorage.getItem(SCALE_SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ponGrams: parsed.ponGrams === 453.6 ? 453.6 : 500,
          maxGrams:
            Number(parsed.maxGrams) >= 1000 && Number(parsed.maxGrams) <= 100_000_000
              ? Math.round(Number(parsed.maxGrams))
              : DEFAULT_SCALE_SETTINGS.maxGrams,
          roundingStep: ['NONE', '100', '500'].includes(parsed.roundingStep)
            ? parsed.roundingStep
            : '100',
          roundingDirection: ['NEAREST', 'UP', 'DOWN'].includes(parsed.roundingDirection)
            ? parsed.roundingDirection
            : 'NEAREST',
          reverseGramStep: [1, 5, 10].includes(Number(parsed.reverseGramStep))
            ? (Number(parsed.reverseGramStep) as 1 | 5 | 10)
            : 1,
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SCALE_SETTINGS;
  });

  // Per-item customizable preset map
  const [customPresetMap, setCustomPresetMap] = useState<Record<string, ScalePresetOption[]>>(() => {
    try {
      const raw = window.localStorage.getItem(SCALE_CUSTOM_PRESETS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SCALE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SCALE_CUSTOM_PRESETS_KEY, JSON.stringify(customPresetMap));
    } catch {
      // ignore
    }
  }, [customPresetMap]);

  // Commodity & price state
  const [linkedProductId, setLinkedProductId] = useState<string>('');
  const [productName, setProductName] = useState<string>('Beras');
  const [priceUnitMode, setPriceUnitMode] = useState<'kg' | 'ons'>('kg');
  const [priceInput, setPriceInput] = useState<string>('14000');

  // FR-1: Single weight input
  const [weightValue, setWeightValue] = useState<string>('2,5');
  const [weightUnit, setWeightUnit] = useState<ScaleUnit>('ons');

  // FR-8: Tara (container weight)
  const [showTare, setShowTare] = useState<boolean>(false);
  const [tareValue, setTareValue] = useState<string>('');
  const [tareUnit, setTareUnit] = useState<'gram' | 'ons'>('gram');

  // FR-6: Money-to-weight nominal
  const [nominalInput, setNominalInput] = useState<string>('10000');

  // FR-2: Mixed weight parts
  const [mixedParts, setMixedParts] = useState<WeightPart[]>([
    {id: 'mp-1', amountInput: '3', unit: 'kg'},
    {id: 'mp-2', amountInput: '2', unit: 'ons'},
  ]);

  // FR-9: Quick conversion state
  const [convInput, setConvInput] = useState<string>('1');
  const [convUnit, setConvUnit] = useState<ScaleUnit>('kg');

  // Custom preset input state
  const [showPresetEditor, setShowPresetEditor] = useState<boolean>(false);
  const [newPresetAmount, setNewPresetAmount] = useState<string>('');
  const [newPresetUnit, setNewPresetUnit] = useState<ScaleUnit>('ons');

  // Hydrate when editing an item from POS basket
  useEffect(() => {
    if (!editingItem) return;
    setProductName(editingItem.productName);
    setLinkedProductId(editingItem.productId || '');
    setPriceUnitMode('kg');
    setPriceInput(String(editingItem.pricePerKg));
    if (editingItem.tareGrams > 0) {
      setShowTare(true);
      setTareUnit('gram');
      setTareValue(String(editingItem.tareGrams));
    } else {
      setShowTare(false);
      setTareValue('');
    }
    const gross = editingItem.weightGrams + editingItem.tareGrams;
    if (gross >= 1000 && gross % 100 === 0) {
      setWeightUnit('kg');
      setWeightValue(String(gross / 1000).replace('.', ','));
    } else if (gross >= 100 && gross % 50 === 0) {
      setWeightUnit('ons');
      setWeightValue(String(gross / 100).replace('.', ','));
    } else {
      setWeightUnit('gram');
      setWeightValue(String(gross));
    }
    setSubTab('WEIGHT');
  }, [editingItem]);

  useEffect(() => {
    if (!preselectedItem || editingItem) return;
    setProductName(preselectedItem.productName);
    setLinkedProductId(preselectedItem.productId);
    setPriceUnitMode('kg');
    setPriceInput(String(preselectedItem.pricePerKg));
    setShowTare(false);
    setTareValue('');
    setWeightUnit('ons');
    setWeightValue('1');
    setSubTab('WEIGHT');
  }, [preselectedItem, editingItem]);

  const numericPriceInput = Math.max(0, Math.round(Number(String(priceInput).replace(/[^\d]/g, '') || 0)));
  const effectivePricePerKg = priceUnitMode === 'ons' ? numericPriceInput * 10 : numericPriceInput;
  const pricePerOnsInfo = Math.round(effectivePricePerKg / 10);
  const pricePerQuarterInfo = Math.round(effectivePricePerKg / 4);

  const itemPresetKey = productName.trim().toLowerCase() || '__default__';
  const activePresets = customPresetMap[itemPresetKey] ?? DEFAULT_SCALE_PRESETS;

  const tareGrams = useMemo(() => {
    if (!showTare || !tareValue.trim()) return 0;
    const g = convertInputToGrams(tareValue, tareUnit, settings.ponGrams);
    return g ?? 0;
  }, [showTare, tareValue, tareUnit, settings.ponGrams]);

  // Live calculation for WEIGHT mode
  const singleGrossGrams = useMemo(
    () => convertInputToGrams(weightValue, weightUnit, settings.ponGrams),
    [weightValue, weightUnit, settings.ponGrams]
  );

  const singleCalc = useMemo(() => {
    if (singleGrossGrams === null) {
      return calculatePriceFromGrams({
        grossGrams: 0,
        tareGrams,
        pricePerKg: effectivePricePerKg,
        settings,
      });
    }
    return calculatePriceFromGrams({
      grossGrams: singleGrossGrams,
      tareGrams,
      pricePerKg: effectivePricePerKg,
      settings,
    });
  }, [singleGrossGrams, tareGrams, effectivePricePerKg, settings]);

  // Live calculation for MIXED mode
  const mixedSum = useMemo(
    () => sumMixedWeightParts(mixedParts, settings.ponGrams),
    [mixedParts, settings.ponGrams]
  );

  const mixedCalc = useMemo(() => {
    if (!mixedSum.ok) {
      return {
        ...calculatePriceFromGrams({
          grossGrams: 0,
          tareGrams,
          pricePerKg: effectivePricePerKg,
          settings,
        }),
        error: mixedSum.error,
      };
    }
    const netApprox = Math.max(1, mixedSum.grams - tareGrams);
    const netSummary = formatGramsSummary(netApprox, settings.ponGrams);
    return calculatePriceFromGrams({
      grossGrams: mixedSum.grams,
      tareGrams,
      pricePerKg: effectivePricePerKg,
      settings,
      customWeightDisplay:
        netApprox >= 1000 && netApprox % 100 === 0 && netApprox % 1000 !== 0
          ? `${Math.floor(netApprox / 1000)} kg ${(netApprox % 1000) / 100} ons (${netSummary.gramText} g)`
          : netSummary.compactWeightLabel,
    });
  }, [mixedSum, tareGrams, effectivePricePerKg, settings]);

  // Live calculation for MONEY reverse mode
  const parsedNominal = Math.max(0, Math.round(Number(String(nominalInput).replace(/[^\d]/g, '') || 0)));
  const moneyCalc = useMemo(
    () =>
      calculateGramsFromNominal({
        nominalRupiah: parsedNominal,
        pricePerKg: effectivePricePerKg,
        settings,
      }),
    [parsedNominal, effectivePricePerKg, settings]
  );

  // Live conversion for FR-9 tab
  const convGrams = convertInputToGrams(convInput, convUnit, settings.ponGrams) ?? 0;
  const convAllUnits = convertGramsToAllUnits(convGrams, settings.ponGrams);

  const handleSelectQuickPresetGrams = (grams: number) => {
    if (grams >= 1000 && grams % 1000 === 0) {
      setWeightUnit('kg');
      setWeightValue(String(grams / 1000));
    } else if (grams >= 100 && grams % 50 === 0) {
      setWeightUnit('ons');
      setWeightValue(String(grams / 100).replace('.', ','));
    } else {
      setWeightUnit('gram');
      setWeightValue(String(grams));
    }
  };

  const handleStepOneOns = (deltaOns: number) => {
    const current = singleGrossGrams ?? 0;
    const next = Math.max(100, current + deltaOns * 100);
    handleSelectQuickPresetGrams(next);
  };

  const handleAddCustomPreset = () => {
    const grams = convertInputToGrams(newPresetAmount, newPresetUnit, settings.ponGrams);
    if (!grams || grams < 1) return;
    const label = `${newPresetAmount.trim().replace('.', ',')} ${SCALE_UNIT_SHORT[newPresetUnit]}`;
    const newOption: ScalePresetOption = {
      id: `cp-${Date.now()}`,
      label,
      grams,
    };
    setCustomPresetMap((prev) => ({
      ...prev,
      [itemPresetKey]: [...(prev[itemPresetKey] ?? DEFAULT_SCALE_PRESETS), newOption],
    }));
    setNewPresetAmount('');
  };

  const handleCommitToReceipt = () => {
    const cleanName = productName.trim() || 'Barang Timbangan';
    if (subTab === 'MONEY') {
      if (!moneyCalc.ok) return;
      onAddWeighedItem({
        editKey: editingItem?.editKey,
        productId: linkedProductId || undefined,
        productName: cleanName,
        weightGrams: moneyCalc.netGrams,
        tareGrams: 0,
        weightDisplay: moneyCalc.weightDisplay,
        pricePerKg: effectivePricePerKg,
        rawSubtotalBeforeRounding: moneyCalc.rawSubtotal,
        finalSubtotal: moneyCalc.finalSubtotal,
        roundingStep: settings.roundingStep,
        roundingDirection: settings.roundingDirection,
        maxGrams: settings.maxGrams,
        fromNominalRupiah: moneyCalc.nominalRupiah,
      });
      return;
    }

    const activeCalc = subTab === 'MIXED' ? mixedCalc : singleCalc;
    if (!activeCalc.ok) return;
    onAddWeighedItem({
      editKey: editingItem?.editKey,
      productId: linkedProductId || undefined,
      productName: cleanName,
      weightGrams: activeCalc.netGrams,
      tareGrams: activeCalc.tareGrams,
      weightDisplay: activeCalc.weightDisplay,
      pricePerKg: activeCalc.pricePerKg,
      rawSubtotalBeforeRounding: activeCalc.rawSubtotal,
      finalSubtotal: activeCalc.finalSubtotal,
      roundingStep: settings.roundingStep,
      roundingDirection: settings.roundingDirection,
      maxGrams: settings.maxGrams,
    });
  };

  const activeResultError =
    subTab === 'MONEY'
      ? moneyCalc.error
      : subTab === 'MIXED'
        ? mixedCalc.error
        : singleCalc.error;
  const activeReady =
    subTab === 'MONEY'
      ? moneyCalc.ok
      : subTab === 'MIXED'
        ? mixedCalc.ok
        : singleCalc.ok;
  const activeFinalPrice =
    subTab === 'MONEY'
      ? moneyCalc.finalSubtotal
      : subTab === 'MIXED'
        ? mixedCalc.finalSubtotal
        : singleCalc.finalSubtotal;
  const activeRawPrice =
    subTab === 'MONEY'
      ? moneyCalc.rawSubtotal
      : subTab === 'MIXED'
        ? mixedCalc.rawSubtotal
        : singleCalc.rawSubtotal;
  const activeWeightDisplay =
    subTab === 'MONEY'
      ? moneyCalc.weightDisplay
      : subTab === 'MIXED'
        ? mixedCalc.weightDisplay
        : singleCalc.weightDisplay;
  const activeNetGrams =
    subTab === 'MONEY'
      ? moneyCalc.netGrams
      : subTab === 'MIXED'
        ? mixedCalc.netGrams
        : singleCalc.netGrams;

  const linkedCatalogProduct = useMemo(
    () => (linkedProductId ? products.find((p) => p.id === linkedProductId) ?? null : null),
    [linkedProductId, products]
  );
  const linkedCatalogPrimaryVar = linkedCatalogProduct?.variants[0];
  const linkedCatalogAvailableGrams = useMemo(() => {
    if (!linkedCatalogProduct || !linkedCatalogProduct.sellByWeight || !linkedCatalogPrimaryVar) {
      return null;
    }
    const baseGrams = getVariantStockGrams(linkedCatalogPrimaryVar);
    const inBasketGrams = usedGramsByProduct?.get(linkedCatalogProduct.id) || 0;
    const editingGrams =
      editingItem?.productId === linkedCatalogProduct.id ? editingItem.weightGrams : 0;
    return Math.max(0, baseGrams - Math.max(0, inBasketGrams - editingGrams));
  }, [linkedCatalogProduct, linkedCatalogPrimaryVar, usedGramsByProduct, editingItem]);
  const exceedsLinkedCatalogStock =
    linkedCatalogAvailableGrams !== null &&
    activeReady &&
    activeNetGrams > linkedCatalogAvailableGrams;

  return (
    <div className="space-y-4">
      {/* Sub-mode navigation */}
      <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-zinc-200 dark:border-zinc-800">
        {(
          [
            {id: 'WEIGHT', label: 'Timbang Cepat', icon: Scale},
            {id: 'MONEY', label: 'Berdasar Uang', icon: Scale},
            {id: 'MIXED', label: 'Berat Campuran', icon: Plus},
            {id: 'REFERENCE', label: 'Konversi & Tabel', icon: Table2},
            {id: 'SETTINGS', label: 'Pengaturan', icon: Settings2},
          ] as {id: ScaleTabMode; label: string; icon: typeof Scale}[]
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {editingItem && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs">
          <span className="font-medium text-amber-950 dark:text-amber-200">
            Mengubah item struk: <strong>{editingItem.productName}</strong>
          </span>
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-amber-900 dark:text-amber-300 underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Batal Ubah
            </button>
          )}
        </div>
      )}

      {/* Commodity Name & Price Per Kg / Ons Section */}
      {subTab !== 'REFERENCE' && subTab !== 'SETTINGS' && (
        <div className="bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_BULK_ITEMS.map((item) => {
              const selected = productName.trim().toLowerCase() === item.name.toLowerCase();
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    setLinkedProductId('');
                    setProductName(item.name);
                    setPriceUnitMode('kg');
                    setPriceInput(String(item.defaultPricePerKg));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-[#14532D] dark:border-emerald-500 text-[#14532D] dark:text-emerald-300 font-semibold'
                      : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-[#14532D] dark:hover:border-emerald-500'
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5">
              <label
                htmlFor="scale-item-name"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Nama Barang Curah
              </label>
              <input
                id="scale-item-name"
                type="text"
                value={productName}
                onChange={(e) => {
                  setLinkedProductId('');
                  setProductName(e.target.value);
                }}
                placeholder="Contoh: Beras IR64, Telur, Bawang"
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="scale-catalog-pick"
                className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Ambil dari Katalog
              </label>
              <select
                id="scale-catalog-pick"
                value={linkedProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLinkedProductId(id);
                  const prod = products.find((p) => p.id === id);
                  if (prod) {
                    setProductName(prod.name);
                    const inferred = inferCatalogKgPrice(prod);
                    if (inferred) {
                      setPriceUnitMode('kg');
                      setPriceInput(String(inferred));
                    }
                  }
                }}
                className="w-full px-2.5 py-2 min-h-[40px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="">-- Katalog (opsional) --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {linkedCatalogAvailableGrams !== null && (
                <p
                  className={`text-[10px] mt-1 tabular-price ${
                    exceedsLinkedCatalogStock
                      ? 'text-red-700 dark:text-red-400 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Stok gudang: {formatGramsSummary(linkedCatalogAvailableGrams, settings.ponGrams).compactWeightLabel}
                </p>
              )}
            </div>

            <div className="sm:col-span-4">
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="scale-price-input"
                  className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Harga per {priceUnitMode === 'kg' ? 'kg' : 'ons'} (Rp)
                </label>
                <div className="inline-flex rounded border border-zinc-300 dark:border-zinc-700 overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      if (priceUnitMode === 'ons') {
                        setPriceUnitMode('kg');
                        setPriceInput(String(numericPriceInput * 10));
                      }
                    }}
                    className={`px-2 py-0.5 cursor-pointer ${
                      priceUnitMode === 'kg'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white font-semibold'
                        : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    /kg
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (priceUnitMode === 'kg') {
                        setPriceUnitMode('ons');
                        setPriceInput(String(Math.round(numericPriceInput / 10)));
                      }
                    }}
                    className={`px-2 py-0.5 cursor-pointer ${
                      priceUnitMode === 'ons'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white font-semibold'
                        : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    /ons
                  </button>
                </div>
              </div>
              <input
                id="scale-price-input"
                type="number"
                min={0}
                inputMode="numeric"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono font-semibold tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-price">
            Harga internal: <strong className="text-zinc-900 dark:text-zinc-100">{formatRupiahInt(effectivePricePerKg)}/kg</strong>{' '}
            · {formatRupiahInt(pricePerOnsInfo)}/ons · {formatRupiahInt(pricePerQuarterInfo)}/¼ kg
          </p>
        </div>
      )}

      {/* TAB 1: TIMBANG CEPAT */}
      {subTab === 'WEIGHT' && (
        <div className="space-y-3.5">
          {/* Presets & Fractions (FR-3) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Tombol Berat Cepat &amp; Pecahan
              </span>
              <button
                type="button"
                onClick={() => setShowPresetEditor((v) => !v)}
                className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {showPresetEditor ? 'Selesai Atur Preset' : 'Atur Preset Barang Ini'}
              </button>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
              {activePresets.map((preset) => {
                const isSelected = singleGrossGrams === preset.grams;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectQuickPresetGrams(preset.grams)}
                    className={`px-2 py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold tabular-price cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-[#14532D] dark:hover:border-emerald-500'
                    }`}
                  >
                    <span>{preset.label}</span>
                  </button>
                );
              })}
              {FRACTION_PRESETS.map((frac) => {
                const isSelected = singleGrossGrams === frac.grams;
                return (
                  <button
                    key={frac.id}
                    type="button"
                    onClick={() => handleSelectQuickPresetGrams(frac.grams)}
                    className={`px-2 py-2.5 min-h-[44px] rounded-lg border text-xs font-semibold tabular-price cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-800 dark:bg-emerald-600 text-white border-emerald-800'
                        : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300 hover:border-[#14532D]'
                    }`}
                  >
                    {frac.label}
                  </button>
                );
              })}
            </div>

            {showPresetEditor && (
              <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                    Tambah preset khusus untuk <strong>{productName || 'barang ini'}</strong>
                  </p>
                  {customPresetMap[itemPresetKey] && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomPresetMap((prev) => {
                          const next = {...prev};
                          delete next[itemPresetKey];
                          return next;
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset Default</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={newPresetAmount}
                    onChange={(e) => setNewPresetAmount(e.target.value)}
                    placeholder="Contoh: 3"
                    className="w-24 px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-md"
                  />
                  <select
                    value={newPresetUnit}
                    onChange={(e) => setNewPresetUnit(e.target.value as ScaleUnit)}
                    className="px-2 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-md"
                  >
                    <option value="gram">gram</option>
                    <option value="ons">ons</option>
                    <option value="pon">pon</option>
                    <option value="kg">kg</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddCustomPreset}
                    className="px-3 py-1.5 rounded-md bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Simpan Preset
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Direct Weight Input + Unit Buttons + -/+ 1 ons Steppers */}
          <div className="space-y-2">
            <label
              htmlFor="scale-weight-val"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Berat Timbang (mendukung koma atau titik, mis. 2,5)
            </label>
            <div className="flex flex-wrap items-stretch gap-2">
              <button
                type="button"
                onClick={() => handleStepOneOns(-1)}
                className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>1 ons</span>
              </button>
              <input
                id="scale-weight-val"
                type="text"
                inputMode="decimal"
                value={weightValue}
                onChange={(e) => setWeightValue(e.target.value)}
                placeholder="0"
                className="flex-1 min-w-[110px] px-3 py-2 min-h-[44px] text-lg font-mono font-bold tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => handleStepOneOns(1)}
                className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>1 ons</span>
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {(['gram', 'ons', 'pon', 'kg', 'kuintal', 'ton'] as ScaleUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setWeightUnit(u)}
                  className={`py-2 min-h-[40px] rounded-lg border text-xs font-semibold cursor-pointer ${
                    weightUnit === u
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                      : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {SCALE_UNIT_SHORT[u]}
                </button>
              ))}
            </div>
          </div>

          {/* FR-8: Tara (Container Weight) */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg p-3 bg-zinc-50/60 dark:bg-zinc-950/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Potong Berat Wadah / Tara (Opsional)
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !showTare;
                  setShowTare(next);
                  if (!next) setTareValue('');
                }}
                className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {showTare ? 'Sembunyikan Tara' : '+ Tambah Berat Wadah'}
              </button>
            </div>
            {showTare && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Berat wadah atau tara"
                  value={tareValue}
                  onChange={(e) => setTareValue(e.target.value)}
                  placeholder="Misal: 200"
                  className="w-32 px-3 py-1.5 min-h-[38px] text-sm font-mono tabular-price bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                <select
                  aria-label="Satuan tara"
                  value={tareUnit}
                  onChange={(e) => setTareUnit(e.target.value as 'gram' | 'ons')}
                  className="px-2.5 py-1.5 min-h-[38px] text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  <option value="gram">gram</option>
                  <option value="ons">ons (100 g)</option>
                </select>
                {singleCalc.ok && tareGrams > 0 && (
                  <span className="text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
                    Kotor {formatIndonesianInteger(singleCalc.grossGrams)} g − Wadah{' '}
                    {formatIndonesianInteger(tareGrams)} g ={' '}
                    <strong className="text-zinc-900 dark:text-zinc-100">
                      Bersih {formatIndonesianInteger(singleCalc.netGrams)} g
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BERDASARKAN UANG (FR-6) */}
      {subTab === 'MONEY' && (
        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="scale-nominal-rp"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
            >
              Nominal Uang Pelanggan (Rp) — Contoh: &ldquo;Beras 10 ribu&rdquo;
            </label>
            <input
              id="scale-nominal-rp"
              type="number"
              min={0}
              inputMode="numeric"
              value={nominalInput}
              onChange={(e) => setNominalInput(e.target.value)}
              placeholder="10000"
              className="w-full px-3 py-2.5 min-h-[46px] text-lg font-mono font-bold tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {[5000, 10000, 15000, 20000, 25000, 50000].map((nom) => (
              <button
                key={nom}
                type="button"
                onClick={() => setNominalInput(String(nom))}
                className={`py-2 min-h-[42px] rounded-lg border text-xs font-mono font-semibold tabular-price cursor-pointer ${
                  parsedNominal === nom
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                    : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                {formatRupiahInt(nom)}
              </button>
            ))}
          </div>

          {moneyCalc.ok && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-1.5">
              <p className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
                Berat Yang Harus Ditimbang (Ketelitian {settings.reverseGramStep} g):
              </p>
              <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                {moneyCalc.readableHint}
              </p>
              <p className="text-xs text-zinc-700 dark:text-zinc-300 tabular-price">
                Harga aktual: <strong>{formatRupiahInt(moneyCalc.finalSubtotal)}</strong>
                {moneyCalc.changeRupiah > 0
                  ? ` · Sisa/kembalian dari ${formatRupiahInt(moneyCalc.nominalRupiah)}: ${formatRupiahInt(moneyCalc.changeRupiah)}`
                  : ' · Pas dengan nominal pelanggan'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BERAT CAMPURAN (FR-2) */}
      {subTab === 'MIXED' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Gabungkan Beberapa Satuan (contoh: 3 kg + 2 ons)
            </p>
            <button
              type="button"
              onClick={() =>
                setMixedParts((prev) => [
                  ...prev,
                  {id: `mp-${Date.now()}`, amountInput: '', unit: 'ons'},
                ])
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tambah Baris Satuan</span>
            </button>
          </div>

          <div className="space-y-2">
            {mixedParts.map((part, idx) => (
              <div key={part.id} className="flex items-center gap-2">
                <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500 w-5 text-right shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Angka berat baris ${idx + 1}`}
                  value={part.amountInput}
                  onChange={(e) =>
                    setMixedParts((prev) =>
                      prev.map((p) => (p.id === part.id ? {...p, amountInput: e.target.value} : p))
                    )
                  }
                  placeholder="0"
                  className="flex-1 px-3 py-2 min-h-[42px] text-sm font-mono font-bold tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                <select
                  aria-label={`Satuan baris ${idx + 1}`}
                  value={part.unit}
                  onChange={(e) =>
                    setMixedParts((prev) =>
                      prev.map((p) =>
                        p.id === part.id ? {...p, unit: e.target.value as ScaleUnit} : p
                      )
                    )
                  }
                  className="w-28 px-2.5 py-2 min-h-[42px] text-xs font-semibold bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  <option value="gram">gram</option>
                  <option value="ons">ons (100 g)</option>
                  <option value="pon">pon</option>
                  <option value="kg">kg</option>
                  <option value="kuintal">kuintal</option>
                  <option value="ton">ton</option>
                </select>
                {mixedParts.length > 1 && (
                  <button
                    type="button"
                    aria-label="Hapus baris berat"
                    onClick={() => setMixedParts((prev) => prev.filter((p) => p.id !== part.id))}
                    className="p-2 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {mixedSum.ok && (
            <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-700 dark:text-zinc-300 tabular-price">
              Total berat gabungan:{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {formatGramsSummary(mixedSum.grams, settings.ponGrams).readableMixedLabel}
              </strong>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: KONVERSI CEPAT & TABEL REFERENSI (FR-9 & PRD §6) */}
      {subTab === 'REFERENCE' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200">
            <strong>Catatan Satuan Warung:</strong> Di aplikasi ini,{' '}
            <strong>1 ons selalu berarti 100 gram</strong> (pengertian warung Indonesia, sehingga 10
            ons = 1 kg), bukan ons internasional (28,35 gram).
          </div>

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 space-y-3 bg-zinc-50/60 dark:bg-zinc-950/60">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Konversi Cepat Semua Satuan (1 g s.d. 1 Ton)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                aria-label="Nilai konversi berat"
                value={convInput}
                onChange={(e) => setConvInput(e.target.value)}
                className="w-36 px-3 py-2 min-h-[40px] text-sm font-mono font-bold tabular-price bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              <select
                aria-label="Satuan asal konversi"
                value={convUnit}
                onChange={(e) => setConvUnit(e.target.value as ScaleUnit)}
                className="px-3 py-2 min-h-[40px] text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="gram">gram (g)</option>
                <option value="ons">ons (100 g)</option>
                <option value="pon">pon ({settings.ponGrams} g)</option>
                <option value="kg">kilogram (kg)</option>
                <option value="kuintal">kuintal (100 kg)</option>
                <option value="ton">ton (1.000 kg)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {(
                [
                  {label: 'Gram (g)', val: convAllUnits.gram},
                  {label: 'Ons (100 g)', val: convAllUnits.ons},
                  {label: `Pon (${settings.ponGrams} g)`, val: convAllUnits.pon},
                  {label: 'Kilogram (kg)', val: convAllUnits.kg},
                  {label: 'Kuintal', val: convAllUnits.kuintal},
                  {label: 'Ton', val: convAllUnits.ton},
                ] as {label: string; val: string}[]
              ).map((u) => (
                <div
                  key={u.label}
                  className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                >
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{u.label}</p>
                  <p className="font-mono font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5">
                    {u.val}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Pecahan Umum Pembeli Warung
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {PRD_FRACTION_ROWS.map((f) => (
                <div
                  key={f.label}
                  className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
                >
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">{f.label}</p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-price">
                    {formatIndonesianInteger(f.gram)} g · {f.ons} ons
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Tabel Referensi Baku: 1 Ons sampai 1 Ton
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                Contoh harga @ {formatRupiahInt(effectivePricePerKg || 14000)}/kg
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2 px-3 font-medium">Sebutan</th>
                    <th className="py-2 px-3 font-medium text-right">Ons</th>
                    <th className="py-2 px-3 font-medium text-right">Gram</th>
                    <th className="py-2 px-3 font-medium text-right">Kg</th>
                    <th className="py-2 px-3 font-medium text-right">Estimasi Harga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 tabular-price">
                  {PRD_REFERENCE_ROWS.map((r) => {
                    const priceSample = calculatePriceFromGrams({
                      grossGrams: r.gram,
                      pricePerKg: effectivePricePerKg || 14000,
                      settings: {...settings, maxGrams: 1_000_000_000},
                    });
                    return (
                      <tr key={r.label} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-1.5 px-3 font-medium text-zinc-900 dark:text-zinc-100">
                          {r.label}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono text-zinc-600 dark:text-zinc-400">
                          {r.ons}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono text-zinc-600 dark:text-zinc-400">
                          {formatIndonesianInteger(r.gram)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono text-zinc-600 dark:text-zinc-400">
                          {r.kg}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-semibold text-[#14532D] dark:text-emerald-400">
                          {priceSample.ok ? formatRupiahInt(priceSample.finalSubtotal) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PENGATURAN TIMBANGAN (FR-1, FR-6, FR-7) */}
      {subTab === 'SETTINGS' && (
        <div className="space-y-3 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-zinc-50/50 dark:bg-zinc-950/50">
          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Pengaturan Pembulatan &amp; Standar Satuan Timbangan
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label
                htmlFor="scale-set-round-step"
                className="block text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Kelipatan Pembulatan Harga
              </label>
              <select
                id="scale-set-round-step"
                value={settings.roundingStep}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    roundingStep: e.target.value as RoundingStep,
                  }))
                }
                className="w-full px-3 py-2 min-h-[38px] bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="NONE">Tanpa pembulatan (harga persis)</option>
                <option value="100">Kelipatan Rp 100 (Default warung)</option>
                <option value="500">Kelipatan Rp 500</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="scale-set-round-dir"
                className="block text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Arah Pembulatan
              </label>
              <select
                id="scale-set-round-dir"
                value={settings.roundingDirection}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    roundingDirection: e.target.value as RoundingDirection,
                  }))
                }
                className="w-full px-3 py-2 min-h-[38px] bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="NEAREST">Ke terdekat (Default)</option>
                <option value="UP">Selalu ke atas</option>
                <option value="DOWN">Selalu ke bawah</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="scale-set-pon"
                className="block text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Nilai 1 Pon
              </label>
              <select
                id="scale-set-pon"
                value={String(settings.ponGrams)}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    ponGrams: e.target.value === '453.6' ? 453.6 : 500,
                  }))
                }
                className="w-full px-3 py-2 min-h-[38px] bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="500">500 gram / setengah kg (Standar warung)</option>
                <option value="453.6">453,6 gram (Pon internasional)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="scale-set-rev-step"
                className="block text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Ketelitian Mode Berdasarkan Uang
              </label>
              <select
                id="scale-set-rev-step"
                value={String(settings.reverseGramStep)}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    reverseGramStep: Number(e.target.value) as 1 | 5 | 10,
                  }))
                }
                className="w-full px-3 py-2 min-h-[38px] bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="1">1 gram (Paling presisi)</option>
                <option value="5">Kelipatan 5 gram</option>
                <option value="10">Kelipatan 10 gram</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="scale-set-max"
                className="block text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Batas Maksimal Berat Per Item
              </label>
              <select
                id="scale-set-max"
                value={String(settings.maxGrams)}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    maxGrams: Number(e.target.value),
                  }))
                }
                className="w-full px-3 py-2 min-h-[38px] bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="1000000">1 ton / 1.000 kg (Default FR-1)</option>
                <option value="5000000">5 ton / 5.000 kg (Partai besar)</option>
                <option value="10000000">10 ton / 10.000 kg (Grosir tonase)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Live Result & Add to Receipt Footer Bar */}
      {subTab !== 'REFERENCE' && subTab !== 'SETTINGS' && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3.5 space-y-2.5">
          {activeResultError ? (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              {activeResultError}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-3.5">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {productName.trim() || 'Barang Timbangan'} ·{' '}
                  <span className="text-[#14532D] dark:text-emerald-400 tabular-price">
                    {activeWeightDisplay}
                  </span>
                </p>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-price">
                  @ {formatRupiahInt(effectivePricePerKg)}/kg
                  {activeRawPrice !== activeFinalPrice
                    ? ` · Sebelum pembulatan ${formatRupiahInt(activeRawPrice)} -> ${formatRupiahInt(activeFinalPrice)}`
                    : ''}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Harga Timbang</p>
                <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
                  {formatRupiahInt(activeFinalPrice)}
                </p>
              </div>
            </div>
          )}

          {exceedsLinkedCatalogStock && linkedCatalogAvailableGrams !== null && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              Berat timbang ({activeWeightDisplay}) melebihi sisa stok gudang untuk{' '}
              <strong>{linkedCatalogProduct?.name}</strong> (tersisa{' '}
              {formatGramsSummary(linkedCatalogAvailableGrams, settings.ponGrams).compactWeightLabel}).
            </p>
          )}

          <button
            type="button"
            disabled={!activeReady || exceedsLinkedCatalogStock || productName.trim().length < 2}
            onClick={handleCommitToReceipt}
            className="w-full py-2.5 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            {editingItem ? 'Simpan Perubahan ke Struk' : '+ Tambah Barang Timbangan ke Struk'}
          </button>
        </div>
      )}
    </div>
  );
}
