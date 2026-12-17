import {
  Check,
  Clock,
  Copy,
  Landmark,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  QrCode,
  ShoppingBag,
  Smartphone,
  Store,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {FormEvent, useEffect, useRef, useState} from 'react';
import {CustomerReceiptModal} from './CustomerReceiptModal';
import {apiFetch} from '../lib/apiClient';
import type {BrowserNotificationPermissionState} from '../lib/browserNotifications';
import {
  buildCartWhatsappMessage,
  buildOrderConfirmationWhatsappMessage,
  formatDeliveryMethodLabel,
  normalizeWhatsappNumber,
} from '../lib/qrisHelpers';
import {calculatePriceFromGrams} from '../lib/scaleCalculator';
import {
  buildOrderVerificationCode,
  computeDeliveryFeeSummary,
  CUSTOMER_DELIVERY_SLOT_LABELS,
  formatCustomerDeliveryAddress,
  formatReceiptTaxLabel,
  formatRupiah,
  getVariantDiscountPercent,
  getVariantStockGrams,
  isVariantDiscounted,
  parseStoreOpenStatus,
  resolveStorefrontContent,
} from '../lib/storeData';
import type {
  CustomerProfile,
  DeliveryZone,
  GeoPoint,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductVariant,
  QrisPaymentInfo,
  StoreSettings,
} from '../types/store';
import {CustomerLocationPicker} from './CustomerLocationPicker';
import {OrderNotificationOptIn} from './OrderNotificationOptIn';
import {QrisCard} from './QrisCard';

export interface CartItem {
  key: string;
  product: Product;
  variant: ProductVariant;
  quantity: number;
  isWeighedItem?: boolean;
  weightGrams?: number;
  weightDisplay?: string;
  pricePerKg?: number;
}

interface OrderReceipt {
  orderNumber: string;
  customerName: string;
  deliveryMethod: 'cod' | 'pickup';
  deliveryZone?: DeliveryZone;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  qris?: QrisPaymentInfo;
  addressNote: string;
  notes: string;
  items: {
    productName: string;
    variantLabel: string;
    unitPrice: number;
    quantity: number;
    isWeighedItem?: boolean;
    weightDisplay?: string;
    pricePerKg?: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt?: string;
}

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  settings: StoreSettings;
  customer?: CustomerProfile | null;
  customerToken?: string | null;
  notificationPermission?: BrowserNotificationPermissionState;
  onRequestNotificationPermission?: () => Promise<void>;
  onSendTestNotification?: () => boolean;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart?: () => void;
  onOrderCreated: (order: {
    orderNumber: string;
    phoneLast4: string;
    deliveryMethod: 'cod' | 'pickup';
  }) => void;
  onOpenTracker: (code: string) => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  settings,
  customer,
  customerToken,
  notificationPermission,
  onRequestNotificationPermission,
  onSendTestNotification,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onOpenTracker,
}: CartDrawerProps) {
  const CHECKOUT_DRAFT_KEY = 'tdj_checkout_draft_v1';
  const loadDraft = (): {
    deliveryMethod?: 'cod' | 'pickup';
    paymentChoice?: 'PAY_ON_DELIVERY' | 'QRIS' | 'TRANSFER' | 'EWALLET';
    areaZone?: 'SEKITAR_GANG_MAKAM' | 'LUAR_GANG_MAKAM';
    addressNote?: string;
    notes?: string;
    customerCoords?: GeoPoint | null;
  } => {
    try {
      const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };
  const buildDefaultNotesFromProfile = (cust?: CustomerProfile | null): string => {
    if (!cust) return '';
    const slotText =
      cust.preferredDeliverySlot && cust.preferredDeliverySlot in CUSTOMER_DELIVERY_SLOT_LABELS
        ? `Waktu: ${CUSTOMER_DELIVERY_SLOT_LABELS[cust.preferredDeliverySlot]}`
        : '';
    const noteText = cust.defaultDeliveryNote?.trim() || '';
    return [slotText, noteText].filter(Boolean).join(' · ');
  };

  const initialDraft = loadDraft();
  const hasSavedDraftRef = useRef(Object.keys(initialDraft).length > 0);
  const appliedCustomerPrefIdRef = useRef<string | null>(null);

  const [customerName, setCustomerName] = useState(customer?.name || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [deliveryMethod, setDeliveryMethod] = useState<'cod' | 'pickup'>(
    initialDraft.deliveryMethod === 'pickup'
      ? 'pickup'
      : initialDraft.deliveryMethod === 'cod'
        ? 'cod'
        : customer?.preferredDeliveryMethod === 'pickup'
          ? 'pickup'
          : 'cod'
  );
  const [paymentChoice, setPaymentChoice] = useState<
    'PAY_ON_DELIVERY' | 'QRIS' | 'TRANSFER' | 'EWALLET'
  >(
    initialDraft.paymentChoice &&
      ['PAY_ON_DELIVERY', 'QRIS', 'TRANSFER', 'EWALLET'].includes(initialDraft.paymentChoice)
      ? initialDraft.paymentChoice
      : customer?.preferredPaymentMethod &&
          ['PAY_ON_DELIVERY', 'QRIS', 'TRANSFER', 'EWALLET'].includes(
            customer.preferredPaymentMethod
          )
        ? customer.preferredPaymentMethod
        : 'PAY_ON_DELIVERY'
  );
  const [areaZone, setAreaZone] = useState<'SEKITAR_GANG_MAKAM' | 'LUAR_GANG_MAKAM'>(
    initialDraft.areaZone === 'LUAR_GANG_MAKAM'
      ? 'LUAR_GANG_MAKAM'
      : initialDraft.areaZone === 'SEKITAR_GANG_MAKAM'
        ? 'SEKITAR_GANG_MAKAM'
        : customer?.preferredDeliveryZone === 'LUAR_GANG_MAKAM'
          ? 'LUAR_GANG_MAKAM'
          : 'SEKITAR_GANG_MAKAM'
  );
  const [addressNote, setAddressNote] = useState(
    initialDraft.addressNote || formatCustomerDeliveryAddress(customer)
  );
  const [notes, setNotes] = useState(initialDraft.notes || buildDefaultNotesFromProfile(customer));
  const [submitting, setSubmitting] = useState(false);
  const [confirmingQris, setConfirmingQris] = useState(false);
  const [qrisError, setQrisError] = useState('');
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [showReceiptPaper, setShowReceiptPaper] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [customerCoords, setCustomerCoords] = useState<GeoPoint | null>(
    initialDraft.customerCoords ?? customer?.savedCoords ?? null
  );
  const generateIdempotencyKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ck-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const cartSignature = `${items
    .map((i) => `${i.key}:${i.quantity}:${i.weightGrams || 0}`)
    .join('|')}::${deliveryMethod}::${paymentChoice}::${areaZone}`;

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [cartSignature]);

  useEffect(() => {
    try {
      localStorage.setItem(
        CHECKOUT_DRAFT_KEY,
        JSON.stringify({
          deliveryMethod,
          paymentChoice,
          areaZone,
          addressNote,
          notes,
          customerCoords,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [deliveryMethod, paymentChoice, areaZone, addressNote, notes, customerCoords]);

  useEffect(() => {
    if (!customer) {
      appliedCustomerPrefIdRef.current = null;
      return;
    }
    setCustomerName((prev) => prev || customer.name);
    setPhone((prev) => prev || customer.phone);
    setAddressNote((prev) =>
      prev === 'Gang Makam, Gunung Batin Udik' || !prev
        ? formatCustomerDeliveryAddress(customer)
        : prev
    );
    if (customer.savedCoords) {
      setCustomerCoords((prev) => prev ?? customer.savedCoords ?? null);
    }
    const profileKey = `${customer.id}:${customer.preferredDeliveryMethod || ''}:${customer.preferredPaymentMethod || ''}:${customer.preferredDeliveryZone || ''}:${customer.preferredDeliverySlot || ''}:${customer.defaultDeliveryNote || ''}`;
    if (!hasSavedDraftRef.current && appliedCustomerPrefIdRef.current !== profileKey) {
      appliedCustomerPrefIdRef.current = profileKey;
      if (customer.preferredDeliveryMethod) {
        setDeliveryMethod(customer.preferredDeliveryMethod);
      }
      if (customer.preferredPaymentMethod) {
        setPaymentChoice(customer.preferredPaymentMethod);
      }
      if (customer.preferredDeliveryZone) {
        setAreaZone(customer.preferredDeliveryZone);
      }
      const profileNote = buildDefaultNotesFromProfile(customer);
      if (profileNote) {
        setNotes((prev) => prev || profileNote);
      }
    }
  }, [customer]);

  useEffect(() => {
    if (items.length > 0 && receipt) {
      setReceipt(null);
      setQrisError('');
    }
  }, [items.length, receipt]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.variant.price * item.quantity, 0);
  const promoSavings = items.reduce((sum, item) => {
    if (
      item.isWeighedItem &&
      item.weightGrams &&
      item.variant.compareAtPrice &&
      item.pricePerKg &&
      item.variant.compareAtPrice > item.pricePerKg
    ) {
      const normalWeighed = calculatePriceFromGrams({
        grossGrams: item.weightGrams,
        pricePerKg: item.variant.compareAtPrice,
      }).finalSubtotal;
      return sum + Math.max(0, normalWeighed - item.variant.price) * item.quantity;
    }
    if (!item.isWeighedItem && isVariantDiscounted(item.variant) && item.variant.compareAtPrice) {
      return sum + Math.max(0, item.variant.compareAtPrice - item.variant.price) * item.quantity;
    }
    return sum;
  }, 0);
  const feeInfo = computeDeliveryFeeSummary({
    deliveryMethod,
    subtotal,
    settings,
    requestedZone: areaZone,
    customerCoords,
  });
  const freeDelivery = feeInfo.freeDelivery;
  const freeDeliveryShortfall = feeInfo.freeDeliveryShortfall;
  const freeDeliveryProgress = feeInfo.freeDeliveryProgress;
  const deliveryFee = feeInfo.deliveryFee;
  const grandTotal = subtotal + deliveryFee;
  const storeOpenStatus = parseStoreOpenStatus(settings.hours, settings.daysOpen);
  const isClosedBlocked = !storeOpenStatus.isOpen && settings.outsideHoursPolicy === 'BLOCK';
  const waDigits = normalizeWhatsappNumber(settings.whatsappNumber || '6285769535733');
  const cartWhatsappHref = (() => {
    if (!waDigits || items.length === 0) return '';
    const msg = buildCartWhatsappMessage({
      storeName: settings.name,
      customerName,
      phone,
      deliveryMethod,
      addressNote,
      storeAddress: settings.streetAddress,
      paymentChoice,
      items: items.map((item) => ({
        productName: item.product.name,
        variantLabel: item.variant.label,
        quantity: item.quantity,
        lineTotal: item.variant.price * item.quantity,
      })),
      subtotal,
      deliveryFee,
      total: grandTotal,
      notes,
    });
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
  })();
  const storeWaLink =
    receipt && waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
          buildOrderConfirmationWhatsappMessage({
            storeName: settings.name,
            orderNumber: receipt.orderNumber,
            customerName: receipt.customerName,
            deliveryMethod: receipt.deliveryMethod,
            addressNote: receipt.addressNote,
            storeAddress: settings.streetAddress,
            paymentMethod: receipt.paymentMethod,
            paymentStatus: receipt.paymentStatus,
            items: receipt.items,
            deliveryFee: receipt.deliveryFee,
            total: receipt.total,
            notes: receipt.notes,
            storeUrl: settings.storeUrl,
          })
        )}`
      : '';

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (isClosedBlocked) {
      setFormError(
        `Maaf, ${settings.name} sedang tutup (${storeOpenStatus.currentWibTime}) dan pesanan di luar jam buka (${storeOpenStatus.hoursLabel}) sementara ditutup.`
      );
      return;
    }
    if (!customerName.trim() || !phone.trim()) {
      setFormError('Mohon isi nama pemesan dan nomor HP/WhatsApp.');
      return;
    }
    if (deliveryMethod === 'cod' && !addressNote.trim()) {
      setFormError('Mohon lengkapi alamat dan patokan rumah pengantaran.');
      return;
    }
    if (feeInfo.outOfRange) {
      setFormError(
        `Jarak titik pengantaran (±${feeInfo.distanceKm?.toFixed(1)} km) melebihi batas jarak antar (${feeInfo.maxRadiusKm} km). Pilih Ambil di Toko atau hubungi WhatsApp toko.`
      );
      return;
    }

    const formattedAddressNote =
      deliveryMethod === 'cod'
        ? feeInfo.effectiveZone === 'LUAR_GANG_MAKAM' &&
          !/luar\s+gang\s+makam|antardusun/i.test(addressNote.trim())
          ? `[Luar Gang Makam] ${addressNote.trim()}`
          : addressNote.trim()
        : settings.streetAddress || 'Ambil langsung di Toko Dimas Jaya';

    setFormError('');
    setSubmitting(true);
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;

      const res = await apiFetch<{order?: OrderReceipt; error?: string}>(
        '/api/public/orders',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            customerName: customerName.trim(),
            phone: phone.trim(),
            deliveryMethod,
            deliveryZone: deliveryMethod === 'cod' ? feeInfo.effectiveZone : undefined,
            idempotencyKey: idempotencyKeyRef.current,
            paymentMethod:
              paymentChoice === 'QRIS'
                ? 'QRIS'
                : paymentChoice === 'TRANSFER'
                  ? 'TRANSFER'
                  : paymentChoice === 'EWALLET'
                    ? 'EWALLET'
                    : deliveryMethod === 'cod'
                      ? 'COD'
                      : 'TUNAI',
            addressNote: formattedAddressNote,
            notes: notes.trim(),
            customerCoords: deliveryMethod === 'cod' ? customerCoords : null,
            items: items.map((item) =>
              item.isWeighedItem && item.weightGrams
                ? {
                    productId: item.product.id,
                    variantId: item.variant.id,
                    isWeighedItem: true,
                    weightGrams: item.weightGrams,
                    quantity: item.quantity,
                  }
                : {
                    productId: item.product.id,
                    variantId: item.variant.id,
                    quantity: item.quantity,
                  }
            ),
          }),
        }
      );
      if (!res.ok || !res.data.order) {
        setFormError(res.data.error || 'Gagal mengirim pesanan.');
        return;
      }

      setReceipt(res.data.order);
      try {
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        // ignore storage errors
      }
      onOrderCreated({
        orderNumber: res.data.order.orderNumber,
        phoneLast4: phone.replace(/\D/g, '').slice(-4),
        deliveryMethod,
      });
    } catch {
      setFormError('Gagal terhubung ke server Toko Dimas Jaya.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmQrisPayment = async () => {
    if (!receipt) return;
    setConfirmingQris(true);
    setQrisError('');
    try {
      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
      const res = await apiFetch<{order?: OrderReceipt; error?: string}>(
        `/api/public/orders/${receipt.orderNumber}/qris-pay`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            phoneLast4: phone.replace(/\D/g, '').slice(-4),
          }),
        }
      );
      if (res.ok && res.data.order) {
        setReceipt(res.data.order);
      } else {
        setQrisError(res.data?.error || 'Gagal memverifikasi pembayaran QRIS.');
      }
    } catch {
      setQrisError('Tidak dapat terhubung ke server saat konfirmasi QRIS.');
    } finally {
      setConfirmingQris(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!receipt) return;
    const lines = [
      `Pesanan ${receipt.orderNumber} — ${settings.name}`,
      `Pemesan: ${receipt.customerName}`,
      `Metode Pengiriman: ${formatDeliveryMethodLabel(receipt.deliveryMethod)}${
        receipt.deliveryMethod === 'cod' && receipt.deliveryZone
          ? ` (${
              receipt.deliveryZone === 'LUAR_GANG_MAKAM'
                ? 'Zona Luar Gang Makam'
                : 'Zona Gang Makam'
            })`
          : ''
      }`,
      `Pembayaran: ${
        receipt.paymentMethod === 'QRIS'
          ? `QRIS (${receipt.paymentStatus || 'BELUM_BAYAR'})`
          : receipt.paymentMethod === 'TRANSFER'
            ? `Transfer Bank (${receipt.paymentStatus || 'BELUM_BAYAR'})`
            : receipt.paymentMethod === 'EWALLET'
              ? `E-Wallet (${receipt.paymentStatus || 'BELUM_BAYAR'})`
              : receipt.deliveryMethod === 'pickup'
                ? 'Tunai di Toko'
                : 'Bayar di Tempat (COD)'
      }`,
      ...(receipt.paymentMethod === 'TRANSFER' && settings.transferBankInfo
        ? [`Info Rekening: ${settings.transferBankInfo}`]
        : []),
      ...(receipt.paymentMethod === 'EWALLET' && settings.ewalletInfo
        ? [`Info E-Wallet: ${settings.ewalletInfo}`]
        : []),
      `${receipt.deliveryMethod === 'pickup' ? 'Lokasi Toko' : 'Alamat Antar'}: ${receipt.addressNote}`,
      ...(receipt.notes ? [`Catatan: ${receipt.notes}`] : []),
      '',
      ...receipt.items.map(
        (i) =>
          `- ${i.productName} (${i.weightDisplay || i.variantLabel}${
            i.isWeighedItem && i.pricePerKg ? ` @ ${formatRupiah(i.pricePerKg)}/kg` : ''
          }) x${i.quantity} = ${formatRupiah(i.unitPrice * i.quantity)}`
      ),
      '',
      `Subtotal: ${formatRupiah(receipt.subtotal)}`,
      `Ongkos Kirim: ${receipt.deliveryFee === 0 ? 'Gratis' : formatRupiah(receipt.deliveryFee)}`,
      `Total: ${formatRupiah(receipt.total)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 2500);
    } catch {
      setCopiedReceipt(false);
    }
  };

  const handleNewOrder = () => {
    idempotencyKeyRef.current = generateIdempotencyKey();
    setShowReceiptPaper(false);
    setReceipt(null);
    setQrisError('');
    if (!customer) {
      setCustomerName('');
      setPhone('');
      setNotes('');
    } else {
      setAddressNote(formatCustomerDeliveryAddress(customer));
      if (customer.preferredDeliveryMethod) setDeliveryMethod(customer.preferredDeliveryMethod);
      if (customer.preferredPaymentMethod) setPaymentChoice(customer.preferredPaymentMethod);
      if (customer.preferredDeliveryZone) setAreaZone(customer.preferredDeliveryZone);
      setNotes(buildDefaultNotesFromProfile(customer));
    }
    setCustomerCoords(customer?.savedCoords ?? null);
    onClose();
  };

  return (
    <>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Belanja Toko Dimas Jaya"
      className={`fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px] ${
        showReceiptPaper ? 'print:hidden' : ''
      }`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-zinc-950 h-full flex flex-col border-l border-zinc-200 dark:border-zinc-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {receipt ? 'Pesanan Tercatat' : 'Keranjang Belanja'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {settings.name} · Gang Makam, Gunung Batin Udik
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang"
            className="p-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="p-5 rounded-xl bg-[#F3F4F2] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <p className="text-xs font-mono font-medium text-[#14532D] dark:text-emerald-400 tabular-price">
                Kode Pesanan: {receipt.orderNumber}
              </p>
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Terima kasih, {receipt.customerName}
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {receipt.paymentMethod === 'QRIS' && receipt.paymentStatus !== 'LUNAS'
                  ? 'Scan kode QRIS (Simulasi Uji) di bawah ini agar kasir & kurir langsung memproses pesanan Anda.'
                  : receipt.paymentMethod === 'TRANSFER' && receipt.paymentStatus !== 'LUNAS'
                    ? 'Silakan transfer sesuai total belanja lalu kirim bukti transfer ke WhatsApp toko untuk verifikasi kasir.'
                    : receipt.paymentMethod === 'EWALLET' && receipt.paymentStatus !== 'LUNAS'
                      ? 'Silakan bayar melalui E-Wallet toko sesuai nominal lalu konfirmasi ke kasir via WhatsApp.'
                      : 'Pesanan Anda telah masuk ke sistem kasir & gudang Toko Dimas Jaya.'}
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] dark:text-emerald-400">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {receipt.deliveryMethod === 'pickup'
                    ? 'Siap diambil di toko ±10–15 menit setelah diproses kasir.'
                    : 'Estimasi tiba ±20–45 menit setelah pesanan disiapkan.'}
                </span>
              </p>
              <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                Verifikasi: {buildOrderVerificationCode(receipt)} · {formatReceiptTaxLabel(settings.isPkp)}
              </p>
            </div>

            {notificationPermission !== undefined && onRequestNotificationPermission && (
              <OrderNotificationOptIn
                compact
                permission={notificationPermission}
                onRequestPermission={onRequestNotificationPermission}
                onSendTest={onSendTestNotification}
              />
            )}

            {qrisError && (
              <p
                role="alert"
                className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2"
              >
                {qrisError}
              </p>
            )}

            {receipt.qris && (
              <QrisCard
                qris={receipt.qris}
                orderNumber={receipt.orderNumber}
                onConfirmPayment={
                  receipt.qris.gatewayStatus === 'PENDING'
                    ? handleConfirmQrisPayment
                    : undefined
                }
                confirming={confirmingQris}
              />
            )}

            {(receipt.paymentMethod === 'TRANSFER' || receipt.paymentMethod === 'EWALLET') &&
              receipt.paymentStatus !== 'LUNAS' && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#14532D] dark:text-emerald-300">
                    {receipt.paymentMethod === 'TRANSFER' ? (
                      <Landmark className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {receipt.paymentMethod === 'TRANSFER'
                        ? 'Instruksi Transfer Bank Toko'
                        : 'Instruksi Pembayaran E-Wallet'}
                    </span>
                  </div>
                  <p className="text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
                    {receipt.paymentMethod === 'TRANSFER'
                      ? settings.transferBankInfo ||
                        'Hubungi WhatsApp toko untuk nomor rekening Transfer Bank terbaru.'
                      : settings.ewalletInfo ||
                        'Hubungi WhatsApp toko untuk nomor E-Wallet (DANA/OVO/GoPay/ShopeePay).'}
                  </p>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                    Nominal pas: {formatRupiah(receipt.total)} · Berita: {receipt.orderNumber}
                  </p>
                </div>
              )}

            <div className="space-y-3">
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Rincian Belanja
              </p>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900 overflow-hidden">
                <div className="p-3.5 bg-zinc-50/70 dark:bg-zinc-900/60 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-zinc-500 dark:text-zinc-400">Metode Pengiriman</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#14532D] dark:text-emerald-400">
                      {receipt.deliveryMethod === 'pickup' ? (
                        <Store className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {formatDeliveryMethodLabel(receipt.deliveryMethod)}
                      {receipt.deliveryMethod === 'cod' && receipt.deliveryZone
                        ? ` · ${
                            receipt.deliveryZone === 'LUAR_GANG_MAKAM'
                              ? 'Luar Gang Makam'
                              : 'Zona Gang Makam'
                          }`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-zinc-500 dark:text-zinc-400 shrink-0">
                      {receipt.deliveryMethod === 'pickup' ? 'Lokasi Toko' : 'Alamat Antar'}
                    </span>
                    <span className="text-right font-medium text-zinc-800 dark:text-zinc-200">
                      {receipt.addressNote}
                    </span>
                  </div>
                  {receipt.notes && (
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-zinc-500 dark:text-zinc-400 shrink-0">Catatan</span>
                      <span className="text-right text-zinc-700 dark:text-zinc-300">
                        {receipt.notes}
                      </span>
                    </div>
                  )}
                </div>
                {receipt.items.map((item, idx) => (
                  <div
                    key={`${item.productName}-${idx}`}
                    className="p-3.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.productName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {item.weightDisplay || item.variantLabel}
                        {item.isWeighedItem && item.pricePerKg
                          ? ` · @ ${formatRupiah(item.pricePerKg)}/kg`
                          : ''}{' '}
                        · {item.quantity}x
                      </p>
                    </div>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-price shrink-0">
                      {formatRupiah(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
                <div className="p-3.5 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <span>Subtotal Barang</span>
                  <span className="tabular-price">{formatRupiah(receipt.subtotal)}</span>
                </div>
                <div className="p-3.5 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                  <span>
                    Ongkos Kirim
                    {receipt.deliveryMethod === 'cod' && receipt.deliveryZone
                      ? ` (${
                          receipt.deliveryZone === 'LUAR_GANG_MAKAM'
                            ? 'Luar Gang Makam'
                            : 'Gang Makam'
                        })`
                      : ''}
                  </span>
                  <span className="tabular-price">
                    {receipt.deliveryFee === 0 ? 'Gratis' : formatRupiah(receipt.deliveryFee)}
                  </span>
                </div>
                <div className="p-3.5 bg-zinc-50 dark:bg-zinc-900/90 flex items-center justify-between text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  <span>
                    Total Bayar (
                    {receipt.paymentMethod === 'QRIS'
                      ? receipt.paymentStatus === 'LUNAS'
                        ? 'QRIS Lunas (Simulasi)'
                        : 'QRIS (Simulasi Uji)'
                      : receipt.paymentMethod === 'TRANSFER'
                        ? receipt.paymentStatus === 'LUNAS'
                          ? 'Transfer Lunas'
                          : 'Transfer Bank'
                        : receipt.paymentMethod === 'EWALLET'
                          ? receipt.paymentStatus === 'LUNAS'
                            ? 'E-Wallet Lunas'
                            : 'E-Wallet'
                          : receipt.deliveryMethod === 'pickup'
                            ? 'Tunai di Toko'
                            : 'COD'}
                    )
                  </span>
                  <span className="tabular-price">{formatRupiah(receipt.total)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const code = receipt.orderNumber;
                  handleNewOrder();
                  onOpenTracker(code);
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Truck className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Lacak Status &amp; Peta Kurir</span>
              </button>

              <button
                type="button"
                onClick={() => setShowReceiptPaper(true)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Lihat &amp; Cetak Struk Belanja</span>
              </button>

              <button
                type="button"
                onClick={handleCopyReceipt}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {copiedReceipt ? (
                  <>
                    <Check className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Ringkasan Pesanan Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Salin Ringkasan Pesanan</span>
                  </>
                )}
              </button>

              {storeWaLink && (
                <a
                  href={storeWaLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 text-sm font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Kirim Konfirmasi ke WhatsApp</span>
                </a>
              )}

              <button
                type="button"
                onClick={handleNewOrder}
                className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer"
              >
                Selesai &amp; Kembali Belanja
              </button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-zinc-500 dark:text-zinc-400 mb-3">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Keranjang masih kosong
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs">
              Pilih beras, minyak goreng, telur, atau kebutuhan harian dari katalog {settings.name}.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-medium hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              Lihat Katalog
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitOrder} className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {!storeOpenStatus.isOpen && (
                <div
                  className={`rounded-xl border p-3 text-xs leading-relaxed ${
                    isClosedBlocked
                      ? 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                      : 'border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <strong>Toko sedang tutup ({storeOpenStatus.currentWibTime}).</strong> Jam operasional:{' '}
                  {storeOpenStatus.hoursLabel} ({storeOpenStatus.daysLabel}).{' '}
                  {isClosedBlocked
                    ? 'Pemesanan online di luar jam buka sedang dinonaktifkan sementara — silakan pesan kembali saat toko buka.'
                    : 'Pesanan tetap tercatat sebagai pra-pesanan dan akan diproses saat toko buka.'}
                </div>
              )}
              {onClearCart && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400 font-medium">
                    {items.reduce((s, i) => s + i.quantity, 0)} barang dipilih
                  </span>
                  {confirmClearCart ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="text-red-700 dark:text-red-400 font-medium">
                        Kosongkan?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearCart();
                          setConfirmClearCart(false);
                        }}
                        className="font-bold text-red-700 dark:text-red-400 underline cursor-pointer"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearCart(false)}
                        className="text-zinc-600 dark:text-zinc-400 cursor-pointer"
                      >
                        Batal
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearCart(true)}
                      className="text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      Kosongkan Keranjang
                    </button>
                  )}
                </div>
              )}

              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-900">
                {items.map((item) => {
                  const otherUsedGrams =
                    item.isWeighedItem && item.weightGrams
                      ? items.reduce(
                          (sum, other) =>
                            other.key !== item.key &&
                            other.product.id === item.product.id &&
                            other.isWeighedItem &&
                            other.weightGrams
                              ? sum + other.weightGrams * other.quantity
                              : sum,
                          0
                        )
                      : 0;
                  const maxQty =
                    item.isWeighedItem && item.weightGrams
                      ? Math.min(
                          50,
                          Math.max(
                            0,
                            Math.floor(
                              (getVariantStockGrams(item.variant) - otherUsedGrams) / item.weightGrams
                            )
                          )
                        )
                      : item.variant.stock;
                  return (
                    <div key={item.key} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.product.name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
                          {item.weightDisplay || item.variant.label}
                          {item.isWeighedItem && item.pricePerKg
                            ? ` · @ ${formatRupiah(item.pricePerKg)}/kg`
                            : ''}
                        </p>
                        <div className="flex items-baseline gap-1.5 flex-wrap mt-1.5">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                            {formatRupiah(item.variant.price * item.quantity)}
                          </p>
                          {!item.isWeighedItem &&
                            isVariantDiscounted(item.variant) &&
                            item.variant.compareAtPrice && (
                              <span className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through tabular-price">
                                {formatRupiah(item.variant.compareAtPrice * item.quantity)}
                              </span>
                            )}
                          {isVariantDiscounted(item.variant) && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                              Hemat {getVariantDiscountPercent(item.variant)}%
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.key)}
                          aria-label={`Hapus ${item.product.name}`}
                          className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>

                        <div className="flex items-center border border-zinc-300 dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(item.key, -1)}
                            aria-label="Kurangi jumlah"
                            className="p-1.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-l-lg cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={item.quantity >= maxQty}
                            onClick={() => onUpdateQuantity(item.key, 1)}
                            aria-label="Tambah jumlah"
                            className="p-1.5 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 rounded-r-lg cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Metode Pengiriman</span>
                </p>
                <div
                  role="radiogroup"
                  aria-label="Metode Pengiriman"
                  className="grid grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMethod === 'cod'}
                    onClick={() => setDeliveryMethod('cod')}
                    className={`flex flex-col items-start gap-1 p-3 rounded-xl text-left border transition-all cursor-pointer ${
                      deliveryMethod === 'cod'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-600 shadow-sm'
                        : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Truck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Antar</span>
                      </span>
                      {deliveryMethod === 'cod' && (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <span
                      className={`text-[11px] leading-snug ${
                        deliveryMethod === 'cod'
                          ? 'text-emerald-100'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      Kurir lokal ke rumah
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={deliveryMethod === 'pickup'}
                    onClick={() => setDeliveryMethod('pickup')}
                    className={`flex flex-col items-start gap-1 p-3 rounded-xl text-left border transition-all cursor-pointer ${
                      deliveryMethod === 'pickup'
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-600 shadow-sm'
                        : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Store className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Ambil di Toko</span>
                      </span>
                      {deliveryMethod === 'pickup' && (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <span
                      className={`text-[11px] leading-snug ${
                        deliveryMethod === 'pickup'
                          ? 'text-emerald-100'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      Gratis ongkir, siap di kasir
                    </span>
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  {deliveryMethod === 'cod' ? (
                    <motion.div
                      key="delivery-cod-info"
                      initial={{opacity: 0, y: 4}}
                      animate={{opacity: 1, y: 0}}
                      exit={{opacity: 0, y: -4}}
                      transition={{duration: 0.16}}
                      className="rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3 space-y-1.5"
                    >
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 font-medium tabular-price">
                        {feeInfo.outOfRange
                          ? `Lokasi ±${feeInfo.distanceKm?.toFixed(1)} km melewati batas antar ${feeInfo.maxRadiusKm} km.`
                          : freeDelivery
                            ? `Selamat! Gratis ongkir zona ${
                                feeInfo.effectiveZone === 'LUAR_GANG_MAKAM'
                                  ? 'Luar Gang Makam'
                                  : 'Gang Makam'
                              } aktif.`
                            : feeInfo.zoneFreeMin > 0
                              ? `Tambah belanja ${formatRupiah(freeDeliveryShortfall)} lagi untuk gratis ongkir zona ini (hemat ${formatRupiah(feeInfo.zoneBaseFee)}).`
                              : `Ongkir tetap zona ini: ${formatRupiah(feeInfo.zoneBaseFee)}.`}
                      </p>
                      <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-[#14532D] dark:bg-emerald-500 transition-[width] duration-300"
                          style={{width: `${freeDeliveryProgress}%`}}
                        />
                      </div>
                      <div className="pt-1.5 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                        <p className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                          Area Pengantaran:
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={feeInfo.forcedOutsideByDistance}
                            onClick={() => setAreaZone('SEKITAR_GANG_MAKAM')}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors ${
                              feeInfo.effectiveZone === 'SEKITAR_GANG_MAKAM'
                                ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                                : 'bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                            } ${feeInfo.forcedOutsideByDistance ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <span className="block font-semibold">Gang Makam &amp; Sekitar</span>
                            <span className="block text-[10px] opacity-85 tabular-price">
                              {formatRupiah(settings.deliveryFee)} (gratis ≥ {formatRupiah(settings.freeDeliveryMin)})
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAreaZone('LUAR_GANG_MAKAM')}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left cursor-pointer transition-colors ${
                              feeInfo.effectiveZone === 'LUAR_GANG_MAKAM'
                                ? 'bg-amber-700 dark:bg-amber-600 text-white border-amber-700 dark:border-amber-600'
                                : 'bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                            }`}
                          >
                            <span className="block font-semibold">Luar Gang Makam / Dusun</span>
                            <span className="block text-[10px] opacity-85 tabular-price">
                              {formatRupiah(settings.outsideDeliveryFee ?? 10000)}
                              {(settings.outsideFreeDeliveryMin ?? 150000) > 0
                                ? ` (gratis ≥ ${formatRupiah(settings.outsideFreeDeliveryMin ?? 150000)})`
                                : ''}
                            </span>
                          </button>
                        </div>
                        {feeInfo.outOfRange ? (
                          <p className="text-[11px] font-medium text-red-700 dark:text-red-300 leading-relaxed">
                            Jarak titik rumah (±{feeInfo.distanceKm?.toFixed(1)} km) melebihi batas antar maksimal ({feeInfo.maxRadiusKm} km). Silakan pilih Ambil di Toko atau hubungi WA toko.
                          </p>
                        ) : feeInfo.effectiveZone === 'LUAR_GANG_MAKAM' ? (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            {feeInfo.distanceKm !== null
                              ? `Jarak perkiraan ±${feeInfo.distanceKm.toFixed(1)} km dari toko${feeInfo.forcedOutsideByDistance ? ` (> ${feeInfo.localRadiusKm} km otomatis masuk Zona Luar)` : ''}. `
                              : ''}
                            Tarif Zona Luar Gang Makam sudah masuk ke total tagihan.
                          </p>
                        ) : feeInfo.distanceKm !== null ? (
                          <p className="text-[11px] text-[#14532D] dark:text-emerald-400">
                            Perkiraan jarak titik rumah: ±{feeInfo.distanceKm.toFixed(1)} km (Radius lokal ≤ {feeInfo.localRadiusKm} km).
                          </p>
                        ) : null}
                        <p className="flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 pt-0.5">
                          <Clock className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                          <span>Estimasi tiba ±20–45 menit setelah pesanan disiapkan toko.</span>
                        </p>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="delivery-pickup-info"
                      initial={{opacity: 0, y: 4}}
                      animate={{opacity: 1, y: 0}}
                      exit={{opacity: 0, y: -4}}
                      transition={{duration: 0.16}}
                      className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 p-3 space-y-1.5"
                    >
                      <div className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                        <MapPin className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {settings.name}:
                          </strong>{' '}
                          {settings.streetAddress}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                        <Clock className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>
                          Siap diambil ±10–15 menit setelah diproses · Jam buka: {settings.hours} · Tanpa biaya kirim
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Cara Pembayaran</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('PAY_ON_DELIVERY')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentChoice === 'PAY_ON_DELIVERY'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{deliveryMethod === 'cod' ? 'Bayar COD (Tunai)' : 'Tunai di Toko'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('QRIS')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentChoice === 'QRIS'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>QRIS (Simulasi Uji)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('TRANSFER')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentChoice === 'TRANSFER'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Transfer Bank</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('EWALLET')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentChoice === 'EWALLET'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>E-Wallet</span>
                  </button>
                </div>
                {(paymentChoice === 'TRANSFER' || paymentChoice === 'EWALLET') && (
                  <div className="rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {paymentChoice === 'TRANSFER'
                        ? 'Tujuan Transfer Bank Toko'
                        : 'Tujuan E-Wallet Toko'}
                    </p>
                    <p className="leading-relaxed">
                      {paymentChoice === 'TRANSFER'
                        ? settings.transferBankInfo ||
                          'Nomor rekening akan dikonfirmasi oleh kasir via WhatsApp.'
                        : settings.ewalletInfo ||
                          'Nomor E-Wallet (DANA/OVO/GoPay) akan dikonfirmasi via WhatsApp.'}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Data Pemesan {customer ? '(Terisi dari Profil)' : ''}</span>
                  </p>
                  {customer &&
                    (customer.preferredDeliveryMethod ||
                      customer.preferredPaymentMethod ||
                      customer.landmark ||
                      customer.secondaryPhone) && (
                      <span className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
                        Preferensi tersimpan aktif
                      </span>
                    )}
                </div>
                {customer?.secondaryPhone && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Kontak cadangan profil: <span className="font-mono">{customer.secondaryPhone}</span>
                  </p>
                )}

                <div>
                  <label htmlFor="order-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    id="order-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Contoh: Ibu Siti / Pak Budi"
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="order-phone" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Nomor HP / WhatsApp
                  </label>
                  <input
                    id="order-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xx-xxxx-xxxx"
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                  />
                </div>

                {deliveryMethod === 'cod' && (
                  <div className="space-y-2">
                    <label htmlFor="order-address" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Alamat / Patokan Rumah
                    </label>
                    <input
                      id="order-address"
                      type="text"
                      required
                      value={addressNote}
                      onChange={(e) => setAddressNote(e.target.value)}
                      placeholder={
                        resolveStorefrontContent(settings.storefrontContent).addressPlaceholder
                      }
                      className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                    />
                    <CustomerLocationPicker
                      mapInstanceId="checkout-customer-pin-map"
                      coords={customerCoords}
                      onChangeCoords={setCustomerCoords}
                      addressText={addressNote}
                      customerLabel={customerName.trim() || 'Titik Rumah Anda'}
                      storeName={settings.name}
                      storeAddress={settings.fullAddress}
                      storeCoords={settings.storeCoords}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="order-notes" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    id="order-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: diantar sore jam 4"
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500 focus:ring-1 focus:ring-[#14532D] dark:focus:ring-emerald-500"
                  />
                </div>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3"
                >
                  {formError}
                </p>
              )}
            </div>

            <div className="p-6 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 space-y-2.5">
              {promoSavings > 0 && (
                <div className="flex items-center justify-between text-xs font-medium text-[#14532D] dark:text-emerald-400">
                  <span>Hemat Diskon Promo</span>
                  <span className="tabular-price">-{formatRupiah(promoSavings)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Subtotal Barang</span>
                <span className="tabular-price">{formatRupiah(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Ongkos Kirim ({formatDeliveryMethodLabel(deliveryMethod)})</span>
                <span className="tabular-price">
                  {deliveryFee === 0 ? 'Gratis' : formatRupiah(deliveryFee)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm pt-1 border-t border-zinc-200 dark:border-zinc-800">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Total Bayar</span>
                <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                  {formatRupiah(grandTotal)}
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting || feeInfo.outOfRange || isClosedBlocked}
                className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Mengirim Pesanan...'
                  : isClosedBlocked
                    ? 'Toko Sedang Tutup · Pesanan Ditutup'
                    : paymentChoice === 'QRIS'
                      ? `Buat Pesanan & Tampilkan QRIS (${formatDeliveryMethodLabel(deliveryMethod)})`
                      : paymentChoice === 'TRANSFER'
                        ? `Buat Pesanan · Transfer Bank (${formatDeliveryMethodLabel(deliveryMethod)})`
                        : paymentChoice === 'EWALLET'
                          ? `Buat Pesanan · E-Wallet (${formatDeliveryMethodLabel(deliveryMethod)})`
                          : `Buat Pesanan (${deliveryMethod === 'cod' ? 'Antar · COD' : 'Ambil di Toko'})`}
              </button>
              {cartWhatsappHref && (
                <a
                  href={cartWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Kirim Daftar Belanja ke WhatsApp</span>
                </a>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
    <CustomerReceiptModal
      order={
        showReceiptPaper && receipt
          ? {
              ...receipt,
              source: 'ONLINE',
              phone: customer?.phone || undefined,
            }
          : null
      }
      settings={settings}
      onClose={() => setShowReceiptPaper(false)}
    />
    </>
  );
}
