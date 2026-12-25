import {
  Bell,
  BellOff,
  Bluetooth,
  Camera,
  CheckCircle2,
  LockOpen,
  MessageCircle,
  Minus,
  PauseCircle,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Scale,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {FormEvent, type KeyboardEvent, useEffect, useRef, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {renderQrDataUrl} from '../../lib/qris';
import {buildCourierWhatsappMessage, normalizeWhatsappNumber} from '../../lib/qrisHelpers';
import {
  buildOrderVerificationCode,
  DEFAULT_STORE_SETTINGS,
  extractShortUnitWord,
  formatRupiah,
  formatShortDate,
  getDiscountReasonBadge,
  getProductSellingMode,
  getVariantDiscountPercent,
  getVariantStockGrams,
  isVariantDiscounted,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  ProductSellingMode,
  STORE_CATEGORIES,
} from '../../lib/storeData';
import {
  connectThermalPrinter,
  disconnectThermalPrinter,
  getThermalPrinterStatus,
  isWebBluetoothSupported,
  printOrderThermalReceipt,
  subscribeThermalPrinter,
  type ThermalPaperWidth,
  type ThermalPrinterStatus,
} from '../../lib/thermalPrinter';
import type {
  CashierShift,
  DivisionRole,
  KasbonRecord,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductVariant,
  PublicStaffProfile,
  StoreSettings,
} from '../../types/store';
import {QrisCard} from '../QrisCard';
import {ReceiptPaper} from '../ReceiptPaper';
import {BarcodeScannerModal} from './BarcodeScannerModal';
import {ScaleCalculatorPanel, type WeighedBasketPayload} from './ScaleCalculatorPanel';
import {
  calculatePriceFromGrams,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
  formatRupiahInt,
} from '../../lib/scaleCalculator';

type PosBasketItem =
  | {
      kind: 'UNIT';
      key: string;
      product: Product;
      variant: ProductVariant;
      quantity: number;
    }
  | {
      kind: 'WEIGHT';
      key: string;
      weighed: WeighedBasketPayload;
    };

type HeldTicketItem =
  | {kind?: 'UNIT'; productId: string; variantId: string; quantity: number}
  | {kind: 'WEIGHT'; weighed: WeighedBasketPayload};

interface HeldReceiptTicket {
  id: string;
  customerName: string;
  phone: string;
  paymentMethod: PaymentMethod;
  discountMode: 'RP' | 'PERCENT';
  discountValue: string;
  notes: string;
  savedAt: string;
  items: HeldTicketItem[];
}

interface CashierPosTabProps {
  role: DivisionRole;
  products: Product[];
  orders: Order[];
  shifts: CashierShift[];
  couriers?: PublicStaffProfile[];
  kasbon?: KasbonRecord[];
  settings?: StoreSettings | null;
  overview?: {
    todayCashSales?: number;
    todayPendingCodCash?: number;
    todayQrisSales?: number;
    todayKasbonSales?: number;
    todayEstimatedProfit?: number;
    unsettledCodCount?: number;
    unsettledCodAmount?: number;
  } | null;
  whatsappAutoEnabled?: boolean;
  currentUserId?: string;
  authToken: string;
  onRefresh: () => Promise<void>;
}

const HELD_POS_KEY = 'tdj_pos_held_v1';

function buildPosWhatsappReceiptLink(
  order: Order & {cashPaid?: number; changeDue?: number},
  storeName = 'Toko Dimas Jaya'
): string {
  const digits = (order.phone || '').replace(/\D/g, '');
  const isMasked = (order.phone || '').includes('*');
  const waFromLink = order.waContactLink?.match(/https:\/\/wa\.me\/(\d+)/i)?.[1] || '';
  const waPhone = !isMasked && digits.length >= 8 ? normalizeWhatsappNumber(digits) : waFromLink;
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const message = buildCourierWhatsappMessage({
    customerName: order.customerName || 'Pembeli Toko',
    orderNumber: order.orderNumber,
    courierName: order.courierName || 'Kasir Toko',
    addressNote: order.addressNote || '',
    total: order.total,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    trigger: 'POS_STRUK',
    storeUrl: origin,
    storeName,
    discountAmount: order.discountAmount,
    cashPaid: order.cashPaid,
    changeDue: order.changeDue,
    items: order.items,
  });
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function playOnlineOrderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [
      {freq: 880, start: 0, dur: 0.14},
      {freq: 1174.66, start: 0.16, dur: 0.22},
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = t.freq;
      gain.gain.setValueAtTime(0.14, now + t.start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // ignore Web Audio block prior to interaction
  }
}

export function CashierPosTab({
  role,
  products,
  orders,
  shifts,
  couriers = [],
  kasbon = [],
  settings = null,
  overview = null,
  whatsappAutoEnabled = false,
  currentUserId,
  authToken,
  onRefresh,
}: CashierPosTabProps) {
  const isLeader = role === 'PEMILIK' || role === 'DIREKTUR';
  const openShift =
    shifts.find((s) => s.status === 'TERBUKA' && (!currentUserId || s.cashierId === currentUserId)) ||
    (isLeader ? shifts.find((s) => s.status === 'TERBUKA') : null) ||
    null;

  const [fastPosMode, setFastPosMode] = useState(false);
  const [posLeftView, setPosLeftView] = useState<'CATALOG' | 'SCALE'>('CATALOG');
  const [editingWeighedItem, setEditingWeighedItem] = useState<WeighedBasketPayload | null>(null);
  const [preselectedScaleItem, setPreselectedScaleItem] = useState<{
    productId: string;
    productName: string;
    pricePerKg: number;
    key: number;
  } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [searchPos, setSearchPos] = useState('');
  const [posCategory, setPosCategory] = useState<ProductCategory>('Semua');
  const [posSellingMode, setPosSellingMode] = useState<'ALL' | ProductSellingMode>('ALL');
  const [posInStockOnly, setPosInStockOnly] = useState(false);
  const [posPromoOnly, setPosPromoOnly] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [basket, setBasket] = useState<PosBasketItem[]>([]);
  const [customerName, setCustomerName] = useState('Pembeli Toko');
  const [phone, setPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TUNAI');
  const [kasbonDueDate, setKasbonDueDate] = useState('');
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [posKasbonApprovalSending, setPosKasbonApprovalSending] = useState(false);
  const [posKasbonApprovalMsg, setPosKasbonApprovalMsg] = useState('');
  const [discountMode, setDiscountMode] = useState<'RP' | 'PERCENT'>('RP');
  const [discountAmount, setDiscountAmount] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [notes, setNotes] = useState('');
  const [posError, setPosError] = useState('');
  const [posSuccess, setPosSuccess] = useState('');
  const [lastPosOrder, setLastPosOrder] = useState<
    (Order & {cashPaid?: number; changeDue?: number}) | null
  >(null);
  const [receiptModalOrder, setReceiptModalOrder] = useState<
    (Order & {cashPaid?: number; changeDue?: number}) | null
  >(null);
  const [receiptQrDataUrl, setReceiptQrDataUrl] = useState<string>('');
  const [orderActionError, setOrderActionError] = useState('');
  const [orderActionSuccess, setOrderActionSuccess] = useState('');
  const [pendingCancelApproval, setPendingCancelApproval] = useState<{
    order: Order;
    reason: string;
    serverMessage: string;
    submitting: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Thermal printer & Official WA state
  const [printerStatus, setPrinterStatus] = useState<ThermalPrinterStatus>(() =>
    getThermalPrinterStatus()
  );
  const [connectingPrinter, setConnectingPrinter] = useState(false);
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>('58mm');
  const [printingThermalId, setPrintingThermalId] = useState<string | null>(null);
  const [printerFeedback, setPrinterFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [sendingWaId, setSendingWaId] = useState<string | null>(null);
  const [waFeedback, setWaFeedback] = useState<{
    orderId: string;
    orderNumber: string;
    ok: boolean;
    text: string;
    fallbackWaLink?: string;
  } | null>(null);

  // Incoming online order audio alarm & closing summary toggle
  const [alarmEnabled, setAlarmEnabled] = useState(true);
  const [newOnlineAlertCount, setNewOnlineAlertCount] = useState(0);
  const prevPendingOnlineIdsRef = useRef<Set<string> | null>(null);
  const [showDailyClosingReport, setShowDailyClosingReport] = useState(false);

  // Filters for online queue & POS history
  const [onlineStatusFilter, setOnlineStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [onlineSearch, setOnlineSearch] = useState('');
  const [posHistorySearch, setPosHistorySearch] = useState('');
  const [showShiftHistory, setShowShiftHistory] = useState(false);

  const [heldTickets, setHeldTickets] = useState<HeldReceiptTicket[]>(() => {
    try {
      const raw = window.sessionStorage.getItem(HELD_POS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    return subscribeThermalPrinter((status) => setPrinterStatus(status));
  }, []);

  useEffect(() => {
    if (paymentMethod !== 'KASBON') {
      setPosKasbonApprovalMsg('');
      return;
    }
    if (!kasbonDueDate) {
      const days = Math.max(1, Math.min(365, Math.round(settings?.kasbonDueDays ?? 14)));
      const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      const yyyy = target.getFullYear();
      const mm = String(target.getMonth() + 1).padStart(2, '0');
      const dd = String(target.getDate()).padStart(2, '0');
      setKasbonDueDate(`${yyyy}-${mm}-${dd}`);
    }
  }, [paymentMethod, kasbonDueDate, settings?.kasbonDueDays]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(HELD_POS_KEY, JSON.stringify(heldTickets));
    } catch {
      // ignore storage errors
    }
  }, [heldTickets]);

  useEffect(() => {
    if (!receiptModalOrder) {
      setReceiptQrDataUrl('');
      return;
    }
    let active = true;
    const verificationCode = buildOrderVerificationCode(receiptModalOrder);
    renderQrDataUrl(verificationCode)
      .then((url) => {
        if (active) setReceiptQrDataUrl(url);
      })
      .catch(() => {
        if (active) setReceiptQrDataUrl('');
      });
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setReceiptModalOrder(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [receiptModalOrder]);

  // Shift open / close controls
  const [showShiftModal, setShowShiftModal] = useState<'open' | 'close' | null>(null);
  const [shiftCashInput, setShiftCashInput] = useState('');
  const [shiftNoteInput, setShiftNoteInput] = useState('');
  const [shiftSaving, setShiftSaving] = useState(false);
  const [shiftError, setShiftError] = useState('');

  const [confirmingQrisId, setConfirmingQrisId] = useState<string | null>(null);
  const [assigningCourierId, setAssigningCourierId] = useState<string | null>(null);
  const [editingFeeOrderId, setEditingFeeOrderId] = useState<string | null>(null);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('');
  const [savingDeliveryFee, setSavingDeliveryFee] = useState(false);

  const filteredProducts = products.filter((p) => {
    if (posCategory !== 'Semua' && p.category !== posCategory) return false;
    if (posSellingMode !== 'ALL' && getProductSellingMode(p) !== posSellingMode) return false;
    if (posInStockOnly && !p.variants.some((v) => v.stock > 0)) return false;
    if (posPromoOnly && !p.variants.some((v) => isVariantDiscounted(v))) return false;
    const q = searchPos.trim().toLowerCase();
    return (
      q === '' ||
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.variants.some((v) => (v.sku || '').toLowerCase().includes(q))
    );
  });

  const basketQtyMap = new Map(
    basket
      .filter((i): i is Extract<PosBasketItem, {kind: 'UNIT'}> => i.kind === 'UNIT')
      .map((i) => [i.key, i.quantity])
  );

  const addToBasket = (product: Product, variant: ProductVariant) => {
    if (variant.stock <= 0) return;
    const key = `${product.id}__${variant.id}`;
    setBasket((prev) => {
      const existing = prev.find((i) => i.kind === 'UNIT' && i.key === key);
      if (existing && existing.kind === 'UNIT') {
        if (existing.quantity >= variant.stock) return prev;
        return prev.map((i) =>
          i.kind === 'UNIT' && i.key === key ? {...i, quantity: i.quantity + 1} : i
        );
      }
      return [...prev, {kind: 'UNIT', key, product, variant, quantity: 1}];
    });
  };

  const weighedGramsByProduct = new Map<string, number>();
  for (const item of basket) {
    if (item.kind === 'WEIGHT' && item.weighed.productId) {
      weighedGramsByProduct.set(
        item.weighed.productId,
        (weighedGramsByProduct.get(item.weighed.productId) || 0) + item.weighed.weightGrams
      );
    }
  }

  const handleAddWeighedItem = (payload: WeighedBasketPayload) => {
    if (payload.productId) {
      const liveProd = products.find((p) => p.id === payload.productId);
      const primaryVar = liveProd?.variants[0];
      if (liveProd && primaryVar) {
        const availableGrams = getVariantStockGrams(primaryVar);
        const usedGramsExclEdit = basket.reduce((sum, item) => {
          if (item.kind !== 'WEIGHT') return sum;
          if (payload.editKey && item.key === payload.editKey) return sum;
          if (item.weighed.productId !== payload.productId) return sum;
          return sum + item.weighed.weightGrams;
        }, 0);
        if (usedGramsExclEdit + payload.weightGrams > availableGrams) {
          const remaining = Math.max(0, availableGrams - usedGramsExclEdit);
          const remLabel =
            remaining >= 100
              ? formatGramsSummary(remaining).compactWeightLabel
              : `${remaining} g`;
          setPosError(
            `Stok ${liveProd.name} tersisa ${remLabel} lagi setelah keranjang kasir saat ini.`
          );
          return;
        }
      }
    }
    if (payload.editKey) {
      setBasket((prev) =>
        prev.map((i) =>
          i.kind === 'WEIGHT' && i.key === payload.editKey
            ? {...i, weighed: {...payload, editKey: undefined}}
            : i
        )
      );
      setEditingWeighedItem(null);
      setPosSuccess(`Item timbang ${payload.productName} (${payload.weightDisplay}) diperbarui.`);
      setPosError('');
      return;
    }
    const key = `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setBasket((prev) => [...prev, {kind: 'WEIGHT', key, weighed: payload}]);
    setPosSuccess(
      `Masuk struk: ${payload.productName} ${payload.weightDisplay} = ${formatRupiah(
        payload.finalSubtotal
      )}`
    );
    setPosError('');
  };

  const tryAddBySku = (rawCode: string, fromCamera = false): boolean => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return false;
    for (const p of products) {
      const matchedVar = p.variants.find(
        (v) => v.sku && v.sku.trim().toLowerCase() === q
      );
      if (matchedVar) {
        if (matchedVar.stock <= 0) {
          setScanNotice(`Stok ${p.name} (${matchedVar.label}) habis.`);
          return true;
        }
        addToBasket(p, matchedVar);
        setScanNotice(
          `Masuk struk${fromCamera ? ' via kamera' : ' via SKU'}: ${p.name} (${matchedVar.label})`
        );
        setSearchPos('');
        return true;
      }
    }
    if (fromCamera) {
      setSearchPos(rawCode.trim());
      setScanNotice(`Kode ${rawCode.trim()} tidak persis cocok di SKU. Menampilkan hasil pencarian.`);
    }
    return false;
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    if (tryAddBySku(searchPos, false)) {
      e.preventDefault();
    }
  };

  const updateBasketQty = (key: string, delta: number) => {
    setBasket((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          if (item.kind === 'WEIGHT') {
            return delta < 0 ? null : item;
          }
          const next = item.quantity + delta;
          if (next > item.variant.stock) return item;
          return {...item, quantity: next};
        })
        .filter((item): item is PosBasketItem => {
          if (!item) return false;
          if (item.kind === 'WEIGHT') return true;
          return item.quantity > 0;
        })
    );
  };

  const removeBasketItem = (key: string) => {
    if (editingWeighedItem?.editKey === key) {
      setEditingWeighedItem(null);
    }
    setBasket((prev) => prev.filter((item) => item.key !== key));
  };

  const basketSubtotal = basket.reduce(
    (sum, item) =>
      sum + (item.kind === 'UNIT' ? item.variant.price * item.quantity : item.weighed.finalSubtotal),
    0
  );
  const rawDiscNum = Math.max(0, Number(discountAmount || 0) || 0);
  const parsedDiscount =
    discountMode === 'PERCENT'
      ? Math.min(
          basketSubtotal,
          Math.round((basketSubtotal * Math.min(100, rawDiscNum)) / 100)
        )
      : Math.min(basketSubtotal, Math.round(rawDiscNum));
  const basketTotal = Math.max(0, basketSubtotal - parsedDiscount);
  const parsedCashReceived = Math.max(0, Math.round(Number(cashReceived || 0) || 0));
  const cashChange = parsedCashReceived - basketTotal;

  const handleHoldReceipt = () => {
    if (basket.length === 0) return;
    const ticket: HeldReceiptTicket = {
      id: `hold-${Date.now()}`,
      customerName: customerName.trim() || 'Pembeli Toko',
      phone: phone.trim(),
      paymentMethod,
      discountMode,
      discountValue: discountAmount,
      notes: notes.trim(),
      savedAt: new Date().toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'}),
      items: basket.map((b) =>
        b.kind === 'UNIT'
          ? {
              kind: 'UNIT',
              productId: b.product.id,
              variantId: b.variant.id,
              quantity: b.quantity,
            }
          : {
              kind: 'WEIGHT',
              weighed: b.weighed,
            }
      ),
    };
    setHeldTickets((prev) => [ticket, ...prev].slice(0, 8));
    setBasket([]);
    setEditingWeighedItem(null);
    setCustomerName('Pembeli Toko');
    setPhone('');
    setDiscountAmount('');
    setCashReceived('');
    setNotes('');
    setPosSuccess(`Struk ${ticket.customerName} ditahan sementara.`);
    setPosError('');
  };

  const handleResumeTicket = (ticket: HeldReceiptTicket) => {
    const restored: PosBasketItem[] = [];
    const usedResumedGrams = new Map<string, number>();
    const skippedLabels: string[] = [];

    for (const item of ticket.items) {
      if (item.kind === 'WEIGHT') {
        if (item.weighed.productId) {
          const liveProd = products.find((p) => p.id === item.weighed.productId);
          const primaryVar = liveProd?.variants[0];
          if (liveProd && primaryVar) {
            const availGrams = getVariantStockGrams(primaryVar);
            const prevUsed = usedResumedGrams.get(liveProd.id) || 0;
            if (availGrams < prevUsed + item.weighed.weightGrams) {
              skippedLabels.push(`${item.weighed.productName} (${item.weighed.weightDisplay})`);
              continue;
            }
            usedResumedGrams.set(liveProd.id, prevUsed + item.weighed.weightGrams);
          }
        }
        restored.push({
          kind: 'WEIGHT',
          key: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          weighed: item.weighed,
        });
        continue;
      }
      const product = products.find((p) => p.id === item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (product && variant && variant.stock > 0) {
        const clampedQty = Math.min(item.quantity, variant.stock);
        if (clampedQty < item.quantity) {
          skippedLabels.push(`${product.name} disesuaikan ke ${clampedQty}`);
        }
        restored.push({
          kind: 'UNIT',
          key: `${product.id}__${variant.id}`,
          product,
          variant,
          quantity: clampedQty,
        });
      } else if (product) {
        skippedLabels.push(`${product.name} (stok habis)`);
      }
    }
    setBasket(restored);
    setCustomerName(ticket.customerName);
    setPhone(ticket.phone);
    setPaymentMethod(ticket.paymentMethod);
    setDiscountMode(ticket.discountMode);
    setDiscountAmount(ticket.discountValue);
    setNotes(ticket.notes);
    setHeldTickets((prev) => prev.filter((t) => t.id !== ticket.id));
    setPosSuccess(`Struk ${ticket.customerName} dipanggil kembali.`);
    setPosError(
      skippedLabels.length > 0
        ? `Sebagian item ditunda disesuaikan karena stok berubah: ${skippedLabels.join(', ')}.`
        : ''
    );
  };

  const handleCheckoutPos = async (e: FormEvent) => {
    e.preventDefault();
    if (basket.length === 0) {
      setPosError('Pilih minimal 1 barang untuk transaksi kasir.');
      return;
    }
    if (paymentMethod === 'TUNAI' && cashReceived !== '' && parsedCashReceived < basketTotal) {
      setPosError('Nominal uang diterima kurang dari total tagihan.');
      return;
    }
    setPosError('');
    setPosSuccess('');
    setSubmitting(true);
    const paidCashPayload =
      paymentMethod === 'TUNAI'
        ? cashReceived !== '' && parsedCashReceived >= basketTotal
          ? parsedCashReceived
          : basketTotal
        : undefined;
    try {
      const res = await apiFetch<{order?: Order; error?: string}>('/api/ops/pos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          customerName: customerName.trim() || 'Pembeli Toko',
          phone: phone.trim() || '-',
          paymentMethod,
          cashPaid: paidCashPayload,
          kasbonDueDate: paymentMethod === 'KASBON' && kasbonDueDate ? kasbonDueDate : undefined,
          overrideCreditLimit:
            paymentMethod === 'KASBON' && isLeader && overrideCreditLimit ? true : undefined,
          discountAmount: parsedDiscount,
          notes: notes.trim(),
          items: basket.map((i) =>
            i.kind === 'UNIT'
              ? {
                  productId: i.product.id,
                  variantId: i.variant.id,
                  quantity: i.quantity,
                }
              : {
                  isWeighedItem: true,
                  productId: i.weighed.productId,
                  productName: i.weighed.productName,
                  weightGrams: i.weighed.weightGrams,
                  tareGrams: i.weighed.tareGrams,
                  weightDisplay: i.weighed.weightDisplay,
                  pricePerKg: i.weighed.pricePerKg,
                  roundingStep: i.weighed.roundingStep,
                  roundingDirection: i.weighed.roundingDirection,
                  maxGrams: i.weighed.maxGrams,
                  fromNominalRupiah: i.weighed.fromNominalRupiah,
                }
          ),
        }),
      });
      if (!res.ok || !res.data.order) {
        setPosError(res.data.error || 'Gagal mencatat transaksi kasir.');
        return;
      }

      const paidCash =
        paymentMethod === 'TUNAI'
          ? res.data.order.cashPaid ??
            (cashReceived !== '' && parsedCashReceived >= basketTotal
              ? parsedCashReceived
              : res.data.order.total)
          : undefined;
      const enrichedOrder = {
        ...res.data.order,
        cashPaid: paidCash,
        changeDue:
          res.data.order.changeDue ??
          (paidCash !== undefined ? Math.max(0, paidCash - res.data.order.total) : undefined),
      };
      setLastPosOrder(enrichedOrder);
      setReceiptModalOrder(enrichedOrder);
      setPosSuccess(
        `Transaksi #${res.data.order.orderNumber} (${formatRupiah(res.data.order.total)}) tercatat.`
      );
      setBasket([]);
      setEditingWeighedItem(null);
      setCustomerName('Pembeli Toko');
      setPhone('');
      setKasbonDueDate('');
      setOverrideCreditLimit(false);
      setDiscountAmount('');
      setCashReceived('');
      setNotes('');
      setPaymentMethod('TUNAI');
      await onRefresh();
    } catch {
      setPosError('Gagal terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCloseShift = async (e: FormEvent) => {
    e.preventDefault();
    if (!showShiftModal) return;
    setShiftSaving(true);
    setShiftError('');
    try {
      const endpoint =
        showShiftModal === 'open' ? '/api/ops/shifts/open' : '/api/ops/shifts/close';
      const payload =
        showShiftModal === 'open'
          ? {openingCash: Number(shiftCashInput || 0), note: shiftNoteInput.trim()}
          : {
              shiftId: openShift?.id,
              countedCash: Number(shiftCashInput || 0),
              note: shiftNoteInput.trim(),
            };

      const res = await apiFetch<{shift?: CashierShift; error?: string}>(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setShiftError(res.data.error || 'Gagal memproses shift kasir.');
        return;
      }
      setShowShiftModal(null);
      setShiftCashInput('');
      setShiftNoteInput('');
      await onRefresh();
    } catch {
      setShiftError('Gagal menghubungi server toko.');
    } finally {
      setShiftSaving(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: OrderStatus) => {
    setOrderActionError('');
    setOrderActionSuccess('');
    try {
      const res = await apiFetch<{error?: string; requiresApproval?: boolean}>(
        `/api/ops/orders/${orderId}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({status}),
        }
      );
      if (res.ok) {
        setPendingCancelApproval(null);
        await onRefresh();
      } else if (res.status === 403 && res.data.requiresApproval && status === 'DIBATALKAN') {
        const targetOrder = orders.find((o) => o.id === orderId);
        if (targetOrder) {
          setPendingCancelApproval({
            order: targetOrder,
            reason: '',
            serverMessage:
              res.data.error ||
              'Pembatalan pesanan LUNAS / KASBON oleh Kasir memerlukan persetujuan Pemilik.',
            submitting: false,
          });
          return;
        }
        setOrderActionError(res.data.error || 'Aksi tidak diizinkan untuk peran Anda.');
      } else {
        setOrderActionError(res.data.error || 'Aksi tidak diizinkan untuk peran Anda.');
      }
    } catch {
      setOrderActionError('Gagal memperbarui status pesanan.');
    }
  };

  const handleSubmitCancelApproval = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingCancelApproval) return;
    const {order, reason} = pendingCancelApproval;
    if (reason.trim().length < 4) {
      setOrderActionError('Mohon isi alasan pembatalan pesanan minimal 4 karakter.');
      return;
    }
    setOrderActionError('');
    setPendingCancelApproval({...pendingCancelApproval, submitting: true});
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          actionType: 'BATAL_ORDER',
          targetId: order.id,
          targetLabel: `#${order.orderNumber} · ${order.customerName} (${formatRupiah(order.total)})`,
          reason: reason.trim(),
        }),
      });
      if (!res.ok) {
        setOrderActionError(res.data.error || 'Gagal mengirim pengajuan batal pesanan.');
        setPendingCancelApproval((prev) => (prev ? {...prev, submitting: false} : null));
        return;
      }
      setPendingCancelApproval(null);
      setOrderActionSuccess(
        `Pengajuan pembatalan #${order.orderNumber} dikirim ke Antrean Persetujuan Pemilik.`
      );
      await onRefresh();
    } catch {
      setOrderActionError('Gagal menghubungi server saat mengajukan pembatalan.');
      setPendingCancelApproval((prev) => (prev ? {...prev, submitting: false} : null));
    }
  };

  const handleConfirmQrisOrder = async (orderId: string) => {
    setOrderActionError('');
    setConfirmingQrisId(orderId);
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/orders/${orderId}/confirm-payment`, {
        method: 'PATCH',
        headers: {Authorization: `Bearer ${authToken}`},
      });
      if (res.ok) {
        await onRefresh();
      } else {
        setOrderActionError(res.data.error || 'Gagal memverifikasi pembayaran non-tunai.');
      }
    } catch {
      setOrderActionError('Gagal terhubung ke server saat memverifikasi pembayaran non-tunai.');
    } finally {
      setConfirmingQrisId(null);
    }
  };

  const handleAssignCourier = async (orderId: string, courierId: string) => {
    setOrderActionError('');
    setAssigningCourierId(orderId);
    try {
      const res = await apiFetch<{error?: string}>(
        `/api/ops/orders/${orderId}/assign-courier`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({courierId}),
        }
      );
      if (res.ok) {
        await onRefresh();
      } else {
        setOrderActionError(res.data.error || 'Gagal menugaskan kurir.');
      }
    } catch {
      setOrderActionError('Gagal terhubung ke server saat menugaskan kurir.');
    } finally {
      setAssigningCourierId(null);
    }
  };

  const handleAdjustDeliveryFee = async (orderId: string) => {
    setOrderActionError('');
    const nextFee = Math.round(Number(deliveryFeeInput.replace(/\D/g, '') || 0));
    setSavingDeliveryFee(true);
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/orders/${orderId}/delivery-fee`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({deliveryFee: nextFee}),
      });
      if (res.ok) {
        setEditingFeeOrderId(null);
        setDeliveryFeeInput('');
        await onRefresh();
      } else {
        setOrderActionError(res.data.error || 'Gagal menyesuaikan ongkos kirim.');
      }
    } catch {
      setOrderActionError('Gagal terhubung ke server saat mengubah ongkos kirim.');
    } finally {
      setSavingDeliveryFee(false);
    }
  };

  const handleConnectPrinter = async () => {
    setPrinterFeedback(null);
    setConnectingPrinter(true);
    try {
      const res = await connectThermalPrinter();
      setPrinterFeedback({
        ok: true,
        text: `Printer ${res.deviceName || 'Bluetooth Thermal'} terhubung (${paperWidth}).`,
      });
    } catch (err) {
      setPrinterFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.',
      });
    } finally {
      setConnectingPrinter(false);
    }
  };

  const handleDisconnectPrinter = () => {
    disconnectThermalPrinter();
    setPrinterFeedback({ok: true, text: 'Koneksi printer thermal Bluetooth diputus.'});
  };

  const handlePrintThermal = async (
    order: Order & {cashPaid?: number; changeDue?: number}
  ) => {
    setPrintingThermalId(order.id);
    setPrinterFeedback(null);
    try {
      await printOrderThermalReceipt(order, settings ?? DEFAULT_STORE_SETTINGS, paperWidth, {
        cashPaid: order.cashPaid,
        changeDue: order.changeDue,
      });
      const latestStatus = getThermalPrinterStatus();
      setPrinterFeedback({
        ok: true,
        text: `Struk #${order.orderNumber} terkirim ke printer ${latestStatus.deviceName || 'thermal'}.`,
      });
    } catch (err) {
      setPrinterFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mencetak ke printer thermal Bluetooth.',
      });
    } finally {
      setPrintingThermalId(null);
    }
  };

  const handleSendOfficialWhatsappReceipt = async (order: Order) => {
    const fallbackWaLink = buildPosWhatsappReceiptLink(
      order,
      settings?.name || 'Toko Dimas Jaya'
    );
    const digits = (order.phone || '').replace(/\D/g, '');
    if (digits.length < 8 && !order.waContactLink) {
      setWaFeedback({
        orderId: order.id,
        orderNumber: order.orderNumber,
        ok: false,
        text: 'Nomor HP/WhatsApp pembeli belum diisi pada transaksi ini. Buka WhatsApp manual untuk memilih kontak.',
        fallbackWaLink,
      });
      return;
    }
    setSendingWaId(order.id);
    setWaFeedback(null);
    try {
      const res = await apiFetch<{
        notification?: {apiStatus?: string; apiDetail?: string; waLink?: string};
        error?: string;
      }>(`/api/ops/orders/${order.id}/whatsapp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({trigger: 'POS_STRUK'}),
      });
      if (!res.ok) {
        setWaFeedback({
          orderId: order.id,
          orderNumber: order.orderNumber,
          ok: false,
          text: res.data.error || 'Gagal mengirim struk WhatsApp otomatis.',
          fallbackWaLink,
        });
        return;
      }
      const n = res.data.notification;
      const isSent = n?.apiStatus === 'SENT';
      setWaFeedback({
        orderId: order.id,
        orderNumber: order.orderNumber,
        ok: isSent,
        text: isSent
          ? `Struk #${order.orderNumber} terkirim otomatis via API WhatsApp resmi.`
          : n?.apiDetail ||
            'API WhatsApp belum aktif atau gagal merespons. Gunakan link WhatsApp manual.',
        fallbackWaLink: isSent ? undefined : n?.waLink || fallbackWaLink,
      });
      await onRefresh();
    } catch {
      setWaFeedback({
        orderId: order.id,
        orderNumber: order.orderNumber,
        ok: false,
        text: 'Gagal terhubung ke server saat mengirim struk WhatsApp. Anda dapat membuka link WhatsApp manual.',
        fallbackWaLink,
      });
    } finally {
      setSendingWaId(null);
    }
  };

  const onlineOrders = orders.filter((o) => o.source === 'ONLINE');
  const pendingOnlineOrders = onlineOrders.filter((o) => o.status === 'MENUNGGU');

  useEffect(() => {
    const currentIds = new Set(pendingOnlineOrders.map((o) => o.id));
    if (prevPendingOnlineIdsRef.current === null) {
      prevPendingOnlineIdsRef.current = currentIds;
      return;
    }
    let newlyArrived = 0;
    for (const id of currentIds) {
      if (!prevPendingOnlineIdsRef.current.has(id)) {
        newlyArrived += 1;
      }
    }
    prevPendingOnlineIdsRef.current = currentIds;
    if (newlyArrived > 0) {
      setNewOnlineAlertCount((prev) => prev + newlyArrived);
      if (alarmEnabled) {
        playOnlineOrderChime();
      }
    }
  }, [pendingOnlineOrders, alarmEnabled]);

  const onlineSearchNorm = onlineSearch.trim().toLowerCase();
  const filteredOnlineOrders = onlineOrders.filter((o) => {
    if (onlineStatusFilter !== 'ALL' && o.status !== onlineStatusFilter) return false;
    if (
      onlineSearchNorm &&
      !o.orderNumber.toLowerCase().includes(onlineSearchNorm) &&
      !o.customerName.toLowerCase().includes(onlineSearchNorm) &&
      !o.phone.toLowerCase().includes(onlineSearchNorm)
    ) {
      return false;
    }
    return true;
  });

  const posOrders = orders.filter((o) => o.source === 'POS');
  const posHistNorm = posHistorySearch.trim().toLowerCase();
  const filteredPosOrders = posOrders.filter(
    (o) =>
      !posHistNorm ||
      o.orderNumber.toLowerCase().includes(posHistNorm) ||
      o.customerName.toLowerCase().includes(posHistNorm)
  );
  const closedShifts = shifts.filter((s) => s.status === 'DITUTUP');
  const uniqueKasbonCustomers = Array.from(
    new Map(
      kasbon
        .filter((k) => k.customerName && k.customerName !== 'Pembeli Toko')
        .map((k) => [k.customerName.toLowerCase(), k])
    ).values()
  );

  // Daily Closing Summary fallback calculations if overview prop omitted
  const todayStartMs = (() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  })();
  const validTodayOrders = orders.filter((o) => {
    if (o.status === 'DIBATALKAN') return false;
    const ts = new Date(o.createdAt).getTime();
    return Number.isFinite(ts) && ts >= todayStartMs;
  });
  const closingCashSales =
    overview?.todayCashSales ??
    validTodayOrders
      .filter(
        (o) =>
          o.paymentMethod === 'TUNAI' ||
          (o.paymentMethod === 'COD' && o.paymentStatus === 'LUNAS')
      )
      .reduce((s, o) => s + o.total, 0);
  const closingQrisSales =
    overview?.todayQrisSales ??
    validTodayOrders
      .filter((o) => o.paymentMethod === 'QRIS' && o.paymentStatus === 'LUNAS')
      .reduce((s, o) => s + o.total, 0);
  const closingKasbonSales =
    overview?.todayKasbonSales ??
    validTodayOrders
      .filter((o) => o.paymentMethod === 'KASBON')
      .reduce((s, o) => s + o.total, 0);
  const closingEstimatedProfit = overview?.todayEstimatedProfit;
  const todaySoldGrams = validTodayOrders.reduce(
    (acc, ord) =>
      acc +
      ord.items.reduce(
        (s, item) => s + (item.isWeighedItem && item.weightGrams ? item.weightGrams : 0),
        0
      ),
    0
  );
  const todayWeighedItemCount = validTodayOrders.reduce(
    (acc, ord) => acc + ord.items.filter((i) => i.isWeighedItem).length,
    0
  );

  return (
    <div className="space-y-6">
      {/* Incoming Online Order Notification Banner + Audio Alarm */}
      {pendingOnlineOrders.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400 dark:border-amber-700 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                {pendingOnlineOrders.length} Pesanan Online Menunggu Konfirmasi
                {newOnlineAlertCount > 0 ? ` (${newOnlineAlertCount} baru masuk)` : ''}
              </span>
            </p>
            <p className="text-[11px] text-amber-900 dark:text-amber-300">
              Segera siapkan barang ({pendingOnlineOrders[0].orderNumber} · {pendingOnlineOrders[0].customerName}) agar stok fisik tidak bentrok.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleUpdateOrderStatus(pendingOnlineOrders[0].id, 'DISIAPKAN')}
              className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
            >
              Siapkan #{pendingOnlineOrders[0].orderNumber}
            </button>
            <button
              type="button"
              onClick={() => setNewOnlineAlertCount(0)}
              className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-xs font-medium text-amber-900 dark:text-amber-200 cursor-pointer whitespace-nowrap"
            >
              Tandai Dilihat
            </button>
          </div>
        </div>
      )}

      {/* Shift Kasir (Buka / Tutup Laci) & Bluetooth Printer Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {openShift ? (
            <>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 flex items-center gap-1.5">
                  <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Shift Kasir Aktif — {openShift.cashierName}</span>
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
                  Modal awal {formatRupiah(openShift.openingCash)} · Perkiraan kas tunai{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">{formatRupiah(openShift.expectedCash)}</strong> ·
                  Non-Tunai {formatRupiah(openShift.qrisSalesTotal)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDailyClosingReport((v) => !v)}
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  {showDailyClosingReport ? 'Tutup Rekap Harian' : 'Laporan Tutup Kasir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowShiftModal('close');
                    setShiftCashInput(String(openShift.expectedCash));
                    setShiftError('');
                  }}
                  className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  Tutup Shift &amp; Hitung Laci
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Laci Kasir Belum Dibuka</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Catat uang modal kembalian awal sebelum melayani transaksi agar selisih kas tercatat otomatis.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDailyClosingReport((v) => !v)}
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  {showDailyClosingReport ? 'Tutup Rekap Harian' : 'Laporan Tutup Kasir'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowShiftModal('open');
                    setShiftCashInput('150000');
                    setShiftError('');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
                >
                  Buka Shift Kasir
                </button>
              </div>
            </>
          )}
        </div>

        {/* Thermal Bluetooth Printer & Online Sound Alarm Toolbar */}
        <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              <Bluetooth
                className={`w-3.5 h-3.5 ${
                  printerStatus.connected
                    ? 'text-[#14532D] dark:text-emerald-400'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span>
                {printerStatus.connected
                  ? `Printer: ${printerStatus.deviceName || 'Thermal BT'}`
                  : isWebBluetoothSupported()
                    ? 'Printer Thermal BT Siap'
                    : 'Browser tidak mendukung Web Bluetooth'}
              </span>
            </span>
            <select
              aria-label="Lebar kertas thermal"
              value={paperWidth}
              onChange={(e) => setPaperWidth(e.target.value as ThermalPaperWidth)}
              className="px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 rounded-md"
            >
              <option value="58mm">Kertas 58mm</option>
              <option value="80mm">Kertas 80mm</option>
            </select>
            {isWebBluetoothSupported() &&
              (printerStatus.connected ? (
                <button
                  type="button"
                  onClick={handleDisconnectPrinter}
                  className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  Putuskan Printer
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connectingPrinter}
                  onClick={handleConnectPrinter}
                  className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {connectingPrinter ? 'Menghubungkan...' : 'Hubungkan Printer BT'}
                </button>
              ))}
          </div>

          <button
            type="button"
            onClick={() => setAlarmEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer whitespace-nowrap ${
              alarmEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {alarmEnabled ? (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{alarmEnabled ? 'Alarm Order Online: Aktif' : 'Alarm Order: Senyap'}</span>
          </button>
        </div>

        {printerFeedback && (
          <p
            className={`text-xs rounded-lg p-2.5 border ${
              printerFeedback.ok
                ? 'text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900'
                : 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900'
            }`}
          >
            {printerFeedback.text}
          </p>
        )}
      </div>

      {/* Daily Cashier Closing Report (Laporan Tutup Kasir Harian) */}
      {showDailyClosingReport && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-3 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Ringkasan Tutup Kasir Hari Ini
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Pemisahan uang tunai laci, masuk QRIS, kasbon hari ini, dan estimasi laba bersih.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDailyClosingReport(false)}
              className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Uang Tunai Seharusnya di Laci</p>
              <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
                {formatRupiah(openShift ? openShift.expectedCash : closingCashSales)}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                Tunai tercatat masuk hari ini: {formatRupiah(closingCashSales)}
              </p>
              {(overview?.todayPendingCodCash ?? 0) > 0 && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 tabular-price mt-0.5">
                  + {formatRupiah(overview?.todayPendingCodCash || 0)} COD di kurir (belum disetor)
                </p>
              )}
            </div>
            <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Masuk QRIS / Non-Tunai</p>
              <p className="text-base font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
                {formatRupiah(closingQrisSales)}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Transaksi Kasbon Hari Ini</p>
              <p className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-price mt-1">
                {formatRupiah(closingKasbonSales)}
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Barang Timbang Terjual</p>
              <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
                {todaySoldGrams > 0 ? formatGramsSummary(todaySoldGrams).compactWeightLabel : '0 g'}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                {todayWeighedItemCount} item timbangan hari ini
              </p>
            </div>
            <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Estimasi Keuntungan Bersih</p>
              <p className="text-base font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
                {closingEstimatedProfit !== undefined
                  ? formatRupiah(closingEstimatedProfit)
                  : 'Hitung saat tutup server'}
              </p>
            </div>
          </div>
        </div>
      )}

      {showShiftModal && (
        <form
          onSubmit={handleOpenCloseShift}
          className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl p-5 space-y-4 print:hidden"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {showShiftModal === 'open'
                ? 'Buka Shift Laci Kasir'
                : 'Tutup Shift & Setoran Laci Kasir'}
            </h3>
            <button
              type="button"
              onClick={() => setShowShiftModal(null)}
              className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Batal
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="shift-cash" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                {showShiftModal === 'open'
                  ? 'Modal Awal Laci (Rp)'
                  : 'Uang Tunai Fisik Dihitung (Rp)'}
              </label>
              <input
                id="shift-cash"
                type="number"
                required
                min={0}
                value={shiftCashInput}
                onChange={(e) => setShiftCashInput(e.target.value)}
                className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="shift-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Catatan Shift (Opsional)
              </label>
              <input
                id="shift-note"
                type="text"
                value={shiftNoteInput}
                onChange={(e) => setShiftNoteInput(e.target.value)}
                placeholder="Shift pagi / sore"
                className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
          {showShiftModal === 'close' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Tunai Laci Sistem</p>
                <p className="font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                  {formatRupiah(openShift?.expectedCash ?? closingCashSales)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Masuk Non-Tunai Hari Ini</p>
                <p className="font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
                  {formatRupiah(closingQrisSales)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Kasbon Hari Ini</p>
                <p className="font-bold text-amber-700 dark:text-amber-400 tabular-price">
                  {formatRupiah(closingKasbonSales)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Estimasi Laba Bersih</p>
                <p className="font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
                  {closingEstimatedProfit !== undefined ? formatRupiah(closingEstimatedProfit) : '-'}
                </p>
              </div>
            </div>
          )}
          {shiftError && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              {shiftError}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={shiftSaving}
              className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
            >
              {shiftSaving
                ? 'Menyimpan...'
                : showShiftModal === 'open'
                  ? 'Mulai Shift Kasir'
                  : 'Simpan & Tutup Shift'}
            </button>
          </div>
        </form>
      )}

      {/* Held Receipts Strip */}
      {heldTickets.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl p-4 space-y-2.5 print:hidden">
          <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
            Struk Ditahan ({heldTickets.length}) — Klik Panggil untuk melanjutkan transaksi
          </p>
          <div className="flex flex-wrap gap-2">
            {heldTickets.map((t) => (
              <div
                key={t.id}
                className="inline-flex items-center gap-2 bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-800 rounded-lg px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{t.customerName}</span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  · {t.items.length} item ({t.savedAt})
                </span>
                <button
                  type="button"
                  onClick={() => handleResumeTicket(t)}
                  className="inline-flex items-center gap-1 font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Panggil</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHeldTickets((prev) => prev.filter((item) => item.id !== t.id))
                  }
                  aria-label="Hapus struk ditahan"
                  className="text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* POS Terminal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print:hidden">
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
            <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 p-0.5 bg-zinc-100 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setPosLeftView('CATALOG')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  posLeftView === 'CATALOG'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                Katalog Barang
              </button>
              <button
                type="button"
                onClick={() => setPosLeftView('SCALE')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  posLeftView === 'SCALE'
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Timbangan Curah (1 Ons–1 Ton)</span>
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {posLeftView === 'SCALE'
                ? 'Hitung ons, pon, kg, kuintal, ton, hingga nominal uang.'
                : 'Ketuk barang atau scan barcode kemasan.'}
            </p>
          </div>

          {posLeftView === 'SCALE' ? (
            <ScaleCalculatorPanel
              products={products}
              usedGramsByProduct={weighedGramsByProduct}
              editingItem={editingWeighedItem}
              preselectedItem={preselectedScaleItem}
              onCancelEdit={() => setEditingWeighedItem(null)}
              onAddWeighedItem={handleAddWeighedItem}
            />
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Kasir Langsung (POS)</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Ketuk varian barang atau scan/ketik kode SKU lalu tekan Enter.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={searchPos}
                    onChange={(e) => {
                      setSearchPos(e.target.value);
                      if (scanNotice) setScanNotice('');
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Cari nama barang atau SKU..."
                    className="w-full sm:w-52 px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Scan Kamera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosInStockOnly((v) => !v)}
                    className={`px-2.5 py-2 min-h-[38px] rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer ${
                      posInStockOnly
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    Stok Ada
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosPromoOnly((v) => !v)}
                    className={`px-2.5 py-2 min-h-[38px] rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer ${
                      posPromoOnly
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                    }`}
                  >
                    Promo / Exp
                  </button>
                  <select
                    aria-label="Filter cara hitung kasir"
                    value={posSellingMode}
                    onChange={(e) => setPosSellingMode(e.target.value as 'ALL' | ProductSellingMode)}
                    className="px-2.5 py-2 min-h-[38px] text-xs font-medium bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  >
                    <option value="ALL">Semua Hitungan</option>
                    <option value="IKAT_SEGAR">Per Ikat / Segar</option>
                    <option value="KEMASAN">Per Pcs / Kemasan</option>
                    <option value="TIMBANG">Timbang Ons/Kg</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {STORE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPosCategory(cat)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      posCategory === cat
                        ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {scanNotice && (
                <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">
                  {scanNotice}
                </p>
              )}

              {filteredProducts.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                  Tidak ada produk yang cocok dengan filter kasir saat ini.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:max-h-[540px] lg:overflow-y-auto pr-1">
                  {filteredProducts.map((product) => {
                    const primaryVar = product.variants[0];
                    const pricePerKg = product.pricePerKg ?? primaryVar?.price ?? 0;
                    const isWeighable = Boolean(
                      product.sellByWeight && primaryVar && pricePerKg >= 500
                    );
                    const availableGrams = primaryVar ? getVariantStockGrams(primaryVar) : 0;
                    const inBasketGrams = weighedGramsByProduct.get(product.id) || 0;
                    const remainingGrams = Math.max(0, availableGrams - inBasketGrams);
                    const posWeightChips = [
                      {grams: 100, label: '1 ons'},
                      {grams: 250, label: '2,5 ons'},
                      {grams: 500, label: '5 ons'},
                      {grams: 750, label: '7,5 ons'},
                      {grams: 1000, label: '1 kg'},
                      {grams: 2000, label: '2 kg'},
                    ];
                    return (
                      <div
                        key={product.id}
                        className="border border-zinc-200 dark:border-zinc-800 rounded-lg p-3.5 space-y-2.5 bg-zinc-50/50 dark:bg-zinc-800/40"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {product.category}
                              {isWeighable && (
                                <span className="ml-1.5 text-[#14532D] dark:text-emerald-400 font-medium tabular-price">
                                  ·{' '}
                                  {isVariantDiscounted(primaryVar) && primaryVar?.compareAtPrice && (
                                    <span className="line-through text-zinc-400 mr-1">
                                      {formatRupiah(primaryVar.compareAtPrice)}
                                    </span>
                                  )}
                                  {formatRupiah(pricePerKg)}/kg
                                </span>
                              )}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                {product.name}
                              </p>
                              {isWeighable && isVariantDiscounted(primaryVar) && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                                  {getDiscountReasonBadge(primaryVar?.discountReason).shortLabel} -
                                  {getVariantDiscountPercent(primaryVar)}%
                                </span>
                              )}
                            </div>
                          </div>
                          {isWeighable && (
                            <span
                              className={`text-[11px] font-medium tabular-price shrink-0 ${
                                availableGrams < 100
                                  ? 'text-red-600 dark:text-red-400 font-bold'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {availableGrams < 100
                                ? 'Habis'
                                : `Stok ${formatGramsSummary(availableGrams).compactWeightLabel}`}
                            </span>
                          )}
                        </div>

                        {isWeighable ? (
                          <div className="flex flex-wrap gap-1.5">
                            {posWeightChips.map((chip) => {
                              const calc = calculatePriceFromGrams({
                                grossGrams: chip.grams,
                                pricePerKg,
                              });
                              const summary = formatGramsSummary(chip.grams);
                              const disabled = remainingGrams < chip.grams;
                              return (
                                <button
                                  key={chip.grams}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() =>
                                    handleAddWeighedItem({
                                      productId: product.id,
                                      productName: product.name,
                                      weightGrams: chip.grams,
                                      tareGrams: 0,
                                      weightDisplay: summary.compactWeightLabel,
                                      pricePerKg,
                                      rawSubtotalBeforeRounding: calc.rawSubtotal,
                                      finalSubtotal: calc.finalSubtotal,
                                      roundingStep: DEFAULT_SCALE_SETTINGS.roundingStep,
                                      roundingDirection: DEFAULT_SCALE_SETTINGS.roundingDirection,
                                      maxGrams: availableGrams,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-md text-xs font-medium border bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-[#14532D] dark:hover:border-emerald-500 hover:text-[#14532D] dark:hover:text-emerald-400 cursor-pointer disabled:opacity-40"
                                >
                                  <span className="tabular-price">
                                    {chip.label} · {formatRupiahInt(calc.finalSubtotal)}
                                  </span>
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWeighedItem(null);
                                setPreselectedScaleItem({
                                  productId: product.id,
                                  productName: product.name,
                                  pricePerKg,
                                  key: Date.now(),
                                });
                                setPosLeftView('SCALE');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-[#14532D]/40 dark:border-emerald-600/50 bg-emerald-50/70 dark:bg-emerald-950/40 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                            >
                              <Scale className="w-3 h-3" aria-hidden="true" />
                              <span>Timbang Lain</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {product.variants.map((variant) => {
                              const inCartQty = basketQtyMap.get(`${product.id}__${variant.id}`) || 0;
                              const isCriticalStock = variant.stock > 0 && variant.stock < 5;
                              return (
                                <button
                                  key={variant.id}
                                  type="button"
                                  disabled={variant.stock <= 0}
                                  onClick={() => addToBasket(product, variant)}
                                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border text-left cursor-pointer disabled:opacity-40 ${
                                    inCartQty > 0
                                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-[#14532D] dark:border-emerald-500 text-[#14532D] dark:text-emerald-300'
                                      : isCriticalStock
                                        ? 'bg-red-50/70 dark:bg-red-950/30 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200 hover:border-red-500'
                                        : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-[#14532D] dark:hover:border-emerald-500 hover:text-[#14532D] dark:hover:text-emerald-400'
                                  }`}
                                >
                                  <span className="tabular-price">
                                    {variant.label} ·{' '}
                                    {isVariantDiscounted(variant) && variant.compareAtPrice && (
                                      <span className="line-through text-zinc-400 mr-1">
                                        {formatRupiah(variant.compareAtPrice)}
                                      </span>
                                    )}
                                    {formatRupiah(variant.price)}{' '}
                                    <span
                                      className={
                                        variant.stock <= 0 || isCriticalStock
                                          ? 'text-red-700 dark:text-red-400 font-bold'
                                          : ''
                                      }
                                    >
                                      (
                                      {variant.stock <= 0
                                        ? 'Habis'
                                        : `${variant.stock} ${extractShortUnitWord(
                                            variant.label,
                                            settings?.unitSettings?.options
                                          )}`}
                                      )
                                    </span>
                                    {inCartQty > 0 && (
                                      <strong className="ml-1.5 text-[#14532D] dark:text-emerald-400">
                                        [×{inCartQty}]
                                      </strong>
                                    )}
                                  </span>
                                  {isVariantDiscounted(variant) && (
                                    <span className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                      {getDiscountReasonBadge(variant.discountReason).shortLabel} -
                                      {getVariantDiscountPercent(variant)}%
                                    </span>
                                  )}
                                  {variant.sku && (
                                    <span className="block font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                                      SKU: {variant.sku}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* POS Checkout Ticket */}
        <form
          onSubmit={handleCheckoutPos}
          className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Struk Transaksi
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const next = !fastPosMode;
                    setFastPosMode(next);
                    if (next) {
                      setCustomerName('Pembeli Toko');
                      setPhone('');
                      setPaymentMethod('TUNAI');
                      setDiscountAmount('');
                      setNotes('');
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    fastPosMode
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                      : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Zap className="w-3 h-3" aria-hidden="true" />
                  <span>{fastPosMode ? 'Kasir Cepat: ON' : 'Kasir Cepat'}</span>
                </button>
              </div>
              {basket.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleHoldReceipt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    <PauseCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    <span>Tahan Struk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBasket([]);
                      setEditingWeighedItem(null);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer whitespace-nowrap"
                  >
                    Kosongkan
                  </button>
                </div>
              )}
            </div>

            {basket.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 py-6 text-center border border-dashed border-zinc-200 dark:border-zinc-700 rounded-lg">
                Belum ada barang dipilih.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg max-h-56 overflow-y-auto">
                {basket.map((item) =>
                  item.kind === 'WEIGHT' ? (
                    <div key={item.key} className="p-3 flex items-center justify-between gap-2 text-xs bg-emerald-50/30 dark:bg-emerald-950/20">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {item.weighed.productName}{' '}
                          <span className="text-[#14532D] dark:text-emerald-400 tabular-price">
                            · {item.weighed.weightDisplay}
                          </span>
                        </p>
                        <p className="text-zinc-500 dark:text-zinc-400 tabular-price">
                          @ {formatRupiah(item.weighed.pricePerKg)}/kg ·{' '}
                          <strong className="text-zinc-900 dark:text-zinc-100">
                            {formatRupiah(item.weighed.finalSubtotal)}
                          </strong>
                          {item.weighed.rawSubtotalBeforeRounding !== item.weighed.finalSubtotal
                            ? ` (sblm bulat ${formatRupiah(item.weighed.rawSubtotalBeforeRounding)})`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Ubah berat atau harga"
                          aria-label={`Ubah ${item.weighed.productName}`}
                          onClick={() => {
                            setEditingWeighedItem({...item.weighed, editKey: item.key});
                            setPosLeftView('SCALE');
                          }}
                          className="p-1.5 border border-zinc-300 dark:border-zinc-700 rounded text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.weighed.productName}`}
                          onClick={() => removeBasketItem(item.key)}
                          className="p-1.5 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div key={item.key} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{item.product.name}</p>
                        <p className="text-zinc-500 dark:text-zinc-400 tabular-price">
                          {item.variant.label} · {formatRupiah(item.variant.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateBasketQty(item.key, -1)}
                          className="p-1 border border-zinc-300 dark:border-zinc-700 rounded text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono font-semibold w-5 text-center tabular-price text-zinc-900 dark:text-zinc-100">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateBasketQty(item.key, 1)}
                          className="p-1 border border-zinc-300 dark:border-zinc-700 rounded text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBasketItem(item.key)}
                          className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {!fastPosMode && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pos-customer" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Nama Pembeli
                    </label>
                    <input
                      id="pos-customer"
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="pos-method" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Metode Bayar
                    </label>
                    <select
                      id="pos-method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    >
                      <option value="TUNAI">Tunai Laci</option>
                      <option value="QRIS">QRIS (Simulasi Uji)</option>
                      <option value="TRANSFER">Transfer Bank</option>
                      <option value="EWALLET">E-Wallet (DANA/OVO/GoPay)</option>
                      <option value="KASBON">Bon / Kasbon</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="pos-discount" className="text-xs text-zinc-600 dark:text-zinc-400">
                      Diskon Belanja ({discountMode === 'RP' ? 'Nominal Rp' : 'Persen %'})
                    </label>
                    <div className="inline-flex rounded border border-zinc-300 dark:border-zinc-700 overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountMode('RP');
                          setDiscountAmount('');
                        }}
                        className={`px-2 py-0.5 cursor-pointer ${
                          discountMode === 'RP'
                            ? 'bg-[#14532D] dark:bg-emerald-700 text-white font-semibold'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        Rp
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountMode('PERCENT');
                          setDiscountAmount('');
                        }}
                        className={`px-2 py-0.5 cursor-pointer ${
                          discountMode === 'PERCENT'
                            ? 'bg-[#14532D] dark:bg-emerald-700 text-white font-semibold'
                            : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        %
                      </button>
                    </div>
                  </div>
                  <input
                    id="pos-discount"
                    type="number"
                    min={0}
                    max={discountMode === 'PERCENT' ? 100 : basketSubtotal}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              </>
            )}

            {paymentMethod === 'TUNAI' && basketTotal > 0 && (
              <div className="bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="pos-cash" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Uang Diterima (Rp)
                  </label>
                  <input
                    id="pos-cash"
                    type="number"
                    min={0}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder={String(basketTotal)}
                    className="w-36 px-2.5 py-1.5 text-sm text-right font-mono tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-md"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCashReceived(String(basketTotal))}
                    className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Uang Pas
                  </button>
                  {[10000, 20000, 50000, 100000, 200000].map((nom) => (
                    <button
                      key={nom}
                      type="button"
                      onClick={() => setCashReceived(String(nom))}
                      className="px-2 py-1 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-mono text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      {nom / 1000}rb
                    </button>
                  ))}
                </div>
                {cashReceived !== '' && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-zinc-200 dark:border-zinc-700">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {cashChange >= 0 ? 'Kembalian' : 'Kurang Bayar'}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-price ${
                        cashChange >= 0 ? 'text-[#14532D] dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatRupiah(Math.abs(cashChange))}
                    </span>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'KASBON' && (
              <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3 space-y-2.5">
                {uniqueKasbonCustomers.length > 0 && (
                  <div>
                    <label htmlFor="pos-kasbon-pick" className="block text-xs text-zinc-700 dark:text-zinc-300 mb-1">
                      Pilih Pelanggan Bon Tersimpan (Opsional)
                    </label>
                    <select
                      id="pos-kasbon-pick"
                      defaultValue=""
                      onChange={(e) => {
                        const found = uniqueKasbonCustomers.find((k) => k.id === e.target.value);
                        if (found) {
                          setCustomerName(found.customerName);
                          if (found.phone) setPhone(found.phone);
                          if (found.address) setNotes(found.address);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-800 rounded-md"
                    >
                      <option value="">-- Ketik nama baru atau pilih pelanggan --</option>
                      {uniqueKasbonCustomers.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.customerName} (Sisa {formatRupiah(Math.max(0, k.amountDue - k.totalPaid))}
                          {k.creditLimit && k.creditLimit > 0
                            ? ` / Limit ${formatRupiah(k.creditLimit)}`
                            : ''}
                          )
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor="pos-kasbon-due" className="block text-xs text-zinc-700 dark:text-zinc-300 mb-1">
                    Tanggal Jatuh Tempo Bon (Bawaan {settings?.kasbonDueDays ?? 14} hari)
                  </label>
                  <input
                    id="pos-kasbon-due"
                    type="date"
                    value={kasbonDueDate}
                    onChange={(e) => setKasbonDueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-800 rounded-md"
                  />
                </div>
                {(() => {
                  const normName = customerName.trim().toLowerCase();
                  const normPhone = phone.replace(/\D+/g, '');
                  const matched =
                    normName && normName !== 'pembeli toko'
                      ? kasbon.filter((k) => {
                          const sameName = k.customerName.trim().toLowerCase() === normName;
                          const kPhone = (k.phone || '').replace(/\D+/g, '');
                          const samePhone = normPhone.length >= 8 && kPhone.length >= 8 && kPhone === normPhone;
                          return sameName || samePhone;
                        })
                      : [];
                  const outstanding = matched.reduce(
                    (sum, k) => sum + Math.max(0, k.amountDue - k.totalPaid),
                    0
                  );
                  const todayKey = new Date().toISOString().slice(0, 10);
                  const hasOverdue = matched.some(
                    (k) => k.amountDue - k.totalPaid > 0 && Boolean(k.dueDate) && String(k.dueDate) < todayKey
                  );
                  const customLimit = matched.reduce((max, k) => Math.max(max, k.creditLimit || 0), 0);
                  const effectiveLimit =
                    customLimit > 0 ? customLimit : Math.max(0, settings?.defaultKasbonLimit ?? 200000);
                  const exceedsLimit = effectiveLimit > 0 && outstanding + basketTotal > effectiveLimit;
                  const requireApproval = settings?.requireApprovalForOverdueKasbon !== false;
                  if (!hasOverdue && !exceedsLimit) return null;
                  return (
                    <div className="rounded-md border border-amber-400 dark:border-amber-700 bg-amber-100/80 dark:bg-amber-950/60 p-2.5 space-y-1.5 text-[11px] text-amber-950 dark:text-amber-200">
                      <p className="font-semibold">
                        {hasOverdue
                          ? 'Perhatian v1.2: pelanggan memiliki kasbon lewat jatuh tempo.'
                          : `Perhatian v1.2: total bon (${formatRupiah(outstanding + basketTotal)}) melewati batas ${formatRupiah(effectiveLimit)}.`}
                        {requireApproval ? ' Kasbon baru perlu persetujuan Pemilik.' : ''}
                      </p>
                      {posKasbonApprovalMsg && (
                        <p className="text-emerald-800 dark:text-emerald-300 font-medium">
                          {posKasbonApprovalMsg}
                        </p>
                      )}
                      {!isLeader && (
                        <button
                          type="button"
                          disabled={posKasbonApprovalSending}
                          onClick={async () => {
                            setPosKasbonApprovalSending(true);
                            setPosKasbonApprovalMsg('');
                            try {
                              const res = await apiFetch<{error?: string}>('/api/ops/approvals', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${authToken}`,
                                },
                                body: JSON.stringify({
                                  actionType: 'OVERRIDE_KASBON',
                                  targetId: normName.replace(/[^a-z0-9]+/g, '_').slice(0, 80) || 'pos_kasbon',
                                  targetLabel: `${customerName.trim()} (${formatRupiah(basketTotal)})`,
                                  reason: hasOverdue
                                    ? 'Pelanggan POS masih menunggak kasbon jatuh tempo.'
                                    : `Total bon POS melebihi batas ${formatRupiah(effectiveLimit)}.`,
                                }),
                              });
                              if (res.ok) {
                                setPosKasbonApprovalMsg('Pengajuan terkirim ke Pemilik.');
                              } else {
                                setPosError(res.data.error || 'Gagal mengirim pengajuan kasbon.');
                              }
                            } catch {
                              setPosError('Gagal menghubungi server untuk pengajuan kasbon.');
                            } finally {
                              setPosKasbonApprovalSending(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {posKasbonApprovalSending ? 'Mengirim...' : 'Ajukan Izin Pemilik'}
                        </button>
                      )}
                    </div>
                  );
                })()}
                {isLeader && (
                  <label className="inline-flex items-center gap-2 text-[11px] font-medium text-amber-950 dark:text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overrideCreditLimit}
                      onChange={(e) => setOverrideCreditLimit(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#14532D] rounded"
                    />
                    <span>Izinkan lampaui batas kredit kasbon (Override Pemilik/Direktur)</span>
                  </label>
                )}
              </div>
            )}

            {!fastPosMode && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos-phone" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    No. HP / WhatsApp {paymentMethod === 'KASBON' ? '' : '(Opsional)'}
                  </label>
                  <input
                    id="pos-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xx..."
                    className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="pos-notes" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    {paymentMethod === 'KASBON' ? 'Alamat / Catatan Bon' : 'Catatan (Opsional)'}
                  </label>
                  <input
                    id="pos-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Gang Makam RT..."
                    className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            {!openShift && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200">
                <span>
                  Shift laci kasir belum dibuka. Buka shift agar uang modal &amp; kembalian tercatat otomatis.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowShiftModal('open');
                    setShiftCashInput('150000');
                    setShiftError('');
                  }}
                  className="px-3 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  Buka Shift Kasir Sekarang
                </button>
              </div>
            )}
            {posError && (
              <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                {posError}
              </p>
            )}
            {posSuccess && (
              <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                {posSuccess}
              </p>
            )}

            <div className="space-y-1 text-xs">
              {parsedDiscount > 0 && (
                <>
                  <div className="flex justify-between text-zinc-500 dark:text-zinc-400 tabular-price">
                    <span>Subtotal</span>
                    <span>{formatRupiah(basketSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#14532D] dark:text-emerald-400 tabular-price">
                    <span>Diskon Kasir</span>
                    <span>- {formatRupiah(parsedDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between pt-1">
                <span className="text-sm text-zinc-700 dark:text-zinc-300 font-medium">Total Tagihan</span>
                <span className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                  {formatRupiah(basketTotal)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || basket.length === 0}
              className="w-full py-2.5 px-4 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : fastPosMode && basket.length > 0 && cashReceived === ''
                  ? `Selesai Tunai Pas (${formatRupiah(basketTotal)})`
                  : 'Simpan Transaksi Kasir'}
            </button>
          </div>
        </form>
      </div>

      {/* Compact Last POS Quick-Action Strip */}
      {lastPosOrder && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <p className="text-xs font-mono font-bold text-[#14532D] dark:text-emerald-400">
              Struk Terakhir · #{lastPosOrder.orderNumber}
            </p>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {lastPosOrder.customerName} · {lastPosOrder.paymentMethod} ·{' '}
              <span className="tabular-price">{formatRupiah(lastPosOrder.total)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReceiptModalOrder(lastPosOrder)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lihat Pop-Up Struk</span>
            </button>
            <button
              type="button"
              disabled={printingThermalId === lastPosOrder.id}
              onClick={() => handlePrintThermal(lastPosOrder)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Bluetooth className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {printingThermalId === lastPosOrder.id
                  ? 'Mencetak...'
                  : `Cetak Thermal ${paperWidth}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLastPosOrder(null)}
              className="px-2.5 py-2 min-h-[38px] text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Incoming Online & COD Orders */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden print:hidden">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Antrean Pesanan Online &amp; COD Masuk
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {role === 'KASIR'
                  ? 'Konfirmasi pesanan warga, tugaskan kurir antar COD, verifikasi pembayaran QRIS, dan selesaikan pengambilan di toko.'
                  : 'Kelola antrean pesanan online, tugaskan kurir COD, verifikasi QRIS masuk, atau teruskan ke Kurir.'}
              </p>
            </div>
            <input
              type="search"
              value={onlineSearch}
              onChange={(e) => setOnlineSearch(e.target.value)}
              placeholder="Cari kode, nama, atau HP..."
              aria-label="Cari pesanan online"
              className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-full sm:w-56"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {id: 'ALL', label: `Semua (${onlineOrders.length})`},
                {id: 'MENUNGGU', label: 'Menunggu'},
                {id: 'DISIAPKAN', label: 'Disiapkan'},
                {id: 'DIANTAR', label: 'Diantar'},
                {id: 'SELESAI', label: 'Selesai'},
                {id: 'DIBATALKAN', label: 'Batal'},
              ] as {id: 'ALL' | OrderStatus; label: string}[]
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setOnlineStatusFilter(chip.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  onlineStatusFilter === chip.id
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                    : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {orderActionError && (
            <p className="mt-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
              {orderActionError}
            </p>
          )}
          {orderActionSuccess && (
            <p className="mt-2 text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
              {orderActionSuccess}
            </p>
          )}
          {pendingCancelApproval && (
            <form
              onSubmit={handleSubmitCancelApproval}
              className="mt-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                  {pendingCancelApproval.serverMessage} (#{pendingCancelApproval.order.orderNumber})
                </p>
                <button
                  type="button"
                  onClick={() => setPendingCancelApproval(null)}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Batal
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  required
                  minLength={4}
                  value={pendingCancelApproval.reason}
                  onChange={(e) =>
                    setPendingCancelApproval((prev) =>
                      prev ? {...prev, reason: e.target.value} : null
                    )
                  }
                  placeholder="Alasan pembatalan (mis. pembeli salah pesan / retur penuh)..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-800 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={pendingCancelApproval.submitting}
                  className="px-3.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {pendingCancelApproval.submitting
                    ? 'Mengajukan...'
                    : 'Ajukan Persetujuan Pemilik'}
                </button>
              </div>
            </form>
          )}
        </div>

        {filteredOnlineOrders.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {onlineOrders.length === 0
              ? 'Belum ada pesanan online masuk.'
              : 'Tidak ada pesanan online pada filter ini.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">Kode</th>
                  <th className="py-3 px-4 font-medium">Pemesan &amp; Alamat</th>
                  <th className="py-3 px-4 font-medium">Barang</th>
                  <th className="py-3 px-4 font-medium">Status &amp; Kurir</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Aksi Kasir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredOnlineOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 align-top">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-200 tabular-price">
                      {ord.orderNumber}
                      <div className="font-sans font-normal text-zinc-400 dark:text-zinc-500 mt-0.5">
                        {formatShortDate(ord.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs">
                        {ord.customerName} · {ord.phone}
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{ord.addressNote}</p>
                      {ord.deliveryMethod === 'cod' && (
                        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 mt-0.5 tabular-price">
                          {ord.deliveryZone === 'LUAR_GANG_MAKAM'
                            ? 'Zona Luar Gang Makam'
                            : 'Zona Gang Makam'}
                          {' · '}
                          Ongkir: {ord.deliveryFee === 0 ? 'Gratis' : formatRupiah(ord.deliveryFee)}
                        </p>
                      )}
                      {ord.notes && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Catatan: {ord.notes}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-700 dark:text-zinc-300">
                      {ord.items.map((item, idx) => (
                        <div key={idx}>
                          {item.productName} ({item.variantLabel}) x{item.quantity}
                        </div>
                      ))}
                    </td>
                    <td className="py-3 px-4 text-xs space-y-1.5">
                      <div>
                        <p className="font-medium text-zinc-800 dark:text-zinc-200">
                          {ORDER_STATUS_LABELS[ord.status]}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            ord.paymentStatus === 'LUNAS'
                              ? 'text-[#14532D] dark:text-emerald-400 font-semibold'
                              : ord.paymentMethod === 'QRIS' ||
                                  ord.paymentMethod === 'TRANSFER' ||
                                  ord.paymentMethod === 'EWALLET'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {ord.paymentMethod} ·{' '}
                          {ord.paymentStatus
                            ? PAYMENT_STATUS_LABELS[ord.paymentStatus]
                            : 'Bayar Saat Terima'}
                        </p>
                      </div>

                      {ord.deliveryMethod === 'cod' &&
                        ord.status !== 'SELESAI' &&
                        ord.status !== 'DIBATALKAN' &&
                        couriers.length > 0 && (
                          <div>
                            <select
                              aria-label={`Tugaskan kurir untuk ${ord.orderNumber}`}
                              disabled={assigningCourierId === ord.id}
                              value={ord.assignedCourierId || ''}
                              onChange={(e) => handleAssignCourier(ord.id, e.target.value)}
                              className="px-2 py-1 text-[11px] bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-md"
                            >
                              <option value="">-- Tugaskan Kurir --</option>
                              {couriers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.displayName}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      {ord.assignedCourierName && (
                        <p className="text-[11px] text-[#14532D] dark:text-emerald-400 font-medium">
                          Kurir: {ord.assignedCourierName}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-price text-xs text-zinc-900 dark:text-zinc-100 space-y-1">
                      <div>{formatRupiah(ord.total)}</div>
                      {ord.deliveryMethod === 'cod' &&
                        ord.paymentStatus !== 'LUNAS' &&
                        ord.status !== 'SELESAI' &&
                        ord.status !== 'DIBATALKAN' && (
                          editingFeeOrderId === ord.id ? (
                            <div className="inline-flex flex-col items-end gap-1 pt-1">
                              <input
                                type="number"
                                min={0}
                                max={250000}
                                step={500}
                                value={deliveryFeeInput}
                                onChange={(e) => setDeliveryFeeInput(e.target.value)}
                                aria-label={`Ongkir baru untuk ${ord.orderNumber}`}
                                className="w-24 px-2 py-1 text-[11px] text-right tabular-price bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded"
                              />
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={savingDeliveryFee}
                                  onClick={() => handleAdjustDeliveryFee(ord.id)}
                                  className="px-2 py-0.5 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-[10px] font-medium cursor-pointer"
                                >
                                  {savingDeliveryFee ? '...' : 'Simpan'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingFeeOrderId(null)}
                                  className="px-2 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 text-[10px] font-medium text-zinc-600 dark:text-zinc-300 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFeeOrderId(ord.id);
                                setDeliveryFeeInput(String(ord.deliveryFee));
                              }}
                              className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              Ubah Ongkir
                            </button>
                          )
                        )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5 items-center">
                        {(ord.paymentMethod === 'QRIS' ||
                          ord.paymentMethod === 'TRANSFER' ||
                          ord.paymentMethod === 'EWALLET') &&
                          ord.paymentStatus !== 'LUNAS' &&
                          ord.status !== 'DIBATALKAN' && (
                            <button
                              type="button"
                              disabled={confirmingQrisId === ord.id}
                              onClick={() => handleConfirmQrisOrder(ord.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 cursor-pointer whitespace-nowrap"
                            >
                              <QrCode className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {confirmingQrisId === ord.id
                                  ? 'Cek...'
                                  : `Konfirmasi ${
                                      ord.paymentMethod === 'QRIS'
                                        ? 'QRIS'
                                        : ord.paymentMethod === 'TRANSFER'
                                          ? 'Transfer'
                                          : 'E-Wallet'
                                    } Lunas`}
                              </span>
                            </button>
                          )}
                        {ord.paymentStatus === 'LUNAS' &&
                          (ord.paymentMethod === 'QRIS' ||
                            ord.paymentMethod === 'TRANSFER' ||
                            ord.paymentMethod === 'EWALLET') && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#14532D] dark:text-emerald-400 font-semibold px-1.5">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {ord.paymentMethod === 'QRIS'
                                  ? 'QRIS'
                                  : ord.paymentMethod === 'TRANSFER'
                                    ? 'Transfer'
                                    : 'E-Wallet'}{' '}
                                Lunas
                              </span>
                            </span>
                          )}
                        {ord.status === 'MENUNGGU' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateOrderStatus(ord.id, 'DISIAPKAN')}
                            className="px-2.5 py-1.5 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-medium hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
                          >
                            Siapkan
                          </button>
                        )}
                        {isLeader &&
                          ord.status === 'DISIAPKAN' &&
                          ord.deliveryMethod === 'cod' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(ord.id, 'DIANTAR')}
                              className="px-2.5 py-1.5 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
                            >
                              Kirim Kurir
                            </button>
                          )}
                        {ord.status === 'DISIAPKAN' && ord.deliveryMethod === 'pickup' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateOrderStatus(ord.id, 'SELESAI')}
                            className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                          >
                            Selesai Diambil
                          </button>
                        )}
                        {isLeader &&
                          ord.deliveryMethod === 'cod' &&
                          (ord.status === 'DISIAPKAN' || ord.status === 'DIANTAR') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderStatus(ord.id, 'SELESAI')}
                              className="px-2.5 py-1.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                            >
                              Selesai COD
                            </button>
                          )}
                        {role === 'KASIR' &&
                          ord.deliveryMethod === 'cod' &&
                          (ord.status === 'DISIAPKAN' || ord.status === 'DIANTAR') && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 px-2">Menunggu Kurir</span>
                          )}
                        {(ord.status === 'MENUNGGU' || ord.status === 'DISIAPKAN') && (
                          <button
                            type="button"
                            onClick={() => handleUpdateOrderStatus(ord.id, 'DIBATALKAN')}
                            className="px-2.5 py-1.5 min-h-[36px] rounded text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            Batalkan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptModalOrder(ord)}
                          className="px-2.5 py-1.5 min-h-[36px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          Lihat Struk
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Riwayat Transaksi Kasir (POS) */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden print:hidden">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Riwayat Transaksi Kasir (POS)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
              Menampilkan {Math.min(15, filteredPosOrders.length)} dari {posOrders.length} transaksi langsung di toko
              {todaySoldGrams > 0
                ? ` · Total barang timbang hari ini: ${formatGramsSummary(todaySoldGrams).compactWeightLabel}`
                : '.'}
            </p>
          </div>
          <input
            type="search"
            value={posHistorySearch}
            onChange={(e) => setPosHistorySearch(e.target.value)}
            placeholder="Cari no. struk atau pembeli..."
            aria-label="Cari riwayat POS"
            className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-full sm:w-56"
          />
        </div>

        {waFeedback && (
          <div
            role="status"
            className={`mx-6 mt-4 px-3.5 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              waFeedback.ok
                ? 'text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900'
                : 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900'
            }`}
          >
            <span>
              <strong className="font-mono">#{waFeedback.orderNumber}</strong> · {waFeedback.text}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {!waFeedback.ok && waFeedback.fallbackWaLink && (
                <a
                  href={waFeedback.fallbackWaLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 whitespace-nowrap"
                >
                  <MessageCircle className="w-3 h-3" aria-hidden="true" />
                  <span>Buka Link WA Manual</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setWaFeedback(null)}
                className="px-2 py-1 rounded border border-current/25 hover:bg-black/5 dark:hover:bg-white/10 font-medium cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {filteredPosOrders.length === 0 ? (
          <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Belum ada riwayat transaksi kasir POS.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">No. Struk</th>
                  <th className="py-3 px-4 font-medium">Pembeli</th>
                  <th className="py-3 px-4 font-medium">Ringkasan Barang</th>
                  <th className="py-3 px-4 font-medium">Metode</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Struk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {filteredPosOrders.slice(0, 15).map((ord) => (
                  <tr key={ord.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold text-zinc-800 dark:text-zinc-200 tabular-price">
                      {ord.orderNumber}
                      <div className="font-sans font-normal text-zinc-400 dark:text-zinc-500">
                        {formatShortDate(ord.createdAt)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-zinc-900 dark:text-zinc-100">{ord.customerName}</td>
                    <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-400">
                      {ord.items
                        .map((i) =>
                          i.isWeighedItem
                            ? `${i.productName} ${i.weightDisplay || i.variantLabel}`
                            : `${i.productName} (${i.variantLabel}) x${i.quantity}`
                        )
                        .join(', ')}
                    </td>
                    <td className="py-2.5 px-4 text-zinc-700 dark:text-zinc-300 font-medium">{ord.paymentMethod}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-zinc-900 dark:text-zinc-100 tabular-price">
                      {formatRupiah(ord.total)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex flex-nowrap justify-end items-center gap-1.5">
                        {whatsappAutoEnabled &&
                        (ord.phone || '').replace(/\D/g, '').length >= 8 ? (
                          <button
                            type="button"
                            disabled={sendingWaId === ord.id}
                            onClick={() => handleSendOfficialWhatsappReceipt(ord)}
                            title="Kirim struk otomatis ke WhatsApp pembeli"
                            className="px-2.5 py-1.5 min-h-[36px] rounded bg-[#14532D] dark:bg-emerald-700 text-white font-medium hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            {sendingWaId === ord.id ? 'Mengirim...' : 'Kirim WA'}
                          </button>
                        ) : (
                          <a
                            href={buildPosWhatsappReceiptLink(
                              ord,
                              settings?.name || 'Toko Dimas Jaya'
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka WhatsApp dengan teks struk siap kirim"
                            className="inline-flex items-center px-2.5 py-1.5 min-h-[36px] rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap"
                          >
                            Kirim WA
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={printingThermalId === ord.id}
                          onClick={() => handlePrintThermal(ord)}
                          className="px-2.5 py-1.5 min-h-[36px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          {printingThermalId === ord.id ? '...' : 'Thermal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReceiptModalOrder(ord)}
                          className="px-2.5 py-1.5 min-h-[36px] rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                        >
                          Lihat Struk
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Riwayat Shift Kasir & Selisih Laci */}
      {closedShifts.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden print:hidden">
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Riwayat Tutup Shift &amp; Selisih Laci ({closedShifts.length})
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Rekap kesesuaian kas tunai sistem dan uang fisik saat tutup laci.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowShiftHistory((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              {showShiftHistory ? 'Tutup Tabel' : 'Lihat Riwayat Shift'}
            </button>
          </div>
          {showShiftHistory && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 px-4 font-medium">Kasir &amp; Waktu</th>
                    <th className="py-2.5 px-4 font-medium text-right">Modal Awal</th>
                    <th className="py-2.5 px-4 font-medium text-right">Perkiraan Sistem</th>
                    <th className="py-2.5 px-4 font-medium text-right">Fisik Dihitung</th>
                    <th className="py-2.5 px-4 font-medium text-right">Selisih Laci</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {closedShifts.slice(0, 12).map((sh) => {
                    const diff = sh.discrepancy ?? 0;
                    return (
                      <tr key={sh.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-zinc-900 dark:text-zinc-100">{sh.cashierName}</p>
                          <p className="text-zinc-500 dark:text-zinc-400">
                            {formatShortDate(sh.closedAt || sh.openedAt)}
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-600 dark:text-zinc-400">
                          {formatRupiah(sh.openingCash)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                          {formatRupiah(sh.expectedCash)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                          {formatRupiah(sh.countedCash ?? sh.expectedCash)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-price">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] ${
                              diff === 0
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                                : diff > 0
                                  ? 'bg-zinc-50 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                                  : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {diff === 0
                              ? 'Pas (Rp 0)'
                              : `${diff > 0 ? '+' : '-'}${formatRupiah(Math.abs(diff))}`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {receiptModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pos-receipt-modal-title"
          onClick={() => setReceiptModalOrder(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4 print:static print:inset-auto print:block print:p-0 print:bg-white print:backdrop-blur-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:w-[72mm] print:mx-auto print:border-0 print:rounded-none print:shadow-none print:bg-white print:text-black"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 print:hidden">
              <div>
                <h2
                  id="pos-receipt-modal-title"
                  className="text-sm font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Struk Belanja · #{receiptModalOrder.orderNumber}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {receiptModalOrder.customerName} · {formatShortDate(receiptModalOrder.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalOrder(null)}
                aria-label="Tutup struk"
                className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 print:overflow-visible print:p-2">
              {waFeedback && waFeedback.orderId === receiptModalOrder.id && (
                <div
                  role="status"
                  className={`text-xs rounded-lg p-2.5 border flex flex-wrap items-center justify-between gap-2 print:hidden ${
                    waFeedback.ok
                      ? 'text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900'
                      : 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900'
                  }`}
                >
                  <span>{waFeedback.text}</span>
                  {!waFeedback.ok && waFeedback.fallbackWaLink && (
                    <a
                      href={waFeedback.fallbackWaLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3 h-3" aria-hidden="true" />
                      <span>Buka Link WA Manual</span>
                    </a>
                  )}
                </div>
              )}

              <div className="bg-zinc-100 dark:bg-zinc-950/90 rounded-xl p-3 sm:p-4 print:bg-white print:p-0">
                <ReceiptPaper
                  order={receiptModalOrder}
                  settings={settings ?? undefined}
                  qrDataUrl={receiptQrDataUrl}
                />
              </div>

              {receiptModalOrder.qris && (
                <div className="print:hidden">
                  <QrisCard qris={receiptModalOrder.qris} orderNumber={receiptModalOrder.orderNumber} />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1 print:hidden">
                {whatsappAutoEnabled && (
                  <button
                    type="button"
                    disabled={sendingWaId === receiptModalOrder.id}
                    onClick={() => handleSendOfficialWhatsappReceipt(receiptModalOrder)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {sendingWaId === receiptModalOrder.id ? 'Mengirim WA...' : 'Kirim WA Otomatis'}
                    </span>
                  </button>
                )}
                <a
                  href={buildPosWhatsappReceiptLink(receiptModalOrder, settings?.name || 'Toko Dimas Jaya')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{whatsappAutoEnabled ? 'Link WA Manual' : 'Kirim Struk WA'}</span>
                </a>
                <button
                  type="button"
                  disabled={printingThermalId === receiptModalOrder.id}
                  onClick={() => handlePrintThermal(receiptModalOrder)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Bluetooth className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {printingThermalId === receiptModalOrder.id
                      ? 'Mencetak...'
                      : `Cetak Thermal ${paperWidth}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cetak Browser</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        isOpen={scannerOpen}
        title="Scan Barcode / QR Kemasan di Kasir"
        subtitle="Arahkan kamera ke barcode kemasan untuk langsung memasukkan barang ke struk."
        onDetected={(code) => {
          tryAddBySku(code, true);
          setScannerOpen(false);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
