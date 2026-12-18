import {
  buildCourierWhatsappLink,
  buildOrderQrisInfo,
  normalizePhoneDigits,
} from './qrisHelpers';
import {
  cacheOfflineReadSnapshot,
  clearOfflineReadCachesByScope,
  enqueueOfflineMutation,
  getBrowserIsOnline,
  getRegisteredOfflineActorId,
  type OfflineAuthScope,
  readOfflineReadSnapshot,
} from './offlineSync';
import {isValidUploadedPhoto} from './imageHelpers';
import {
  applyPriceRounding,
  calculatePriceFromGrams,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
  RETAIL_SCALE_MAX_GRAMS,
  RETAIL_SCALE_SETTINGS,
  type RoundingDirection,
  type RoundingStep,
} from './scaleCalculator';
import {
  buildCustomerProfileResponse,
  CATALOG_SEED_VERSION,
  CATEGORY_FALLBACK_IMAGES,
  computeDeliveryFeeSummary,
  DEFAULT_STORE_SETTINGS,
  getVariantStockGrams,
  INITIAL_PUBLIC_PRODUCTS,
  maskPhoneCode,
  migrateCatalogProductsToSeed,
  parseStoreOpenStatus,
  resolveStorefrontContent,
  resolveWarehouseUnitSettings,
  sanitizeCustomerOptionalFields,
  sanitizeStorefrontContent,
  SEED_VARIANT_COSTS,
  setVariantStockGrams,
  STORE_CATEGORIES,
} from './storeData';
import type {
  AuditLogEntry,
  AuthUser,
  CashierShift,
  ComplaintCategory,
  ComplaintRecord,
  ComplaintResolution,
  ComplaintStatus,
  CustomerProfile,
  DeliveryCheckpoint,
  DivisionRole,
  GeoPoint,
  KasbonRecord,
  LedgerEntry,
  Order,
  OrderItem,
  OrderStatus,
  OwnerApprovalRequest,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductVariant,
  StockMovement,
  StoreGalleryItem,
  StoreSettings,
  SupplierDelivery,
  VariantDiscountReason,
  WhatsappGatewayPublicStatus,
  WhatsappNotification,
} from '../types/store';

interface LocalStaffRecord {
  id: string;
  username: string;
  displayName: string;
  role: DivisionRole;
  passcodeHash: string;
  active: boolean;
  createdAt: string;
}

interface LocalCustomerRecord extends CustomerProfile {
  passcodeHash: string;
}

interface LocalCustomerResetOtpRecord {
  id: string;
  customerId: string;
  phoneNorm: string;
  otpHash: string;
  expiresAt: string;
  createdAt: string;
  usedAt?: string;
  failedAttempts: number;
  lockedUntil?: string;
}

interface LocalStoreDb {
  catalogVersion?: number;
  accountResetVersion?: number;
  settings: StoreSettings;
  products: Product[];
  orders: Order[];
  stockMovements: StockMovement[];
  ledger: LedgerEntry[];
  kasbon: KasbonRecord[];
  supplierDeliveries: SupplierDelivery[];
  complaints: ComplaintRecord[];
  shifts: CashierShift[];
  auditLogs: AuditLogEntry[];
  customers: LocalCustomerRecord[];
  customerResetOtps: LocalCustomerResetOtpRecord[];
  approvalRequests: OwnerApprovalRequest[];
  staff: LocalStaffRecord[];
  orderSeq: number;
  complaintSeq: number;
}

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  storageMode: 'server' | 'browser';
  offlineCached?: boolean;
  queuedOffline?: boolean;
}

const LOCAL_DB_KEY = 'toko_dimas_jaya_db_v1';
const ACCOUNT_RESET_VERSION = 2;
const memorySessions = new Map<string, AuthUser>();
const memoryCustomerSessions = new Map<string, string>();
let detectedStaticMode = false;

function hasLocalLedgerTag(description: string, tag: string): boolean {
  if (!tag) return false;
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|[^A-Za-z0-9-])${escaped}(?:$|[^A-Za-z0-9-])`);
  return regex.test(description);
}

const VALID_ROLES: DivisionRole[] = [
  'PEMILIK',
  'DIREKTUR',
  'KASIR',
  'GUDANG',
  'PEMASOK',
  'KURIR',
  'KEUANGAN',
];

const DIRECTOR_MANAGED_ROLES: DivisionRole[] = [
  'KASIR',
  'GUDANG',
  'PEMASOK',
  'KURIR',
  'KEUANGAN',
];

function randomId(prefix: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function fallbackSha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H, (n) => n.toString(16).padStart(8, '0')).join('');
}

async function hashLocalResetOtp(phoneNorm: string, otpCode: string): Promise<string> {
  const raw = `otp-v1:${phoneNorm}:${otpCode}`;
  if (!globalThis.crypto?.subtle) {
    return fallbackSha256Hex(raw);
  }
  const data = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashLocalPasscode(passcode: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i++) saltBytes[i] = Math.floor(Math.random() * 256);
  }
  const saltHex = Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  if (!globalThis.crypto?.subtle) {
    let acc = `${saltHex}:${passcode}`;
    for (let i = 0; i < 64; i++) acc = fallbackSha256Hex(`${acc}:${i}`);
    return `sha256iter:${saltHex}:${acc}`;
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    {name: 'PBKDF2'},
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(derivedBits), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  return `pbkdf2:${saltHex}:${hashHex}`;
}

async function verifyLocalPasscode(
  passcode: string,
  stored: string
): Promise<boolean> {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [scheme, saltHex, expectedHex] = parts;
  if (scheme === 'sha256iter') {
    let acc = `${saltHex}:${passcode}`;
    for (let i = 0; i < 64; i++) acc = fallbackSha256Hex(`${acc}:${i}`);
    if (acc.length !== expectedHex.length) return false;
    let diff = 0;
    for (let i = 0; i < acc.length; i++) diff |= acc.charCodeAt(i) ^ expectedHex.charCodeAt(i);
    return diff === 0;
  }
  if (scheme !== 'pbkdf2' || !globalThis.crypto?.subtle) return false;
  const saltBytes = new Uint8Array(
    (saltHex.match(/.{1,2}/g) || []).map((b) => parseInt(b, 16))
  );
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    {name: 'PBKDF2'},
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const actualHex = Array.from(new Uint8Array(derivedBits), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

function buildSeededLocalProducts(): Product[] {
  return INITIAL_PUBLIC_PRODUCTS.map((p) => ({
    ...p,
    variants: p.variants.map((v) => ({
      ...v,
      costPrice: SEED_VARIANT_COSTS[v.id] ?? Math.round(v.price * 0.85),
    })),
  }));
}

function seedLocalDatabase(): LocalStoreDb {
  const now = new Date().toISOString();
  const products = buildSeededLocalProducts();

  return {
    catalogVersion: CATALOG_SEED_VERSION,
    accountResetVersion: ACCOUNT_RESET_VERSION,
    settings: {
      ...DEFAULT_STORE_SETTINGS,
      promoBanner: DEFAULT_STORE_SETTINGS.promoBanner
        ? {...DEFAULT_STORE_SETTINGS.promoBanner}
        : undefined,
    },
    products,
    orders: [
      {
        id: 'ord-seed-1001',
        orderNumber: 'DJ-1001',
        source: 'ONLINE',
        customerId: null,
        customerName: 'Ibu Rina',
        phone: '081379001122',
        deliveryMethod: 'cod',
        addressNote: 'Gang Makam RT 02, rumah pagar hijau',
        notes: 'Antar pagi ya mas',
        paymentMethod: 'COD',
        paymentStatus: 'BELUM_BAYAR',
        status: 'DIANTAR',
        items: [
          {
            productId: 'beras-pandan-wangi',
            productName: 'Beras Pulen Pilihan',
            variantId: 'beras-kg',
            variantLabel: '10 kg (100 ons)',
            unitPrice: 140000,
            costPrice: 125000,
            quantity: 1,
            isWeighedItem: true,
            weightGrams: 10000,
            weightDisplay: '10 kg (100 ons)',
            pricePerKg: 14000,
            rawSubtotalBeforeRounding: 140000,
          },
          {
            productId: 'telur-ayam-negeri',
            productName: 'Telur Ayam Negeri Segar',
            variantId: 'telur-kg',
            variantLabel: '1 kg (10 ons)',
            unitPrice: 28000,
            costPrice: 24500,
            quantity: 1,
            isWeighedItem: true,
            weightGrams: 1000,
            weightDisplay: '1 kg (10 ons)',
            pricePerKg: 28000,
            rawSubtotalBeforeRounding: 28000,
          },
        ],
        subtotal: 168000,
        deliveryFee: 0,
        total: 168000,
        handledBy: 'Kasir Toko',
        courierName: 'Kurir Gang Makam',
        tracking: {
          checkpoint: 'MENUJU_LOKASI',
          locationNote: 'Kurir berangkat dari toko melewati simpang Gang Makam',
          progressPercent: 55,
          etaMinutes: 10,
          updatedAt: now,
        },
        whatsappNotifications: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'ord-seed-1002',
        orderNumber: 'DJ-1002',
        source: 'POS',
        customerId: null,
        customerName: 'Pak Hendro',
        phone: '085268003344',
        deliveryMethod: 'instore',
        addressNote: 'Belanja langsung di Toko Dimas Jaya',
        notes: '',
        paymentMethod: 'TUNAI',
        paymentStatus: 'LUNAS',
        status: 'SELESAI',
        items: [
          {
            productId: 'kopi-bubuk-lampung',
            productName: 'Kopi Robusta Asli Lampung',
            variantId: 'kopi-kg',
            variantLabel: '5 ons (½ kg)',
            unitPrice: 42000,
            costPrice: 35000,
            quantity: 1,
            isWeighedItem: true,
            weightGrams: 500,
            weightDisplay: '5 ons (½ kg)',
            pricePerKg: 84000,
            rawSubtotalBeforeRounding: 42000,
          },
          {
            productId: 'gula-pasir-putih',
            productName: 'Gula Pasir Tebu',
            variantId: 'gula-pasir-kg',
            variantLabel: '1 kg (10 ons)',
            unitPrice: 17500,
            costPrice: 15500,
            quantity: 2,
            isWeighedItem: true,
            weightGrams: 1000,
            weightDisplay: '1 kg (10 ons)',
            pricePerKg: 17500,
            rawSubtotalBeforeRounding: 17500,
          },
        ],
        subtotal: 77000,
        deliveryFee: 0,
        total: 77000,
        handledBy: 'Kasir Toko',
        courierName: '',
        createdAt: now,
        updatedAt: now,
      },
    ],
    stockMovements: [
      {
        id: 'stk-seed-1',
        productId: 'beras-pandan-wangi',
        productName: 'Beras Pulen Pilihan',
        variantId: 'beras-kg',
        variantLabel: 'Timbang (per kg)',
        type: 'MASUK',
        quantityDelta: 250,
        note: 'Stok awal kiriman penggilingan Gunung Batin',
        actorName: 'Divisi Gudang',
        createdAt: now,
      },
    ],
    ledger: [
      {
        id: 'ldg-seed-1',
        type: 'MASUK',
        category: 'Penjualan Toko',
        description: 'Transaksi Kasir #DJ-1002 (Pak Hendro)',
        amount: 77000,
        paymentMethod: 'TUNAI',
        actorName: 'Kasir Toko',
        createdAt: now,
      },
      {
        id: 'ldg-seed-2',
        type: 'KELUAR',
        category: 'Operasional Toko',
        description: 'Bensin motor pengantaran & plastik belanja',
        amount: 35000,
        paymentMethod: 'TUNAI',
        actorName: 'Keuangan',
        createdAt: now,
      },
    ],
    kasbon: [
      {
        id: 'ksb-seed-1',
        customerName: 'Warung Bu Tini',
        phone: '082180994411',
        address: 'Gang Makam Ujung, Gunung Batin Udik',
        amountDue: 118000,
        totalPaid: 0,
        note: 'Ambil 1 dus mi instan, jatuh tempo akhir pekan',
        updatedAt: now,
      },
    ],
    supplierDeliveries: [
      {
        id: 'sup-seed-1',
        supplierId: 'seed-supplier',
        supplierName: 'Penggilingan Padi Gunung Batin',
        productId: 'beras-pandan-wangi',
        productName: 'Beras Pulen Pilihan',
        variantId: 'beras-kg',
        variantLabel: 'Timbang (per kg)',
        quantity: 50,
        unitCost: 12500,
        note: 'Surat Jalan SJ-014 (sudah masuk gudang)',
        status: 'DITERIMA',
        paymentStatus: 'LUNAS',
        receivedBy: 'Divisi Gudang',
        createdAt: now,
        receivedAt: now,
      },
    ],
    complaints: [],
    shifts: [],
    auditLogs: [],
    customers: [],
    customerResetOtps: [],
    approvalRequests: [],
    staff: [],
    orderSeq: 1002,
    complaintSeq: 100,
  };
}

function readLocalDb(): LocalStoreDb {
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStoreDb;
      if (!Array.isArray(parsed.supplierDeliveries)) parsed.supplierDeliveries = [];
      if (!Array.isArray(parsed.complaints)) parsed.complaints = [];
      if (!Array.isArray(parsed.shifts)) parsed.shifts = [];
      if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
      if (!Array.isArray(parsed.customers)) parsed.customers = [];
      if (!Array.isArray(parsed.customerResetOtps)) parsed.customerResetOtps = [];
      if (!Array.isArray(parsed.approvalRequests)) parsed.approvalRequests = [];
      if (typeof parsed.complaintSeq !== 'number') parsed.complaintSeq = 100;
      if (!parsed.settings.qrisMerchantName) parsed.settings.qrisMerchantName = 'TOKO DIMAS JAYA';
      if (!parsed.settings.qrisNmid) parsed.settings.qrisNmid = 'ID1020260000188';
      if (
        !parsed.settings.whatsappNumber ||
        parsed.settings.whatsappNumber === '6281279008899'
      ) {
        parsed.settings.whatsappNumber = '6285769535733';
      }
      if (!parsed.settings.email || parsed.settings.email === 'pratamathomas929@gmail.com') {
        parsed.settings.email = 'kontak@tokodimasjaya.id';
      }
      if (typeof parsed.settings.isPkp !== 'boolean') {
        parsed.settings.isPkp = false;
      }
      if (!parsed.settings.outsideHoursPolicy) {
        parsed.settings.outsideHoursPolicy = 'ALLOW_PREORDER';
      }
      if (typeof parsed.settings.maskCustomerPhoneForStaff !== 'boolean') {
        parsed.settings.maskCustomerPhoneForStaff = false;
      }
      if (typeof parsed.settings.defaultKasbonLimit !== 'number') {
        parsed.settings.defaultKasbonLimit = 0;
      }
      if (!Array.isArray(parsed.settings.galleryImages) && DEFAULT_STORE_SETTINGS.galleryImages) {
        parsed.settings.galleryImages = DEFAULT_STORE_SETTINGS.galleryImages.map((g) => ({...g}));
      }
      if (
        parsed.settings.storefrontContent?.footerPaymentNote ===
        'Pembayaran Tunai, COD, QRIS Dinamis, Transfer Bank & E-Wallet'
      ) {
        parsed.settings.storefrontContent.footerPaymentNote =
          'Pembayaran Tunai, COD, QRIS (Simulasi Uji), Transfer Bank & E-Wallet';
      }
      parsed.settings.storefrontContent = resolveStorefrontContent(parsed.settings.storefrontContent);
      if (!parsed.catalogVersion || parsed.catalogVersion < CATALOG_SEED_VERSION) {
        const seededProducts = buildSeededLocalProducts();
        parsed.products = migrateCatalogProductsToSeed(parsed.products, seededProducts);
        if (parsed.settings.tagline === 'Sembako & Kebutuhan Harian Lengkap') {
          parsed.settings.tagline = DEFAULT_STORE_SETTINGS.tagline;
        }
        if (
          parsed.settings.storefrontContent?.heroSearchPlaceholder ===
            'Cari beras, sayur segar, gas LPG, susu...' &&
          DEFAULT_STORE_SETTINGS.storefrontContent
        ) {
          parsed.settings.storefrontContent.heroSearchPlaceholder =
            DEFAULT_STORE_SETTINGS.storefrontContent.heroSearchPlaceholder;
        }
        if (
          parsed.settings.storefrontContent?.catalogSearchPlaceholder ===
            'Cari beras, sayur, susu, gas LPG, obat...' &&
          DEFAULT_STORE_SETTINGS.storefrontContent
        ) {
          parsed.settings.storefrontContent.catalogSearchPlaceholder =
            DEFAULT_STORE_SETTINGS.storefrontContent.catalogSearchPlaceholder;
        }
        if (
          parsed.settings.promoBanner?.title ===
            'Gratis Ongkir Gang Makam & Hemat Paket Sembako Harian' &&
          DEFAULT_STORE_SETTINGS.promoBanner
        ) {
          parsed.settings.promoBanner = {...DEFAULT_STORE_SETTINGS.promoBanner};
        }
        parsed.catalogVersion = CATALOG_SEED_VERSION;
        writeLocalDb(parsed);
      }
      if (!parsed.accountResetVersion || parsed.accountResetVersion < ACCOUNT_RESET_VERSION) {
        parsed.staff = [];
        parsed.customers = [];
        parsed.customerResetOtps = [];
        parsed.accountResetVersion = ACCOUNT_RESET_VERSION;
        clearOfflineReadCachesByScope('staff:');
        clearOfflineReadCachesByScope('customer:');
        writeLocalDb(parsed);
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  const initial = seedLocalDatabase();
  writeLocalDb(initial);
  return initial;
}

function writeLocalDb(db: LocalStoreDb): void {
  try {
    window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore quota errors
  }
}

function parseLocalGeoPoint(raw: unknown): GeoPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as {lat?: unknown; lng?: unknown};
  const lat = Number(candidate.lat);
  const lng = Number(candidate.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function sanitizeOrderForLocalRole(order: Order): Order {
  return {
    ...order,
    items: order.items.map((i) => ({...i, costPrice: 0})),
  };
}

function sanitizeOrderForLocalPublic(order: Order) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    deliveryMethod: order.deliveryMethod,
    deliveryZone: order.deliveryZone,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus || (order.paymentMethod === 'QRIS' ? 'MENUNGGU_QRIS' : 'BELUM_BAYAR'),
    qris: order.qris,
    discountAmount: order.discountAmount || 0,
    addressNote: order.addressNote,
    notes: order.notes,
    status: order.status,
    items: order.items.map(({costPrice: _c, ...rest}) => rest),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    cashPaid: order.cashPaid,
    changeDue: order.changeDue,
    codCollectedAt: order.codCollectedAt,
    codSettledAt: order.codSettledAt,
    codSettledBy: order.codSettledBy,
    handledBy: order.handledBy,
    courierName: order.courierName,
    assignedCourierId: order.assignedCourierId,
    assignedCourierName: order.assignedCourierName,
    customerCoords: order.customerCoords || null,
    tracking: order.tracking,
    whatsappNotifications: order.whatsappNotifications || [],
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function syncProductAvailability(product: Product): void {
  const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0);
  if (totalStock <= 0) {
    product.availability = 'Stok Habis';
  } else if (product.variants.some((v) => v.stock <= v.minStock)) {
    product.availability = 'Stok Terbatas';
  } else {
    product.availability = 'Stok Tersedia';
  }
}

function recordLocalAuditLog(
  db: LocalStoreDb,
  actor: {id: string; displayName: string; role: string},
  action: string,
  target: string,
  detail: string
): void {
  db.auditLogs.unshift({
    id: randomId('aud'),
    actorId: actor.id,
    actorName: actor.displayName,
    actorRole: actor.role,
    action,
    target,
    detail,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 200) db.auditLogs = db.auditLogs.slice(0, 200);
}

function appendLocalWhatsappNotification(
  db: LocalStoreDb,
  order: Order,
  trigger: WhatsappNotification['trigger'],
  actorName: string,
  storeUrl?: string
): WhatsappNotification {
  const {waLink, message} = buildCourierWhatsappLink({
    phone: order.phone,
    customerName: order.customerName,
    orderNumber: order.orderNumber,
    courierName: order.courierName || actorName,
    etaMinutes: order.tracking?.etaMinutes,
    addressNote: order.addressNote,
    total: order.total,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    trigger,
    storeUrl:
      (storeUrl || '').trim() ||
      (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : ''),
    storeName: db.settings.name,
    discountAmount: order.discountAmount,
    cashPaid: trigger === 'POS_STRUK' ? order.cashPaid : undefined,
    changeDue: trigger === 'POS_STRUK' ? order.changeDue : undefined,
    items: trigger === 'POS_STRUK' ? order.items : undefined,
  });
  const notif: WhatsappNotification = {
    id: randomId('wa'),
    trigger,
    recipientPhone: order.phone,
    message,
    waLink,
    deliveryMode: 'MANUAL_LINK',
    apiStatus: 'SKIPPED',
    apiDetail: 'Mode browser statis: gunakan link WhatsApp manual atau aktifkan server API resmi.',
    actorName,
    sentAt: new Date().toISOString(),
  };
  if (!Array.isArray(order.whatsappNotifications)) order.whatsappNotifications = [];
  order.whatsappNotifications.unshift(notif);
  return notif;
}

function applyLocalOrderItemStockDelta(
  variant: ProductVariant,
  item: OrderItem,
  direction: -1 | 1
): void {
  if (item.isWeighedItem && item.weightGrams && item.weightGrams > 0) {
    const currentGrams = getVariantStockGrams(variant);
    const deltaGrams = item.weightGrams * item.quantity * direction;
    setVariantStockGrams(variant, currentGrams + deltaGrams);
    return;
  }
  variant.stock = Math.max(0, variant.stock + item.quantity * direction);
}

function releaseExpiredLocalQrisLocks(db: LocalStoreDb): boolean {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let changed = false;
  for (const order of db.orders) {
    if (
      order.source === 'ONLINE' &&
      order.paymentMethod === 'QRIS' &&
      order.paymentStatus === 'MENUNGGU_QRIS' &&
      order.status === 'MENUNGGU' &&
      order.qris?.expiresAt &&
      nowMs > new Date(order.qris.expiresAt).getTime()
    ) {
      order.status = 'DIBATALKAN';
      order.qris.gatewayStatus = 'EXPIRED';
      order.updatedAt = nowIso;
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        const variant = product?.variants.find((v) => v.id === item.variantId);
        if (product && variant) {
          applyLocalOrderItemStockDelta(variant, item, 1);
          syncProductAvailability(product);
        }
      }
      changed = true;
    }
  }
  return changed;
}

function isLocalCodOrderSettledInStore(db: LocalStoreDb, ord: Order): boolean {
  if (ord.codSettledAt) return true;
  return db.ledger.some((l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${ord.orderNumber}`));
}

function getLocalUnsettledCodOrders(db: LocalStoreDb): Order[] {
  return db.orders.filter(
    (ord) =>
      ord.deliveryMethod === 'cod' &&
      ord.status === 'SELESAI' &&
      (ord.paymentMethod === 'COD' || ord.paymentMethod === 'TUNAI') &&
      ord.paymentStatus === 'LUNAS' &&
      !isLocalCodOrderSettledInStore(db, ord)
  );
}

function getLocalNegativeMarginWarning(product: Product, variant: ProductVariant): string | undefined {
  const cost = Number(variant.costPrice ?? 0);
  if (cost >= variant.price) {
    const unitHint = product.sellByWeight ? ' per 1 kg' : ` (${variant.label})`;
    return `Peringatan margin negatif/impas pada ${product.name}${unitHint}: Modal Rp ${cost.toLocaleString('id-ID')} >= Harga Jual Rp ${variant.price.toLocaleString('id-ID')}.`;
  }
  return undefined;
}

