import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Boxes,
  CheckCircle2,
  PackagePlus,
  Plus,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import type {DivisionRole, Product, SupplierDelivery} from '../../types/store';

export interface StockAlertItem {
  key: string;
  productId: string;
  productName: string;
  category: string;
  variantId: string;
  variantLabel: string;
  stock: number;
  minStock: number;
  severity: 'OUT_OF_STOCK' | 'LOW_STOCK';
  pendingIncomingQty: number;
}

export function computeStockAlerts(
  products: Product[],
  supplierDeliveries: SupplierDelivery[] = []
): StockAlertItem[] {
  const pendingByVariant = new Map<string, number>();
  for (const delivery of supplierDeliveries) {
    if (delivery.status === 'MENUNGGU_TERIMA') {
      pendingByVariant.set(
        delivery.variantId,
        (pendingByVariant.get(delivery.variantId) || 0) + delivery.quantity
      );
    }
  }

  const alerts: StockAlertItem[] = [];
  for (const product of products) {
    for (const variant of product.variants) {
      if (variant.stock <= variant.minStock) {
        alerts.push({
          key: `${product.id}__${variant.id}`,
          productId: product.id,
          productName: product.name,
          category: product.category,
          variantId: variant.id,
          variantLabel: variant.label,
          stock: variant.stock,
          minStock: variant.minStock,
          severity: variant.stock <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
          pendingIncomingQty: pendingByVariant.get(variant.id) || 0,
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'OUT_OF_STOCK' ? -1 : 1;
    }
    if (a.stock !== b.stock) return a.stock - b.stock;
    return a.productName.localeCompare(b.productName);
  });
}

interface StockNotificationCenterProps {
  userRole: DivisionRole;
  alerts: StockAlertItem[];
  authToken: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onOpenWarehouse: () => void;
  onOpenSupplier: () => void;
}

export function StockNotificationCenter({
  userRole,
  alerts,
  authToken,
  open,
  onOpenChange,
  onRefresh,
  onOpenWarehouse,
  onOpenSupplier,
}: StockNotificationCenterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<'ALL' | 'OUT_OF_STOCK' | 'LOW_STOCK'>('ALL');
  const [restockTargetKey, setRestockTargetKey] = useState<string | null>(null);
  const [restockQty, setRestockQty] = useState('10');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{type: 'success' | 'error'; text: string} | null>(null);

  const canQuickRestock =
    userRole === 'PEMILIK' || userRole === 'DIREKTUR' || userRole === 'GUDANG';
  const canOpenWarehouse = canQuickRestock;
  const canOpenSupplier =
    userRole === 'PEMILIK' ||
    userRole === 'DIREKTUR' ||
    userRole === 'GUDANG' ||
    userRole === 'PEMASOK';

  const outOfStockCount = useMemo(
    () => alerts.filter((a) => a.severity === 'OUT_OF_STOCK').length,
    [alerts]
  );
  const lowStockCount = useMemo(
    () => alerts.filter((a) => a.severity === 'LOW_STOCK').length,
    [alerts]
  );

  const visibleAlerts = useMemo(() => {
    if (filter === 'OUT_OF_STOCK') {
      return alerts.filter((a) => a.severity === 'OUT_OF_STOCK');
    }
    if (filter === 'LOW_STOCK') {
      return alerts.filter((a) => a.severity === 'LOW_STOCK');
    }
    return alerts;
  }, [alerts, filter]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, onOpenChange]);

  const handleQuickRestock = async (e: FormEvent, item: StockAlertItem) => {
    e.preventDefault();
    const qty = Math.floor(Number(restockQty));
    if (!Number.isFinite(qty) || qty <= 0) {
      setNotice({type: 'error', text: 'Masukkan jumlah restock minimal 1 unit.'});
      return;
    }

    setSavingKey(item.key);
    setNotice(null);
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/stock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          productId: item.productId,
          variantId: item.variantId,
          type: 'MASUK',
          quantity: qty,
          note: 'Restok cepat dari notifikasi stok admin',
          recordExpense: false,
        }),
      });
      if (!res.ok) {
        setNotice({
          type: 'error',
          text: res.data.error || 'Gagal menyimpan penambahan stok.',
        });
        return;
      }
      setRestockTargetKey(null);
      setRestockQty('10');
      setNotice({
        type: 'success',
        text: `Stok ${item.productName} (${item.variantLabel}) bertambah +${qty} unit.`,
      });
      await onRefresh();
    } catch {
      setNotice({
        type: 'error',
        text: 'Tidak dapat terhubung ke server saat menyimpan restok.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const badgeText = alerts.length > 99 ? '99+' : String(alerts.length);
  const badgeColorClass =
    outOfStockCount > 0
      ? 'bg-red-600 text-white'
      : 'bg-amber-500 text-zinc-950';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifikasi stok: ${alerts.length} peringatan`}
        className={`relative w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
          open
            ? 'border-[#14532D] dark:border-emerald-500 bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400'
            : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700'
        }`}
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {alerts.length > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold leading-none inline-flex items-center justify-center tabular-price shadow-xs ${badgeColorClass}`}
          >
            {badgeText}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Pusat Notifikasi Stok Admin"
            initial={{opacity: 0, y: 8, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: 6, scale: 0.98}}
            transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
            className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[68px] sm:top-11 sm:w-[420px] max-h-[78vh] z-50 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/90 dark:bg-zinc-950/60 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Peringatan Stok Toko</span>
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
                  {alerts.length === 0
                    ? 'Semua stok berada di atas batas minimum aman'
                    : `${outOfStockCount} habis · ${lowStockCount} menipis perlu restock`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Tutup panel notifikasi stok"
                className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {alerts.length > 0 && (
              <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['ALL', `Semua (${alerts.length})`],
                      ['OUT_OF_STOCK', `Habis (${outOfStockCount})`],
                      ['LOW_STOCK', `Menipis (${lowStockCount})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        filter === id
                          ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                          : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {canOpenWarehouse && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenWarehouse();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Boxes className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buka Gudang</span>
                  </button>
                )}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className={`mx-4 mt-3 px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 shrink-0 ${
                  notice.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-[#14532D] dark:text-emerald-300'
                    : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-[11px] underline shrink-0 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
              {alerts.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Semua Stok Aman
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tidak ada produk yang habis atau berada di bawah batas minimum saat ini.
                  </p>
                </div>
              ) : visibleAlerts.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Tidak ada barang di kategori peringatan ini.
                </p>
              ) : (
                visibleAlerts.map((item) => {
                  const isOut = item.severity === 'OUT_OF_STOCK';
                  const isRestocking = restockTargetKey === item.key;

                  return (
                    <div
                      key={item.key}
                      className={`rounded-xl border p-3 space-y-2.5 ${
                        isOut
                          ? 'border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/20'
                          : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                isOut
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-500/20 dark:bg-amber-900/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                              }`}
                            >
                              {isOut ? (
                                <AlertCircle className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>{isOut ? 'STOK HABIS' : 'MENIPIS'}</span>
                            </span>
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                            {item.productName}
                          </p>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            Kemasan: {item.variantLabel}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`font-mono text-xs font-bold tabular-price ${
                              isOut
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            Sisa {item.stock}
                          </p>
                          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-price">
                            Min {item.minStock} unit
                          </p>
                        </div>
                      </div>

                      {item.pendingIncomingQty > 0 && (
                        <p className="text-[11px] text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1">
                          Suplai masuk menunggu verifikasi gudang: +{item.pendingIncomingQty} unit
                        </p>
                      )}

                      {isRestocking && canQuickRestock ? (
                        <form
                          onSubmit={(e) => handleQuickRestock(e, item)}
                          className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[5, 10, 20].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setRestockQty(String(preset))}
                                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                  restockQty === String(preset)
                                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                                    : 'bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                +{preset}
                              </button>
                            ))}
                            <input
                              type="number"
                              min={1}
                              required
                              value={restockQty}
                              onChange={(e) => setRestockQty(e.target.value)}
                              aria-label="Jumlah tambah stok"
                              className="w-20 px-2 py-1 text-xs font-mono tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                            />
                            <button
                              type="submit"
                              disabled={savingKey === item.key}
                              className="px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                            >
                              {savingKey === item.key ? 'Menyimpan...' : 'Simpan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setRestockTargetKey(null)}
                              className="px-2 py-1 text-[11px] text-zinc-600 dark:text-zinc-400 hover:underline cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {canQuickRestock && (
                            <button
                              type="button"
                              onClick={() => {
                                setRestockTargetKey(item.key);
                                setRestockQty(isOut ? '15' : '10');
                                setNotice(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Restok Cepat</span>
                            </button>
                          )}

                          {canOpenSupplier && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenChange(false);
                                onOpenSupplier();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                            >
                              <PackagePlus className="w-3 h-3" aria-hidden="true" />
                              <span>Pesan ke Pemasok</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
