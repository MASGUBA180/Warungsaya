import {
  Camera,
  Check,
  Copy,
  Landmark,
  MessageCircle,
  MessageSquareWarning,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Smartphone,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {apiFetch} from '../lib/apiClient';
import {
  type BrowserNotificationPermissionState,
  upsertWatchedOrder,
} from '../lib/browserNotifications';
import {compressImageFileToDataUrl} from '../lib/imageHelpers';
import {
  buildOrderVerificationCode,
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_RESOLUTION_LABELS,
  COMPLAINT_STATUS_LABELS,
  DELIVERY_CHECKPOINT_LABELS,
  formatReceiptTaxLabel,
  formatRupiah,
  formatShortDate,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  resolveStorefrontContent,
} from '../lib/storeData';
import type {
  ComplaintCategory,
  ComplaintRecord,
  ComplaintResolution,
  DeliveryTrackingInfo,
  DeliveryZone,
  GeoPoint,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  QrisPaymentInfo,
  StoreSettings,
  WhatsappNotification,
} from '../types/store';
import {CustomerReceiptModal} from './CustomerReceiptModal';
import {DeliveryMap} from './DeliveryMap';
import {OrderNotificationOptIn} from './OrderNotificationOptIn';
import {QrisCard} from './QrisCard';

interface TrackedOrder {
  orderNumber: string;
  customerName: string;
  deliveryMethod: 'cod' | 'pickup' | 'instore';
  deliveryZone?: DeliveryZone;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  qris?: QrisPaymentInfo;
  addressNote: string;
  notes?: string;
  status: OrderStatus;
  items: {
    productId?: string;
    productName: string;
    variantId?: string;
    variantLabel: string;
    quantity: number;
    unitPrice: number;
    isWeighedItem?: boolean;
    weightGrams?: number;
    weightDisplay?: string;
    pricePerKg?: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  handledBy?: string;
  courierName: string;
  customerCoords?: GeoPoint | null;
  tracking?: DeliveryTrackingInfo;
  whatsappNotifications?: WhatsappNotification[];
  createdAt: string;
  updatedAt: string;
}

interface OrderTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
  settings?: StoreSettings;
  customerToken?: string | null;
  notificationPermission?: BrowserNotificationPermissionState;
  onRequestNotificationPermission?: () => Promise<void>;
  onSendTestNotification?: () => boolean;
  onOrderSynced?: (order: {
    orderNumber: string;
    status: OrderStatus;
    deliveryMethod: TrackedOrder['deliveryMethod'];
    courierName?: string;
    updatedAt: string;
  }) => void;
  onCatalogChanged?: () => void;
  onReorderItems?: (items: Order['items']) => void;
}

const DELIVERY_METHOD_LABELS: Record<TrackedOrder['deliveryMethod'], string> = {
  cod: 'Antar COD Lokal',
  pickup: 'Ambil di Toko',
  instore: 'Belanja di Kasir',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  COD: 'Bayar di Tempat (COD)',
  TUNAI: 'Tunai di Toko',
  QRIS: 'QRIS (Simulasi Uji)',
  TRANSFER: 'Transfer Bank',
  EWALLET: 'E-Wallet',
  KASBON: 'Kasbon Pelanggan',
};

const STATUS_STEPS: {key: OrderStatus; label: string; pickupLabel?: string}[] = [
  {key: 'MENUNGGU', label: 'Masuk'},
  {key: 'DISIAPKAN', label: 'Disiapkan'},
  {key: 'DIANTAR', label: 'Diantar', pickupLabel: 'Siap Ambil'},
  {key: 'SELESAI', label: 'Selesai'},
];

export function OrderTrackModal({
  isOpen,
  onClose,
  initialCode = '',
  settings,
  customerToken = null,
  notificationPermission,
  onRequestNotificationPermission,
  onSendTestNotification,
  onOrderSynced,
  onCatalogChanged,
  onReorderItems,
}: OrderTrackModalProps) {
  const [code, setCode] = useState(initialCode);
  const [phoneLast4, setPhoneLast4] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingQris, setConfirmingQris] = useState(false);
  const [qrisError, setQrisError] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<TrackedOrder | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [storeCoords, setStoreCoords] = useState<GeoPoint | null>(
    settings?.storeCoords ?? null
  );
  const [copied, setCopied] = useState(false);

  // Complaint inline form
  const [showComplaintForm, setShowComplaintForm] = useState(false);
  const [cmpCategory, setCmpCategory] = useState<ComplaintCategory>('BARANG_RUSAK');
  const [cmpResolution, setCmpResolution] = useState<ComplaintResolution>('GANTI_BARANG');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpPhoto, setCmpPhoto] = useState('');
  const [cmpError, setCmpError] = useState('');
  const [cmpSaving, setCmpSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchTrackedOrder = useCallback(
    async (targetCode?: string, silent = false) => {
      const lookupCode = (targetCode ?? code).trim();
      if (!lookupCode) return;
      if (!customerToken && phoneLast4.replace(/\D/g, '').length < 4) return;
      if (!silent) {
        setError('');
        setLoading(true);
      }
      try {
        const headers: Record<string, string> = {'Content-Type': 'application/json'};
        if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
        const res = await apiFetch<{
          order?: TrackedOrder;
          complaints?: ComplaintRecord[];
          storeCoords?: GeoPoint | null;
          error?: string;
        }>('/api/public/orders/track', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: lookupCode,
            phone: phoneLast4.trim(),
          }),
        });
        if (!res.ok || !res.data.order) {
          if (!silent) {
            setResult(null);
            setComplaints([]);
            setError(res.data.error || 'Pesanan tidak ditemukan.');
          }
          return;
        }
        const tracked = res.data.order;
        setResult(tracked);
        setComplaints(res.data.complaints || []);
        if (res.data.storeCoords !== undefined) {
          setStoreCoords(res.data.storeCoords);
        }
        onOrderSynced?.(tracked);
        if (tracked.status === 'DIBATALKAN') {
          onCatalogChanged?.();
        }
        const suffix = phoneLast4.replace(/\D/g, '').slice(-4);
        if (suffix.length >= 4 || customerToken) {
          upsertWatchedOrder({
            orderNumber: tracked.orderNumber,
            phoneLast4: suffix,
            lastStatus: tracked.status,
            deliveryMethod: tracked.deliveryMethod,
            updatedAt: tracked.updatedAt,
          });
        }
      } catch {
        if (!silent) {
          setResult(null);
          setError('Gagal menghubungi server toko. Coba beberapa saat lagi.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [code, phoneLast4, customerToken, onOrderSynced, onCatalogChanged]
  );

  const fetchTrackedOrderRef = useRef(fetchTrackedOrder);
  fetchTrackedOrderRef.current = fetchTrackedOrder;
  const lastInitialSyncRef = useRef<string>('');

  useEffect(() => {
    if (!isOpen) {
      lastInitialSyncRef.current = '';
      return;
    }
    const syncKey = `${initialCode}::${customerToken ?? ''}`;
    if (initialCode && lastInitialSyncRef.current !== syncKey) {
      lastInitialSyncRef.current = syncKey;
      setCode(initialCode);
      if (!customerToken) {
        setResult(null);
        setComplaints([]);
        setError('');
      } else {
        fetchTrackedOrderRef.current(initialCode);
      }
    }
  }, [initialCode, isOpen, customerToken]);

  // Auto-poll live tracking & QRIS status every 12s while active
  useEffect(() => {
    if (!isOpen || !result) return;
    if (result.status === 'SELESAI' || result.status === 'DIBATALKAN') return;
    const timer = window.setInterval(() => {
      fetchTrackedOrder(result.orderNumber, true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [isOpen, result, fetchTrackedOrder]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTrack = async (e: FormEvent) => {
    e.preventDefault();
    setCopied(false);
    setQrisError('');
    setShowComplaintForm(false);
    await fetchTrackedOrder();
  };

  const handleConfirmQris = async () => {
    if (!result) return;
    setConfirmingQris(true);
    setQrisError('');
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
      const res = await apiFetch<{order?: TrackedOrder; error?: string}>(
        `/api/public/orders/${result.orderNumber}/qris-pay`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({phoneLast4: phoneLast4.trim()}),
        }
      );
      if (res.ok && res.data.order) {
        setResult(res.data.order);
        onCatalogChanged?.();
      } else {
        setQrisError(res.data?.error || 'Gagal memverifikasi pembayaran QRIS.');
      }
    } catch {
      setQrisError('Tidak dapat terhubung ke server saat konfirmasi QRIS.');
    } finally {
      setConfirmingQris(false);
    }
  };

  const handleComplaintPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCmpError('');
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setCmpPhoto(compressed);
    } catch (err) {
      setCmpError(err instanceof Error ? err.message : 'Gagal membaca gambar.');
    }
    e.target.value = '';
  };

  const handleSubmitComplaint = async (e: FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setCmpError('');
    setCmpSaving(true);
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
      const res = await apiFetch<{complaint?: ComplaintRecord; error?: string}>(
        '/api/public/complaints',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            orderNumber: result.orderNumber,
            phoneLast4: phoneLast4.trim(),
            category: cmpCategory,
            requestedResolution: cmpResolution,
            description: cmpDesc.trim(),
            evidencePhoto: cmpPhoto || undefined,
          }),
        }
      );
      if (!res.ok || !res.data.complaint) {
        setCmpError(res.data.error || 'Gagal mengirim laporan komplain.');
        return;
      }
      setComplaints((prev) => [res.data.complaint!, ...prev]);
      setCmpDesc('');
      setCmpPhoto('');
      setShowComplaintForm(false);
    } catch {
      setCmpError('Gagal terhubung ke server saat mengirim komplain.');
    } finally {
      setCmpSaving(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!result) return;
    setCancelling(true);
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
      const res = await apiFetch<{order?: TrackedOrder; error?: string}>(
        `/api/public/orders/${result.orderNumber}/cancel`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({phoneLast4: phoneLast4.trim()}),
        }
      );
      if (res.ok && res.data.order) {
        setResult(res.data.order);
        setConfirmCancel(false);
        onCatalogChanged?.();
      } else {
        setError(res.data.error || 'Gagal membatalkan pesanan.');
      }
    } catch {
      setError('Gagal terhubung ke server saat membatalkan pesanan.');
    } finally {
      setCancelling(false);
    }
  };

  const handleCopySummary = async () => {
    if (!result) return;
    const methodLabel = DELIVERY_METHOD_LABELS[result.deliveryMethod];
    const paymentLabel =
      PAYMENT_METHOD_LABELS[result.paymentMethod || (result.deliveryMethod === 'cod' ? 'COD' : 'TUNAI')] ||
      'Tunai';
    const lines = [
      `Status Pesanan ${result.orderNumber} — ${settings?.name || 'Toko Dimas Jaya'}`,
      `Status: ${ORDER_STATUS_LABELS[result.status]}`,
      `Pemesan: ${result.customerName}`,
      `Metode: ${methodLabel}${
        result.deliveryMethod === 'cod' && result.deliveryZone
          ? ` — ${
              result.deliveryZone === 'LUAR_GANG_MAKAM'
                ? 'Zona Luar Gang Makam'
                : 'Zona Gang Makam'
            }`
          : ''
      } (${paymentLabel})`,
      `Alamat: ${result.addressNote}`,
      ...(result.notes ? [`Catatan: ${result.notes}`] : []),
      '',
      ...result.items.map(
        (i) =>
          `- ${i.productName} (${i.variantLabel}) x${i.quantity} = ${formatRupiah(
            i.unitPrice * i.quantity
          )}`
      ),
      '',
      `Subtotal: ${formatRupiah(result.subtotal)}`,
      `Ongkos Antar${
        result.deliveryMethod === 'cod' && result.deliveryZone
          ? ` (${
              result.deliveryZone === 'LUAR_GANG_MAKAM'
                ? 'Luar Gang Makam'
                : 'Gang Makam'
            })`
          : ''
      }: ${result.deliveryFee === 0 ? 'Gratis' : formatRupiah(result.deliveryFee)}`,
      `Total Bayar: ${formatRupiah(result.total)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  const activeStepIndex = result
    ? STATUS_STEPS.findIndex((s) => s.key === result.status)
    : -1;

  return (
    <>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="track-modal-title"
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] print:static print:inset-auto print:block print:p-0 print:bg-white print:backdrop-blur-none ${
        showReceiptModal ? 'print:hidden' : ''
      }`}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-zinc-950 w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden print:max-w-none print:max-h-none print:overflow-visible print:shadow-none print:border-0 print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="track-modal-title"
                className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate"
              >
                Lacak Status Pesanan
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
                {customerToken
                  ? 'Masukkan kode pesanan Anda (4 digit HP otomatis terverifikasi dari akun)'
                  : 'Masukkan kode pesanan (contoh: DJ-1001) dan 4 digit akhir nomor HP'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pelacakan pesanan"
            className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0 print:hidden"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto print:overflow-visible print:p-0 print:pt-4">
          <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-12 gap-3 print:hidden">
            <div className={customerToken ? 'sm:col-span-9' : 'sm:col-span-5'}>
              <label htmlFor="track-code" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Kode Pesanan
              </label>
              <input
                id="track-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="DJ-1001"
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono uppercase bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
              />
            </div>

            {!customerToken && (
              <div className="sm:col-span-4">
                <label htmlFor="track-phone" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  4 Digit Akhir HP
                </label>
                <input
                  id="track-phone"
                  type="text"
                  required
                  maxLength={15}
                  value={phoneLast4}
                  onChange={(e) => setPhoneLast4(e.target.value)}
                  placeholder="1122"
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                />
              </div>
            )}

            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{loading ? 'Cek...' : 'Cek'}</span>
              </button>
            </div>
          </form>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3"
            >
              {error}
            </p>
          )}

          {result && (
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-zinc-50 dark:bg-zinc-900">
              {/* Header & Status Progress */}
              <div className="p-5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-price">
                      {result.orderNumber} · Dibuat {formatShortDate(result.createdAt)}
                    </p>
                    <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {ORDER_STATUS_LABELS[result.status]}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
                      Terakhir diperbarui: {formatShortDate(result.updatedAt)}
                    </p>
                    {result.deliveryMethod === 'cod' &&
                      (result.status === 'MENUNGGU' ||
                        result.status === 'DISIAPKAN' ||
                        result.status === 'DIANTAR') && (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-[#14532D] dark:text-emerald-300 tabular-price">
                          <Truck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {result.tracking?.etaMinutes && result.tracking.etaMinutes > 0
                              ? `Estimasi tiba ±${result.tracking.etaMinutes} menit`
                              : result.status === 'DIANTAR'
                                ? 'Estimasi tiba 15–30 menit (kurir dalam perjalanan)'
                                : 'Estimasi antar 20–45 menit setelah pesanan selesai disiapkan'}
                          </span>
                        </p>
                      )}
                    {result.deliveryMethod === 'pickup' &&
                      (result.status === 'MENUNGGU' ||
                        result.status === 'DISIAPKAN' ||
                        result.status === 'DIANTAR') && (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-[#14532D] dark:text-emerald-300 tabular-price">
                          <ShoppingBag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {result.status === 'DIANTAR'
                              ? 'Pesanan sudah siap diambil di kasir toko'
                              : 'Siap diambil di toko ±10–15 menit setelah diproses'}
                          </span>
                        </p>
                      )}
                  </div>

                  <button
                    type="button"
                    onClick={() => fetchTrackedOrder()}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-60 cursor-pointer print:hidden"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Muat Ulang</span>
                  </button>
                </div>

                {result.status === 'DIBATALKAN' ? (
                  <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300">
                    Pesanan ini dibatalkan. Stok barang telah dikembalikan ke gudang toko.
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {STATUS_STEPS.map((step, idx) => {
                      const isDone = idx <= activeStepIndex;
                      const isCurrent = idx === activeStepIndex;
                      const label =
                        result.deliveryMethod === 'pickup' && step.pickupLabel
                          ? step.pickupLabel
                          : step.label;
                      return (
                        <div key={step.key} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              isDone
                                ? 'bg-[#14532D] dark:bg-emerald-500'
                                : 'bg-zinc-200 dark:bg-zinc-800'
                            }`}
                          />
                          <p
                            className={`text-[11px] leading-tight ${
                              isCurrent
                                ? 'font-bold text-[#14532D] dark:text-emerald-400'
                                : isDone
                                  ? 'font-medium text-zinc-800 dark:text-zinc-200'
                                  : 'text-zinc-400 dark:text-zinc-500'
                            }`}
                          >
                            {idx + 1}. {label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {notificationPermission !== undefined &&
                onRequestNotificationPermission &&
                result.status !== 'DIBATALKAN' && (
                  <div className="p-4 sm:px-5 bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 print:hidden">
                    <OrderNotificationOptIn
                      compact
                      permission={notificationPermission}
                      onRequestPermission={onRequestNotificationPermission}
                      onSendTest={onSendTestNotification}
                    />
                  </div>
                )}

              {/* Dynamic QRIS Section if applicable */}
              {result.qris && result.status !== 'DIBATALKAN' && (
                <div className="p-4 sm:px-5 bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  {qrisError && (
                    <p
                      role="alert"
                      className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2"
                    >
                      {qrisError}
                    </p>
                  )}
                  <QrisCard
                    qris={result.qris}
                    orderNumber={result.orderNumber}
                    onConfirmPayment={
                      result.qris.gatewayStatus === 'PENDING' ? handleConfirmQris : undefined
                    }
                    confirming={confirmingQris}
                  />
                </div>
              )}

              {(result.paymentMethod === 'TRANSFER' || result.paymentMethod === 'EWALLET') &&
                result.paymentStatus !== 'LUNAS' &&
                result.status !== 'DIBATALKAN' && (
                  <div className="p-4 sm:px-5 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-zinc-200 dark:border-zinc-800 space-y-1.5 text-xs">
                    <p className="font-bold text-[#14532D] dark:text-emerald-300 flex items-center gap-1.5">
                      {result.paymentMethod === 'TRANSFER' ? (
                        <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {result.paymentMethod === 'TRANSFER'
                          ? 'Menunggu Konfirmasi Transfer Bank'
                          : 'Menunggu Konfirmasi E-Wallet'}
                      </span>
                    </p>
                    <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {result.paymentMethod === 'TRANSFER'
                        ? settings?.transferBankInfo ||
                          'Hubungi WhatsApp toko untuk nomor rekening transfer bank.'
                        : settings?.ewalletInfo ||
                          'Hubungi WhatsApp toko untuk nomor E-Wallet resmi toko.'}
                    </p>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                      Total tagihan: {formatRupiah(result.total)} · Kode: {result.orderNumber}
                    </p>
                  </div>
                )}

              {/* Automated WhatsApp Notifications */}
              {result.whatsappNotifications && result.whatsappNotifications.length > 0 && (
                <div className="p-4 sm:px-5 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-zinc-200 dark:border-zinc-800 space-y-2">
                  <p className="text-xs font-bold text-[#14532D] dark:text-emerald-400 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    <span>Pembaruan WhatsApp Kurir &amp; Toko</span>
                  </p>
                  {result.whatsappNotifications.slice(0, 2).map((notif) => (
                    <div
                      key={notif.id}
                      className="rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-zinc-700 dark:text-zinc-300 space-y-1"
                    >
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatShortDate(notif.sentAt)} · oleh {notif.actorName}
                        {notif.apiStatus === 'SENT' ? ' · Terkirim Otomatis' : ''}
                      </p>
                      <p className="whitespace-pre-line leading-relaxed">{notif.message}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Order Info Grid */}
              <div className="p-4 sm:px-5 bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-zinc-500 dark:text-zinc-400">Pemesan &amp; Pengambilan</p>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {result.customerName} · {DELIVERY_METHOD_LABELS[result.deliveryMethod]}
                    {result.deliveryMethod === 'cod' && result.deliveryZone
                      ? ` (${
                          result.deliveryZone === 'LUAR_GANG_MAKAM'
                            ? 'Luar Gang Makam'
                            : 'Zona Gang Makam'
                        })`
                      : ''}
                  </p>
                  <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">{result.addressNote}</p>
                </div>

                <div>
                  <p className="text-zinc-500 dark:text-zinc-400">Pembayaran &amp; Petugas</p>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {PAYMENT_METHOD_LABELS[
                      result.paymentMethod || (result.deliveryMethod === 'cod' ? 'COD' : 'TUNAI')
                    ] || 'Tunai'}
                    {result.status === 'DIBATALKAN' && result.qris?.gatewayStatus === 'EXPIRED'
                      ? ' · Kedaluwarsa'
                      : result.paymentStatus
                        ? ` · ${PAYMENT_STATUS_LABELS[result.paymentStatus]}`
                        : ''}
                  </p>
                  <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {result.courierName
                      ? `Kurir: ${result.courierName}`
                      : result.handledBy
                        ? `Ditangani: ${result.handledBy}`
                        : 'Menunggu konfirmasi kasir / gudang'}
                  </p>
                </div>

                {result.notes && (
                  <div className="sm:col-span-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <p className="text-zinc-500 dark:text-zinc-400">Catatan Pemesan</p>
                    <p className="text-zinc-800 dark:text-zinc-200 mt-0.5">{result.notes}</p>
                  </div>
                )}
              </div>

              {/* Live Delivery Map & Arrival Status for COD Orders */}
              {result.deliveryMethod === 'cod' && result.status !== 'DIBATALKAN' && (
                <div className="p-4 sm:px-5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {result.status === 'SELESAI' ||
                          result.tracking?.checkpoint === 'SUDAH_TIBA'
                            ? 'Kurir Sudah Tiba di Lokasi Tujuan'
                            : result.status === 'DIANTAR'
                              ? 'Kurir Sedang Dalam Perjalanan'
                              : 'Belum Berangkat (Menunggu Penyiapan Toko)'}
                        </p>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                          {result.tracking?.locationNote ||
                            (result.tracking?.checkpoint
                              ? DELIVERY_CHECKPOINT_LABELS[result.tracking.checkpoint].label
                              : 'Pesanan sedang diproses di Toko Dimas Jaya')}
                        </p>
                      </div>
                    </div>

                    <div className="text-right text-[11px] tabular-price">
                      {result.status !== 'SELESAI' &&
                        result.tracking?.etaMinutes !== undefined &&
                        result.tracking.etaMinutes > 0 && (
                          <span className="inline-block px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 font-semibold text-amber-800 dark:text-amber-300">
                            Estimasi ±{result.tracking.etaMinutes} menit
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="print:hidden">
                    <DeliveryMap
                      mapInstanceId={`track-map-${result.orderNumber}`}
                      storeName={settings?.name || 'Toko Dimas Jaya'}
                      storeAddress={settings?.fullAddress}
                      storeCoords={storeCoords ?? settings?.storeCoords}
                      customerLabel={result.customerName}
                      customerAddress={result.addressNote}
                      customerCoords={result.customerCoords}
                      courierName={result.courierName || 'Kurir Gang Makam'}
                      orderStatus={result.status}
                      tracking={result.tracking}
                      mapsUrl={settings?.mapsUrl}
                      heightClass="h-56"
                    />
                  </div>

                  {(result.tracking?.proofNote || result.tracking?.proofPhoto) && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 flex flex-wrap items-start gap-3 text-xs text-emerald-950 dark:text-emerald-100">
                      {result.tracking.proofPhoto && (
                        <img
                          src={result.tracking.proofPhoto}
                          alt="Foto bukti serah terima kurir"
                          className="w-20 h-20 object-cover rounded-lg border border-emerald-300 dark:border-emerald-700 shrink-0"
                        />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold">Bukti Serah Terima Pengantaran</p>
                        {result.tracking.proofNote && (
                          <p className="text-emerald-900 dark:text-emerald-200">
                            {result.tracking.proofNote}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Items & Totals Breakdown */}
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                {result.items.map((item, idx) => (
                  <div
                    key={`${item.productName}-${idx}`}
                    className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.productName}
                      </p>
                      <p className="text-zinc-500 dark:text-zinc-400">
                        {item.weightDisplay || item.variantLabel}
                        {item.isWeighedItem && item.pricePerKg
                          ? ` (@ ${formatRupiah(item.pricePerKg)}/kg)`
                          : ''}{' '}
                        · {item.quantity}x @ {formatRupiah(item.unitPrice)}
                      </p>
                    </div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-price shrink-0">
                      {formatRupiah(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}

                <div className="px-4 sm:px-5 py-2.5 bg-white dark:bg-zinc-900 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <span>Subtotal Barang</span>
                  <span className="tabular-price">{formatRupiah(result.subtotal)}</span>
                </div>

                <div className="px-4 sm:px-5 py-2.5 bg-white dark:bg-zinc-900 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <span>
                    Ongkos Antar
                    {result.deliveryMethod === 'cod' && result.deliveryZone
                      ? ` (${
                          result.deliveryZone === 'LUAR_GANG_MAKAM'
                            ? 'Zona Luar Gang Makam'
                            : 'Zona Gang Makam'
                        })`
                      : ''}
                  </span>
                  <span className="tabular-price">
                    {result.deliveryFee === 0 ? 'Gratis' : formatRupiah(result.deliveryFee)}
                  </span>
                </div>

                <div className="px-4 sm:px-5 py-3 bg-zinc-50 dark:bg-zinc-900/90 flex items-center justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  <span>Total Bayar</span>
                  <span className="tabular-price">{formatRupiah(result.total)}</span>
                </div>
                <div className="px-4 sm:px-5 py-2.5 bg-white dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{formatReceiptTaxLabel(settings?.isPkp)}</span>
                  <span className="font-mono">
                    Verifikasi: {buildOrderVerificationCode(result)}
                  </span>
                </div>
              </div>

              {/* Complaints / Returns status + inline submission */}
              {(complaints.length > 0 || showComplaintForm) && (
                <div className="p-4 sm:px-5 bg-zinc-50 dark:bg-zinc-900/70 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                  {complaints.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Status Komplain / Retur Pesanan Ini
                      </p>
                      {complaints.map((c) => (
                        <div
                          key={c.id}
                          className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs space-y-1"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                              {c.complaintNumber}
                            </span>
                            <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                              {COMPLAINT_STATUS_LABELS[c.status]}
                            </span>
                          </div>
                          <p className="text-zinc-700 dark:text-zinc-300">
                            {COMPLAINT_CATEGORY_LABELS[c.category]} — {c.description}
                          </p>
                          {c.evidencePhoto && (
                            <img
                              src={c.evidencePhoto}
                              alt={`Foto bukti ${c.complaintNumber}`}
                              className="w-20 h-20 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700 mt-1"
                            />
                          )}
                          {c.staffResponse && (
                            <p className="text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded p-2">
                              Tanggapan Toko: {c.staffResponse}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {showComplaintForm && (
                    <form
                      onSubmit={handleSubmitComplaint}
                      className="p-3.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3"
                    >
                      <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        Ajukan Komplain / Retur untuk {result.orderNumber}
                      </p>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 flex items-start gap-1.5 bg-zinc-50 dark:bg-zinc-800/70 rounded-lg p-2.5 border border-zinc-200 dark:border-zinc-700">
                        <RotateCcw className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{resolveStorefrontContent(settings?.storefrontContent).returnPolicyNote}</span>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          aria-label="Kategori komplain"
                          value={cmpCategory}
                          onChange={(e) => setCmpCategory(e.target.value as ComplaintCategory)}
                          className="px-2.5 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        >
                          {Object.entries(COMPLAINT_CATEGORY_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Solusi retur"
                          value={cmpResolution}
                          onChange={(e) =>
                            setCmpResolution(e.target.value as ComplaintResolution)
                          }
                          className="px-2.5 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        >
                          {Object.entries(COMPLAINT_RESOLUTION_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        required
                        value={cmpDesc}
                        onChange={(e) => setCmpDesc(e.target.value)}
                        placeholder="Jelaskan barang yang bermasalah atau kurang..."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer">
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{cmpPhoto ? 'Ganti Foto Bukti' : 'Foto Bukti (Opsional)'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleComplaintPhoto}
                            className="hidden"
                          />
                        </label>
                        {cmpPhoto && (
                          <div className="flex items-center gap-2">
                            <img
                              src={cmpPhoto}
                              alt="Pratinjau foto komplain"
                              className="w-12 h-12 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700"
                            />
                            <button
                              type="button"
                              onClick={() => setCmpPhoto('')}
                              className="p-1 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded cursor-pointer"
                              aria-label="Hapus foto komplain"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      {cmpError && (
                        <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded p-2">
                          {cmpError}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowComplaintForm(false)}
                          className="px-3 py-1.5 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={cmpSaving}
                          className="px-3.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
                        >
                          {cmpSaving ? 'Mengirim...' : 'Kirim Komplain'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="px-4 sm:px-5 py-3 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowComplaintForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquareWarning className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    <span>{showComplaintForm ? 'Tutup Form Komplain' : 'Ajukan Komplain / Retur'}</span>
                  </button>

                  {result.status === 'MENUNGGU' &&
                    result.paymentStatus !== 'LUNAS' ? (
                      confirmCancel ? (
                        <span className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2.5 py-1 text-xs">
                          <span className="text-red-800 dark:text-red-300 font-medium">
                            Batalkan pesanan?
                          </span>
                          <button
                            type="button"
                            disabled={cancelling}
                            onClick={handleCancelOrder}
                            className="font-bold text-red-700 dark:text-red-300 underline cursor-pointer"
                          >
                            {cancelling ? '...' : 'Ya, Batal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancel(false)}
                            className="text-zinc-600 dark:text-zinc-400 cursor-pointer"
                          >
                            Tidak
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancel(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-zinc-900 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer whitespace-nowrap"
                        >
                          Batalkan Pesanan
                        </button>
                      )
                    ) : result.status === 'MENUNGGU' && result.paymentStatus === 'LUNAS' ? (
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Pesanan lunas tidak dapat dibatalkan mandiri — gunakan Komplain / Retur atau hubungi WhatsApp toko.
                      </span>
                    ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onReorderItems &&
                    result.items.some((item) => item.productId && item.variantId) && (
                      <button
                        type="button"
                        onClick={() => {
                          const reorderPayload: Order['items'] = result.items
                            .filter((item) => item.productId && item.variantId)
                            .map((item) => ({
                              productId: item.productId!,
                              productName: item.productName,
                              variantId: item.variantId!,
                              variantLabel: item.variantLabel,
                              unitPrice: item.unitPrice,
                              costPrice: 0,
                              quantity: item.quantity,
                              isWeighedItem: item.isWeighedItem,
                              weightGrams: item.weightGrams,
                              weightDisplay: item.weightDisplay,
                              pricePerKg: item.pricePerKg,
                            }));
                          onClose();
                          onReorderItems(reorderPayload);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pesan Lagi</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => setShowReceiptModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Lihat / Cetak Struk</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Salin Info</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    <CustomerReceiptModal
      order={showReceiptModal && result ? result : null}
      settings={settings}
      onClose={() => setShowReceiptModal(false)}
    />
    </>
  );
}