function computeLocalTodayClosingBreakdown(db: LocalStoreDb) {
  const now = new Date();
  const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let todayCashSales = 0;
  let todayQrisSales = 0;
  let todayKasbonSales = 0;
  let todayPendingCodCash = 0;
  let todayEstimatedProfit = 0;

  for (const ord of db.orders) {
    if (ord.status === 'DIBATALKAN') continue;
    const createdMs = Date.parse(ord.createdAt);
    if (!Number.isFinite(createdMs) || createdMs < startOfTodayMs) continue;
    if (ord.paymentMethod === 'KASBON') {
      todayKasbonSales += ord.total;
    } else if (
      ord.paymentMethod === 'QRIS' ||
      ord.paymentMethod === 'TRANSFER' ||
      ord.paymentMethod === 'EWALLET'
    ) {
      if (ord.paymentStatus === 'LUNAS' || ord.source === 'POS') todayQrisSales += ord.total;
    } else if (ord.deliveryMethod === 'cod') {
      if (isLocalCodOrderSettledInStore(db, ord)) {
        todayCashSales += ord.total;
      } else if (ord.status === 'SELESAI' && ord.paymentStatus === 'LUNAS') {
        todayPendingCodCash += ord.total;
      }
    } else if (ord.source === 'POS' || ord.status === 'SELESAI' || ord.paymentStatus === 'LUNAS') {
      todayCashSales += ord.total;
    }
    if (ord.source === 'POS' || ord.status === 'SELESAI') {
      const orderProfit = ord.items.reduce((itemSum, i) => {
        const hpp = i.costPrice > 0 ? i.costPrice : Math.round(i.unitPrice * 0.85);
        return itemSum + (i.unitPrice - hpp) * i.quantity;
      }, 0);
      todayEstimatedProfit += orderProfit - (ord.discountAmount || 0);
    }
  }
  const todayRefundDeductions = db.complaints
    .filter((c) => {
      if (c.status !== 'DISETUJUI' && c.status !== 'SELESAI') return false;
      if (c.requestedResolution !== 'REFUND_DANA' && c.requestedResolution !== 'POTONG_TAGIHAN') {
        return false;
      }
      const ts = Date.parse(c.updatedAt || c.createdAt);
      return Number.isFinite(ts) && ts >= startOfTodayMs;
    })
    .reduce((sum, c) => sum + Math.max(0, c.refundAmount || 0), 0);

  return {
    todayCashSales,
    todayQrisSales,
    todayKasbonSales,
    todayPendingCodCash,
    todayEstimatedProfit: todayEstimatedProfit - todayRefundDeductions,
  };
}

function getLocalCustomerKasbonStanding(db: LocalStoreDb, customerName: string, phone: string) {
  const normPhone = normalizePhoneDigits(phone);
  const normName = customerName.trim().toLowerCase();
  const matched = db.kasbon.filter((k) => {
    const kPhone = normalizePhoneDigits(k.phone || '');
    if (normPhone && normPhone.length >= 6 && kPhone && kPhone.length >= 6) {
      return kPhone === normPhone;
    }
    return k.customerName.trim().toLowerCase() === normName;
  });
  const existingRemaining = matched.reduce((s, k) => s + Math.max(0, k.amountDue - k.totalPaid), 0);
  const customLimit = matched.reduce((max, k) => Math.max(max, Number(k.creditLimit || 0)), 0);
  const effectiveLimit = customLimit > 0 ? customLimit : Math.max(0, Number(db.settings.defaultKasbonLimit || 0));
  return {existingRemaining, effectiveLimit};
}

function getLocalAuthUser(headers?: HeadersInit): AuthUser | null {
  const h = new Headers(headers);
  const auth = h.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const user = memorySessions.get(token);
  if (!user) return null;
  const db = readLocalDb();
  const staffRecord = db.staff.find((s) => s.id === user.id);
  if (!staffRecord || !staffRecord.active) return null;
  return {
    id: staffRecord.id,
    username: staffRecord.username,
    displayName: staffRecord.displayName,
    role: staffRecord.role,
  };
}

function getLocalCustomer(headers: HeadersInit | undefined, db: LocalStoreDb): LocalCustomerRecord | null {
  const h = new Headers(headers);
  const auth = h.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const custId = memoryCustomerSessions.get(token);
  if (!custId) return null;
  return db.customers.find((c) => c.id === custId) || null;
}

function isValidLocalHttpOrHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function doesCustomerOwnLocalOrder(customer: {id: string; phone: string}, order: Order): boolean {
  return Boolean(order.customerId && order.customerId === customer.id);
}

