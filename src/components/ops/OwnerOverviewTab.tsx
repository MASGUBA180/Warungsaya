import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  Printer,
  QrCode,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {useEffect, useMemo, useState, type ChangeEvent, type FormEvent} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {isFirebaseConfigured} from '../../lib/firebase';
import {formatGramsSummary} from '../../lib/scaleCalculator';
import {
  APPROVAL_ACTION_LABELS,
  formatRupiah,
  formatShortDate,
  getVariantStockGrams,
  ORDER_STATUS_LABELS,
  ROLE_HIERARCHY_LEVEL,
  ROLE_LABELS,
  STORE_CATEGORIES,
  toSafeCsvCell,
} from '../../lib/storeData';
import type {
  AuditLogEntry,
  CashierShift,
  CustomerProfile,
  DivisionRole,
  KasbonRecord,
  LedgerEntry,
  Order,
  OwnerApprovalRequest,
  Product,
  ProductCategory,
  PublicStaffProfile,
  StockMovement,
  StoreSettings,
  TrialRecord,
  WhatsappGatewayPublicStatus,
  WhatsappProvider,
} from '../../types/store';
import {ExecutionV12Panel} from './ExecutionV12Panel';
import {StorefrontEditorPanel} from './StorefrontEditorPanel';

export interface OverviewMetrics {
  totalRevenue: number;
  totalExpense: number;
  netCash: number;
  estimatedProfit?: number;
  todayCashSales?: number;
  todayQrisSales?: number;
  todayKasbonSales?: number;
  todayPendingCodCash?: number;
  todayEstimatedProfit?: number;
  pendingOrdersCount: number;
  activeDeliveriesCount: number;
  lowStockCount: number;
  negativeMarginCount?: number;
  unsettledCodCount?: number;
  unsettledCodAmount?: number;
  pendingSupplierDeliveriesCount?: number;
  pendingComplaintsCount?: number;
  openShiftsCount?: number;
  totalKasbonOutstanding: number;
  totalOrders: number;
}

interface OwnerOverviewTabProps {
  mode: 'overview' | 'admin';
  currentUserRole: DivisionRole;
  currentUserName?: string;
  overview: OverviewMetrics;
  orders: Order[];
  ledger?: LedgerEntry[];
  products: Product[];
  kasbon?: KasbonRecord[];
  stockMovements?: StockMovement[];
  approvalRequests?: OwnerApprovalRequest[];
  trialRecords?: TrialRecord[];
  staff: PublicStaffProfile[];
  customers?: CustomerProfile[];
  shifts: CashierShift[];
  auditLogs: AuditLogEntry[];
  settings: StoreSettings;
  whatsappGatewayStatus?: WhatsappGatewayPublicStatus | null;
  authToken: string;
  onRefresh: () => Promise<void>;
  onNavigateTab: (
    tab: 'kasir' | 'gudang' | 'pemasok' | 'kurir' | 'keuangan' | 'komplain'
  ) => void;
}

type OverviewPeriod = 'today' | '7d' | '30d' | 'all';

function getPeriodCutoffMs(period: OverviewPeriod): number | null {
  if (period === 'all') return null;
  const now = new Date();
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return start.getTime();
  }
  const days = period === '7d' ? 7 : 30;
  return Date.now() - days * 24 * 60 * 60 * 1000;
}

