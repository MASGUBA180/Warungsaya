import {
  AlertTriangle,
  ArrowRightLeft,
  Camera,
  Download,
  Edit3,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import {ChangeEvent, FormEvent, useEffect, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {compressImageFileToDataUrl} from '../../lib/imageHelpers';
import {formatGramsSummary} from '../../lib/scaleCalculator';
import {
  CATEGORY_FALLBACK_IMAGES,
  DEFAULT_WAREHOUSE_UNIT_SETTINGS,
  extractShortUnitWord,
  formatRupiah,
  formatShortDate,
  formatStockCountWithUnit,
  getDiscountReasonBadge,
  getExpiryDaysRemaining,
  getProductSellingMode,
  getRecommendedExpiryDiscountPct,
  getVariantDiscountPercent,
  getVariantStockGrams,
  isVariantDiscounted,
  ORDER_STATUS_LABELS,
  ProductSellingMode,
  resolveWarehouseUnitSettings,
  STORE_CATEGORIES,
  toSafeCsvCell,
  WAREHOUSE_UNIT_GROUP_LABELS,
} from '../../lib/storeData';
import type {
  Order,
  Product,
  ProductCategory,
  ProductVariant,
  StockMovement,
  StoreSettings,
  VariantDiscountReason,
  WarehouseUnitOption,
  WarehouseUnitOptionGroup,
  WarehouseUnitSettings,
} from '../../types/store';
import {BarcodeScannerModal} from './BarcodeScannerModal';

interface WarehouseTabProps {
  products: Product[];
  stockMovements: StockMovement[];
  orders?: Order[];
  settings?: StoreSettings | null;
  pendingSupplierCount?: number;
  onOpenSupplierTab?: () => void;
  authToken: string;
  onRefresh: () => Promise<void>;
}

function isExpiringSoon(expiryDate?: string): boolean {
  const days = getExpiryDaysRemaining(expiryDate);
  return days !== null && days <= 30;
}

export function WarehouseTab({
  products,
  stockMovements,
  orders = [],
  settings = null,
  pendingSupplierCount = 0,
  onOpenSupplierTab,
  authToken,
  onRefresh,
}: WarehouseTabProps) {
  const unitSettings = resolveWarehouseUnitSettings(settings?.unitSettings);
  const activeUnitOptions = unitSettings.options.filter((o) => o.enabled);
  const unitOptionGroups = (
    ['SEGAR_IKAT', 'ECERAN_SATUAN', 'GROSIR_DUS'] as WarehouseUnitOptionGroup[]
  )
    .map((group) => ({
      group,
      title: WAREHOUSE_UNIT_GROUP_LABELS[group],
      items: activeUnitOptions.filter((o) => o.group === group),
    }))
    .filter((g) => g.items.length > 0);
  const fallbackUnitOptions =
    activeUnitOptions.length > 0 ? activeUnitOptions : DEFAULT_WAREHOUSE_UNIT_SETTINGS.options;

  const [filterMode, setFilterMode] = useState<
    'ALL' | 'LOW' | 'EXPIRY' | 'DISCOUNTED' | 'NEGATIVE_MARGIN'
  >('ALL');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory>('Semua');
  const [sellingModeFilter, setSellingModeFilter] = useState<'ALL' | ProductSellingMode>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showShelfLabels, setShowShelfLabels] = useState(false);
  const [showUnitSettings, setShowUnitSettings] = useState(false);

  // Advanced Unit Settings Draft State
  const [unitDraft, setUnitDraft] = useState<WarehouseUnitSettings>(() =>
    resolveWarehouseUnitSettings(settings?.unitSettings)
  );
  const [savingUnitSettings, setSavingUnitSettings] = useState(false);
  const [customUnitLabel, setCustomUnitLabel] = useState('');
  const [customUnitShort, setCustomUnitShort] = useState('');
  const [customUnitGroup, setCustomUnitGroup] =
    useState<WarehouseUnitOptionGroup>('ECERAN_SATUAN');
  const [customUnitContentQty, setCustomUnitContentQty] = useState('');
  const [customUnitMinStock, setCustomUnitMinStock] = useState('');

  useEffect(() => {
    setUnitDraft(resolveWarehouseUnitSettings(settings?.unitSettings));
  }, [settings?.unitSettings]);

  // Add Product Form
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<Exclude<ProductCategory, 'Semua'>>('Sembako');
  const [newVariantLabel, setNewVariantLabel] = useState(
    unitSettings.defaultSellingMode === 'TIMBANG'
      ? 'Timbang (per kg)'
      : fallbackUnitOptions[0]?.label || '1 Pcs'
  );
  const [newSku, setNewSku] = useState('');
  const [newCostPrice, setNewCostPrice] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('');
  const [newMinStock, setNewMinStock] = useState(String(unitSettings.defaultMinStock));
  const [newExpiry, setNewExpiry] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newImage, setNewImage] = useState('');
  const [newSellByWeight, setNewSellByWeight] = useState(
    unitSettings.defaultSellingMode === 'TIMBANG'
  );
  const [prodError, setProdError] = useState('');
  const [savingProd, setSavingProd] = useState(false);

  // Edit product / variant / add variant inline state
  const [editProductTarget, setEditProductTarget] = useState<Product | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdCategory, setEditProdCategory] =
    useState<Exclude<ProductCategory, 'Semua'>>('Sembako');
  const [editProdDesc, setEditProdDesc] = useState('');
  const [editProdImage, setEditProdImage] = useState('');
  const [editProdSellByWeight, setEditProdSellByWeight] = useState(false);
  const [editProdPricePerKg, setEditProdPricePerKg] = useState('');
  const [editProdUnitLabel, setEditProdUnitLabel] = useState('1 Pcs');
  const [editProdUnitPrice, setEditProdUnitPrice] = useState('');

  const [editVariantTarget, setEditVariantTarget] = useState<{
    product: Product;
    variant: ProductVariant;
  } | null>(null);
  const [editVarLabel, setEditVarLabel] = useState('');
  const [editVarSku, setEditVarSku] = useState('');
  const [editVarCost, setEditVarCost] = useState('');
  const [editVarPrice, setEditVarPrice] = useState('');
  const [editVarMinStock, setEditVarMinStock] = useState('');
  const [editVarExpiry, setEditVarExpiry] = useState('');

  const [addVariantTarget, setAddVariantTarget] = useState<Product | null>(null);
  const [addVarLabel, setAddVarLabel] = useState('');
  const [addVarSku, setAddVarSku] = useState('');
  const [addVarCost, setAddVarCost] = useState('');
  const [addVarPrice, setAddVarPrice] = useState('');
  const [addVarStock, setAddVarStock] = useState('');
  const [addVarMinStock, setAddVarMinStock] = useState('4');
  const [addVarExpiry, setAddVarExpiry] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteVariantKey, setConfirmDeleteVariantKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  // Stock update inline modal state
  const [stockTarget, setStockTarget] = useState<{
    productId: string;
    productName: string;
    variantId: string;
    variantLabel: string;
    currentStock: number;
    sellByWeight?: boolean;
    stockGrams?: number;
  } | null>(null);
  const [stockType, setStockType] = useState<'MASUK' | 'OPNAME' | 'RUSAK'>('MASUK');
  const [stockQty, setStockQty] = useState('');
  const [stockNote, setStockNote] = useState('');
  const [recordExpense, setRecordExpense] = useState(true);
  const [savingStock, setSavingStock] = useState(false);
  const [pendingStockApproval, setPendingStockApproval] = useState<{
    productId: string;
    productName: string;
    variantId: string;
    variantLabel: string;
    type: 'OPNAME' | 'RUSAK';
    quantity: number;
    note: string;
    serverMessage: string;
  } | null>(null);
  const [stockApprovalReason, setStockApprovalReason] = useState('');
  const [submittingStockApproval, setSubmittingStockApproval] = useState(false);

  // Camera Barcode Scanner & Pecah Karung / Eceran conversion state
  const [scannerTarget, setScannerTarget] = useState<
    null | 'search' | 'newSku' | 'editVarSku' | 'addVarSku'
  >(null);
  const [convertTarget, setConvertTarget] = useState<Product | null>(null);
  const [convertFromVarId, setConvertFromVarId] = useState('');
  const [convertToVarId, setConvertToVarId] = useState('');
  const [convertSourceQty, setConvertSourceQty] = useState('1');
  const [convertRatio, setConvertRatio] = useState('10');
  const [convertNote, setConvertNote] = useState('');
  const [convertingStock, setConvertingStock] = useState(false);
  const [actionSuccess, setActionSuccess] = useState('');
  const [marginNotice, setMarginNotice] = useState('');

  // Discount Clearance / Price-Drop inline panel state
  const [discountTarget, setDiscountTarget] = useState<{
    product: Product;
    variant: ProductVariant;
  } | null>(null);
  const [discountReason, setDiscountReason] = useState<VariantDiscountReason>('NEAR_EXPIRY');
  const [discountInputMode, setDiscountInputMode] = useState<'PERCENT' | 'FIXED_PRICE'>('PERCENT');
  const [discountPercentInput, setDiscountPercentInput] = useState('20');
  const [discountFixedPriceInput, setDiscountFixedPriceInput] = useState('');
  const [discountNoteInput, setDiscountNoteInput] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);

  // Stock movement filtering & export state
  const [movementTypeFilter, setMovementTypeFilter] = useState<
    'ALL' | 'MASUK' | 'KELUAR' | 'OPNAME' | 'RETUR' | 'RUSAK'
  >('ALL');
  const [movementSearch, setMovementSearch] = useState('');
  const [showAllMovements, setShowAllMovements] = useState(false);

  const flatVariants = products.flatMap((p) =>
    p.variants.map((v) => {
      const expiryDaysLeft = getExpiryDaysRemaining(v.expiryDate);
      const discounted = isVariantDiscounted(v);
      return {
        product: p,
        variant: v,
        expiryDaysLeft,
        isLow: v.stock <= v.minStock,
        isExpiring: isExpiringSoon(v.expiryDate),
        isDiscounted: discounted,
        discountPct: getVariantDiscountPercent(v),
        isNegativeMargin: (v.costPrice ?? 0) > 0 && (v.costPrice ?? 0) >= v.price,
      };
    })
  );

  const totalPackageUnitsStock = flatVariants.reduce(
    (sum, r) => (r.product.sellByWeight ? sum : sum + r.variant.stock),
    0
  );
  const totalWeighedGrams = flatVariants.reduce(
    (sum, r) => (r.product.sellByWeight ? sum + getVariantStockGrams(r.variant) : sum),
    0
  );
  const totalCapitalValuation = flatVariants.reduce(
    (sum, r) => sum + r.variant.stock * (r.variant.costPrice ?? Math.round(r.variant.price * 0.85)),
    0
  );
  const totalRetailValuation = flatVariants.reduce(
    (sum, r) => sum + r.variant.stock * r.variant.price,
    0
  );

  const expiringCount = flatVariants.filter((r) => r.isExpiring).length;
  const expiringCapitalAtRisk = flatVariants
    .filter((r) => r.isExpiring && r.variant.stock > 0)
    .reduce(
      (sum, r) => sum + r.variant.stock * (r.variant.costPrice ?? Math.round(r.variant.price * 0.85)),
      0
    );
  const discountedCount = flatVariants.filter((r) => r.isDiscounted).length;
  const negativeMarginCount = flatVariants.filter((r) => r.isNegativeMargin).length;
  const q = searchQuery.trim().toLowerCase();
  const visibleRows = flatVariants.filter((r) => {
    if (categoryFilter !== 'Semua' && r.product.category !== categoryFilter) return false;
    if (sellingModeFilter !== 'ALL' && getProductSellingMode(r.product) !== sellingModeFilter) {
      return false;
    }
    if (filterMode === 'LOW' && !r.isLow) return false;
    if (filterMode === 'EXPIRY' && !r.isExpiring) return false;
    if (filterMode === 'DISCOUNTED' && !r.isDiscounted) return false;
    if (filterMode === 'NEGATIVE_MARGIN' && !r.isNegativeMargin) return false;
    if (
      q &&
      !r.product.name.toLowerCase().includes(q) &&
      !r.variant.label.toLowerCase().includes(q) &&
      !(r.variant.sku || '').toLowerCase().includes(q) &&
      !r.product.category.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const movSearchNorm = movementSearch.trim().toLowerCase();
  const filteredMovements = stockMovements.filter((m) => {
    if (movementTypeFilter !== 'ALL' && m.type !== movementTypeFilter) return false;
    if (
      movSearchNorm &&
      !m.productName.toLowerCase().includes(movSearchNorm) &&
      !m.variantLabel.toLowerCase().includes(movSearchNorm) &&
      !m.note.toLowerCase().includes(movSearchNorm) &&
      !m.actorName.toLowerCase().includes(movSearchNorm)
    ) {
      return false;
    }
    return true;
  });

  const handleExportInventoryCsv = () => {
    const header = [
      'Kategori',
      'Produk',
      'Kemasan',
      'SKU',
      'Harga Modal',
      'Harga Jual',
      'Margin (Rp)',
      'Stok',
      'Min Stok',
      'Kedaluwarsa',
    ];
    const rows = visibleRows.map(({product, variant}) => {
      const cost = variant.costPrice ?? Math.round(variant.price * 0.85);
      return [
        product.category,
        product.name,
        variant.label,
        variant.sku || '',
        cost,
        variant.price,
        variant.price - cost,
        variant.stock,
        variant.minStock,
        variant.expiryDate || '',
      ];
    });
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inventaris-stok-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportMovementsCsv = () => {
    const header = ['Waktu', 'Jenis', 'Produk', 'Kemasan', 'Perubahan', 'Keterangan', 'Petugas'];
    const rows = filteredMovements.map((m) => [
      m.createdAt,
      m.type,
      m.productName,
      m.variantLabel,
      m.quantityDelta,
      m.note,
      m.actorName,
    ]);
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pergerakan-stok-gudang-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'NEW' | 'EDIT'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (target === 'NEW') {
      setProdError('');
    } else {
      setActionError('');
    }
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 640, 0.72, 180_000);
      if (target === 'NEW') {
        setNewImage(dataUrl);
      } else {
        setEditProdImage(dataUrl);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memproses foto produk. Gunakan format JPG, PNG, atau WebP.';
      if (target === 'NEW') {
        setProdError(msg);
      } else {
        setActionError(msg);
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleAddProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProdError('');
    setMarginNotice('');
    setSavingProd(true);
    try {
      const res = await apiFetch<{product?: Product; error?: string; marginWarning?: string}>(
        '/api/ops/products',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            name: newName.trim(),
            category: newCategory,
            variantLabel: newSellByWeight ? newVariantLabel.trim() || 'Curah / kg' : newVariantLabel.trim() || 'Satuan',
            sku: newSku.trim() || undefined,
            costPrice: Number(newCostPrice || 0),
            price: Number(newPrice || 0),
            stock: Number(newStock || 0),
            minStock: Math.max(0, Math.floor(Number(newMinStock || unitSettings.defaultMinStock))),
            expiryDate: newExpiry.trim() || undefined,
            description: newDesc.trim(),
            image: newImage || undefined,
            sellByWeight: newSellByWeight,
            pricePerKg: newSellByWeight ? Number(newPrice || 0) : undefined,
          }),
        }
      );
      if (!res.ok) {
        setProdError(res.data.error || 'Gagal menambah produk.');
        return;
      }
      if (res.data.marginWarning) {
        setMarginNotice(res.data.marginWarning);
      }
      const isDefaultWeigh = unitSettings.defaultSellingMode === 'TIMBANG';
      setNewName('');
      setNewVariantLabel(
        isDefaultWeigh ? 'Timbang (per kg)' : fallbackUnitOptions[0]?.label || '1 Pcs'
      );
      setNewSku('');
      setNewCostPrice('');
      setNewPrice('');
      setNewStock('');
      setNewMinStock(String(unitSettings.defaultMinStock));
      setNewExpiry('');
      setNewDesc('');
      setNewImage('');
      setNewSellByWeight(isDefaultWeigh);
      setShowAddProduct(false);
      await onRefresh();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      try {
        const parsed = JSON.parse(raw) as {error?: string; path?: string};
        setProdError(
          `Gagal menyimpan produk (${parsed.path || 'products'}): ${parsed.error || raw}`
        );
      } catch {
        setProdError(`Gagal menyimpan produk: ${raw}`);
      }
    } finally {
      setSavingProd(false);
    }
  };

  const handleToggleUnitOption = (id: string) => {
    setUnitDraft((prev) => ({
      ...prev,
      options: prev.options.map((opt) =>
        opt.id === id ? {...opt, enabled: !opt.enabled} : opt
      ),
    }));
  };

  const handleUpdateUnitOptionField = (
    id: string,
    patch: Partial<WarehouseUnitOption>
  ) => {
    setUnitDraft((prev) => ({
      ...prev,
      options: prev.options.map((opt) => (opt.id === id ? {...opt, ...patch} : opt)),
    }));
  };

  const handleRemoveCustomUnit = (id: string) => {
    setUnitDraft((prev) => ({
      ...prev,
      options: prev.options.filter((opt) => opt.id !== id),
    }));
  };

  const handleAddCustomUnitOption = () => {
    const label = customUnitLabel.trim();
    if (label.length < 2) {
      setActionError('Nama satuan kustom minimal 2 karakter (misalnya: 1 Lembar atau 1 Lusin).');
      return;
    }
    if (
      unitDraft.options.some(
        (opt) => opt.label.trim().toLowerCase() === label.toLowerCase()
      )
    ) {
      setActionError(`Satuan "${label}" sudah ada di daftar.`);
      return;
    }
    const shortUnit =
      customUnitShort.trim().toLowerCase() || extractShortUnitWord(label, unitDraft.options);
    const parsedContent = Number(customUnitContentQty);
    const parsedMin = Number(customUnitMinStock);
    const newOpt: WarehouseUnitOption = {
      id: `custom-${Date.now().toString(36)}`,
      label,
      shortUnit,
      group: customUnitGroup,
      enabled: true,
      defaultContentQty:
        customUnitContentQty.trim() !== '' && Number.isFinite(parsedContent) && parsedContent >= 2
          ? Math.min(1000, Math.round(parsedContent))
          : undefined,
      defaultMinStock:
        customUnitMinStock.trim() !== '' && Number.isFinite(parsedMin) && parsedMin >= 0
          ? Math.min(500, Math.round(parsedMin))
          : undefined,
      isBuiltIn: false,
    };
    setUnitDraft((prev) => ({
      ...prev,
      options: [...prev.options, newOpt],
    }));
    setCustomUnitLabel('');
    setCustomUnitShort('');
    setCustomUnitContentQty('');
    setCustomUnitMinStock('');
    setActionError('');
  };

  const handleSaveUnitSettings = async (e: FormEvent) => {
    e.preventDefault();
    setActionError('');
    setActionSuccess('');
    if (!unitDraft.options.some((o) => o.enabled)) {
      setActionError('Minimal aktifkan 1 opsi satuan produk sebelum menyimpan.');
      return;
    }
    setSavingUnitSettings(true);
    try {
      const res = await apiFetch<{unitSettings?: WarehouseUnitSettings; error?: string}>(
        '/api/ops/warehouse/unit-settings',
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(unitDraft),
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal menyimpan pengaturan satuan produk.');
        return;
      }
      setActionSuccess(
        'Pengaturan lanjutan opsi satuan produk berhasil disimpan dan langsung aktif di gudang, kasir, dan katalog.'
      );
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menyimpan pengaturan satuan.');
    } finally {
      setSavingUnitSettings(false);
    }
  };

  const handleResetUnitSettingsDraft = () => {
    setUnitDraft(resolveWarehouseUnitSettings(DEFAULT_WAREHOUSE_UNIT_SETTINGS));
    setActionError('');
  };

  const handleSaveEditProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!editProductTarget) return;
    setActionError('');
    try {
      const parsedPricePerKg = Number(editProdPricePerKg || 0);
      const parsedUnitPrice = Number(editProdUnitPrice || 0);
      const res = await apiFetch<{error?: string}>(`/api/ops/products/${editProductTarget.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: editProdName.trim(),
          category: editProdCategory,
          description: editProdDesc.trim(),
          image: editProdImage || undefined,
          sellByWeight: editProdSellByWeight,
          defaultUnitLabel: !editProdSellByWeight ? editProdUnitLabel.trim() || undefined : undefined,
          unitPrice:
            !editProdSellByWeight && parsedUnitPrice >= 500
              ? Math.round(parsedUnitPrice)
              : undefined,
          pricePerKg:
            editProdSellByWeight && parsedPricePerKg >= 500
              ? Math.round(parsedPricePerKg)
              : undefined,
        }),
      });
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal mengubah info produk.');
        return;
      }
      setEditProductTarget(null);
      setEditProdImage('');
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menyimpan perubahan produk.');
    }
  };

  const handleSaveEditVariant = async (e: FormEvent) => {
    e.preventDefault();
    if (!editVariantTarget) return;
    setActionError('');
    setMarginNotice('');
    try {
      const res = await apiFetch<{error?: string; marginWarning?: string}>(
        `/api/ops/products/${editVariantTarget.product.id}/variant/${editVariantTarget.variant.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            label: editVarLabel.trim(),
            sku: editVarSku.trim(),
            costPrice: Number(editVarCost || 0),
            price: Number(editVarPrice || 0),
            minStock: Number(editVarMinStock || 0),
            expiryDate: editVarExpiry.trim(),
          }),
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal memperbarui harga/kemasan varian.');
        return;
      }
      if (res.data.marginWarning) {
        setMarginNotice(res.data.marginWarning);
      }
      setEditVariantTarget(null);
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat memperbarui varian.');
    }
  };

  const handleSaveNewVariant = async (e: FormEvent) => {
    e.preventDefault();
    if (!addVariantTarget) return;
    setActionError('');
    setMarginNotice('');
    try {
      const res = await apiFetch<{error?: string; marginWarning?: string}>(
        `/api/ops/products/${addVariantTarget.id}/variants`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            label: addVarLabel.trim(),
            sku: addVarSku.trim() || undefined,
            costPrice: Number(addVarCost || 0),
            price: Number(addVarPrice || 0),
            stock: Number(addVarStock || 0),
            minStock: Number(addVarMinStock || 4),
            expiryDate: addVarExpiry.trim() || undefined,
          }),
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal menambah kemasan baru.');
        return;
      }
      if (res.data.marginWarning) {
        setMarginNotice(res.data.marginWarning);
      }
      setAddVariantTarget(null);
      setAddVarLabel('');
      setAddVarSku('');
      setAddVarCost('');
      setAddVarPrice('');
      setAddVarStock('');
      setAddVarExpiry('');
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menambah kemasan baru.');
    }
  };

  const handleDeleteVariant = async (productId: string, variantId: string) => {
    setActionError('');
    try {
      const res = await apiFetch<{error?: string}>(
        `/api/ops/products/${productId}/variant/${variantId}`,
        {
          method: 'DELETE',
          headers: {Authorization: `Bearer ${authToken}`},
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal menghapus varian kemasan.');
        return;
      }
      setConfirmDeleteVariantKey(null);
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menghapus varian.');
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    setActionError('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/products/${productId}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${authToken}`},
      });
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal menghapus produk.');
        return;
      }
      setConfirmDeleteId(null);
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menghapus produk.');
    }
  };

  const handleSubmitStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setActionError('');
    setActionSuccess('');
    setPendingStockApproval(null);
    setSavingStock(true);
    try {
      const numericQty = Number(stockQty);
      const res = await apiFetch<{error?: string; requiresApproval?: boolean}>('/api/ops/stock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          productId: stockTarget.productId,
          variantId: stockTarget.variantId,
          type: stockType,
          quantity: numericQty,
          note: stockNote.trim(),
          recordExpense: stockType === 'MASUK' && recordExpense,
        }),
      });
      if (!res.ok) {
        if (
          res.status === 403 &&
          res.data.requiresApproval &&
          (stockType === 'OPNAME' || stockType === 'RUSAK')
        ) {
          setPendingStockApproval({
            productId: stockTarget.productId,
            productName: stockTarget.productName,
            variantId: stockTarget.variantId,
            variantLabel: stockTarget.variantLabel,
            type: stockType,
            quantity: numericQty,
            note: stockNote.trim(),
            serverMessage:
              res.data.error ||
              'Penyesuaian stok skala besar memerlukan persetujuan Pemilik atau Direktur.',
          });
          setStockApprovalReason(stockNote.trim());
          return;
        }
        setActionError(res.data.error || 'Gagal menyimpan perubahan stok.');
        return;
      }
      setStockTarget(null);
      setStockQty('');
      setStockNote('');
      setPendingStockApproval(null);
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menyimpan perubahan stok.');
    } finally {
      setSavingStock(false);
    }
  };

  const handleRequestStockApproval = async () => {
    if (!pendingStockApproval) return;
    const reason = stockApprovalReason.trim() || pendingStockApproval.note;
    if (reason.length < 4) {
      setActionError('Mohon isi alasan penyesuaian stok minimal 4 karakter untuk Pemilik.');
      return;
    }
    setActionError('');
    setSubmittingStockApproval(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          actionType: 'KOREKSI_STOK_BESAR',
          targetId: `${pendingStockApproval.productId}:${pendingStockApproval.variantId}`,
          targetLabel: `${pendingStockApproval.productName} (${pendingStockApproval.variantLabel}) · ${pendingStockApproval.type} ${pendingStockApproval.quantity}`,
          reason,
          payload: {
            productId: pendingStockApproval.productId,
            variantId: pendingStockApproval.variantId,
            type: pendingStockApproval.type,
            quantity: pendingStockApproval.quantity,
            note: reason,
          },
        }),
      });
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal mengirim pengajuan persetujuan koreksi stok.');
        return;
      }
      setPendingStockApproval(null);
      setStockTarget(null);
      setStockQty('');
      setStockNote('');
      setStockApprovalReason('');
      setActionSuccess(
        'Pengajuan koreksi stok skala besar berhasil dikirim ke Antrean Persetujuan Pemilik.'
      );
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat mengajukan persetujuan stok.');
    } finally {
      setSubmittingStockApproval(false);
    }
  };

  const handleOpenConvert = (product: Product, preferredSourceVariantId?: string) => {
    if (product.variants.length < 2) return;
    const source =
      product.variants.find((v) => v.id === preferredSourceVariantId) ||
      product.variants[product.variants.length - 1];
    const target =
      product.variants.find((v) => v.id !== source.id) || product.variants[0];
    const matchedOpt = unitSettings.options.find(
      (o) => o.label.trim().toLowerCase() === source.label.trim().toLowerCase()
    );
    setConvertTarget(product);
    setConvertFromVarId(source.id);
    setConvertToVarId(target.id);
    setConvertSourceQty('1');
    setConvertRatio(String(matchedOpt?.defaultContentQty ?? 10));
    setConvertNote('');
    setActionError('');
    setActionSuccess('');
  };

  const handleSubmitConvert = async (e: FormEvent) => {
    e.preventDefault();
    if (!convertTarget) return;
    setActionError('');
    setActionSuccess('');
    setConvertingStock(true);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/stock/convert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          productId: convertTarget.id,
          sourceVariantId: convertFromVarId,
          targetVariantId: convertToVarId,
          sourceQty: Number(convertSourceQty),
          targetPerSource: Number(convertRatio),
          note: convertNote.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal memecah kemasan stok.');
        return;
      }
      const fromLabel =
        convertTarget.variants.find((v) => v.id === convertFromVarId)?.label || 'Kemasan Besar';
      const toLabel =
        convertTarget.variants.find((v) => v.id === convertToVarId)?.label || 'Eceran';
      const addedQty = Math.max(0, Number(convertSourceQty) * Number(convertRatio));
      setActionSuccess(
        `Berhasil pecah stok ${convertTarget.name}: -${convertSourceQty} (${fromLabel}) → +${addedQty} (${toLabel}).`
      );
      setConvertTarget(null);
      await onRefresh();
    } catch {
      setActionError('Gagal terhubung ke server saat konversi stok.');
    } finally {
      setConvertingStock(false);
    }
  };

  const handleOpenDiscountPanel = (
    product: Product,
    variant: ProductVariant,
    preferredReason?: VariantDiscountReason
  ) => {
    const daysLeft = getExpiryDaysRemaining(variant.expiryDate);
    const defaultReason: VariantDiscountReason =
      preferredReason ||
      variant.discountReason ||
      (daysLeft !== null && daysLeft <= 30 ? 'NEAR_EXPIRY' : 'PRICE_DROP');
    const normalBase =
      typeof variant.compareAtPrice === 'number' && variant.compareAtPrice > variant.price
        ? variant.compareAtPrice
        : variant.price;
    const initialPct = isVariantDiscounted(variant)
      ? getVariantDiscountPercent(variant)
      : defaultReason === 'NEAR_EXPIRY'
        ? getRecommendedExpiryDiscountPct(daysLeft)
        : 10;
    const computedFixed = Math.max(
      500,
      Math.min(normalBase - 100, Math.round((normalBase * (100 - initialPct)) / 100 / 100) * 100)
    );
    setDiscountTarget({product, variant});
    setDiscountReason(defaultReason);
    setDiscountInputMode(isVariantDiscounted(variant) ? 'FIXED_PRICE' : 'PERCENT');
    setDiscountPercentInput(String(initialPct));
    setDiscountFixedPriceInput(
      String(isVariantDiscounted(variant) ? variant.price : computedFixed)
    );
    setDiscountNoteInput(
      variant.discountNote ||
        (defaultReason === 'NEAR_EXPIRY'
          ? 'Cuci gudang stok mendekati kadaluarsa'
          : defaultReason === 'PRICE_DROP'
            ? 'Penyesuaian harga pasar sedang turun'
            : 'Promo khusus toko')
    );
    setActionError('');
    setActionSuccess('');
  };

  const handleApplyDiscount = async (e: FormEvent) => {
    e.preventDefault();
    if (!discountTarget) return;
    setActionError('');
    setActionSuccess('');
    setMarginNotice('');
    setSavingDiscount(true);
    try {
      const value =
        discountInputMode === 'PERCENT'
          ? Number(discountPercentInput || 0)
          : Number(discountFixedPriceInput || 0);
      const res = await apiFetch<{error?: string; marginWarning?: string}>(
        `/api/ops/products/${discountTarget.product.id}/variant/${discountTarget.variant.id}/discount`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            mode: 'APPLY',
            discountType: discountInputMode,
            discountValue: value,
            reason: discountReason,
            note: discountNoteInput.trim() || undefined,
          }),
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal menerapkan diskon produk.');
        return;
      }
      if (res.data.marginWarning) {
        setMarginNotice(res.data.marginWarning);
      }
      setActionSuccess(
        `Diskon untuk ${discountTarget.product.name} (${discountTarget.variant.label}) berhasil diterapkan ke etalase & kasir.`
      );
      setDiscountTarget(null);
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat menerapkan diskon.');
    } finally {
      setSavingDiscount(false);
    }
  };

  const handleRestoreNormalPrice = async (product: Product, variant: ProductVariant) => {
    setActionError('');
    setActionSuccess('');
    setMarginNotice('');
    try {
      const res = await apiFetch<{error?: string; marginWarning?: string}>(
        `/api/ops/products/${product.id}/variant/${variant.id}/discount`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({mode: 'RESTORE'}),
        }
      );
      if (!res.ok) {
        setActionError(res.data.error || 'Gagal memulihkan harga normal.');
        return;
      }
      if (res.data.marginWarning) {
        setMarginNotice(res.data.marginWarning);
      }
      setActionSuccess(
        `Harga ${product.name} (${variant.label}) dikembalikan ke harga normal ${formatRupiah(
          variant.compareAtPrice || variant.price
        )}.`
      );
      if (discountTarget?.variant.id === variant.id) {
        setDiscountTarget(null);
      }
      await onRefresh();
    } catch {
      setActionError('Gagal menghubungi server saat memulihkan harga normal.');
    }
  };

  const [packingId, setPackingId] = useState<string | null>(null);

  const onlinePackingOrders = orders.filter(
    (o) => o.source === 'ONLINE' && (o.status === 'MENUNGGU' || o.status === 'DISIAPKAN')
  );

  const handleMarkOrderPrepared = async (orderId: string) => {
    setPackingId(orderId);
    setActionError('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({status: 'DISIAPKAN'}),
      });
      if (res.ok) {
        await onRefresh();
      } else {
        setActionError(res.data.error || 'Gagal menandai pesanan siap antar/ambil.');
      }
    } catch {
      setActionError('Gagal menghubungi server saat memproses antrean gudang.');
    } finally {
      setPackingId(null);
    }
  };

  const newPriceNum = Number(newPrice || 0);
  const newCostNum = Number(newCostPrice || 0);
  const newMarginRp = newPriceNum > 0 ? newPriceNum - newCostNum : 0;
  const newMarginPct = newPriceNum > 0 ? Math.round((newMarginRp / newPriceNum) * 100) : 0;

  const editVarPriceNum = Number(editVarPrice || 0);
  const editVarCostNum = Number(editVarCost || 0);
  const editMarginRp = editVarPriceNum > 0 ? editVarPriceNum - editVarCostNum : 0;
  const editMarginPct =
    editVarPriceNum > 0 ? Math.round((editMarginRp / editVarPriceNum) * 100) : 0;

  const hideWhilePrintingShelf = showShelfLabels ? 'print:hidden' : '';

  return (
    <div className="space-y-8">
      {/* Ringkasan Valuasi Inventaris */}
      <div className={`grid grid-cols-2 lg:grid-cols-4 gap-4 ${hideWhilePrintingShelf}`}>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Varian Aktif</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {flatVariants.length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Stok Kemasan &amp; Timbang</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {totalPackageUnitsStock.toLocaleString('id-ID')} unit
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
            Timbang: {formatGramsSummary(totalWeighedGrams).compactWeightLabel}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Estimasi Nilai Modal Gudang</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {formatRupiah(totalCapitalValuation)}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Estimasi Nilai Jual</p>
          <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {formatRupiah(totalRetailValuation)}
          </p>
        </div>
      </div>

      {pendingSupplierCount > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-950 dark:text-amber-200">
            Ada <strong className="tabular-price">{pendingSupplierCount}</strong> kiriman barang dari
            pemasok menunggu verifikasi masuk stok gudang.
          </p>
          {onOpenSupplierTab && (
            <button
              type="button"
              onClick={onOpenSupplierTab}
              className="px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
            >
              Buka Terima Pemasok
            </button>
          )}
        </div>
      )}

      {expiringCount > 0 && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-red-900 dark:text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p>
                Perhatian: <strong className="tabular-price">{expiringCount}</strong> varian barang
                mendekati atau melewati tanggal kedaluwarsa (≤ 30 hari).
              </p>
              {expiringCapitalAtRisk > 0 && (
                <p className="text-[11px] text-red-800/90 dark:text-red-300/90 mt-0.5 tabular-price">
                  Nilai modal stok berisiko: <strong>{formatRupiah(expiringCapitalAtRisk)}</strong> —
                  segera beri diskon cuci gudang agar tidak rugi penuh.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilterMode('EXPIRY')}
            className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-red-800 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 cursor-pointer whitespace-nowrap"
          >
            Lihat &amp; Diskon Barang Exp
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${hideWhilePrintingShelf}`}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            Semua Stok ({flatVariants.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('LOW')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
              filterMode === 'LOW'
                ? 'bg-amber-700 text-white'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            Stok Menipis ({flatVariants.filter((r) => r.isLow).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('EXPIRY')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
              filterMode === 'EXPIRY'
                ? 'bg-red-700 text-white'
                : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            Cek Kedaluwarsa ({expiringCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('DISCOUNTED')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
              filterMode === 'DISCOUNTED'
                ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                : discountedCount > 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <Percent className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Diskon Aktif ({discountedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('NEGATIVE_MARGIN')}
            className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer ${
              filterMode === 'NEGATIVE_MARGIN'
                ? 'bg-red-700 text-white'
                : negativeMarginCount > 0
                  ? 'bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            Margin Negatif ({negativeMarginCount})
          </button>
          <select
            aria-label="Filter kategori gudang"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ProductCategory)}
            className="px-3 py-2 min-h-[38px] text-xs font-medium bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 rounded-lg"
          >
            {STORE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Semua' ? 'Semua Kategori' : cat}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter cara hitung satuan gudang"
            value={sellingModeFilter}
            onChange={(e) => setSellingModeFilter(e.target.value as 'ALL' | ProductSellingMode)}
            className="px-3 py-2 min-h-[38px] text-xs font-medium bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 rounded-lg"
          >
            <option value="ALL">Semua Hitungan</option>
            <option value="IKAT_SEGAR">Per Ikat / Sisir / Papan</option>
            <option value="KEMASAN">Per Pcs / Bungkus / Dus</option>
            <option value="TIMBANG">Timbangan (Ons / Kg)</option>
          </select>
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari produk atau SKU..."
                aria-label="Cari produk atau SKU"
                className="pl-8 pr-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-200 dark:border-zinc-700 rounded-lg w-40 sm:w-48"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerTarget('search')}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Scan SKU</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowUnitSettings((v) => {
                const next = !v;
                if (next) {
                  setUnitDraft(resolveWarehouseUnitSettings(settings?.unitSettings));
                }
                return next;
              });
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              showUnitSettings
                ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showUnitSettings ? 'Tutup Pengaturan Satuan' : 'Pengaturan Satuan'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShelfLabels((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              showShelfLabels
                ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showShelfLabels ? 'Tutup Label Rak' : 'Label Harga Rak'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowAddProduct((v) => {
                const next = !v;
                if (next) {
                  const isWeigh = unitSettings.defaultSellingMode === 'TIMBANG';
                  setNewSellByWeight(isWeigh);
                  setNewVariantLabel(
                    isWeigh ? 'Timbang (per kg)' : fallbackUnitOptions[0]?.label || '1 Pcs'
                  );
                  setNewMinStock(String(unitSettings.defaultMinStock));
                }
                return next;
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{showAddProduct ? 'Tutup Form Produk' : 'Tambah Produk Baru'}</span>
          </button>
        </div>
      </div>

      {/* Advanced Warehouse Unit Options Settings Panel */}
      {showUnitSettings && (
        <form
          onSubmit={handleSaveUnitSettings}
          className="bg-white dark:bg-zinc-900 border border-emerald-300 dark:border-emerald-900 rounded-xl p-5 space-y-5 print:hidden"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Pengaturan Lanjutan Opsi Satuan Produk Warung</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Atur satuan yang tampil di form gudang (seperti <strong>1 Ikat</strong>,{' '}
                <strong>1 Lembar</strong>, <strong>1 Dus</strong>), singkatan stok, rasio isi
                grosir untuk Pecah Stok, serta batas minimal stok default.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetUnitSettingsDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Standar Warung</span>
            </button>
          </div>

          {/* Default Selling Mode & Default Min Stock */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
            <div>
              <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5">
                Mode Bawaan Saat Tambah Produk Baru
              </span>
              <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setUnitDraft((prev) => ({...prev, defaultSellingMode: 'UNIT'}))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    unitDraft.defaultSellingMode === 'UNIT'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Per Pcs / Ikat / Lembar / Dus
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setUnitDraft((prev) => ({...prev, defaultSellingMode: 'TIMBANG'}))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    unitDraft.defaultSellingMode === 'TIMBANG'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Timbangan (Ons / Kg)
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="unit-default-min"
                className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Batas Min. Stok Aman Default (jika produk baru tidak mengisi khusus)
              </label>
              <input
                id="unit-default-min"
                type="number"
                min={0}
                max={200}
                value={unitDraft.defaultMinStock}
                onChange={(e) =>
                  setUnitDraft((prev) => ({
                    ...prev,
                    defaultMinStock: Math.max(
                      0,
                      Math.min(200, Math.round(Number(e.target.value || 0)))
                    ),
                  }))
                }
                className="w-36 px-3 py-1.5 text-sm tabular-price bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          {/* Grouped Unit Options Editor */}
          <div className="space-y-4">
            {(['SEGAR_IKAT', 'ECERAN_SATUAN', 'GROSIR_DUS'] as WarehouseUnitOptionGroup[]).map(
              (grp) => {
                const items = unitDraft.options.filter((o) => o.group === grp);
                return (
                  <div
                    key={grp}
                    className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                        {WAREHOUSE_UNIT_GROUP_LABELS[grp]}
                      </h4>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                        {items.filter((i) => i.enabled).length}/{items.length} aktif
                      </span>
                    </div>
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {items.length === 0 ? (
                        <p className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                          Belum ada satuan di kelompok ini.
                        </p>
                      ) : (
                        items.map((opt) => (
                          <div
                            key={opt.id}
                            className={`px-4 py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs ${
                              opt.enabled
                                ? 'bg-white dark:bg-zinc-900'
                                : 'bg-zinc-50/70 dark:bg-zinc-950/50 opacity-70'
                            }`}
                          >
                            <label className="md:col-span-4 flex items-center gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={opt.enabled}
                                onChange={() => handleToggleUnitOption(opt.id)}
                                className="rounded border-zinc-300 text-[#14532D] focus:ring-[#14532D]"
                              />
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {opt.label}
                              </span>
                              {!opt.isBuiltIn && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 text-[10px] font-semibold">
                                  Kustom
                                </span>
                              )}
                            </label>

                            <div className="md:col-span-3 flex items-center gap-1.5">
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                Singkatan:
                              </span>
                              <input
                                type="text"
                                value={opt.shortUnit}
                                maxLength={14}
                                onChange={(e) =>
                                  handleUpdateUnitOptionField(opt.id, {
                                    shortUnit: e.target.value.toLowerCase(),
                                  })
                                }
                                aria-label={`Singkatan stok untuk ${opt.label}`}
                                className="w-full px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                              />
                            </div>

                            <div className="md:col-span-2 flex items-center gap-1.5">
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                Isi Default:
                              </span>
                              <input
                                type="number"
                                min={2}
                                max={1000}
                                placeholder="—"
                                value={opt.defaultContentQty ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const num = Number(raw);
                                  handleUpdateUnitOptionField(opt.id, {
                                    defaultContentQty:
                                      raw !== '' && Number.isFinite(num) && num >= 2
                                        ? Math.min(1000, Math.round(num))
                                        : undefined,
                                  });
                                }}
                                aria-label={`Isi default konversi untuk ${opt.label}`}
                                className="w-16 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                              />
                            </div>

                            <div className="md:col-span-2 flex items-center gap-1.5">
                              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                                Min. Stok:
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={500}
                                placeholder={String(unitDraft.defaultMinStock)}
                                value={opt.defaultMinStock ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const num = Number(raw);
                                  handleUpdateUnitOptionField(opt.id, {
                                    defaultMinStock:
                                      raw !== '' && Number.isFinite(num) && num >= 0
                                        ? Math.min(500, Math.round(num))
                                        : undefined,
                                  });
                                }}
                                aria-label={`Minimal stok default untuk ${opt.label}`}
                                className="w-16 px-2 py-1 text-xs tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                              />
                            </div>

                            <div className="md:col-span-1 flex justify-end">
                              {!opt.isBuiltIn && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCustomUnit(opt.id)}
                                  aria-label={`Hapus satuan kustom ${opt.label}`}
                                  className="p-1.5 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>

          {/* Add Custom Unit Option Inline Builder */}
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 p-4 space-y-3">
            <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
              Tambah Opsi Satuan Kustom Warung (contoh: 1 Lembar, 1 Lusin, 1 Bal, 1 Krat)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div className="lg:col-span-2">
                <label htmlFor="cu-label" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                  Nama Satuan
                </label>
                <input
                  id="cu-label"
                  type="text"
                  value={customUnitLabel}
                  onChange={(e) => setCustomUnitLabel(e.target.value)}
                  placeholder="Contoh: 1 Lusin / 1 Bal"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cu-short" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                  Singkatan Stok
                </label>
                <input
                  id="cu-short"
                  type="text"
                  value={customUnitShort}
                  onChange={(e) => setCustomUnitShort(e.target.value)}
                  placeholder="lsn / bal"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cu-group" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                  Kelompok
                </label>
                <select
                  id="cu-group"
                  value={customUnitGroup}
                  onChange={(e) =>
                    setCustomUnitGroup(e.target.value as WarehouseUnitOptionGroup)
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  {(['SEGAR_IKAT', 'ECERAN_SATUAN', 'GROSIR_DUS'] as WarehouseUnitOptionGroup[]).map(
                    (g) => (
                      <option key={g} value={g}>
                        {WAREHOUSE_UNIT_GROUP_LABELS[g]}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label htmlFor="cu-qty" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Isi (Ops)
                  </label>
                  <input
                    id="cu-qty"
                    type="number"
                    min={2}
                    max={1000}
                    value={customUnitContentQty}
                    onChange={(e) => setCustomUnitContentQty(e.target.value)}
                    placeholder="12"
                    className="w-full px-2 py-1.5 text-xs tabular-price bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cu-min" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Min (Ops)
                  </label>
                  <input
                    id="cu-min"
                    type="number"
                    min={0}
                    max={500}
                    value={customUnitMinStock}
                    onChange={(e) => setCustomUnitMinStock(e.target.value)}
                    placeholder="3"
                    className="w-full px-2 py-1.5 text-xs tabular-price bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddCustomUnitOption}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-[#14532D] text-[#14532D] dark:text-emerald-300 dark:border-emerald-600 bg-white dark:bg-zinc-900 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Satuan</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Total aktif:{' '}
              <strong className="text-zinc-900 dark:text-zinc-100 tabular-price">
                {unitDraft.options.filter((o) => o.enabled).length} satuan
              </strong>
              . Perubahan langsung dipakai pada tombol pilihan cepat produk, Pecah Stok, dan tampilan stok.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowUnitSettings(false)}
                className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={savingUnitSettings}
                className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
              >
                {savingUnitSettings ? 'Menyimpan...' : 'Simpan Pengaturan Satuan'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Printable Shelf Price Labels Panel */}
      {showShelfLabels && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4 print:border-0 print:p-0 print:bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Pratinjau Label Harga Rak Minimarket ({visibleRows.length} item)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Sesuai filter kategori/pencarian aktif. Klik Cetak Label untuk menempel di rak etalase.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cetak Label Rak</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 print:grid-cols-3 print:gap-2">
            {visibleRows.map(({product, variant, isDiscounted, discountPct}) => {
              const badge = isDiscounted ? getDiscountReasonBadge(variant.discountReason) : null;
              return (
                <div
                  key={`tag-${product.id}-${variant.id}`}
                  className="border-2 border-zinc-800 dark:border-zinc-600 rounded-lg p-3 bg-white text-zinc-900 flex flex-col justify-between gap-2 print:border-black print:break-inside-avoid"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                          {product.category}
                        </p>
                        {badge && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold uppercase">
                            {badge.shortLabel} -{discountPct}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-zinc-900 leading-snug line-clamp-2 mt-0.5">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-zinc-600">{variant.label}</p>
                    </div>
                    <span className="text-[10px] font-bold text-[#14532D] shrink-0">TDJ</span>
                  </div>
                  <div className="pt-2 border-t border-dashed border-zinc-300 flex items-end justify-between gap-2">
                    <span className="font-mono text-[10px] text-zinc-500">
                      {variant.sku ? `SKU ${variant.sku}` : 'NON-SKU'}
                    </span>
                    <div className="text-right">
                      {isDiscounted && variant.compareAtPrice && (
                        <span className="block font-mono text-[11px] text-zinc-400 line-through tabular-price">
                          {formatRupiah(variant.compareAtPrice)}
                        </span>
                      )}
                      <span className="font-mono text-base font-extrabold text-zinc-900 tabular-price">
                        {formatRupiah(variant.price)}
                        {product.sellByWeight ? '/kg' : ''}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {actionError && (
        <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-3">
          {actionError}
        </p>
      )}
      {marginNotice && (
        <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg p-3 flex items-center justify-between gap-2">
          <span>{marginNotice}</span>
          <button
            type="button"
            onClick={() => setMarginNotice('')}
            className="text-[11px] font-semibold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </p>
      )}
      {actionSuccess && (
        <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-3">
          {actionSuccess}
        </p>
      )}

      {/* Add product panel */}
      {showAddProduct && (
        <form
          onSubmit={handleAddProduct}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Tambah Produk Katalog</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="np-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Nama Produk
              </label>
              <input
                id="np-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Tepung Terigu Segitiga"
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kategori
              </label>
              <select
                id="np-cat"
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as Exclude<ProductCategory, 'Semua'>)
                }
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                {STORE_CATEGORIES.filter((c) => c !== 'Semua').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Cara Jual &amp; Hitungan di Warung
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Pilih apakah barang dijual per satuan (pcs, ikat, bungkus, dus, dll) atau ditimbang (ons/kg).
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewSellByWeight(false);
                      if (!newVariantLabel.trim() || /timbang|curah/i.test(newVariantLabel)) {
                        setNewVariantLabel('1 Pcs');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      !newSellByWeight
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    Per Pcs / Ikat / Kemasan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewSellByWeight(true);
                      setNewVariantLabel('Timbang (per kg)');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      newSellByWeight
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Timbangan (Ons / Kg)</span>
                  </button>
                </div>
              </div>

              {!newSellByWeight ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label htmlFor="np-var" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Satuan / Kemasan Utama (bisa ketik manual atau klik cepat)
                      </label>
                      <input
                        id="np-var"
                        type="text"
                        required
                        value={newVariantLabel}
                        onChange={(e) => setNewVariantLabel(e.target.value)}
                        placeholder="Contoh: 1 Pcs, 1 Ikat, 1 Bungkus, 1 Dus"
                        className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pb-2">
                      Untuk sayur daun (bayam, kangkung, sawi) pilih <strong>1 Ikat</strong>. Untuk barang eceran pilih <strong>1 Pcs</strong> atau <strong>1 Bungkus</strong>.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {unitOptionGroups.map((grp) => (
                      <div key={grp.group} className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500 w-32 shrink-0">
                          {grp.title}:
                        </span>
                        {grp.items.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setNewVariantLabel(opt.label);
                              if (typeof opt.defaultMinStock === 'number') {
                                setNewMinStock(String(opt.defaultMinStock));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap ${
                              newVariantLabel.trim().toLowerCase() === opt.label.toLowerCase()
                                ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                                : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-[#14532D]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
                  Pembeli dan kasir bisa memilih berat <strong>1 ons, 2,5 ons, 5 ons, 1 kg, hingga karungan</strong>. Harga Modal, Harga Jual, dan Stok Awal di bawah diisi dalam satuan <strong>per 1 kg</strong>.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="np-cost" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {newSellByWeight
                  ? 'Harga Modal per 1 kg (Rp)'
                  : `Harga Modal per ${extractShortUnitWord(newVariantLabel, unitSettings.options)} (Rp)`}
              </label>
              <input
                id="np-cost"
                type="number"
                min={0}
                value={newCostPrice}
                onChange={(e) => setNewCostPrice(e.target.value)}
                placeholder={newSellByWeight ? '11000' : '2500'}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-price" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {newSellByWeight
                  ? 'Harga Jual per 1 kg (Rp)'
                  : `Harga Jual per ${extractShortUnitWord(newVariantLabel, unitSettings.options)} (Rp)`}
              </label>
              <input
                id="np-price"
                type="number"
                required
                min={500}
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder={newSellByWeight ? '13500' : '3500'}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-stock" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {newSellByWeight
                  ? 'Stok Awal (kg)'
                  : `Stok Awal (${extractShortUnitWord(newVariantLabel, unitSettings.options)})`}
              </label>
              <input
                id="np-stock"
                type="number"
                required
                min={0}
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                placeholder="20"
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-min" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {newSellByWeight
                  ? 'Min. Stok Aman (kg)'
                  : `Min. Stok Aman (${extractShortUnitWord(newVariantLabel, unitSettings.options)})`}
              </label>
              <input
                id="np-min"
                type="number"
                min={0}
                value={newMinStock}
                onChange={(e) => setNewMinStock(e.target.value)}
                placeholder={String(unitSettings.defaultMinStock)}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-sku" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                SKU / Barcode (Opsional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="np-sku"
                  type="text"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="8992761001"
                  className="flex-1 min-w-0 px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('newSku')}
                  aria-label="Scan barcode SKU produk baru"
                  className="px-2.5 py-2 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer shrink-0"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="np-expiry" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Tanggal Kedaluwarsa (Opsional)
              </label>
              <input
                id="np-expiry"
                type="date"
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="np-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Deskripsi Singkat (Opsional)
              </label>
              <input
                id="np-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Cocok untuk kue dan gorengan rumahan."
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex flex-col gap-3">

              <div>
                <span className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Foto Produk (Opsional, otomatis pakai foto kategori bila kosong)
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>{newImage ? 'Ganti Foto Produk' : 'Unggah Foto Produk'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload(e, 'NEW')}
                      className="sr-only"
                    />
                  </label>
                  {newImage && (
                    <div className="flex items-center gap-2">
                      <img
                        src={newImage}
                        alt="Pratinjau foto produk baru"
                        className="w-11 h-11 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700"
                      />
                      <button
                        type="button"
                        onClick={() => setNewImage('')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Hapus Foto</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {prodError && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              {prodError}
            </p>
          )}
          {newCostNum > 0 && newPriceNum > 0 && newCostNum >= newPriceNum && (
            <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg p-2.5">
              Peringatan Margin: Harga jual ({formatRupiah(newPriceNum)}) lebih rendah atau sama dengan harga modal ({formatRupiah(newCostNum)}). Pastikan harga sudah benar sebelum menyimpan.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
              {newPriceNum > 0 ? (
                <>
                  Estimasi Margin Laba:{' '}
                  <strong className={newMarginRp >= 0 ? 'text-[#14532D] dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                    {formatRupiah(newMarginRp)} ({newMarginPct}%)
                  </strong>
                </>
              ) : (
                'Isi harga modal dan harga jual untuk melihat estimasi margin.'
              )}
            </p>
            <button
              type="submit"
              disabled={savingProd}
              className="px-5 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              {savingProd ? 'Menyimpan...' : 'Simpan ke Katalog'}
            </button>
          </div>
        </form>
      )}

      {/* Edit Product Metadata Form */}
      {editProductTarget && (
        <form
          onSubmit={handleSaveEditProduct}
          className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Edit Info Produk: {editProductTarget.name}
            </h3>
            <button
              type="button"
              onClick={() => setEditProductTarget(null)}
              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ep-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Nama Produk
              </label>
              <input
                id="ep-name"
                type="text"
                required
                value={editProdName}
                onChange={(e) => setEditProdName(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ep-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kategori
              </label>
              <select
                id="ep-cat"
                value={editProdCategory}
                onChange={(e) =>
                  setEditProdCategory(e.target.value as Exclude<ProductCategory, 'Semua'>)
                }
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                {STORE_CATEGORIES.filter((c) => c !== 'Semua').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ep-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Deskripsi Etalase
              </label>
              <input
                id="ep-desc"
                type="text"
                value={editProdDesc}
                onChange={(e) => setEditProdDesc(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Cara Hitung Jual Produk:
              </span>
              <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditProdSellByWeight(false);
                    if (/timbang|curah/i.test(editProdUnitLabel)) {
                      setEditProdUnitLabel('1 Pcs');
                    }
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    !editProdSellByWeight
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  Per Pcs / Ikat / Kemasan
                </button>
                <button
                  type="button"
                  onClick={() => setEditProdSellByWeight(true)}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    editProdSellByWeight
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <Scale className="w-3 h-3" aria-hidden="true" />
                  <span>Timbangan (Ons / Kg)</span>
                </button>
              </div>
            </div>

            {editProdSellByWeight ? (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="ep-pkg" className="text-xs text-zinc-600 dark:text-zinc-400">
                  Harga Jual per 1 kg (Rp):
                </label>
                <input
                  id="ep-pkg"
                  type="number"
                  min={500}
                  required
                  value={editProdPricePerKg}
                  onChange={(e) => setEditProdPricePerKg(e.target.value)}
                  className="w-36 px-2.5 py-1.5 text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[190px]">
                    <label htmlFor="ep-unit" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                      Satuan Utama (Varian Pertama)
                    </label>
                    <input
                      id="ep-unit"
                      type="text"
                      value={editProdUnitLabel}
                      onChange={(e) => setEditProdUnitLabel(e.target.value)}
                      placeholder="1 Pcs, 1 Ikat, 1 Bungkus, dll"
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                  </div>
                  <div className="w-40">
                    <label htmlFor="ep-uprice" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                      Harga per {extractShortUnitWord(editProdUnitLabel, unitSettings.options)} (Rp)
                    </label>
                    <input
                      id="ep-uprice"
                      type="number"
                      min={500}
                      value={editProdUnitPrice}
                      onChange={(e) => setEditProdUnitPrice(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {fallbackUnitOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditProdUnitLabel(opt.label)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                        editProdUnitLabel.trim().toLowerCase() === opt.label.toLowerCase()
                          ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                          : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-[#14532D]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={editProdImage || editProductTarget.image}
                alt={editProductTarget.name}
                className="w-11 h-11 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Ganti Foto Produk</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, 'EDIT')}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={() => setEditProdImage(CATEGORY_FALLBACK_IMAGES[editProdCategory])}
                className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Pakai Foto Default Kategori
              </button>
              {editProdImage && (
                <button
                  type="button"
                  onClick={() => setEditProdImage('')}
                  className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Batal Ganti Foto
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              Simpan Perubahan Produk
            </button>
          </div>
        </form>
      )}

      {/* Edit Variant Price/Cost/MinStock/Expiry Form */}
      {editVariantTarget && (
        <form
          onSubmit={handleSaveEditVariant}
          className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Edit Varian: {editVariantTarget.product.name} ({editVariantTarget.variant.label})
            </h3>
            <button
              type="button"
              onClick={() => setEditVariantTarget(null)}
              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label htmlFor="ev-label" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Label Satuan / Kemasan
              </label>
              <input
                id="ev-label"
                type="text"
                required
                value={editVarLabel}
                onChange={(e) => setEditVarLabel(e.target.value)}
                placeholder="1 Pcs / 1 Ikat / 1 Bungkus"
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              {!editVariantTarget.product.sellByWeight && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {fallbackUnitOptions.slice(0, 12).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditVarLabel(opt.label)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                        editVarLabel.trim().toLowerCase() === opt.label.toLowerCase()
                          ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                          : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label htmlFor="ev-sku" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                SKU / Barcode (Opsional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="ev-sku"
                  type="text"
                  value={editVarSku}
                  onChange={(e) => setEditVarSku(e.target.value)}
                  placeholder="8992761001"
                  className="flex-1 min-w-0 px-3 py-2 min-h-[38px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('editVarSku')}
                  aria-label="Scan barcode SKU varian"
                  className="px-2.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="ev-cost" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {editVariantTarget.product.sellByWeight ? 'Harga Modal per 1 kg (Rp)' : 'Harga Modal (Rp)'}
              </label>
              <input
                id="ev-cost"
                type="number"
                min={0}
                value={editVarCost}
                onChange={(e) => setEditVarCost(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ev-price" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {editVariantTarget.product.sellByWeight ? 'Harga Jual per 1 kg (Rp)' : 'Harga Jual (Rp)'}
              </label>
              <input
                id="ev-price"
                type="number"
                required
                min={500}
                value={editVarPrice}
                onChange={(e) => setEditVarPrice(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ev-min" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Batas Min. Stok
              </label>
              <input
                id="ev-min"
                type="number"
                min={0}
                value={editVarMinStock}
                onChange={(e) => setEditVarMinStock(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ev-exp" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kedaluwarsa
              </label>
              <input
                id="ev-exp"
                type="date"
                value={editVarExpiry}
                onChange={(e) => setEditVarExpiry(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
          {editVarCostNum > 0 && editVarPriceNum > 0 && editVarCostNum >= editVarPriceNum && (
            <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg p-2.5">
              Peringatan Margin: Harga jual ({formatRupiah(editVarPriceNum)}) lebih rendah atau sama dengan harga modal ({formatRupiah(editVarCostNum)}).
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
              Margin per {editVariantTarget.product.sellByWeight ? '1 kg' : 'unit'}:{' '}
              <strong className={editMarginRp >= 0 ? 'text-[#14532D] dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                {formatRupiah(editMarginRp)} ({editMarginPct}%)
              </strong>
            </p>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              Simpan Perubahan Varian
            </button>
          </div>
        </form>
      )}

      {/* Add New Variant to Product Form */}
      {addVariantTarget && (
        <form
          onSubmit={handleSaveNewVariant}
          className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Tambah Kemasan Baru untuk: {addVariantTarget.name}
            </h3>
            <button
              type="button"
              onClick={() => setAddVariantTarget(null)}
              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label htmlFor="av-label" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Label Satuan / Kemasan
              </label>
              <input
                id="av-label"
                type="text"
                required
                value={addVarLabel}
                onChange={(e) => setAddVarLabel(e.target.value)}
                placeholder="Contoh: 1 Pcs, 1 Ikat, 1 Dus"
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {fallbackUnitOptions.slice(0, 12).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAddVarLabel(opt.label);
                      if (typeof opt.defaultMinStock === 'number') {
                        setAddVarMinStock(String(opt.defaultMinStock));
                      }
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                      addVarLabel.trim().toLowerCase() === opt.label.toLowerCase()
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="av-sku" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                SKU / Barcode (Opsional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="av-sku"
                  type="text"
                  value={addVarSku}
                  onChange={(e) => setAddVarSku(e.target.value)}
                  placeholder="8992761002"
                  className="flex-1 min-w-0 px-3 py-2 min-h-[38px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('addVarSku')}
                  aria-label="Scan barcode SKU kemasan baru"
                  className="px-2.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="av-cost" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {addVariantTarget.sellByWeight ? 'Modal per 1 kg (Rp)' : 'Modal (Rp)'}
              </label>
              <input
                id="av-cost"
                type="number"
                min={0}
                value={addVarCost}
                onChange={(e) => setAddVarCost(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="av-price" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {addVariantTarget.sellByWeight ? 'Jual per 1 kg (Rp)' : 'Jual (Rp)'}
              </label>
              <input
                id="av-price"
                type="number"
                required
                min={500}
                value={addVarPrice}
                onChange={(e) => setAddVarPrice(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="av-stock" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Stok Awal
              </label>
              <input
                id="av-stock"
                type="number"
                required
                min={0}
                value={addVarStock}
                onChange={(e) => setAddVarStock(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="av-exp" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kedaluwarsa
              </label>
              <input
                id="av-exp"
                type="date"
                value={addVarExpiry}
                onChange={(e) => setAddVarExpiry(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
          {Number(addVarCost || 0) > 0 && Number(addVarPrice || 0) > 0 && Number(addVarCost || 0) >= Number(addVarPrice || 0) && (
            <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg p-2.5">
              Peringatan Margin: Harga jual ({formatRupiah(Number(addVarPrice))}) lebih rendah atau sama dengan harga modal ({formatRupiah(Number(addVarCost))}).
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="w-36">
              <label htmlFor="av-min" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Min. Stok Aman
              </label>
              <input
                id="av-min"
                type="number"
                min={0}
                value={addVarMinStock}
                onChange={(e) => setAddVarMinStock(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              Simpan Varian Baru
            </button>
          </div>
        </form>
      )}

      {/* Stock Adjustment Form */}
      {stockTarget && (
        <form
          onSubmit={handleSubmitStock}
          className="bg-[#F3F4F2] dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Atur Stok: {stockTarget.productName} ({stockTarget.variantLabel})
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
                Stok saat ini:{' '}
                {stockTarget.sellByWeight
                  ? `${formatGramsSummary(stockTarget.stockGrams ?? stockTarget.currentStock * 1000).compactWeightLabel} (${stockTarget.currentStock} kg bulat)`
                  : formatStockCountWithUnit(
                      stockTarget.currentStock,
                      stockTarget.variantLabel,
                      unitSettings.options
                    )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStockTarget(null)}
              className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="stk-type" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Jenis Perubahan
              </label>
              <select
                id="stk-type"
                value={stockType}
                onChange={(e) => setStockType(e.target.value as 'MASUK' | 'OPNAME' | 'RUSAK')}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="MASUK">Stok Masuk (+ Tambah)</option>
                <option value="OPNAME">Stok Opname (Set Nilai Akhir)</option>
                <option value="RUSAK">Barang Rusak / Kedaluwarsa / Susut (- Kurangi)</option>
              </select>
            </div>

            <div>
              <label htmlFor="stk-qty" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {stockType === 'MASUK'
                  ? stockTarget.sellByWeight
                    ? 'Jumlah Tambah (kg)'
                    : 'Jumlah Tambah'
                  : stockType === 'RUSAK'
                    ? stockTarget.sellByWeight
                      ? `Jumlah Rusak / Susut (kg, Maks ${Number(((stockTarget.stockGrams ?? stockTarget.currentStock * 1000) / 1000).toFixed(3))} kg)`
                      : `Jumlah Rusak / Susut (Maks ${stockTarget.currentStock})`
                    : stockTarget.sellByWeight
                      ? 'Jumlah Stok Fisik (kg)'
                      : 'Jumlah Stok Fisik'}
              </label>
              <input
                id="stk-qty"
                type="number"
                required
                step={stockTarget.sellByWeight ? '0.001' : 1}
                min={stockType === 'OPNAME' ? 0 : stockTarget.sellByWeight ? 0.001 : 1}
                max={
                  stockType === 'RUSAK'
                    ? stockTarget.sellByWeight
                      ? Number(((stockTarget.stockGrams ?? stockTarget.currentStock * 1000) / 1000).toFixed(3))
                      : stockTarget.currentStock
                    : undefined
                }
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="stk-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Keterangan
              </label>
              <input
                id="stk-note"
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder={
                  stockType === 'RUSAK'
                    ? 'Kemasan bocor / kedaluwarsa'
                    : 'Kulakan agen / cek fisik'
                }
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            {stockType === 'MASUK' ? (
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordExpense}
                  onChange={(e) => setRecordExpense(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-600"
                />
                <span>Catat otomatis sebagai pengeluaran kulakan di buku kas</span>
              </label>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={savingStock}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              {savingStock ? 'Menyimpan...' : 'Simpan Perubahan Stok'}
            </button>
          </div>

          {pendingStockApproval && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                {pendingStockApproval.serverMessage}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={stockApprovalReason}
                  onChange={(e) => setStockApprovalReason(e.target.value)}
                  placeholder="Jelaskan alasan fisik / kerusakan barang (min. 4 huruf)..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-800 rounded-lg"
                />
                <button
                  type="button"
                  disabled={submittingStockApproval}
                  onClick={handleRequestStockApproval}
                  className="px-3.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {submittingStockApproval
                    ? 'Mengajukan...'
                    : 'Ajukan Persetujuan Pemilik'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Smart Discount Panel: Near-Expiry Loss Prevention & Market Price-Drop */}
      {discountTarget && (() => {
        const {product, variant} = discountTarget;
        const normalBase =
          typeof variant.compareAtPrice === 'number' && variant.compareAtPrice > variant.price
            ? variant.compareAtPrice
            : variant.price;
        const unitCost = variant.costPrice ?? Math.round(normalBase * 0.85);
        const daysLeft = getExpiryDaysRemaining(variant.expiryDate);
        const recommendedPct = getRecommendedExpiryDiscountPct(daysLeft);
        const previewPrice =
          discountInputMode === 'PERCENT'
            ? Math.max(
                500,
                Math.min(
                  normalBase - 100,
                  Math.round(((normalBase * (100 - Number(discountPercentInput || 0))) / 100) / 100) *
                    100
                )
              )
            : Math.max(500, Math.round(Number(discountFixedPriceInput || 0)));
        const previewSavings = Math.max(0, normalBase - previewPrice);
        const previewPct =
          normalBase > 0 ? Math.max(0, Math.round((previewSavings / normalBase) * 100)) : 0;
        const marginVsCost = previewPrice - unitCost;
        const rescuedTotal = Math.max(0, variant.stock) * previewPrice;

        return (
          <form
            onSubmit={handleApplyDiscount}
            className="bg-amber-50/60 dark:bg-zinc-900 border border-amber-300 dark:border-amber-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>
                    Diskon Kadaluarsa / Harga Turun: {product.name} ({variant.label})
                  </span>
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-price">
                  Harga Normal:{' '}
                  <strong>
                    {formatRupiah(normalBase)}
                    {product.sellByWeight ? '/kg' : ''}
                  </strong>{' '}
                  · Modal: <strong>{formatRupiah(unitCost)}</strong> · Stok:{' '}
                  <strong>
                    {product.sellByWeight
                      ? formatGramsSummary(getVariantStockGrams(variant)).compactWeightLabel
                      : formatStockCountWithUnit(variant.stock, variant.label, unitSettings.options)}
                  </strong>
                  {daysLeft !== null && (
                    <span
                      className={
                        daysLeft <= 30 ? 'text-red-700 dark:text-red-400 font-semibold' : ''
                      }
                    >
                      {' '}
                      ·{' '}
                      {daysLeft < 0
                        ? `Lewat Exp ${Math.abs(daysLeft)} hari`
                        : daysLeft === 0
                          ? 'Exp Hari Ini'
                          : `Sisa Exp ${daysLeft} hari`}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiscountTarget(null)}
                className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                Batal
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    value: 'NEAR_EXPIRY' as const,
                    title: 'Dekat Kadaluarsa (Cuci Gudang)',
                    desc: `Rekomendasi sistem: -${recommendedPct}% agar cepat habis`,
                  },
                  {
                    value: 'PRICE_DROP' as const,
                    title: 'Harga Pasar Sedang Turun',
                    desc: 'Sesuaikan harga mengikuti tren kulakan/pasar',
                  },
                  {
                    value: 'PROMO' as const,
                    title: 'Promo Toko',
                    desc: 'Potongan harga umum untuk etalase & kasir',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setDiscountReason(opt.value);
                    if (opt.value === 'NEAR_EXPIRY') {
                      setDiscountInputMode('PERCENT');
                      setDiscountPercentInput(String(recommendedPct));
                      setDiscountNoteInput('Cuci gudang stok mendekati kadaluarsa');
                    } else if (opt.value === 'PRICE_DROP') {
                      setDiscountNoteInput('Penyesuaian harga pasar sedang turun');
                    } else {
                      setDiscountNoteInput('Promo khusus toko');
                    }
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    discountReason === opt.value
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                      : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.title}</p>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      discountReason === opt.value
                        ? 'text-white/85'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pilih Potongan Cepat atau Masukkan Nominal Sendiri
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[10, 15, 20, 30, 50].map((pct) => {
                  const isActive =
                    discountInputMode === 'PERCENT' && Number(discountPercentInput) === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setDiscountInputMode('PERCENT');
                        setDiscountPercentInput(String(pct));
                        const nextFixed = Math.max(
                          500,
                          Math.min(
                            normalBase - 100,
                            Math.round(((normalBase * (100 - pct)) / 100) / 100) * 100
                          )
                        );
                        setDiscountFixedPriceInput(String(nextFixed));
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer tabular-price ${
                        isActive
                          ? 'bg-amber-700 text-white border-amber-700'
                          : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-amber-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      -{pct}%
                      {pct === recommendedPct && discountReason === 'NEAR_EXPIRY' ? ' (Saran)' : ''}
                    </button>
                  );
                })}
                {unitCost >= 500 && unitCost < normalBase && (
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountInputMode('FIXED_PRICE');
                      setDiscountFixedPriceInput(String(unitCost));
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer tabular-price ${
                      discountInputMode === 'FIXED_PRICE' &&
                      Number(discountFixedPriceInput) === unitCost
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    Impas Modal ({formatRupiah(unitCost)})
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Mode Input Diskon
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDiscountInputMode('PERCENT')}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      discountInputMode === 'PERCENT'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    Persen (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountInputMode('FIXED_PRICE');
                      if (!discountFixedPriceInput) {
                        setDiscountFixedPriceInput(String(previewPrice));
                      }
                    }}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      discountInputMode === 'FIXED_PRICE'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D]'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    Harga Promo (Rp)
                  </button>
                </div>
              </div>

              {discountInputMode === 'PERCENT' ? (
                <div>
                  <label htmlFor="disc-pct" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Persentase Diskon (1% – 90%)
                  </label>
                  <input
                    id="disc-pct"
                    type="number"
                    min={1}
                    max={90}
                    required
                    value={discountPercentInput}
                    onChange={(e) => setDiscountPercentInput(e.target.value)}
                    className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="disc-rp" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Harga Promo Baru {product.sellByWeight ? '/ kg ' : ''}(Rp)
                  </label>
                  <input
                    id="disc-rp"
                    type="number"
                    min={500}
                    max={Math.max(500, normalBase - 100)}
                    required
                    value={discountFixedPriceInput}
                    onChange={(e) => setDiscountFixedPriceInput(e.target.value)}
                    className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label htmlFor="disc-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Catatan Singkat (Opsional)
                </label>
                <input
                  id="disc-note"
                  type="text"
                  maxLength={120}
                  value={discountNoteInput}
                  onChange={(e) => setDiscountNoteInput(e.target.value)}
                  placeholder="Cuci gudang batch minggu ini"
                  className="w-full px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 tabular-price">
                <p className="text-zinc-700 dark:text-zinc-300">
                  Harga Etalase &amp; Kasir:{' '}
                  <span className="line-through text-zinc-400 mr-1.5">
                    {formatRupiah(normalBase)}
                  </span>
                  <strong className="text-[#14532D] dark:text-emerald-400 text-sm">
                    {formatRupiah(previewPrice)}
                    {product.sellByWeight ? '/kg' : ''}
                  </strong>{' '}
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    (Hemat {previewPct}% · {formatRupiah(previewSavings)})
                  </span>
                </p>
                <p
                  className={
                    marginVsCost > 0
                      ? 'text-[#14532D] dark:text-emerald-400'
                      : marginVsCost === 0
                        ? 'text-zinc-600 dark:text-zinc-400 font-medium'
                        : 'text-amber-800 dark:text-amber-300 font-medium'
                  }
                >
                  {marginVsCost > 0
                    ? `Masih untung +${formatRupiah(marginVsCost)} per ${product.sellByWeight ? 'kg' : 'unit'} dari modal.`
                    : marginVsCost === 0
                      ? `Impas modal (Rp 0 rugi) — menyelamatkan ${formatRupiah(rescuedTotal)} dari stok tersisa.`
                      : `Di bawah modal ${formatRupiah(Math.abs(marginVsCost))}/${product.sellByWeight ? 'kg' : 'unit'}, namun masih menyelamatkan ${formatRupiah(rescuedTotal)} dibanding dibuang kadaluarsa.`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isVariantDiscounted(variant) && (
                  <button
                    type="button"
                    onClick={() => handleRestoreNormalPrice(product, variant)}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kembalikan Harga Normal</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingDiscount || previewPrice >= normalBase}
                  className="px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {savingDiscount ? 'Menyimpan...' : 'Terapkan Diskon'}
                </button>
              </div>
            </div>
          </form>
        );
      })()}

      {/* Pecah Karung / Eceran Stock Conversion Panel */}
      {convertTarget && (
        <form
          onSubmit={handleSubmitConvert}
          className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-900 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Pecah Karung / Konversi Eceran: {convertTarget.name}</span>
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Kurangi kemasan grosir/karung secara otomatis untuk menambah stok kemasan eceran.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConvertTarget(null)}
              className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="conv-from" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kemasan Dibuka (Sumber)
              </label>
              <select
                id="conv-from"
                value={convertFromVarId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setConvertFromVarId(nextFrom);
                  if (nextFrom === convertToVarId) {
                    const alt = convertTarget.variants.find((v) => v.id !== nextFrom);
                    if (alt) setConvertToVarId(alt.id);
                  }
                  const fromVar = convertTarget.variants.find((v) => v.id === nextFrom);
                  if (fromVar) {
                    const matched = unitSettings.options.find(
                      (o) => o.label.trim().toLowerCase() === fromVar.label.trim().toLowerCase()
                    );
                    if (matched?.defaultContentQty) {
                      setConvertRatio(String(matched.defaultContentQty));
                    }
                  }
                }}
                className="w-full px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                {convertTarget.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} (Stok {v.stock})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="conv-to" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Masuk ke Eceran (Target)
              </label>
              <select
                id="conv-to"
                value={convertToVarId}
                onChange={(e) => setConvertToVarId(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                {convertTarget.variants
                  .filter((v) => v.id !== convertFromVarId)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} (Stok {v.stock})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label htmlFor="conv-qty" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Jumlah Dibuka
              </label>
              <input
                id="conv-qty"
                type="number"
                required
                min={1}
                value={convertSourceQty}
                onChange={(e) => setConvertSourceQty(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="conv-ratio" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Hasil Eceran per 1 Kemasan
              </label>
              <input
                id="conv-ratio"
                type="number"
                required
                min={1}
                value={convertRatio}
                onChange={(e) => setConvertRatio(e.target.value)}
                placeholder="Contoh: 10, 15, 40"
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="conv-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Catatan (Opsional)
              </label>
              <input
                id="conv-note"
                type="text"
                value={convertNote}
                onChange={(e) => setConvertNote(e.target.value)}
                placeholder="Buka karung baru..."
                className="w-full px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#14532D] dark:text-emerald-300 tabular-price">
              Simulasi: <strong>-{Math.max(1, Number(convertSourceQty) || 1)}</strong>{' '}
              {convertTarget.variants.find((v) => v.id === convertFromVarId)?.label} →{' '}
              <strong>
                +{Math.max(1, (Number(convertSourceQty) || 1) * (Number(convertRatio) || 1))}
              </strong>{' '}
              {convertTarget.variants.find((v) => v.id === convertToVarId)?.label}
            </p>
            <button
              type="submit"
              disabled={convertingStock || convertFromVarId === convertToVarId}
              className="px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {convertingStock ? 'Memecah Stok...' : 'Proses Pecah Kemasan'}
            </button>
          </div>
        </form>
      )}

      {/* Inventory table */}
      <div className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden ${hideWhilePrintingShelf}`}>
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Inventaris Barang &amp; Harga</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
              Menampilkan {visibleRows.length} varian dari {products.length} produk di toko.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
            <span>Unduh Stok CSV</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                <th className="py-3 px-4 font-medium">Produk &amp; Kemasan</th>
                <th className="py-3 px-4 font-medium">Kategori &amp; Exp</th>
                <th className="py-3 px-4 font-medium text-right">Modal</th>
                <th className="py-3 px-4 font-medium text-right">Harga Jual &amp; Margin</th>
                <th className="py-3 px-4 font-medium text-right">Stok</th>
                <th className="py-3 px-4 font-medium text-right">Aksi Gudang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {visibleRows.map(({product, variant, expiryDaysLeft, isLow, isExpiring, isDiscounted, discountPct, isNegativeMargin}) => {
                const variantKey = `${product.id}:${variant.id}`;
                const unitCost = variant.costPrice ?? Math.round(variant.price * 0.85);
                const unitMargin = variant.price - unitCost;
                const unitMarginPct = variant.price > 0 ? Math.round((unitMargin / variant.price) * 100) : 0;
                const discBadge = isDiscounted ? getDiscountReasonBadge(variant.discountReason) : null;
                return (
                  <tr key={`${product.id}-${variant.id}`} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={product.image}
                          alt={product.name}
                          className="w-10 h-10 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 bg-zinc-100 dark:bg-zinc-800"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs">{product.name}</p>
                            <button
                              type="button"
                              onClick={() => {
                                setEditProductTarget(product);
                                setEditProdName(product.name);
                                setEditProdCategory(product.category);
                                setEditProdDesc(product.description);
                                setEditProdImage('');
                                setEditProdSellByWeight(Boolean(product.sellByWeight));
                                setEditProdPricePerKg(
                                  String(product.pricePerKg ?? product.variants[0]?.price ?? '')
                                );
                                setEditProdUnitLabel(product.variants[0]?.label || '1 Pcs');
                                setEditProdUnitPrice(String(product.variants[0]?.price ?? ''));
                              }}
                              title="Edit info & cara jual produk"
                              className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                product.sellByWeight
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {product.sellByWeight ? 'Timbang Ons/Kg' : variant.label}
                            </span>
                            {variant.sku && (
                              <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                                SKU: {variant.sku}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600 dark:text-zinc-400">
                      <p>{product.category}</p>
                      {variant.expiryDate && (
                        <p className={isExpiring ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-zinc-400 dark:text-zinc-500'}>
                          Exp: {variant.expiryDate}
                          {expiryDaysLeft !== null && expiryDaysLeft <= 30 && (
                            <span className="ml-1">
                              ({expiryDaysLeft < 0
                                ? `lewat ${Math.abs(expiryDaysLeft)}h`
                                : expiryDaysLeft === 0
                                  ? 'hari ini'
                                  : `sisa ${expiryDaysLeft}h`})
                            </span>
                          )}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
                      <p>{formatRupiah(unitCost)}</p>
                      {product.sellByWeight && (
                        <p className="text-[10px] font-sans text-zinc-400 dark:text-zinc-500">per 1 kg</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-price">
                      {isDiscounted && variant.compareAtPrice && (
                        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through">
                          {formatRupiah(variant.compareAtPrice)}{product.sellByWeight ? '/kg' : ''}
                        </p>
                      )}
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(variant.price)}{product.sellByWeight ? '/kg' : ''}
                      </p>
                      {discBadge && (
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${
                            discBadge.tone === 'expiry'
                              ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                              : discBadge.tone === 'drop'
                                ? 'bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/70 text-[#14532D] dark:text-emerald-300'
                          }`}
                        >
                          {discBadge.shortLabel} -{discountPct}%
                        </span>
                      )}
                      <p className={`text-[10px] mt-0.5 ${unitMargin > 0 ? 'text-[#14532D] dark:text-emerald-400' : 'text-red-600 dark:text-red-400 font-semibold'}`}>
                        {isNegativeMargin
                          ? `Rugi / Impas ${formatRupiah(unitMargin)} (${unitMarginPct}%)`
                          : `Laba +${formatRupiah(unitMargin)} (${unitMarginPct}%)`}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-price">
                      <span
                        className={
                          variant.stock < 5
                            ? 'font-bold text-red-700 dark:text-red-400'
                            : isLow
                              ? 'font-bold text-amber-700 dark:text-amber-400'
                              : 'text-zinc-900 dark:text-zinc-100'
                        }
                      >
                        {product.sellByWeight
                          ? formatGramsSummary(getVariantStockGrams(variant)).compactWeightLabel
                          : formatStockCountWithUnit(
                              variant.stock,
                              variant.label,
                              unitSettings.options
                            )}
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-500">
                        {' '}
                        / min {variant.minStock}
                        {product.sellByWeight
                          ? ' kg'
                          : ` ${extractShortUnitWord(variant.label, unitSettings.options)}`}
                      </span>
                      {variant.stock < 5 && (
                        <span className="block text-[10px] font-sans font-bold text-red-700 dark:text-red-400">
                          {variant.stock <= 0 ? 'Habis — Perlu Kulakan' : 'Stok Kritis'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenDiscountPanel(
                              product,
                              variant,
                              isExpiring ? 'NEAR_EXPIRY' : 'PRICE_DROP'
                            )
                          }
                          className={`px-2.5 py-1.5 rounded border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                            isExpiring
                              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                              : isDiscounted
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100'
                                : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {isExpiring
                            ? isDiscounted
                              ? 'Atur Diskon Exp'
                              : 'Diskon Exp'
                            : isDiscounted
                              ? 'Ubah Diskon'
                              : 'Diskon / Turun'}
                        </button>
                        {isDiscounted && (
                          <button
                            type="button"
                            onClick={() => handleRestoreNormalPrice(product, variant)}
                            className="px-2 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                          >
                            Pulihkan
                          </button>
                        )}
                        {isExpiring && (
                          <button
                            type="button"
                            onClick={() => {
                              setStockTarget({
                                productId: product.id,
                                productName: product.name,
                                variantId: variant.id,
                                variantLabel: variant.label,
                                currentStock: variant.stock,
                                sellByWeight: Boolean(product.sellByWeight),
                                stockGrams: getVariantStockGrams(variant),
                              });
                              setStockType('RUSAK');
                              setStockNote('Barang kedaluwarsa / susut');
                            }}
                            className="px-2 py-1.5 rounded border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 cursor-pointer whitespace-nowrap"
                          >
                            Catat Rusak
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStockTarget({
                              productId: product.id,
                              productName: product.name,
                              variantId: variant.id,
                              variantLabel: variant.label,
                              currentStock: variant.stock,
                              sellByWeight: Boolean(product.sellByWeight),
                              stockGrams: getVariantStockGrams(variant),
                            });
                            setStockType('MASUK');
                            setStockNote('');
                          }}
                          className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          Stok
                        </button>
                        {product.variants.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleOpenConvert(product, variant.id)}
                            className="px-2.5 py-1.5 rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-medium text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer whitespace-nowrap"
                          >
                            Pecah Stok
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditVariantTarget({product, variant});
                            setEditVarLabel(variant.label);
                            setEditVarSku(variant.sku || '');
                            setEditVarCost(String(variant.costPrice ?? 0));
                            setEditVarPrice(String(variant.price));
                            setEditVarMinStock(String(variant.minStock));
                            setEditVarExpiry(variant.expiryDate || '');
                          }}
                          className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          Edit Harga
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddVariantTarget(product);
                            setAddVarMinStock(String(unitSettings.defaultMinStock));
                          }}
                          className="px-2 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer whitespace-nowrap"
                        >
                          + Varian
                        </button>
                        {product.variants.length > 1 &&
                          (confirmDeleteVariantKey === variantKey ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteVariant(product.id, variant.id)}
                              className="px-2 py-1.5 rounded bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                            >
                              Hapus Varian?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteVariantKey(variantKey)}
                              className="px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-600 dark:text-zinc-400 hover:text-red-700 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-700 cursor-pointer whitespace-nowrap"
                            >
                              Hapus Varian
                            </button>
                          ))}
                        {confirmDeleteId === product.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(product.id)}
                            className="px-2 py-1.5 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer whitespace-nowrap"
                          >
                            Yakin Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Hapus produk ${product.name}`}
                            onClick={() => setConfirmDeleteId(product.id)}
                            className="p-1.5 rounded text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Online Packing Queue for Gudang */}
      {onlinePackingOrders.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Antrean Pesanan Online Siap Kemas
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Siapkan barang pesanan warga sebelum diambil di toko atau dibawa oleh kurir.
            </p>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {onlinePackingOrders.map((ord) => (
              <div
                key={ord.id}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                    {ord.orderNumber} · {ORDER_STATUS_LABELS[ord.status]} ·{' '}
                    {ord.deliveryMethod === 'cod' ? 'Antar COD' : 'Ambil di Toko'}
                  </p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    Pemesan: <span className="font-medium text-zinc-900 dark:text-zinc-100">{ord.customerName}</span>
                  </p>
                  <p className="text-zinc-700 dark:text-zinc-300">
                    {ord.items
                      .map((item) => `${item.productName} (${item.variantLabel}) x${item.quantity}`)
                      .join(', ')}
                  </p>
                </div>

                {ord.status === 'MENUNGGU' ? (
                  <button
                    type="button"
                    disabled={packingId === ord.id}
                    onClick={() => handleMarkOrderPrepared(ord.id)}
                    className="px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {packingId === ord.id ? 'Memproses...' : 'Tandai Sedang Disiapkan'}
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 font-semibold">
                    Siap Diserahkan
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stock Movement Log */}
      <div className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden ${hideWhilePrintingShelf}`}>
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Riwayat Pergerakan Stok</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
              Menampilkan{' '}
              {showAllMovements
                ? filteredMovements.length
                : Math.min(15, filteredMovements.length)}{' '}
              dari {filteredMovements.length} catatan mutasi
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={movementSearch}
              onChange={(e) => setMovementSearch(e.target.value)}
              placeholder="Cari barang / catatan..."
              aria-label="Cari pergerakan stok"
              className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-44"
            />
            <select
              aria-label="Filter jenis mutasi stok"
              value={movementTypeFilter}
              onChange={(e) =>
                setMovementTypeFilter(
                  e.target.value as 'ALL' | 'MASUK' | 'KELUAR' | 'OPNAME' | 'RETUR' | 'RUSAK'
                )
              }
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="MASUK">MASUK</option>
              <option value="KELUAR">KELUAR</option>
              <option value="OPNAME">OPNAME</option>
              <option value="RETUR">RETUR</option>
              <option value="RUSAK">RUSAK</option>
            </select>
            <button
              type="button"
              onClick={handleExportMovementsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>Unduh CSV</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                <th className="py-3 px-4 font-medium">Waktu</th>
                <th className="py-3 px-4 font-medium">Barang</th>
                <th className="py-3 px-4 font-medium">Keterangan</th>
                <th className="py-3 px-4 font-medium">Petugas</th>
                <th className="py-3 px-4 font-medium text-right">Perubahan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {(showAllMovements ? filteredMovements : filteredMovements.slice(0, 15)).map((m) => {
                const matchedProd = products.find((p) => p.id === m.productId);
                const isWeighedKgDelta =
                  Boolean(matchedProd?.sellByWeight) &&
                  (m.type === 'MASUK' || m.type === 'OPNAME' || m.type === 'RUSAK');
                return (
                <tr key={m.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 text-xs">
                  <td className="py-2.5 px-4 text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    {formatShortDate(m.createdAt)}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">{m.productName}</span>{' '}
                    <span className="text-zinc-500 dark:text-zinc-400">({m.variantLabel})</span>
                  </td>
                  <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">
                    <span
                      className={`inline-block mr-2 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        m.type === 'RUSAK'
                          ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
                          : m.type === 'RETUR'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                            : m.type === 'MASUK'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {m.type}
                    </span>
                    <span>{m.note}</span>
                  </td>
                  <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">{m.actorName}</td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono font-semibold tabular-price ${
                      m.type === 'RUSAK'
                        ? 'text-red-700 dark:text-red-400'
                        : m.quantityDelta >= 0
                          ? 'text-[#14532D] dark:text-emerald-400'
                          : 'text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}{' '}
                    <span className="text-[10px] font-sans font-normal text-zinc-500 dark:text-zinc-400">
                      {isWeighedKgDelta ? 'kg' : 'unit'}
                    </span>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredMovements.length > 15 && (
          <div className="px-6 py-3 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/50 text-center">
            <button
              type="button"
              onClick={() => setShowAllMovements((v) => !v)}
              className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
            >
              {showAllMovements
                ? 'Ringkas (15 Teratas)'
                : `Lihat Semua (${filteredMovements.length})`}
            </button>
          </div>
        )}
      </div>

      <BarcodeScannerModal
        isOpen={scannerTarget !== null}
        title={
          scannerTarget === 'search'
            ? 'Scan Barcode / QR Barang Gudang'
            : 'Scan Barcode Kemasan untuk Kolom SKU'
        }
        subtitle="Arahkan kamera ke barcode produk untuk mencari atau mengisi kode SKU otomatis."
        onDetected={(code) => {
          if (scannerTarget === 'search') setSearchQuery(code);
          if (scannerTarget === 'newSku') setNewSku(code);
          if (scannerTarget === 'editVarSku') setEditVarSku(code);
          if (scannerTarget === 'addVarSku') setAddVarSku(code);
          setScannerTarget(null);
        }}
        onClose={() => setScannerTarget(null)}
      />
    </div>
  );
}