async function handleStaticFallback(
  url: string,
  options: RequestInit = {}
): Promise<ApiResult<any>> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const body = options.body ? JSON.parse(String(options.body)) : {};

  const db = readLocalDb();

  // --- STAFF AUTH ---
  if (path === '/api/auth/status' && method === 'GET') {
    const ownerClaimed = db.staff.some((s) => s.role === 'PEMILIK' && s.active);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        ownerClaimed,
        envPasscodeActive: false,
        staffCount: db.staff.filter((s) => s.active).length,
      },
    };
  }

  if (path === '/api/auth/bootstrap-owner' && method === 'POST') {
    if (db.staff.some((s) => s.role === 'PEMILIK')) {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Akun Pemilik sudah terdaftar. Silakan masuk dengan ID dan kata sandi Anda.'},
      };
    }
    const displayName = String(body.displayName || '').trim();
    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const passcode = String(body.passcode || '');
    if (displayName.length < 2 || username.length < 3 || passcode.length < 6) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {
          error:
            'Nama minimal 2 karakter, ID/username minimal 3 karakter, dan kata sandi minimal 6 karakter.',
        },
      };
    }
    const ownerRecord: LocalStaffRecord = {
      id: randomId('stf'),
      username,
      displayName,
      role: 'PEMILIK',
      passcodeHash: await hashLocalPasscode(passcode),
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.staff.push(ownerRecord);
    recordLocalAuditLog(
      db,
      {id: ownerRecord.id, displayName: ownerRecord.displayName, role: ownerRecord.role},
      'CLAIM_PEMILIK',
      ownerRecord.username,
      'Aktivasi awal akun Pemilik Toko Dimas Jaya'
    );
    writeLocalDb(db);
    const authUser: AuthUser = {
      id: ownerRecord.id,
      username: ownerRecord.username,
      displayName: ownerRecord.displayName,
      role: ownerRecord.role,
    };
    const token = randomId('tok');
    memorySessions.set(token, authUser);
    return {
      ok: true,
      status: 201,
      storageMode: 'browser',
      data: {token, user: authUser},
    };
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const username = String(body.username || '').trim().toLowerCase();
    const passcode = String(body.passcode || '');
    const member = db.staff.find(
      (s) => s.username.toLowerCase() === username && s.active
    );
    if (!member || !(await verifyLocalPasscode(passcode, member.passcodeHash))) {
      return {
        ok: false,
        status: 401,
        storageMode: 'browser',
        data: {error: 'ID/username atau kata sandi salah.'},
      };
    }
    const authUser: AuthUser = {
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      role: member.role,
    };
    const token = randomId('tok');
    memorySessions.set(token, authUser);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {token, user: authUser},
    };
  }

  if (path === '/api/auth/local-reset-owner' && method === 'POST') {
    const confirmText = String(body.confirmText || '').trim().toUpperCase();
    const displayName = String(body.displayName || '').trim();
    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const passcode = String(body.passcode || '');
    if (confirmText !== 'RESET') {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Ketik kata RESET untuk mengonfirmasi pemulihan akses Pemilik di perangkat ini.'},
      };
    }
    if (displayName.length < 2 || username.length < 3 || passcode.length < 6) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {
          error:
            'Nama minimal 2 karakter, ID/username minimal 3 karakter, dan kata sandi baru minimal 6 karakter.',
        },
      };
    }
    const newHash = await hashLocalPasscode(passcode);
    const existingOwner = db.staff.find((s) => s.role === 'PEMILIK' && s.active);
    let ownerRecord: LocalStaffRecord;
    if (existingOwner) {
      const conflict = db.staff.find(
        (s) => s.id !== existingOwner.id && s.username.toLowerCase() === username
      );
      if (conflict) {
        return {
          ok: false,
          status: 409,
          storageMode: 'browser',
          data: {error: `Username "${username}" sudah dipakai akun staf lain.`},
        };
      }
      existingOwner.username = username;
      existingOwner.displayName = displayName;
      existingOwner.passcodeHash = newHash;
      ownerRecord = existingOwner;
    } else {
      ownerRecord = {
        id: randomId('stf'),
        username,
        displayName,
        role: 'PEMILIK',
        passcodeHash: newHash,
        active: true,
        createdAt: new Date().toISOString(),
      };
      db.staff.push(ownerRecord);
    }
    recordLocalAuditLog(
      db,
      {id: ownerRecord.id, displayName: ownerRecord.displayName, role: ownerRecord.role},
      'RESET_PEMILIK_LOKAL',
      ownerRecord.username,
      'Pemulihan akses Pemilik pada penyimpanan perangkat lokal'
    );
    writeLocalDb(db);
    const authUser: AuthUser = {
      id: ownerRecord.id,
      username: ownerRecord.username,
      displayName: ownerRecord.displayName,
      role: ownerRecord.role,
    };
    const token = randomId('tok');
    memorySessions.set(token, authUser);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {token, user: authUser},
    };
  }

  // --- CUSTOMER PORTAL ---
  if (path === '/api/customer/register' && method === 'POST') {
    const name = String(body.name || '').trim();
    const phone = normalizePhoneDigits(String(body.phone || ''));
    const defaultAddress = String(body.defaultAddress || '').trim();
    const passcode = String(body.passcode || '');
    if (name.length < 2 || phone.length < 8 || passcode.length < 6) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Nama min. 2 karakter, nomor HP valid, dan kata sandi min. 6 karakter.'},
      };
    }
    if (
      typeof body.email === 'string' &&
      body.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email.trim())
    ) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Format email opsional tidak valid.'},
      };
    }
    if (db.customers.some((c) => normalizePhoneDigits(c.phone) === phone)) {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Nomor HP ini sudah terdaftar. Silakan masuk.'},
      };
    }
    const optionalFields = sanitizeCustomerOptionalFields(body);
    const parsedCoords =
      body.savedCoords !== undefined ? parseLocalGeoPoint(body.savedCoords) : null;
    const rec: LocalCustomerRecord = {
      id: randomId('cst'),
      name,
      phone,
      defaultAddress: defaultAddress || 'Gang Makam, Gunung Batin Udik',
      savedCoords: parsedCoords,
      ...optionalFields,
      passcodeHash: await hashLocalPasscode(passcode),
      createdAt: new Date().toISOString(),
    };
    db.customers.push(rec);
    writeLocalDb(db);
    const customerToken = randomId('ctok');
    memoryCustomerSessions.set(customerToken, rec.id);
    const profile: CustomerProfile = buildCustomerProfileResponse(rec);
    return {ok: true, status: 201, storageMode: 'browser', data: {customerToken, customer: profile}};
  }

  if (path === '/api/customer/login' && method === 'POST') {
    const phone = normalizePhoneDigits(String(body.phone || ''));
    const passcode = String(body.passcode || '');
    const rec = db.customers.find((c) => normalizePhoneDigits(c.phone) === phone);
    if (!rec || !(await verifyLocalPasscode(passcode, rec.passcodeHash))) {
      return {
        ok: false,
        status: 401,
        storageMode: 'browser',
        data: {error: 'Nomor HP atau kata sandi salah.'},
      };
    }
    const customerToken = randomId('ctok');
    memoryCustomerSessions.set(customerToken, rec.id);
    const profile: CustomerProfile = buildCustomerProfileResponse(rec);
    return {ok: true, status: 200, storageMode: 'browser', data: {customerToken, customer: profile}};
  }

  if (path === '/api/customer/me' && method === 'GET') {
    const cust = getLocalCustomer(options.headers, db);
    if (!cust) {
      return {ok: false, status: 401, storageMode: 'browser', data: {error: 'Silakan masuk.'}};
    }
    const custPhoneDigits = normalizePhoneDigits(cust.phone);
    const profile: CustomerProfile = buildCustomerProfileResponse(cust);
    const orders = db.orders
      .filter((o) => doesCustomerOwnLocalOrder(cust, o))
      .map(sanitizeOrderForLocalPublic);
    const complaints = db.complaints.filter((c) => c.customerId === cust.id);
    const kasbon = db.kasbon.filter((k) => {
      const kp = normalizePhoneDigits(k.phone);
      return Boolean(custPhoneDigits.length >= 8 && kp && kp === custPhoneDigits);
    });
    return {ok: true, status: 200, storageMode: 'browser', data: {customer: profile, orders, complaints, kasbon}};
  }

  if (path === '/api/customer/orders' && method === 'GET') {
    const cust = getLocalCustomer(options.headers, db);
    if (!cust) {
      return {ok: false, status: 401, storageMode: 'browser', data: {error: 'Silakan masuk.'}};
    }
    const orders = db.orders
      .filter((o) => doesCustomerOwnLocalOrder(cust, o))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(sanitizeOrderForLocalPublic);
    return {ok: true, status: 200, storageMode: 'browser', data: {orders}};
  }

  if (path === '/api/customer/profile' && method === 'PATCH') {
    const cust = getLocalCustomer(options.headers, db);
    if (!cust) {
      return {ok: false, status: 401, storageMode: 'browser', data: {error: 'Silakan masuk.'}};
    }
    if (
      typeof body.email === 'string' &&
      body.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email.trim())
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format email opsional tidak valid.'}};
    }
    if (String(body.name || '').trim().length >= 2) cust.name = String(body.name).trim();
    if (String(body.defaultAddress || '').trim().length >= 4) {
      cust.defaultAddress = String(body.defaultAddress).trim();
    }
    if (body.savedCoords === null) {
      cust.savedCoords = null;
    } else if (body.savedCoords !== undefined) {
      const parsed = parseLocalGeoPoint(body.savedCoords);
      if (parsed) cust.savedCoords = parsed;
    }
    Object.assign(cust, sanitizeCustomerOptionalFields(body, cust));
    writeLocalDb(db);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        customer: buildCustomerProfileResponse(cust),
      },
    };
  }

  if (path === '/api/customer/password' && method === 'PATCH') {
    const cust = getLocalCustomer(options.headers, db);
    if (!cust) {
      return {ok: false, status: 401, storageMode: 'browser', data: {error: 'Silakan masuk.'}};
    }
    const currentPasscode = String(body.currentPasscode || '');
    const newPasscode = String(body.newPasscode || '');
    if (!(await verifyLocalPasscode(currentPasscode, cust.passcodeHash))) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Kata sandi saat ini tidak cocok.'}};
    }
    if (newPasscode.length < 6) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Kata sandi baru minimal 6 karakter.'}};
    }
    cust.passcodeHash = await hashLocalPasscode(newPasscode);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {updated: true}};
  }

  if (path === '/api/customer/request-reset-otp' && method === 'POST') {
    const phoneNorm = normalizePhoneDigits(String(body.phone || ''));
    if (phoneNorm.length < 8) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Masukkan nomor HP/WhatsApp yang valid (minimal 8 digit).'},
      };
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const activeLock = db.customerResetOtps.find(
      (r) => r.phoneNorm === phoneNorm && r.lockedUntil && Date.parse(r.lockedUntil) > nowMs
    );
    if (activeLock) {
      return {
        ok: false,
        status: 429,
        storageMode: 'browser',
        data: {
          error:
            'Permintaan reset sandi untuk nomor ini sedang dibatasi sementara (15 menit) karena percobaan salah berulang.',
        },
      };
    }
    const recentCount = db.customerResetOtps.filter(
      (r) => r.phoneNorm === phoneNorm && nowMs - Date.parse(r.createdAt) < 10 * 60 * 1000
    ).length;
    if (recentCount >= 5) {
      return {
        ok: false,
        status: 429,
        storageMode: 'browser',
        data: {error: 'Terlalu banyak permintaan kode OTP dalam 10 menit. Tunggu sebentar atau hubungi Pemilik Toko.'},
      };
    }
    const customer = db.customers.find((c) => normalizePhoneDigits(c.phone) === phoneNorm);
    if (customer) {
      for (const prev of db.customerResetOtps) {
        if (prev.phoneNorm === phoneNorm && !prev.usedAt) prev.usedAt = nowIso;
      }
      const otpCode = generateSixDigitOtp();
      db.customerResetOtps.unshift({
        id: randomId('otp'),
        customerId: customer.id,
        phoneNorm,
        otpHash: await hashLocalResetOtp(phoneNorm, otpCode),
        expiresAt: new Date(nowMs + 10 * 60 * 1000).toISOString(),
        createdAt: nowIso,
        failedAttempts: 0,
      });
      if (db.customerResetOtps.length > 100) {
        db.customerResetOtps = db.customerResetOtps.slice(0, 100);
      }
      writeLocalDb(db);
    }
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        requested: true,
        expiresInMinutes: 10,
        waSent: false,
        message:
          'Permintaan OTP dicatat (berlaku 10 menit). Hubungi WhatsApp Pemilik Toko atau Portal Pemilik untuk menerima kode OTP 6 digit.',
      },
    };
  }

  if (path === '/api/customer/reset-password' && method === 'POST') {
    const phoneNorm = normalizePhoneDigits(String(body.phone || ''));
    const otpCode = String(body.otpCode || '').trim();
    const newPasscode = String(body.newPasscode || '');
    if (phoneNorm.length < 8) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Masukkan nomor HP terdaftar yang valid.'}};
    }
    if (!/^\d{6}$/.test(otpCode)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Masukkan kode OTP 6 digit angka.'}};
    }
    if (newPasscode.length < 6) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Kata sandi baru minimal 6 karakter.'}};
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const activeLock = db.customerResetOtps.find(
      (r) => r.phoneNorm === phoneNorm && r.lockedUntil && Date.parse(r.lockedUntil) > nowMs
    );
    if (activeLock) {
      return {
        ok: false,
        status: 429,
        storageMode: 'browser',
        data: {
          error:
            'Terlalu banyak percobaan OTP salah. Akun dikunci sementara selama 15 menit atau minta Pemilik mereset.',
        },
      };
    }
    const otpRecord = db.customerResetOtps.find((r) => r.phoneNorm === phoneNorm && !r.usedAt);
    if (!otpRecord || Date.parse(otpRecord.expiresAt) < nowMs) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Kode OTP tidak ditemukan atau sudah kedaluwarsa (maks. 10 menit). Minta kode OTP baru.'},
      };
    }
    const candidateHash = await hashLocalResetOtp(phoneNorm, otpCode);
    if (candidateHash !== otpRecord.otpHash) {
      otpRecord.failedAttempts += 1;
      if (otpRecord.failedAttempts >= 5) {
        otpRecord.lockedUntil = new Date(nowMs + 15 * 60 * 1000).toISOString();
        otpRecord.usedAt = nowIso;
        writeLocalDb(db);
        return {
          ok: false,
          status: 429,
          storageMode: 'browser',
          data: {error: 'Terlalu banyak percobaan OTP salah (5x). Silakan tunggu 15 menit atau hubungi Pemilik Toko.'},
        };
      }
      writeLocalDb(db);
      return {
        ok: false,
        status: 401,
        storageMode: 'browser',
        data: {error: `Kode OTP salah. Sisa percobaan sebelum terkunci: ${5 - otpRecord.failedAttempts} kali.`},
      };
    }
    const customer = db.customers.find((c) => c.id === otpRecord.customerId);
    if (!customer) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Akun pelanggan tidak ditemukan.'}};
    }
    otpRecord.usedAt = nowIso;
    customer.passcodeHash = await hashLocalPasscode(newPasscode);
    recordLocalAuditLog(
      db,
      {id: customer.id, displayName: customer.name, role: 'PELANGGAN'},
      'RESET_SANDI_PELANGGAN_OTP',
      customer.phone,
      `Pelanggan ${customer.name} mereset sandi via OTP 6 digit`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {reset: true}};
  }

  // --- PUBLIC ---
  if (path === '/api/public/store' && method === 'GET') {
    if (releaseExpiredLocalQrisLocks(db)) {
      writeLocalDb(db);
    }
    const {
      lastBackupAt: _lastBackupAt,
      defaultKasbonLimit: _defaultKasbonLimit,
      maskCustomerPhoneForStaff: _maskCustomerPhoneForStaff,
      npwp,
      ...publicSettingsRest
    } = db.settings;
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        settings: {
          ...publicSettingsRest,
          ...(db.settings.isPkp && npwp ? {npwp} : {}),
        },
        products: db.products.map((p) => ({
          ...p,
          variants: p.variants.map(({costPrice: _c, ...rest}) => rest),
        })),
      },
    };
  }

  if (path === '/api/public/orders' && method === 'POST') {
    if (releaseExpiredLocalQrisLocks(db)) {
      writeLocalDb(db);
    }
    if (db.settings.outsideHoursPolicy === 'BLOCK') {
      const openStatus = parseStoreOpenStatus(db.settings.hours, db.settings.daysOpen);
      if (!openStatus.isOpen) {
        return {
          ok: false,
          status: 403,
          storageMode: 'browser',
          data: {
            error: `Toko sedang tutup (${openStatus.hoursLabel} · ${openStatus.daysLabel}). Pesanan online dibuka kembali saat jam operasional.`,
          },
        };
      }
    }
    const rawIdempotencyKey = String(body.idempotencyKey || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    if (rawIdempotencyKey.length >= 8) {
      const existingOrder = db.orders.find((o) => o.clientRequestId === rawIdempotencyKey);
      if (existingOrder) {
        return {
          ok: true,
          status: 200,
          storageMode: 'browser',
          data: {order: sanitizeOrderForLocalPublic(existingOrder), deduplicated: true},
        };
      }
    }
    const loggedInCustomer = getLocalCustomer(options.headers, db);
    const customerName = String(body.customerName || loggedInCustomer?.name || '').trim();
    const phone = String(body.phone || loggedInCustomer?.phone || '').trim();
    const deliveryMethod = body.deliveryMethod === 'pickup' ? 'pickup' : 'cod';
    const addressNote = String(
      body.addressNote || (deliveryMethod === 'cod' ? loggedInCustomer?.defaultAddress : '') || ''
    ).trim();
    const notes = String(body.notes || '').trim();
    const requestedPay = body.paymentMethod;
    const paymentMethod: PaymentMethod =
      requestedPay === 'QRIS'
        ? 'QRIS'
        : requestedPay === 'TRANSFER'
          ? 'TRANSFER'
          : requestedPay === 'EWALLET'
            ? 'EWALLET'
            : deliveryMethod === 'cod'
              ? 'COD'
              : 'TUNAI';
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (customerName.length < 2 || phone.length < 6) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Nama pemesan dan nomor HP/WhatsApp wajib diisi dengan benar.'},
      };
    }
    if (deliveryMethod === 'cod' && addressNote.length < 4) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Alamat atau patokan pengantaran wajib diisi untuk pesanan COD.'},
      };
    }
    if (rawItems.length === 0) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Keranjang belanja masih kosong.'},
      };
    }

    const verifiedItems: OrderItem[] = [];
    const usedUnitQty = new Map<string, number>();
    const usedWeighedGrams = new Map<string, number>();

    for (const raw of rawItems) {
      const product = db.products.find((p) => p.id === raw.productId);
      const qty = Math.floor(Number(raw.quantity || 0));
      if (!product || qty <= 0 || qty > 100) {
        return {
          ok: false,
          status: 400,
          storageMode: 'browser',
          data: {error: 'Item pesanan tidak valid.'},
        };
      }

      if (raw?.isWeighedItem || (product.sellByWeight && raw?.weightGrams !== undefined)) {
        const primaryVar =
          (raw.variantId ? product.variants.find((v) => v.id === raw.variantId) : undefined) ??
          product.variants[0];
        const pricePerKg = product.pricePerKg ?? primaryVar?.price ?? 0;
        const weightGrams = Math.round(Number(raw?.weightGrams || 0));
        if (!product.sellByWeight || !primaryVar || pricePerKg < 500 || qty > 50) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: `Produk ${product.name} tidak valid untuk pesanan timbang.`},
          };
        }
        if (!Number.isFinite(weightGrams) || weightGrams <= 0 || weightGrams > RETAIL_SCALE_MAX_GRAMS) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {
              error: `Berat timbangan ${product.name} maksimal ${RETAIL_SCALE_MAX_GRAMS / 1000} kg per item untuk belanja online.`,
            },
          };
        }
        const calc = calculatePriceFromGrams({
          grossGrams: weightGrams,
          pricePerKg,
          settings: RETAIL_SCALE_SETTINGS,
        });
        if (!calc.ok) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: calc.error || `Berat timbangan ${product.name} tidak valid.`},
          };
        }
        if (calc.netGrams < 10 || calc.finalSubtotal < 100) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: 'Minimal pembelian barang timbang online adalah 10 gram (min. subtotal Rp 100).'},
          };
        }
        const availableGrams = getVariantStockGrams(primaryVar);
        const weightKey = `${product.id}__${primaryVar.id}`;
        const prevGrams = usedWeighedGrams.get(weightKey) || 0;
        const neededGrams = prevGrams + calc.netGrams * qty;
        if (availableGrams < neededGrams) {
          return {
            ok: false,
            status: 409,
            storageMode: 'browser',
            data: {
              error: `Stok ${product.name} hanya tersisa ${formatGramsSummary(availableGrams).compactWeightLabel}.`,
            },
          };
        }
        usedWeighedGrams.set(weightKey, neededGrams);
        const perKgCost = primaryVar.costPrice ?? Math.round(pricePerKg * 0.85);
        verifiedItems.push({
          productId: product.id,
          productName: product.name,
          variantId: primaryVar.id,
          variantLabel: calc.weightDisplay,
          unitPrice: calc.finalSubtotal,
          costPrice: Math.round((perKgCost * calc.netGrams) / 1000),
          quantity: qty,
          isWeighedItem: true,
          weightGrams: calc.netGrams,
          weightDisplay: calc.weightDisplay,
          pricePerKg,
          rawSubtotalBeforeRounding: calc.rawSubtotal,
        });
        continue;
      }

      const variant = product.variants.find((v) => v.id === raw.variantId);
      if (!variant) {
        return {
          ok: false,
          status: 400,
          storageMode: 'browser',
          data: {error: 'Item pesanan tidak valid.'},
        };
      }
      const unitKey = `${product.id}__${variant.id}`;
      const prevQty = usedUnitQty.get(unitKey) || 0;
      if (variant.stock < prevQty + qty) {
        return {
          ok: false,
          status: 409,
          storageMode: 'browser',
          data: {error: `Stok ${product.name} (${variant.label}) tinggal ${variant.stock}.`},
        };
      }
      usedUnitQty.set(unitKey, prevQty + qty);
      verifiedItems.push({
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        unitPrice: variant.price,
        costPrice: variant.costPrice ?? Math.round(variant.price * 0.85),
        quantity: qty,
      });
    }

    const subtotal = verifiedItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const customerCoords = parseLocalGeoPoint(body.customerCoords);
    const feeInfo = computeDeliveryFeeSummary({
      deliveryMethod,
      subtotal,
      settings: db.settings,
      requestedZone: typeof body.deliveryZone === 'string' ? body.deliveryZone : undefined,
      customerCoords,
    });
    if (feeInfo.outOfRange) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {
          error: `Lokasi pengantaran berjarak ±${feeInfo.distanceKm?.toFixed(1)} km, melebihi batas jarak antar toko (${feeInfo.maxRadiusKm} km). Silakan pilih metode Ambil di Toko.`,
        },
      };
    }

    const now = new Date().toISOString();
    for (const item of verifiedItems) {
      const product = db.products.find((p) => p.id === item.productId)!;
      const variant = product.variants.find((v) => v.id === item.variantId)!;
      applyLocalOrderItemStockDelta(variant, item, -1);
      syncProductAvailability(product);
      db.stockMovements.unshift({
        id: randomId('stk'),
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: item.variantLabel,
        type: 'KELUAR',
        quantityDelta: -item.quantity,
        note: `Pesanan online pelanggan (${customerName})${item.isWeighedItem && item.weightDisplay ? ` · ${item.weightDisplay}` : ''}`,
        actorName: 'Etalase Online',
        createdAt: now,
      });
    }

    db.orderSeq += 1;
    const orderNumber = `DJ-${db.orderSeq}`;
    const deliveryFee = feeInfo.deliveryFee;
    const grandTotal = subtotal + deliveryFee;
    const qris =
      paymentMethod === 'QRIS'
        ? buildOrderQrisInfo({
            orderNumber,
            amount: grandTotal,
            merchantName: db.settings.qrisMerchantName,
            nmid: db.settings.qrisNmid,
            gatewayStatus: 'PENDING',
            nowIso: now,
          })
        : undefined;

    const newOrder: Order = {
      id: randomId('ord'),
      orderNumber,
      source: 'ONLINE',
      customerId: loggedInCustomer?.id ?? null,
      customerName,
      phone,
      deliveryMethod,
      deliveryZone: deliveryMethod === 'cod' ? feeInfo.effectiveZone : undefined,
      addressNote:
        deliveryMethod === 'cod'
          ? addressNote
          : `Ambil langsung di ${db.settings.name} (${db.settings.streetAddress})`,
      notes,
      paymentMethod,
      paymentStatus: paymentMethod === 'QRIS' ? 'MENUNGGU_QRIS' : 'BELUM_BAYAR',
      qris,
      status: 'MENUNGGU',
      items: verifiedItems,
      subtotal,
      deliveryFee,
      total: grandTotal,
      handledBy: '',
      courierName: '',
      customerCoords: deliveryMethod === 'cod' ? customerCoords : null,
      tracking:
        deliveryMethod === 'cod'
          ? {
              checkpoint: 'PERSIAPAN_TOKO',
              locationNote: `Pesanan masuk, menunggu disiapkan di ${db.settings.name}`,
              progressPercent: 15,
              etaMinutes: 25,
              courierCoords: db.settings.storeCoords || null,
              updatedAt: now,
            }
          : undefined,
      whatsappNotifications: [],
      clientRequestId: rawIdempotencyKey.length >= 8 ? rawIdempotencyKey : undefined,
      createdAt: now,
      updatedAt: now,
    };
    db.orders.unshift(newOrder);
    writeLocalDb(db);
    return {
      ok: true,
      status: 201,
      storageMode: 'browser',
      data: {order: sanitizeOrderForLocalPublic(newOrder)},
    };
  }

  if (
    path.startsWith('/api/public/orders/') &&
    path.endsWith('/qris-pay') &&
    method === 'POST'
  ) {
    const orderNumber = path.split('/')[4]?.toUpperCase();
    const loggedInCustomer = getLocalCustomer(options.headers, db);
    const phoneLast4 = String(body.phoneLast4 || '').replace(/\D/g, '').slice(-4);
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    }
    const ownsByToken = loggedInCustomer && doesCustomerOwnLocalOrder(loggedInCustomer, order);
    const ownsByPhone = phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Verifikasi pelanggan tidak cocok.'}};
    }
    if (order.paymentMethod !== 'QRIS' || !order.qris) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Bukan pesanan QRIS.'}};
    }
    if (order.qris.gatewayStatus === 'PAID' || order.paymentStatus === 'LUNAS') {
      return {ok: true, status: 200, storageMode: 'browser', data: {order: sanitizeOrderForLocalPublic(order)}};
    }
    const now = new Date().toISOString();
    if (
      order.qris.gatewayStatus === 'EXPIRED' ||
      Date.now() > new Date(order.qris.expiresAt).getTime()
    ) {
      releaseExpiredLocalQrisLocks(db);
      order.qris.gatewayStatus = 'EXPIRED';
      writeLocalDb(db);
      return {
        ok: false,
        status: 410,
        storageMode: 'browser',
        data: {error: 'QRIS telah kedaluwarsa dan kunci stok sudah dilepas. Silakan buat pesanan baru.'},
      };
    }
    if (order.status === 'DIBATALKAN') {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Pesanan ini sudah dibatalkan sehingga pembayaran QRIS tidak dapat diproses.'},
      };
    }
    order.qris.gatewayStatus = 'PAID';
    order.qris.paidAt = now;
    order.paymentStatus = 'LUNAS';
    order.updatedAt = now;
    if (!db.ledger.some((l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${order.orderNumber}`))) {
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'MASUK',
        category: order.deliveryMethod === 'cod' ? 'Penjualan COD (QRIS)' : 'Penjualan QRIS',
        description: `Pembayaran QRIS #${order.orderNumber} (${order.customerName})`,
        amount: order.total,
        paymentMethod: 'QRIS',
        actorName: 'Payment Gateway QRIS',
        createdAt: now,
      });
    }
    const activeShiftOnPay = db.shifts.find((s) => s.status === 'TERBUKA');
    if (activeShiftOnPay) {
      activeShiftOnPay.qrisSalesTotal += order.total;
    }
    appendLocalWhatsappNotification(db, order, 'QRIS_LUNAS', 'Sistem QRIS Otomatis', db.settings.storeUrl);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order: sanitizeOrderForLocalPublic(order)}};
  }

  if (path === '/api/public/orders/track' && (method === 'GET' || method === 'POST')) {
    if (releaseExpiredLocalQrisLocks(db)) {
      writeLocalDb(db);
    }
    const rawCode = method === 'POST' ? body.code : parsedUrl.searchParams.get('code');
    const rawPhone =
      method === 'POST' ? body.phoneLast4 ?? body.phone : parsedUrl.searchParams.get('phone');
    const code = String(rawCode || '').trim().toUpperCase();
    const phoneSuffix = String(rawPhone || '')
      .replace(/\D/g, '')
      .slice(-4);
    const loggedInCustomer = getLocalCustomer(options.headers, db);
    const order = db.orders.find((o) => {
      if (o.orderNumber.toUpperCase() !== code) return false;
      if (loggedInCustomer && doesCustomerOwnLocalOrder(loggedInCustomer, o)) return true;
      return phoneSuffix.length >= 4 && o.phone.replace(/\D/g, '').endsWith(phoneSuffix);
    });
    if (!order) {
      return {
        ok: false,
        status: 404,
        storageMode: 'browser',
        data: {error: 'Pesanan tidak ditemukan atau 4 digit terakhir nomor HP tidak cocok.'},
      };
    }
    const complaints = db.complaints.filter((c) => c.orderId === order.id);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        storeCoords: db.settings.storeCoords || null,
        order: sanitizeOrderForLocalPublic(order),
        complaints,
      },
    };
  }

  if (
    path.startsWith('/api/public/orders/') &&
    path.endsWith('/cancel') &&
    method === 'POST'
  ) {
    const orderNumber = path.split('/')[4]?.toUpperCase();
    const loggedInCustomer = getLocalCustomer(options.headers, db);
    const phoneLast4 = String(body.phoneLast4 || '').replace(/\D/g, '').slice(-4);
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    }
    const ownsByToken = loggedInCustomer && doesCustomerOwnLocalOrder(loggedInCustomer, order);
    const ownsByPhone = phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Verifikasi pemilik pesanan gagal.'}};
    }
    if (order.status !== 'MENUNGGU') {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Pesanan yang sudah disiapkan atau diantar tidak dapat dibatalkan mandiri.'},
      };
    }
    if (order.paymentStatus === 'LUNAS') {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Pesanan yang sudah dibayar lunas (QRIS) tidak dapat dibatalkan mandiri.'},
      };
    }
    const now = new Date().toISOString();
    order.status = 'DIBATALKAN';
    order.updatedAt = now;
    if (body.reason) {
      order.notes = [order.notes, `Batal pelanggan: ${String(body.reason).trim()}`].filter(Boolean).join(' · ');
    }
    for (const item of order.items) {
      const product = db.products.find((p) => p.id === item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (product && variant) {
        applyLocalOrderItemStockDelta(variant, item, 1);
        syncProductAvailability(product);
        db.stockMovements.unshift({
          id: randomId('stk'),
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantLabel: item.variantLabel || variant.label,
          type: 'MASUK',
          quantityDelta: item.quantity,
          note: `Pembatalan mandiri pelanggan #${order.orderNumber}${item.isWeighedItem && item.weightDisplay ? ` · ${item.weightDisplay}` : ''}`,
          actorName: order.customerName,
          createdAt: now,
        });
      }
    }
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order: sanitizeOrderForLocalPublic(order)}};
  }

  if (path === '/api/public/complaints' && method === 'POST') {
    const loggedInCustomer = getLocalCustomer(options.headers, db);
    const orderNumber = String(body.orderNumber || '').trim().toUpperCase();
    const phoneLast4 = String(body.phoneLast4 || '').replace(/\D/g, '').slice(-4);
    const category = body.category as ComplaintCategory;
    const requestedResolution = body.requestedResolution as ComplaintResolution;
    const description = String(body.description || '').trim();
    if (
      body.evidencePhoto !== undefined &&
      String(body.evidencePhoto).trim() !== '' &&
      !isValidUploadedPhoto(body.evidencePhoto)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto bukti wajib JPG, PNG, atau WebP.'}};
    }
    const evidencePhoto = isValidUploadedPhoto(body.evidencePhoto)
      ? body.evidencePhoto.trim()
      : undefined;
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    }
    const ownsByToken = loggedInCustomer && doesCustomerOwnLocalOrder(loggedInCustomer, order);
    const ownsByPhone = phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Verifikasi pemilik pesanan gagal.'}};
    }
    if (description.length < 8) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Keterangan komplain minimal 8 karakter.'}};
    }
    const hasActiveOrRefunded = db.complaints.some(
      (c) =>
        c.orderId === order.id &&
        (c.status === 'BARU' ||
          c.status === 'DIPROSES' ||
          ((c.status === 'DISETUJUI' || c.status === 'SELESAI') && (c.refundAmount || 0) > 0))
    );
    if (hasActiveOrRefunded) {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Laporan komplain untuk pesanan ini sedang ditangani atau sudah diselesaikan.'},
      };
    }
    db.complaintSeq += 1;
    const now = new Date().toISOString();
    const complaint: ComplaintRecord = {
      id: randomId('cmp'),
      complaintNumber: `KMP-${db.complaintSeq}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: loggedInCustomer?.id ?? order.customerId ?? null,
      customerName: order.customerName,
      phone: order.phone,
      category,
      description,
      evidencePhoto,
      requestedResolution,
      status: 'BARU',
      staffResponse: '',
      handledBy: '',
      createdAt: now,
      updatedAt: now,
    };
    db.complaints.unshift(complaint);
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {complaint}};
  }

  // --- AUTHENTICATED OPS ---
  const user = getLocalAuthUser(options.headers);
  if (!user) {
    return {
      ok: false,
      status: 401,
      storageMode: 'browser',
      data: {error: 'Silakan masuk ke Portal Staf terlebih dahulu.'},
    };
  }

  const isLeadership = user.role === 'PEMILIK' || user.role === 'DIREKTUR';

  if (path === '/api/ops/bootstrap' && method === 'GET') {
    if (releaseExpiredLocalQrisLocks(db)) {
      writeLocalDb(db);
    }
    const role = user.role;
    const canSeeFinancialOverview = isLeadership || role === 'KEUANGAN';
    const totalRevenue = db.ledger.filter((l) => l.type === 'MASUK').reduce((s, l) => s + l.amount, 0);
    const totalExpense = db.ledger.filter((l) => l.type === 'KELUAR').reduce((s, l) => s + l.amount, 0);
    const totalRefundDeductions = db.complaints
      .filter(
        (c) =>
          (c.status === 'DISETUJUI' || c.status === 'SELESAI') &&
          (c.requestedResolution === 'REFUND_DANA' || c.requestedResolution === 'POTONG_TAGIHAN')
      )
      .reduce((sum, c) => sum + Math.max(0, c.refundAmount || 0), 0);

    const estimatedProfit =
      db.orders
        .filter((o) => o.status === 'SELESAI')
        .reduce((os, ord) => {
          const g = ord.items.reduce(
            (is, i) =>
              is +
              (i.unitPrice - (i.costPrice > 0 ? i.costPrice : Math.round(i.unitPrice * 0.85))) *
                i.quantity,
            0
          );
          return os + g - (ord.discountAmount || 0);
        }, 0) - totalRefundDeductions;

    let scopedProducts: Product[] = [];
    if (isLeadership || role === 'GUDANG') {
      scopedProducts = db.products;
    } else if (role === 'KASIR' || role === 'PEMASOK') {
      scopedProducts = db.products.map((p) => ({
        ...p,
        variants: p.variants.map(({costPrice: _c, ...rest}) => rest),
      }));
    }

    const shouldMaskPhone = Boolean(db.settings.maskCustomerPhoneForStaff);
    const storeBaseUrl = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    let scopedOrders: Order[] = [];
    if (isLeadership) scopedOrders = db.orders;
    else if (role === 'KASIR') {
      scopedOrders = db.orders.map((o) => {
        const cleaned = sanitizeOrderForLocalRole(o);
        if (!shouldMaskPhone) return cleaned;
        return {
          ...cleaned,
          waContactLink:
            o.phone.replace(/\D/g, '').length >= 8
              ? buildCourierWhatsappLink({
                  phone: o.phone,
                  customerName: o.customerName,
                  orderNumber: o.orderNumber,
                  courierName: o.handledBy || 'Kasir Toko',
                  addressNote: o.addressNote,
                  total: o.total,
                  paymentMethod: o.paymentMethod,
                  paymentStatus: o.paymentStatus,
                  deliveryMethod: o.deliveryMethod,
                  trigger: o.source === 'POS' ? 'POS_STRUK' : 'DISIAPKAN',
                  storeUrl: storeBaseUrl,
                  storeName: db.settings.name,
                }).waLink
              : undefined,
          phone: maskPhoneCode(o.phone) || (o.phone === '-' ? '-' : 'Disamarkan'),
        };
      });
    } else if (role === 'GUDANG') {
      scopedOrders = db.orders.filter((o) => o.source === 'ONLINE').map(sanitizeOrderForLocalRole);
    } else if (role === 'KURIR') {
      scopedOrders = db.orders
        .filter((o) => o.deliveryMethod === 'cod')
        .map((o) => {
          const cleaned = sanitizeOrderForLocalRole(o);
          if (!shouldMaskPhone && o.status !== 'SELESAI') return cleaned;
          const isCompletedMask = o.status === 'SELESAI' && shouldMaskPhone;
          return {
            ...cleaned,
            waContactLink:
              o.status !== 'SELESAI' && o.phone.replace(/\D/g, '').length >= 8
                ? buildCourierWhatsappLink({
                    phone: o.phone,
                    customerName: o.customerName,
                    orderNumber: o.orderNumber,
                    courierName: o.assignedCourierName || o.courierName || 'Kurir Toko',
                    etaMinutes: o.tracking?.etaMinutes,
                    addressNote: o.addressNote,
                    total: o.total,
                    paymentMethod: o.paymentMethod,
                    paymentStatus: o.paymentStatus,
                    deliveryMethod: o.deliveryMethod,
                    trigger: o.status === 'DISIAPKAN' ? 'DISIAPKAN' : 'DIANTAR',
                    storeUrl: storeBaseUrl,
                    storeName: db.settings.name,
                  }).waLink
                : undefined,
            phone:
              shouldMaskPhone
                ? maskPhoneCode(o.phone) || (o.phone === '-' ? '-' : 'Disamarkan')
                : o.phone,
            addressNote: isCompletedMask ? 'Alamat selesai (disamarkan)' : o.addressNote,
          };
        });
    }

    let scopedSupplierDeliveries: SupplierDelivery[] = [];
    if (isLeadership || role === 'GUDANG' || role === 'KEUANGAN') {
      scopedSupplierDeliveries = db.supplierDeliveries;
    } else if (role === 'PEMASOK') {
      scopedSupplierDeliveries = db.supplierDeliveries.filter((d) => d.supplierId === user.id);
    }

    const fallbackGatewayStatus: WhatsappGatewayPublicStatus = {
      configured: false,
      enabled: false,
      provider: 'META_CLOUD',
      hasEnvToken: false,
      hasSavedToken: false,
    };

    const negativeMarginCount = db.products.reduce(
      (c, p) => c + p.variants.filter((v) => (v.costPrice ?? 0) >= v.price).length,
      0
    );
    const unsettledCodOrders = getLocalUnsettledCodOrders(db);
    const unsettledCodCount = unsettledCodOrders.length;
    const unsettledCodAmount = unsettledCodOrders.reduce((s, o) => s + o.total, 0);

    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        user,
        settings: db.settings,
        whatsappAutoEnabled: false,
        whatsappGatewayStatus: role === 'PEMILIK' ? fallbackGatewayStatus : undefined,
        overview: {
          totalRevenue: canSeeFinancialOverview ? totalRevenue : 0,
          totalExpense: canSeeFinancialOverview ? totalExpense : 0,
          netCash: canSeeFinancialOverview ? totalRevenue - totalExpense : 0,
          estimatedProfit: isLeadership ? estimatedProfit : 0,
          pendingOrdersCount:
            isLeadership || role === 'KASIR' || role === 'GUDANG'
              ? db.orders.filter((o) => o.status === 'MENUNGGU' || o.status === 'DISIAPKAN').length
              : 0,
          activeDeliveriesCount:
            isLeadership || role === 'KURIR'
              ? db.orders.filter((o) => o.deliveryMethod === 'cod' && o.status === 'DIANTAR').length
              : 0,
          lowStockCount:
            isLeadership || role === 'GUDANG' || role === 'PEMASOK'
              ? db.products.reduce((c, p) => c + p.variants.filter((v) => v.stock <= v.minStock).length, 0)
              : 0,
          negativeMarginCount: isLeadership || role === 'GUDANG' ? negativeMarginCount : 0,
          unsettledCodCount:
            canSeeFinancialOverview || role === 'KASIR' || role === 'KURIR' ? unsettledCodCount : 0,
          unsettledCodAmount:
            canSeeFinancialOverview || role === 'KASIR' || role === 'KURIR' ? unsettledCodAmount : 0,
          totalKasbonOutstanding: canSeeFinancialOverview
            ? db.kasbon.reduce((s, k) => s + Math.max(0, k.amountDue - k.totalPaid), 0)
            : 0,
          totalOrders: isLeadership || role === 'KASIR' ? db.orders.length : 0,
          pendingSupplierDeliveriesCount:
            isLeadership || role === 'GUDANG' || role === 'PEMASOK'
              ? db.supplierDeliveries.filter((d) => d.status === 'MENUNGGU_TERIMA').length
              : 0,
          pendingComplaintsCount:
            isLeadership || role === 'KASIR' || role === 'GUDANG'
              ? db.complaints.filter((c) => c.status === 'BARU' || c.status === 'DIPROSES').length
              : 0,
          openShiftsCount:
            isLeadership || role === 'KASIR'
              ? db.shifts.filter((s) => s.status === 'TERBUKA').length
              : 0,
          ...(isLeadership || role === 'KASIR' || role === 'KEUANGAN'
            ? computeLocalTodayClosingBreakdown(db)
            : {}),
        },
        products: scopedProducts,
        orders: scopedOrders,
        stockMovements: isLeadership || role === 'GUDANG' ? db.stockMovements.slice(0, 80) : [],
        ledger: canSeeFinancialOverview ? db.ledger.slice(0, 120) : [],
        kasbon: isLeadership || role === 'KEUANGAN' || role === 'KASIR' ? db.kasbon : [],
        supplierDeliveries: scopedSupplierDeliveries,
        complaints: isLeadership || role === 'KASIR' || role === 'GUDANG' ? db.complaints : [],
        shifts: isLeadership || role === 'KASIR' || role === 'KEUANGAN' ? db.shifts.slice(0, 30) : [],
        auditLogs: isLeadership ? db.auditLogs.slice(0, 80) : [],
        approvalRequests: isLeadership
          ? db.approvalRequests.slice(0, 60)
          : ['KASIR', 'GUDANG', 'KEUANGAN'].includes(role)
            ? db.approvalRequests.filter((r) => r.requestedById === user.id).slice(0, 25)
            : [],
        couriers:
          isLeadership || role === 'KASIR' || role === 'KURIR'
            ? db.staff
                .filter((s) => s.active && s.role === 'KURIR')
                .map(({passcodeHash: _h, ...rest}) => rest)
            : [],
        staff: isLeadership ? db.staff.map(({passcodeHash: _h, ...rest}) => rest) : [],
        customers: isLeadership
          ? db.customers.map(buildCustomerProfileResponse)
          : [],
      },
    };
  }

  if (path === '/api/ops/ledger' && method === 'GET') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    return {ok: true, status: 200, storageMode: 'browser', data: {ledger: db.ledger.slice(0, 120)}};
  }

  if (path === '/api/ops/kasbon' && method === 'GET') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    return {ok: true, status: 200, storageMode: 'browser', data: {kasbon: db.kasbon}};
  }

  if (path.startsWith('/api/ops/customers/') && path.endsWith('/issue-otp') && method === 'POST') {
    if (user.role !== 'PEMILIK') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Hanya Pemilik yang dapat menerbitkan kode OTP pelanggan.'}};
    }
    const customerId = path.split('/')[4];
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Akun pelanggan tidak ditemukan.'}};
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const phoneNorm = normalizePhoneDigits(customer.phone);
    for (const prev of db.customerResetOtps) {
      if (prev.phoneNorm === phoneNorm && !prev.usedAt) prev.usedAt = nowIso;
    }
    const otpCode = generateSixDigitOtp();
    const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
    db.customerResetOtps.unshift({
      id: randomId('otp'),
      customerId: customer.id,
      phoneNorm,
      otpHash: await hashLocalResetOtp(phoneNorm, otpCode),
      expiresAt,
      createdAt: nowIso,
      failedAttempts: 0,
    });
    if (db.customerResetOtps.length > 100) {
      db.customerResetOtps = db.customerResetOtps.slice(0, 100);
    }
    recordLocalAuditLog(
      db,
      user,
      'BUAT_OTP_PELANGGAN',
      customer.phone,
      `Pemilik membuat OTP reset sandi 10 menit a/n ${customer.name}`
    );
    writeLocalDb(db);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        otpCode,
        expiresAt,
        waSent: false,
        customerName: customer.name,
        phone: customer.phone,
      },
    };
  }

  if (path.startsWith('/api/ops/customers/') && path.endsWith('/reset-password') && method === 'PATCH') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const newPasscode = String(body.newPasscode || '');
    if (newPasscode.length < 6) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Kata sandi baru minimal 6 karakter.'}};
    }
    const customerId = path.split('/')[4];
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Akun pelanggan tidak ditemukan.'}};
    }
    const nowIso = new Date().toISOString();
    customer.passcodeHash = await hashLocalPasscode(newPasscode);
    for (const rec of db.customerResetOtps) {
      if (rec.customerId === customer.id && !rec.usedAt) rec.usedAt = nowIso;
    }
    recordLocalAuditLog(
      db,
      user,
      'RESET_SANDI_PELANGGAN_ADMIN',
      customer.phone,
      `Pemilik/Direktur mereset kata sandi akun ${customer.name}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {reset: true, customerName: customer.name}};
  }

  if (path === '/api/ops/me/password' && method === 'PATCH') {
    const currentPasscode = String(body.currentPasscode || '');
    const newPasscode = String(body.newPasscode || '');
    if (newPasscode.length < 6) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Kata sandi baru minimal 6 karakter.'}};
    }
    const staffMember = db.staff.find((s) => s.id === user.id && s.active);
    if (!staffMember) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Akun staf tidak ditemukan.'}};
    }
    if (!(await verifyLocalPasscode(currentPasscode, staffMember.passcodeHash))) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Kata sandi saat ini tidak cocok.'}};
    }
    staffMember.passcodeHash = await hashLocalPasscode(newPasscode);
    recordLocalAuditLog(
      db,
      user,
      'GANTI_SANDI_SENDIRI',
      staffMember.username,
      'Staf memperbarui kata sandi akun sendiri'
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {updated: true}};
  }

  if (path === '/api/ops/settings' && method === 'PATCH') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const parsedCoords = parseLocalGeoPoint(body.storeCoords);
    const isOwner = user.role === 'PEMILIK';
    const nextName = String(body.name ?? db.settings.name).trim();
    const rawMapsUrl = String(body.mapsUrl ?? db.settings.mapsUrl).trim();
    if (body.mapsUrl !== undefined && !isValidLocalHttpOrHttpsUrl(rawMapsUrl)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Tautan Google Maps harus berupa URL http/https yang valid.'}};
    }
    const safeMapsUrl = isValidLocalHttpOrHttpsUrl(rawMapsUrl) ? rawMapsUrl : db.settings.mapsUrl;
    const rawStoreUrl =
      body.storeUrl !== undefined ? String(body.storeUrl).trim() : db.settings.storeUrl || '';
    if (body.storeUrl !== undefined && rawStoreUrl !== '' && !isValidLocalHttpOrHttpsUrl(rawStoreUrl)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'URL Toko harus berupa alamat http/https yang valid.'}};
    }
    const safeStoreUrl = !rawStoreUrl
      ? ''
      : isValidLocalHttpOrHttpsUrl(rawStoreUrl)
        ? rawStoreUrl.replace(/\/+$/, '')
        : db.settings.storeUrl || '';
    const deliveryFee = Math.max(0, Number(body.deliveryFee ?? db.settings.deliveryFee));
    const freeDeliveryMin = Math.max(0, Number(body.freeDeliveryMin ?? db.settings.freeDeliveryMin));
    const outsideDeliveryFee = Math.max(
      0,
      Number(body.outsideDeliveryFee ?? db.settings.outsideDeliveryFee ?? 10000)
    );
    const outsideFreeDeliveryMin = Math.max(
      0,
      Number(body.outsideFreeDeliveryMin ?? db.settings.outsideFreeDeliveryMin ?? 150000)
    );
    const localDeliveryRadiusKm = Math.max(
      0.2,
      Number(body.localDeliveryRadiusKm ?? db.settings.localDeliveryRadiusKm ?? 1.5)
    );
    const maxDeliveryRadiusKm = Math.max(
      0,
      Number(body.maxDeliveryRadiusKm ?? db.settings.maxDeliveryRadiusKm ?? 7)
    );

    const validCategories = new Set<string>(STORE_CATEGORIES);
    const rawPromo = body.promoBanner as Record<string, unknown> | undefined;
    const existingPromo = db.settings.promoBanner ?? DEFAULT_STORE_SETTINGS.promoBanner!;
    const nextPromoBanner =
      rawPromo && typeof rawPromo === 'object'
        ? {
            enabled: Boolean(rawPromo.enabled),
            badge: String(rawPromo.badge ?? existingPromo.badge).trim().slice(0, 40) || 'Promo Hari Ini',
            title: String(rawPromo.title ?? existingPromo.title).trim().slice(0, 140) || existingPromo.title,
            description: String(rawPromo.description ?? existingPromo.description).trim().slice(0, 260),
            ctaLabel: String(rawPromo.ctaLabel ?? existingPromo.ctaLabel).trim().slice(0, 40) || 'Belanja Sekarang',
            targetCategory: validCategories.has(String(rawPromo.targetCategory || ''))
              ? (String(rawPromo.targetCategory) as StoreSettings['promoBanner'] extends infer P
                  ? P extends {targetCategory?: infer C}
                    ? C
                    : never
                  : never)
              : existingPromo.targetCategory || 'Semua',
          }
        : existingPromo;

    if (
      body.heroImage !== undefined &&
      String(body.heroImage).trim() !== '' &&
      !isValidUploadedPhoto(body.heroImage)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Foto banner etalase wajib berupa gambar JPG, PNG, atau WebP.'}};
    }
    const nextHeroImage = isValidUploadedPhoto(body.heroImage)
      ? body.heroImage.trim()
      : db.settings.heroImage;

    if (
      body.logoImage !== undefined &&
      String(body.logoImage).trim() !== '' &&
      !isValidUploadedPhoto(body.logoImage)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Logo toko wajib berupa gambar JPG, PNG, atau WebP.'}};
    }
    const nextLogoImage =
      body.logoImage !== undefined
        ? String(body.logoImage).trim() === ''
          ? ''
          : isValidUploadedPhoto(body.logoImage)
            ? body.logoImage.trim()
            : db.settings.logoImage || ''
        : db.settings.logoImage || '';

    let nextGalleryImages: StoreGalleryItem[] | undefined = db.settings.galleryImages;
    if (Array.isArray(body.galleryImages)) {
      const sanitized: StoreGalleryItem[] = [];
      for (const rawItem of body.galleryImages.slice(0, 12)) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const candidate = rawItem as {
          id?: unknown;
          title?: unknown;
          caption?: unknown;
          image?: unknown;
        };
        if (
          candidate.image !== undefined &&
          String(candidate.image).trim() !== '' &&
          !isValidUploadedPhoto(candidate.image)
        ) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Setiap foto galeri wajib berupa gambar JPG, PNG, atau WebP.'}};
        }
        if (!isValidUploadedPhoto(candidate.image)) continue;
        const title = String(candidate.title || '').trim().slice(0, 80);
        if (!title) continue;
        sanitized.push({
          id:
            String(candidate.id || '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 40) || randomId('gal'),
          title,
          caption: String(candidate.caption || '').trim().slice(0, 180),
          image: candidate.image.trim(),
        });
      }
      nextGalleryImages = sanitized;
    }

    const rawEmail =
      body.email !== undefined
        ? String(body.email).trim()
        : db.settings.email || 'kontak@tokodimasjaya.id';
    if (
      body.email !== undefined &&
      rawEmail !== '' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format alamat email/Gmail toko tidak valid.'}};
    }
    const nextIsPkp =
      typeof body.isPkp === 'boolean' ? body.isPkp : Boolean(db.settings.isPkp);
    const nextNpwp = isOwner
      ? body.npwp !== undefined
        ? String(body.npwp).replace(/[^0-9.\- ]/g, '').trim().slice(0, 32)
        : db.settings.npwp || ''
      : db.settings.npwp || '';

    const requestedTransferBank =
      body.transferBankInfo !== undefined
        ? String(body.transferBankInfo).trim().slice(0, 220)
        : undefined;
    const requestedEwallet =
      body.ewalletInfo !== undefined
        ? String(body.ewalletInfo).trim().slice(0, 220)
        : undefined;
    if (
      !isOwner &&
      ((requestedTransferBank !== undefined &&
        requestedTransferBank !== (db.settings.transferBankInfo || '')) ||
        (requestedEwallet !== undefined &&
          requestedEwallet !== (db.settings.ewalletInfo || '')))
    ) {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {error: 'Informasi rekening bank dan e-wallet toko hanya dapat diubah oleh Pemilik.'},
      };
    }
    const prevBankInfo = db.settings.transferBankInfo || '';
    const prevEwalletInfo = db.settings.ewalletInfo || '';
    const transferBankInfo = isOwner
      ? requestedTransferBank !== undefined
        ? requestedTransferBank
        : prevBankInfo
      : prevBankInfo;
    const ewalletInfo = isOwner
      ? requestedEwallet !== undefined
        ? requestedEwallet
        : prevEwalletInfo
      : prevEwalletInfo;

    const nextStorefrontContent =
      body.storefrontContent !== undefined
        ? sanitizeStorefrontContent(body.storefrontContent, db.settings.storefrontContent)
        : resolveStorefrontContent(db.settings.storefrontContent);

    db.settings = {
      ...db.settings,
      name: nextName.length >= 2 ? nextName : db.settings.name,
      tagline: String(body.tagline ?? db.settings.tagline).trim() || db.settings.tagline,
      streetAddress: String(body.streetAddress ?? db.settings.streetAddress).trim() || db.settings.streetAddress,
      district: String(body.district ?? db.settings.district).trim() || db.settings.district,
      province: String(body.province ?? db.settings.province).trim() || db.settings.province,
      fullAddress: String(body.fullAddress ?? db.settings.fullAddress).trim() || db.settings.fullAddress,
      mapsUrl: safeMapsUrl,
      storeUrl: safeStoreUrl,
      logoImage: nextLogoImage,
      heroImage: nextHeroImage,
      galleryImages: nextGalleryImages,
      hours: String(body.hours || db.settings.hours).trim() || db.settings.hours,
      daysOpen: String(body.daysOpen || db.settings.daysOpen).trim() || db.settings.daysOpen,
      deliveryArea: String(body.deliveryArea || db.settings.deliveryArea).trim() || db.settings.deliveryArea,
      deliveryFee: Number.isFinite(deliveryFee) ? deliveryFee : db.settings.deliveryFee,
      freeDeliveryMin: Number.isFinite(freeDeliveryMin) ? freeDeliveryMin : db.settings.freeDeliveryMin,
      outsideDeliveryFee: Number.isFinite(outsideDeliveryFee)
        ? outsideDeliveryFee
        : db.settings.outsideDeliveryFee ?? 10000,
      outsideFreeDeliveryMin: Number.isFinite(outsideFreeDeliveryMin)
        ? outsideFreeDeliveryMin
        : db.settings.outsideFreeDeliveryMin ?? 150000,
      localDeliveryRadiusKm: Number.isFinite(localDeliveryRadiusKm)
        ? Number(localDeliveryRadiusKm.toFixed(1))
        : db.settings.localDeliveryRadiusKm ?? 1.5,
      maxDeliveryRadiusKm: Number.isFinite(maxDeliveryRadiusKm)
        ? Number(maxDeliveryRadiusKm.toFixed(1))
        : db.settings.maxDeliveryRadiusKm ?? 7,
      whatsappNumber: String(body.whatsappNumber ?? db.settings.whatsappNumber ?? '6285769535733').trim(),
      email: rawEmail,
      isPkp: nextIsPkp,
      npwp: nextNpwp,
      outsideHoursPolicy:
        body.outsideHoursPolicy === 'BLOCK'
          ? 'BLOCK'
          : body.outsideHoursPolicy === 'ALLOW_PREORDER'
            ? 'ALLOW_PREORDER'
            : db.settings.outsideHoursPolicy ?? 'ALLOW_PREORDER',
      maskCustomerPhoneForStaff: isOwner
        ? typeof body.maskCustomerPhoneForStaff === 'boolean'
          ? body.maskCustomerPhoneForStaff
          : Boolean(db.settings.maskCustomerPhoneForStaff)
        : Boolean(db.settings.maskCustomerPhoneForStaff),
      defaultKasbonLimit: isOwner
        ? body.defaultKasbonLimit !== undefined
          ? Math.max(0, Math.round(Number(body.defaultKasbonLimit) || 0))
          : Math.max(0, Number(db.settings.defaultKasbonLimit || 0))
        : Math.max(0, Number(db.settings.defaultKasbonLimit || 0)),
      qrisMerchantName: isOwner
        ? String(body.qrisMerchantName ?? db.settings.qrisMerchantName ?? 'TOKO DIMAS JAYA').trim() ||
          db.settings.qrisMerchantName
        : db.settings.qrisMerchantName,
      qrisNmid: isOwner
        ? String(body.qrisNmid ?? db.settings.qrisNmid ?? 'ID1020260000188').trim() ||
          db.settings.qrisNmid
        : db.settings.qrisNmid,
      transferBankInfo,
      ewalletInfo,
      promoBanner: nextPromoBanner,
      storefrontContent: nextStorefrontContent,
      storeCoords:
        body.storeCoords === null ? null : parsedCoords ?? db.settings.storeCoords ?? null,
    };
    if (isOwner && (transferBankInfo !== prevBankInfo || ewalletInfo !== prevEwalletInfo)) {
      recordLocalAuditLog(
        db,
        user,
        'UBAH_REKENING_TOKO',
        'StoreSettings',
        'Pemilik memperbarui informasi rekening transfer / e-wallet toko'
      );
    }
    recordLocalAuditLog(db, user, 'UBAH_PENGATURAN', 'StoreSettings', 'Perbarui profil, logo, foto etalase, teks beranda, jam buka, ongkir, promo, koordinat, WA & email toko');
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {settings: db.settings}};
  }

  if (path === '/api/ops/warehouse/unit-settings' && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const nextUnitSettings = resolveWarehouseUnitSettings(body);
    db.settings = {
      ...db.settings,
      unitSettings: nextUnitSettings,
    };
    const enabledCount = nextUnitSettings.options.filter((o) => o.enabled).length;
    recordLocalAuditLog(
      db,
      user,
      'ATUR_SATUAN_GUDANG',
      'StoreSettings',
      `Atur ${enabledCount} opsi satuan aktif (default ${nextUnitSettings.defaultSellingMode}, min stok ${nextUnitSettings.defaultMinStock})`
    );
    writeLocalDb(db);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {settings: db.settings, unitSettings: nextUnitSettings},
    };
  }

  if (path === '/api/ops/whatsapp-config' && method === 'PATCH') {
    if (user.role !== 'PEMILIK') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik.'}};
    }
    return {
      ok: false,
      status: 503,
      storageMode: 'browser',
      data: {
        error:
          'Pengiriman API WhatsApp resmi membutuhkan server backend aktif agar token rahasia tetap aman di server.',
      },
    };
  }

  if (path === '/api/ops/whatsapp-config/test' && method === 'POST') {
    if (user.role !== 'PEMILIK') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik.'}};
    }
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        sent: false,
        attempted: false,
        deliveryMode: 'MANUAL_LINK',
        detail:
          'Mode penyimpanan browser lokal aktif — jalankan server backend dan isi token WhatsApp API untuk uji kirim otomatis.',
      },
    };
  }

  if (path === '/api/ops/staff' && method === 'POST') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const displayName = String(body.displayName || '').trim();
    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const role = body.role as DivisionRole;
    const passcode = String(body.passcode || '');
    if (displayName.length < 2 || username.length < 3 || !VALID_ROLES.includes(role) || passcode.length < 6) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Lengkapi nama, username min. 3 karakter, dan sandi min. 6 karakter.'},
      };
    }
    if (user.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(role)) {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {error: 'Direktur hanya dapat membuat akun staf divisi di bawahnya.'},
      };
    }
    if (db.staff.some((s) => s.username.toLowerCase() === username)) {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Username sudah dipakai.'}};
    }
    const member: LocalStaffRecord = {
      id: randomId('stf'),
      username,
      displayName,
      role,
      passcodeHash: await hashLocalPasscode(passcode),
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.staff.push(member);
    recordLocalAuditLog(db, user, 'TAMBAH_STAF', username, `Tambah ${displayName} (${role})`);
    writeLocalDb(db);
    const {passcodeHash: _h, ...publicMember} = member;
    return {ok: true, status: 201, storageMode: 'browser', data: {staff: publicMember}};
  }

  if (path.startsWith('/api/ops/staff/') && method === 'PATCH') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const targetId = path.split('/').pop();
    const target = db.staff.find((s) => s.id === targetId);
    if (!target) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Staf tidak ditemukan.'}};
    }
    if (user.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(target.role)) {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {error: 'Direktur tidak dapat mengubah akun Pemilik atau Direktur.'},
      };
    }
    const nextActive = typeof body.active === 'boolean' ? body.active : target.active;
    const nextRole =
      body.role && VALID_ROLES.includes(body.role) ? (body.role as DivisionRole) : target.role;
    const activeOwnerCount = db.staff.filter((s) => s.role === 'PEMILIK' && s.active).length;

    if (target.id === user.id && !nextActive) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Tidak dapat menonaktifkan akun Anda yang sedang aktif.'}};
    }
    if (target.role === 'PEMILIK' && target.active && activeOwnerCount <= 1) {
      if (!nextActive) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Minimal satu akun Pemilik aktif harus tetap tersedia.'}};
      }
      if (nextRole !== 'PEMILIK') {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Tidak dapat menurunkan divisi akun Pemilik aktif terakhir.'}};
      }
    }

    if (typeof body.active === 'boolean') target.active = nextActive;
    if (body.role && VALID_ROLES.includes(body.role)) {
      if (user.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(body.role)) {
        return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses role ditolak.'}};
      }
      target.role = nextRole;
    }
    if (typeof body.displayName === 'string') {
      const nextName = body.displayName.trim();
      if (nextName.length < 2) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Nama staf minimal 2 karakter.'}};
      }
      target.displayName = nextName;
    }
    if (typeof body.username === 'string') {
      const nextUsername = body.username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '');
      if (nextUsername.length < 3) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Username minimal 3 karakter.'}};
      }
      if (db.staff.some((s) => s.id !== target.id && s.username.toLowerCase() === nextUsername)) {
        return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Username sudah dipakai.'}};
      }
      target.username = nextUsername;
    }
    if (typeof body.passcode === 'string' && body.passcode.length >= 6) {
      target.passcodeHash = await hashLocalPasscode(body.passcode);
    }
    recordLocalAuditLog(db, user, 'UBAH_STAF', target.username, `Update ${target.displayName}`);
    writeLocalDb(db);
    const {passcodeHash: _h, ...publicMember} = target;
    return {ok: true, status: 200, storageMode: 'browser', data: {staff: publicMember}};
  }

  if (path.startsWith('/api/ops/staff/') && method === 'DELETE') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const targetId = path.split('/').pop();
    const idx = db.staff.findIndex((s) => s.id === targetId);
    if (idx === -1) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Staf tidak ditemukan.'}};
    }
    const target = db.staff[idx];
    if (target.id === user.id) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Tidak dapat menghapus akun sendiri.'}};
    }
    if (user.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(target.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Direktur tidak dapat menghapus akun Pemilik atau Direktur.'}};
    }
    if (target.role === 'PEMILIK' && db.staff.filter((s) => s.role === 'PEMILIK' && s.active).length <= 1) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Minimal satu akun Pemilik aktif harus tersedia.'}};
    }
    db.staff.splice(idx, 1);
    recordLocalAuditLog(db, user, 'HAPUS_STAF', target.username, `Hapus ${target.displayName}`);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {deletedId: target.id}};
  }

  if (path === '/api/ops/pos' && method === 'POST') {
    if (!isLeadership && user.role !== 'KASIR') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Kasir / Pimpinan.'}};
    }
    if (releaseExpiredLocalQrisLocks(db)) {
      writeLocalDb(db);
    }
    const customerName = String(body.customerName || 'Pembeli Toko').trim();
    const phone = String(body.phone || '-').trim();
    const paymentMethod = (body.paymentMethod || 'TUNAI') as PaymentMethod;
    const notes = String(body.notes || '').trim();
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Belum ada barang di daftar kasir.'}};
    }
    if (paymentMethod === 'KASBON' && customerName === 'Pembeli Toko') {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Nama pelanggan wajib diisi jika menggunakan metode Bon / Kasbon.'},
      };
    }
    const verifiedItems: OrderItem[] = [];
    const usedUnitQty = new Map<string, number>();
    const usedWeighedGrams = new Map<string, number>();

    for (const raw of rawItems) {
      if (raw?.isWeighedItem) {
        const linkedProductId = String(raw?.productId || '').trim();
        const linkedProduct =
          linkedProductId && linkedProductId !== 'scale-manual'
            ? db.products.find((p) => p.id === linkedProductId)
            : undefined;
        const linkedVar = linkedProduct?.variants[0];

        const productName = (
          linkedProduct ? linkedProduct.name : String(raw?.productName || '').trim()
        ).slice(0, 100);
        const weightGrams = Math.round(Number(raw?.weightGrams || 0));
        const tareGrams = Math.max(0, Math.round(Number(raw?.tareGrams || 0)));
        const requestedPricePerKg = Math.round(Number(raw?.pricePerKg || 0));
        const catalogPricePerKg =
          linkedProduct && linkedProduct.sellByWeight
            ? linkedProduct.pricePerKg ?? linkedVar?.price ?? 0
            : 0;
        const pricePerKg =
          linkedProduct && catalogPricePerKg >= 500 && !isLeadership
            ? catalogPricePerKg
            : requestedPricePerKg || catalogPricePerKg;
        const roundingStep = (
          ['NONE', '100', '500'].includes(raw?.roundingStep) ? raw.roundingStep : '100'
        ) as RoundingStep;
        const roundingDirection = (
          ['NEAREST', 'UP', 'DOWN'].includes(raw?.roundingDirection)
            ? raw.roundingDirection
            : 'NEAREST'
        ) as RoundingDirection;
        const requestedMax = Math.round(Number(raw?.maxGrams || DEFAULT_SCALE_SETTINGS.maxGrams));
        const maxGrams = Math.min(100_000_000, Math.max(1000, requestedMax));
        const customWeightDisplay = String(raw?.weightDisplay || '').trim().slice(0, 80);

        if (productName.length < 2) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: 'Nama barang timbang minimal 2 karakter.'},
          };
        }

        const calc = calculatePriceFromGrams({
          grossGrams: weightGrams + tareGrams,
          tareGrams,
          pricePerKg,
          settings: {
            ...DEFAULT_SCALE_SETTINGS,
            roundingStep,
            roundingDirection,
            maxGrams,
          },
          customWeightDisplay: customWeightDisplay || undefined,
        });

        if (!calc.ok) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: calc.error || 'Data timbangan tidak valid.'},
          };
        }

        let finalSubtotal = calc.finalSubtotal;
        const fromNominalRupiah = Math.round(Number(raw?.fromNominalRupiah || 0));
        if (fromNominalRupiah > 0 && finalSubtotal > fromNominalRupiah) {
          const downRounded = applyPriceRounding(calc.rawSubtotal, roundingStep, 'DOWN');
          finalSubtotal = downRounded <= fromNominalRupiah ? downRounded : calc.rawSubtotal;
        }
        if (finalSubtotal <= 0) {
          finalSubtotal = calc.rawSubtotal;
        }
        if (finalSubtotal <= 0) {
          return {
            ok: false,
            status: 400,
            storageMode: 'browser',
            data: {error: 'Subtotal item timbang harus lebih dari Rp 0.'},
          };
        }

        if (linkedProduct && linkedVar) {
          const availableGrams = getVariantStockGrams(linkedVar);
          const weightKey = `${linkedProduct.id}__${linkedVar.id}`;
          const prevGrams = usedWeighedGrams.get(weightKey) || 0;
          const neededGrams = prevGrams + calc.netGrams;
          if (availableGrams < neededGrams) {
            return {
              ok: false,
              status: 409,
              storageMode: 'browser',
              data: {
                error: `Stok ${linkedProduct.name} hanya tersisa ${formatGramsSummary(availableGrams).compactWeightLabel}.`,
              },
            };
          }
          usedWeighedGrams.set(weightKey, neededGrams);
        }

        verifiedItems.push({
          productId: linkedProduct ? linkedProduct.id : 'scale-manual',
          productName,
          variantId: linkedVar ? linkedVar.id : 'weighed',
          variantLabel: calc.weightDisplay,
          unitPrice: finalSubtotal,
          costPrice: linkedVar?.costPrice
            ? Math.round((linkedVar.costPrice * calc.netGrams) / 1000)
            : Math.round(finalSubtotal * 0.85),
          quantity: 1,
          isWeighedItem: true,
          weightGrams: calc.netGrams,
          weightDisplay: calc.weightDisplay,
          pricePerKg: calc.pricePerKg,
          rawSubtotalBeforeRounding: calc.rawSubtotal,
        });
        continue;
      }

      const product = db.products.find((p) => p.id === raw.productId);
      const variant = product?.variants.find((v) => v.id === raw.variantId);
      const qty = Math.floor(Number(raw.quantity || 0));
      if (!product || !variant || qty <= 0) {
        return {
          ok: false,
          status: 400,
          storageMode: 'browser',
          data: {error: 'Item kasir tidak valid.'},
        };
      }
      const unitKey = `${product.id}__${variant.id}`;
      const prevQty = usedUnitQty.get(unitKey) || 0;
      if (variant.stock < prevQty + qty) {
        return {
          ok: false,
          status: 409,
          storageMode: 'browser',
          data: {error: `Stok ${product.name} (${variant.label}) tinggal ${variant.stock}.`},
        };
      }
      usedUnitQty.set(unitKey, prevQty + qty);
      verifiedItems.push({
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        unitPrice: variant.price,
        costPrice: variant.costPrice ?? Math.round(variant.price * 0.85),
        quantity: qty,
      });
    }

    const subtotal = verifiedItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const discountAmount = Math.min(subtotal, Math.max(0, Math.round(Number(body.discountAmount || 0))));
    const total = Math.max(0, subtotal - discountAmount);

    let matchedCustomerLimit = 0;
    if (paymentMethod === 'KASBON') {
      const standing = getLocalCustomerKasbonStanding(db, customerName, phone);
      matchedCustomerLimit = standing.effectiveLimit;
      const canOverride = isLeadership && Boolean(body.overrideCreditLimit);
      if (standing.effectiveLimit > 0 && standing.existingRemaining + total > standing.effectiveLimit && !canOverride) {
        return {
          ok: false,
          status: 409,
          storageMode: 'browser',
          data: {
            error: `Total kasbon a/n ${customerName} (${(standing.existingRemaining + total).toLocaleString('id-ID')}) melebihi batas kredit Rp ${standing.effectiveLimit.toLocaleString('id-ID')}. Minta persetujuan Pemilik/Direktur atau lunasi sebagian bon dahulu.`,
            code: 'KASBON_LIMIT_EXCEEDED',
            existingRemaining: standing.existingRemaining,
            effectiveLimit: standing.effectiveLimit,
          },
        };
      }
    }

    const now = new Date().toISOString();
    for (const item of verifiedItems) {
      if (item.isWeighedItem) {
        const product =
          item.productId !== 'scale-manual'
            ? db.products.find((p) => p.id === item.productId)
            : undefined;
        const variant = product?.variants.find((v) => v.id === item.variantId) ?? product?.variants[0];
        if (product && variant && item.weightGrams) {
          applyLocalOrderItemStockDelta(variant, item, -1);
          syncProductAvailability(product);
          db.stockMovements.unshift({
            id: randomId('stk'),
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            variantLabel: item.variantLabel,
            type: 'KELUAR',
            quantityDelta: -1,
            note: `Penjualan timbang kasir (${customerName}) · ${item.weightDisplay || item.variantLabel}`,
            actorName: user.displayName,
            createdAt: now,
          });
        }
        continue;
      }
      const product = db.products.find((p) => p.id === item.productId)!;
      const variant = product.variants.find((v) => v.id === item.variantId)!;
      variant.stock -= item.quantity;
      syncProductAvailability(product);
      db.stockMovements.unshift({
        id: randomId('stk'),
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        type: 'KELUAR',
        quantityDelta: -item.quantity,
        note: `Penjualan kasir (${customerName})`,
        actorName: user.displayName,
        createdAt: now,
      });
    }

    db.orderSeq += 1;
    const orderNumber = `DJ-${db.orderSeq}`;
    const qris =
      paymentMethod === 'QRIS'
        ? buildOrderQrisInfo({
            orderNumber,
            amount: Math.max(100, total),
            merchantName: db.settings.qrisMerchantName,
            nmid: db.settings.qrisNmid,
            gatewayStatus: 'PAID',
            nowIso: now,
          })
        : undefined;

    const rawCashPaid = Math.max(0, Math.round(Number(body.cashPaid || 0)));
    const effectiveCashPaid =
      paymentMethod === 'TUNAI'
        ? rawCashPaid >= total
          ? rawCashPaid
          : total
        : undefined;
    const changeDue =
      paymentMethod === 'TUNAI' && effectiveCashPaid !== undefined
        ? Math.max(0, effectiveCashPaid - total)
        : undefined;

    const posOrder: Order = {
      id: randomId('ord'),
      orderNumber,
      source: 'POS',
      customerName,
      phone,
      deliveryMethod: 'instore',
      addressNote: 'Belanja langsung di Toko Dimas Jaya',
      notes,
      paymentMethod,
      paymentStatus: paymentMethod === 'KASBON' ? 'KASBON' : 'LUNAS',
      qris,
      discountAmount,
      status: 'SELESAI',
      items: verifiedItems,
      subtotal,
      deliveryFee: 0,
      total,
      cashPaid: effectiveCashPaid,
      changeDue,
      handledBy: user.displayName,
      courierName: '',
      createdAt: now,
      updatedAt: now,
    };
    db.orders.unshift(posOrder);

    if (paymentMethod === 'KASBON') {
      const rawDue = String(body.kasbonDueDate || '').trim();
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : undefined;
      db.kasbon.unshift({
        id: randomId('ksb'),
        customerName,
        phone,
        address: notes || 'Warga Gunung Batin Udik',
        amountDue: total,
        totalPaid: 0,
        creditLimit: matchedCustomerLimit > 0 ? matchedCustomerLimit : undefined,
        dueDate,
        note: `Bon Kasir #${orderNumber}`,
        updatedAt: now,
      });
    } else {
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'MASUK',
        category: 'Penjualan Toko',
        description: `Kasir #${orderNumber} (${customerName})`,
        amount: total,
        paymentMethod,
        actorName: user.displayName,
        createdAt: now,
      });
      const activeShift =
        db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
        db.shifts.find((s) => s.status === 'TERBUKA');
      if (activeShift) {
        if (paymentMethod === 'QRIS' || paymentMethod === 'TRANSFER' || paymentMethod === 'EWALLET') {
          activeShift.qrisSalesTotal += total;
        } else {
          activeShift.expectedCash += total;
        }
      }
    }
    recordLocalAuditLog(
      db,
      user,
      'TRANSAKSI_POS',
      orderNumber,
      `POS ${paymentMethod} Rp ${total.toLocaleString('id-ID')} (${customerName})${changeDue ? ` · Kembali Rp ${changeDue.toLocaleString('id-ID')}` : ''}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {order: posOrder}};
  }

  if (path === '/api/ops/shifts/open' && method === 'POST') {
    if (!isLeadership && user.role !== 'KASIR') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    if (db.shifts.some((s) => s.status === 'TERBUKA' && s.cashierId === user.id)) {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: 'Anda masih memiliki shift kasir yang terbuka. Tutup shift Anda terlebih dahulu.'},
      };
    }
    const openingCash = Math.max(0, Math.round(Number(body.openingCash || 0)));
    const shift: CashierShift = {
      id: randomId('shf'),
      cashierId: user.id,
      cashierName: user.displayName,
      openedAt: new Date().toISOString(),
      openingCash,
      expectedCash: openingCash,
      qrisSalesTotal: 0,
      note: String(body.note || 'Buka laci kasir'),
      status: 'TERBUKA',
    };
    db.shifts.unshift(shift);
    recordLocalAuditLog(
      db,
      user,
      'BUKA_SHIFT',
      shift.id,
      `Modal awal laci Rp ${openingCash.toLocaleString('id-ID')}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {shift}};
  }

  if (path === '/api/ops/shifts/close' && method === 'POST') {
    if (!isLeadership && user.role !== 'KASIR') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const requestedShiftId = String(body.shiftId || '').trim();
    const shift = requestedShiftId
      ? db.shifts.find((s) => s.id === requestedShiftId && s.status === 'TERBUKA')
      : db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
        (isLeadership ? db.shifts.find((s) => s.status === 'TERBUKA') : undefined);
    if (!shift) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Tidak ada shift kasir Anda yang sedang terbuka.'}};
    }
    if (!isLeadership && shift.cashierId !== user.id) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Kasir hanya dapat menutup shift miliknya sendiri.'}};
    }
    const countedCash = Math.max(0, Math.round(Number(body.countedCash ?? shift.expectedCash)));
    shift.countedCash = countedCash;
    shift.discrepancy = countedCash - shift.expectedCash;
    shift.closedAt = new Date().toISOString();
    shift.status = 'DITUTUP';
    if (body.note) shift.note = `${shift.note} · Tutup: ${String(body.note)}`;
    recordLocalAuditLog(
      db,
      user,
      'TUTUP_SHIFT',
      shift.id,
      `Fisik laci Rp ${countedCash.toLocaleString('id-ID')} (selisih ${shift.discrepancy})`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {shift}};
  }

  if (path.startsWith('/api/ops/orders/') && path.endsWith('/status') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG', 'KURIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const orderId = path.split('/')[4];
    const nextStatus = body.status as OrderStatus;
    const validStatuses: OrderStatus[] = [
      'MENUNGGU',
      'DISIAPKAN',
      'DIANTAR',
      'SELESAI',
      'DIBATALKAN',
    ];
    if (!validStatuses.includes(nextStatus)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Status pesanan tidak valid.'}};
    }
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    }
    const prevStatus = order.status;
    if (prevStatus === nextStatus) {
      return {ok: true, status: 200, storageMode: 'browser', data: {order}};
    }
    if (prevStatus === 'DIBATALKAN' || prevStatus === 'SELESAI') {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: `Pesanan berstatus ${prevStatus} sudah final dan tidak dapat diubah lagi.`},
      };
    }
    if (user.role === 'GUDANG' && (order.source !== 'ONLINE' || prevStatus !== 'MENUNGGU' || nextStatus !== 'DISIAPKAN')) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Gudang hanya menyiapkan pesanan online.'}};
    }
    if (
      user.role === 'KURIR' &&
      (order.deliveryMethod !== 'cod' || !['DIANTAR', 'SELESAI'].includes(nextStatus))
    ) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Kurir hanya menangani pesanan COD.'}};
    }
    if (user.role === 'KASIR' && (nextStatus === 'DIANTAR' || (nextStatus === 'SELESAI' && order.deliveryMethod === 'cod'))) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Pengantaran COD ditangani Divisi Kurir.'}};
    }
    if (
      user.role === 'KASIR' &&
      nextStatus === 'DIBATALKAN' &&
      (order.paymentStatus === 'LUNAS' || order.paymentMethod === 'KASBON')
    ) {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {
          error: 'Pembatalan transaksi yang sudah LUNAS / KASBON oleh Kasir memerlukan persetujuan Pemilik atau Direktur.',
          requiresApproval: true,
        },
      };
    }
    const now = new Date().toISOString();
    order.status = nextStatus;
    order.updatedAt = now;
    if (!order.handledBy) {
      order.handledBy = user.displayName;
    }
    if (nextStatus === 'DIANTAR' || (nextStatus === 'SELESAI' && order.deliveryMethod === 'cod')) {
      order.courierName = order.courierName || user.displayName;
    }
    const hasCustomerPhone = order.phone.replace(/\D/g, '').length >= 8;
    if (order.deliveryMethod === 'cod') {
      if (nextStatus === 'DISIAPKAN') {
        order.tracking = {
          checkpoint: 'PERSIAPAN_TOKO',
          locationNote: `Barang sedang dikemas di ${db.settings.name}`,
          progressPercent: 25,
          etaMinutes: order.tracking?.etaMinutes ?? 20,
          courierCoords: order.tracking?.courierCoords ?? db.settings.storeCoords ?? null,
          updatedAt: now,
        };
        if (hasCustomerPhone) {
          appendLocalWhatsappNotification(db, order, 'DISIAPKAN', user.displayName, db.settings.storeUrl);
        }
      } else if (nextStatus === 'DIANTAR') {
        order.tracking = {
          checkpoint: 'MENUJU_LOKASI',
          locationNote:
            order.tracking?.locationNote || 'Kurir berangkat dari toko menuju lokasi pelanggan',
          progressPercent: Math.max(55, order.tracking?.progressPercent ?? 55),
          etaMinutes: order.tracking?.etaMinutes ?? 12,
          courierCoords: order.tracking?.courierCoords ?? db.settings.storeCoords ?? null,
          updatedAt: now,
        };
        if (hasCustomerPhone) {
          appendLocalWhatsappNotification(db, order, 'DIANTAR', user.displayName, db.settings.storeUrl);
        }
      } else if (nextStatus === 'SELESAI') {
        if (
          body.proofPhoto !== undefined &&
          String(body.proofPhoto).trim() !== '' &&
          !isValidUploadedPhoto(body.proofPhoto)
        ) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto bukti serah wajib JPG, PNG, atau WebP.'}};
        }
        const uploadedProofPhoto = isValidUploadedPhoto(body.proofPhoto)
          ? body.proofPhoto.trim()
          : order.tracking?.proofPhoto;
        order.tracking = {
          checkpoint: 'SUDAH_TIBA',
          locationNote: 'Kurir sudah tiba & pesanan COD selesai diserahkan',
          progressPercent: 100,
          etaMinutes: 0,
          proofNote: String(body.proofNote || order.tracking?.proofNote || '').trim() || undefined,
          proofPhoto: uploadedProofPhoto,
          courierCoords:
            order.customerCoords ?? order.tracking?.courierCoords ?? db.settings.storeCoords ?? null,
          updatedAt: now,
        };
      }
    } else if (nextStatus === 'DISIAPKAN' && hasCustomerPhone) {
      appendLocalWhatsappNotification(db, order, 'DISIAPKAN', user.displayName, db.settings.storeUrl);
    }
    if (nextStatus === 'DIBATALKAN') {
      const wasPaidBeforeCancel = order.paymentStatus === 'LUNAS';
      if (order.qris && order.qris.gatewayStatus === 'PENDING') {
        order.qris.gatewayStatus = 'EXPIRED';
      }
      if (wasPaidBeforeCancel) {
        const isUnsettledCashCod =
          order.deliveryMethod === 'cod' &&
          order.paymentMethod !== 'QRIS' &&
          order.paymentMethod !== 'TRANSFER' &&
          order.paymentMethod !== 'EWALLET' &&
          order.paymentMethod !== 'KASBON' &&
          !isLocalCodOrderSettledInStore(db, order);
        order.paymentStatus = 'BELUM_BAYAR';
        if (isUnsettledCashCod) {
          order.codCollectedAt = undefined;
        } else {
          const refundDesc = `Pengembalian Pembatalan #${order.orderNumber}`;
          if (
            db.ledger.some((l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${order.orderNumber}`)) &&
            !db.ledger.some(
              (l) =>
                l.type === 'KELUAR' &&
                (l.category === 'Pembatalan Pesanan' || l.category === 'Pembatalan / Refund Pesanan') &&
                hasLocalLedgerTag(l.description, `#${order.orderNumber}`)
            )
          ) {
            db.ledger.unshift({
              id: randomId('ldg'),
              type: 'KELUAR',
              category: 'Pembatalan / Refund Pesanan',
              description: `${refundDesc} (${order.customerName})`,
              amount: order.total,
              paymentMethod: order.paymentMethod,
              actorName: user.displayName,
              createdAt: now,
            });
          }
          const activeShiftOnCancel =
            db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
            db.shifts.find((s) => s.status === 'TERBUKA');
          if (activeShiftOnCancel) {
            if (
              order.paymentMethod === 'QRIS' ||
              order.paymentMethod === 'TRANSFER' ||
              order.paymentMethod === 'EWALLET'
            ) {
              activeShiftOnCancel.qrisSalesTotal = Math.max(0, activeShiftOnCancel.qrisSalesTotal - order.total);
            } else if (order.paymentMethod === 'TUNAI' || order.paymentMethod === 'COD') {
              activeShiftOnCancel.expectedCash = Math.max(0, activeShiftOnCancel.expectedCash - order.total);
            }
          }
        }
      }
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        const variant = product?.variants.find((v) => v.id === item.variantId);
        if (product && variant) {
          applyLocalOrderItemStockDelta(variant, item, 1);
          syncProductAvailability(product);
          db.stockMovements.unshift({
            id: randomId('stk'),
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            variantLabel: item.variantLabel || variant.label,
            type: 'MASUK',
            quantityDelta: item.quantity,
            note: `Pembatalan pesanan #${order.orderNumber}${item.isWeighedItem && item.weightDisplay ? ` · ${item.weightDisplay}` : ''}`,
            actorName: user.displayName,
            createdAt: now,
          });
        }
      }
    }
    if (nextStatus === 'SELESAI') {
      const wasPaidBeforeCompletion = order.paymentStatus === 'LUNAS';
      order.paymentStatus = 'LUNAS';
      if (order.qris && order.qris.gatewayStatus === 'PENDING') {
        order.qris.gatewayStatus = 'PAID';
        order.qris.paidAt = now;
      }
      const isCashCodDelivery =
        order.deliveryMethod === 'cod' &&
        order.paymentMethod !== 'QRIS' &&
        order.paymentMethod !== 'TRANSFER' &&
        order.paymentMethod !== 'EWALLET' &&
        order.paymentMethod !== 'KASBON';
      if (isCashCodDelivery) {
        order.codCollectedAt = order.codCollectedAt || now;
      } else {
        const alreadyLogged = db.ledger.some(
          (l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${order.orderNumber}`)
        );
        if (!wasPaidBeforeCompletion && !alreadyLogged) {
          db.ledger.unshift({
            id: randomId('ldg'),
            type: 'MASUK',
            category:
              order.paymentMethod === 'TRANSFER'
                ? 'Penjualan Transfer Bank'
                : order.paymentMethod === 'EWALLET'
                  ? 'Penjualan E-Wallet'
                  : 'Penjualan Toko',
            description: `Pesanan #${order.orderNumber} (${order.customerName})`,
            amount: order.total,
            paymentMethod: order.paymentMethod,
            actorName: user.displayName,
            createdAt: now,
          });
          const activeShift =
            db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
            db.shifts.find((s) => s.status === 'TERBUKA');
          if (activeShift) {
            if (
              order.paymentMethod === 'QRIS' ||
              order.paymentMethod === 'TRANSFER' ||
              order.paymentMethod === 'EWALLET'
            ) {
              activeShift.qrisSalesTotal += order.total;
            } else if (order.paymentMethod === 'TUNAI') {
              activeShift.expectedCash += order.total;
            }
          }
        }
      }
      if (order.source === 'ONLINE' && hasCustomerPhone) {
        appendLocalWhatsappNotification(db, order, 'SELESAI', user.displayName, db.settings.storeUrl);
      }
    }
    recordLocalAuditLog(
      db,
      user,
      nextStatus === 'DIBATALKAN' ? 'BATAL_PESANAN_STAF' : 'UBAH_STATUS_PESANAN',
      order.orderNumber,
      `${prevStatus} -> ${nextStatus} (${order.customerName})`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order}};
  }

  if (
    path.startsWith('/api/ops/orders/') &&
    path.endsWith('/delivery-fee') &&
    method === 'PATCH'
  ) {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const orderId = path.split('/')[4];
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    if (order.deliveryMethod !== 'cod') {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Penyesuaian ongkir hanya berlaku untuk pesanan antar COD.'}};
    }
    if (order.status === 'SELESAI' || order.status === 'DIBATALKAN') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: `Pesanan berstatus ${order.status} tidak dapat diubah ongkirnya.`}};
    }
    if (order.paymentStatus === 'LUNAS') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Pesanan lunas tidak dapat diubah ongkirnya.'}};
    }
    const nextFee = Math.round(Number(body.deliveryFee));
    if (!Number.isFinite(nextFee) || nextFee < 0 || nextFee > 250000) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Nominal ongkir harus antara Rp 0 s.d. Rp 250.000.'}};
    }
    const prevFee = order.deliveryFee;
    order.deliveryFee = nextFee;
    order.total = Math.max(0, order.subtotal + nextFee - (order.discountAmount || 0));
    const now = new Date().toISOString();
    order.updatedAt = now;
    if (order.paymentMethod === 'QRIS' && order.qris && order.qris.gatewayStatus === 'PENDING') {
      order.qris = buildOrderQrisInfo({
        orderNumber: order.orderNumber,
        amount: order.total,
        merchantName: db.settings.qrisMerchantName,
        nmid: db.settings.qrisNmid,
        gatewayStatus: 'PENDING',
        nowIso: now,
      });
    }
    recordLocalAuditLog(
      db,
      user,
      'UBAH_ONGKIR',
      order.orderNumber,
      `Ongkir disesuaikan Rp ${prevFee.toLocaleString('id-ID')} -> Rp ${nextFee.toLocaleString('id-ID')}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order}};
  }

  if (
    path.startsWith('/api/ops/orders/') &&
    (path.endsWith('/confirm-payment') || path.endsWith('/qris-confirm')) &&
    method === 'PATCH'
  ) {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const orderId = path.split('/')[4];
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    if (!['QRIS', 'TRANSFER', 'EWALLET'].includes(order.paymentMethod)) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Konfirmasi ini untuk pesanan non-tunai (QRIS / Transfer / E-Wallet).'},
      };
    }
    if (order.status === 'DIBATALKAN') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Pesanan sudah dibatalkan dan tidak dapat dikonfirmasi lunas.'}};
    }
    const now = new Date().toISOString();
    const wasAlreadyPaid = order.paymentStatus === 'LUNAS';
    order.paymentStatus = 'LUNAS';
    order.updatedAt = now;
    if (order.qris) {
      order.qris.gatewayStatus = 'PAID';
      order.qris.paidAt = now;
    }
    if (!db.ledger.some((l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${order.orderNumber}`))) {
      const catLabel =
        order.paymentMethod === 'TRANSFER'
          ? 'Penjualan Transfer Bank'
          : order.paymentMethod === 'EWALLET'
            ? 'Penjualan E-Wallet'
            : 'Penjualan QRIS';
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'MASUK',
        category: catLabel,
        description: `Verifikasi ${order.paymentMethod} #${order.orderNumber} (${order.customerName})`,
        amount: order.total,
        paymentMethod: order.paymentMethod,
        actorName: user.displayName,
        createdAt: now,
      });
    }
    if (!wasAlreadyPaid) {
      const activeShiftOnConfirm =
        db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
        db.shifts.find((s) => s.status === 'TERBUKA');
      if (activeShiftOnConfirm) {
        activeShiftOnConfirm.qrisSalesTotal += order.total;
      }
      if (order.phone.replace(/\D/g, '').length >= 8) {
        appendLocalWhatsappNotification(db, order, 'QRIS_LUNAS', user.displayName, db.settings.storeUrl);
      }
    }
    recordLocalAuditLog(
      db,
      user,
      'KONFIRMASI_BAYAR',
      order.orderNumber,
      `Verifikasi ${order.paymentMethod} Lunas Rp ${order.total.toLocaleString('id-ID')}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order}};
  }

  if (path.startsWith('/api/ops/orders/') && path.endsWith('/whatsapp') && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KURIR', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const orderId = path.split('/')[4];
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan tidak ditemukan.'}};
    const notification = appendLocalWhatsappNotification(
      db,
      order,
      body.trigger || 'DIANTAR',
      user.displayName,
      db.settings.storeUrl
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {notification, order}};
  }

  if (path.startsWith('/api/ops/orders/') && path.endsWith('/assign-courier') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Kasir / Pimpinan.'}};
    }
    const orderId = path.split('/')[4];
    const order = db.orders.find((o) => o.id === orderId);
    if (!order || order.deliveryMethod !== 'cod') {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan COD tidak ditemukan.'}};
    }
    const courierId = String(body.courierId || '').trim();
    if (!courierId) {
      order.assignedCourierId = undefined;
      order.assignedCourierName = undefined;
    } else {
      const courier = db.staff.find((s) => s.id === courierId && s.active && s.role === 'KURIR');
      if (!courier) {
        return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Kurir tidak ditemukan.'}};
      }
      order.assignedCourierId = courier.id;
      order.assignedCourierName = courier.displayName;
      if (!order.courierName) order.courierName = courier.displayName;
    }
    order.updatedAt = new Date().toISOString();
    recordLocalAuditLog(
      db,
      user,
      'TUGAS_KURIR',
      order.orderNumber,
      order.assignedCourierName
        ? `Tugaskan kurir ${order.assignedCourierName}`
        : 'Kosongkan penugasan kurir'
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order}};
  }

  if (path.startsWith('/api/ops/orders/') && path.endsWith('/tracking') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'KURIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Kurir / Pimpinan.'}};
    }
    const orderId = path.split('/')[4];
    const order = db.orders.find((o) => o.id === orderId);
    if (!order || order.deliveryMethod !== 'cod') {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pesanan COD tidak ditemukan.'}};
    }
    if (order.status === 'DIBATALKAN' || order.status === 'SELESAI') {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {error: `Pesanan berstatus ${order.status} tidak dapat diperbarui lokasinya.`},
      };
    }
    const checkpoint = (body.checkpoint || 'MENUJU_LOKASI') as DeliveryCheckpoint;
    const defaultProgress: Record<DeliveryCheckpoint, number> = {
      PERSIAPAN_TOKO: 20,
      MENUJU_LOKASI: 55,
      DEKAT_TUJUAN: 85,
      SUDAH_TIBA: 100,
    };
    const now = new Date().toISOString();
    const parsedCoords = parseLocalGeoPoint(body.courierCoords);
    if (
      body.proofPhoto !== undefined &&
      String(body.proofPhoto).trim() !== '' &&
      !isValidUploadedPhoto(body.proofPhoto)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto bukti pengiriman wajib JPG, PNG, atau WebP.'}};
    }
    const uploadedProofPhoto = isValidUploadedPhoto(body.proofPhoto)
      ? body.proofPhoto.trim()
      : order.tracking?.proofPhoto;
    order.courierName = order.courierName || user.displayName;
    order.updatedAt = now;
    let transitioned = false;
    if (
      (checkpoint === 'MENUJU_LOKASI' ||
        checkpoint === 'DEKAT_TUJUAN' ||
        checkpoint === 'SUDAH_TIBA') &&
      (order.status === 'MENUNGGU' || order.status === 'DISIAPKAN')
    ) {
      order.status = 'DIANTAR';
      transitioned = true;
    }
    order.tracking = {
      checkpoint,
      locationNote: String(body.locationNote || '').trim() || 'Posisi kurir diperbarui',
      progressPercent: Number.isFinite(Number(body.progressPercent))
        ? Math.min(100, Math.max(0, Math.round(Number(body.progressPercent))))
        : defaultProgress[checkpoint] ?? 55,
      etaMinutes: Number.isFinite(Number(body.etaMinutes))
        ? Math.max(0, Math.round(Number(body.etaMinutes)))
        : order.tracking?.etaMinutes,
      proofNote: String(body.proofNote || order.tracking?.proofNote || '').trim() || undefined,
      proofPhoto: uploadedProofPhoto,
      courierCoords:
        body.courierCoords === null ? null : parsedCoords ?? order.tracking?.courierCoords ?? null,
      updatedAt: now,
    };
    if (transitioned && order.phone.replace(/\D/g, '').length >= 8) {
      appendLocalWhatsappNotification(db, order, 'DIANTAR', user.displayName, db.settings.storeUrl);
    }
    recordLocalAuditLog(
      db,
      user,
      'UPDATE_LACAK_KURIR',
      order.orderNumber,
      `Checkpoint ${checkpoint}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {order}};
  }

  if (path === '/api/ops/courier/settle-cod' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Kasir / Keuangan / Pimpinan.'}};
    }
    const eligibleOrders = getLocalUnsettledCodOrders(db);
    const requestedIds = Array.isArray(body.orderIds)
      ? body.orderIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
      : body.orderId
        ? [String(body.orderId).trim()]
        : [];
    const targets =
      requestedIds.length > 0
        ? eligibleOrders.filter((o) => requestedIds.includes(o.id))
        : eligibleOrders;
    if (targets.length === 0) {
      return {
        ok: false,
        status: 404,
        storageMode: 'browser',
        data: {error: 'Tidak ada setoran tunai COD kurir yang menunggu diterima.'},
      };
    }
    const now = new Date().toISOString();
    const note = String(body.note || '').trim();
    const activeShift =
      db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
      db.shifts.find((s) => s.status === 'TERBUKA');
    let settledTotal = 0;
    for (const ord of targets) {
      ord.codSettledAt = now;
      ord.codSettledBy = user.displayName;
      ord.updatedAt = now;
      settledTotal += ord.total;
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'MASUK',
        category: 'Setoran Tunai COD',
        description: `Setoran COD #${ord.orderNumber} (${ord.courierName || 'Kurir'} -> ${user.displayName})${note ? ` · ${note}` : ''}`,
        amount: ord.total,
        paymentMethod: 'TUNAI',
        actorName: user.displayName,
        createdAt: now,
      });
      if (activeShift) {
        activeShift.expectedCash += ord.total;
      }
    }
    recordLocalAuditLog(
      db,
      user,
      'SETOR_TUNAI_COD',
      targets.map((o) => o.orderNumber).join(', '),
      `Terima setoran tunai COD ${targets.length} pesanan sebesar Rp ${settledTotal.toLocaleString('id-ID')}`
    );
    writeLocalDb(db);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {settledCount: targets.length, settledTotal, orders: targets},
    };
  }

  if (path === '/api/ops/products' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const name = String(body.name || '').trim();
    const category = body.category as Exclude<ProductCategory, 'Semua'>;
    const sellByWeight = Boolean(body.sellByWeight);
    const variantLabel = sellByWeight
      ? 'Timbang (per kg)'
      : String(body.variantLabel || 'Satuan').trim();
    const sku = String(body.sku || '').trim() || undefined;
    const price = Math.max(500, Math.round(Number(body.price || 0)));
    const costPrice = Math.max(0, Math.round(Number(body.costPrice || 0)));
    const stock = Math.max(0, Math.floor(Number(body.stock || 0)));
    const expiryDate = String(body.expiryDate || '').trim() || undefined;
    if (
      body.image !== undefined &&
      String(body.image).trim() !== '' &&
      !isValidUploadedPhoto(body.image)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto produk wajib JPG, PNG, atau WebP.'}};
    }
    const uploadedImage = isValidUploadedPhoto(body.image) ? body.image.trim() : undefined;
    const validProductCats = STORE_CATEGORIES.filter((c) => c !== 'Semua');
    if (name.length < 2 || !validProductCats.includes(category) || !Number.isFinite(price)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Nama produk, kategori, dan harga wajib valid.'}};
    }
    const imageByCategory: Record<string, string> = CATEGORY_FALLBACK_IMAGES;
    const variantId = randomId('var');
    const newProduct: Product = {
      id: randomId('prd'),
      name,
      category,
      unitSummary: sellByWeight ? 'Pilih timbangan: 1 ons – 50 kg' : variantLabel,
      availability: stock > 0 ? 'Stok Tersedia' : 'Stok Habis',
      sellByWeight: sellByWeight || undefined,
      pricePerKg: sellByWeight ? price : undefined,
      description: String(body.description || '').trim() || `${name} tersedia segar di Toko Dimas Jaya.`,
      image: uploadedImage || imageByCategory[category] || imageByCategory.Sembako,
      imageAlt: name,
      variants: [
        {
          id: variantId,
          label: variantLabel,
          sku,
          price,
          costPrice: costPrice || Math.round(price * 0.85),
          stock,
          stockGrams: sellByWeight ? stock * 1000 : undefined,
          minStock: Math.max(0, Math.floor(Number(body.minStock ?? 5))),
          expiryDate,
        },
      ],
    };
    syncProductAvailability(newProduct);
    db.products.unshift(newProduct);
    const marginWarning = getLocalNegativeMarginWarning(newProduct, newProduct.variants[0]);
    recordLocalAuditLog(
      db,
      user,
      'TAMBAH_PRODUK',
      newProduct.name,
      `${variantLabel} Rp ${price}${marginWarning ? ' [MARGIN NEGATIF/IMPAS]' : ''}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {product: newProduct, marginWarning}};
  }

  if (path.startsWith('/api/ops/products/') && path.endsWith('/variants') && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const productId = path.split('/')[4];
    const product = db.products.find((p) => p.id === productId);
    if (!product) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    const label = String(body.label || '').trim();
    const sku = String(body.sku || '').trim() || undefined;
    const price = Math.max(500, Math.round(Number(body.price || 0)));
    const costPrice = Math.max(0, Math.round(Number(body.costPrice || 0)));
    const stock = Math.max(0, Math.floor(Number(body.stock || 0)));
    const expiryDate = String(body.expiryDate || '').trim() || undefined;
    product.variants.push({
      id: randomId('var'),
      label,
      sku,
      price,
      costPrice: costPrice || Math.round(price * 0.85),
      stock,
      minStock: Math.max(0, Math.floor(Number(body.minStock ?? 5))),
      expiryDate,
    });
    product.unitSummary = product.variants.map((v) => v.label).join(' · ');
    syncProductAvailability(product);
    const createdVar = product.variants[product.variants.length - 1];
    const marginWarning = getLocalNegativeMarginWarning(product, createdVar);
    recordLocalAuditLog(
      db,
      user,
      'TAMBAH_VARIAN',
      product.name,
      `${label} Rp ${price}${marginWarning ? ' [MARGIN NEGATIF/IMPAS]' : ''}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {product, marginWarning}};
  }

  if (path.startsWith('/api/ops/products/') && path.includes('/variant/') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const segments = path.split('/');
    const productId = segments[4];
    const variantId = segments[6];
    const product = db.products.find((p) => p.id === productId);
    const variant = product?.variants.find((v) => v.id === variantId);
    if (!product || !variant) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Tidak ditemukan.'}};
    const prevPrice = variant.price;
    const prevCost = variant.costPrice ?? 0;
    if (body.label) {
      variant.label = String(body.label).trim();
      product.unitSummary = product.variants.map((v) => v.label).join(' · ');
    }
    if (body.sku !== undefined) variant.sku = String(body.sku || '').trim() || undefined;
    if (body.price !== undefined) {
      const nextPrice = Math.max(500, Math.round(Number(body.price)));
      variant.price = nextPrice;
      if (product.sellByWeight && product.variants[0]?.id === variant.id) {
        product.pricePerKg = nextPrice;
      }
    }
    if (body.costPrice !== undefined) variant.costPrice = Math.max(0, Math.round(Number(body.costPrice)));
    if (body.minStock !== undefined) variant.minStock = Math.max(0, Math.floor(Number(body.minStock)));
    if (body.expiryDate !== undefined) variant.expiryDate = String(body.expiryDate || '').trim() || undefined;
    if (body.clearDiscount) {
      delete variant.compareAtPrice;
      delete variant.discountReason;
      delete variant.discountNote;
    } else {
      if (body.compareAtPrice !== undefined) {
        const nextCompare = Math.round(Number(body.compareAtPrice || 0));
        if (Number.isFinite(nextCompare) && nextCompare > variant.price) {
          variant.compareAtPrice = nextCompare;
        } else {
          delete variant.compareAtPrice;
          delete variant.discountReason;
          delete variant.discountNote;
        }
      }
      if (variant.compareAtPrice && variant.compareAtPrice <= variant.price) {
        delete variant.compareAtPrice;
        delete variant.discountReason;
        delete variant.discountNote;
      }
      if (
        body.discountReason !== undefined &&
        variant.compareAtPrice &&
        variant.compareAtPrice > variant.price
      ) {
        const rawReason = String(body.discountReason || '').trim();
        if (rawReason === 'NEAR_EXPIRY' || rawReason === 'PRICE_DROP' || rawReason === 'PROMO') {
          variant.discountReason = rawReason;
        }
      }
      if (
        body.discountNote !== undefined &&
        variant.compareAtPrice &&
        variant.compareAtPrice > variant.price
      ) {
        variant.discountNote = String(body.discountNote || '').trim().slice(0, 120) || undefined;
      }
    }
    syncProductAvailability(product);
    const marginWarning = getLocalNegativeMarginWarning(product, variant);
    recordLocalAuditLog(
      db,
      user,
      'UBAH_HARGA',
      `${product.name} (${variant.label})`,
      `Jual Rp ${prevPrice}->Rp ${variant.price}, Modal Rp ${prevCost}->Rp ${variant.costPrice ?? 0}${marginWarning ? ' [MARGIN NEGATIF/IMPAS]' : ''}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {product, marginWarning}};
  }

  if (path.startsWith('/api/ops/products/') && path.endsWith('/discount') && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const segments = path.split('/');
    const productId = segments[4];
    const variantId = segments[6];
    const product = db.products.find((p) => p.id === productId);
    const variant = product?.variants.find((v) => v.id === variantId);
    if (!product || !variant) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk atau varian tidak ditemukan.'}};
    }
    const mode = String(body.mode || 'APPLY').toUpperCase();
    if (mode === 'RESTORE') {
      const prevPrice = variant.price;
      const restoredPrice =
        typeof variant.compareAtPrice === 'number' && variant.compareAtPrice > variant.price
          ? variant.compareAtPrice
          : variant.price;
      variant.price = restoredPrice;
      delete variant.compareAtPrice;
      delete variant.discountReason;
      delete variant.discountNote;
      if (product.sellByWeight && product.variants[0]?.id === variant.id) {
        product.pricePerKg = restoredPrice;
      }
      syncProductAvailability(product);
      const marginWarning = getLocalNegativeMarginWarning(product, variant);
      recordLocalAuditLog(
        db,
        user,
        'PULIHKAN_HARGA',
        `${product.name} (${variant.label})`,
        `Kembalikan harga normal Rp ${prevPrice} -> Rp ${restoredPrice}`
      );
      writeLocalDb(db);
      return {ok: true, status: 200, storageMode: 'browser', data: {product, marginWarning}};
    }

    const normalBase =
      typeof variant.compareAtPrice === 'number' && variant.compareAtPrice > variant.price
        ? variant.compareAtPrice
        : variant.price;
    const discountType = String(body.discountType || 'PERCENT').toUpperCase();
    const rawValue = Number(body.discountValue ?? 0);
    let nextPrice = variant.price;
    if (discountType === 'FIXED_PRICE') {
      if (!Number.isFinite(rawValue) || rawValue < 500) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Harga promo minimal Rp 500.'}};
      }
      nextPrice = Math.round(rawValue);
    } else {
      if (!Number.isFinite(rawValue) || rawValue < 1 || rawValue > 90) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Persentase diskon harus 1% sampai 90%.'}};
      }
      const computed = Math.round((normalBase * (100 - rawValue)) / 100 / 100) * 100;
      nextPrice = Math.max(500, Math.min(normalBase - 100, computed));
    }
    if (nextPrice >= normalBase) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Harga diskon harus lebih rendah dari harga normal.'},
      };
    }
    const rawReason = String(body.reason || 'NEAR_EXPIRY').toUpperCase();
    const reason: VariantDiscountReason =
      rawReason === 'PRICE_DROP' || rawReason === 'PROMO' ? rawReason : 'NEAR_EXPIRY';
    const note = String(body.note || '').trim().slice(0, 120) || undefined;
    variant.compareAtPrice = normalBase;
    variant.price = nextPrice;
    variant.discountReason = reason;
    variant.discountNote = note;
    if (product.sellByWeight && product.variants[0]?.id === variant.id) {
      product.pricePerKg = nextPrice;
    }
    syncProductAvailability(product);
    const marginWarning = getLocalNegativeMarginWarning(product, variant);
    const pct = Math.max(1, Math.round(((normalBase - nextPrice) / normalBase) * 100));
    recordLocalAuditLog(
      db,
      user,
      'TERAPKAN_DISKON',
      `${product.name} (${variant.label})`,
      `[${reason}] -${pct}%: Rp ${normalBase} -> Rp ${nextPrice}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {product, marginWarning}};
  }

  if (path.startsWith('/api/ops/products/') && path.includes('/variant/') && method === 'DELETE') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const segments = path.split('/');
    const productId = segments[4];
    const variantId = segments[6];
    const product = db.products.find((p) => p.id === productId);
    if (!product) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    if (product.variants.length <= 1) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Minimal harus tersisa 1 varian kemasan.'}};
    }
    const idx = product.variants.findIndex((v) => v.id === variantId);
    if (idx === -1) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Varian tidak ditemukan.'}};
    const [removedVar] = product.variants.splice(idx, 1);
    product.unitSummary = product.variants.map((v) => v.label).join(' · ');
    syncProductAvailability(product);
    recordLocalAuditLog(db, user, 'HAPUS_VARIAN', product.name, `Hapus varian ${removedVar.label}`);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {product}};
  }

  if (path.startsWith('/api/ops/products/') && path.split('/').length === 5 && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const productId = path.split('/')[4];
    const product = db.products.find((p) => p.id === productId);
    if (!product) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    if (String(body.name || '').trim().length >= 2) {
      product.name = String(body.name).trim();
      product.imageAlt = product.name;
    }
    const validProductCats = STORE_CATEGORIES.filter(
      (c): c is Exclude<ProductCategory, 'Semua'> => c !== 'Semua'
    );
    if (
      body.category &&
      validProductCats.includes(body.category as Exclude<ProductCategory, 'Semua'>)
    ) {
      product.category = body.category as Exclude<ProductCategory, 'Semua'>;
    }
    if (String(body.description || '').trim()) product.description = String(body.description).trim();
    const defaultUnitLabel = String(body.defaultUnitLabel || '').trim().slice(0, 48);
    if (typeof body.sellByWeight === 'boolean') {
      if (body.sellByWeight) {
        product.sellByWeight = true;
        if (product.variants[0]) {
          product.pricePerKg = product.pricePerKg || product.variants[0].price;
          product.variants[0].label = 'Timbang (per kg)';
          product.variants[0].stockGrams = getVariantStockGrams(product.variants[0]);
        }
        product.unitSummary = 'Pilih timbangan: 1 ons – 50 kg';
      } else {
        delete product.sellByWeight;
        delete product.pricePerKg;
        for (const v of product.variants) {
          delete v.stockGrams;
        }
        if (product.variants[0]) {
          if (defaultUnitLabel) {
            product.variants[0].label = defaultUnitLabel;
          } else if (/timbang/i.test(product.variants[0].label)) {
            product.variants[0].label = '1 Pcs';
          }
        }
        product.unitSummary = product.variants.map((v) => v.label).join(' · ');
      }
    } else if (!product.sellByWeight && defaultUnitLabel && product.variants[0]) {
      product.variants[0].label = defaultUnitLabel;
      product.unitSummary = product.variants.map((v) => v.label).join(' · ');
    }
    if (!product.sellByWeight && body.unitPrice !== undefined && product.variants[0]) {
      const nextUnitPrice = Math.round(Number(body.unitPrice));
      if (Number.isFinite(nextUnitPrice) && nextUnitPrice >= 500) {
        product.variants[0].price = nextUnitPrice;
        if (
          product.variants[0].compareAtPrice &&
          product.variants[0].compareAtPrice <= nextUnitPrice
        ) {
          delete product.variants[0].compareAtPrice;
          delete product.variants[0].discountReason;
          delete product.variants[0].discountNote;
        }
      }
    }
    if (body.pricePerKg !== undefined && product.sellByWeight) {
      const nextKg = Math.round(Number(body.pricePerKg));
      if (Number.isFinite(nextKg) && nextKg >= 500) {
        product.pricePerKg = nextKg;
        if (product.variants[0]) product.variants[0].price = nextKg;
      }
    }
    if (
      body.image !== undefined &&
      String(body.image).trim() !== '' &&
      !isValidUploadedPhoto(body.image)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto produk wajib JPG, PNG, atau WebP.'}};
    }
    if (isValidUploadedPhoto(body.image)) product.image = body.image.trim();
    syncProductAvailability(product);
    recordLocalAuditLog(db, user, 'EDIT_PRODUK', product.name, 'Update info produk');
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {product}};
  }

  if (path.startsWith('/api/ops/products/') && path.split('/').length === 5 && method === 'DELETE') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const productId = path.split('/')[4];
    const idx = db.products.findIndex((p) => p.id === productId);
    if (idx === -1) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    const [removed] = db.products.splice(idx, 1);
    recordLocalAuditLog(db, user, 'HAPUS_PRODUK', removed.name, 'Hapus dari katalog toko');
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {deletedId: removed.id}};
  }

  if (path === '/api/ops/stock' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const product = db.products.find((p) => p.id === body.productId);
    const variant = product?.variants.find((v) => v.id === body.variantId);
    if (!product || !variant) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    }
    const type: 'MASUK' | 'OPNAME' | 'RUSAK' =
      body.type === 'OPNAME' ? 'OPNAME' : body.type === 'RUSAK' ? 'RUSAK' : 'MASUK';
    const rawQty = Number(body.quantity ?? 0);
    if (!Number.isFinite(rawQty)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah stok tidak valid.'}};
    }
    const isWeighedStock = Boolean(product.sellByWeight || typeof variant.stockGrams === 'number');
    const quantity = isWeighedStock ? Math.round(rawQty * 1000) / 1000 : Math.floor(rawQty);
    let delta = 0;
    if (isWeighedStock) {
      if (type === 'MASUK') {
        if (quantity <= 0) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah stok masuk harus lebih dari 0.'}};
        }
        delta = quantity;
      } else if (type === 'RUSAK') {
        const currentGrams = getVariantStockGrams(variant);
        const dmgGrams = Math.round(quantity * 1000);
        if (dmgGrams <= 0 || dmgGrams > currentGrams) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah barang rusak melebihi stok.'}};
        }
        delta = -quantity;
      } else {
        if (quantity < 0) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Hasil opname tidak boleh negatif.'}};
        }
        const prevKg = Math.round((getVariantStockGrams(variant) / 1000) * 1000) / 1000;
        delta = Math.round((quantity - prevKg) * 1000) / 1000;
      }
    } else {
      if (type === 'MASUK') {
        if (quantity <= 0) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah stok masuk harus lebih dari 0.'}};
        }
        delta = quantity;
      } else if (type === 'RUSAK') {
        if (quantity <= 0 || quantity > variant.stock) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah barang rusak melebihi stok.'}};
        }
        delta = -quantity;
      } else {
        if (quantity < 0) {
          return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Hasil opname tidak boleh negatif.'}};
        }
        delta = quantity - variant.stock;
      }
    }

    const estimatedLoss = Math.round(Math.abs(delta) * Number(variant.costPrice || 0));
    if (
      user.role === 'GUDANG' &&
      (type === 'OPNAME' || type === 'RUSAK') &&
      (Math.abs(delta) >= 25 || (type === 'RUSAK' && estimatedLoss >= 150000))
    ) {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {
          error: `Penyesuaian/rusak stok skala besar (${Math.abs(delta)} ${isWeighedStock ? 'kg' : 'unit'}, estimasi modal Rp ${estimatedLoss.toLocaleString('id-ID')}) memerlukan persetujuan Pemilik atau Direktur.`,
          requiresApproval: true,
        },
      };
    }

    if (type === 'MASUK') {
      if (isWeighedStock) {
        setVariantStockGrams(variant, getVariantStockGrams(variant) + Math.round(quantity * 1000));
      } else {
        variant.stock += quantity;
      }
    } else if (type === 'RUSAK') {
      if (isWeighedStock) {
        setVariantStockGrams(variant, Math.max(0, getVariantStockGrams(variant) - Math.round(quantity * 1000)));
      } else {
        variant.stock -= quantity;
      }
    } else {
      if (isWeighedStock) {
        setVariantStockGrams(variant, Math.round(quantity * 1000));
      } else {
        variant.stock = quantity;
      }
    }
    syncProductAvailability(product);
    const now = new Date().toISOString();
    const defaultNote =
      type === 'MASUK'
        ? 'Stok masuk'
        : type === 'RUSAK'
          ? 'Barang rusak / kedaluwarsa / susut'
          : 'Stok opname';
    const movement: StockMovement = {
      id: randomId('stk'),
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      variantLabel: variant.label,
      type,
      quantityDelta: delta,
      note: String(body.note || '').trim() || defaultNote,
      actorName: user.displayName,
      createdAt: now,
    };
    db.stockMovements.unshift(movement);
    if (type === 'MASUK' && body.recordExpense && variant.costPrice) {
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'KELUAR',
        category: 'Kulakan Barang',
        description: `Stok masuk ${product.name} (${variant.label}) x${quantity}`,
        amount: Math.round(variant.costPrice * quantity),
        paymentMethod: 'TUNAI',
        actorName: user.displayName,
        createdAt: now,
      });
    }
    recordLocalAuditLog(
      db,
      user,
      `STOK_${type}`,
      `${product.name} (${variant.label})`,
      `${delta >= 0 ? '+' : ''}${delta}${isWeighedStock ? ' kg' : ' pcs'} · ${movement.note}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {product, movement}};
  }

  if (path === '/api/ops/stock/convert' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const sourceVariantId = String(body.sourceVariantId || body.fromVariantId || '');
    const targetVariantId = String(body.targetVariantId || body.toVariantId || '');
    const product = db.products.find((p) => p.id === body.productId);
    const sourceVar = product?.variants.find((v) => v.id === sourceVariantId);
    const targetVar = product?.variants.find((v) => v.id === targetVariantId);
    const sourceQty = Math.floor(Number(body.sourceQty || 1));
    const targetPerSource = Math.floor(Number(body.targetPerSource || 0));
    if (!product || !sourceVar || !targetVar || sourceVar.id === targetVar.id || sourceQty < 1 || targetPerSource < 1) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Data konversi stok tidak valid.'}};
    }
    if (typeof sourceVar.stockGrams === 'number') {
      const availGrams = getVariantStockGrams(sourceVar);
      if (availGrams < sourceQty * 1000) {
        return {
          ok: false,
          status: 409,
          storageMode: 'browser',
          data: {
            error: `Stok ${sourceVar.label} hanya tersisa ${formatGramsSummary(availGrams).compactWeightLabel}, tidak cukup untuk dipecah.`,
          },
        };
      }
    } else if (sourceVar.stock < sourceQty) {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Stok kemasan induk tidak cukup.'}};
    }
    const addedQty = sourceQty * targetPerSource;
    const now = new Date().toISOString();
    if (typeof sourceVar.stockGrams === 'number') {
      setVariantStockGrams(sourceVar, Math.max(0, getVariantStockGrams(sourceVar) - sourceQty * 1000));
    } else {
      sourceVar.stock -= sourceQty;
    }
    if (typeof targetVar.stockGrams === 'number' || (product.sellByWeight && product.variants[0]?.id === targetVar.id)) {
      setVariantStockGrams(targetVar, getVariantStockGrams(targetVar) + addedQty * 1000);
    } else {
      targetVar.stock += addedQty;
    }
    syncProductAvailability(product);
    const desc = String(body.note || '').trim() || `Pecah ${sourceQty} ${sourceVar.label} menjadi ${addedQty} ${targetVar.label}`;
    db.stockMovements.unshift(
      {
        id: randomId('stk'),
        productId: product.id,
        productName: product.name,
        variantId: targetVar.id,
        variantLabel: targetVar.label,
        type: 'MASUK',
        quantityDelta: addedQty,
        note: desc,
        actorName: user.displayName,
        createdAt: now,
      },
      {
        id: randomId('stk'),
        productId: product.id,
        productName: product.name,
        variantId: sourceVar.id,
        variantLabel: sourceVar.label,
        type: 'KELUAR',
        quantityDelta: -sourceQty,
        note: desc,
        actorName: user.displayName,
        createdAt: now,
      }
    );
    recordLocalAuditLog(db, user, 'PECAH_KEMASAN', product.name, desc);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {product}};
  }

  if (path === '/api/ops/supplier/deliveries' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'PEMASOK'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemasok / Pimpinan.'}};
    }
    const rawItems = Array.isArray(body.items) && body.items.length > 0
      ? body.items
      : [{productId: body.productId, variantId: body.variantId, quantity: body.quantity, unitCost: body.unitCost}];
    if (
      body.invoicePhoto !== undefined &&
      String(body.invoicePhoto).trim() !== '' &&
      !isValidUploadedPhoto(body.invoicePhoto)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto nota suplai wajib JPG, PNG, atau WebP.'}};
    }
    const invoicePhoto = isValidUploadedPhoto(body.invoicePhoto) ? body.invoicePhoto.trim() : undefined;
    const batchCode =
      String(body.batchCode || '').trim() ||
      (rawItems.length > 1 ? `SJ-${String(Date.now()).slice(-4)}` : undefined);
    const created: SupplierDelivery[] = [];
    const now = new Date().toISOString();

    for (const rawItem of rawItems) {
      const product = db.products.find((p) => p.id === rawItem.productId);
      const variant = product?.variants.find((v) => v.id === rawItem.variantId);
      const quantity = Math.floor(Number(rawItem.quantity || 0));
      if (!product || !variant || quantity <= 0) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Data suplai tidak valid.'}};
      }
      created.push({
        id: randomId('sup'),
        batchCode,
        supplierId: user.id,
        supplierName: user.displayName,
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        quantity,
        unitCost: Math.max(0, Math.round(Number(rawItem.unitCost || 0))) || variant.costPrice || 0,
        note: String(body.note || '').trim() || 'Suplai barang masuk ke gudang',
        invoicePhoto,
        status: 'MENUNGGU_TERIMA',
        paymentStatus: body.paymentStatus === 'TEMPO' ? 'TEMPO' : 'TUNAI',
        dueDate: String(body.dueDate || '').trim() || undefined,
        createdAt: now,
      });
    }
    for (let i = created.length - 1; i >= 0; i -= 1) {
      db.supplierDeliveries.unshift(created[i]);
    }
    recordLocalAuditLog(
      db,
      user,
      'KIRIM_SUPLAI',
      batchCode || created[0].productName,
      `${created.length} item kiriman dari ${user.displayName}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {delivery: created[0], deliveries: created}};
  }

  if (path.startsWith('/api/ops/supplier/deliveries/') && path.split('/').length === 6 && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'PEMASOK'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemasok / Pimpinan.'}};
    }
    const id = path.split('/')[5];
    const delivery = db.supplierDeliveries.find((d) => d.id === id);
    if (!delivery) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Kiriman tidak ditemukan.'}};
    if (!isLeadership && delivery.supplierId !== user.id) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Bukan kiriman Anda.'}};
    }
    if (delivery.status !== 'MENUNGGU_TERIMA') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Sudah diterima gudang.'}};
    }
    if (body.quantity !== undefined) {
      const nextQty = Math.floor(Number(body.quantity));
      if (!Number.isFinite(nextQty) || nextQty <= 0) {
        return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jumlah kiriman harus lebih dari 0.'}};
      }
      delivery.quantity = nextQty;
    }
    if (body.unitCost !== undefined) {
      const nextCost = Math.round(Number(body.unitCost));
      if (Number.isFinite(nextCost) && nextCost >= 0) {
        delivery.unitCost = nextCost;
      }
    }
    if (typeof body.note === 'string') delivery.note = body.note.trim() || delivery.note;
    if (body.paymentStatus === 'TEMPO' || body.paymentStatus === 'TUNAI') delivery.paymentStatus = body.paymentStatus;
    if (body.dueDate !== undefined) delivery.dueDate = String(body.dueDate || '').trim() || undefined;
    if (
      body.invoicePhoto !== undefined &&
      String(body.invoicePhoto).trim() !== '' &&
      !isValidUploadedPhoto(body.invoicePhoto)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto nota suplai wajib JPG, PNG, atau WebP.'}};
    }
    if (isValidUploadedPhoto(body.invoicePhoto)) delivery.invoicePhoto = body.invoicePhoto.trim();
    recordLocalAuditLog(db, user, 'UBAH_SUPLAI', delivery.productName, `Update x${delivery.quantity}`);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {delivery}};
  }

  if (path.startsWith('/api/ops/supplier/deliveries/') && path.split('/').length === 6 && method === 'DELETE') {
    if (!['PEMILIK', 'DIREKTUR', 'PEMASOK'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemasok / Pimpinan.'}};
    }
    const id = path.split('/')[5];
    const idx = db.supplierDeliveries.findIndex((d) => d.id === id);
    if (idx === -1) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Kiriman tidak ditemukan.'}};
    const delivery = db.supplierDeliveries[idx];
    if (!isLeadership && delivery.supplierId !== user.id) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Bukan kiriman Anda.'}};
    }
    if (delivery.status !== 'MENUNGGU_TERIMA') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Sudah diterima gudang.'}};
    }
    db.supplierDeliveries.splice(idx, 1);
    recordLocalAuditLog(db, user, 'BATAL_SUPLAI', delivery.productName, `Batalkan x${delivery.quantity}`);
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {deletedId: delivery.id}};
  }

  if (
    path.startsWith('/api/ops/supplier/deliveries/') &&
    path.endsWith('/receive') &&
    method === 'PATCH'
  ) {
    if (!['PEMILIK', 'DIREKTUR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Gudang / Pimpinan.'}};
    }
    const id = path.split('/')[5];
    const delivery = db.supplierDeliveries.find((d) => d.id === id);
    if (!delivery) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Kiriman pemasok tidak ditemukan.'}};
    }
    if (delivery.status === 'DITERIMA') {
      return {ok: true, status: 200, storageMode: 'browser', data: {delivery}};
    }
    const product = db.products.find((p) => p.id === delivery.productId);
    const variant = product?.variants.find((v) => v.id === delivery.variantId);
    if (!product || !variant) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk tidak ditemukan.'}};
    }
    const now = new Date().toISOString();
    delivery.status = 'DITERIMA';
    delivery.receivedBy = user.displayName;
    delivery.receivedAt = now;
    const isWeighedTarget = product.sellByWeight || typeof variant.stockGrams === 'number';
    const prevUnitsForCost = isWeighedTarget
      ? Math.max(0, getVariantStockGrams(variant) / 1000)
      : Math.max(0, variant.stock);
    const prevCost = Number(variant.costPrice ?? 0);
    let costNote = '';
    if (delivery.unitCost > 0) {
      const nextWeightedCost =
        prevUnitsForCost > 0 && prevCost > 0
          ? Math.round(
              (prevUnitsForCost * prevCost + delivery.quantity * delivery.unitCost) /
                (prevUnitsForCost + delivery.quantity)
            )
          : delivery.unitCost;
      variant.costPrice = nextWeightedCost;
      costNote =
        prevCost > 0 && prevCost !== nextWeightedCost
          ? ` · Modal rata-rata tertimbang: Rp ${prevCost.toLocaleString('id-ID')} → Rp ${nextWeightedCost.toLocaleString('id-ID')}`
          : ` · Modal: Rp ${nextWeightedCost.toLocaleString('id-ID')}`;
    }
    if (isWeighedTarget) {
      setVariantStockGrams(variant, getVariantStockGrams(variant) + delivery.quantity * 1000);
    } else {
      variant.stock += delivery.quantity;
    }
    syncProductAvailability(product);
    db.stockMovements.unshift({
      id: randomId('stk'),
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      variantLabel: variant.label,
      type: 'MASUK',
      quantityDelta: delivery.quantity,
      note: `Terima kiriman pemasok ${delivery.supplierName}${costNote}`,
      actorName: user.displayName,
      createdAt: now,
    });
    if (delivery.paymentStatus !== 'TEMPO' && body.recordExpense && delivery.unitCost > 0) {
      delivery.paymentStatus = 'LUNAS';
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'KELUAR',
        category: 'Kulakan Pemasok',
        description: `Suplai ${delivery.supplierName}: ${product.name} x${delivery.quantity}`,
        amount: delivery.unitCost * delivery.quantity,
        paymentMethod: 'TUNAI',
        actorName: user.displayName,
        createdAt: now,
      });
    }
    recordLocalAuditLog(
      db,
      user,
      'TERIMA_SUPLAI',
      `${product.name} (${variant.label})`,
      `Terima x${delivery.quantity} dari ${delivery.supplierName}${costNote}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {delivery, product}};
  }

  if (
    path.startsWith('/api/ops/supplier/deliveries/') &&
    path.endsWith('/pay') &&
    method === 'PATCH'
  ) {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Keuangan / Pimpinan.'}};
    }
    const id = path.split('/')[5];
    const delivery = db.supplierDeliveries.find((d) => d.id === id);
    if (!delivery) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Tagihan tidak ditemukan.'}};
    if (delivery.paymentStatus === 'LUNAS') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Tagihan suplai ini sudah berstatus LUNAS.'}};
    }
    const validPayMethods = ['TUNAI', 'QRIS', 'TRANSFER'] as const;
    const requestedMethod = String(body.paymentMethod || 'TRANSFER')
      .trim()
      .toUpperCase();
    if (!validPayMethods.includes(requestedMethod as (typeof validPayMethods)[number])) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Metode pelunasan suplai harus TUNAI, QRIS, atau TRANSFER.'},
      };
    }
    const totalBill = delivery.unitCost * delivery.quantity;
    delivery.paymentStatus = 'LUNAS';
    if (totalBill > 0) {
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'KELUAR',
        category: 'Bayar Hutang Pemasok',
        description: `Pelunasan suplai ${delivery.supplierName}: ${delivery.productName} x${delivery.quantity}`,
        amount: totalBill,
        paymentMethod: requestedMethod,
        actorName: user.displayName,
        createdAt: new Date().toISOString(),
      });
    }
    recordLocalAuditLog(
      db,
      user,
      'BAYAR_PEMASOK',
      delivery.supplierName,
      `Pelunasan suplai ${delivery.productName} Rp ${totalBill.toLocaleString('id-ID')}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {delivery}};
  }

  if (path === '/api/ops/ledger' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Keuangan / Pimpinan.'}};
    }
    const description = String(body.description || '').trim();
    const amount = Math.round(Number(body.amount || 0));
    if (
      body.receiptPhoto !== undefined &&
      String(body.receiptPhoto).trim() !== '' &&
      !isValidUploadedPhoto(body.receiptPhoto)
    ) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Format foto bukti nota kas wajib JPG, PNG, atau WebP.'}};
    }
    const receiptPhoto = isValidUploadedPhoto(body.receiptPhoto) ? body.receiptPhoto.trim() : undefined;
    if (description.length < 3 || !Number.isFinite(amount) || amount <= 0) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Keterangan dan nominal kas wajib diisi dengan benar.'}};
    }
    const entry: LedgerEntry = {
      id: randomId('ldg'),
      type: body.type === 'MASUK' ? 'MASUK' : 'KELUAR',
      category: String(body.category || 'Operasional Toko').trim(),
      description,
      amount,
      paymentMethod: String(body.paymentMethod || 'TUNAI').trim(),
      receiptPhoto,
      actorName: user.displayName,
      createdAt: new Date().toISOString(),
    };
    db.ledger.unshift(entry);
    recordLocalAuditLog(
      db,
      user,
      'CATAT_KAS',
      entry.category,
      `${entry.type} Rp ${amount.toLocaleString('id-ID')} (${entry.paymentMethod}): ${description}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {entry}};
  }

  if (path.startsWith('/api/ops/ledger/') && path.split('/').length === 5 && method === 'DELETE') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Keuangan / Pimpinan.'}};
    }
    if (user.role === 'KEUANGAN') {
      return {
        ok: false,
        status: 403,
        storageMode: 'browser',
        data: {
          error:
            'Penghapusan catatan kas oleh Divisi Keuangan memerlukan persetujuan Pemilik atau Direktur. Ajukan permintaan persetujuan terlebih dahulu.',
          requiresApproval: true,
        },
      };
    }
    const id = path.split('/')[4];
    const idx = db.ledger.findIndex((l) => l.id === id);
    if (idx === -1) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Catatan kas tidak ditemukan.'}};
    }
    const [removed] = db.ledger.splice(idx, 1);
    recordLocalAuditLog(
      db,
      user,
      'HAPUS_KAS',
      removed.category,
      `Hapus catatan ${removed.type} Rp ${removed.amount.toLocaleString('id-ID')}: ${removed.description}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {deletedId: removed.id}};
  }

  if (path === '/api/ops/kasbon' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const customerName = String(body.customerName || '').trim();
    const phone = String(body.phone || '').trim();
    const amountDue = Math.round(Number(body.amountDue || 0));
    const rawLimit =
      body.creditLimit !== undefined ? Math.max(0, Math.round(Number(body.creditLimit) || 0)) : undefined;
    if (customerName.length < 2 || amountDue <= 0) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Nama dan nominal kasbon wajib valid.'}};
    }
    const standing = getLocalCustomerKasbonStanding(db, customerName, phone);
    const effectiveLimit = rawLimit && rawLimit > 0 ? rawLimit : standing.effectiveLimit;
    const canOverride = isLeadership && Boolean(body.overrideCreditLimit);
    if (effectiveLimit > 0 && standing.existingRemaining + amountDue > effectiveLimit && !canOverride) {
      return {
        ok: false,
        status: 409,
        storageMode: 'browser',
        data: {
          error: `Total kasbon a/n ${customerName} (${(standing.existingRemaining + amountDue).toLocaleString('id-ID')}) melebihi batas kredit Rp ${effectiveLimit.toLocaleString('id-ID')}.`,
          code: 'KASBON_LIMIT_EXCEEDED',
          existingRemaining: standing.existingRemaining,
          effectiveLimit,
        },
      };
    }
    const record: KasbonRecord = {
      id: randomId('ksb'),
      customerName,
      phone,
      address: String(body.address || '').trim() || 'Warga Gunung Batin Udik',
      amountDue,
      totalPaid: 0,
      creditLimit: effectiveLimit > 0 ? effectiveLimit : undefined,
      dueDate: String(body.dueDate || '').trim() || undefined,
      note: String(body.note || '').trim() || 'Catatan bon / kasbon manual',
      updatedAt: new Date().toISOString(),
    };
    db.kasbon.unshift(record);
    recordLocalAuditLog(
      db,
      user,
      'TAMBAH_KASBON',
      customerName,
      `Catat kasbon Rp ${amountDue.toLocaleString('id-ID')}${effectiveLimit > 0 ? ` (limit Rp ${effectiveLimit.toLocaleString('id-ID')})` : ''}`
    );
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {kasbon: record}};
  }

  if (path.startsWith('/api/ops/kasbon/') && path.endsWith('/pay') && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const id = path.split('/')[4];
    const record = db.kasbon.find((k) => k.id === id);
    if (!record) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Kasbon tidak ditemukan.'}};
    }
    const remaining = Math.max(0, record.amountDue - record.totalPaid);
    const payAmount = Math.round(Number(body.amount || 0));
    if (!Number.isFinite(payAmount) || payAmount <= 0 || payAmount > remaining) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: `Nominal cicilan harus antara Rp 1 dan Rp ${remaining.toLocaleString('id-ID')}.`},
      };
    }
    const kasbonPayMethod = (
      ['TUNAI', 'QRIS', 'TRANSFER', 'EWALLET'].includes(body.paymentMethod) ? body.paymentMethod : 'TUNAI'
    ) as 'TUNAI' | 'QRIS' | 'TRANSFER' | 'EWALLET';
    record.totalPaid += payAmount;
    record.updatedAt = new Date().toISOString();
    db.ledger.unshift({
      id: randomId('ldg'),
      type: 'MASUK',
      category: 'Pelunasan Kasbon',
      description: `Bayar bon a/n ${record.customerName} (${kasbonPayMethod})`,
      amount: payAmount,
      paymentMethod: kasbonPayMethod,
      actorName: user.displayName,
      createdAt: record.updatedAt,
    });
    const activeShift =
      db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === user.id) ||
      db.shifts.find((s) => s.status === 'TERBUKA');
    if (activeShift) {
      if (kasbonPayMethod === 'QRIS' || kasbonPayMethod === 'TRANSFER' || kasbonPayMethod === 'EWALLET') {
        activeShift.qrisSalesTotal += payAmount;
      } else if (kasbonPayMethod === 'TUNAI') {
        activeShift.expectedCash += payAmount;
      }
    }
    recordLocalAuditLog(
      db,
      user,
      'BAYAR_KASBON',
      record.customerName,
      `Cicilan Rp ${payAmount.toLocaleString('id-ID')} via ${kasbonPayMethod}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {kasbon: record}};
  }

  if (path.startsWith('/api/ops/complaints/') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const id = path.split('/')[4];
    const complaint = db.complaints.find((c) => c.id === id);
    if (!complaint) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Komplain tidak ditemukan.'}};
    const nextStatus = body.status as ComplaintStatus;
    if (!isLeadership && ['DISETUJUI', 'DITOLAK'].includes(nextStatus)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Persetujuan akhir khusus Pemilik/Direktur.'}};
    }
    const refundAmount = Math.max(0, Math.round(Number(body.refundAmount || 0)));
    const linkedOrder = db.orders.find((o) => o.id === complaint.orderId);
    if (refundAmount > 0 && linkedOrder && refundAmount > linkedOrder.total) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: `Nominal refund tidak boleh melebihi total pesanan (${linkedOrder.orderNumber}).`},
      };
    }
    const prevStatus = complaint.status;
    const now = new Date().toISOString();
    complaint.status = nextStatus;
    complaint.handledBy = user.displayName;
    complaint.updatedAt = now;
    if (typeof body.staffResponse === 'string') complaint.staffResponse = body.staffResponse.trim();
    if (refundAmount > 0) complaint.refundAmount = refundAmount;
    const isFinalizing =
      (nextStatus === 'DISETUJUI' || nextStatus === 'SELESAI') &&
      prevStatus !== 'DISETUJUI' &&
      prevStatus !== 'SELESAI' &&
      (complaint.refundAmount || 0) > 0;
    if (
      isFinalizing &&
      complaint.requestedResolution === 'REFUND_DANA' &&
      !db.ledger.some((l) => hasLocalLedgerTag(l.description, complaint.complaintNumber))
    ) {
      db.ledger.unshift({
        id: randomId('ldg'),
        type: 'KELUAR',
        category: 'Refund / Retur Pelanggan',
        description: `Refund ${complaint.complaintNumber} (${complaint.orderNumber})`,
        amount: complaint.refundAmount!,
        paymentMethod: 'TUNAI',
        actorName: user.displayName,
        createdAt: now,
      });
      const activeShiftOnRefund = db.shifts.find((s) => s.status === 'TERBUKA');
      if (activeShiftOnRefund) {
        activeShiftOnRefund.expectedCash = Math.max(
          0,
          activeShiftOnRefund.expectedCash - complaint.refundAmount!
        );
      }
    }
    if (
      isFinalizing &&
      complaint.requestedResolution === 'POTONG_TAGIHAN' &&
      !db.ledger.some((l) => hasLocalLedgerTag(l.description, complaint.complaintNumber))
    ) {
      const cmpPhone = normalizePhoneDigits(complaint.phone);
      const openKasbon = db.kasbon.find((k) => {
        const rem = Math.max(0, k.amountDue - k.totalPaid);
        if (rem <= 0) return false;
        const kp = normalizePhoneDigits(k.phone);
        if (cmpPhone && kp) return kp === cmpPhone;
        return k.customerName.trim().toLowerCase() === complaint.customerName.trim().toLowerCase();
      });
      let appliedCut = complaint.refundAmount!;
      if (openKasbon) {
        const rem = Math.max(0, openKasbon.amountDue - openKasbon.totalPaid);
        appliedCut = Math.min(rem, complaint.refundAmount!);
        if (appliedCut > 0) {
          openKasbon.totalPaid += appliedCut;
          openKasbon.updatedAt = now;
          openKasbon.note = `${openKasbon.note} · [Potongan ${complaint.complaintNumber}: Rp ${appliedCut.toLocaleString('id-ID')}]`;
        }
      }
      if (appliedCut > 0) {
        db.ledger.unshift({
          id: randomId('ldg'),
          type: 'KELUAR',
          category: 'Potongan / Retur Pelanggan',
          description: `Potong tagihan ${complaint.complaintNumber} (${complaint.orderNumber})`,
          amount: appliedCut,
          paymentMethod: 'KASBON',
          actorName: user.displayName,
          createdAt: now,
        });
      }
    }
    if (body.returnProductId && body.returnVariantId && Number(body.returnQty) > 0) {
      const retProduct = db.products.find((p) => p.id === body.returnProductId);
      const retVariant = retProduct?.variants.find((v) => v.id === body.returnVariantId);
      const retQty = Math.floor(Number(body.returnQty));
      if (retProduct && retVariant && retQty > 0) {
        if (retProduct.sellByWeight || typeof retVariant.stockGrams === 'number') {
          setVariantStockGrams(retVariant, getVariantStockGrams(retVariant) + retQty * 1000);
        } else {
          retVariant.stock += retQty;
        }
        syncProductAvailability(retProduct);
        db.stockMovements.unshift({
          id: randomId('stk'),
          productId: retProduct.id,
          productName: retProduct.name,
          variantId: retVariant.id,
          variantLabel: retVariant.label,
          type: 'RETUR',
          quantityDelta: retQty,
          note: `Retur masuk ${complaint.complaintNumber} (#${complaint.orderNumber})`,
          actorName: user.displayName,
          createdAt: now,
        });
      }
    }
    recordLocalAuditLog(
      db,
      user,
      'TANGANI_KOMPLAIN',
      complaint.complaintNumber,
      `Status -> ${nextStatus}: ${complaint.staffResponse || '-'}`
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {complaint}};
  }

  if (path.startsWith('/api/ops/kasbon/') && path.endsWith('/limit') && method === 'PATCH') {
    if (!['PEMILIK', 'DIREKTUR', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Keuangan / Pimpinan.'}};
    }
    const id = path.split('/')[4];
    const record = db.kasbon.find((k) => k.id === id);
    if (!record) {
      return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Catatan kasbon tidak ditemukan.'}};
    }
    const nextLimit = Math.max(0, Math.round(Number(body.creditLimit || 0)));
    record.creditLimit = nextLimit > 0 ? nextLimit : undefined;
    record.updatedAt = new Date().toISOString();
    recordLocalAuditLog(
      db,
      user,
      'ATUR_LIMIT_KASBON',
      record.customerName,
      nextLimit > 0
        ? `Set batas kredit kasbon Rp ${nextLimit.toLocaleString('id-ID')}`
        : 'Hapus batas kredit khusus (ikuti aturan toko)'
    );
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {kasbon: record}};
  }

  if (path === '/api/ops/approvals' && method === 'POST') {
    if (!['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG', 'KEUANGAN'].includes(user.role)) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Akses ditolak.'}};
    }
    const actionType = String(body.actionType || '').trim() as OwnerApprovalRequest['actionType'];
    const validTypes: OwnerApprovalRequest['actionType'][] = [
      'HAPUS_KAS',
      'BATAL_ORDER',
      'KOREKSI_STOK_BESAR',
      'OVERRIDE_KASBON',
    ];
    if (!validTypes.includes(actionType)) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Jenis pengajuan persetujuan tidak valid.'}};
    }
    const targetId = String(body.targetId || '').trim();
    const targetLabel = String(body.targetLabel || targetId).trim().slice(0, 120);
    const reason = String(body.reason || '').trim().slice(0, 260);
    if (!targetId || reason.length < 4) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Target dan alasan pengajuan wajib diisi minimal 4 karakter.'}};
    }
    if (db.approvalRequests.some((r) => r.status === 'MENUNGGU' && r.actionType === actionType && r.targetId === targetId)) {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Pengajuan persetujuan untuk item ini masih menunggu tinjauan Pemilik.'}};
    }
    const item: OwnerApprovalRequest = {
      id: randomId('apr'),
      actionType,
      targetId,
      targetLabel,
      reason,
      payload: body.payload && typeof body.payload === 'object' ? (body.payload as Record<string, unknown>) : undefined,
      status: 'MENUNGGU',
      requestedById: user.id,
      requestedByName: user.displayName,
      requestedByRole: user.role,
      createdAt: new Date().toISOString(),
    };
    db.approvalRequests.unshift(item);
    recordLocalAuditLog(db, user, 'AJUKAN_PERSETUJUAN', targetLabel, `${actionType}: ${reason}`);
    writeLocalDb(db);
    return {ok: true, status: 201, storageMode: 'browser', data: {approval: item}};
  }

  if (path.startsWith('/api/ops/approvals/') && method === 'PATCH') {
    if (!isLeadership) {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik / Direktur.'}};
    }
    const id = path.split('/')[4];
    const requestItem = db.approvalRequests.find((r) => r.id === id);
    if (!requestItem) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Pengajuan persetujuan tidak ditemukan.'}};
    if (requestItem.status !== 'MENUNGGU') {
      return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Pengajuan ini sudah diproses sebelumnya.'}};
    }
    const decision = body.decision === 'APPROVE' ? 'APPROVE' : body.decision === 'REJECT' ? 'REJECT' : '';
    if (!decision) {
      return {ok: false, status: 400, storageMode: 'browser', data: {error: 'Keputusan persetujuan wajib APPROVE atau REJECT.'}};
    }
    const reviewNote = String(body.reviewNote || '').trim().slice(0, 220);
    const now = new Date().toISOString();
    if (decision === 'REJECT') {
      requestItem.status = 'DITOLAK';
      requestItem.reviewedByName = user.displayName;
      requestItem.reviewNote = reviewNote || 'Ditolak pimpinan';
      requestItem.reviewedAt = now;
      recordLocalAuditLog(db, user, 'TOLAK_PERSETUJUAN', requestItem.targetLabel, `Tolak ${requestItem.actionType}: ${requestItem.reviewNote}`);
      writeLocalDb(db);
      return {ok: true, status: 200, storageMode: 'browser', data: {approval: requestItem}};
    }
    if (requestItem.actionType === 'HAPUS_KAS') {
      const idx = db.ledger.findIndex((l) => l.id === requestItem.targetId);
      if (idx === -1) return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Catatan kas target sudah tidak ada.'}};
      const [removed] = db.ledger.splice(idx, 1);
      recordLocalAuditLog(db, user, 'SETUJUI_HAPUS_KAS', removed.category, `Disetujui: Hapus ${removed.type} Rp ${removed.amount.toLocaleString('id-ID')}`);
    } else if (requestItem.actionType === 'BATAL_ORDER') {
      const order = db.orders.find((o) => o.id === requestItem.targetId);
      if (!order || order.status === 'DIBATALKAN' || order.status === 'SELESAI') {
        return {ok: false, status: 409, storageMode: 'browser', data: {error: 'Pesanan target tidak tersedia atau sudah final.'}};
      }
      const wasPaid = order.paymentStatus === 'LUNAS';
      order.status = 'DIBATALKAN';
      order.updatedAt = now;
      if (order.qris && order.qris.gatewayStatus === 'PENDING') order.qris.gatewayStatus = 'EXPIRED';
      if (wasPaid) {
        order.paymentStatus = 'BELUM_BAYAR';
        if (db.ledger.some((l) => l.type === 'MASUK' && hasLocalLedgerTag(l.description, `#${order.orderNumber}`))) {
          db.ledger.unshift({
            id: randomId('ldg'),
            type: 'KELUAR',
            category: 'Pembatalan / Refund Pesanan',
            description: `Pengembalian Pembatalan #${order.orderNumber} (${order.customerName})`,
            amount: order.total,
            paymentMethod: order.paymentMethod,
            actorName: user.displayName,
            createdAt: now,
          });
        }
      }
      for (const item of order.items) {
        const product = db.products.find((p) => p.id === item.productId);
        const variant = product?.variants.find((v) => v.id === item.variantId);
        if (product && variant) {
          applyLocalOrderItemStockDelta(variant, item, 1);
          syncProductAvailability(product);
          db.stockMovements.unshift({
            id: randomId('stk'),
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            variantLabel: item.variantLabel || variant.label,
            type: 'MASUK',
            quantityDelta: item.quantity,
            note: `Pembatalan disetujui #${order.orderNumber}`,
            actorName: user.displayName,
            createdAt: now,
          });
        }
      }
      recordLocalAuditLog(db, user, 'SETUJUI_BATAL_ORDER', order.orderNumber, `Setujui batal oleh ${requestItem.requestedByName}`);
    } else if (requestItem.actionType === 'KOREKSI_STOK_BESAR') {
      const p = requestItem.payload || {};
      const product = db.products.find((pr) => pr.id === String(p.productId || ''));
      const variant = product?.variants.find((vr) => vr.id === String(p.variantId || ''));
      const rawQuantity = Number(p.quantity ?? 0);
      if (!product || !variant || !Number.isFinite(rawQuantity)) {
        return {ok: false, status: 404, storageMode: 'browser', data: {error: 'Produk/varian target koreksi stok tidak ditemukan.'}};
      }
      const adjType = p.type === 'RUSAK' ? 'RUSAK' : 'OPNAME';
      const isWeighed = Boolean(product.sellByWeight || typeof variant.stockGrams === 'number');
      const qtyVal = isWeighed ? Math.round(rawQuantity * 1000) / 1000 : Math.floor(rawQuantity);
      let delta = 0;
      if (adjType === 'RUSAK') {
        if (isWeighed) {
          const curGrams = getVariantStockGrams(variant);
          const dmgGrams = Math.min(curGrams, Math.max(0, Math.round(qtyVal * 1000)));
          setVariantStockGrams(variant, Math.max(0, curGrams - dmgGrams));
          delta = -(dmgGrams / 1000);
        } else {
          const dmg = Math.min(variant.stock, Math.max(0, qtyVal));
          variant.stock = Math.max(0, variant.stock - dmg);
          delta = -dmg;
        }
      } else {
        if (isWeighed) {
          const prevKg = Math.round((getVariantStockGrams(variant) / 1000) * 1000) / 1000;
          delta = Math.round((qtyVal - prevKg) * 1000) / 1000;
          setVariantStockGrams(variant, Math.max(0, Math.round(qtyVal * 1000)));
        } else {
          delta = qtyVal - variant.stock;
          variant.stock = Math.max(0, qtyVal);
        }
      }
      syncProductAvailability(product);
      db.stockMovements.unshift({
        id: randomId('stk'),
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        type: adjType,
        quantityDelta: delta,
        note: `${String(p.note || requestItem.reason).trim()} (Disetujui ${user.displayName})`,
        actorName: requestItem.requestedByName,
        createdAt: now,
      });
      recordLocalAuditLog(db, user, `SETUJUI_STOK_${adjType}`, `${product.name} (${variant.label})`, `${delta} disetujui`);
    }
    requestItem.status = 'DISETUJUI';
    requestItem.reviewedByName = user.displayName;
    requestItem.reviewNote = reviewNote || 'Disetujui pimpinan';
    requestItem.reviewedAt = now;
    writeLocalDb(db);
    return {ok: true, status: 200, storageMode: 'browser', data: {approval: requestItem}};
  }

  if (path === '/api/ops/backup' && method === 'GET') {
    if (user.role !== 'PEMILIK') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik.'}};
    }
    const now = new Date().toISOString();
    db.settings.lastBackupAt = now;
    recordLocalAuditLog(db, user, 'EKSPOR_BACKUP', 'Database Penuh', 'Pemilik mengunduh cadangan penuh database');
    writeLocalDb(db);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        backupFormat: 'TOKO_DIMAS_JAYA_FULL_V1',
        exportedAt: now,
        exportedBy: user.displayName,
        counts: {
          products: db.products.length,
          orders: db.orders.length,
          kasbon: db.kasbon.length,
          ledger: db.ledger.length,
          stockMovements: db.stockMovements.length,
          supplierDeliveries: db.supplierDeliveries.length,
          customers: db.customers.length,
          staff: db.staff.length,
        },
        data: db,
      },
    };
  }

  if (path === '/api/ops/restore' && method === 'POST') {
    if (user.role !== 'PEMILIK') {
      return {ok: false, status: 403, storageMode: 'browser', data: {error: 'Khusus Pemilik.'}};
    }
    const rawData = body?.data && typeof body.data === 'object' ? (body.data as Partial<LocalStoreDb>) : null;
    if (
      !rawData ||
      !rawData.settings ||
      !Array.isArray(rawData.products) ||
      !Array.isArray(rawData.orders) ||
      !Array.isArray(rawData.ledger) ||
      !Array.isArray(rawData.kasbon) ||
      !Array.isArray(rawData.staff)
    ) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'File cadangan tidak valid. Pastikan file JSON berasal dari fitur Unduh Cadangan Penuh.'},
      };
    }
    const now = new Date().toISOString();
    const currentLocalOwner = db.staff.find((s) => s.role === 'PEMILIK' && s.active);
    const restoredStaff = rawData.staff.some((s) => s.role === 'PEMILIK' && s.active)
      ? rawData.staff.map((s) => {
          const isBrowserHash =
            typeof s.passcodeHash === 'string' &&
            (s.passcodeHash.startsWith('pbkdf2:') || s.passcodeHash.startsWith('sha256iter:'));
          if (
            !isBrowserHash &&
            currentLocalOwner &&
            s.role === 'PEMILIK' &&
            s.username.toLowerCase() === currentLocalOwner.username.toLowerCase()
          ) {
            return {...s, passcodeHash: currentLocalOwner.passcodeHash};
          }
          return s;
        })
      : db.staff;
    const restoredDb: LocalStoreDb = {
      ...db,
      ...rawData,
      accountResetVersion: ACCOUNT_RESET_VERSION,
      settings: {...db.settings, ...rawData.settings, lastBackupAt: now},
      approvalRequests: Array.isArray(rawData.approvalRequests) ? rawData.approvalRequests : [],
      staff: restoredStaff,
    };
    recordLocalAuditLog(restoredDb, user, 'RESTORE_DATABASE', 'Database Penuh', 'Pemilik memulihkan cadangan penuh database');
    writeLocalDb(restoredDb);
    return {
      ok: true,
      status: 200,
      storageMode: 'browser',
      data: {
        restored: true,
        counts: {
          products: restoredDb.products.length,
          orders: restoredDb.orders.length,
          kasbon: restoredDb.kasbon.length,
          ledger: restoredDb.ledger.length,
          staff: restoredDb.staff.length,
        },
      },
    };
  }

  return {
    ok: false,
    status: 404,
    storageMode: 'browser',
    data: {error: 'Layanan tidak tersedia.'},
  };
}

