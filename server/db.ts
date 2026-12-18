import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATALOG_SEED_VERSION,
  DEFAULT_STORE_SETTINGS,
  INITIAL_PUBLIC_PRODUCTS,
  migrateCatalogProductsToSeed,
  resolveStorefrontContent,
  SEED_VARIANT_COSTS,
} from '../src/lib/storeData.ts';
import type {
  AuditLogEntry,
  CashierShift,
  ComplaintRecord,
  CustomerProfile,
  DivisionRole,
  KasbonRecord,
  LedgerEntry,
  Order,
  OwnerApprovalRequest,
  Product,
  StockMovement,
  StoreSettings,
  SupplierDelivery,
  WhatsappProvider,
} from '../src/types/store.ts';

export interface StoredStaff {
  id: string;
  username: string;
  displayName: string;
  role: DivisionRole;
  passcodeHash: string;
  active: boolean;
  createdAt: string;
}

export interface StoredCustomer extends CustomerProfile {
  passcodeHash: string;
}

export interface StoredWhatsappGateway {
  enabled: boolean;
  provider: WhatsappProvider;
  phoneNumberId?: string;
  apiUrl?: string;
  apiToken?: string;
  updatedAt?: string;
}

export interface CustomerResetOtpRecord {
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

export interface TokoDatabase {
  catalogVersion?: number;
  settings: StoreSettings;
  whatsappGateway?: StoredWhatsappGateway;
  products: Product[];
  orders: Order[];
  stockMovements: StockMovement[];
  ledger: LedgerEntry[];
  kasbon: KasbonRecord[];
  supplierDeliveries: SupplierDelivery[];
  complaints: ComplaintRecord[];
  shifts: CashierShift[];
  auditLogs: AuditLogEntry[];
  customers: StoredCustomer[];
  customerResetOtps: CustomerResetOtpRecord[];
  approvalRequests: OwnerApprovalRequest[];
  staff: StoredStaff[];
  orderSeq: number;
  complaintSeq: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'toko-db.json');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path resolution');
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedBuffer = crypto.scryptSync(passcode, salt, 64);
    if (keyBuffer.length !== derivedBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
  } catch {
    return false;
  }
}

function buildSeededProducts(): Product[] {
  return INITIAL_PUBLIC_PRODUCTS.map((p) => ({
    ...p,
    variants: p.variants.map((v) => ({
      ...v,
      costPrice: SEED_VARIANT_COSTS[v.id] ?? Math.round(v.price * 0.85),
    })),
  }));
}

function createInitialDatabase(): TokoDatabase {
  const now = new Date().toISOString();

  return {
    catalogVersion: CATALOG_SEED_VERSION,
    settings: {
      ...DEFAULT_STORE_SETTINGS,
      galleryImages: DEFAULT_STORE_SETTINGS.galleryImages
        ? DEFAULT_STORE_SETTINGS.galleryImages.map((g) => ({...g}))
        : [],
      promoBanner: DEFAULT_STORE_SETTINGS.promoBanner
        ? {...DEFAULT_STORE_SETTINGS.promoBanner}
        : undefined,
      storefrontContent: resolveStorefrontContent(DEFAULT_STORE_SETTINGS.storefrontContent),
    },
    products: buildSeededProducts(),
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
      {
        id: 'stk-seed-2',
        productId: 'minyak-goreng-kemasan',
        productName: 'Minyak Goreng Sawit Jernih',
        variantId: 'minyak-1l',
        variantLabel: 'Pouch 1 Liter',
        type: 'MASUK',
        quantityDelta: 36,
        note: 'Stok masuk agen Bandar Jaya',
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

export function loadDatabase(): TokoDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as TokoDatabase;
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
    if (
      parsed.settings.outsideHoursPolicy !== 'ALLOW_PREORDER' &&
      parsed.settings.outsideHoursPolicy !== 'BLOCK'
    ) {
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
    if (!parsed.settings.promoBanner && DEFAULT_STORE_SETTINGS.promoBanner) {
      parsed.settings.promoBanner = {...DEFAULT_STORE_SETTINGS.promoBanner};
    }
    let needsSettingsBackfill = false;
    if (typeof parsed.settings.outsideDeliveryFee !== 'number') {
      parsed.settings.outsideDeliveryFee = DEFAULT_STORE_SETTINGS.outsideDeliveryFee ?? 10000;
      needsSettingsBackfill = true;
    }
    if (typeof parsed.settings.outsideFreeDeliveryMin !== 'number') {
      parsed.settings.outsideFreeDeliveryMin =
        DEFAULT_STORE_SETTINGS.outsideFreeDeliveryMin ?? 150000;
      needsSettingsBackfill = true;
    }
    if (typeof parsed.settings.localDeliveryRadiusKm !== 'number') {
      parsed.settings.localDeliveryRadiusKm = DEFAULT_STORE_SETTINGS.localDeliveryRadiusKm ?? 1.5;
      needsSettingsBackfill = true;
    }
    if (typeof parsed.settings.maxDeliveryRadiusKm !== 'number') {
      parsed.settings.maxDeliveryRadiusKm = DEFAULT_STORE_SETTINGS.maxDeliveryRadiusKm ?? 7;
      needsSettingsBackfill = true;
    }
    if (
      !parsed.settings.deliveryArea ||
      parsed.settings.deliveryArea ===
        'Gratis antar sekitar Gang Makam & Gunung Batin Udik (min. belanja Rp 50.000)'
    ) {
      parsed.settings.deliveryArea = DEFAULT_STORE_SETTINGS.deliveryArea;
      needsSettingsBackfill = true;
    }
    if (
      parsed.settings.storefrontContent?.footerPaymentNote ===
      'Pembayaran Tunai, COD, QRIS Dinamis, Transfer Bank & E-Wallet'
    ) {
      parsed.settings.storefrontContent.footerPaymentNote =
        'Pembayaran Tunai, COD, QRIS (Simulasi Uji), Transfer Bank & E-Wallet';
      needsSettingsBackfill = true;
    }
    parsed.settings.storefrontContent = resolveStorefrontContent(parsed.settings.storefrontContent);

    if (needsSettingsBackfill && parsed.catalogVersion && parsed.catalogVersion >= CATALOG_SEED_VERSION) {
      saveDatabase(parsed);
    }

    if (!parsed.catalogVersion || parsed.catalogVersion < CATALOG_SEED_VERSION) {
      const seededProducts = buildSeededProducts();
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
      saveDatabase(parsed);
    }

    return parsed;
  } catch {
    const fallback = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

export function saveDatabase(db: TokoDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  const tmpFile = path.resolve(DATA_DIR, 'toko-db.tmp.json');
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp database path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}
