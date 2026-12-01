import {
  Camera,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  MessageCircle,
  Navigation,
  Plus,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import {useEffect, useMemo, useState, type ChangeEvent, type FormEvent} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {compressImageFileToDataUrl} from '../../lib/imageHelpers';
import {
  DEFAULT_STORE_GALLERY,
  DEFAULT_STORE_HERO_IMAGE,
  DEFAULT_STORE_SETTINGS,
  formatRupiah,
  formatShortDate,
  ORDER_STATUS_LABELS,
  ROLE_HIERARCHY_LEVEL,
  ROLE_LABELS,
  STORE_CATEGORIES,
} from '../../lib/storeData';
import type {
  AuditLogEntry,
  CashierShift,
  DivisionRole,
  GeoPoint,
  LedgerEntry,
  Order,
  Product,
  ProductCategory,
  PublicStaffProfile,
  StoreGalleryItem,
  StoreSettings,
  WhatsappGatewayPublicStatus,
  WhatsappProvider,
} from '../../types/store';
import {DeliveryMap} from '../DeliveryMap';
import {ResilientImage} from '../ResilientImage';

export interface OverviewMetrics {
  totalRevenue: number;
  totalExpense: number;
  netCash: number;
  estimatedProfit?: number;
  todayCashSales?: number;
  todayQrisSales?: number;
  todayKasbonSales?: number;
  todayEstimatedProfit?: number;
  pendingOrdersCount: number;
  activeDeliveriesCount: number;
  lowStockCount: number;
  pendingSupplierDeliveriesCount?: number;
  pendingComplaintsCount?: number;
  openShiftsCount?: number;
  totalKasbonOutstanding: number;
  totalOrders: number;
}

interface OwnerOverviewTabProps {
  mode: 'overview' | 'admin';
  currentUserRole: DivisionRole;
  overview: OverviewMetrics;
  orders: Order[];
  ledger?: LedgerEntry[];
  products: Product[];
  staff: PublicStaffProfile[];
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
  overview,
  orders,
  ledger = [],
  products,
  staff,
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

  // Settings form state
  const [storeNameInput, setStoreNameInput] = useState(settings.name);
  const [taglineInput, setTaglineInput] = useState(settings.tagline);
  const [streetAddressInput, setStreetAddressInput] = useState(settings.streetAddress);
  const [districtInput, setDistrictInput] = useState(settings.district);
  const [provinceInput, setProvinceInput] = useState(settings.province);
  const [fullAddressInput, setFullAddressInput] = useState(settings.fullAddress);
  const [mapsUrlInput, setMapsUrlInput] = useState(settings.mapsUrl);
  const [storeUrlInput, setStoreUrlInput] = useState(settings.storeUrl || '');
  const [hours, setHours] = useState(settings.hours);
  const [daysOpen, setDaysOpen] = useState(settings.daysOpen);
  const [deliveryArea, setDeliveryArea] = useState(settings.deliveryArea);
  const [deliveryFee, setDeliveryFee] = useState(String(settings.deliveryFee));
  const [freeDeliveryMin, setFreeDeliveryMin] = useState(String(settings.freeDeliveryMin));
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber || '6281279008899');
  const [qrisMerchantName, setQrisMerchantName] = useState(
    settings.qrisMerchantName || 'TOKO DIMAS JAYA'
  );
  const [qrisNmid, setQrisNmid] = useState(settings.qrisNmid || 'ID1020260000188');
  const [storeCoords, setStoreCoords] = useState<GeoPoint | null>(settings.storeCoords ?? null);
  const [heroImageInput, setHeroImageInput] = useState(
    settings.heroImage || DEFAULT_STORE_HERO_IMAGE
  );
  const [galleryImagesInput, setGalleryImagesInput] = useState<StoreGalleryItem[]>(
    settings.galleryImages && settings.galleryImages.length > 0
      ? settings.galleryImages
      : DEFAULT_STORE_GALLERY
  );
  const [photoUploadError, setPhotoUploadError] = useState('');
  const defaultPromo = settings.promoBanner ?? DEFAULT_STORE_SETTINGS.promoBanner!;
  const [promoEnabled, setPromoEnabled] = useState<boolean>(defaultPromo.enabled);
  const [promoBadge, setPromoBadge] = useState<string>(defaultPromo.badge);
  const [promoTitle, setPromoTitle] = useState<string>(defaultPromo.title);
  const [promoDescription, setPromoDescription] = useState<string>(defaultPromo.description);
  const [promoCtaLabel, setPromoCtaLabel] = useState<string>(defaultPromo.ctaLabel);
  const [promoTargetCategory, setPromoTargetCategory] = useState<ProductCategory>(
    defaultPromo.targetCategory || 'Sembako'
  );
  const [storeGpsNotice, setStoreGpsNotice] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [settingsErrorMsg, setSettingsErrorMsg] = useState('');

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
    setStoreNameInput(settings.name);
    setTaglineInput(settings.tagline);
    setStreetAddressInput(settings.streetAddress);
    setDistrictInput(settings.district);
    setProvinceInput(settings.province);
    setFullAddressInput(settings.fullAddress);
    setMapsUrlInput(settings.mapsUrl);
    setStoreUrlInput(settings.storeUrl || '');
    setStoreCoords(settings.storeCoords ?? null);
    setHeroImageInput(settings.heroImage || DEFAULT_STORE_HERO_IMAGE);
    setGalleryImagesInput(
      settings.galleryImages && settings.galleryImages.length > 0
        ? settings.galleryImages
        : DEFAULT_STORE_GALLERY
    );
    setWhatsappNumber(settings.whatsappNumber || '6281279008899');
    setQrisMerchantName(settings.qrisMerchantName || 'TOKO DIMAS JAYA');
    setQrisNmid(settings.qrisNmid || 'ID1020260000188');
    const syncedPromo = settings.promoBanner ?? DEFAULT_STORE_SETTINGS.promoBanner!;
    setPromoEnabled(syncedPromo.enabled);
    setPromoBadge(syncedPromo.badge);
    setPromoTitle(syncedPromo.title);
    setPromoDescription(syncedPromo.description);
    setPromoCtaLabel(syncedPromo.ctaLabel);
    setPromoTargetCategory(syncedPromo.targetCategory || 'Sembako');
  }, [
    settings.name,
    settings.tagline,
    settings.streetAddress,
    settings.district,
    settings.province,
    settings.fullAddress,
    settings.mapsUrl,
    settings.storeUrl,
    settings.storeCoords,
    settings.heroImage,
    settings.galleryImages,
    settings.whatsappNumber,
    settings.qrisMerchantName,
    settings.qrisNmid,
    settings.promoBanner,
  ]);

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

    const profit =
      period === 'all'
        ? (overview.estimatedProfit ?? 0)
        : filteredOrders
            .filter((o) => o.status === 'SELESAI')
            .reduce((orderSum, ord) => orderSum + calcOrderGrossProfit(ord), 0);

    const nonPurchaseExpense = filteredLedger
      .filter(
        (l) =>
          l.type === 'KELUAR' &&
          l.category !== 'Kulakan Barang' &&
          l.category !== 'Kulakan Pemasok' &&
          l.category !== 'Bayar Hutang Pemasok'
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
    const productAgg = new Map<
      string,
      {name: string; qty: number; revenue: number}
    >();
    for (const ord of filteredOrders) {
      if (ord.status === 'DIBATALKAN') continue;
      for (const item of ord.items) {
        const cur = productAgg.get(item.productName) || {
          name: item.productName,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.quantity;
        cur.revenue += item.unitPrice * item.quantity;
        productAgg.set(item.productName, cur);
      }
    }
    const topProducts = Array.from(productAgg.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 5);

    const validOrders = filteredOrders.filter((o) => o.status !== 'DIBATALKAN');
    const posCount = validOrders.filter((o) => o.source === 'POS').length;
    const onlineCount = validOrders.filter((o) => o.source === 'ONLINE').length;
    const tunaiTotal = validOrders
      .filter((o) => o.paymentMethod === 'TUNAI')
      .reduce((s, o) => s + o.total, 0);
    const qrisTotal = validOrders
      .filter((o) => o.paymentMethod === 'QRIS')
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
        stockRetailValue: number;
        soldUnits: number;
        soldRevenue: number;
      }
    >();
    for (const c of STORE_CATEGORIES) {
      if (c === 'Semua') continue;
      catMap.set(c, {
        category: c,
        productCount: 0,
        stockUnits: 0,
        stockRetailValue: 0,
        soldUnits: 0,
        soldRevenue: 0,
      });
    }
    for (const p of products) {
      const entry = catMap.get(p.category);
      if (!entry) continue;
      entry.productCount += 1;
      for (const v of p.variants) {
        entry.stockUnits += v.stock;
        entry.stockRetailValue += v.stock * v.price;
      }
    }
    for (const ord of validOrders) {
      for (const item of ord.items) {
        const cat = productCategoryById.get(item.productId);
        if (!cat) continue;
        const entry = catMap.get(cat);
        if (!entry) continue;
        entry.soldUnits += item.quantity;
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
      const ordHpp = calcOrderHpp(ord);
      const ordGrossProfit = calcOrderGrossProfit(ord);
      entry.ordersCount += 1;
      if (ord.status === 'SELESAI') {
        entry.completedCount += 1;
      }
      entry.omzet += ord.total;
      entry.hpp += ordHpp;
      entry.discounts += ord.discountAmount || 0;
      entry.grossProfit += ordGrossProfit;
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
        if (ord.paymentMethod === 'QRIS') {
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
      l.actorName.replace(/"/g, '""'),
      l.actorRole,
      l.action,
      l.target.replace(/"/g, '""'),
      l.detail.replace(/"/g, '""'),
    ]);
    const csvContent = [
      header.join(','),
      ...rows.map((r) => r.map((cell) => `"${cell}"`).join(',')),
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
        o.customerName.replace(/"/g, '""'),
        (o.handledBy || '-').replace(/"/g, '""'),
        ORDER_STATUS_LABELS[o.status],
        o.paymentMethod,
        String(o.total),
        String(o.status === 'DIBATALKAN' ? 0 : hpp),
        String(grossProfit),
      ];
    });
    const csvContent = [
      header.join(','),
      ...rows.map((r) => r.map((cell) => `"${cell}"`).join(',')),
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
    } catch {
      setStaffError('Gagal menghubungi server.');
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
      // ignore transient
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
    } finally {
      setSavingEditStaff(false);
    }
  };

  const handleDeleteStaff = async (memberId: string) => {
    setStaffError('');
    setStaffSuccess('');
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

  const handleCaptureStoreGps = () => {
    if (!navigator.geolocation) {
      setStoreGpsNotice('Browser tidak mendukung GPS. Klik langsung lokasi toko di peta.');
      return;
    }
    setStoreGpsNotice('Mengambil koordinat GPS toko...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: GeoPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setStoreCoords(pt);
        setStoreGpsNotice(
          `Pin toko diperbarui ke (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}). Klik Simpan Pengaturan.`
        );
      },
      () => {
        setStoreGpsNotice('Izin GPS belum aktif. Anda tetap bisa klik langsung titik toko di peta.');
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const handleHeroImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoUploadError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 960, 0.78);
      setHeroImageInput(dataUrl);
      setSettingsSavedMsg('');
    } catch (err) {
      setPhotoUploadError(err instanceof Error ? err.message : 'Gagal memproses foto sampul.');
    }
  };

  const handleGalleryImageUpload = async (itemId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoUploadError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 800, 0.75);
      setGalleryImagesInput((prev) =>
        prev.map((item) => (item.id === itemId ? {...item, image: dataUrl} : item))
      );
      setSettingsSavedMsg('');
    } catch (err) {
      setPhotoUploadError(err instanceof Error ? err.message : 'Gagal memproses foto galeri.');
    }
  };

  const handleAddGalleryItem = () => {
    if (galleryImagesInput.length >= 8) {
      setPhotoUploadError('Maksimal 8 foto kelengkapan toko di galeri etalase.');
      return;
    }
    setPhotoUploadError('');
    const nextIdx = galleryImagesInput.length + 1;
    setGalleryImagesInput((prev) => [
      ...prev,
      {
        id: `gal-${Date.now()}-${nextIdx}`,
        title: `Rak & Area Toko #${nextIdx}`,
        caption: 'Stok barang harian tertata rapi siap dipilih.',
        image: DEFAULT_STORE_GALLERY[nextIdx % DEFAULT_STORE_GALLERY.length].image,
      },
    ]);
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    setSettingsErrorMsg('');
    try {
      const cleanedGallery = galleryImagesInput
        .map((item, idx) => ({
          id: item.id || `gal-${idx + 1}`,
          title: item.title.trim() || `Kelengkapan Toko #${idx + 1}`,
          caption: (item.caption || '').trim(),
          image: item.image,
        }))
        .filter((item) => Boolean(item.image));

      const res = await apiFetch<{error?: string}>('/api/ops/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: storeNameInput.trim(),
          tagline: taglineInput.trim(),
          streetAddress: streetAddressInput.trim(),
          district: districtInput.trim(),
          province: provinceInput.trim(),
          fullAddress: fullAddressInput.trim(),
          mapsUrl: mapsUrlInput.trim(),
          storeUrl: storeUrlInput.trim(),
          hours,
          daysOpen,
          deliveryArea,
          deliveryFee: Number(deliveryFee),
          freeDeliveryMin: Number(freeDeliveryMin),
          whatsappNumber,
          ...(isOwner ? {qrisMerchantName, qrisNmid} : {}),
          heroImage: heroImageInput,
          galleryImages: cleanedGallery,
          promoBanner: {
            enabled: promoEnabled,
            badge: promoBadge.trim() || 'Promo Hari Ini',
            title: promoTitle.trim(),
            description: promoDescription.trim(),
            ctaLabel: promoCtaLabel.trim() || 'Lihat Promo',
            targetCategory: promoTargetCategory,
          },
          storeCoords,
        }),
      });
      if (res.ok) {
        setSettingsSavedMsg(
          'Pengaturan, foto etalase, promo beranda & identitas toko diperbarui.'
        );
        await onRefresh();
      } else {
        setSettingsErrorMsg(res.data.error || 'Gagal menyimpan pengaturan toko.');
      }
    } catch {
      setSettingsErrorMsg('Gagal menghubungi server saat menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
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

  const roleCount = (r: DivisionRole) =>
    staff.filter((s) => s.role === r && s.active).length;

  if (mode === 'admin') {
    return (
      <div className="space-y-8">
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
                  Username Login
                </label>
                <input
                  id="staff-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="andi.kasir"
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
        </div>

        {/* Store settings */}
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 space-y-5"
        >
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Pengaturan Operasional, WhatsApp &amp; QRIS Merchant
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Perubahan langsung tampil di etalase pelanggan, pesan WhatsApp kurir, dan QRIS Dinamis.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="set-days" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Hari Buka
              </label>
              <input
                id="set-days"
                type="text"
                value={daysOpen}
                onChange={(e) => setDaysOpen(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="set-hours" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Jam Operasional
              </label>
              <input
                id="set-hours"
                type="text"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="set-fee" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Ongkir Lokal (Rp)
              </label>
              <input
                id="set-fee"
                type="number"
                min={0}
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="set-minfree" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Min. Gratis Ongkir (Rp)
              </label>
              <input
                id="set-minfree"
                type="number"
                min={0}
                value={freeDeliveryMin}
                onChange={(e) => setFreeDeliveryMin(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="set-wa" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Nomor WhatsApp Resmi Toko (628...)
              </label>
              <input
                id="set-wa"
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="6281279008899"
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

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

          <div>
            <label htmlFor="set-area" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
              Keterangan Area Pengantaran
            </label>
            <input
              id="set-area"
              type="text"
              value={deliveryArea}
              onChange={(e) => setDeliveryArea(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            />
          </div>

          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-4">
            <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Identitas Etalase &amp; Alamat Publik Toko
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-store-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Nama Toko
                </label>
                <input
                  id="set-store-name"
                  type="text"
                  value={storeNameInput}
                  onChange={(e) => setStoreNameInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="set-tagline" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Tagline Etalase
                </label>
                <input
                  id="set-tagline"
                  type="text"
                  value={taglineInput}
                  onChange={(e) => setTaglineInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="set-street" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Jalan / Gang
                </label>
                <input
                  id="set-street"
                  type="text"
                  value={streetAddressInput}
                  onChange={(e) => setStreetAddressInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="set-district" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Kampung / Kecamatan / Kabupaten
                </label>
                <input
                  id="set-district"
                  type="text"
                  value={districtInput}
                  onChange={(e) => setDistrictInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="set-province" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Provinsi &amp; Kode Pos
                </label>
                <input
                  id="set-province"
                  type="text"
                  value={provinceInput}
                  onChange={(e) => setProvinceInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-full-addr" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Alamat Lengkap (Untuk Footer &amp; Pelanggan)
                </label>
                <input
                  id="set-full-addr"
                  type="text"
                  value={fullAddressInput}
                  onChange={(e) => setFullAddressInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="set-maps-url" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Tautan Google Maps Toko (https://...)
                </label>
                <input
                  id="set-maps-url"
                  type="url"
                  value={mapsUrlInput}
                  onChange={(e) => setMapsUrlInput(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="set-store-url" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Link Web Toko untuk Notifikasi WhatsApp (opsional — kosongkan untuk deteksi otomatis alamat web saat ini)
              </label>
              <input
                id="set-store-url"
                type="url"
                value={storeUrlInput}
                onChange={(e) => setStoreUrlInput(e.target.value)}
                placeholder={
                  typeof window !== 'undefined'
                    ? window.location.origin
                    : 'https://tokodimasjaya.pages.dev'
                }
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Pin Koordinat Toko di Peta (Titik Berangkat Kurir)
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Klik langsung pada peta atau gunakan GPS saat berada di toko agar rute kurir dan pelanggan akurat.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCaptureStoreGps}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Ambil GPS Toko Sekarang</span>
              </button>
            </div>

            <DeliveryMap
              mapInstanceId="owner-store-settings-map"
              storeName={settings.name}
              storeAddress={settings.fullAddress}
              storeCoords={storeCoords}
              mapsUrl={settings.mapsUrl}
              heightClass="h-56"
              interactivePickTarget="store"
              onPickCoords={(coords) => {
                setStoreCoords(coords);
                setStoreGpsNotice(
                  `Pin toko dipilih (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}). Klik Simpan Pengaturan.`
                );
              }}
            />

            {storeGpsNotice && (
              <p className="text-[11px] text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                {storeGpsNotice}
              </p>
            )}
          </div>

          {/* Promotional Banner Settings */}
          <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Banner Promo &amp; Diskon Halaman Utama</span>
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Tampilkan penawaran spesial atau diskon hari ini di bagian paling atas halaman Beranda.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={promoEnabled}
                  onChange={(e) => setPromoEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] dark:accent-emerald-500 rounded cursor-pointer"
                />
                <span>{promoEnabled ? 'Banner Aktif' : 'Nonaktif'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="set-promo-badge" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Label Promo (Badge)
                </label>
                <input
                  id="set-promo-badge"
                  type="text"
                  maxLength={40}
                  value={promoBadge}
                  onChange={(e) => setPromoBadge(e.target.value)}
                  placeholder="Promo Hari Ini"
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="set-promo-title" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Judul Penawaran Spesial
                </label>
                <input
                  id="set-promo-title"
                  type="text"
                  maxLength={140}
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                  placeholder="Contoh: Diskon Minyak Goreng & Gratis Ongkir Gang Makam"
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="set-promo-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                Keterangan Promo / Syarat Singkat
              </label>
              <input
                id="set-promo-desc"
                type="text"
                maxLength={260}
                value={promoDescription}
                onChange={(e) => setPromoDescription(e.target.value)}
                placeholder="Contoh: Belanja minimal Rp 50.000 gratis antar langsung ke rumah hari ini."
                className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-promo-cta" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Teks Tombol Promo
                </label>
                <input
                  id="set-promo-cta"
                  type="text"
                  maxLength={40}
                  value={promoCtaLabel}
                  onChange={(e) => setPromoCtaLabel(e.target.value)}
                  placeholder="Lihat Promo Sembako"
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="set-promo-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Arahkan ke Kategori Katalog
                </label>
                <select
                  id="set-promo-cat"
                  value={promoTargetCategory}
                  onChange={(e) => setPromoTargetCategory(e.target.value as ProductCategory)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  {STORE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Admin Preview */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <div className="px-3 py-1.5 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Pratinjau Banner di Halaman Utama {!promoEnabled && '(Saat ini disembunyikan)'}
              </div>
              <div
                className={`px-4 py-3 bg-[#14532D] dark:bg-emerald-950 text-white flex flex-wrap items-center justify-between gap-3 ${
                  promoEnabled ? 'opacity-100' : 'opacity-45'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {promoBadge.trim() && (
                      <span className="px-2 py-0.5 rounded bg-white/15 border border-white/20 text-[10px] font-semibold text-emerald-100">
                        {promoBadge}
                      </span>
                    )}
                    <p className="text-xs font-bold text-white">
                      {promoTitle.trim() || 'Judul penawaran belum diisi'}
                    </p>
                  </div>
                  {promoDescription.trim() && (
                    <p className="text-[11px] text-emerald-100/90">{promoDescription}</p>
                  )}
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-white text-[#14532D] text-[11px] font-bold whitespace-nowrap">
                  {promoCtaLabel.trim() || 'Lihat Promo'} ({promoTargetCategory})
                </span>
              </div>
            </div>
          </div>

          {/* Editable Storefront & Completeness Photos */}
          <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Foto Sampul Etalase &amp; Galeri Kelengkapan Toko</span>
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Pemilik &amp; Direktur dapat memperbarui foto depan toko serta foto rak/kelengkapan barang yang tampil ke pelanggan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('gudang')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Edit Foto Produk Katalog →</span>
              </button>
            </div>

            {photoUploadError && (
              <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg p-2.5">
                {photoUploadError}
              </p>
            )}

            {/* Hero Store Photo */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-full sm:w-48 h-28 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 shrink-0">
                <ResilientImage
                  src={heroImageInput}
                  alt="Foto sampul Toko Dimas Jaya"
                  className="w-full h-full object-cover"
                  fallbackLabel="Sampul Toko"
                />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Foto Utama Beranda Toko (Sampul Etalase)
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Ditampilkan pada bagian utama halaman depan etalase pelanggan (rasio landscape 16:9).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap shrink-0">
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ganti Foto Sampul</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleHeroImageUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setHeroImageInput(DEFAULT_STORE_HERO_IMAGE);
                      setPhotoUploadError('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pakai Foto Default</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Completeness Gallery Cards */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Galeri Foto Kelengkapan &amp; Rak Toko ({galleryImagesInput.length}/8)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setGalleryImagesInput(DEFAULT_STORE_GALLERY);
                      setPhotoUploadError('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset Galeri</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddGalleryItem}
                    disabled={galleryImagesInput.length >= 8}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tambah Slot Foto</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {galleryImagesInput.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 p-3.5 space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-24 h-20 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 shrink-0">
                        <ResilientImage
                          src={item.image}
                          alt={item.title || `Foto kelengkapan ${idx + 1}`}
                          className="w-full h-full object-cover"
                          fallbackLabel={`Rak ${idx + 1}`}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          value={item.title}
                          maxLength={80}
                          onChange={(e) =>
                            setGalleryImagesInput((prev) =>
                              prev.map((g) => (g.id === item.id ? {...g, title: e.target.value} : g))
                            )
                          }
                          aria-label={`Judul foto kelengkapan ${idx + 1}`}
                          placeholder="Judul rak atau area toko..."
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        />
                        <input
                          type="text"
                          value={item.caption || ''}
                          maxLength={160}
                          onChange={(e) =>
                            setGalleryImagesInput((prev) =>
                              prev.map((g) => (g.id === item.id ? {...g, caption: e.target.value} : g))
                            )
                          }
                          aria-label={`Keterangan foto kelengkapan ${idx + 1}`}
                          placeholder="Keterangan singkat kelengkapan barang..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0">
                        <Camera className="w-3 h-3 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <span>Unggah Foto Baru</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleGalleryImageUpload(item.id, e)}
                          className="sr-only"
                        />
                      </label>
                      {galleryImagesInput.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setGalleryImagesInput((prev) => prev.filter((g) => g.id !== item.id))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              {settingsSavedMsg && (
                <span className="text-xs text-[#14532D] dark:text-emerald-400 font-medium">
                  {settingsSavedMsg}
                </span>
              )}
              {settingsErrorMsg && (
                <span className="text-xs text-red-700 dark:text-red-400 font-medium">
                  {settingsErrorMsg}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>

        {/* Official Automatic WhatsApp API Gateway Config (Pemilik Only, separate form) */}
        {isOwner && (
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

            {/* Test Phone + Save Controls */}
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
          Laporan Kinerja &amp; Penjualan — Toko Dimas Jaya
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

      {/* Financial & operational KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Kas Masuk</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {formatRupiah(analytics.rev)}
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
                  <th className="py-2.5 px-4 font-medium text-right">Pengantaran QRIS</th>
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
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Omzet QRIS Dinamis</p>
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
                    <p className="text-zinc-500 dark:text-zinc-400 tabular-price">Terjual {tp.qty} unit</p>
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
              Sebaran stok aktif, nilai etalase, dan perputaran penjualan di 11 kategori Toko Dimas Jaya.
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
              {analytics.categorySummary.map((row) => (
                <tr key={row.category} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 px-4 font-semibold text-zinc-900 dark:text-zinc-100">
                    {row.category}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-600 dark:text-zinc-400">
                    {row.productCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-900 dark:text-zinc-100">
                    {row.stockUnits.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                    {formatRupiah(row.stockRetailValue)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-price text-zinc-700 dark:text-zinc-300">
                    {row.soldUnits}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-price text-[#14532D] dark:text-emerald-400">
                    {formatRupiah(row.soldRevenue)}
                  </td>
                </tr>
              ))}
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
                    <p className="text-zinc-500 dark:text-zinc-400">QRIS {formatRupiah(sh.qrisSalesTotal)}</p>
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