function isAuthRequiredOnlineOnly(path: string): boolean {
  return (
    path === '/api/customer/login' ||
    path === '/api/customer/register' ||
    path === '/api/customer/request-reset-otp' ||
    path === '/api/customer/reset-password' ||
    path === '/api/customer/password' ||
    path === '/api/auth/login' ||
    path === '/api/auth/bootstrap-owner' ||
    path === '/api/ops/restore' ||
    path === '/api/ops/backup'
  );
}

function resolveOfflineAuthScope(path: string, headers?: HeadersInit): OfflineAuthScope {
  const h = new Headers(headers);
  const hasAuth = Boolean(h.get('Authorization'));
  if (path.startsWith('/api/ops/')) return 'staff';
  if (path.startsWith('/api/customer/') || hasAuth) return 'customer';
  return 'public';
}

function getOfflineActionLabel(path: string, method: string): string {
  if (path === '/api/public/orders') return 'Pesanan Online Pelanggan';
  if (path === '/api/ops/pos') return 'Transaksi Kasir POS';
  if (path === '/api/ops/ledger') return 'Catatan Buku Kas';
  if (path === '/api/ops/stock/adjust') return 'Penyesuaian Stok Gudang';
  if (path.startsWith('/api/ops/kasbon')) return 'Catatan / Cicilan Kasbon';
  if (path.startsWith('/api/ops/shifts')) return 'Shift Kasir';
  if (path.startsWith('/api/ops/courier')) return 'Update Pengantaran Kurir';
  if (path.startsWith('/api/ops/orders')) return 'Update Pesanan Toko';
  if (path.startsWith('/api/ops/products')) return 'Perubahan Produk & Harga';
  if (path === '/api/customer/profile') return 'Pembaruan Profil Pelanggan';
  if (path === '/api/public/complaints') return 'Laporan Komplain / Retur';
  return `${method} ${path}`;
}