export function OwnerOverviewTab({
  mode,
  currentUserRole,
  currentUserName = 'Pemilik',
  overview,
  orders,
  ledger = [],
  products,
  kasbon = [],
  stockMovements = [],
  approvalRequests = [],
  trialRecords = [],
  staff,
  customers = [],
  shifts,
  auditLogs,
  settings,
  whatsappGatewayStatus = null,
  authToken,
  onRefresh,
  onNavigateTab,
}: OwnerOverviewTabProps) {
  const isOwner = currentUserRole === 'PEMILIK';

  // Period filter state for Overview
  const [period, setPeriod] = useState<OverviewPeriod>('all');
  const [profitAccountTab, setProfitAccountTab] = useState<'STAFF' | 'COURIER' | 'CUSTOMER'>('STAFF');

  // Audit log filter & expand state
  const [auditSearch, setAuditSearch] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState<'ALL' | DivisionRole>('ALL');
  const [showAllAudit, setShowAllAudit] = useState(false);

  // Staff creation & management state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<DivisionRole>('KASIR');
  const [passcode, setPasscode] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [staffSuccess, setStaffSuccess] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  // Inline edit / delete staff state
  const [editStaffTarget, setEditStaffTarget] = useState<PublicStaffProfile | null>(null);
  const [editStaffName, setEditStaffName] = useState('');
  const [editStaffUsername, setEditStaffUsername] = useState('');
  const [editStaffRole, setEditStaffRole] = useState<DivisionRole>('KASIR');
  const [savingEditStaff, setSavingEditStaff] = useState(false);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);

  // Customer password & OTP reset helper state
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerOtpResult, setCustomerOtpResult] = useState<{
    customerId: string;
    customerName: string;
    phone: string;
    otpCode: string;
    expiresAt: string;
    waSent: boolean;
  } | null>(null);
  const [customerResetTargetId, setCustomerResetTargetId] = useState<string | null>(null);
  const [customerResetPass, setCustomerResetPass] = useState('');
  const [customerActionBusyId, setCustomerActionBusyId] = useState<string | null>(null);
  const [customerActionMsg, setCustomerActionMsg] = useState('');
  const [customerActionError, setCustomerActionError] = useState('');

  // Admin sub-navigation & QRIS settings state
  const [adminSubTab, setAdminSubTab] = useState<'etalase' | 'qris_wa' | 'staf' | 'backup'>('etalase');
  const [qrisMerchantName, setQrisMerchantName] = useState(
    settings.qrisMerchantName || 'TOKO DIMAS JAYA'
  );
  const [qrisNmid, setQrisNmid] = useState(settings.qrisNmid || 'ID1020260000188');
  const [savingQris, setSavingQris] = useState(false);
  const [qrisSavedMsg, setQrisSavedMsg] = useState('');
  const [qrisErrorMsg, setQrisErrorMsg] = useState('');

  // Approval Queue & Backup/Restore state
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [approvalFeedback, setApprovalFeedback] = useState('');
  const [approvalError, setApprovalError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [backupError, setBackupError] = useState('');
  const [restorePreview, setRestorePreview] = useState<{
    fileName: string;
    exportedAt?: string;
    counts: {products: number; orders: number; kasbon: number; ledger: number; staff: number};
    payload: Record<string, unknown>;
  } | null>(null);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  // Official WhatsApp API Gateway state (Pemilik only)
  const [waEnabled, setWaEnabled] = useState<boolean>(whatsappGatewayStatus?.enabled ?? false);
  const [waProvider, setWaProvider] = useState<WhatsappProvider>(
    whatsappGatewayStatus?.provider ?? 'META_CLOUD'
  );
  const [waPhoneNumberId, setWaPhoneNumberId] = useState<string>(
    whatsappGatewayStatus?.phoneNumberId ?? ''
  );
  const [waApiUrl, setWaApiUrl] = useState<string>(whatsappGatewayStatus?.apiUrl ?? '');
  const [waApiTokenInput, setWaApiTokenInput] = useState('');
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waSaving, setWaSaving] = useState(false);
  const [waTesting, setWaTesting] = useState(false);
  const [waFeedback, setWaFeedback] = useState('');
  const [waError, setWaError] = useState('');

  useEffect(() => {
    if (!whatsappGatewayStatus) return;
    setWaEnabled(whatsappGatewayStatus.enabled);
    setWaProvider(whatsappGatewayStatus.provider);
    setWaPhoneNumberId(whatsappGatewayStatus.phoneNumberId ?? '');
    setWaApiUrl(whatsappGatewayStatus.apiUrl ?? '');
  }, [whatsappGatewayStatus]);

  useEffect(() => {
    setQrisMerchantName(settings.qrisMerchantName || 'TOKO DIMAS JAYA');
    setQrisNmid(settings.qrisNmid || 'ID1020260000188');
  }, [settings.qrisMerchantName, settings.qrisNmid]);

  const lowStockVariants = useMemo(
    () =>
      products
        .flatMap((p) =>
          p.variants
            .filter((v) => v.stock <= v.minStock)
            .map((v) => ({
              productId: p.id,
              productName: p.name,
              variantId: v.id,
              variantLabel: v.label,
              stock: v.stock,
              minStock: v.minStock,
              isOut: v.stock <= 0,
            }))
        )
        .sort((a, b) => {
          if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
          return a.stock - b.stock;
        }),
    [products]
  );

  const expiringVariants = useMemo(
    () =>
      products
        .flatMap((p) =>
          p.variants
            .filter((v) => {
              if (!v.expiryDate) return false;
              const ts = new Date(v.expiryDate).getTime();
              if (!Number.isFinite(ts)) return false;
              const diffDays = (ts - Date.now()) / (1000 * 60 * 60 * 24);
              return diffDays <= 30;
            })
            .map((v) => {
              const diffDays = Math.ceil(
                (new Date(v.expiryDate!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
              );
              return {
                productId: p.id,
                productName: p.name,
                category: p.category,
                variantId: v.id,
                variantLabel: v.label,
                stock: v.stock,
                expiryDate: v.expiryDate!,
                daysLeft: diffDays,
              };
            })
        )
        .sort((a, b) => a.daysLeft - b.daysLeft),
    [products]
  );

  const negativeMarginVariants = useMemo(
    () =>
      products.flatMap((p) =>
        p.variants
          .filter((v) => (v.costPrice ?? 0) > 0 && (v.costPrice ?? 0) >= v.price)
          .map((v) => ({productId: p.id, productName: p.name, variantId: v.id, variantLabel: v.label}))
      ),
    [products]
  );

  const unsettledCodOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'SELESAI' &&
          o.deliveryMethod === 'cod' &&
          (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') &&
          !o.codSettledAt
      ),
    [orders]
  );

  // Period-filtered metrics & analytics
  const analytics = useMemo(() => {
    const cutoff = getPeriodCutoffMs(period);
    const filteredOrders =
      cutoff === null
        ? orders
        : orders.filter((o) => {
            const ts = new Date(o.createdAt).getTime();
            return Number.isFinite(ts) && ts >= cutoff;
          });
    const filteredLedger =
      cutoff === null
        ? ledger
        : ledger.filter((l) => {
            const ts = new Date(l.createdAt).getTime();
            return Number.isFinite(ts) && ts >= cutoff;
          });

    const rev =
      period === 'all'
        ? overview.totalRevenue
        : filteredLedger.filter((l) => l.type === 'MASUK').reduce((s, l) => s + l.amount, 0);
    const exp =
      period === 'all'
        ? overview.totalExpense
        : filteredLedger.filter((l) => l.type === 'KELUAR').reduce((s, l) => s + l.amount, 0);

    const calcOrderHpp = (ord: Order) =>
      ord.items.reduce((itemSum, i) => {
        const unitCost = i.costPrice > 0 ? i.costPrice : Math.round(i.unitPrice * 0.85);
        return itemSum + unitCost * i.quantity;
      }, 0);

    const calcOrderGrossProfit = (ord: Order) => {
      const hpp = calcOrderHpp(ord);
      const goodsRevenue = ord.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      return goodsRevenue - hpp - (ord.discountAmount || 0);
    };

    const periodRefundExpense = filteredLedger
      .filter((l) => l.type === 'KELUAR' && l.category === 'Refund / Retur Pelanggan')
      .reduce((s, l) => s + l.amount, 0);

    const profit =
      period === 'all'
        ? (overview.estimatedProfit ?? 0)
        : filteredOrders
            .filter((o) => o.status === 'SELESAI')
            .reduce((orderSum, ord) => orderSum + calcOrderGrossProfit(ord), 0) -
          periodRefundExpense;

    const nonPurchaseExpense = filteredLedger
      .filter(
        (l) =>
          l.type === 'KELUAR' &&
          l.category !== 'Kulakan Barang' &&
          l.category !== 'Kulakan Pemasok' &&
          l.category !== 'Bayar Hutang Pemasok' &&
          l.category !== 'Refund / Retur Pelanggan'
      )
      .reduce((s, l) => s + l.amount, 0);
    const netProfit = profit - nonPurchaseExpense;

    // 7-day trend buckets (last 7 calendar days up to today)
    const dayCount = period === '30d' ? 14 : 7;
    const days: {key: string; label: string; total: number; count: number}[] = [];
    for (let i = dayCount - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', {day: '2-digit', month: 'short'});
      days.push({key, label, total: 0, count: 0});
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const ord of orders) {
      if (ord.status === 'DIBATALKAN') continue;
      const dt = new Date(ord.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.total += ord.total;
        bucket.count += 1;
      }
    }

    // Top 5 selling products in filteredOrders
    const productById = new Map(products.map((p) => [p.id, p]));
    const productAgg = new Map<
      string,
      {name: string; qty: number; grams: number; isWeighed: boolean; revenue: number}
    >();
    for (const ord of filteredOrders) {
      if (ord.status === 'DIBATALKAN') continue;
      for (const item of ord.items) {
        const matchedProd = productById.get(item.productId);
        const isWeighed = Boolean(item.isWeighedItem || matchedProd?.sellByWeight);
        const cur = productAgg.get(item.productName) || {
          name: item.productName,
          qty: 0,
          grams: 0,
          isWeighed,
          revenue: 0,
        };
        cur.qty += item.quantity;
        if (isWeighed && item.weightGrams) {
          cur.grams += item.weightGrams * item.quantity;
        }
        cur.revenue += item.unitPrice * item.quantity;
        productAgg.set(item.productName, cur);
      }
    }
    const topProducts = Array.from(productAgg.values())
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 5);

    const validOrders = filteredOrders.filter((o) => o.status !== 'DIBATALKAN');
    const grossSalesRevenue = validOrders.reduce((s, o) => s + o.total, 0);
    const posCount = validOrders.filter((o) => o.source === 'POS').length;
    const onlineCount = validOrders.filter((o) => o.source === 'ONLINE').length;
    const tunaiTotal = validOrders
      .filter((o) => o.paymentMethod === 'TUNAI')
      .reduce((s, o) => s + o.total, 0);
    const qrisTotal = validOrders
      .filter(
        (o) =>
          o.paymentMethod === 'QRIS' ||
          o.paymentMethod === 'TRANSFER' ||
          o.paymentMethod === 'EWALLET'
      )
      .reduce((s, o) => s + o.total, 0);
    const kasbonTotal = validOrders
      .filter((o) => o.paymentMethod === 'KASBON')
      .reduce((s, o) => s + o.total, 0);

    const productCategoryById = new Map(products.map((p) => [p.id, p.category]));
    const catMap = new Map<
      Exclude<ProductCategory, 'Semua'>,
      {
        category: Exclude<ProductCategory, 'Semua'>;
        productCount: number;
        stockUnits: number;
        stockGrams: number;
        stockRetailValue: number;
        soldUnits: number;
        soldGrams: number;
        soldRevenue: number;
      }
    >();
    for (const c of STORE_CATEGORIES) {
      if (c === 'Semua') continue;
      catMap.set(c, {
        category: c,
        productCount: 0,
        stockUnits: 0,
        stockGrams: 0,
        stockRetailValue: 0,
        soldUnits: 0,
        soldGrams: 0,
        soldRevenue: 0,
      });
    }
    for (const p of products) {
      const entry = catMap.get(p.category);
      if (!entry) continue;
      entry.productCount += 1;
      for (const v of p.variants) {
        if (p.sellByWeight) {
          entry.stockGrams += getVariantStockGrams(v);
        } else {
          entry.stockUnits += v.stock;
        }
        entry.stockRetailValue += v.stock * v.price;
      }
    }
    for (const ord of validOrders) {
      for (const item of ord.items) {
        const cat = productCategoryById.get(item.productId);
        if (!cat) continue;
        const entry = catMap.get(cat);
        if (!entry) continue;
        const matchedProd = productById.get(item.productId);
        if ((item.isWeighedItem || matchedProd?.sellByWeight) && item.weightGrams) {
          entry.soldGrams += item.weightGrams * item.quantity;
        } else {
          entry.soldUnits += item.quantity;
        }
        entry.soldRevenue += item.unitPrice * item.quantity;
      }
    }
    const categorySummary = Array.from(catMap.values());

    const completedGoodsRevenue = validOrders
      .filter((o) => o.status === 'SELESAI')
      .reduce((s, o) => s + o.subtotal, 0);
    const grossMarginPct =
      completedGoodsRevenue > 0 ? Math.round((profit / completedGoodsRevenue) * 1000) / 10 : 0;
    const netMarginPct =
      completedGoodsRevenue > 0 ? Math.round((netProfit / completedGoodsRevenue) * 1000) / 10 : 0;

    // Profit Akun: 1) Staf / Kasir Penangan
    const staffProfitMap = new Map<
      string,
      {
        name: string;
        roleLabel: string;
        ordersCount: number;
        completedCount: number;
        omzet: number;
        hpp: number;
        discounts: number;
        grossProfit: number;
      }
    >();
    for (const member of staff) {
      if (member.active && ['PEMILIK', 'DIREKTUR', 'KASIR'].includes(member.role)) {
        staffProfitMap.set(member.displayName.toLowerCase(), {
          name: member.displayName,
          roleLabel: ROLE_LABELS[member.role],
          ordersCount: 0,
          completedCount: 0,
          omzet: 0,
          hpp: 0,
          discounts: 0,
          grossProfit: 0,
        });
      }
    }
    for (const ord of validOrders) {
      const handlerName = (ord.handledBy || 'Belum Ditangani').trim();
      const key = handlerName.toLowerCase();
      const matchedStaff = staff.find((s) => s.displayName.toLowerCase() === key);
      const entry = staffProfitMap.get(key) || {
        name: handlerName,
        roleLabel: matchedStaff ? ROLE_LABELS[matchedStaff.role] : 'Petugas / Online',
        ordersCount: 0,
        completedCount: 0,
        omzet: 0,
        hpp: 0,
        discounts: 0,
        grossProfit: 0,
      };
      entry.ordersCount += 1;
      if (ord.status === 'SELESAI') {
        const ordHpp = calcOrderHpp(ord);
        const ordGrossProfit = calcOrderGrossProfit(ord);
        entry.completedCount += 1;
        entry.omzet += ord.total;
        entry.hpp += ordHpp;
        entry.discounts += ord.discountAmount || 0;
        entry.grossProfit += ordGrossProfit;
      }
      staffProfitMap.set(key, entry);
    }
    const staffProfitRows = Array.from(staffProfitMap.values())
      .map((row) => ({
        ...row,
        marginPct: row.omzet > 0 ? Math.round((row.grossProfit / row.omzet) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.grossProfit - a.grossProfit || b.omzet - a.omzet);

    // Profit Akun: 2) Kurir Antar & Setoran COD
    const courierStatsMap = new Map<
      string,
      {
        name: string;
        activeCount: number;
        completedCount: number;
        codCashCollected: number;
        qrisDeliveredValue: number;
        totalDelivered: number;
      }
    >();
    for (const member of staff) {
      if (member.active && member.role === 'KURIR') {
        courierStatsMap.set(member.displayName.toLowerCase(), {
          name: member.displayName,
          activeCount: 0,
          completedCount: 0,
          codCashCollected: 0,
          qrisDeliveredValue: 0,
          totalDelivered: 0,
        });
      }
    }
    for (const ord of validOrders) {
      const cname = (ord.assignedCourierName || ord.courierName || '').trim();
      if (!cname && ord.deliveryMethod !== 'cod') continue;
      const resolvedName = cname || 'Menunggu Kurir';
      const key = resolvedName.toLowerCase();
      const entry = courierStatsMap.get(key) || {
        name: resolvedName,
        activeCount: 0,
        completedCount: 0,
        codCashCollected: 0,
        qrisDeliveredValue: 0,
        totalDelivered: 0,
      };
      if (ord.status === 'DIANTAR') {
        entry.activeCount += 1;
      } else if (ord.status === 'SELESAI' && ord.deliveryMethod === 'cod') {
        entry.completedCount += 1;
        entry.totalDelivered += ord.total;
        if (
          ord.paymentMethod === 'QRIS' ||
          ord.paymentMethod === 'TRANSFER' ||
          ord.paymentMethod === 'EWALLET'
        ) {
          entry.qrisDeliveredValue += ord.total;
        } else if (ord.paymentMethod === 'COD' || ord.paymentMethod === 'TUNAI') {
          entry.codCashCollected += ord.total;
        }
      }
      courierStatsMap.set(key, entry);
    }
    const courierStatsRows = Array.from(courierStatsMap.values()).sort(
      (a, b) => b.totalDelivered - a.totalDelivered || b.completedCount - a.completedCount
    );

    // Profit Akun: 3) Top Akun Pelanggan & Kontribusi Profit
    const customerProfitMap = new Map<
      string,
      {
        id: string;
        customerName: string;
        phone: string;
        isMember: boolean;
        ordersCount: number;
        totalSpend: number;
        profitContribution: number;
        lastOrderAt: string;
      }
    >();
    for (const ord of validOrders) {
      if (ord.status !== 'SELESAI') continue;
      const phoneDigits = (ord.phone || '').replace(/\D+/g, '');
      const key = ord.customerId
        ? `cid:${ord.customerId}`
        : phoneDigits
          ? `ph:${phoneDigits}`
          : `nm:${ord.customerName.trim().toLowerCase()}`;
      const existing = customerProfitMap.get(key) || {
        id: key,
        customerName: ord.customerName,
        phone: ord.phone || '-',
        isMember: Boolean(ord.customerId),
        ordersCount: 0,
        totalSpend: 0,
        profitContribution: 0,
        lastOrderAt: ord.createdAt,
      };
      existing.ordersCount += 1;
      existing.totalSpend += ord.total;
      existing.profitContribution += calcOrderGrossProfit(ord);
      if (ord.createdAt > existing.lastOrderAt) {
        existing.lastOrderAt = ord.createdAt;
      }
      if (ord.customerId) existing.isMember = true;
      customerProfitMap.set(key, existing);
    }
    const customerProfitRows = Array.from(customerProfitMap.values())
      .sort((a, b) => b.totalSpend - a.totalSpend || b.profitContribution - a.profitContribution)
      .slice(0, 10);

    return {
      filteredOrders,
      rev,
      grossSalesRevenue,
      exp,
      net: rev - exp,
      profit,
      nonPurchaseExpense,
      netProfit,
      grossMarginPct,
      netMarginPct,
      trendDays: days,
      topProducts,
      categorySummary,
      staffProfitRows,
      courierStatsRows,
      customerProfitRows,
      posCount,
      onlineCount,
      tunaiTotal,
      qrisTotal,
      kasbonTotal,
    };
  }, [period, orders, ledger, overview, products, staff]);

  const ownerInsights = useMemo(() => {
    const now = new Date();
    const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;

    const overdueKasbonCount = kasbon.filter((k) => {
      const rem = Math.max(0, k.amountDue - k.totalPaid);
      if (rem <= 0 || !k.dueDate) return false;
      return k.dueDate <= todayKey;
    }).length;

    const todayShifts = shifts.filter((s) => {
      const openMs = Date.parse(s.openedAt);
      const closeMs = s.closedAt ? Date.parse(s.closedAt) : NaN;
      return (
        s.status === 'TERBUKA' ||
        (Number.isFinite(openMs) && openMs >= startOfTodayMs) ||
        (Number.isFinite(closeMs) && closeMs >= startOfTodayMs)
      );
    });
    const shiftOpeningTotal = todayShifts.reduce((s, sh) => s + sh.openingCash, 0);
    const shiftExpectedTotal = todayShifts.reduce((s, sh) => s + sh.expectedCash, 0);
    const shiftDiscrepancyTotal = todayShifts
      .filter((s) => s.status === 'DITUTUP' && typeof s.discrepancy === 'number')
      .reduce((s, sh) => s + (sh.discrepancy || 0), 0);

    const todayLedgerCashIn = ledger
      .filter((l) => l.type === 'MASUK' && Date.parse(l.createdAt) >= startOfTodayMs)
      .reduce((s, l) => s + l.amount, 0);
    const todayLedgerCashOut = ledger
      .filter((l) => l.type === 'KELUAR' && Date.parse(l.createdAt) >= startOfTodayMs)
      .reduce((s, l) => s + l.amount, 0);

    const currentYear = now.getFullYear();
    const yearStartMs = new Date(currentYear, 0, 1).getTime();
    const yearRevenue = orders
      .filter((o) => o.status !== 'DIBATALKAN' && Date.parse(o.createdAt) >= yearStartMs)
      .reduce((s, o) => s + o.total, 0);

    // 30-day sales velocity restock recommendations
    const cutoff30Ms = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const velocityMap = new Map<string, number>();
    for (const ord of orders) {
      if (ord.status === 'DIBATALKAN') continue;
      if (Date.parse(ord.createdAt) < cutoff30Ms) continue;
      for (const item of ord.items) {
        const key = `${item.productId}__${item.variantId}`;
        const add = item.isWeighedItem && item.weightGrams
          ? (item.weightGrams * item.quantity) / 1000
          : item.quantity;
        velocityMap.set(key, (velocityMap.get(key) || 0) + add);
      }
    }
    const restockRecommendations = products
      .flatMap((p) =>
        p.variants.map((v) => {
          const sold30 = Math.round((velocityMap.get(`${p.id}__${v.id}`) || 0) * 100) / 100;
          const currentStock = p.sellByWeight ? Math.round((getVariantStockGrams(v) / 1000) * 100) / 100 : v.stock;
          const dailyAvg = sold30 / 30;
          const targetFor7Days = Math.max(v.minStock * 2, Math.ceil(dailyAvg * 7));
          const suggestedBuy = Math.max(0, Math.ceil(targetFor7Days - currentStock));
          const daysCover = dailyAvg > 0 ? Math.floor(currentStock / dailyAvg) : currentStock <= v.minStock ? 0 : 99;
          return {
            productId: p.id,
            productName: p.name,
            variantLabel: v.label,
            isWeighed: Boolean(p.sellByWeight),
            currentStock,
            minStock: v.minStock,
            sold30,
            suggestedBuy,
            daysCover,
            estimatedCost: suggestedBuy * Number(v.costPrice || 0),
          };
        })
      )
      .filter((r) => r.suggestedBuy > 0 && (r.currentStock <= r.minStock || r.daysCover <= 7))
      .sort((a, b) => a.daysCover - b.daysCover || b.sold30 - a.sold30)
      .slice(0, 8);

    // Shrinkage & Damage report per category
    const productById = new Map(products.map((p) => [p.id, p]));
    const shrinkByCategory = new Map<
      string,
      {category: string; eventCount: number; damagedUnits: number; opnameLossUnits: number; estimatedLossRp: number}
    >();
    for (const m of stockMovements) {
      const isShrinkEvent = m.type === 'RUSAK' || (m.type === 'OPNAME' && m.quantityDelta < 0);
      if (!isShrinkEvent) continue;
      const prod = productById.get(m.productId);
      const variant = prod?.variants.find((v) => v.id === m.variantId) || prod?.variants[0];
      const cat = prod?.category || 'Lainnya';
      const qtyAbs = Math.abs(m.quantityDelta);
      const unitCost = Number(variant?.costPrice || (variant ? Math.round(variant.price * 0.85) : 0));
      const cur = shrinkByCategory.get(cat) || {
        category: cat,
        eventCount: 0,
        damagedUnits: 0,
        opnameLossUnits: 0,
        estimatedLossRp: 0,
      };
      cur.eventCount += 1;
      if (m.type === 'RUSAK') cur.damagedUnits += qtyAbs;
      else cur.opnameLossUnits += qtyAbs;
      cur.estimatedLossRp += Math.round(qtyAbs * unitCost);
      shrinkByCategory.set(cat, cur);
    }
    const shrinkageRows = Array.from(shrinkByCategory.values()).sort(
      (a, b) => b.estimatedLossRp - a.estimatedLossRp
    );
    const totalShrinkageLossRp = shrinkageRows.reduce((s, r) => s + r.estimatedLossRp, 0);

    const lastBackupMs = settings.lastBackupAt ? Date.parse(settings.lastBackupAt) : NaN;
    const backupStaleDays = Number.isFinite(lastBackupMs)
      ? Math.floor((Date.now() - lastBackupMs) / (1000 * 60 * 60 * 24))
      : null;

    return {
      overdueKasbonCount,
      todayShiftsCount: todayShifts.length,
      shiftOpeningTotal,
      shiftExpectedTotal,
      shiftDiscrepancyTotal,
      todayLedgerCashIn,
      todayLedgerCashOut,
      currentYear,
      yearRevenue,
      restockRecommendations,
      shrinkageRows,
      totalShrinkageLossRp,
      backupStaleDays,
    };
  }, [kasbon, shifts, ledger, orders, products, stockMovements, settings.lastBackupAt]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditRoleFilter !== 'ALL' && log.actorRole !== auditRoleFilter) return false;
      if (
        q &&
        !log.actorName.toLowerCase().includes(q) &&
        !log.action.toLowerCase().includes(q) &&
        !log.target.toLowerCase().includes(q) &&
        !log.detail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, auditSearch, auditRoleFilter]);

  const handleExportAuditCsv = () => {
    const header = ['Waktu', 'Petugas', 'Peran', 'Aksi', 'Target', 'Detail'];
    const rows = filteredAuditLogs.map((l) => [
      l.createdAt,
      l.actorName,
      l.actorRole,
      l.action,
      l.target,
      l.detail,
    ]);
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `log-audit-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportReportCsv = () => {
    const header = [
      'Kode Pesanan',
      'Waktu',
      'Sumber',
      'Pelanggan',
      'Petugas',
      'Status',
      'Metode Bayar',
      'Total (Rp)',
      'Modal/HPP (Rp)',
      'Laba Kotor (Rp)',
    ];
    const rows = analytics.filteredOrders.map((o) => {
      const hpp = o.items.reduce(
        (sum, item) =>
          sum + (item.costPrice > 0 ? item.costPrice : Math.round(item.unitPrice * 0.85)) * item.quantity,
        0
      );
      const goodsRev = o.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const grossProfit = o.status === 'DIBATALKAN' ? 0 : goodsRev - hpp - (o.discountAmount || 0);
      return [
        o.orderNumber,
        o.createdAt,
        o.source,
        o.customerName,
        o.handledBy || '-',
        ORDER_STATUS_LABELS[o.status],
        o.paymentMethod,
        o.total,
        o.status === 'DIBATALKAN' ? 0 : hpp,
        grossProfit,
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
    link.download = `laporan-penjualan-toko-dimas-jaya-${period}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportShrinkageCsv = () => {
    const header = [
      'Kategori',
      'Jumlah Kejadian',
      'Rusak / Kedaluwarsa',
      'Selisih Minus Opname',
      'Estimasi Kerugian Modal (Rp)',
    ];
    const rows = ownerInsights.shrinkageRows.map((r) => [
      r.category,
      r.eventCount,
      r.damagedUnits,
      r.opnameLossUnits,
      r.estimatedLossRp,
    ]);
    const csvContent = [
      header.map((cell) => toSafeCsvCell(cell)).join(','),
      ...rows.map((r) => r.map((cell) => toSafeCsvCell(cell)).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-susut-rusak-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleProcessApproval = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    setApprovalError('');
    setApprovalFeedback('');
    setApprovalBusyId(id);
    try {
      const res = await apiFetch<{approval?: OwnerApprovalRequest; error?: string}>(
        `/api/ops/approvals/${id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({decision}),
        }
      );
      if (!res.ok) {
        setApprovalError(res.data.error || 'Gagal memproses persetujuan.');
        return;
      }
      setApprovalFeedback(
        decision === 'APPROVE'
          ? 'Permintaan disetujui dan langsung dijalankan oleh sistem.'
          : 'Permintaan ditolak dan dicatat di log audit.'
      );
      await onRefresh();
    } catch (err) {
      setApprovalError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memproses persetujuan.'
      );
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleDownloadFullBackup = async () => {
    if (!isOwner) return;
    setBackupError('');
    setBackupMsg('');
    setBackupBusy(true);
    try {
      const res = await apiFetch<{
        backupFormat?: string;
        exportedAt?: string;
        truncated?: boolean;
        counts?: Record<string, number>;
        data?: unknown;
        error?: string;
      }>('/api/ops/backup', {
        headers: {Authorization: `Bearer ${authToken}`},
      });
      if (!res.ok || !res.data.data) {
        setBackupError(res.data.error || 'Gagal membuat cadangan database.');
        return;
      }
      const blob = new Blob([JSON.stringify(res.data, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cadangan-penuh-toko-dimas-jaya-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setBackupMsg(
        res.data.truncated
          ? 'File cadangan (.json) diunduh hingga batas aman kuota terbaru. Untuk arsip penuh jangka panjang, pertimbangkan ekspor dari Firebase Console.'
          : 'File cadangan penuh (.json) berhasil diunduh.'
      );
      await onRefresh();
    } catch (err) {
      setBackupError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengunduh cadangan.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setBackupError('');
    setBackupMsg('');
    setRestorePreview(null);
    setRestoreConfirmed(false);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        backupFormat?: string;
        exportedAt?: string;
        data?: Record<string, unknown>;
      };
      const payload = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Record<
        string,
        unknown
      >;
      if (
        !payload ||
        !payload.settings ||
        !Array.isArray(payload.products) ||
        !Array.isArray(payload.orders) ||
        !Array.isArray(payload.ledger) ||
        !Array.isArray(payload.kasbon) ||
        !Array.isArray(payload.staff)
      ) {
        setBackupError('Format file cadangan tidak valid. Pilih file JSON hasil unduhan cadangan toko.');
        return;
      }
      setRestorePreview({
        fileName: file.name,
        exportedAt: parsed.exportedAt,
        counts: {
          products: payload.products.length,
          orders: payload.orders.length,
          kasbon: payload.kasbon.length,
          ledger: payload.ledger.length,
          staff: payload.staff.length,
        },
        payload,
      });
    } catch {
      setBackupError('File JSON tidak dapat dibaca.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !restoreConfirmed || !isOwner) return;
    setRestoreBusy(true);
    setBackupError('');
    setBackupMsg('');
    try {
      const res = await apiFetch<{restored?: boolean; error?: string}>('/api/ops/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({data: restorePreview.payload}),
      });
      if (!res.ok) {
        setBackupError(res.data.error || 'Gagal memulihkan database.');
        return;
      }
      setBackupMsg(
        `Database berhasil dipulihkan dari ${restorePreview.fileName} (${restorePreview.counts.products} produk, ${restorePreview.counts.orders} transaksi).`
      );
      setRestorePreview(null);
      setRestoreConfirmed(false);
      await onRefresh();
    } catch {
      setBackupError('Gagal menghubungi server saat memulihkan cadangan.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setStaffError('');
    setStaffSuccess('');
    setSavingStaff(true);
    try {
      const res = await apiFetch<{staff?: PublicStaffProfile; error?: string}>('/api/ops/staff', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          displayName: displayName.trim(),
          username: username.trim(),
          role,
          passcode,
        }),
      });
      if (!res.ok || !res.data.staff) {
        setStaffError(res.data.error || 'Gagal menambah staf divisi.');
        return;
      }
      setStaffSuccess(
        `Akun ${res.data.staff.displayName} (${ROLE_LABELS[res.data.staff.role as DivisionRole]}) berhasil dibuat.`
      );
      setDisplayName('');
      setUsername('');
      setPasscode('');
      await onRefresh();
    } catch (err) {
      setStaffError(err instanceof Error && err.message ? err.message : 'Gagal menambah staf.');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (member: PublicStaffProfile) => {
    setStaffError('');
    setStaffSuccess('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/staff/${member.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({active: !member.active}),
      });
      if (res.ok) {
        await onRefresh();
      } else {
        setStaffError(res.data.error || 'Aksi tidak diizinkan.');
      }
    } catch {
      setStaffError('Gagal menghubungi server saat mengubah status akun staf.');
    }
  };

  const handleSaveEditStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!editStaffTarget) return;
    setStaffError('');
    setStaffSuccess('');
    setSavingEditStaff(true);
    try {
      const res = await apiFetch<{staff?: PublicStaffProfile; error?: string}>(
        `/api/ops/staff/${editStaffTarget.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            displayName: editStaffName.trim(),
            username: editStaffUsername.trim(),
            role: editStaffRole,
          }),
        }
      );
      if (!res.ok) {
        setStaffError(res.data.error || 'Gagal memperbarui data akun staf.');
        return;
      }
      setStaffSuccess(`Data akun ${editStaffName.trim()} berhasil diperbarui.`);
      setEditStaffTarget(null);
      await onRefresh();
    } catch {
      setStaffError('Gagal menghubungi server saat menyimpan perubahan staf.');
    } finally {
      setSavingEditStaff(false);
    }
  };

  const handleDeleteStaff = async (memberId: string) => {
    setStaffError('');
    setStaffSuccess('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/staff/${memberId}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${authToken}`},
      });
      if (!res.ok) {
        setStaffError(res.data.error || 'Gagal menghapus akun staf.');
        setConfirmDeleteStaffId(null);
        return;
      }
      setConfirmDeleteStaffId(null);
      setStaffSuccess('Akun staf berhasil dihapus permanen.');
      await onRefresh();
    } catch {
      setStaffError('Gagal menghubungi server saat menghapus akun staf.');
      setConfirmDeleteStaffId(null);
    }
  };

  const handleResetStaffPasscode = async (member: PublicStaffProfile) => {
    if (resetPassValue.length < 6) {
      setStaffError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    setStaffError('');
    setStaffSuccess('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/staff/${member.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({passcode: resetPassValue}),
      });
      if (res.ok) {
        setStaffSuccess(`Kata sandi untuk ${member.displayName} (${member.username}) diperbarui.`);
        setResetTargetId(null);
        setResetPassValue('');
        await onRefresh();
      } else {
        setStaffError(res.data.error || 'Gagal memperbarui kata sandi.');
      }
    } catch {
      setStaffError('Gagal memperbarui kata sandi.');
    }
  };

  const handleSaveQrisSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSavingQris(true);
    setQrisSavedMsg('');
    setQrisErrorMsg('');
    try {
      const res = await apiFetch<{error?: string}>('/api/ops/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          qrisMerchantName: qrisMerchantName.trim(),
          qrisNmid: qrisNmid.trim(),
        }),
      });
      if (res.ok) {
        setQrisSavedMsg('Identitas Merchant QRIS (Simulasi Uji) berhasil diperbarui.');
        await onRefresh();
      } else {
        setQrisErrorMsg(res.data.error || 'Gagal memperbarui Merchant QRIS.');
      }
    } catch (err) {
      setQrisErrorMsg(
        err instanceof Error && err.message ? err.message : 'Gagal menyimpan QRIS.'
      );
    } finally {
      setSavingQris(false);
    }
  };

  const handleSaveWhatsappConfig = async (
    e?: FormEvent,
    options?: {clearSavedToken?: boolean}
  ) => {
    if (e) e.preventDefault();
    setWaSaving(true);
    setWaFeedback('');
    setWaError('');
    try {
      const res = await apiFetch<{
        status?: WhatsappGatewayPublicStatus;
        error?: string;
      }>('/api/ops/whatsapp-config', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          enabled: waEnabled,
          provider: waProvider,
          phoneNumberId: waPhoneNumberId.trim(),
          apiUrl: waApiUrl.trim(),
          ...(waApiTokenInput.trim() ? {apiToken: waApiTokenInput.trim()} : {}),
          ...(options?.clearSavedToken ? {clearSavedToken: true} : {}),
        }),
      });
      if (!res.ok) {
        setWaError(res.data.error || 'Gagal menyimpan konfigurasi API WhatsApp.');
        return;
      }
      setWaApiTokenInput('');
      setWaFeedback(
        options?.clearSavedToken
          ? 'Token API WhatsApp tersimpan dihapus.'
          : res.data.status?.configured
            ? 'Konfigurasi API WhatsApp resmi tersimpan dan siap mengirim otomatis.'
            : 'Konfigurasi WhatsApp disimpan (lengkapi token/endpoint agar aktif penuh).'
      );
      await onRefresh();
    } catch {
      setWaError('Gagal menghubungi server saat menyimpan konfigurasi WhatsApp.');
    } finally {
      setWaSaving(false);
    }
  };

  const handleTestWhatsappConfig = async () => {
    if (!waTestPhone.trim()) {
      setWaError('Masukkan nomor HP tujuan uji coba WhatsApp terlebih dahulu.');
      return;
    }
    setWaTesting(true);
    setWaFeedback('');
    setWaError('');
    try {
      const res = await apiFetch<{ok?: boolean; detail?: string; error?: string}>(
        '/api/ops/whatsapp-config/test',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({phone: waTestPhone.trim()}),
        }
      );
      if (!res.ok) {
        setWaError(res.data.error || res.data.detail || 'Uji kirim API WhatsApp gagal.');
        return;
      }
      setWaFeedback(res.data.detail || 'Pesan uji coba WhatsApp berhasil dikirim via API.');
    } catch {
      setWaError('Gagal menghubungi server saat uji coba WhatsApp.');
    } finally {
      setWaTesting(false);
    }
  };

  const handleIssueCustomerOtp = async (cust: CustomerProfile) => {
    setCustomerActionError('');
    setCustomerActionMsg('');
    setCustomerActionBusyId(cust.id);
    try {
      const res = await apiFetch<{
        otpCode?: string;
        expiresAt?: string;
        waSent?: boolean;
        customerName?: string;
        phone?: string;
        error?: string;
      }>(`/api/ops/customers/${cust.id}/issue-otp`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${authToken}`},
      });
      if (!res.ok || !res.data.otpCode) {
        setCustomerActionError(res.data.error || 'Gagal membuat kode OTP pelanggan.');
        return;
      }
      setCustomerOtpResult({
        customerId: cust.id,
        customerName: res.data.customerName || cust.name,
        phone: res.data.phone || cust.phone,
        otpCode: res.data.otpCode,
        expiresAt: res.data.expiresAt || new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        waSent: Boolean(res.data.waSent),
      });
      setCustomerActionMsg(
        `Kode OTP 6 digit untuk ${cust.name} dibuat (berlaku 10 menit, 1x pakai).`
      );
      await onRefresh();
    } catch {
      setCustomerActionError('Gagal menghubungi server saat membuat OTP pelanggan.');
    } finally {
      setCustomerActionBusyId(null);
    }
  };

  const handleResetCustomerPassword = async (cust: CustomerProfile) => {
    if (customerResetPass.trim().length < 6) {
      setCustomerActionError('Kata sandi baru pelanggan minimal 6 karakter.');
      return;
    }
    setCustomerActionError('');
    setCustomerActionMsg('');
    setCustomerActionBusyId(cust.id);
    try {
      const res = await apiFetch<{reset?: boolean; customerName?: string; error?: string}>(
        `/api/ops/customers/${cust.id}/reset-password`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({newPasscode: customerResetPass.trim()}),
        }
      );
      if (!res.ok) {
        setCustomerActionError(res.data.error || 'Gagal mereset kata sandi pelanggan.');
        return;
      }
      setCustomerActionMsg(
        `Kata sandi akun ${res.data.customerName || cust.name} (${cust.phone}) berhasil direset.`
      );
      setCustomerResetTargetId(null);
      setCustomerResetPass('');
      await onRefresh();
    } catch {
      setCustomerActionError('Gagal menghubungi server saat mereset kata sandi pelanggan.');
    } finally {
      setCustomerActionBusyId(null);
    }
  };

  const roleCount = (r: DivisionRole) =>
    staff.filter((s) => s.role === r && s.active).length;

  if (mode === 'admin') {
    return (
      <div className="space-y-6">
        {/* Clean Admin Sub-Navigation */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2 flex flex-wrap items-center gap-1.5">
          {(
            [
              {id: 'etalase', label: 'Sesuaikan Etalase, Tulisan & Foto', icon: Store},
              {id: 'qris_wa', label: 'QRIS Merchant & WhatsApp API', icon: QrCode},
              {id: 'staf', label: `Akun Staf & Direktur (${staff.length})`, icon: Users},
              ...(isOwner
                ? [{id: 'backup', label: 'Cadangan & Pulihkan Data', icon: DatabaseBackup} as const]
                : []),
            ] as const
          ).map((sub) => {
            const active = adminSubTab === sub.id;
            const SubIcon = sub.icon;
            return (
              <button
                key={sub.id}
                type="button"
                onClick={() => setAdminSubTab(sub.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <SubIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{sub.label}</span>
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: KUSTOMISASI ETALASE WARUNG */}
        {adminSubTab === 'etalase' && (
          <StorefrontEditorPanel
            settings={settings}
            currentUserRole={currentUserRole}
            authToken={authToken}
            onRefresh={onRefresh}
            onOpenWarehouseTab={() => onNavigateTab('gudang')}
          />
        )}

        {/* SUB-TAB 2: QRIS MERCHANT & WHATSAPP API */}
        {adminSubTab === 'qris_wa' && (
          <div className="space-y-6">
            <form
              onSubmit={handleSaveQrisSettings}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
            >
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Identitas Merchant QRIS (Simulasi Uji)</span>
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Nama merchant dan NMID dicetak pada QRIS uji coba pelanggan &amp; kasir POS. Mode saat ini adalah simulasi internal — kasir tetap memeriksa dana masuk di mutasi rekening sebelum menyerahkan barang.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="set-qris-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Nama Merchant QRIS {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="set-qris-name"
                    type="text"
                    disabled={!isOwner}
                    value={qrisMerchantName}
                    onChange={(e) => setQrisMerchantName(e.target.value)}
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500 dark:disabled:text-zinc-400"
                  />
                </div>

                <div>
                  <label htmlFor="set-qris-nmid" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    NMID Merchant QRIS {!isOwner && '(Khusus Pemilik)'}
                  </label>
                  <input
                    id="set-qris-nmid"
                    type="text"
                    disabled={!isOwner}
                    value={qrisNmid}
                    onChange={(e) => setQrisNmid(e.target.value)}
                    className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-500 dark:disabled:text-zinc-400"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="min-w-0">
                  {qrisSavedMsg && (
                    <span className="text-xs text-[#14532D] dark:text-emerald-400 font-medium">
                      {qrisSavedMsg}
                    </span>
                  )}
                  {qrisErrorMsg && (
                    <span className="text-xs text-red-700 dark:text-red-400 font-medium">
                      {qrisErrorMsg}
                    </span>
                  )}
                </div>
                {isOwner && (
                  <button
                    type="submit"
                    disabled={savingQris}
                    className="px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {savingQris ? 'Menyimpan...' : 'Simpan Pengaturan QRIS'}
                  </button>
                )}
              </div>
            </form>

            {isOwner && !isFirebaseConfigured ? (
              <form
                onSubmit={(e) => handleSaveWhatsappConfig(e)}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                      <span>Integrasi WhatsApp API Resmi (Kirim Otomatis)</span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Kirim struk belanja POS dan notifikasi status pesanan COD/QRIS otomatis tanpa membuka tautan manual.
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-semibold ${
                      whatsappGatewayStatus?.configured
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                        : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {whatsappGatewayStatus?.configured
                      ? `Aktif (${whatsappGatewayStatus.provider})`
                      : 'Mode Link Manual'}
                  </span>
                </div>

                <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={waEnabled}
                    onChange={(e) => setWaEnabled(e.target.checked)}
                    className="rounded border-zinc-300 dark:border-zinc-700 text-[#14532D]"
                  />
                  <span>Aktifkan kirim pesan WhatsApp otomatis via API server</span>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="wa-provider" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Provider API WhatsApp
                    </label>
                    <select
                      id="wa-provider"
                      value={waProvider}
                      onChange={(e) => setWaProvider(e.target.value as WhatsappProvider)}
                      className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    >
                      <option value="META_CLOUD">WhatsApp Cloud API Resmi (Meta Graph v21.0)</option>
                      <option value="FONNTE">Fonnte Gateway Indonesia</option>
                      <option value="WEBHOOK">Webhook HTTPS Kustom (JSON Bearer)</option>
                    </select>
                  </div>

                  {waProvider === 'META_CLOUD' && (
                    <div>
                      <label htmlFor="wa-phone-id" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Meta Phone Number ID
                      </label>
                      <input
                        id="wa-phone-id"
                        type="text"
                        value={waPhoneNumberId}
                        onChange={(e) => setWaPhoneNumberId(e.target.value)}
                        placeholder="Contoh: 123456789012345"
                        className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                  )}

                  {(waProvider === 'FONNTE' || waProvider === 'WEBHOOK') && (
                    <div>
                      <label htmlFor="wa-api-url" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        {waProvider === 'FONNTE'
                          ? 'Endpoint URL Fonnte (Opsional, default api.fonnte.com/send)'
                          : 'URL Endpoint Webhook HTTPS (Wajib)'}
                      </label>
                      <input
                        id="wa-api-url"
                        type="url"
                        value={waApiUrl}
                        onChange={(e) => setWaApiUrl(e.target.value)}
                        placeholder={
                          waProvider === 'FONNTE'
                            ? 'https://api.fonnte.com/send'
                            : 'https://gateway-anda.example.com/whatsapp/send'
                        }
                        className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                    </div>
                  )}

                  <div className="md:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label htmlFor="wa-token" className="block text-xs text-zinc-600 dark:text-zinc-400">
                        Token API / Secret (disimpan aman di server, tidak dikirim ulang ke browser)
                      </label>
                      {(whatsappGatewayStatus?.hasEnvToken || whatsappGatewayStatus?.hasSavedToken) && (
                        <span className="text-[11px] font-mono text-[#14532D] dark:text-emerald-400">
                          {whatsappGatewayStatus?.hasSavedToken
                            ? `Token tersimpan (${whatsappGatewayStatus.maskedTokenHint || '***'})`
                            : 'Via Environment WHATSAPP_API_TOKEN'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="wa-token"
                        type="password"
                        autoComplete="off"
                        value={waApiTokenInput}
                        onChange={(e) => setWaApiTokenInput(e.target.value)}
                        placeholder={
                          whatsappGatewayStatus?.hasEnvToken || whatsappGatewayStatus?.hasSavedToken
                            ? 'Kosongkan jika tetap memakai token tersimpan, atau tempel token baru...'
                            : 'Tempel Bearer Token / Fonnte API Key...'
                        }
                        className="flex-1 min-w-[220px] px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                      />
                      {whatsappGatewayStatus?.hasSavedToken && (
                        <button
                          type="button"
                          disabled={waSaving}
                          onClick={() => handleSaveWhatsappConfig(undefined, {clearSavedToken: true})}
                          className="px-3 py-2 min-h-[40px] rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-zinc-950 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer whitespace-nowrap"
                        >
                          Hapus Token Tersimpan
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="tel"
                      value={waTestPhone}
                      onChange={(e) => setWaTestPhone(e.target.value)}
                      placeholder="No. WA uji coba (08xx...)"
                      aria-label="Nomor WA uji coba"
                      className="px-3 py-2 min-h-[38px] text-xs font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-48"
                    />
                    <button
                      type="button"
                      disabled={waTesting}
                      onClick={handleTestWhatsappConfig}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                      <span>{waTesting ? 'Menguji...' : 'Kirim Uji Coba'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={waSaving}
                    className="px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {waSaving ? 'Menyimpan...' : 'Simpan Konfigurasi WA'}
                  </button>
                </div>

                {waFeedback && (
                  <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                    {waFeedback}
                  </p>
                )}
                {waError && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                    {waError}
                  </p>
                )}
              </form>
            ) : (
              <div className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 text-xs text-zinc-600 dark:text-zinc-400">
                Pengaturan token WhatsApp API otomatis hanya dapat diubah oleh akun Pemilik.
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: AKUN STAF & DIREKTUR */}
        {adminSubTab === 'staf' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Add staff form */}
            <form
              onSubmit={handleCreateStaff}
              className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4"
            >
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Tambah Akun {isOwner ? 'Direktur & Staf Divisi' : 'Staf Divisi (Bawahan)'}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {isOwner
                    ? 'Pemilik dapat menunjuk Direktur Operasional serta seluruh akun divisi di bawahnya.'
                    : 'Sebagai Direktur Operasional, Anda dapat mengelola akun Kasir, Gudang, Pemasok, Kurir, dan Keuangan.'}
                </p>
              </div>

              <div>
                <label htmlFor="staff-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nama Lengkap Staf
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Contoh: Mas Andi"
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="staff-username" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    {isFirebaseConfigured ? 'Email Google Staf' : 'Username Login'}
                  </label>
                  <input
                    id="staff-username"
                    type={isFirebaseConfigured ? 'email' : 'text'}
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={isFirebaseConfigured ? 'staf@gmail.com' : 'andi.kasir'}
                    className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="staff-role" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Jabatan / Divisi
                  </label>
                  <select
                    id="staff-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as DivisionRole)}
                    className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                  >
                    {isOwner && <option value="DIREKTUR">Direktur Operasional (Level 2)</option>}
                    <option value="KASIR">Divisi Kasir</option>
                    <option value="GUDANG">Divisi Gudang &amp; Stok</option>
                    <option value="PEMASOK">Mitra Pemasok / Supplier</option>
                    <option value="KURIR">Divisi Kurir Antar</option>
                    <option value="KEUANGAN">Divisi Keuangan</option>
                    {isOwner && <option value="PEMILIK">Pemilik / Wakil (Level 1)</option>}
                  </select>
                </div>
              </div>

              {!isFirebaseConfigured && (
                <div>
                  <label htmlFor="staff-passcode" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Kata Sandi (Minimal 6 karakter)
                  </label>
                  <div className="relative">
                    <input
                      id="staff-passcode"
                      type={showNewPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 pr-10 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      aria-label={showNewPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {staffError && (
                <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                  {staffError}
                </p>
              )}
              {staffSuccess && (
                <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                  {staffSuccess}
                </p>
              )}

              <button
                type="submit"
                disabled={savingStaff}
                className="w-full py-2.5 px-4 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {savingStaff ? 'Menyimpan...' : 'Buat Akun Staf'}
              </button>
            </form>

            {/* Staff directory */}
            <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Struktur Akun Pemilik, Direktur &amp; Divisi
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Hierarki wewenang berjenjang: Pemilik → Direktur Operasional → Staf Divisi.
                </p>
              </div>

              {editStaffTarget && (
                <form
                  onSubmit={handleSaveEditStaff}
                  className="p-4 bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Edit Akun: {editStaffTarget.displayName}
                    </p>
                    <button
                      type="button"
                      onClick={() => setEditStaffTarget(null)}
                      className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={editStaffName}
                      onChange={(e) => setEditStaffName(e.target.value)}
                      placeholder="Nama Lengkap"
                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={editStaffUsername}
                      onChange={(e) => setEditStaffUsername(e.target.value)}
                      placeholder="Username"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                    <select
                      value={editStaffRole}
                      onChange={(e) => setEditStaffRole(e.target.value as DivisionRole)}
                      className="px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    >
                      {isOwner && <option value="DIREKTUR">Direktur Operasional</option>}
                      <option value="KASIR">Divisi Kasir</option>
                      <option value="GUDANG">Divisi Gudang &amp; Stok</option>
                      <option value="PEMASOK">Mitra Pemasok</option>
                      <option value="KURIR">Divisi Kurir Antar</option>
                      <option value="KEUANGAN">Divisi Keuangan</option>
                      {isOwner && <option value="PEMILIK">Pemilik / Wakil</option>}
                    </select>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingEditStaff}
                      className="px-3.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
                    >
                      {savingEditStaff ? 'Menyimpan...' : 'Simpan Profil Staf'}
                    </button>
                  </div>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                      <th className="py-3 px-4 font-medium">Nama</th>
                      <th className="py-3 px-4 font-medium">Username</th>
                      <th className="py-3 px-4 font-medium">Jabatan &amp; Level</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {staff.map((member) => {
                      const lockedForDirector =
                        !isOwner && (member.role === 'PEMILIK' || member.role === 'DIREKTUR');
                      return (
                        <tr key={member.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="py-3 px-4 font-medium text-zinc-900 dark:text-zinc-100">{member.displayName}</td>
                          <td className="py-3 px-4 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                            {member.username}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-medium text-zinc-800 dark:text-zinc-200">{ROLE_LABELS[member.role]}</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {ROLE_HIERARCHY_LEVEL[member.role]}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span
                              className={
                                member.active ? 'text-[#14532D] dark:text-emerald-400 font-medium' : 'text-zinc-400 dark:text-zinc-500'
                              }
                            >
                              {member.active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {lockedForDirector ? (
                              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">Otoritas Pemilik</span>
                            ) : resetTargetId === member.id ? (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <input
                                  type="text"
                                  minLength={6}
                                  value={resetPassValue}
                                  onChange={(e) => setResetPassValue(e.target.value)}
                                  placeholder="Sandi baru (min 6)"
                                  className="w-32 px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleResetStaffPasscode(member)}
                                  className="px-2 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTargetId(null);
                                    setResetPassValue('');
                                  }}
                                  className="px-1.5 py-1 text-xs text-zinc-500 dark:text-zinc-400 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditStaffTarget(member);
                                    setEditStaffName(member.displayName);
                                    setEditStaffUsername(member.username);
                                    setEditStaffRole(member.role);
                                    setStaffError('');
                                  }}
                                  title="Edit nama/jabatan staf"
                                  className="p-1 text-zinc-500 dark:text-zinc-400 hover:text-[#14532D] dark:hover:text-emerald-400 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {!isFirebaseConfigured && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetTargetId(member.id);
                                      setResetPassValue('');
                                    }}
                                    className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                                  >
                                    Sandi
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleStaffActive(member)}
                                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                                >
                                  {member.active ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                                {confirmDeleteStaffId === member.id ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteStaff(member.id)}
                                      className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      Yakin Hapus?
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteStaffId(null)}
                                      className="text-[11px] text-zinc-500 dark:text-zinc-400 cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Hapus akun ${member.displayName}`}
                                    onClick={() => setConfirmDeleteStaffId(member.id)}
                                    className="p-1 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bantuan Reset Sandi & OTP Pelanggan */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Bantuan Reset Sandi &amp; OTP Pelanggan ({customers.length})</span>
                  </h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {isOwner
                      ? 'Terbitkan kode OTP 6 digit (berlaku 10 menit) untuk dikirim ke WhatsApp pelanggan, atau reset sandi langsung.'
                      : 'Reset kata sandi pelanggan yang lupa akses. Pembuatan kode OTP 6 digit khusus wewenang Pemilik.'}
                  </p>
                </div>
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Cari nama atau no. HP pelanggan..."
                  className="px-3 py-1.5 min-h-[36px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg w-full sm:w-64"
                />
              </div>

              {(customerActionMsg || customerActionError) && (
                <div className="px-5 pt-3">
                  {customerActionError ? (
                    <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                      {customerActionError}
                    </p>
                  ) : (
                    <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                      {customerActionMsg}
                    </p>
                  )}
                </div>
              )}

              {customerOtpResult && (
                <div className="mx-5 mt-3 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      OTP Pelanggan: {customerOtpResult.customerName} ({customerOtpResult.phone})
                    </p>
                    <p className="text-lg font-mono font-bold tracking-widest text-[#14532D] dark:text-emerald-400 mt-0.5">
                      {customerOtpResult.otpCode}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      {customerOtpResult.waSent
                        ? 'Terkirim otomatis via WhatsApp Gateway.'
                        : 'Kirim kode ini via WhatsApp pelanggan agar dipakai di form Lupa Sandi (1x pakai, 10 menit).'}
                    </p>
                  </div>
                  <a
                    href={`https://wa.me/${
                      customerOtpResult.phone.replace(/\D/g, '').startsWith('0')
                        ? `62${customerOtpResult.phone.replace(/\D/g, '').slice(1)}`
                        : customerOtpResult.phone.replace(/\D/g, '')
                    }?text=${encodeURIComponent(
                      `Halo ${customerOtpResult.customerName}, ini kode OTP 6 digit untuk reset kata sandi akun Toko Dimas Jaya Anda: *${customerOtpResult.otpCode}* (berlaku 10 menit, jangan bagikan ke siapa pun).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kirim OTP via WA</span>
                  </a>
                </div>
              )}

              <div className="overflow-x-auto mt-2">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                      <th className="py-3 px-4 font-medium">Nama Pelanggan</th>
                      <th className="py-3 px-4 font-medium">No. HP / WhatsApp</th>
                      <th className="py-3 px-4 font-medium">Terdaftar</th>
                      <th className="py-3 px-4 font-medium text-right">Bantuan Akses</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
                    {customers.filter((c) => {
                      const q = customerSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
                      );
                    }).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 px-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                          {customers.length === 0
                            ? 'Belum ada akun pelanggan terdaftar.'
                            : 'Tidak ada pelanggan sesuai pencarian.'}
                        </td>
                      </tr>
                    ) : (
                      customers
                        .filter((c) => {
                          const q = customerSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
                          );
                        })
                        .map((cust) => (
                          <tr key={cust.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                            <td className="py-3 px-4">
                              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                {cust.name}
                                {cust.nickname ? (
                                  <span className="ml-1.5 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                                    ({cust.nickname})
                                  </span>
                                ) : null}
                              </p>
                              {(cust.customerType === 'WARUNG_USAHA' || cust.rtRw || cust.landmark) && (
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  {cust.customerType === 'WARUNG_USAHA'
                                    ? cust.businessName
                                      ? `Warung/Usaha: ${cust.businessName}`
                                      : 'Pelanggan Warung/Usaha'
                                    : null}
                                  {cust.customerType === 'WARUNG_USAHA' && (cust.rtRw || cust.landmark)
                                    ? ' · '
                                    : null}
                                  {[cust.rtRw, cust.landmark].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                              <span className="block">{cust.phone}</span>
                              {cust.secondaryPhone && (
                                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Cadangan: {cust.secondaryPhone}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                              {formatShortDate(cust.createdAt)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {customerResetTargetId === cust.id ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <input
                                    type="text"
                                    minLength={6}
                                    value={customerResetPass}
                                    onChange={(e) => setCustomerResetPass(e.target.value)}
                                    placeholder="Sandi baru (min 6)"
                                    className="w-36 px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded"
                                  />
                                  <button
                                    type="button"
                                    disabled={customerActionBusyId === cust.id}
                                    onClick={() => handleResetCustomerPassword(cust)}
                                    className="px-2.5 py-1 rounded bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCustomerResetTargetId(null);
                                      setCustomerResetPass('');
                                    }}
                                    className="px-1.5 py-1 text-xs text-zinc-500 dark:text-zinc-400 cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-2">
                                  {isFirebaseConfigured ? (
                                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                      Login Google
                                    </span>
                                  ) : (
                                    <>
                                      {isOwner && (
                                        <button
                                          type="button"
                                          disabled={customerActionBusyId === cust.id}
                                          onClick={() => handleIssueCustomerOtp(cust)}
                                          className="px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 cursor-pointer whitespace-nowrap"
                                        >
                                          Buat OTP 6 Digit
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCustomerResetTargetId(cust.id);
                                          setCustomerResetPass('');
                                          setCustomerActionError('');
                                        }}
                                        className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                                      >
                                        Reset Sandi
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 4: CADANGAN & PULIHKAN DATABASE PENUH (PEMILIK) */}
        {adminSubTab === 'backup' && isOwner && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <DatabaseBackup className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Unduh Cadangan Penuh Database (.json)</span>
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl leading-relaxed">
                    Simpan seluruh data barang, modal, transaksi, buku kas, kasbon warga, suplai pemasok, akun pelanggan, dan pengaturan toko ke perangkat Anda. Token rahasia WhatsApp Gateway tetap disembunyikan demi keamanan.
                  </p>
                </div>
                <span className="text-xs font-medium px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                  {settings.lastBackupAt
                    ? `Cadangan terakhir: ${formatShortDate(settings.lastBackupAt)}`
                    : 'Belum pernah dicadangkan'}
                </span>
              </div>

              {(backupMsg || backupError) && (
                <p
                  className={`text-xs rounded-lg p-3 border ${
                    backupError
                      ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                  }`}
                >
                  {backupError || backupMsg}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={handleDownloadFullBackup}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{backupBusy ? 'Menyiapkan Cadangan...' : 'Unduh Cadangan Penuh (.json)'}</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-900/70 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>Pulihkan Data dari File Cadangan (.json)</span>
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Gunakan fitur ini bila pindah perangkat atau mengembalikan data setelah kesalahan fatal. Data saat ini akan diganti dengan isi file cadangan yang Anda pilih.
                </p>
              </div>

              {isFirebaseConfigured ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3.5 py-2.5">
                  Pemulihan (restore) otomatis dari file JSON hanya tersedia di server backend lokal. Pada mode Firebase Cloud, gunakan tombol Unduh Cadangan JSON di atas untuk arsip berkala.
                </p>
              ) : (
                <div>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
                    <Upload className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Pilih File Cadangan (.json)</span>
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={handleSelectRestoreFile}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}

              {restorePreview && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Pratinjau File: {restorePreview.fileName}
                    </p>
                    {restorePreview.exportedAt && (
                      <span className="text-zinc-600 dark:text-zinc-400">
                        Diekspor: {formatShortDate(restorePreview.exportedAt)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-price">
                    <div className="rounded bg-white dark:bg-zinc-900 p-2 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500 block">Produk</span>
                      <strong className="text-zinc-900 dark:text-zinc-100">{restorePreview.counts.products}</strong>
                    </div>
                    <div className="rounded bg-white dark:bg-zinc-900 p-2 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500 block">Transaksi</span>
                      <strong className="text-zinc-900 dark:text-zinc-100">{restorePreview.counts.orders}</strong>
                    </div>
                    <div className="rounded bg-white dark:bg-zinc-900 p-2 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500 block">Buku Kas</span>
                      <strong className="text-zinc-900 dark:text-zinc-100">{restorePreview.counts.ledger}</strong>
                    </div>
                    <div className="rounded bg-white dark:bg-zinc-900 p-2 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500 block">Kasbon</span>
                      <strong className="text-zinc-900 dark:text-zinc-100">{restorePreview.counts.kasbon}</strong>
                    </div>
                    <div className="rounded bg-white dark:bg-zinc-900 p-2 border border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500 block">Akun Staf</span>
                      <strong className="text-zinc-900 dark:text-zinc-100">{restorePreview.counts.staff}</strong>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-zinc-800 dark:text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restoreConfirmed}
                      onChange={(e) => setRestoreConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-zinc-400 text-[#14532D]"
                    />
                    <span>Saya paham data toko saat ini akan diganti dengan isi file cadangan di atas.</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!restoreConfirmed || restoreBusy}
                      onClick={handleConfirmRestore}
                      className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {restoreBusy ? 'Memulihkan...' : 'Pulihkan Database Sekarang'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRestorePreview(null);
                        setRestoreConfirmed(false);
                      }}
                      className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const maxTrendValue = Math.max(
    1,
    ...analytics.trendDays.map((d) => d.total)
  );
  const periodLabels: {id: OverviewPeriod; label: string}[] = [
    {id: 'today', label: 'Hari Ini'},
    {id: '7d', label: '7 Hari'},
    {id: '30d', label: '30 Hari'},
    {id: 'all', label: 'Semua'},
  ];

  return (
    <div className="space-y-8">
      {/* Print header */}
      <div className="hidden print:block border-b border-zinc-300 pb-3">
        <p className="text-lg font-bold text-zinc-900">
          Laporan Kinerja &amp; Penjualan — {settings.name}
        </p>
        <p className="text-xs text-zinc-600">
          Periode: {periodLabels.find((p) => p.id === period)?.label} · Dicetak{' '}
          {new Date().toLocaleDateString('id-ID')}
        </p>
      </div>

      {/* Period Filter & Report Export Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1">Periode Ringkasan:</span>
          {periodLabels.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                period === p.id
                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                  : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportReportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
            <span>Unduh Laporan (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-300" aria-hidden="true" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* Ringkasan Harian Pemilik (5 Pertanyaan Utama) */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Ringkasan Harian Pemilik (5 Pantauan Utama Hari Ini)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Kondisi uang laci &amp; rekening, estimasi untung hari ini, antrean tugas, piutang kasbon, dan barang prioritas.
            </p>
          </div>
          {(overview.unsettledCodCount ?? unsettledCodOrders.length) > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('keuangan')}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer whitespace-nowrap print:hidden"
            >
              Terima Setoran COD Kurir ({overview.unsettledCodCount ?? unsettledCodOrders.length}) →
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5 space-y-1">
            <p className="font-medium text-zinc-500 dark:text-zinc-400">1. Uang Laci &amp; Rekening Hari Ini</p>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
              {formatRupiah((overview.todayCashSales ?? 0) + (overview.todayQrisSales ?? 0))}
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-price">
              Tunai {formatRupiah(overview.todayCashSales ?? 0)} · Non-Tunai {formatRupiah(overview.todayQrisSales ?? 0)}
            </p>
            {(overview.unsettledCodAmount ?? 0) > 0 && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 tabular-price">
                + {formatRupiah(overview.unsettledCodAmount ?? 0)} COD belum disetor kurir
              </p>
            )}
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5 space-y-1">
            <p className="font-medium text-zinc-500 dark:text-zinc-400">2. Estimasi Untung Hari Ini</p>
            <p className="text-base font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
              {formatRupiah(overview.todayEstimatedProfit ?? 0)}
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-price">
              Laba bersih periode: {formatRupiah(analytics.netProfit)}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5 space-y-1.5">
            <p className="font-medium text-zinc-500 dark:text-zinc-400">3. Perlu Ditindak Sekarang</p>
            <div className="flex flex-wrap gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => onNavigateTab('kasir')}
                className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:border-[#14532D] cursor-pointer tabular-price"
              >
                {overview.pendingOrdersCount} Order Antri
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('gudang')}
                className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:border-amber-500 cursor-pointer tabular-price"
              >
                {overview.lowStockCount} Stok Tipis
              </button>
              {(overview.negativeMarginCount ?? negativeMarginVariants.length) > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('gudang')}
                  className="px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-[11px] font-semibold text-red-700 dark:text-red-300 cursor-pointer tabular-price"
                >
                  {overview.negativeMarginCount ?? negativeMarginVariants.length} Margin ≤ 0
                </button>
              )}
              {(overview.pendingComplaintsCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('komplain')}
                  className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer tabular-price"
                >
                  {overview.pendingComplaintsCount} Komplain
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('keuangan')}
            className="text-left rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5 space-y-1 hover:border-amber-400 cursor-pointer"
          >
            <p className="font-medium text-zinc-500 dark:text-zinc-400">4. Piutang Kasbon Warga</p>
            <p className="text-base font-bold text-amber-700 dark:text-amber-400 tabular-price">
              {formatRupiah(overview.totalKasbonOutstanding)}
            </p>
            <p className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
              {ownerInsights.overdueKasbonCount > 0 ? (
                <span className="text-red-700 dark:text-red-400 font-semibold">
                  {ownerInsights.overdueKasbonCount} jatuh tempo/terlambat · Tagih →
                </span>
              ) : (
                'Kelola & tagih di Keuangan →'
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('gudang')}
            className="text-left rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/50 p-3.5 space-y-1 hover:border-red-400 cursor-pointer"
          >
            <p className="font-medium text-zinc-500 dark:text-zinc-400">5. Barang Prioritas / Exp</p>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
              {expiringVariants.length} Mendekati Exp · {lowStockVariants.filter((v) => v.isOut).length} Habis
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
              {expiringVariants[0]
                ? `Prioritas: ${expiringVariants[0].productName}`
                : lowStockVariants[0]
                  ? `Restok: ${lowStockVariants[0].productName}`
                  : 'Semua stok dan tanggal aman'}
            </p>
          </button>
        </div>

        {isOwner && (ownerInsights.backupStaleDays === null || ownerInsights.backupStaleDays >= 7) && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
            <p className="text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {ownerInsights.backupStaleDays === null
                  ? 'Toko belum memiliki salinan cadangan penuh. Unduh cadangan rutin agar data aman.'
                  : `Cadangan penuh terakhir ${ownerInsights.backupStaleDays} hari lalu. Simpan salinan terbaru hari ini.`}
              </span>
            </p>
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleDownloadFullBackup}
              className="px-3 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              {backupBusy ? 'Mengunduh...' : 'Unduh Cadangan (.json)'}
            </button>
          </div>
        )}
      </div>

      {/* Antrean Persetujuan Pemilik (Aksi Sensitif Divisi) */}
      {approvalRequests.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden print:hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>
                  Antrean Persetujuan Pemilik ({approvalRequests.filter((a) => a.status === 'MENUNGGU').length} Menunggu)
                </span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Hapus catatan kas, batal transaksi lunas/kasbon, atau koreksi stok besar memerlukan izin pimpinan.
              </p>
            </div>
          </div>

          {(approvalFeedback || approvalError) && (
            <div className="px-5 pt-3">
              <p
                className={`text-xs rounded-lg p-2.5 border ${
                  approvalError
                    ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-[#14532D] dark:text-emerald-300'
                }`}
              >
                {approvalError || approvalFeedback}
              </p>
            </div>
          )}

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {approvalRequests.slice(0, 8).map((apr) => (
              <div
                key={apr.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        apr.status === 'MENUNGGU'
                          ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                          : apr.status === 'DISETUJUI'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-[#14532D] dark:text-emerald-300'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {apr.status}
                    </span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {APPROVAL_ACTION_LABELS[apr.actionType] || apr.actionType}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400">· {apr.targetLabel}</span>
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-300">
                    Pemohon: <strong>{apr.requestedByName}</strong> ({apr.requestedByRole}) — {apr.reason}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatShortDate(apr.createdAt)}
                    {apr.reviewedByName ? ` · Diproses oleh ${apr.reviewedByName}` : ''}
                  </p>
                </div>

                {apr.status === 'MENUNGGU' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={approvalBusyId === apr.id}
                      onClick={() => handleProcessApproval(apr.id, 'APPROVE')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 hover:bg-[#166534] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Setujui</span>
                    </button>
                    <button
                      type="button"
                      disabled={approvalBusyId === apr.id}
                      onClick={() => handleProcessApproval(apr.id, 'REJECT')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tolak</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Paket Pelaksanaan v1.2 (Rencana, Tutup Kas Harian, Log Uji Coba 14 Hari) */}
      <ExecutionV12Panel
        role={currentUserRole}
        actorName={currentUserName}
        settings={settings}
        orders={orders}
        shifts={shifts}
        approvalRequests={approvalRequests}
        trialRecords={trialRecords}
        authToken={authToken}
        onRefresh={onRefresh}
        defaultExpanded={false}
        initialSubTab="plan"
      />

      {/* Ringkasan Tutup Hari Otomatis & Pemantau Omzet Pajak */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Ringkasan Tutup Hari &amp; Rekonsiliasi Otomatis
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Cocokkan laci fisik shift, penjualan sistem, non-tunai rekening, dan setoran kurir hari ini.
              </p>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-1 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
              {ownerInsights.todayShiftsCount} Shift Hari Ini
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs tabular-price">
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
              <p className="text-zinc-500 dark:text-zinc-400">Modal &amp; Laci Shift</p>
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {formatRupiah(ownerInsights.shiftExpectedTotal)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Modal awal: {formatRupiah(ownerInsights.shiftOpeningTotal)}
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
              <p className="text-zinc-500 dark:text-zinc-400">Rekening / QRIS Hari Ini</p>
              <p className="text-sm font-bold text-[#14532D] dark:text-emerald-400 mt-0.5">
                {formatRupiah(overview.todayQrisSales ?? 0)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Kasbon baru: {formatRupiah(overview.todayKasbonSales ?? 0)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
              <p className="text-zinc-500 dark:text-zinc-400">Selisih Laci &amp; COD Kurir</p>
              <p
                className={`text-sm font-bold mt-0.5 ${
                  ownerInsights.shiftDiscrepancyTotal === 0 && (overview.unsettledCodAmount ?? 0) === 0
                    ? 'text-[#14532D] dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {ownerInsights.shiftDiscrepancyTotal === 0
                  ? 'Laci Pas'
                  : `Selisih ${formatRupiah(ownerInsights.shiftDiscrepancyTotal)}`}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                COD di kurir: {formatRupiah(overview.unsettledCodAmount ?? 0)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 tabular-price">
            <span>
              Arus Buku Kas Hari Ini: Masuk{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {formatRupiah(ownerInsights.todayLedgerCashIn)}
              </strong>{' '}
              · Keluar{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {formatRupiah(ownerInsights.todayLedgerCashOut)}
              </strong>
            </span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              Selisih Harian: {formatRupiah(ownerInsights.todayLedgerCashIn - ownerInsights.todayLedgerCashOut)}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Pemantau Omzet &amp; Ambang Pajak ({ownerInsights.currentYear})
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Status toko: <strong>{settings.isPkp ? 'PKP (Kena PPN)' : 'Non-PKP / UMKM'}</strong>
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
              {formatRupiah(ownerInsights.yearRevenue)}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between text-zinc-600 dark:text-zinc-400 mb-1 tabular-price">
                <span>Batas Bebas PPh UMKM OP (Rp 500 Juta)</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {Math.min(100, Math.round((ownerInsights.yearRevenue / 500_000_000) * 1000) / 10)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    ownerInsights.yearRevenue >= 500_000_000 ? 'bg-amber-600' : 'bg-[#14532D] dark:bg-emerald-500'
                  }`}
                  style={{width: `${Math.min(100, (ownerInsights.yearRevenue / 500_000_000) * 100)}%`}}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-zinc-600 dark:text-zinc-400 mb-1 tabular-price">
                <span>Ambang Wajib PKP / PPN (Rp 4,8 Miliar)</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {Math.min(100, Math.round((ownerInsights.yearRevenue / 4_800_000_000) * 1000) / 10)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    ownerInsights.yearRevenue >= 4_800_000_000 ? 'bg-red-600' : 'bg-zinc-500 dark:bg-zinc-400'
                  }`}
                  style={{width: `${Math.min(100, (ownerInsights.yearRevenue / 4_800_000_000) * 100)}%`}}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Financial & operational KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Kas Masuk (Buku Kas)</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {formatRupiah(analytics.rev)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price mt-1">
            Omzet penjualan: {formatRupiah(analytics.grossSalesRevenue)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Pengeluaran</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {formatRupiah(analytics.exp)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Saldo Kas Bersih</p>
          <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {formatRupiah(analytics.net)}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Estimasi Laba Kotor</p>
          <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {formatRupiah(analytics.profit)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price mt-1">
            Margin kotor {analytics.grossMarginPct}%
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Piutang Kasbon Aktif</p>
          <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-price mt-1">
            {formatRupiah(overview.totalKasbonOutstanding)}
          </p>
        </div>
      </div>

      {/* Estimasi Laba Bersih & Analisis Profit Akun */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Users className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Profit Akun, Margin &amp; Laba Bersih Usaha
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Rincian profit bersih setelah beban operasional serta kontribusi omzet &amp; profit per akun staf, kurir, dan pelanggan.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter rincian profit akun"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 print:hidden"
          >
            {(
              [
                {id: 'STAFF', label: 'Akun Staf & Kasir'},
                {id: 'COURIER', label: 'Akun Kurir Antar'},
                {id: 'CUSTOMER', label: 'Top Akun Pelanggan'},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={profitAccountTab === tab.id}
                onClick={() => setProfitAccountTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  profitAccountTab === tab.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Margin & Net Profit Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-100 dark:divide-zinc-800 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/30">
          <div className="p-4">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Laba Bersih Estimasi</p>
            <p
              className={`text-base font-bold tabular-price mt-0.5 ${
                analytics.netProfit >= 0
                  ? 'text-[#14532D] dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatRupiah(analytics.netProfit)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Beban Operasional / Non-Kulakan</p>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5">
              {formatRupiah(analytics.nonPurchaseExpense)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Rasio Margin Kotor</p>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5">
              {analytics.grossMarginPct}%
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Rasio Margin Bersih</p>
            <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5">
              {analytics.netMarginPct}%
            </p>
          </div>
        </div>

        {/* Tabular Breakdown per Account */}
        <div className="overflow-x-auto">
          {profitAccountTab === 'STAFF' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Nama Akun &amp; Divisi</th>
                  <th className="py-2.5 px-4 font-medium text-right">Order (Selesai)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Omzet</th>
                  <th className="py-2.5 px-4 font-medium text-right">Modal (HPP)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Diskon</th>
                  <th className="py-2.5 px-4 font-medium text-right">Estimasi Profit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {analytics.staffProfitRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 px-4 text-center text-zinc-500 dark:text-zinc-400">
                      Belum ada transaksi akun staf pada periode ini.
                    </td>
                  </tr>
                ) : (
                  analytics.staffProfitRows.map((row) => (
                    <tr key={row.name} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{row.name}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{row.roleLabel}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                        {row.ordersCount} ({row.completedCount})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(row.omzet)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-600 dark:text-zinc-400">
                        {formatRupiah(row.hpp)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-amber-700 dark:text-amber-400">
                        {row.discounts > 0 ? `-${formatRupiah(row.discounts)}` : 'Rp 0'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-price text-[#14532D] dark:text-emerald-400">
                        {formatRupiah(row.grossProfit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                        {row.marginPct}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {profitAccountTab === 'COURIER' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Akun Kurir</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sedang Diantar</th>
                  <th className="py-2.5 px-4 font-medium text-right">Pengantaran Selesai</th>
                  <th className="py-2.5 px-4 font-medium text-right">Setoran COD Tunai</th>
                  <th className="py-2.5 px-4 font-medium text-right">Pengantaran Non-Tunai</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Nilai Antar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {analytics.courierStatsRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-zinc-500 dark:text-zinc-400">
                      Belum ada pengantaran kurir tercatat pada periode ini.
                    </td>
                  </tr>
                ) : (
                  analytics.courierStatsRows.map((row) => (
                    <tr key={row.name} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                        {row.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-amber-700 dark:text-amber-400">
                        {row.activeCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                        {row.completedCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-price text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(row.codCashCollected)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                        {formatRupiah(row.qrisDeliveredValue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-price text-[#14532D] dark:text-emerald-400">
                        {formatRupiah(row.totalDelivered)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {profitAccountTab === 'CUSTOMER' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Pelanggan &amp; Kontak</th>
                  <th className="py-2.5 px-4 font-medium">Jenis Akun</th>
                  <th className="py-2.5 px-4 font-medium text-right">Transaksi</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Belanja</th>
                  <th className="py-2.5 px-4 font-medium text-right">Kontribusi Profit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Terakhir Belanja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {analytics.customerProfitRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-zinc-500 dark:text-zinc-400">
                      Belum ada data transaksi pelanggan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  analytics.customerProfitRows.map((row) => (
                    <tr key={row.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {row.customerName}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                          {row.phone}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 text-zinc-600 dark:text-zinc-300">
                        {row.isMember ? 'Akun Terdaftar' : 'Tamu / Kasir'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                        {row.ordersCount}x
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-price text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(row.totalSpend)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-price text-[#14532D] dark:text-emerald-400">
                        {formatRupiah(row.profitContribution)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {formatShortDate(row.lastOrderAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Sumber Transaksi & Ringkasan Metode Pembayaran */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Sumber Order (Aktif / Selesai)</p>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            POS {analytics.posCount} · Online {analytics.onlineCount}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Omzet Tunai</p>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {formatRupiah(analytics.tunaiTotal)}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Omzet QRIS / Transfer / E-Wallet</p>
          <p className="text-sm font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {formatRupiah(analytics.qrisTotal)}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Omzet Bon / Kasbon</p>
          <p className="text-sm font-bold text-amber-700 dark:text-amber-400 tabular-price mt-1">
            {formatRupiah(analytics.kasbonTotal)}
          </p>
        </div>
      </div>

      {/* Daily Sales SVG Trend & Top 5 Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Grafik Tren Penjualan Harian ({analytics.trendDays.length} Hari Terakhir)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Akumulasi omzet transaksi masuk toko &amp; pesanan online yang tidak dibatalkan.
              </p>
            </div>
          </div>

          <div className="pt-2">
            <svg
              viewBox={`0 0 ${analytics.trendDays.length * 48} 148`}
              className="w-full h-40 overflow-visible"
              role="img"
              aria-label="Grafik batang penjualan harian"
            >
              <line
                x1="0"
                y1="116"
                x2={analytics.trendDays.length * 48}
                y2="116"
                className="stroke-zinc-200 dark:stroke-zinc-800"
                strokeWidth="1"
              />
              <line
                x1="0"
                y1="62"
                x2={analytics.trendDays.length * 48}
                y2="62"
                className="stroke-zinc-100 dark:stroke-zinc-800/70"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {analytics.trendDays.map((d, idx) => {
                const barWidth = 22;
                const x = idx * 48 + 13;
                const barHeight =
                  d.total > 0 ? Math.max(6, Math.round((d.total / maxTrendValue) * 92)) : 3;
                const y = 116 - barHeight;
                return (
                  <g key={d.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx="4"
                      className={
                        d.total > 0
                          ? 'fill-[#14532D] dark:fill-emerald-500'
                          : 'fill-zinc-200 dark:fill-zinc-800'
                      }
                    />
                    {d.total > 0 && (
                      <text
                        x={x + barWidth / 2}
                        y={y - 5}
                        textAnchor="middle"
                        fontSize="9"
                        className="fill-zinc-900 dark:fill-zinc-100"
                        fontWeight="600"
                      >
                        {Math.round(d.total / 1000)}rb
                      </text>
                    )}
                    <text
                      x={x + barWidth / 2}
                      y="133"
                      textAnchor="middle"
                      fontSize="9"
                      className="fill-zinc-500 dark:fill-zinc-400"
                    >
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">5 Produk Terlaris</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Berdasarkan jumlah terjual pada periode terpilih.</p>
          </div>
          {analytics.topProducts.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Belum ada data penjualan produk pada periode ini.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {analytics.topProducts.map((tp, idx) => (
                <div key={tp.name} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {idx + 1}. {tp.name}
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400 tabular-price">
                      {tp.isWeighed && tp.grams > 0
                        ? `Terjual ${formatGramsSummary(tp.grams).compactWeightLabel} (${tp.qty} porsi)`
                        : `Terjual ${tp.qty} unit`}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#14532D] dark:text-emerald-400 tabular-price shrink-0">
                    {formatRupiah(tp.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Category Breakdown: Sales & Stock per Kategori Minimarket */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Ringkasan Penjualan &amp; Stok per Kategori Minimarket
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sebaran stok aktif, nilai etalase, dan perputaran penjualan di{' '}
              {STORE_CATEGORIES.length - 1} kategori Toko Dimas Jaya.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('gudang')}
            className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer print:hidden"
          >
            Kelola Stok Kategori →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 px-4 font-medium">Kategori</th>
                <th className="py-2.5 px-4 font-medium text-right">Produk</th>
                <th className="py-2.5 px-4 font-medium text-right">Stok Tersedia</th>
                <th className="py-2.5 px-4 font-medium text-right">Nilai Jual Stok</th>
                <th className="py-2.5 px-4 font-medium text-right">Terjual (Periode)</th>
                <th className="py-2.5 px-4 font-medium text-right">Omzet Kategori</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {analytics.categorySummary.map((row) => {
                const stockLabel = [
                  row.stockUnits > 0 ? `${row.stockUnits.toLocaleString('id-ID')} unit` : '',
                  row.stockGrams > 0 ? formatGramsSummary(row.stockGrams).compactWeightLabel : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || '0 unit';
                const soldLabel = [
                  row.soldUnits > 0 ? `${row.soldUnits} unit` : '',
                  row.soldGrams > 0 ? formatGramsSummary(row.soldGrams).compactWeightLabel : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || '0';
                return (
                <tr key={row.category} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                    {row.category}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-600 dark:text-zinc-400">
                    {row.productCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {stockLabel}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                    {formatRupiah(row.stockRetailValue)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                    {soldLabel}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-price text-[#14532D] dark:text-emerald-400">
                    {formatRupiah(row.soldRevenue)}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Org Structure Hierarchy Summary */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Struktur Komando &amp; Divisi Toko Dimas Jaya
            </h3>
          </div>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price">
            {staff.filter((s) => s.active).length} Petugas Aktif
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          {(
            [
              'PEMILIK',
              'DIREKTUR',
              'KEUANGAN',
              'KASIR',
              'GUDANG',
              'KURIR',
              'PEMASOK',
            ] as DivisionRole[]
          ).map((r) => (
            <div key={r} className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 p-3">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{ROLE_LABELS[r]}</p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                {ROLE_HIERARCHY_LEVEL[r]}
              </p>
              <p className="text-xs font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1.5">
                {roleCount(r)} Akun
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Division operational queues */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 print:hidden">
        <button
          type="button"
          onClick={() => onNavigateTab('kasir')}
          className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Divisi Kasir &amp; Pesanan</p>
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {overview.pendingOrdersCount} Pesanan Aktif
          </p>
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 mt-2">Buka Meja Kasir →</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('kurir')}
          className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Divisi Kurir Antar</p>
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {overview.activeDeliveriesCount} Sedang Diantar
          </p>
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 mt-2">Pantau Peta Kurir →</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('gudang')}
          className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Divisi Gudang &amp; Stok</p>
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {overview.lowStockCount} Stok Menipis
          </p>
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 mt-2">Cek Stok Gudang →</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('pemasok')}
          className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Mitra Pemasok</p>
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {overview.pendingSupplierDeliveriesCount ?? 0} Kiriman Masuk
          </p>
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 mt-2">Cek Suplai →</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('komplain')}
          className="text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
        >
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Komplain &amp; Retur</p>
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {overview.pendingComplaintsCount ?? 0} Perlu Tindakan
          </p>
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-400 mt-2">Kelola Retur →</p>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent orders */}
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Transaksi &amp; Pesanan Terbaru</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('kasir')}
              className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer print:hidden"
            >
              Lihat Semua
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Kode</th>
                  <th className="py-2.5 px-4 font-medium">Pelanggan</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {analytics.filteredOrders.slice(0, 6).map((ord) => (
                  <tr key={ord.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs text-zinc-700 dark:text-zinc-300 tabular-price">
                      {ord.orderNumber}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 text-xs">{ord.customerName}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">{formatShortDate(ord.createdAt)}</p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-zinc-700 dark:text-zinc-300">
                      {ORDER_STATUS_LABELS[ord.status]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-zinc-900 dark:text-zinc-100 tabular-price text-xs">
                      {formatRupiah(ord.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low stock watchlist */}
        <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Peringatan Stok Gudang
              </h3>
              {lowStockVariants.length > 0 && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                  {lowStockVariants.filter((i) => i.isOut).length} habis ·{' '}
                  {lowStockVariants.filter((i) => !i.isOut).length} menipis
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('gudang')}
              className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer print:hidden"
            >
              Restok di Gudang →
            </button>
          </div>

          {lowStockVariants.length === 0 ? (
            <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Semua stok barang berada di atas batas minimum aman.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {lowStockVariants.slice(0, 6).map((item) => (
                <div
                  key={`${item.productId}-${item.variantId}`}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          item.isOut
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {item.isOut ? 'HABIS' : 'MENIPIS'}
                      </span>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.productName}
                      </p>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {item.variantLabel}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold tabular-price shrink-0 ${
                      item.isOut
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    Sisa {item.stock} / min {item.minStock}
                  </span>
                </div>
              ))}
              {lowStockVariants.length > 6 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('gudang')}
                  className="w-full px-5 py-2.5 text-center text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer print:hidden"
                >
                  Lihat {lowStockVariants.length - 6} varian stok kritis lainnya
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Expiring Fresh Goods Watchlist */}
      {expiringVariants.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-900/70 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-red-100 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/25 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-red-900 dark:text-red-200">
                Pantauan Barang Segar &amp; Mendekati Kedaluwarsa (≤ 30 Hari)
              </h3>
              <p className="text-[11px] text-red-700 dark:text-red-300 tabular-price">
                {expiringVariants.length} varian perlu diprioritaskan penjualannya (Sayur, Lauk, Roti, Susu/Obat).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('gudang')}
              className="text-xs font-semibold text-red-800 dark:text-red-300 hover:underline cursor-pointer print:hidden whitespace-nowrap"
            >
              Cek di Gudang →
            </button>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {expiringVariants.slice(0, 6).map((item) => (
              <div
                key={`exp-${item.productId}-${item.variantId}`}
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {item.productName}{' '}
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                      ({item.variantLabel} · {item.category})
                    </span>
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
                    Stok tersisa: {item.stock} unit · Exp: {item.expiryDate}
                  </p>
                </div>
                <span
                  className={`font-mono font-semibold tabular-price shrink-0 ${
                    item.daysLeft <= 5
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.daysLeft <= 0 ? 'Lewat Exp' : `${item.daysLeft} hari lagi`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rekomendasi Restok Cerdas & Laporan Susut / Rusak per Kategori */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Rekomendasi Kulakan / Restok (Data Penjualan 30 Hari)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Saran jumlah belanja agar stok aman minimal 7 hari ke depan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('pemasok')}
              className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer print:hidden whitespace-nowrap"
            >
              Pesan Suplai →
            </button>
          </div>
          {ownerInsights.restockRecommendations.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Stok seluruh barang saat ini cukup untuk kebutuhan penjualan 7 hari ke depan.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {ownerInsights.restockRecommendations.map((rec) => (
                <div
                  key={`${rec.productId}-${rec.variantLabel}`}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {rec.productName}{' '}
                      <span className="font-normal text-zinc-500">({rec.variantLabel})</span>
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400 tabular-price">
                      Sisa {rec.currentStock} {rec.isWeighed ? 'kg' : 'unit'} · Terjual 30h:{' '}
                      {rec.sold30} {rec.isWeighed ? 'kg' : 'unit'}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-price">
                    <p className="font-bold text-[#14532D] dark:text-emerald-400">
                      Saran +{rec.suggestedBuy} {rec.isWeighed ? 'kg' : 'unit'}
                    </p>
                    {rec.estimatedCost > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        Est. modal {formatRupiah(rec.estimatedCost)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Laporan Susut &amp; Rusak per Kategori
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price">
                Total estimasi rugi susut/kedaluwarsa: {formatRupiah(ownerInsights.totalShrinkageLossRp)}
              </p>
            </div>
            {ownerInsights.shrinkageRows.length > 0 && (
              <button
                type="button"
                onClick={handleExportShrinkageCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer print:hidden"
              >
                <Download className="w-3 h-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>CSV Susut</span>
              </button>
            )}
          </div>
          {ownerInsights.shrinkageRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Belum ada catatan barang rusak, kedaluwarsa, atau selisih opname minus.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 px-4 font-medium">Kategori</th>
                    <th className="py-2.5 px-4 font-medium text-right">Rusak</th>
                    <th className="py-2.5 px-4 font-medium text-right">Opname (-)</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Rugi Modal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 tabular-price">
                  {ownerInsights.shrinkageRows.map((row) => (
                    <tr key={row.category} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-zinc-700 dark:text-zinc-300">
                        {row.damagedUnits}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-zinc-700 dark:text-zinc-300">
                        {row.opnameLossUnits}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-red-700 dark:text-red-400">
                        {formatRupiah(row.estimatedLossRp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Cashier Shifts & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Shift Laci Kasir Terbaru</h3>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-price">
              {overview.openShiftsCount ?? 0} Aktif
            </span>
          </div>
          {shifts.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Belum ada shift kasir tercatat. Kasir dapat membuka laci di menu Kasir &amp; POS.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {shifts.slice(0, 5).map((sh) => (
                <div key={sh.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {sh.cashierName}{' '}
                      <span
                        className={
                          sh.status === 'TERBUKA' ? 'text-[#14532D] dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'
                        }
                      >
                        ({sh.status === 'TERBUKA' ? 'Aktif' : 'Tutup'})
                      </span>
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">{formatShortDate(sh.openedAt)}</p>
                  </div>
                  <div className="text-right tabular-price">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Tunai {formatRupiah(sh.expectedCash)}
                    </p>
                    <p className="text-zinc-500 dark:text-zinc-400">Non-Tunai {formatRupiah(sh.qrisSalesTotal)}</p>
                    {sh.status === 'DITUTUP' && sh.discrepancy !== undefined && (
                      <p
                        className={`text-[11px] font-semibold mt-0.5 ${
                          sh.discrepancy === 0
                            ? 'text-[#14532D] dark:text-emerald-400'
                            : sh.discrepancy > 0
                              ? 'text-zinc-700 dark:text-zinc-300'
                              : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        Selisih laci:{' '}
                        {sh.discrepancy === 0
                          ? 'Pas (Rp 0)'
                          : `${sh.discrepancy > 0 ? '+' : '-'}${formatRupiah(Math.abs(sh.discrepancy))}`}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Log Audit Aktivitas Penting
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                Menampilkan {showAllAudit ? filteredAuditLogs.length : Math.min(10, filteredAuditLogs.length)}{' '}
                dari {filteredAuditLogs.length} catatan
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Cari petugas / aksi..."
                aria-label="Cari log audit"
                className="px-2.5 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-36"
              />
              <select
                aria-label="Filter peran audit"
                value={auditRoleFilter}
                onChange={(e) => setAuditRoleFilter(e.target.value as 'ALL' | DivisionRole)}
                className="px-2 py-1 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="ALL">Semua Peran</option>
                <option value="PEMILIK">Pemilik</option>
                <option value="DIREKTUR">Direktur</option>
                <option value="KEUANGAN">Keuangan</option>
                <option value="KASIR">Kasir</option>
                <option value="GUDANG">Gudang</option>
                <option value="KURIR">Kurir</option>
                <option value="PEMASOK">Pemasok</option>
              </select>
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Download className="w-3 h-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>
          {filteredAuditLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Tidak ada catatan audit pada filter ini.
            </div>
          ) : (
            <>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs max-h-96 overflow-y-auto">
                {(showAllAudit ? filteredAuditLogs : filteredAuditLogs.slice(0, 10)).map((log) => (
                  <div key={log.id} className="px-5 py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-zinc-900 dark:text-zinc-100">
                        <span className="font-semibold">{log.actorName}</span>{' '}
                        <span className="text-zinc-500 dark:text-zinc-400">({log.actorRole})</span> ·{' '}
                        <span className="font-mono text-[#14532D] dark:text-emerald-400">{log.action}</span>
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                        {log.target} — {log.detail}
                      </p>
                    </div>
                    <span className="text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0">
                      {formatShortDate(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
              {filteredAuditLogs.length > 10 && (
                <div className="px-5 py-2.5 border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-center print:hidden">
                  <button
                    type="button"
                    onClick={() => setShowAllAudit((v) => !v)}
                    className="text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {showAllAudit
                      ? 'Ringkas (10 Teratas)'
                      : `Tampilkan Semua (${filteredAuditLogs.length})`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