function buildOfflinePreviewResult(
  url: string,
  options: RequestInit,
  authScope: OfflineAuthScope
): ApiResult<any> | null {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const rawBody = options.body ? String(options.body) : '{}';
  let body: Record<string, any> = {};
  try {
    body = JSON.parse(rawBody);
  } catch {
    body = {};
  }

  const label = getOfflineActionLabel(path, method);

  if (path === '/api/public/orders' && method === 'POST') {
    const cachedStore = readOfflineReadSnapshot<{settings?: StoreSettings; products?: Product[]}>(
      'public:/api/public/store'
    );
    const productsList = cachedStore?.products || buildSeededLocalProducts();
    const storeSettings = cachedStore?.settings || DEFAULT_STORE_SETTINGS;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const builtItems: OrderItem[] = [];
    let subtotal = 0;

    for (const ri of rawItems) {
      const prod = productsList.find((p) => p.id === ri.productId);
      const variant = prod?.variants.find((v) => v.id === ri.variantId) || prod?.variants[0];
      if (!prod || !variant) continue;
      const qty = Math.max(1, Math.round(Number(ri.quantity || 1)));
      if (ri.isWeighedItem && ri.weightGrams) {
        const pricePerKg = prod.pricePerKg ?? variant.price;
        const grams = Math.round(Number(ri.weightGrams));
        if (!prod.sellByWeight || pricePerKg < 500 || !Number.isFinite(grams) || grams < 10 || grams > RETAIL_SCALE_MAX_GRAMS) {
          continue;
        }
        const calc = calculatePriceFromGrams({
          grossGrams: grams,
          pricePerKg,
          settings: RETAIL_SCALE_SETTINGS,
        });
        if (!calc.ok || calc.netGrams < 10 || calc.finalSubtotal < 100) {
          continue;
        }
        builtItems.push({
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: calc.weightDisplay,
          unitPrice: calc.finalSubtotal,
          costPrice: 0,
          quantity: qty,
          isWeighedItem: true,
          weightGrams: calc.netGrams,
          weightDisplay: calc.weightDisplay,
          pricePerKg,
          rawSubtotalBeforeRounding: calc.rawSubtotal,
        });
        subtotal += calc.finalSubtotal * qty;
      } else {
        builtItems.push({
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: variant.label,
          unitPrice: variant.price,
          costPrice: 0,
          quantity: qty,
        });
        subtotal += variant.price * qty;
      }
    }

    if (builtItems.length === 0) {
      return {
        ok: false,
        status: 400,
        storageMode: 'browser',
        data: {error: 'Keranjang kosong atau data produk belum tersedia offline.'},
      };
    }

    const deliveryMethod = body.deliveryMethod === 'pickup' ? 'pickup' : 'cod';
    const feeSummary = computeDeliveryFeeSummary({
      settings: storeSettings,
      subtotal,
      deliveryMethod,
      requestedZone:
        typeof body.deliveryZone === 'string' ? body.deliveryZone : undefined,
      customerCoords: parseLocalGeoPoint(body.customerCoords),
    });
    const total = subtotal + feeSummary.deliveryFee;
    const tempOrderNumber = `OFF-${Date.now().toString().slice(-5)}`;
    const nowIso = new Date().toISOString();
    const paymentMethod = String(body.paymentMethod || (deliveryMethod === 'cod' ? 'COD' : 'TUNAI')).toUpperCase();
    const actorId = getRegisteredOfflineActorId(authScope) || undefined;

    enqueueOfflineMutation({
      url,
      method,
      bodyText: rawBody,
      label: `${label} (${tempOrderNumber})`,
      authScope,
      actorId,
      tempOrderNumber,
    });

    const previewOrder = {
      id: randomId('offord'),
      orderNumber: tempOrderNumber,
      customerName: String(body.customerName || 'Pelanggan').trim(),
      deliveryMethod,
      deliveryZone: feeSummary.effectiveZone,
      paymentMethod,
      paymentStatus: paymentMethod === 'QRIS' ? 'MENUNGGU_QRIS' : 'BELUM_BAYAR',
      qris:
        paymentMethod === 'QRIS'
          ? buildOrderQrisInfo({
              orderNumber: tempOrderNumber,
              amount: total,
              merchantName: storeSettings.qrisMerchantName,
              nmid: storeSettings.qrisNmid,
            })
          : undefined,
      addressNote: String(body.addressNote || '').trim(),
      notes: String(body.notes || '').trim(),
      status: 'MENUNGGU',
      items: builtItems,
      subtotal,
      deliveryFee: feeSummary.deliveryFee,
      total,
      offlineQueued: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return {
      ok: true,
      status: 202,
      storageMode: 'browser',
      queuedOffline: true,
      data: {order: previewOrder, queuedOffline: true},
    };
  }

  if (path === '/api/ops/pos' && method === 'POST') {
    const cachedStore = readOfflineReadSnapshot<{settings?: StoreSettings; products?: Product[]}>(
      'public:/api/public/store'
    );
    const productsList = cachedStore?.products || buildSeededLocalProducts();
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const builtItems: OrderItem[] = [];
    let subtotal = 0;

    for (const ri of rawItems) {
      if (ri.isWeighedItem && ri.weightGrams) {
        const linkedId = String(ri.productId || '').trim();
        const prod =
          linkedId && linkedId !== 'scale-manual'
            ? productsList.find((p) => p.id === linkedId)
            : undefined;
        const variant = prod?.variants[0];
        const catalogPricePerKg =
          prod && prod.sellByWeight ? prod.pricePerKg ?? variant?.price ?? 0 : 0;
        const pricePerKg =
          prod && catalogPricePerKg >= 500
            ? catalogPricePerKg
            : Math.round(Number(ri.pricePerKg || 0));
        const grams = Math.round(Number(ri.weightGrams || 0));
        const tareGrams = Math.max(0, Math.round(Number(ri.tareGrams || 0)));
        const calc = calculatePriceFromGrams({
          grossGrams: grams + tareGrams,
          tareGrams,
          pricePerKg,
          settings: DEFAULT_SCALE_SETTINGS,
          customWeightDisplay: ri.weightDisplay ? String(ri.weightDisplay) : undefined,
        });
        if (!calc.ok) continue;
        builtItems.push({
          productId: prod ? prod.id : 'scale-manual',
          productName: prod ? prod.name : String(ri.productName || 'Barang Curah'),
          variantId: variant?.id || 'weighed',
          variantLabel: String(ri.weightDisplay || calc.weightDisplay),
          unitPrice: calc.finalSubtotal,
          costPrice: 0,
          quantity: 1,
          isWeighedItem: true,
          weightGrams: calc.netGrams,
          weightDisplay: String(ri.weightDisplay || calc.weightDisplay),
          pricePerKg: calc.pricePerKg,
          rawSubtotalBeforeRounding: calc.rawSubtotal,
        });
        subtotal += calc.finalSubtotal;
      } else {
        const prod = productsList.find((p) => p.id === ri.productId);
        const variant = prod?.variants.find((v) => v.id === ri.variantId) || prod?.variants[0];
        if (!prod || !variant) continue;
        const qty = Math.max(1, Math.round(Number(ri.quantity || 1)));
        builtItems.push({
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: variant.label,
          unitPrice: variant.price,
          costPrice: 0,
          quantity: qty,
        });
        subtotal += variant.price * qty;
      }
    }

    const discountAmount = Math.max(0, Math.round(Number(body.discountAmount || 0)));
    const total = Math.max(0, subtotal - discountAmount);
    const cashPaid = body.cashPaid !== undefined ? Number(body.cashPaid) : undefined;
    const changeDue = cashPaid !== undefined ? Math.max(0, cashPaid - total) : 0;
    const tempOrderNumber = `OFF-POS-${Date.now().toString().slice(-4)}`;
    const nowIso = new Date().toISOString();
    const paymentMethod = String(body.paymentMethod || 'TUNAI').toUpperCase();
    const actorId = getRegisteredOfflineActorId(authScope) || undefined;

    enqueueOfflineMutation({
      url,
      method,
      bodyText: rawBody,
      label: `${label} (${tempOrderNumber})`,
      authScope,
      actorId,
      tempOrderNumber,
    });

    return {
      ok: true,
      status: 202,
      storageMode: 'browser',
      queuedOffline: true,
      data: {
        queuedOffline: true,
        order: {
          id: randomId('offpos'),
          orderNumber: tempOrderNumber,
          source: 'POS',
          customerId: null,
          customerName: String(body.customerName || 'Pembeli Toko'),
          phone: String(body.phone || '-'),
          deliveryMethod: 'instore',
          addressNote: 'Belanja langsung di Toko Dimas Jaya (Antrean Offline)',
          notes: String(body.notes || ''),
          paymentMethod,
          paymentStatus: paymentMethod === 'KASBON' ? 'KASBON' : 'LUNAS',
          status: 'SELESAI',
          items: builtItems,
          subtotal,
          deliveryFee: 0,
          discountAmount,
          total,
          cashPaid,
          changeDue,
          handledBy: 'Kasir (Offline)',
          courierName: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      },
    };
  }

  // Other safe operational / profile / complaint mutations queued for sync when back online
  enqueueOfflineMutation({
    url,
    method,
    bodyText: rawBody,
    label,
    authScope,
    actorId: getRegisteredOfflineActorId(authScope) || undefined,
  });
  return {
    ok: true,
    status: 202,
    storageMode: 'browser',
    queuedOffline: true,
    data: {
      queuedOffline: true,
      ok: true,
      updated: true,
    },
  };
}

async function handleOfflineServerUnavailable<T>(
  url: string,
  options: RequestInit
): Promise<ApiResult<T>> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const authScope = resolveOfflineAuthScope(path, options.headers);
  const cacheKey = `${authScope}:${path}${parsedUrl.search}`;

  if (method === 'GET') {
    const cached = readOfflineReadSnapshot<T>(cacheKey);
    if (cached) {
      return {
        ok: true,
        status: 200,
        storageMode: 'browser',
        offlineCached: true,
        data: cached,
      };
    }
    if (path === '/api/public/store' || path === '/api/auth/status') {
      const localRes = await handleStaticFallback(url, options);
      return {...localRes, offlineCached: true};
    }
    return {
      ok: false,
      status: 503,
      storageMode: 'server',
      data: {
        error: 'Perangkat sedang offline dan data ini belum tersimpan di perangkat.',
      } as T,
    };
  }

  if (isAuthRequiredOnlineOnly(path)) {
    return {
      ok: false,
      status: 503,
      storageMode: 'server',
      data: {
        error: 'Perangkat sedang offline. Sambungkan internet terlebih dahulu untuk masuk atau memproses akun.',
      } as T,
    };
  }

  const queuedRes = buildOfflinePreviewResult(url, options, authScope);
  if (queuedRes) return queuedRes as ApiResult<T>;

  return {
    ok: false,
    status: 503,
    storageMode: 'server',
    data: {error: 'Perangkat sedang offline. Coba lagi saat koneksi aktif.'} as T,
  };
}

export async function apiFetch<T = Record<string, any>>(
  url: string,
  options: RequestInit = {}
): Promise<ApiResult<T>> {
  if (detectedStaticMode) {
    return handleStaticFallback(url, options);
  }

  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const authScope = resolveOfflineAuthScope(path, options.headers);
  const cacheKey = `${authScope}:${path}${parsedUrl.search}`;

  if (!getBrowserIsOnline()) {
    return handleOfflineServerUnavailable<T>(url, options);
  }

  try {
    const res = await fetch(url, options);
    const contentType = res.headers.get('content-type') || '';

    if (!contentType.includes('application/json')) {
      // Treat as true static deployment if host returns SPA HTML or 405 Method Not Allowed on API routes,
      // NOT transient 502/503/504 gateway errors!
      if ((res.ok && contentType.includes('text/html')) || res.status === 405) {
        detectedStaticMode = true;
        return handleStaticFallback(url, options);
      }
      return handleOfflineServerUnavailable<T>(url, options);
    }

    const data = (await res.json()) as T;
    if (res.ok && method === 'GET') {
      cacheOfflineReadSnapshot(cacheKey, data);
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      storageMode: 'server',
    };
  } catch {
    return handleOfflineServerUnavailable<T>(url, options);
  }
}
