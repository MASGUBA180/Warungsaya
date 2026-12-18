import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import express, {type NextFunction, type Request, type Response} from 'express';
import {
  hashPasscode,
  loadDatabase,
  saveDatabase,
  type StoredCustomer,
  type StoredStaff,
  type TokoDatabase,
  verifyPasscode,
} from './server/db.ts';
import {
  buildCourierWhatsappLink,
  buildOrderQrisInfo,
  normalizePhoneDigits,
  normalizeWhatsappNumber,
} from './src/lib/qrisHelpers.ts';
import {isValidUploadedPhoto} from './src/lib/imageHelpers.ts';
import {
  applyPriceRounding,
  calculatePriceFromGrams,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
  RETAIL_SCALE_MAX_GRAMS,
  RETAIL_SCALE_SETTINGS,
  type RoundingDirection,
  type RoundingStep,
} from './src/lib/scaleCalculator.ts';
import {
  buildCustomerProfileResponse,
  CATEGORY_FALLBACK_IMAGES,
  computeDeliveryFeeSummary,
  getVariantStockGrams,
  maskPhoneCode,
  parseStoreOpenStatus,
  resolveStorefrontContent,
  resolveWarehouseUnitSettings,
  sanitizeCustomerOptionalFields,
  sanitizeStorefrontContent,
  setVariantStockGrams,
  STORE_CATEGORIES,
} from './src/lib/storeData.ts';
import type {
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
  Order,
  OrderItem,
  OrderStatus,
  OwnerApprovalRequest,
  PaymentMethod,
  Product,
  ProductVariant,
  StoreGalleryItem,
  StoreSettings,
  SupplierDelivery,
  VariantDiscountReason,
  WhatsappGatewayPublicStatus,
  WhatsappNotification,
  WhatsappProvider,
} from './src/types/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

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

const VALID_CATEGORIES = STORE_CATEGORIES.filter(
  (c): c is Exclude<(typeof STORE_CATEGORIES)[number], 'Semua'> => c !== 'Semua'
);

const VALID_COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'BARANG_RUSAK',
  'KURANG_ITEM',
  'SALAH_VARIAN',
  'KEDALUWARSA',
  'LAINNYA',
];

const VALID_COMPLAINT_RESOLUTIONS: ComplaintResolution[] = [
  'GANTI_BARANG',
  'REFUND_DANA',
  'POTONG_TAGIHAN',
];

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface CustomerAuthenticatedRequest extends Request {
  customer?: CustomerProfile;
}

function signToken(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyRawToken<T extends {exp?: number}>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function signSessionToken(user: AuthUser): string {
  return signToken({
    tokenKind: 'staff',
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  });
}

function verifySessionToken(token: string): AuthUser | null {
  const parsed = verifyRawToken<AuthUser & {tokenKind?: string; exp: number}>(token);
  if (!parsed || (parsed.tokenKind && parsed.tokenKind !== 'staff')) return null;
  if (!VALID_ROLES.includes(parsed.role)) return null;
  return {
    id: parsed.id,
    username: parsed.username,
    displayName: parsed.displayName,
    role: parsed.role,
  };
}

function signCustomerToken(customer: CustomerProfile): string {
  return signToken({
    tokenKind: 'customer',
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });
}

function verifyCustomerToken(token: string): {id: string; phone: string} | null {
  const parsed = verifyRawToken<{
    tokenKind?: string;
    id?: string;
    phone?: string;
    exp: number;
  }>(token);
  if (!parsed || parsed.tokenKind !== 'customer' || !parsed.id) return null;
  return {id: parsed.id, phone: String(parsed.phone || '')};
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Silakan masuk ke Portal Staf terlebih dahulu.'});
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({error: 'Sesi telah berakhir. Silakan masuk ulang.'});
    return;
  }

  if (user.id !== 'env-owner') {
    const db = loadDatabase();
    const staffRecord = db.staff.find((s) => s.id === user.id);
    if (!staffRecord || !staffRecord.active) {
      res.status(403).json({error: 'Akun staf tidak aktif atau tidak ditemukan.'});
      return;
    }
    req.user = {
      id: staffRecord.id,
      username: staffRecord.username,
      displayName: staffRecord.displayName,
      role: staffRecord.role,
    };
  } else {
    req.user = user;
  }

  next();
}

function extractCustomerFromHeader(req: Request, db: TokoDatabase): StoredCustomer | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const claims = verifyCustomerToken(token);
  if (!claims) return null;
  return db.customers.find((c) => c.id === claims.id) || null;
}

function requireCustomerAuth(
  req: CustomerAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const db = loadDatabase();
  const record = extractCustomerFromHeader(req, db);
  if (!record) {
    res.status(401).json({error: 'Silakan masuk ke akun pelanggan terlebih dahulu.'});
    return;
  }
  req.customer = buildCustomerProfileResponse(record);
  next();
}

function requireRoles(allowedRoles: DivisionRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Divisi Anda tidak memiliki izin untuk melakukan tindakan ini.',
      });
      return;
    }
    next();
  };
}

function sanitizeProductForPublic(product: Product): Product {
  return {
    ...product,
    variants: product.variants.map((v) => ({
      id: v.id,
      label: v.label,
      sku: v.sku,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      discountReason: v.discountReason,
      discountNote: v.discountNote,
      stock: v.stock,
      stockGrams: v.stockGrams,
      minStock: v.minStock,
      expiryDate: v.expiryDate,
    })),
  };
}

function sanitizeSettingsForPublic(settings: StoreSettings): StoreSettings {
  const {
    lastBackupAt: _lastBackupAt,
    defaultKasbonLimit: _defaultKasbonLimit,
    maskCustomerPhoneForStaff: _maskCustomerPhoneForStaff,
    npwp,
    ...publicRest
  } = settings;
  return {
    ...publicRest,
    ...(settings.isPkp && npwp ? {npwp} : {}),
  };
}

function sanitizeOrderForPublic(order: Order) {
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

function parseGeoPoint(raw: unknown): GeoPoint | null {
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

function sanitizeOrderItemsForRole(order: Order): Order {
  return {
    ...order,
    items: order.items.map((item) => ({
      ...item,
      costPrice: 0,
    })),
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

function recordAuditLog(
  db: TokoDatabase,
  actor: {id: string; displayName: string; role: string},
  action: string,
  target: string,
  detail: string
): void {
  db.auditLogs.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    actorId: actor.id,
    actorName: actor.displayName,
    actorRole: actor.role,
    action,
    target,
    detail,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
}

function isValidHttpOrHttpsUrl(rawUrl: string): boolean {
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

function hasLedgerTag(description: string, tag: string): boolean {
  if (!tag) return false;
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(?:^|[^A-Za-z0-9-])${escaped}(?:$|[^A-Za-z0-9-])`);
  return regex.test(description);
}

function resolveRequestStoreUrl(req: express.Request, settings: StoreSettings): string {
  const configured = (settings.storeUrl || '').trim();
  if (configured && isValidHttpOrHttpsUrl(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const envAppUrl = String(process.env.APP_URL || '').trim();
  if (envAppUrl && isValidHttpOrHttpsUrl(envAppUrl)) {
    return envAppUrl.replace(/\/+$/, '');
  }
  const reqHost = String(req.get('host') || '').trim();
  const safeHostPattern = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
  const origin = String(req.headers.origin || '').trim();
  if (origin && isValidHttpOrHttpsUrl(origin) && reqHost && safeHostPattern.test(reqHost)) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host.toLowerCase() === reqHost.toLowerCase()) {
        return origin.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed Origin
    }
  }
  if (!reqHost || !safeHostPattern.test(reqHost)) return '';
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  return `${proto}://${reqHost}`.replace(/\/+$/, '');
}

function isPrivateOrBlockedHostname(rawHost: string): boolean {
  const host = rawHost.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipType = net.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (ipType === 6) {
    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      return isPrivateOrBlockedHostname(host.slice('::ffff:'.length));
    }
    return false;
  }

  return false;
}

function isValidSafeExternalHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port && parsed.port !== '443') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrBlockedHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function cleanEnvValue(value: string | undefined): string {
  const v = (value || '').trim();
  if (!v || v.startsWith('MY_')) return '';
  return v;
}

function normalizeWhatsappProvider(raw: unknown): WhatsappProvider {
  const val = String(raw || '')
    .trim()
    .toUpperCase();
  if (val === 'FONNTE' || val === 'WEBHOOK' || val === 'META_CLOUD') {
    return val;
  }
  return 'META_CLOUD';
}

function resolveWhatsappGateway(db: TokoDatabase): {
  enabled: boolean;
  configured: boolean;
  provider: WhatsappProvider;
  phoneNumberId: string;
  apiUrl: string;
  token: string;
  hasEnvToken: boolean;
  hasSavedToken: boolean;
} {
  const envToken = cleanEnvValue(process.env.WHATSAPP_API_TOKEN);
  const envProvider = cleanEnvValue(process.env.WHATSAPP_API_PROVIDER);
  const envPhoneNumberId = cleanEnvValue(process.env.WHATSAPP_PHONE_NUMBER_ID);
  const envApiUrl = cleanEnvValue(process.env.WHATSAPP_API_URL);

  const saved = db.whatsappGateway;
  const provider = saved?.provider
    ? normalizeWhatsappProvider(saved.provider)
    : normalizeWhatsappProvider(envProvider);
  const phoneNumberId = (saved?.phoneNumberId ?? envPhoneNumberId).trim();
  const apiUrl = (saved?.apiUrl ?? envApiUrl).trim();
  const dbToken = (saved?.apiToken || '').trim();
  const token = dbToken || envToken;
  const enabled = saved ? Boolean(saved.enabled) : Boolean(envToken);

  let configured = false;
  if (token) {
    if (provider === 'META_CLOUD') {
      configured = Boolean(phoneNumberId);
    } else if (provider === 'FONNTE') {
      configured = !apiUrl || isValidSafeExternalHttpsUrl(apiUrl);
    } else if (provider === 'WEBHOOK') {
      configured = isValidSafeExternalHttpsUrl(apiUrl);
    }
  }

  return {
    enabled,
    configured,
    provider,
    phoneNumberId,
    apiUrl,
    token,
    hasEnvToken: Boolean(envToken),
    hasSavedToken: Boolean(dbToken),
  };
}

function buildPublicWhatsappGatewayStatus(db: TokoDatabase): WhatsappGatewayPublicStatus {
  const gw = resolveWhatsappGateway(db);
  let maskedTokenHint: string | undefined;
  if (gw.token) {
    maskedTokenHint =
      gw.token.length >= 6 ? `••••${gw.token.slice(-4)}` : 'Tersimpan';
  }
  return {
    configured: gw.configured,
    enabled: gw.enabled,
    provider: gw.provider,
    phoneNumberId: gw.phoneNumberId || undefined,
    apiUrl: gw.apiUrl || undefined,
    hasEnvToken: gw.hasEnvToken,
    hasSavedToken: gw.hasSavedToken,
    maskedTokenHint,
  };
}

async function sendOfficialWhatsappViaApi(
  db: TokoDatabase,
  params: {
    to: string;
    message: string;
    trigger?: WhatsappNotification['trigger'] | 'TEST';
    orderNumber?: string;
    customerName?: string;
  }
): Promise<{attempted: boolean; sent: boolean; detail: string}> {
  const waNumber = normalizeWhatsappNumber(params.to);
  if (!waNumber || waNumber.length < 9) {
    return {
      attempted: false,
      sent: false,
      detail: 'Nomor WhatsApp pelanggan belum valid.',
    };
  }

  const gw = resolveWhatsappGateway(db);
  if (!gw.enabled || !gw.configured) {
    return {
      attempted: false,
      sent: false,
      detail: 'Gateway API WhatsApp resmi belum diaktifkan atau belum lengkap.',
    };
  }

  try {
    if (gw.provider === 'META_CLOUD') {
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(
        gw.phoneNumberId
      )}/messages`;
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${gw.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: waNumber,
          type: 'text',
          text: {
            preview_url: true,
            body: params.message,
          },
        }),
        signal: AbortSignal.timeout(6000),
      });
      const json = (await response.json().catch(() => ({}))) as {
        messages?: Array<{id?: string}>;
        error?: {message?: string};
      };
      if (!response.ok) {
        return {
          attempted: true,
          sent: false,
          detail:
            json?.error?.message ||
            `Meta Cloud API menolak permintaan (HTTP ${response.status}).`,
        };
      }
      const msgId = json?.messages?.[0]?.id;
      return {
        attempted: true,
        sent: true,
        detail: msgId ? `Terkirim via Meta Cloud (${msgId})` : 'Terkirim via Meta Cloud API',
      };
    }

    if (gw.provider === 'FONNTE') {
      const endpoint =
        gw.apiUrl && isValidSafeExternalHttpsUrl(gw.apiUrl)
          ? gw.apiUrl
          : 'https://api.fonnte.com/send';
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: gw.token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: waNumber,
          message: params.message,
          countryCode: '62',
        }),
        signal: AbortSignal.timeout(6000),
      });
      const json = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        reason?: string;
        detail?: string;
      };
      if (!response.ok || json?.status === false) {
        return {
          attempted: true,
          sent: false,
          detail:
            json?.reason ||
            json?.detail ||
            `Fonnte API gagal mengirim (HTTP ${response.status}).`,
        };
      }
      return {
        attempted: true,
        sent: true,
        detail: json?.detail || 'Terkirim otomatis via Fonnte API',
      };
    }

    // WEBHOOK
    if (!isValidSafeExternalHttpsUrl(gw.apiUrl)) {
      return {
        attempted: false,
        sent: false,
        detail: 'URL Webhook WhatsApp wajib HTTPS publik yang valid.',
      };
    }
    const response = await fetch(gw.apiUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${gw.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event: params.trigger || 'ORDER_NOTIFICATION',
        orderNumber: params.orderNumber,
        storeName: db.settings.name,
        to: waNumber,
        customerName: params.customerName,
        message: params.message,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      return {
        attempted: true,
        sent: false,
        detail: `Webhook WhatsApp merespons HTTP ${response.status}.`,
      };
    }
    return {
      attempted: true,
      sent: true,
      detail: 'Terkirim otomatis via Webhook HTTPS',
    };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      detail:
        err instanceof Error
          ? `Koneksi API WhatsApp gagal: ${err.message}`
          : 'Koneksi API WhatsApp gagal atau timeout.',
    };
  }
}

async function appendAndDispatchWhatsappNotification(
  db: TokoDatabase,
  order: Order,
  trigger: WhatsappNotification['trigger'],
  actorName: string,
  storeUrl?: string
): Promise<WhatsappNotification> {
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
    storeUrl,
    storeName: db.settings.name,
    discountAmount: order.discountAmount,
    cashPaid: trigger === 'POS_STRUK' ? order.cashPaid : undefined,
    changeDue: trigger === 'POS_STRUK' ? order.changeDue : undefined,
    items: trigger === 'POS_STRUK' ? order.items : undefined,
  });

  const hasValidDigits = order.phone.replace(/\D/g, '').length >= 8;
  const apiResult = hasValidDigits
    ? await sendOfficialWhatsappViaApi(db, {
        to: order.phone,
        message,
        trigger,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
      })
    : {
        attempted: false,
        sent: false,
        detail: 'Nomor HP/WhatsApp pelanggan tidak diisi.',
      };

  const notif: WhatsappNotification = {
    id: `wa-${crypto.randomUUID().slice(0, 8)}`,
    trigger,
    recipientPhone: order.phone,
    message,
    waLink,
    deliveryMode: apiResult.attempted ? 'AUTO_API' : 'MANUAL_LINK',
    apiStatus: apiResult.sent
      ? 'SENT'
      : apiResult.attempted
        ? 'FAILED'
        : 'SKIPPED',
    apiDetail: apiResult.detail,
    actorName,
    sentAt: new Date().toISOString(),
  };

  if (!Array.isArray(order.whatsappNotifications)) {
    order.whatsappNotifications = [];
  }
  order.whatsappNotifications.unshift(notif);
  return notif;
}

function applyOrderItemStockDelta(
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

function releaseExpiredQrisLocks(db: TokoDatabase): boolean {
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
          applyOrderItemStockDelta(variant, item, 1);
          syncProductAvailability(product);
          db.stockMovements.unshift({
            id: `stk-${crypto.randomUUID().slice(0, 8)}`,
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            variantLabel: item.variantLabel || variant.label,
            type: 'MASUK',
            quantityDelta: item.quantity,
            note: `Kunci stok QRIS kedaluwarsa dilepas otomatis (#${order.orderNumber}${item.isWeighedItem && item.weightDisplay ? ` · ${item.weightDisplay}` : ''})`,
            actorName: 'Sistem Stok Otomatis',
            createdAt: nowIso,
          });
        }
      }
      changed = true;
    }
  }
  return changed;
}

function isNonCashPayment(method: string): boolean {
  return method === 'QRIS' || method === 'TRANSFER' || method === 'EWALLET';
}

function findActorOpenShift(db: TokoDatabase, userId: string): CashierShift | undefined {
  return (
    db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === userId) ||
    db.shifts.find((s) => s.status === 'TERBUKA')
  );
}

function hashResetOtp(phoneNorm: string, otpCode: string): string {
  return crypto
    .createHash('sha256')
    .update(`${phoneNorm}:${otpCode}:${SESSION_SECRET}`, 'utf8')
    .digest('hex');
}

function isCodOrderSettledInStore(db: TokoDatabase, ord: Order): boolean {
  if (ord.codSettledAt) return true;
  return db.ledger.some((l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${ord.orderNumber}`));
}

function getUnsettledCodOrders(db: TokoDatabase): Order[] {
  return db.orders.filter(
    (ord) =>
      ord.deliveryMethod === 'cod' &&
      ord.status === 'SELESAI' &&
      (ord.paymentMethod === 'COD' || ord.paymentMethod === 'TUNAI') &&
      ord.paymentStatus === 'LUNAS' &&
      !isCodOrderSettledInStore(db, ord)
  );
}

function getNegativeMarginWarning(product: Product, variant: ProductVariant): string | undefined {
  const cost = Number(variant.costPrice ?? 0);
  if (cost >= variant.price) {
    const unitHint = product.sellByWeight ? ' per 1 kg' : ` (${variant.label})`;
    return `Peringatan margin negatif/impas pada ${product.name}${unitHint}: Modal Rp ${cost.toLocaleString('id-ID')} >= Harga Jual Rp ${variant.price.toLocaleString('id-ID')}.`;
  }
  return undefined;
}

function getCustomerKasbonStanding(
  db: TokoDatabase,
  customerName: string,
  phone: string
): {existingRemaining: number; effectiveLimit: number} {
  const phoneDigits = normalizePhoneDigits(phone);
  const nameNorm = customerName.trim().toLowerCase();
  const matching = db.kasbon.filter((k) => {
    const kp = normalizePhoneDigits(k.phone);
    if (phoneDigits.length >= 7 && kp.length >= 7) {
      return kp === phoneDigits;
    }
    return k.customerName.trim().toLowerCase() === nameNorm;
  });
  const existingRemaining = matching.reduce(
    (sum, k) => sum + Math.max(0, k.amountDue - k.totalPaid),
    0
  );
  const customLimits = matching
    .map((k) => Number(k.creditLimit || 0))
    .filter((n) => Number.isFinite(n) && n > 0);
  const effectiveLimit =
    customLimits.length > 0
      ? Math.max(...customLimits)
      : Math.max(0, Number(db.settings.defaultKasbonLimit || 0));
  return {existingRemaining, effectiveLimit};
}

function computeTodayClosingBreakdown(db: TokoDatabase): {
  todayCashSales: number;
  todayQrisSales: number;
  todayKasbonSales: number;
  todayPendingCodCash: number;
  todayEstimatedProfit: number;
} {
  const now = new Date();
  const startOfTodayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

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
    } else if (isNonCashPayment(ord.paymentMethod)) {
      if (ord.paymentStatus === 'LUNAS' || ord.source === 'POS') {
        todayQrisSales += ord.total;
      }
    } else if (ord.deliveryMethod === 'cod') {
      if (isCodOrderSettledInStore(db, ord)) {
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

function doesCustomerOwnOrder(customer: {id: string; phone: string}, order: Order): boolean {
  return Boolean(order.customerId && order.customerId === customer.id);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
    next();
  });
  app.use(express.json({limit: '8mb'}));

  const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
  const AUTH_MAX_FAILURES = 10;
  const authFailures = new Map<string, {count: number; resetAt: number}>();

  function getAuthClientKey(req: Request, scope: string): string {
    const rawFwd = req.headers['x-forwarded-for'];
    const ip = (
      (Array.isArray(rawFwd) ? rawFwd[0] : typeof rawFwd === 'string' ? rawFwd : '')
        .split(',')[0]
        ?.trim() ||
      req.socket.remoteAddress ||
      'unknown'
    ).slice(0, 64);
    return `${scope}:${ip}`;
  }

  function isAuthRateLimited(req: Request, scope: string): boolean {
    const now = Date.now();
    if (authFailures.size > 500) {
      for (const [k, v] of authFailures.entries()) {
        if (now > v.resetAt) authFailures.delete(k);
      }
    }
    const entry = authFailures.get(getAuthClientKey(req, scope));
    if (!entry) return false;
    if (now > entry.resetAt) {
      authFailures.delete(getAuthClientKey(req, scope));
      return false;
    }
    return entry.count >= AUTH_MAX_FAILURES;
  }

  function recordAuthFailure(req: Request, scope: string): void {
    const now = Date.now();
    const key = getAuthClientKey(req, scope);
    const entry = authFailures.get(key);
    if (!entry || now > entry.resetAt) {
      authFailures.set(key, {count: 1, resetAt: now + AUTH_RATE_WINDOW_MS});
      return;
    }
    entry.count += 1;
  }

  function clearAuthFailures(req: Request, scope: string): void {
    authFailures.delete(getAuthClientKey(req, scope));
  }

  function getConfiguredEnvOwnerPasscode(): string {
    const raw = (process.env.OWNER_PASSCODE || '').trim();
    if (!raw || raw.startsWith('MY_')) return '';
    return raw;
  }

  let oneTimeSetupCode: string | null = null;
  {
    const initialDb = loadDatabase();
    const hasOwner = initialDb.staff.some((s) => s.role === 'PEMILIK' && s.active);
    if (!hasOwner && !getConfiguredEnvOwnerPasscode()) {
      const envSetupCode = (process.env.OWNER_SETUP_CODE || '').trim().toUpperCase();
      oneTimeSetupCode =
        envSetupCode.length >= 6
          ? envSetupCode
          : crypto.randomBytes(6).toString('hex').toUpperCase();
      console.log(
        `[Toko Dimas Jaya] Kode Aktivasi Pemilik Awal (sekali pakai): ${oneTimeSetupCode}`
      );
    }
  }

  // --- STAFF AUTH ROUTES ---
  app.get('/api/auth/status', (_req, res) => {
    const db = loadDatabase();
    const envPasscodeActive = Boolean(getConfiguredEnvOwnerPasscode());
    const ownerClaimed = db.staff.some((s) => s.role === 'PEMILIK' && s.active);
    res.json({
      ownerClaimed,
      envPasscodeActive,
      requiresSetupCode: !ownerClaimed && !envPasscodeActive && Boolean(oneTimeSetupCode),
      staffCount: db.staff.filter((s) => s.active).length,
    });
  });

  app.post('/api/auth/bootstrap-owner', (req, res) => {
    if (isAuthRateLimited(req, 'bootstrap')) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan aktivasi gagal. Silakan coba lagi dalam 15 menit.',
      });
      return;
    }
    const db = loadDatabase();
    const existingOwner = db.staff.some((s) => s.role === 'PEMILIK');
    if (existingOwner) {
      res.status(409).json({
        error: 'Akun Pemilik sudah terdaftar. Silakan masuk dengan ID dan kata sandi Anda.',
      });
      return;
    }

    if (getConfiguredEnvOwnerPasscode()) {
      res.status(403).json({
        error: 'Pembuatan akun Pemilik publik dinonaktifkan karena akses Pemilik server sudah aktif.',
      });
      return;
    }

    const submittedSetupCode = String(req.body?.setupCode || '').trim().toUpperCase();
    if (
      !oneTimeSetupCode ||
      !submittedSetupCode ||
      !crypto.timingSafeEqual(
        crypto.createHash('sha256').update(submittedSetupCode, 'utf8').digest(),
        crypto.createHash('sha256').update(oneTimeSetupCode, 'utf8').digest()
      )
    ) {
      recordAuthFailure(req, 'bootstrap');
      res.status(403).json({
        error: 'Kode aktivasi server salah atau tidak valid.',
      });
      return;
    }
    clearAuthFailures(req, 'bootstrap');

    const displayName = String(req.body?.displayName || '').trim();
    const username = String(req.body?.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const passcode = String(req.body?.passcode || '');

    if (displayName.length < 2 || username.length < 3 || passcode.length < 6) {
      res.status(400).json({
        error:
          'Nama minimal 2 karakter, ID/username minimal 3 karakter (huruf/angka), dan kata sandi minimal 6 karakter.',
      });
      return;
    }

    const ownerRecord: StoredStaff = {
      id: `stf-${crypto.randomUUID().slice(0, 8)}`,
      username,
      displayName,
      role: 'PEMILIK',
      passcodeHash: hashPasscode(passcode),
      active: true,
      createdAt: new Date().toISOString(),
    };

    db.staff.push(ownerRecord);
    recordAuditLog(
      db,
      {id: ownerRecord.id, displayName: ownerRecord.displayName, role: ownerRecord.role},
      'CLAIM_PEMILIK',
      ownerRecord.username,
      'Aktivasi awal akun Pemilik Toko Dimas Jaya'
    );
    saveDatabase(db);
    oneTimeSetupCode = null;

    const authUser: AuthUser = {
      id: ownerRecord.id,
      username: ownerRecord.username,
      displayName: ownerRecord.displayName,
      role: ownerRecord.role,
    };

    res.status(201).json({
      token: signSessionToken(authUser),
      user: authUser,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (isAuthRateLimited(req, 'staff-login')) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk gagal. Silakan tunggu 15 menit sebelum mencoba lagi.',
      });
      return;
    }

    const username = String(req.body?.username || '').trim().toLowerCase();
    const passcode = String(req.body?.passcode || '');

    if (!username || !passcode) {
      res.status(400).json({error: 'ID/username dan kata sandi wajib diisi.'});
      return;
    }

    const envOwnerPasscode = getConfiguredEnvOwnerPasscode();
    if (
      envOwnerPasscode &&
      username === 'pemilik' &&
      crypto.timingSafeEqual(
        crypto.createHash('sha256').update(passcode, 'utf8').digest(),
        crypto.createHash('sha256').update(envOwnerPasscode, 'utf8').digest()
      )
    ) {
      clearAuthFailures(req, 'staff-login');
      const envOwner: AuthUser = {
        id: 'env-owner',
        username: 'pemilik',
        displayName: 'Pemilik Toko Dimas Jaya',
        role: 'PEMILIK',
      };
      res.json({
        token: signSessionToken(envOwner),
        user: envOwner,
      });
      return;
    }

    const db = loadDatabase();
    const staffMember = db.staff.find(
      (s) => s.username.toLowerCase() === username && s.active
    );
    if (!staffMember || !verifyPasscode(passcode, staffMember.passcodeHash)) {
      recordAuthFailure(req, 'staff-login');
      res.status(401).json({error: 'Username atau kata sandi salah.'});
      return;
    }

    clearAuthFailures(req, 'staff-login');
    const authUser: AuthUser = {
      id: staffMember.id,
      username: staffMember.username,
      displayName: staffMember.displayName,
      role: staffMember.role,
    };

    res.json({
      token: signSessionToken(authUser),
      user: authUser,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({user: req.user});
  });

  app.patch('/api/ops/me/password', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user!.id === 'env-owner') {
      res.status(400).json({
        error:
          'Akun darurat env OWNER_PASSCODE diatur melalui Secrets. Masuk memakai akun Pemilik terdaftar untuk mengganti kata sandi di sini.',
      });
      return;
    }
    const currentPasscode = String(req.body?.currentPasscode || '');
    const newPasscode = String(req.body?.newPasscode || '');
    if (newPasscode.length < 6) {
      res.status(400).json({error: 'Kata sandi baru minimal 6 karakter.'});
      return;
    }

    const db = loadDatabase();
    const staffMember = db.staff.find((s) => s.id === req.user!.id && s.active);
    if (!staffMember) {
      res.status(404).json({error: 'Akun staf tidak ditemukan.'});
      return;
    }
    if (!verifyPasscode(currentPasscode, staffMember.passcodeHash)) {
      res.status(403).json({error: 'Kata sandi saat ini tidak cocok.'});
      return;
    }

    staffMember.passcodeHash = hashPasscode(newPasscode);
    recordAuditLog(
      db,
      req.user!,
      'GANTI_SANDI_SENDIRI',
      staffMember.username,
      'Staf memperbarui kata sandi akun sendiri'
    );
    saveDatabase(db);
    res.json({updated: true});
  });

  // --- CUSTOMER ACCOUNT & PORTAL ROUTES ---
  app.post('/api/customer/register', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    const normalizedPhone = normalizePhoneDigits(rawPhone);
    const defaultAddress = String(req.body?.defaultAddress || '').trim();
    const passcode = String(req.body?.passcode || '');

    if (name.length < 2 || normalizedPhone.length < 8 || passcode.length < 6) {
      res.status(400).json({
        error: 'Nama minimal 2 karakter, nomor HP valid, dan kata sandi minimal 6 karakter.',
      });
      return;
    }
    if (
      typeof req.body?.email === 'string' &&
      req.body.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(req.body.email.trim())
    ) {
      res.status(400).json({error: 'Format email opsional tidak valid.'});
      return;
    }

    const db = loadDatabase();
    if (db.customers.some((c) => normalizePhoneDigits(c.phone) === normalizedPhone)) {
      res.status(409).json({
        error: 'Nomor HP ini sudah terdaftar. Silakan masuk dengan kata sandi Anda.',
      });
      return;
    }

    const now = new Date().toISOString();
    const optionalFields = sanitizeCustomerOptionalFields(req.body);
    const parsedCoords =
      req.body?.savedCoords !== undefined ? parseGeoPoint(req.body.savedCoords) : null;
    const newCustomer: StoredCustomer = {
      id: `cst-${crypto.randomUUID().slice(0, 8)}`,
      name,
      phone: normalizedPhone,
      defaultAddress: defaultAddress || 'Gang Makam, Gunung Batin Udik',
      savedCoords: parsedCoords,
      ...optionalFields,
      passcodeHash: hashPasscode(passcode),
      createdAt: now,
    };

    db.customers.push(newCustomer);
    saveDatabase(db);

    const profile: CustomerProfile = buildCustomerProfileResponse(newCustomer);

    res.status(201).json({
      customerToken: signCustomerToken(profile),
      customer: profile,
    });
  });

  app.post('/api/customer/login', (req, res) => {
    if (isAuthRateLimited(req, 'customer-login')) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk gagal. Silakan tunggu 15 menit sebelum mencoba lagi.',
      });
      return;
    }

    const normalizedPhone = normalizePhoneDigits(String(req.body?.phone || ''));
    const passcode = String(req.body?.passcode || '');

    if (!normalizedPhone || !passcode) {
      res.status(400).json({error: 'Nomor HP dan kata sandi wajib diisi.'});
      return;
    }

    const db = loadDatabase();
    const customer = db.customers.find(
      (c) => normalizePhoneDigits(c.phone) === normalizedPhone
    );

    if (!customer || !verifyPasscode(passcode, customer.passcodeHash)) {
      recordAuthFailure(req, 'customer-login');
      res.status(401).json({error: 'Nomor HP atau kata sandi salah.'});
      return;
    }

    clearAuthFailures(req, 'customer-login');
    const profile: CustomerProfile = buildCustomerProfileResponse(customer);

    res.json({
      customerToken: signCustomerToken(profile),
      customer: profile,
    });
  });

  app.get('/api/customer/me', requireCustomerAuth, (req: CustomerAuthenticatedRequest, res) => {
    const db = loadDatabase();
    const customer = req.customer!;
    const custPhoneDigits = normalizePhoneDigits(customer.phone);
    const myOrders = db.orders
      .filter((o) => doesCustomerOwnOrder(customer, o))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(sanitizeOrderForPublic);
    const myComplaints = db.complaints.filter((c) => c.customerId === customer.id);
    const myKasbon = db.kasbon.filter((k) => {
      const kp = normalizePhoneDigits(k.phone);
      return Boolean(custPhoneDigits.length >= 8 && kp && kp === custPhoneDigits);
    });
    res.json({
      customer,
      orders: myOrders,
      complaints: myComplaints,
      kasbon: myKasbon,
    });
  });

  app.get(
    '/api/customer/orders',
    requireCustomerAuth,
    (req: CustomerAuthenticatedRequest, res) => {
      const db = loadDatabase();
      const customer = req.customer!;
      const myOrders = db.orders
        .filter((o) => doesCustomerOwnOrder(customer, o))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map(sanitizeOrderForPublic);
      res.json({orders: myOrders});
    }
  );

  app.patch(
    '/api/customer/profile',
    requireCustomerAuth,
    (req: CustomerAuthenticatedRequest, res) => {
      const db = loadDatabase();
      const target = db.customers.find((c) => c.id === req.customer!.id);
      if (!target) {
        res.status(404).json({error: 'Akun pelanggan tidak ditemukan.'});
        return;
      }
      if (
        typeof req.body?.email === 'string' &&
        req.body.email.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(req.body.email.trim())
      ) {
        res.status(400).json({error: 'Format email opsional tidak valid.'});
        return;
      }
      const nextName = String(req.body?.name || target.name).trim();
      const nextAddr = String(req.body?.defaultAddress || target.defaultAddress).trim();
      if (nextName.length >= 2) target.name = nextName;
      if (nextAddr.length >= 4) target.defaultAddress = nextAddr;
      if (req.body?.savedCoords === null) {
        target.savedCoords = null;
      } else if (req.body?.savedCoords !== undefined) {
        const parsed = parseGeoPoint(req.body.savedCoords);
        if (parsed) target.savedCoords = parsed;
      }
      Object.assign(target, sanitizeCustomerOptionalFields(req.body, target));

      saveDatabase(db);
      res.json({
        customer: buildCustomerProfileResponse(target),
      });
    }
  );

  app.patch(
    '/api/customer/password',
    requireCustomerAuth,
    (req: CustomerAuthenticatedRequest, res) => {
      const db = loadDatabase();
      const target = db.customers.find((c) => c.id === req.customer!.id);
      if (!target) {
        res.status(404).json({error: 'Akun pelanggan tidak ditemukan.'});
        return;
      }
      const currentPasscode = String(req.body?.currentPasscode || '');
      const newPasscode = String(req.body?.newPasscode || '');
      if (!verifyPasscode(currentPasscode, target.passcodeHash)) {
        res.status(403).json({error: 'Kata sandi saat ini tidak cocok.'});
        return;
      }
      if (newPasscode.length < 6) {
        res.status(400).json({error: 'Kata sandi baru minimal 6 karakter.'});
        return;
      }
      target.passcodeHash = hashPasscode(newPasscode);
      saveDatabase(db);
      res.json({updated: true});
    }
  );

  // Customer Password Reset: Request 6-digit WhatsApp OTP (10m expiry, rate-limited, no OTP leak)
  app.post('/api/customer/request-reset-otp', async (req, res) => {
    const phoneNorm = normalizePhoneDigits(String(req.body?.phone || ''));
    if (phoneNorm.length < 8) {
      res.status(400).json({error: 'Masukkan nomor HP/WhatsApp yang valid (minimal 8 digit).'});
      return;
    }

    const db = loadDatabase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const activeLock = db.customerResetOtps.find(
      (r) => r.phoneNorm === phoneNorm && r.lockedUntil && Date.parse(r.lockedUntil) > nowMs
    );
    if (activeLock) {
      res.status(429).json({
        error:
          'Permintaan reset sandi untuk nomor ini sedang dibatasi sementara (15 menit) karena percobaan salah berulang.',
      });
      return;
    }

    const recentRequestsCount = db.customerResetOtps.filter(
      (r) => r.phoneNorm === phoneNorm && nowMs - Date.parse(r.createdAt) < 10 * 60 * 1000
    ).length;
    if (recentRequestsCount >= 5) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan kode OTP dalam 10 menit. Tunggu sebentar atau hubungi Pemilik Toko.',
      });
      return;
    }

    const customer = db.customers.find((c) => normalizePhoneDigits(c.phone) === phoneNorm);
    let waSent = false;
    if (customer) {
      for (const prev of db.customerResetOtps) {
        if (prev.phoneNorm === phoneNorm && !prev.usedAt) {
          prev.usedAt = nowIso;
        }
      }
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
      db.customerResetOtps.unshift({
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        customerId: customer.id,
        phoneNorm,
        otpHash: hashResetOtp(phoneNorm, otpCode),
        expiresAt,
        createdAt: nowIso,
        failedAttempts: 0,
      });
      if (db.customerResetOtps.length > 100) {
        db.customerResetOtps = db.customerResetOtps.slice(0, 100);
      }

      const waRes = await sendOfficialWhatsappViaApi(db, {
        to: customer.phone,
        customerName: customer.name,
        message: `[${db.settings.name}] Kode OTP reset kata sandi akun Anda: ${otpCode}. Berlaku 10 menit dan hanya untuk 1 kali pakai. Jangan bagikan ke siapa pun.`,
      });
      waSent = waRes.sent;
      saveDatabase(db);
    }

    res.json({
      requested: true,
      expiresInMinutes: 10,
      waSent,
      message: waSent
        ? 'Kode OTP 6 digit telah dikirim ke WhatsApp Anda (berlaku 10 menit).'
        : 'Permintaan OTP dicatat (berlaku 10 menit). Jika Gateway WA belum aktif otomatis, hubungi WhatsApp Pemilik Toko untuk menerima kode OTP 6 digit.',
    });
  });

  // Customer Password Reset: Verify 6-digit OTP & set new passcode (single-use, max 5 failed -> 15m lockout)
  app.post('/api/customer/reset-password', (req, res) => {
    const phoneNorm = normalizePhoneDigits(String(req.body?.phone || ''));
    const otpCode = String(req.body?.otpCode || '').trim();
    const newPasscode = String(req.body?.newPasscode || '');

    if (phoneNorm.length < 8) {
      res.status(400).json({error: 'Masukkan nomor HP terdaftar yang valid.'});
      return;
    }
    if (!/^\d{6}$/.test(otpCode)) {
      res.status(400).json({error: 'Masukkan kode OTP 6 digit angka.'});
      return;
    }
    if (newPasscode.length < 6) {
      res.status(400).json({error: 'Kata sandi baru minimal 6 karakter.'});
      return;
    }

    const db = loadDatabase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const activeLock = db.customerResetOtps.find(
      (r) => r.phoneNorm === phoneNorm && r.lockedUntil && Date.parse(r.lockedUntil) > nowMs
    );
    if (activeLock) {
      res.status(429).json({
        error:
          'Terlalu banyak percobaan OTP salah. Akun dikunci sementara selama 15 menit atau minta Pemilik mereset.',
      });
      return;
    }

    const otpRecord = db.customerResetOtps.find(
      (r) => r.phoneNorm === phoneNorm && !r.usedAt
    );
    if (!otpRecord || Date.parse(otpRecord.expiresAt) < nowMs) {
      res.status(400).json({
        error: 'Kode OTP tidak ditemukan atau sudah kedaluwarsa (maks. 10 menit). Minta kode OTP baru.',
      });
      return;
    }

    const candidateHash = hashResetOtp(phoneNorm, otpCode);
    const matches = crypto.timingSafeEqual(
      Buffer.from(candidateHash, 'hex'),
      Buffer.from(otpRecord.otpHash, 'hex')
    );

    if (!matches) {
      otpRecord.failedAttempts += 1;
      if (otpRecord.failedAttempts >= 5) {
        otpRecord.lockedUntil = new Date(nowMs + 15 * 60 * 1000).toISOString();
        otpRecord.usedAt = nowIso;
        saveDatabase(db);
        res.status(429).json({
          error:
            'Terlalu banyak percobaan OTP salah (5x). Silakan tunggu 15 menit atau hubungi Pemilik Toko.',
        });
        return;
      }
      saveDatabase(db);
      res.status(401).json({
        error: `Kode OTP salah. Sisa percobaan sebelum terkunci: ${5 - otpRecord.failedAttempts} kali.`,
      });
      return;
    }

    const customer = db.customers.find((c) => c.id === otpRecord.customerId);
    if (!customer) {
      res.status(404).json({error: 'Akun pelanggan tidak ditemukan.'});
      return;
    }

    customer.passcodeHash = hashPasscode(newPasscode);
    otpRecord.usedAt = nowIso;
    recordAuditLog(
      db,
      {id: customer.id, displayName: customer.name, role: 'PELANGGAN'},
      'RESET_SANDI_PELANGGAN_OTP',
      customer.phone,
      `Pelanggan mereset kata sandi akun via verifikasi OTP WhatsApp`
    );
    saveDatabase(db);
    res.json({reset: true});
  });

  // --- PUBLIC STOREFRONT ROUTES ---
  app.get('/api/public/store', (_req, res) => {
    const db = loadDatabase();
    if (releaseExpiredQrisLocks(db)) {
      saveDatabase(db);
    }
    res.json({
      settings: sanitizeSettingsForPublic(db.settings),
      products: db.products.map(sanitizeProductForPublic),
    });
  });

  app.post('/api/public/orders', async (req, res) => {
    const db = loadDatabase();
    if (releaseExpiredQrisLocks(db)) {
      saveDatabase(db);
    }
    if (db.settings.outsideHoursPolicy === 'BLOCK') {
      const openStatus = parseStoreOpenStatus(db.settings.hours, db.settings.daysOpen);
      if (!openStatus.isOpen) {
        res.status(403).json({
          error: `Toko sedang tutup (${openStatus.hoursLabel} · ${openStatus.daysLabel}). Pesanan online dibuka kembali saat jam operasional.`,
        });
        return;
      }
    }
    const idempotencyKey = String(req.body?.idempotencyKey || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 80);
    if (idempotencyKey.length >= 8) {
      const existingOrder = db.orders.find((o) => o.clientRequestId === idempotencyKey);
      if (existingOrder) {
        res.status(200).json({
          order: sanitizeOrderForPublic(existingOrder),
          deduplicated: true,
        });
        return;
      }
    }

    const loggedInCustomer = extractCustomerFromHeader(req, db);

    const customerName = String(req.body?.customerName || loggedInCustomer?.name || '').trim();
    const phone = String(req.body?.phone || loggedInCustomer?.phone || '').trim();
    const deliveryMethod =
      req.body?.deliveryMethod === 'pickup' ? 'pickup' : 'cod';
    const addressNote = String(
      req.body?.addressNote ||
        (deliveryMethod === 'cod' ? loggedInCustomer?.defaultAddress : '') ||
        ''
    ).trim();
    const notes = String(req.body?.notes || '').trim();
    const requestedPayment = req.body?.paymentMethod;
    const paymentMethod: PaymentMethod =
      requestedPayment === 'QRIS'
        ? 'QRIS'
        : requestedPayment === 'TRANSFER'
          ? 'TRANSFER'
          : requestedPayment === 'EWALLET'
            ? 'EWALLET'
            : deliveryMethod === 'cod'
              ? 'COD'
              : 'TUNAI';

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (customerName.length < 2 || phone.length < 6) {
      res.status(400).json({
        error: 'Nama pemesan dan nomor HP/WhatsApp wajib diisi dengan benar.',
      });
      return;
    }

    if (deliveryMethod === 'cod' && addressNote.length < 4) {
      res.status(400).json({
        error: 'Alamat atau patokan pengantaran wajib diisi untuk pesanan COD.',
      });
      return;
    }

    if (rawItems.length === 0) {
      res.status(400).json({error: 'Keranjang belanja masih kosong.'});
      return;
    }

    const verifiedItems: OrderItem[] = [];
    const usedUnitQty = new Map<string, number>();
    const usedWeighedGrams = new Map<string, number>();

    for (const raw of rawItems) {
      const productId = String(raw?.productId || '');
      const variantId = String(raw?.variantId || '');
      const qty = Math.floor(Number(raw?.quantity || 0));

      if (!productId || qty <= 0 || qty > 100) {
        res.status(400).json({error: 'Jumlah atau item pesanan tidak valid.'});
        return;
      }

      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        res.status(404).json({error: 'Salah satu produk tidak ditemukan.'});
        return;
      }

      if (raw?.isWeighedItem || (product.sellByWeight && raw?.weightGrams !== undefined)) {
        const primaryVar =
          (variantId ? product.variants.find((v) => v.id === variantId) : undefined) ??
          product.variants[0];
        const pricePerKg = product.pricePerKg ?? primaryVar?.price ?? 0;
        const weightGrams = Math.round(Number(raw?.weightGrams || 0));

        if (!product.sellByWeight || !primaryVar || pricePerKg < 500 || qty > 50) {
          res.status(400).json({error: `Produk ${product.name} tidak valid untuk pesanan timbang.`});
          return;
        }
        if (!Number.isFinite(weightGrams) || weightGrams <= 0 || weightGrams > RETAIL_SCALE_MAX_GRAMS) {
          res.status(400).json({
            error: `Berat timbangan ${product.name} maksimal ${RETAIL_SCALE_MAX_GRAMS / 1000} kg per item untuk belanja online.`,
          });
          return;
        }

        const calc = calculatePriceFromGrams({
          grossGrams: weightGrams,
          pricePerKg,
          settings: RETAIL_SCALE_SETTINGS,
        });

        if (!calc.ok) {
          res.status(400).json({error: calc.error || `Berat timbangan ${product.name} tidak valid.`});
          return;
        }
        if (calc.netGrams < 10 || calc.finalSubtotal < 100) {
          res.status(400).json({
            error: 'Minimal pembelian barang timbang online adalah 10 gram (min. subtotal Rp 100).',
          });
          return;
        }

        const availableGrams = getVariantStockGrams(primaryVar);
        const weightKey = `${product.id}__${primaryVar.id}`;
        const prevGrams = usedWeighedGrams.get(weightKey) || 0;
        const neededGrams = prevGrams + calc.netGrams * qty;
        if (availableGrams < neededGrams) {
          res.status(409).json({
            error: `Stok ${product.name} hanya tersisa ${formatGramsSummary(availableGrams).compactWeightLabel}.`,
          });
          return;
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

      const variant = product.variants.find((v) => v.id === variantId);
      if (!variant) {
        res.status(404).json({error: 'Salah satu varian produk tidak ditemukan.'});
        return;
      }

      const unitKey = `${product.id}__${variant.id}`;
      const prevQty = usedUnitQty.get(unitKey) || 0;
      if (variant.stock < prevQty + qty) {
        res.status(409).json({
          error: `Stok ${product.name} (${variant.label}) hanya tersisa ${variant.stock}.`,
        });
        return;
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

    const subtotal = verifiedItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    );
    const customerCoords = parseGeoPoint(req.body?.customerCoords);
    const feeInfo = computeDeliveryFeeSummary({
      deliveryMethod,
      subtotal,
      settings: db.settings,
      requestedZone: req.body?.deliveryZone,
      customerCoords,
    });

    if (feeInfo.outOfRange) {
      res.status(400).json({
        error: `Lokasi pengantaran berjarak ±${feeInfo.distanceKm?.toFixed(1)} km, melebihi batas jarak antar toko (${feeInfo.maxRadiusKm} km). Silakan pilih metode Ambil di Toko atau hubungi WhatsApp toko.`,
      });
      return;
    }

    const now = new Date().toISOString();
    for (const item of verifiedItems) {
      const product = db.products.find((p) => p.id === item.productId)!;
      const variant = product.variants.find((v) => v.id === item.variantId)!;
      applyOrderItemStockDelta(variant, item, -1);
      syncProductAvailability(product);
      db.stockMovements.unshift({
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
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
      id: `ord-${crypto.randomUUID().slice(0, 8)}`,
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
      clientRequestId: idempotencyKey.length >= 8 ? idempotencyKey : undefined,
      createdAt: now,
      updatedAt: now,
    };

    db.orders.unshift(newOrder);
    saveDatabase(db);

    // Fire-and-forget Owner WhatsApp alert when gateway is configured
    let ownerNotified = false;
    const ownerWaTarget = (db.settings.whatsappNumber || '6285769535733').trim();
    if (ownerWaTarget.replace(/\D/g, '').length >= 8) {
      try {
        const ownerRes = await sendOfficialWhatsappViaApi(db, {
          to: ownerWaTarget,
          orderNumber: newOrder.orderNumber,
          customerName: newOrder.customerName,
          message: `[${db.settings.name}] Pesanan Baru #${newOrder.orderNumber} a/n ${newOrder.customerName} (${newOrder.deliveryMethod === 'cod' ? 'Antar COD' : 'Ambil Toko'}) Total Rp ${newOrder.total.toLocaleString('id-ID')} (${newOrder.paymentMethod}). Segera cek Portal Staf.`,
        });
        ownerNotified = ownerRes.sent;
      } catch {
        ownerNotified = false;
      }
    }

    res.status(201).json({
      order: sanitizeOrderForPublic(newOrder),
      ownerNotified,
    });
  });

  // Dynamic QRIS automatic settlement check/webhook simulation for public order
  app.post('/api/public/orders/:orderNumber/qris-pay', async (req, res) => {
    const db = loadDatabase();
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const loggedInCustomer = extractCustomerFromHeader(req, db);
    const phoneLast4 = String(req.body?.phoneLast4 || '')
      .replace(/\D/g, '')
      .slice(-4);

    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      res.status(404).json({error: 'Pesanan tidak ditemukan.'});
      return;
    }

    const ownsByToken = loggedInCustomer && doesCustomerOwnOrder(loggedInCustomer, order);
    const ownsByPhone =
      phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      res.status(403).json({
        error: 'Verifikasi pelanggan tidak cocok. Masukkan 4 digit akhir nomor HP pemesan.',
      });
      return;
    }

    if (order.paymentMethod !== 'QRIS' || !order.qris) {
      res.status(400).json({error: 'Pesanan ini tidak menggunakan pembayaran QRIS.'});
      return;
    }

    if (order.qris.gatewayStatus === 'PAID' || order.paymentStatus === 'LUNAS') {
      res.json({order: sanitizeOrderForPublic(order)});
      return;
    }

    const now = new Date().toISOString();
    if (
      order.qris.gatewayStatus === 'EXPIRED' ||
      Date.now() > new Date(order.qris.expiresAt).getTime()
    ) {
      releaseExpiredQrisLocks(db);
      order.qris.gatewayStatus = 'EXPIRED';
      saveDatabase(db);
      res.status(410).json({
        error: 'QRIS telah kedaluwarsa dan kunci stok sudah dilepas. Silakan buat pesanan baru.',
      });
      return;
    }

    if (order.status === 'DIBATALKAN') {
      res.status(409).json({
        error: 'Pesanan ini sudah dibatalkan sehingga pembayaran QRIS tidak dapat diproses.',
      });
      return;
    }

    order.qris.gatewayStatus = 'PAID';
    order.qris.paidAt = now;
    order.paymentStatus = 'LUNAS';
    order.updatedAt = now;

    if (!db.ledger.some((l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${order.orderNumber}`))) {
      db.ledger.unshift({
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        type: 'MASUK',
        category: order.deliveryMethod === 'cod' ? 'Penjualan COD (QRIS)' : 'Penjualan QRIS',
        description: `Pembayaran QRIS #${order.orderNumber} (${order.customerName})`,
        amount: order.total,
        paymentMethod: 'QRIS',
        actorName: 'Payment Gateway QRIS',
        createdAt: now,
      });
    }

    const activeShift = db.shifts.find((s) => s.status === 'TERBUKA');
    if (activeShift) {
      activeShift.qrisSalesTotal += order.total;
    }

    await appendAndDispatchWhatsappNotification(
      db,
      order,
      'QRIS_LUNAS',
      'Sistem QRIS Otomatis',
      resolveRequestStoreUrl(req, db.settings)
    );
    recordAuditLog(
      db,
      {id: 'gateway-qris', displayName: 'Payment Gateway QRIS', role: 'SISTEM'},
      'QRIS_LUNAS',
      order.orderNumber,
      `Pembayaran QRIS otomatis Rp ${order.total.toLocaleString('id-ID')} a/n ${order.customerName}`
    );

    saveDatabase(db);
    res.json({order: sanitizeOrderForPublic(order)});
  });

  function handlePublicTrackOrder(
    req: express.Request,
    res: express.Response,
    codeRaw: unknown,
    phoneRaw: unknown
  ) {
    const db = loadDatabase();
    if (releaseExpiredQrisLocks(db)) {
      saveDatabase(db);
    }
    const code = String(codeRaw || '').trim().toUpperCase();
    const phoneSuffix = String(phoneRaw || '')
      .replace(/\D/g, '')
      .slice(-4);
    const loggedInCustomer = extractCustomerFromHeader(req, db);

    if (!code) {
      res.status(400).json({error: 'Masukkan kode pesanan (contoh: DJ-1001).'});
      return;
    }

    const order = db.orders.find((o) => {
      if (o.orderNumber.toUpperCase() !== code) return false;
      if (loggedInCustomer && doesCustomerOwnOrder(loggedInCustomer, o)) return true;
      const orderDigits = o.phone.replace(/\D/g, '');
      return phoneSuffix.length >= 4 && orderDigits.endsWith(phoneSuffix);
    });

    if (!order) {
      res.status(404).json({
        error: 'Pesanan tidak ditemukan atau 4 digit terakhir nomor HP tidak cocok.',
      });
      return;
    }

    const complaints = db.complaints.filter((c) => c.orderId === order.id);

    res.json({
      storeCoords: db.settings.storeCoords || null,
      order: sanitizeOrderForPublic(order),
      complaints,
    });
  }

  app.get('/api/public/orders/track', (req, res) => {
    handlePublicTrackOrder(req, res, req.query?.code, req.query?.phone);
  });

  app.post('/api/public/orders/track', (req, res) => {
    handlePublicTrackOrder(req, res, req.body?.code, req.body?.phoneLast4 ?? req.body?.phone);
  });

  // Public order cancellation (only while status is MENUNGGU)
  app.post('/api/public/orders/:orderNumber/cancel', (req, res) => {
    const db = loadDatabase();
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const loggedInCustomer = extractCustomerFromHeader(req, db);
    const phoneLast4 = String(req.body?.phoneLast4 || '')
      .replace(/\D/g, '')
      .slice(-4);

    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      res.status(404).json({error: 'Pesanan tidak ditemukan.'});
      return;
    }

    const ownsByToken = loggedInCustomer && doesCustomerOwnOrder(loggedInCustomer, order);
    const ownsByPhone =
      phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      res.status(403).json({
        error: 'Verifikasi pemilik pesanan gagal. Masukkan 4 digit akhir nomor HP pemesan.',
      });
      return;
    }

    if (order.status !== 'MENUNGGU') {
      res.status(409).json({
        error: 'Pesanan yang sudah disiapkan atau dalam pengantaran tidak dapat dibatalkan mandiri. Hubungi toko.',
      });
      return;
    }

    if (order.paymentStatus === 'LUNAS') {
      res.status(409).json({
        error: 'Pesanan yang sudah dibayar lunas (QRIS) tidak dapat dibatalkan mandiri. Ajukan komplain/retur atau hubungi toko.',
      });
      return;
    }

    const now = new Date().toISOString();
    order.status = 'DIBATALKAN';
    order.updatedAt = now;
    if (req.body?.reason) {
      order.notes = [order.notes, `Batal pelanggan: ${String(req.body.reason).trim()}`]
        .filter(Boolean)
        .join(' · ');
    }

    for (const item of order.items) {
      const product = db.products.find((p) => p.id === item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (product && variant) {
        applyOrderItemStockDelta(variant, item, 1);
        syncProductAvailability(product);
        db.stockMovements.unshift({
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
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

    recordAuditLog(
      db,
      {
        id: loggedInCustomer?.id || 'customer-guest',
        displayName: order.customerName,
        role: 'PELANGGAN',
      },
      'BATAL_PESANAN',
      order.orderNumber,
      `Pelanggan membatalkan pesanan #${order.orderNumber}`
    );
    saveDatabase(db);
    res.json({order: sanitizeOrderForPublic(order)});
  });

  // Public complaint submission (verified by customer token or orderNumber + phoneLast4)
  app.post('/api/public/complaints', (req, res) => {
    const db = loadDatabase();
    const loggedInCustomer = extractCustomerFromHeader(req, db);

    const orderNumber = String(req.body?.orderNumber || '').trim().toUpperCase();
    const phoneLast4 = String(req.body?.phoneLast4 || '')
      .replace(/\D/g, '')
      .slice(-4);
    const category = req.body?.category as ComplaintCategory;
    const requestedResolution = req.body?.requestedResolution as ComplaintResolution;
    const description = String(req.body?.description || '').trim();
    if (
      req.body?.evidencePhoto !== undefined &&
      String(req.body.evidencePhoto).trim() !== '' &&
      !isValidUploadedPhoto(req.body.evidencePhoto)
    ) {
      res.status(400).json({
        error: 'Format foto bukti tidak valid. Gunakan file gambar JPG, PNG, atau WebP.',
      });
      return;
    }
    const evidencePhoto = isValidUploadedPhoto(req.body?.evidencePhoto)
      ? req.body.evidencePhoto.trim()
      : undefined;

    if (
      !orderNumber ||
      !VALID_COMPLAINT_CATEGORIES.includes(category) ||
      !VALID_COMPLAINT_RESOLUTIONS.includes(requestedResolution) ||
      description.length < 8
    ) {
      res.status(400).json({
        error: 'Lengkapi kode pesanan, kategori kendala, solusi yang diinginkan, dan keterangan (min. 8 karakter).',
      });
      return;
    }

    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      res.status(404).json({error: 'Pesanan tidak ditemukan.'});
      return;
    }

    const ownsByToken = loggedInCustomer && doesCustomerOwnOrder(loggedInCustomer, order);
    const ownsByPhone =
      phoneLast4.length === 4 && order.phone.replace(/\D/g, '').endsWith(phoneLast4);
    if (!ownsByToken && !ownsByPhone) {
      res.status(403).json({
        error: 'Verifikasi pemilik pesanan gagal. Pastikan 4 digit akhir nomor HP sesuai.',
      });
      return;
    }

    const hasActiveOrSettledRefundComplaint = db.complaints.some(
      (c) =>
        c.orderId === order.id &&
        (c.status === 'BARU' ||
          c.status === 'DIPROSES' ||
          ((c.status === 'DISETUJUI' || c.status === 'SELESAI') && (c.refundAmount || 0) > 0))
    );
    if (hasActiveOrSettledRefundComplaint) {
      res.status(409).json({
        error: 'Laporan komplain untuk pesanan ini sedang ditangani atau sudah diselesaikan.',
      });
      return;
    }

    db.complaintSeq += 1;
    const now = new Date().toISOString();
    const complaint: ComplaintRecord = {
      id: `cmp-${crypto.randomUUID().slice(0, 8)}`,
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
    recordAuditLog(
      db,
      {
        id: loggedInCustomer?.id || 'customer-guest',
        displayName: order.customerName,
        role: 'PELANGGAN',
      },
      'AJUKAN_KOMPLAIN',
      complaint.complaintNumber,
      `Komplain untuk #${order.orderNumber}: ${category}`
    );
    saveDatabase(db);

    res.status(201).json({complaint});
  });

  // --- PROTECTED OPERATIONAL ROUTES ---
  app.get('/api/ops/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    if (releaseExpiredQrisLocks(db)) {
      saveDatabase(db);
    }
    const role = req.user!.role;
    const isLeadership = role === 'PEMILIK' || role === 'DIREKTUR';

    const totalRevenue = db.ledger
      .filter((l) => l.type === 'MASUK')
      .reduce((sum, l) => sum + l.amount, 0);
    const totalExpense = db.ledger
      .filter((l) => l.type === 'KELUAR')
      .reduce((sum, l) => sum + l.amount, 0);

    // Gross profit estimate across completed orders minus approved refunds/deductions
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
        .reduce((orderSum, ord) => {
          const orderGross = ord.items.reduce(
            (itemSum, i) =>
              itemSum +
              (i.unitPrice - (i.costPrice > 0 ? i.costPrice : Math.round(i.unitPrice * 0.85))) *
                i.quantity,
            0
          );
          return orderSum + orderGross - (ord.discountAmount || 0);
        }, 0) - totalRefundDeductions;

    const pendingOrdersCount = db.orders.filter(
      (o) => o.status === 'MENUNGGU' || o.status === 'DISIAPKAN'
    ).length;
    const activeDeliveriesCount = db.orders.filter(
      (o) => o.deliveryMethod === 'cod' && o.status === 'DIANTAR'
    ).length;
    const lowStockCount = db.products.reduce(
      (count, p) => count + p.variants.filter((v) => v.stock <= v.minStock).length,
      0
    );
    const totalKasbonOutstanding = db.kasbon.reduce(
      (sum, k) => sum + Math.max(0, k.amountDue - k.totalPaid),
      0
    );
    const pendingSupplierDeliveriesCount = db.supplierDeliveries.filter(
      (d) => d.status === 'MENUNGGU_TERIMA'
    ).length;
    const pendingComplaintsCount = db.complaints.filter(
      (c) => c.status === 'BARU' || c.status === 'DIPROSES'
    ).length;
    const openShiftsCount = db.shifts.filter((s) => s.status === 'TERBUKA').length;
    const negativeMarginCount = db.products.reduce(
      (count, p) => count + p.variants.filter((v) => (v.costPrice ?? 0) >= v.price).length,
      0
    );
    const unsettledCodOrders = getUnsettledCodOrders(db);
    const unsettledCodCount = unsettledCodOrders.length;
    const unsettledCodAmount = unsettledCodOrders.reduce((sum, o) => sum + o.total, 0);

    const canSeeFinancialOverview = isLeadership || role === 'KEUANGAN';

    let scopedProducts: Product[] = [];
    if (isLeadership || role === 'GUDANG') {
      scopedProducts = db.products;
    } else if (role === 'KASIR' || role === 'PEMASOK') {
      scopedProducts = db.products.map(sanitizeProductForPublic);
    }

    const storeBaseUrl = resolveRequestStoreUrl(req, db.settings);
    const shouldMaskPhone = Boolean(db.settings.maskCustomerPhoneForStaff);

    let scopedOrders: Order[] = [];
    if (isLeadership) {
      scopedOrders = db.orders;
    } else if (role === 'KASIR') {
      scopedOrders = db.orders.map((o) => {
        const cleaned = sanitizeOrderItemsForRole(o);
        if (!shouldMaskPhone) return cleaned;
        return {
          ...cleaned,
          waContactLink: o.phone.replace(/\D/g, '').length >= 8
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
      scopedOrders = db.orders
        .filter((o) => o.source === 'ONLINE')
        .map(sanitizeOrderItemsForRole);
    } else if (role === 'KURIR') {
      scopedOrders = db.orders
        .filter((o) => o.deliveryMethod === 'cod')
        .map((o) => {
          const cleaned = sanitizeOrderItemsForRole(o);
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
      scopedSupplierDeliveries = db.supplierDeliveries
        .filter((d) => d.supplierId === req.user!.id)
        .map((d) => ({...d}));
    }

    let scopedComplaints: ComplaintRecord[] = [];
    if (isLeadership || role === 'KASIR' || role === 'GUDANG') {
      scopedComplaints = db.complaints;
    }

    let scopedShifts: CashierShift[] = [];
    if (isLeadership || role === 'KASIR' || role === 'KEUANGAN') {
      scopedShifts = db.shifts.slice(0, 30);
    }

    const waStatus = buildPublicWhatsappGatewayStatus(db);
    const whatsappAutoEnabled =
      (isLeadership || role === 'KASIR' || role === 'KURIR') &&
      waStatus.enabled &&
      waStatus.configured;

    res.json({
      user: req.user,
      settings: db.settings,
      whatsappAutoEnabled,
      whatsappGatewayStatus: role === 'PEMILIK' ? waStatus : undefined,
      overview: {
        totalRevenue: canSeeFinancialOverview ? totalRevenue : 0,
        totalExpense: canSeeFinancialOverview ? totalExpense : 0,
        netCash: canSeeFinancialOverview ? totalRevenue - totalExpense : 0,
        estimatedProfit: isLeadership ? estimatedProfit : 0,
        pendingOrdersCount:
          isLeadership || role === 'KASIR' || role === 'GUDANG' ? pendingOrdersCount : 0,
        activeDeliveriesCount: isLeadership || role === 'KURIR' ? activeDeliveriesCount : 0,
        lowStockCount:
          isLeadership || role === 'GUDANG' || role === 'PEMASOK' ? lowStockCount : 0,
        negativeMarginCount:
          isLeadership || role === 'GUDANG' ? negativeMarginCount : 0,
        unsettledCodCount:
          canSeeFinancialOverview || role === 'KASIR' || role === 'KURIR' ? unsettledCodCount : 0,
        unsettledCodAmount:
          canSeeFinancialOverview || role === 'KASIR' || role === 'KURIR' ? unsettledCodAmount : 0,
        totalKasbonOutstanding: canSeeFinancialOverview ? totalKasbonOutstanding : 0,
        totalOrders: isLeadership || role === 'KASIR' ? db.orders.length : 0,
        pendingSupplierDeliveriesCount:
          isLeadership || role === 'GUDANG' || role === 'PEMASOK'
            ? pendingSupplierDeliveriesCount
            : 0,
        pendingComplaintsCount:
          isLeadership || role === 'KASIR' || role === 'GUDANG' ? pendingComplaintsCount : 0,
        openShiftsCount: isLeadership || role === 'KASIR' ? openShiftsCount : 0,
        ...(isLeadership || role === 'KASIR' || role === 'KEUANGAN'
          ? computeTodayClosingBreakdown(db)
          : {}),
      },
      products: scopedProducts,
      orders: scopedOrders,
      stockMovements: isLeadership || role === 'GUDANG' ? db.stockMovements.slice(0, 80) : [],
      ledger: canSeeFinancialOverview ? db.ledger.slice(0, 120) : [],
      kasbon: isLeadership || role === 'KEUANGAN' || role === 'KASIR' ? db.kasbon : [],
      supplierDeliveries: scopedSupplierDeliveries,
      complaints: scopedComplaints,
      shifts: scopedShifts,
      auditLogs: isLeadership ? db.auditLogs.slice(0, 80) : [],
      approvalRequests: isLeadership
        ? db.approvalRequests.slice(0, 60)
        : ['KASIR', 'GUDANG', 'KEUANGAN'].includes(role)
          ? db.approvalRequests.filter((r) => r.requestedById === req.user!.id).slice(0, 25)
          : [],
      couriers:
        isLeadership || role === 'KASIR' || role === 'KURIR'
          ? db.staff
              .filter((s) => s.active && s.role === 'KURIR')
              .map((s) => ({
                id: s.id,
                username: s.username,
                displayName: s.displayName,
                role: s.role,
                active: s.active,
                createdAt: s.createdAt,
              }))
          : [],
      staff: isLeadership
        ? db.staff.map((s) => ({
            id: s.id,
            username: s.username,
            displayName: s.displayName,
            role: s.role,
            active: s.active,
            createdAt: s.createdAt,
          }))
        : [],
      customers: isLeadership
        ? db.customers.map(buildCustomerProfileResponse)
        : [],
    });
  });

  // Pemilik & Direktur: Update Store Settings (Merchant QRIS reserved to PEMILIK)
  app.patch(
    '/api/ops/settings',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const isOwner = req.user!.role === 'PEMILIK';
      const name = String(req.body?.name ?? db.settings.name).trim();
      const tagline = String(req.body?.tagline ?? db.settings.tagline).trim();
      const streetAddress = String(req.body?.streetAddress ?? db.settings.streetAddress).trim();
      const district = String(req.body?.district ?? db.settings.district).trim();
      const province = String(req.body?.province ?? db.settings.province).trim();
      const fullAddress = String(req.body?.fullAddress ?? db.settings.fullAddress).trim();
      const rawMapsUrl = String(req.body?.mapsUrl ?? db.settings.mapsUrl).trim();
      if (req.body?.mapsUrl !== undefined && !isValidHttpOrHttpsUrl(rawMapsUrl)) {
        res.status(400).json({error: 'Tautan Google Maps harus berupa URL http/https yang valid.'});
        return;
      }
      const safeMapsUrl = isValidHttpOrHttpsUrl(rawMapsUrl) ? rawMapsUrl : db.settings.mapsUrl;
      const rawStoreUrl =
        req.body?.storeUrl !== undefined
          ? String(req.body.storeUrl).trim()
          : db.settings.storeUrl || '';
      if (req.body?.storeUrl !== undefined && rawStoreUrl !== '' && !isValidHttpOrHttpsUrl(rawStoreUrl)) {
        res.status(400).json({error: 'URL Toko harus berupa alamat http/https yang valid.'});
        return;
      }
      const safeStoreUrl = !rawStoreUrl
        ? ''
        : isValidHttpOrHttpsUrl(rawStoreUrl)
          ? rawStoreUrl.replace(/\/+$/, '')
          : db.settings.storeUrl || '';

      const hours = String(req.body?.hours || db.settings.hours).trim() || db.settings.hours;
      const daysOpen = String(req.body?.daysOpen || db.settings.daysOpen).trim() || db.settings.daysOpen;
      const deliveryArea =
        String(req.body?.deliveryArea || db.settings.deliveryArea).trim() || db.settings.deliveryArea;
      const deliveryFee = Math.max(0, Number(req.body?.deliveryFee ?? db.settings.deliveryFee));
      const freeDeliveryMin = Math.max(
        0,
        Number(req.body?.freeDeliveryMin ?? db.settings.freeDeliveryMin)
      );
      const outsideDeliveryFee = Math.max(
        0,
        Number(req.body?.outsideDeliveryFee ?? db.settings.outsideDeliveryFee ?? 10000)
      );
      const outsideFreeDeliveryMin = Math.max(
        0,
        Number(req.body?.outsideFreeDeliveryMin ?? db.settings.outsideFreeDeliveryMin ?? 150000)
      );
      const localDeliveryRadiusKm = Math.max(
        0.2,
        Number(req.body?.localDeliveryRadiusKm ?? db.settings.localDeliveryRadiusKm ?? 1.5)
      );
      const maxDeliveryRadiusKm = Math.max(
        0,
        Number(req.body?.maxDeliveryRadiusKm ?? db.settings.maxDeliveryRadiusKm ?? 7)
      );
      const whatsappNumber = String(
        req.body?.whatsappNumber ?? db.settings.whatsappNumber ?? '6285769535733'
      ).trim();
      const rawEmail =
        req.body?.email !== undefined
          ? String(req.body.email).trim()
          : db.settings.email || 'kontak@tokodimasjaya.id';
      if (
        req.body?.email !== undefined &&
        rawEmail !== '' &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ) {
        res.status(400).json({error: 'Format alamat email/Gmail toko tidak valid.'});
        return;
      }
      const email = rawEmail;
      const isPkp =
        typeof req.body?.isPkp === 'boolean' ? req.body.isPkp : Boolean(db.settings.isPkp);
      const npwp = isOwner
        ? req.body?.npwp !== undefined
          ? String(req.body.npwp).replace(/[^0-9.\- ]/g, '').trim().slice(0, 32)
          : db.settings.npwp || ''
        : db.settings.npwp || '';
      const parsedCoords = parseGeoPoint(req.body?.storeCoords);

      const qrisMerchantName = isOwner
        ? String(req.body?.qrisMerchantName ?? db.settings.qrisMerchantName ?? 'TOKO DIMAS JAYA').trim() ||
          db.settings.qrisMerchantName
        : db.settings.qrisMerchantName;
      const qrisNmid = isOwner
        ? String(req.body?.qrisNmid ?? db.settings.qrisNmid ?? 'ID1020260000188').trim() ||
          db.settings.qrisNmid
        : db.settings.qrisNmid;

      const requestedTransferBank =
        req.body?.transferBankInfo !== undefined
          ? String(req.body.transferBankInfo).trim().slice(0, 220)
          : undefined;
      const requestedEwallet =
        req.body?.ewalletInfo !== undefined
          ? String(req.body.ewalletInfo).trim().slice(0, 220)
          : undefined;

      if (
        !isOwner &&
        ((requestedTransferBank !== undefined &&
          requestedTransferBank !== (db.settings.transferBankInfo || '')) ||
          (requestedEwallet !== undefined &&
            requestedEwallet !== (db.settings.ewalletInfo || '')))
      ) {
        res.status(403).json({
          error: 'Informasi rekening bank dan e-wallet toko hanya dapat diubah oleh Pemilik.',
        });
        return;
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

      const validCategories = new Set<string>(STORE_CATEGORIES);
      const rawPromo = req.body?.promoBanner;
      const existingPromo = db.settings.promoBanner ?? {
        enabled: true,
        badge: 'Promo Hari Ini',
        title: 'Gratis Ongkir Gang Makam & Hemat Sembako Harian',
        description:
          'Belanja minimal Rp 50.000 langsung diantar gratis ke rumah, plus stok segar timbang 1 ons s.d. 50 kg setiap hari.',
        ctaLabel: 'Lihat Promo Sembako',
        targetCategory: 'Sembako' as const,
      };
      const nextPromoBanner =
        rawPromo && typeof rawPromo === 'object'
          ? {
              enabled: Boolean((rawPromo as {enabled?: unknown}).enabled),
              badge:
                String((rawPromo as {badge?: unknown}).badge ?? existingPromo.badge)
                  .trim()
                  .slice(0, 40) || 'Promo Hari Ini',
              title:
                String((rawPromo as {title?: unknown}).title ?? existingPromo.title)
                  .trim()
                  .slice(0, 140) || existingPromo.title,
              description: String(
                (rawPromo as {description?: unknown}).description ?? existingPromo.description
              )
                .trim()
                .slice(0, 260),
              ctaLabel:
                String((rawPromo as {ctaLabel?: unknown}).ctaLabel ?? existingPromo.ctaLabel)
                  .trim()
                  .slice(0, 40) || 'Belanja Sekarang',
              targetCategory: validCategories.has(
                String((rawPromo as {targetCategory?: unknown}).targetCategory || '')
              )
                ? (String((rawPromo as {targetCategory?: unknown}).targetCategory) as StoreSettings['promoBanner'] extends infer P
                    ? P extends {targetCategory?: infer C}
                      ? C
                      : never
                    : never)
                : existingPromo.targetCategory || 'Semua',
            }
          : existingPromo;

      if (
        req.body?.heroImage !== undefined &&
        String(req.body.heroImage).trim() !== '' &&
        !isValidUploadedPhoto(req.body.heroImage)
      ) {
        res.status(400).json({error: 'Foto banner etalase wajib berupa file gambar JPG, PNG, atau WebP.'});
        return;
      }
      const nextHeroImage = isValidUploadedPhoto(req.body?.heroImage)
        ? req.body.heroImage.trim()
        : db.settings.heroImage;

      if (
        req.body?.logoImage !== undefined &&
        String(req.body.logoImage).trim() !== '' &&
        !isValidUploadedPhoto(req.body.logoImage)
      ) {
        res.status(400).json({error: 'Logo toko wajib berupa file gambar JPG, PNG, atau WebP.'});
        return;
      }
      const nextLogoImage =
        req.body?.logoImage !== undefined
          ? String(req.body.logoImage).trim() === ''
            ? ''
            : isValidUploadedPhoto(req.body.logoImage)
              ? req.body.logoImage.trim()
              : db.settings.logoImage || ''
          : db.settings.logoImage || '';

      let nextGalleryImages: StoreGalleryItem[] | undefined = db.settings.galleryImages;
      if (Array.isArray(req.body?.galleryImages)) {
        const sanitized: StoreGalleryItem[] = [];
        for (const rawItem of req.body.galleryImages.slice(0, 12)) {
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
            res.status(400).json({error: 'Setiap foto galeri wajib berupa gambar JPG, PNG, atau WebP.'});
            return;
          }
          if (!isValidUploadedPhoto(candidate.image)) continue;
          const title = String(candidate.title || '').trim().slice(0, 80);
          if (!title) continue;
          sanitized.push({
            id:
              String(candidate.id || '')
                .trim()
                .replace(/[^a-zA-Z0-9_-]/g, '')
                .slice(0, 40) || `gal-${crypto.randomUUID().slice(0, 8)}`,
            title,
            caption: String(candidate.caption || '').trim().slice(0, 180),
            image: candidate.image.trim(),
          });
        }
        nextGalleryImages = sanitized;
      }

      const nextStorefrontContent =
        req.body?.storefrontContent !== undefined
          ? sanitizeStorefrontContent(req.body.storefrontContent, db.settings.storefrontContent)
          : resolveStorefrontContent(db.settings.storefrontContent);

      const outsideHoursPolicy =
        req.body?.outsideHoursPolicy === 'BLOCK'
          ? 'BLOCK'
          : req.body?.outsideHoursPolicy === 'ALLOW_PREORDER'
            ? 'ALLOW_PREORDER'
            : db.settings.outsideHoursPolicy ?? 'ALLOW_PREORDER';
      const maskCustomerPhoneForStaff = isOwner
        ? typeof req.body?.maskCustomerPhoneForStaff === 'boolean'
          ? req.body.maskCustomerPhoneForStaff
          : Boolean(db.settings.maskCustomerPhoneForStaff)
        : Boolean(db.settings.maskCustomerPhoneForStaff);
      const defaultKasbonLimit = isOwner
        ? req.body?.defaultKasbonLimit !== undefined
          ? Math.max(0, Math.round(Number(req.body.defaultKasbonLimit) || 0))
          : Math.max(0, Number(db.settings.defaultKasbonLimit || 0))
        : Math.max(0, Number(db.settings.defaultKasbonLimit || 0));

      db.settings = {
        ...db.settings,
        name: name.length >= 2 ? name : db.settings.name,
        tagline: tagline || db.settings.tagline,
        streetAddress: streetAddress || db.settings.streetAddress,
        district: district || db.settings.district,
        province: province || db.settings.province,
        fullAddress: fullAddress || db.settings.fullAddress,
        mapsUrl: safeMapsUrl,
        storeUrl: safeStoreUrl,
        logoImage: nextLogoImage,
        heroImage: nextHeroImage,
        galleryImages: nextGalleryImages,
        hours,
        daysOpen,
        deliveryArea,
        deliveryFee: Number.isFinite(deliveryFee) ? deliveryFee : db.settings.deliveryFee,
        freeDeliveryMin: Number.isFinite(freeDeliveryMin)
          ? freeDeliveryMin
          : db.settings.freeDeliveryMin,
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
        whatsappNumber,
        email,
        isPkp,
        npwp,
        outsideHoursPolicy,
        maskCustomerPhoneForStaff,
        defaultKasbonLimit,
        qrisMerchantName,
        qrisNmid,
        transferBankInfo,
        ewalletInfo,
        promoBanner: nextPromoBanner,
        storefrontContent: nextStorefrontContent,
        storeCoords:
          req.body?.storeCoords === null
            ? null
            : parsedCoords ?? db.settings.storeCoords ?? null,
      };
      if (isOwner && (transferBankInfo !== prevBankInfo || ewalletInfo !== prevEwalletInfo)) {
        recordAuditLog(
          db,
          req.user!,
          'UBAH_REKENING_TOKO',
          'StoreSettings',
          `Pemilik memperbarui informasi rekening transfer / e-wallet toko`
        );
      }
      recordAuditLog(
        db,
        req.user!,
        'UBAH_PENGATURAN',
        'StoreSettings',
        `Perbarui profil, logo, foto etalase, teks beranda, jam buka, ongkir, promo, koordinat, WA & email toko`
      );
      saveDatabase(db);
      res.json({settings: db.settings});
    }
  );

  // Gudang, Direktur & Pemilik: Update Warehouse Unit Options & Advanced Unit Settings
  app.patch(
    '/api/ops/warehouse/unit-settings',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const nextUnitSettings = resolveWarehouseUnitSettings(req.body);
      db.settings = {
        ...db.settings,
        unitSettings: nextUnitSettings,
      };
      const enabledCount = nextUnitSettings.options.filter((o) => o.enabled).length;
      recordAuditLog(
        db,
        req.user!,
        'ATUR_SATUAN_GUDANG',
        'StoreSettings',
        `Atur ${enabledCount} opsi satuan aktif (default ${nextUnitSettings.defaultSellingMode}, min stok ${nextUnitSettings.defaultMinStock})`
      );
      saveDatabase(db);
      res.json({settings: db.settings, unitSettings: nextUnitSettings});
    }
  );

  // Pemilik: Official WhatsApp API Gateway Configuration & Test
  app.patch(
    '/api/ops/whatsapp-config',
    requireAuth,
    requireRoles(['PEMILIK']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const prev = db.whatsappGateway;
      const enabled =
        req.body?.enabled !== undefined
          ? Boolean(req.body.enabled)
          : prev?.enabled ?? false;
      const provider =
        req.body?.provider !== undefined
          ? normalizeWhatsappProvider(req.body.provider)
          : prev?.provider ?? 'META_CLOUD';
      const phoneNumberId =
        req.body?.phoneNumberId !== undefined
          ? String(req.body.phoneNumberId || '').trim()
          : prev?.phoneNumberId || '';
      const rawApiUrl =
        req.body?.apiUrl !== undefined
          ? String(req.body.apiUrl || '').trim()
          : prev?.apiUrl || '';

      if (provider === 'WEBHOOK' && rawApiUrl && !isValidSafeExternalHttpsUrl(rawApiUrl)) {
        res.status(400).json({
          error:
            'URL Webhook wajib menggunakan HTTPS publik yang valid (localhost, IP privat, atau metadata internal dilarang).',
        });
        return;
      }
      if (provider === 'FONNTE' && rawApiUrl && !isValidSafeExternalHttpsUrl(rawApiUrl)) {
        res.status(400).json({
          error: 'URL endpoint Fonnte kustom wajib menggunakan HTTPS publik yang valid.',
        });
        return;
      }

      let apiToken = prev?.apiToken || '';
      if (req.body?.clearSavedToken === true) {
        apiToken = '';
      } else if (typeof req.body?.apiToken === 'string' && req.body.apiToken.trim()) {
        apiToken = req.body.apiToken.trim();
      }

      db.whatsappGateway = {
        enabled,
        provider,
        phoneNumberId: phoneNumberId || undefined,
        apiUrl: rawApiUrl || undefined,
        apiToken: apiToken || undefined,
        updatedAt: new Date().toISOString(),
      };

      const publicStatus = buildPublicWhatsappGatewayStatus(db);
      recordAuditLog(
        db,
        req.user!,
        'KONFIGURASI_WA_API',
        'WhatsappGateway',
        `Provider ${publicStatus.provider} (${publicStatus.enabled ? 'Aktif' : 'Nonaktif'})`
      );
      saveDatabase(db);
      res.json({whatsappGatewayStatus: publicStatus});
    }
  );

  app.post(
    '/api/ops/whatsapp-config/test',
    requireAuth,
    requireRoles(['PEMILIK']),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const targetPhone = String(
        req.body?.phone || db.settings.whatsappNumber || ''
      ).trim();
      const message =
        String(req.body?.message || '').trim() ||
        `[Uji Coba API Resmi] Koneksi WhatsApp otomatis untuk *${db.settings.name}* berhasil terhubung.`;

      const result = await sendOfficialWhatsappViaApi(db, {
        to: targetPhone,
        message,
        trigger: 'TEST',
        customerName: req.user!.displayName,
      });

      res.json({
        sent: result.sent,
        attempted: result.attempted,
        detail: result.detail,
        deliveryMode: result.attempted ? 'AUTO_API' : 'MANUAL_LINK',
      });
    }
  );

  // Pemilik & Direktur: Staff & Division Management (with strict hierarchical boundaries)
  app.post(
    '/api/ops/staff',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const displayName = String(req.body?.displayName || '').trim();
      const username = String(req.body?.username || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '');
      const role = req.body?.role as DivisionRole;
      const passcode = String(req.body?.passcode || '');

      if (
        displayName.length < 2 ||
        username.length < 3 ||
        !VALID_ROLES.includes(role) ||
        passcode.length < 6
      ) {
        res.status(400).json({
          error:
            'Data staf tidak lengkap (nama, username min. 3 karakter, divisi valid, dan sandi min. 6 karakter).',
        });
        return;
      }

      if (req.user!.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(role)) {
        res.status(403).json({
          error:
            'Direktur hanya dapat membuat akun staf divisi di bawahnya (Kasir, Gudang, Pemasok, Kurir, Keuangan).',
        });
        return;
      }

      const db = loadDatabase();
      if (db.staff.some((s) => s.username.toLowerCase() === username)) {
        res.status(409).json({error: 'Username sudah dipakai oleh staf lain.'});
        return;
      }

      const newStaff: StoredStaff = {
        id: `stf-${crypto.randomUUID().slice(0, 8)}`,
        username,
        displayName,
        role,
        passcodeHash: hashPasscode(passcode),
        active: true,
        createdAt: new Date().toISOString(),
      };

      db.staff.push(newStaff);
      recordAuditLog(
        db,
        req.user!,
        'TAMBAH_STAF',
        newStaff.username,
        `Tambah akun ${newStaff.displayName} (${newStaff.role})`
      );
      saveDatabase(db);

      res.status(201).json({
        staff: {
          id: newStaff.id,
          username: newStaff.username,
          displayName: newStaff.displayName,
          role: newStaff.role,
          active: newStaff.active,
          createdAt: newStaff.createdAt,
        },
      });
    }
  );

  app.patch(
    '/api/ops/staff/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const target = db.staff.find((s) => s.id === req.params.id);
      if (!target) {
        res.status(404).json({error: 'Akun staf tidak ditemukan.'});
        return;
      }

      if (req.user!.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(target.role)) {
        res.status(403).json({
          error: 'Direktur tidak memiliki izin mengubah akun Pemilik atau sesama Direktur.',
        });
        return;
      }

      const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : target.active;
      const nextRole =
        req.body?.role && VALID_ROLES.includes(req.body.role)
          ? (req.body.role as DivisionRole)
          : target.role;
      const activeOwnerCount = db.staff.filter((s) => s.role === 'PEMILIK' && s.active).length;

      if (target.id === req.user!.id && !nextActive) {
        res
          .status(400)
          .json({error: 'Tidak dapat menonaktifkan akun Anda yang sedang aktif.'});
        return;
      }
      if (target.role === 'PEMILIK' && target.active && activeOwnerCount <= 1) {
        if (!nextActive) {
          res.status(400).json({error: 'Minimal satu akun Pemilik aktif harus tetap tersedia.'});
          return;
        }
        if (nextRole !== 'PEMILIK') {
          res.status(400).json({error: 'Tidak dapat menurunkan divisi akun Pemilik aktif terakhir.'});
          return;
        }
      }

      if (typeof req.body?.active === 'boolean') {
        target.active = nextActive;
      }

      if (req.body?.role && VALID_ROLES.includes(req.body.role)) {
        if (
          req.user!.role === 'DIREKTUR' &&
          !DIRECTOR_MANAGED_ROLES.includes(req.body.role)
        ) {
          res.status(403).json({
            error: 'Direktur tidak dapat menaikkan jabatan menjadi Direktur atau Pemilik.',
          });
          return;
        }
        target.role = nextRole;
      }

      if (typeof req.body?.displayName === 'string') {
        const nextName = req.body.displayName.trim();
        if (nextName.length < 2) {
          res.status(400).json({error: 'Nama staf minimal 2 karakter.'});
          return;
        }
        target.displayName = nextName;
      }

      if (typeof req.body?.username === 'string') {
        const nextUsername = req.body.username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '');
        if (nextUsername.length < 3) {
          res.status(400).json({error: 'Username staf minimal 3 karakter.'});
          return;
        }
        if (
          db.staff.some(
            (s) => s.id !== target.id && s.username.toLowerCase() === nextUsername
          )
        ) {
          res.status(409).json({error: 'Username sudah dipakai oleh staf lain.'});
          return;
        }
        target.username = nextUsername;
      }

      if (typeof req.body?.passcode === 'string' && req.body.passcode.length >= 6) {
        target.passcodeHash = hashPasscode(req.body.passcode);
      }

      recordAuditLog(
        db,
        req.user!,
        'UBAH_STAF',
        target.username,
        `Update akun ${target.displayName} (${target.role}, aktif=${target.active})`
      );
      saveDatabase(db);
      res.json({
        staff: {
          id: target.id,
          username: target.username,
          displayName: target.displayName,
          role: target.role,
          active: target.active,
          createdAt: target.createdAt,
        },
      });
    }
  );

  app.delete(
    '/api/ops/staff/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const idx = db.staff.findIndex((s) => s.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({error: 'Akun staf tidak ditemukan.'});
        return;
      }
      const target = db.staff[idx];
      if (target.id === req.user!.id) {
        res.status(400).json({error: 'Tidak dapat menghapus akun yang sedang aktif dipakai.'});
        return;
      }
      if (req.user!.role === 'DIREKTUR' && !DIRECTOR_MANAGED_ROLES.includes(target.role)) {
        res.status(403).json({
          error: 'Direktur tidak dapat menghapus akun Pemilik atau sesama Direktur.',
        });
        return;
      }
      if (
        target.role === 'PEMILIK' &&
        db.staff.filter((s) => s.role === 'PEMILIK' && s.active).length <= 1
      ) {
        res.status(400).json({error: 'Minimal satu akun Pemilik aktif harus tetap tersedia.'});
        return;
      }
      const [removed] = db.staff.splice(idx, 1);
      recordAuditLog(
        db,
        req.user!,
        'HAPUS_STAF',
        removed.username,
        `Hapus akun ${removed.displayName} (${removed.role})`
      );
      saveDatabase(db);
      res.json({deletedId: removed.id});
    }
  );

  // Kasir, Direktur & Pemilik: Point of Sale (with discount, dynamic QRIS & shift tracking)
  app.post(
    '/api/ops/pos',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const customerName = String(req.body?.customerName || 'Pembeli Toko').trim();
      const phone = String(req.body?.phone || '-').trim();
      const paymentMethod = (
        ['TUNAI', 'QRIS', 'TRANSFER', 'EWALLET', 'KASBON'].includes(req.body?.paymentMethod)
          ? req.body.paymentMethod
          : 'TUNAI'
      ) as PaymentMethod;
      const notes = String(req.body?.notes || '').trim();
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (rawItems.length === 0) {
        res.status(400).json({error: 'Belum ada barang di daftar kasir.'});
        return;
      }

      if (paymentMethod === 'KASBON' && customerName === 'Pembeli Toko') {
        res.status(400).json({
          error: 'Nama pelanggan wajib diisi jika menggunakan metode Bon / Kasbon.',
        });
        return;
      }

      const db = loadDatabase();
      if (releaseExpiredQrisLocks(db)) {
        saveDatabase(db);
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
          const isLeadershipPos =
            req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR';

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
            linkedProduct && catalogPricePerKg >= 500 && !isLeadershipPos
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
            res.status(400).json({error: 'Nama barang timbang minimal 2 karakter.'});
            return;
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
            res.status(400).json({error: calc.error || 'Data timbangan tidak valid.'});
            return;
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
            res.status(400).json({error: 'Subtotal item timbang harus lebih dari Rp 0.'});
            return;
          }

          if (linkedProduct && linkedVar) {
            const availableGrams = getVariantStockGrams(linkedVar);
            const weightKey = `${linkedProduct.id}__${linkedVar.id}`;
            const prevGrams = usedWeighedGrams.get(weightKey) || 0;
            const neededGrams = prevGrams + calc.netGrams;
            if (availableGrams < neededGrams) {
              res.status(409).json({
                error: `Stok ${linkedProduct.name} hanya tersisa ${formatGramsSummary(availableGrams).compactWeightLabel}.`,
              });
              return;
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

        const productId = String(raw?.productId || '');
        const variantId = String(raw?.variantId || '');
        const qty = Math.floor(Number(raw?.quantity || 0));
        if (!productId || !variantId || qty <= 0) {
          res.status(400).json({error: 'Item kasir tidak valid.'});
          return;
        }
        const product = db.products.find((p) => p.id === productId);
        const variant = product?.variants.find((v) => v.id === variantId);
        if (!product || !variant) {
          res.status(404).json({error: 'Produk tidak ditemukan.'});
          return;
        }
        const unitKey = `${product.id}__${variant.id}`;
        const prevQty = usedUnitQty.get(unitKey) || 0;
        if (variant.stock < prevQty + qty) {
          res.status(409).json({
            error: `Stok ${product.name} (${variant.label}) tinggal ${variant.stock}.`,
          });
          return;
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

      const subtotal = verifiedItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
      );
      const rawDiscount = Math.max(0, Math.round(Number(req.body?.discountAmount || 0)));
      const discountAmount = Math.min(subtotal, Number.isFinite(rawDiscount) ? rawDiscount : 0);
      const total = Math.max(0, subtotal - discountAmount);

      let matchedCustomerLimit = 0;
      if (paymentMethod === 'KASBON') {
        const standing = getCustomerKasbonStanding(db, customerName, phone);
        matchedCustomerLimit = standing.effectiveLimit;
        const canOverrideLimit =
          (req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR') &&
          Boolean(req.body?.overrideCreditLimit);
        if (
          standing.effectiveLimit > 0 &&
          standing.existingRemaining + total > standing.effectiveLimit &&
          !canOverrideLimit
        ) {
          res.status(409).json({
            error: `Total kasbon a/n ${customerName} (${(standing.existingRemaining + total).toLocaleString('id-ID')}) melebihi batas kredit Rp ${standing.effectiveLimit.toLocaleString('id-ID')}. Minta persetujuan Pemilik/Direktur atau lunasi sebagian bon dahulu.`,
            code: 'KASBON_LIMIT_EXCEEDED',
            existingRemaining: standing.existingRemaining,
            effectiveLimit: standing.effectiveLimit,
          });
          return;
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
            applyOrderItemStockDelta(variant, item, -1);
            syncProductAvailability(product);
            db.stockMovements.unshift({
              id: `stk-${crypto.randomUUID().slice(0, 8)}`,
              productId: product.id,
              productName: product.name,
              variantId: variant.id,
              variantLabel: item.variantLabel,
              type: 'KELUAR',
              quantityDelta: -1,
              note: `Penjualan timbang kasir (${customerName}) · ${item.weightDisplay || item.variantLabel}`,
              actorName: req.user!.displayName,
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
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantLabel: variant.label,
          type: 'KELUAR',
          quantityDelta: -item.quantity,
          note: `Penjualan kasir (${customerName})`,
          actorName: req.user!.displayName,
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

      const rawCashPaid = Math.max(0, Math.round(Number(req.body?.cashPaid || 0)));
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
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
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
        handledBy: req.user!.displayName,
        courierName: '',
        createdAt: now,
        updatedAt: now,
      };

      db.orders.unshift(posOrder);

      if (paymentMethod === 'KASBON') {
        const rawDue = String(req.body?.kasbonDueDate || '').trim();
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : undefined;
        db.kasbon.unshift({
          id: `ksb-${crypto.randomUUID().slice(0, 8)}`,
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
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'MASUK',
          category: 'Penjualan Toko',
          description: `Kasir #${orderNumber} (${customerName})`,
          amount: total,
          paymentMethod,
          actorName: req.user!.displayName,
          createdAt: now,
        });

        // Update currently open shift
        const activeShift = findActorOpenShift(db, req.user!.id);
        if (activeShift) {
          if (isNonCashPayment(paymentMethod)) {
            activeShift.qrisSalesTotal += total;
          } else {
            activeShift.expectedCash += total;
          }
        }
      }

      recordAuditLog(
        db,
        req.user!,
        'TRANSAKSI_POS',
        orderNumber,
        `POS ${paymentMethod} Rp ${total.toLocaleString('id-ID')} (${customerName})${changeDue ? ` · Kembali Rp ${changeDue.toLocaleString('id-ID')}` : ''}`
      );
      saveDatabase(db);
      res.status(201).json({order: posOrder});
    }
  );

  // Cashier Shift Open / Close (per-cashier concurrent shifts supported)
  app.post(
    '/api/ops/shifts/open',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const openingCash = Math.max(0, Math.round(Number(req.body?.openingCash || 0)));
      const note = String(req.body?.note || '').trim();
      const db = loadDatabase();

      if (db.shifts.some((s) => s.status === 'TERBUKA' && s.cashierId === req.user!.id)) {
        res.status(409).json({
          error: 'Anda masih memiliki shift kasir yang terbuka. Tutup shift Anda terlebih dahulu.',
        });
        return;
      }

      const shift: CashierShift = {
        id: `shf-${crypto.randomUUID().slice(0, 8)}`,
        cashierId: req.user!.id,
        cashierName: req.user!.displayName,
        openedAt: new Date().toISOString(),
        openingCash,
        expectedCash: openingCash,
        qrisSalesTotal: 0,
        note: note || 'Buka laci kasir',
        status: 'TERBUKA',
      };

      db.shifts.unshift(shift);
      recordAuditLog(
        db,
        req.user!,
        'BUKA_SHIFT',
        shift.id,
        `Modal awal laci Rp ${openingCash.toLocaleString('id-ID')}`
      );
      saveDatabase(db);
      res.status(201).json({shift});
    }
  );

  app.post(
    '/api/ops/shifts/close',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const requestedShiftId = String(req.body?.shiftId || '').trim();
      const isLeadership = req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR';
      const shift = requestedShiftId
        ? db.shifts.find((s) => s.id === requestedShiftId && s.status === 'TERBUKA')
        : db.shifts.find((s) => s.status === 'TERBUKA' && s.cashierId === req.user!.id) ||
          (isLeadership ? db.shifts.find((s) => s.status === 'TERBUKA') : undefined);

      if (!shift) {
        res.status(404).json({error: 'Tidak ada shift kasir Anda yang sedang terbuka.'});
        return;
      }
      if (!isLeadership && shift.cashierId !== req.user!.id) {
        res.status(403).json({error: 'Kasir hanya dapat menutup shift miliknya sendiri.'});
        return;
      }
      const countedCash = Math.max(0, Math.round(Number(req.body?.countedCash ?? shift.expectedCash)));
      const note = String(req.body?.note || '').trim();

      shift.countedCash = countedCash;
      shift.discrepancy = countedCash - shift.expectedCash;
      shift.closedAt = new Date().toISOString();
      shift.status = 'DITUTUP';
      if (note) shift.note = `${shift.note} · Tutup: ${note}`;

      recordAuditLog(
        db,
        req.user!,
        'TUTUP_SHIFT',
        shift.id,
        `Fisik laci Rp ${countedCash.toLocaleString('id-ID')} (selisih ${shift.discrepancy})`
      );
      saveDatabase(db);
      res.json({shift});
    }
  );

  // Order status progression (strict per-role workflow guards + auto WA notification on key status transitions)
  app.patch(
    '/api/ops/orders/:id/status',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG', 'KURIR']),
    async (req: AuthenticatedRequest, res) => {
      const nextStatus = req.body?.status as OrderStatus;
      const validStatuses: OrderStatus[] = [
        'MENUNGGU',
        'DISIAPKAN',
        'DIANTAR',
        'SELESAI',
        'DIBATALKAN',
      ];
      if (!validStatuses.includes(nextStatus)) {
        res.status(400).json({error: 'Status pesanan tidak valid.'});
        return;
      }

      const db = loadDatabase();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }

      const role = req.user!.role;
      const prevStatus = order.status;
      if (prevStatus === nextStatus) {
        res.json({order});
        return;
      }
      if (prevStatus === 'DIBATALKAN' || prevStatus === 'SELESAI') {
        res.status(409).json({
          error: `Pesanan berstatus ${prevStatus} sudah final dan tidak dapat diubah lagi.`,
        });
        return;
      }

      if (role === 'GUDANG') {
        if (order.source !== 'ONLINE' || prevStatus !== 'MENUNGGU' || nextStatus !== 'DISIAPKAN') {
          res.status(403).json({
            error: 'Divisi Gudang hanya dapat menandai pesanan online menjadi Sedang Disiapkan.',
          });
          return;
        }
      } else if (role === 'KURIR') {
        if (
          order.deliveryMethod !== 'cod' ||
          !['DIANTAR', 'SELESAI'].includes(nextStatus)
        ) {
          res.status(403).json({
            error: 'Divisi Kurir hanya dapat mengantar dan menyelesaikan pesanan COD.',
          });
          return;
        }
      } else if (role === 'KASIR') {
        if (
          nextStatus === 'DIANTAR' ||
          (nextStatus === 'SELESAI' && order.deliveryMethod === 'cod')
        ) {
          res.status(403).json({
            error: 'Pengantaran & penyelesaian pesanan COD dikelola oleh Divisi Kurir.',
          });
          return;
        }
        if (
          nextStatus === 'DIBATALKAN' &&
          (order.paymentStatus === 'LUNAS' || order.paymentMethod === 'KASBON')
        ) {
          res.status(403).json({
            error:
              'Pembatalan transaksi yang sudah LUNAS / KASBON oleh Kasir memerlukan persetujuan Pemilik atau Direktur.',
            requiresApproval: true,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      order.status = nextStatus;
      order.updatedAt = now;
      if (!order.handledBy) {
        order.handledBy = req.user!.displayName;
      }
      if (nextStatus === 'DIANTAR' || (nextStatus === 'SELESAI' && order.deliveryMethod === 'cod')) {
        order.courierName =
          String(req.body?.courierName || '').trim() ||
          order.courierName ||
          req.user!.displayName;
      }

      const storeUrl = resolveRequestStoreUrl(req, db.settings);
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
            await appendAndDispatchWhatsappNotification(
              db,
              order,
              'DISIAPKAN',
              req.user!.displayName,
              storeUrl
            );
          }
        } else if (nextStatus === 'DIANTAR') {
          order.tracking = {
            checkpoint: 'MENUJU_LOKASI',
            locationNote:
              order.tracking?.locationNote ||
              'Kurir berangkat dari toko menuju lokasi pelanggan',
            progressPercent: Math.max(55, order.tracking?.progressPercent ?? 55),
            etaMinutes: order.tracking?.etaMinutes ?? 12,
            courierCoords: order.tracking?.courierCoords ?? db.settings.storeCoords ?? null,
            updatedAt: now,
          };
          if (hasCustomerPhone) {
            await appendAndDispatchWhatsappNotification(
              db,
              order,
              'DIANTAR',
              req.user!.displayName,
              storeUrl
            );
          }
        } else if (nextStatus === 'SELESAI') {
          if (
            req.body?.proofPhoto !== undefined &&
            String(req.body.proofPhoto).trim() !== '' &&
            !isValidUploadedPhoto(req.body.proofPhoto)
          ) {
            res.status(400).json({error: 'Format foto bukti serah wajib JPG, PNG, atau WebP.'});
            return;
          }
          const uploadedProofPhoto = isValidUploadedPhoto(req.body?.proofPhoto)
            ? req.body.proofPhoto.trim()
            : order.tracking?.proofPhoto;
          order.tracking = {
            checkpoint: 'SUDAH_TIBA',
            locationNote: 'Kurir sudah tiba & pesanan COD selesai diserahkan',
            progressPercent: 100,
            etaMinutes: 0,
            proofNote: String(req.body?.proofNote || order.tracking?.proofNote || '').trim() || undefined,
            proofPhoto: uploadedProofPhoto,
            courierCoords:
              order.customerCoords ??
              order.tracking?.courierCoords ??
              db.settings.storeCoords ??
              null,
            updatedAt: now,
          };
        }
      } else if (nextStatus === 'DISIAPKAN' && hasCustomerPhone) {
        await appendAndDispatchWhatsappNotification(
          db,
          order,
          'DISIAPKAN',
          req.user!.displayName,
          storeUrl
        );
      }

      if (nextStatus === 'DIBATALKAN') {
        const wasPaidBeforeCancel = order.paymentStatus === 'LUNAS';
        if (order.qris && order.qris.gatewayStatus === 'PENDING') {
          order.qris.gatewayStatus = 'EXPIRED';
        }
        if (wasPaidBeforeCancel) {
          const isUnsettledCashCod =
            order.deliveryMethod === 'cod' &&
            !isNonCashPayment(order.paymentMethod) &&
            order.paymentMethod !== 'KASBON' &&
            !isCodOrderSettledInStore(db, order);
          order.paymentStatus = 'BELUM_BAYAR';
          if (isUnsettledCashCod) {
            order.codCollectedAt = undefined;
          } else {
            const refundDesc = `Pengembalian Pembatalan #${order.orderNumber}`;
            if (
              db.ledger.some((l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${order.orderNumber}`)) &&
              !db.ledger.some(
                (l) =>
                  l.type === 'KELUAR' &&
                  (l.category === 'Pembatalan Pesanan' || l.category === 'Pembatalan / Refund Pesanan') &&
                  hasLedgerTag(l.description, `#${order.orderNumber}`)
              )
            ) {
              db.ledger.unshift({
                id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
                type: 'KELUAR',
                category: 'Pembatalan / Refund Pesanan',
                description: `${refundDesc} (${order.customerName})`,
                amount: order.total,
                paymentMethod: order.paymentMethod,
                actorName: req.user!.displayName,
                createdAt: now,
              });
            }
            const activeShift = findActorOpenShift(db, req.user!.id);
            if (activeShift) {
              if (isNonCashPayment(order.paymentMethod)) {
                activeShift.qrisSalesTotal = Math.max(0, activeShift.qrisSalesTotal - order.total);
              } else if (order.paymentMethod === 'TUNAI' || order.paymentMethod === 'COD') {
                activeShift.expectedCash = Math.max(0, activeShift.expectedCash - order.total);
              }
            }
          }
        }
        for (const item of order.items) {
          const product = db.products.find((p) => p.id === item.productId);
          const variant = product?.variants.find((v) => v.id === item.variantId);
          if (product && variant) {
            applyOrderItemStockDelta(variant, item, 1);
            syncProductAvailability(product);
            db.stockMovements.unshift({
              id: `stk-${crypto.randomUUID().slice(0, 8)}`,
              productId: product.id,
              productName: product.name,
              variantId: variant.id,
              variantLabel: item.variantLabel || variant.label,
              type: 'MASUK',
              quantityDelta: item.quantity,
              note: `Pembatalan pesanan #${order.orderNumber}${item.isWeighedItem && item.weightDisplay ? ` · ${item.weightDisplay}` : ''}`,
              actorName: req.user!.displayName,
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
          !isNonCashPayment(order.paymentMethod) &&
          order.paymentMethod !== 'KASBON';
        if (isCashCodDelivery) {
          order.codCollectedAt = order.codCollectedAt || now;
        } else {
          const alreadyLogged = db.ledger.some(
            (l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${order.orderNumber}`)
          );
          if (!wasPaidBeforeCompletion && !alreadyLogged) {
            db.ledger.unshift({
              id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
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
              actorName: req.user!.displayName,
              createdAt: now,
            });
            const activeShift = findActorOpenShift(db, req.user!.id);
            if (activeShift) {
              if (isNonCashPayment(order.paymentMethod)) {
                activeShift.qrisSalesTotal += order.total;
              } else if (order.paymentMethod === 'TUNAI') {
                activeShift.expectedCash += order.total;
              }
            }
          }
        }
        if (order.source === 'ONLINE' && hasCustomerPhone) {
          await appendAndDispatchWhatsappNotification(
            db,
            order,
            'SELESAI',
            req.user!.displayName,
            storeUrl
          );
        }
      }

      recordAuditLog(
        db,
        req.user!,
        nextStatus === 'DIBATALKAN' ? 'BATAL_PESANAN_STAF' : 'UBAH_STATUS_PESANAN',
        order.orderNumber,
        `${prevStatus} -> ${nextStatus} (${order.customerName})`
      );
      saveDatabase(db);
      res.json({order});
    }
  );

  // Confirm Online Non-Cash Payment (QRIS / Transfer Bank / E-Wallet) from Ops Portal
  async function handleConfirmOrderPayment(req: AuthenticatedRequest, res: Response) {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({error: 'Pesanan tidak ditemukan.'});
      return;
    }
    if (!isNonCashPayment(order.paymentMethod)) {
      res.status(400).json({error: 'Pesanan ini tidak memakai metode non-tunai (QRIS/Transfer/E-Wallet).'});
      return;
    }
    if (order.status === 'DIBATALKAN') {
      res.status(409).json({error: 'Pesanan sudah dibatalkan dan tidak dapat dikonfirmasi lunas.'});
      return;
    }
    if (order.paymentStatus === 'LUNAS') {
      res.json({order, alreadyPaid: true});
      return;
    }
    const now = new Date().toISOString();
    order.paymentStatus = 'LUNAS';
    if (order.qris) {
      order.qris.gatewayStatus = 'PAID';
      order.qris.paidAt = now;
    }
    order.updatedAt = now;

    if (!db.ledger.some((l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${order.orderNumber}`))) {
      const category =
        order.paymentMethod === 'TRANSFER'
          ? 'Penjualan Transfer Bank'
          : order.paymentMethod === 'EWALLET'
            ? 'Penjualan E-Wallet'
            : 'Penjualan QRIS';
      const label =
        order.paymentMethod === 'TRANSFER'
          ? 'Verifikasi Transfer Bank'
          : order.paymentMethod === 'EWALLET'
            ? 'Verifikasi E-Wallet'
            : 'Verifikasi QRIS';
      db.ledger.unshift({
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        type: 'MASUK',
        category,
        description: `${label} #${order.orderNumber} (${order.customerName})`,
        amount: order.total,
        paymentMethod: order.paymentMethod,
        actorName: req.user!.displayName,
        createdAt: now,
      });

      const activeShift = findActorOpenShift(db, req.user!.id);
      if (activeShift) {
        activeShift.qrisSalesTotal += order.total;
      }
    }

    if (order.phone.replace(/\D/g, '').length >= 8) {
      await appendAndDispatchWhatsappNotification(
        db,
        order,
        'QRIS_LUNAS',
        req.user!.displayName,
        resolveRequestStoreUrl(req, db.settings)
      );
    }
    recordAuditLog(
      db,
      req.user!,
      'KONFIRMASI_PEMBAYARAN',
      order.orderNumber,
      `Verifikasi ${order.paymentMethod} Lunas Rp ${order.total.toLocaleString('id-ID')}`
    );
    saveDatabase(db);
    res.json({order});
  }

  app.patch(
    '/api/ops/orders/:id/confirm-payment',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR', 'KEUANGAN']),
    handleConfirmOrderPayment
  );

  app.patch(
    '/api/ops/orders/:id/qris-confirm',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR', 'KEUANGAN']),
    handleConfirmOrderPayment
  );

  // Kasir, Direktur & Pemilik: Adjust delivery fee before payment is settled
  app.patch(
    '/api/ops/orders/:id/delivery-fee',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }
      if (order.deliveryMethod !== 'cod') {
        res.status(400).json({error: 'Penyesuaian ongkir hanya berlaku untuk pesanan antar COD.'});
        return;
      }
      if (order.status === 'SELESAI' || order.status === 'DIBATALKAN') {
        res.status(409).json({error: `Pesanan berstatus ${order.status} tidak dapat diubah ongkirnya.`});
        return;
      }
      if (order.paymentStatus === 'LUNAS') {
        res.status(409).json({
          error: 'Pesanan yang sudah dibayar lunas tidak dapat diubah nominal ongkirnya.',
        });
        return;
      }
      const nextFee = Math.round(Number(req.body?.deliveryFee));
      if (!Number.isFinite(nextFee) || nextFee < 0 || nextFee > 250000) {
        res.status(400).json({error: 'Nominal ongkir harus antara Rp 0 s.d. Rp 250.000.'});
        return;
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
      recordAuditLog(
        db,
        req.user!,
        'UBAH_ONGKIR',
        order.orderNumber,
        `Ongkir disesuaikan Rp ${prevFee.toLocaleString('id-ID')} -> Rp ${nextFee.toLocaleString('id-ID')} (Total Rp ${order.total.toLocaleString('id-ID')})`
      );
      saveDatabase(db);
      res.json({order});
    }
  );

  // Send / log WhatsApp dispatch notification
  app.post(
    '/api/ops/orders/:id/whatsapp',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KURIR', 'KASIR']),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }
      const trigger = (
        ['DISIAPKAN', 'DIANTAR', 'SELESAI', 'QRIS_LUNAS', 'POS_STRUK'].includes(
          req.body?.trigger
        )
          ? req.body.trigger
          : 'DIANTAR'
      ) as WhatsappNotification['trigger'];

      const notification = await appendAndDispatchWhatsappNotification(
        db,
        order,
        trigger,
        req.user!.displayName,
        resolveRequestStoreUrl(req, db.settings)
      );
      order.updatedAt = new Date().toISOString();
      saveDatabase(db);
      res.status(201).json({notification, order});
    }
  );

  // Assign courier to COD order
  app.patch(
    '/api/ops/orders/:id/assign-courier',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }
      if (order.deliveryMethod !== 'cod') {
        res.status(400).json({error: 'Penugasan kurir hanya untuk pesanan COD.'});
        return;
      }
      const courierId = String(req.body?.courierId || '').trim();
      if (!courierId) {
        order.assignedCourierId = undefined;
        order.assignedCourierName = undefined;
      } else {
        const courier = db.staff.find(
          (s) => s.id === courierId && s.active && s.role === 'KURIR'
        );
        if (!courier) {
          res.status(404).json({error: 'Akun kurir aktif tidak ditemukan.'});
          return;
        }
        order.assignedCourierId = courier.id;
        order.assignedCourierName = courier.displayName;
        if (!order.courierName) {
          order.courierName = courier.displayName;
        }
      }
      order.updatedAt = new Date().toISOString();
      recordAuditLog(
        db,
        req.user!,
        'TUGAS_KURIR',
        order.orderNumber,
        order.assignedCourierName
          ? `Tugaskan kurir ${order.assignedCourierName}`
          : 'Kosongkan penugasan kurir'
      );
      saveDatabase(db);
      res.json({order});
    }
  );

  // Kurir, Direktur & Pemilik: Update Live Courier Tracking & Map Position
  app.patch(
    '/api/ops/orders/:id/tracking',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KURIR']),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }
      if (order.deliveryMethod !== 'cod') {
        res.status(400).json({error: 'Pelacakan kurir hanya berlaku untuk pesanan COD.'});
        return;
      }
      if (order.status === 'DIBATALKAN' || order.status === 'SELESAI') {
        res.status(409).json({error: `Pesanan berstatus ${order.status} tidak dapat diperbarui lokasinya.`});
        return;
      }

      const validCheckpoints: DeliveryCheckpoint[] = [
        'PERSIAPAN_TOKO',
        'MENUJU_LOKASI',
        'DEKAT_TUJUAN',
        'SUDAH_TIBA',
      ];
      const checkpoint = validCheckpoints.includes(req.body?.checkpoint)
        ? (req.body.checkpoint as DeliveryCheckpoint)
        : order.tracking?.checkpoint || 'MENUJU_LOKASI';

      const defaultProgress: Record<DeliveryCheckpoint, number> = {
        PERSIAPAN_TOKO: 20,
        MENUJU_LOKASI: 55,
        DEKAT_TUJUAN: 85,
        SUDAH_TIBA: 100,
      };
      const defaultNotes: Record<DeliveryCheckpoint, string> = {
        PERSIAPAN_TOKO: `Pesanan sedang disiapkan di ${db.settings.name}`,
        MENUJU_LOKASI: 'Kurir sedang dalam perjalanan menuju alamat tujuan',
        DEKAT_TUJUAN: 'Kurir sudah dekat lokasi rumah pemesan',
        SUDAH_TIBA: 'Kurir sudah tiba di lokasi tujuan',
      };

      const rawProgress = Number(req.body?.progressPercent);
      const progressPercent = Number.isFinite(rawProgress)
        ? Math.min(100, Math.max(0, Math.round(rawProgress)))
        : defaultProgress[checkpoint];

      const locationNote =
        String(req.body?.locationNote || '').trim() || defaultNotes[checkpoint];

      const rawEta = Number(req.body?.etaMinutes);
      const etaMinutes =
        Number.isFinite(rawEta) && rawEta >= 0
          ? Math.round(rawEta)
          : checkpoint === 'SUDAH_TIBA'
            ? 0
            : order.tracking?.etaMinutes;

      const parsedCourierCoords =
        req.body?.courierCoords === null
          ? null
          : parseGeoPoint(req.body?.courierCoords) ??
            order.tracking?.courierCoords ??
            null;

      if (
        req.body?.proofPhoto !== undefined &&
        String(req.body.proofPhoto).trim() !== '' &&
        !isValidUploadedPhoto(req.body.proofPhoto)
      ) {
        res.status(400).json({error: 'Format foto bukti pengiriman wajib JPG, PNG, atau WebP.'});
        return;
      }
      const uploadedProofPhoto = isValidUploadedPhoto(req.body?.proofPhoto)
        ? req.body.proofPhoto.trim()
        : order.tracking?.proofPhoto;

      const now = new Date().toISOString();
      order.courierName = order.courierName || req.user!.displayName;
      order.updatedAt = now;

      let transitionedToDelivery = false;
      if (
        (checkpoint === 'MENUJU_LOKASI' ||
          checkpoint === 'DEKAT_TUJUAN' ||
          checkpoint === 'SUDAH_TIBA') &&
        (order.status === 'MENUNGGU' || order.status === 'DISIAPKAN')
      ) {
        order.status = 'DIANTAR';
        transitionedToDelivery = true;
      }

      order.tracking = {
        checkpoint,
        locationNote,
        progressPercent,
        etaMinutes,
        proofNote:
          String(req.body?.proofNote || order.tracking?.proofNote || '').trim() || undefined,
        proofPhoto: uploadedProofPhoto,
        courierCoords: parsedCourierCoords,
        updatedAt: now,
      };

      if (transitionedToDelivery && order.phone.replace(/\D/g, '').length >= 8) {
        await appendAndDispatchWhatsappNotification(
          db,
          order,
          'DIANTAR',
          req.user!.displayName,
          resolveRequestStoreUrl(req, db.settings)
        );
      }

      recordAuditLog(
        db,
        req.user!,
        'UPDATE_LACAK_KURIR',
        order.orderNumber,
        `Checkpoint ${checkpoint} (${progressPercent}%)`
      );
      saveDatabase(db);
      res.json({order});
    }
  );

  // Kasir, Keuangan, Direktur & Pemilik: Settle Courier COD Cash into Store Drawer & Ledger
  app.post(
    '/api/ops/courier/settle-cod',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const eligibleOrders = getUnsettledCodOrders(db);
      const requestedIds = Array.isArray(req.body?.orderIds)
        ? req.body.orderIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
        : req.body?.orderId
          ? [String(req.body.orderId).trim()]
          : [];

      const targets =
        requestedIds.length > 0
          ? eligibleOrders.filter((o) => requestedIds.includes(o.id))
          : eligibleOrders;

      if (targets.length === 0) {
        res.status(404).json({
          error: 'Tidak ada setoran tunai COD kurir yang menunggu diterima kasir/keuangan.',
        });
        return;
      }

      const now = new Date().toISOString();
      const note = String(req.body?.note || '').trim();
      const activeShift = findActorOpenShift(db, req.user!.id);
      let settledTotal = 0;

      for (const ord of targets) {
        ord.codSettledAt = now;
        ord.codSettledBy = req.user!.displayName;
        ord.updatedAt = now;
        settledTotal += ord.total;

        db.ledger.unshift({
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'MASUK',
          category: 'Setoran Tunai COD',
          description: `Setoran COD #${ord.orderNumber} (${ord.courierName || 'Kurir'} -> ${req.user!.displayName})${note ? ` · ${note}` : ''}`,
          amount: ord.total,
          paymentMethod: 'TUNAI',
          actorName: req.user!.displayName,
          createdAt: now,
        });

        if (activeShift) {
          activeShift.expectedCash += ord.total;
        }
      }

      recordAuditLog(
        db,
        req.user!,
        'SETOR_TUNAI_COD',
        targets.map((o) => o.orderNumber).join(', '),
        `Terima setoran tunai COD ${targets.length} pesanan sebesar Rp ${settledTotal.toLocaleString('id-ID')}`
      );
      saveDatabase(db);
      res.json({
        settledCount: targets.length,
        settledTotal,
        orders: targets,
      });
    }
  );

  // Gudang, Direktur & Pemilik: Create Product
  app.post(
    '/api/ops/products',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const name = String(req.body?.name || '').trim();
      const category = req.body?.category;
      const description = String(req.body?.description || '').trim();
      const sellByWeight = Boolean(req.body?.sellByWeight);
      const variantLabel = sellByWeight
        ? 'Timbang (per kg)'
        : String(req.body?.variantLabel || 'Satuan').trim();
      const price = Math.max(500, Math.round(Number(req.body?.price || 0)));
      const costPrice = Math.max(0, Math.round(Number(req.body?.costPrice || 0)));
      const stock = Math.max(0, Math.floor(Number(req.body?.stock || 0)));
      const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? 5)));
      const expiryDate = String(req.body?.expiryDate || '').trim() || undefined;
      const sku = String(req.body?.sku || '').trim() || undefined;
      if (
        req.body?.image !== undefined &&
        String(req.body.image).trim() !== '' &&
        !isValidUploadedPhoto(req.body.image)
      ) {
        res.status(400).json({error: 'Format foto produk wajib berupa gambar JPG, PNG, atau WebP.'});
        return;
      }
      const uploadedImage = isValidUploadedPhoto(req.body?.image)
        ? req.body.image.trim()
        : undefined;

      if (
        name.length < 2 ||
        !VALID_CATEGORIES.includes(category) ||
        !Number.isFinite(price)
      ) {
        res.status(400).json({error: 'Nama produk, kategori, dan harga wajib valid.'});
        return;
      }

      const imageByCategory: Record<string, string> = CATEGORY_FALLBACK_IMAGES;

      const db = loadDatabase();
      const idSlug = `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 24)}-${crypto.randomUUID().slice(0, 4)}`;
      const variantId = `var-${crypto.randomUUID().slice(0, 6)}`;
      const now = new Date().toISOString();

      const newProduct: Product = {
        id: idSlug,
        name,
        category,
        unitSummary: sellByWeight ? 'Pilih timbangan: 1 ons – 50 kg' : variantLabel,
        availability: stock > 0 ? 'Stok Tersedia' : 'Stok Habis',
        sellByWeight: sellByWeight || undefined,
        pricePerKg: sellByWeight ? price : undefined,
        description:
          description || `${name} tersedia segar setiap hari di ${db.settings.name}.`,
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
            minStock,
            expiryDate,
          },
        ],
      };

      syncProductAvailability(newProduct);
      db.products.unshift(newProduct);

      if (stock > 0) {
        db.stockMovements.unshift({
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
          productId: newProduct.id,
          productName: newProduct.name,
          variantId,
          variantLabel,
          type: 'MASUK',
          quantityDelta: stock,
          note: 'Tambah produk baru ke katalog',
          actorName: req.user!.displayName,
          createdAt: now,
        });
      }

      const createdVariant = newProduct.variants[0];
      const marginWarning = getNegativeMarginWarning(newProduct, createdVariant);
      recordAuditLog(
        db,
        req.user!,
        'TAMBAH_PRODUK',
        newProduct.name,
        `${variantLabel} Rp ${price}${marginWarning ? ' [PERINGATAN MARGIN NEGATIF]' : ''}`
      );
      saveDatabase(db);
      res.status(201).json({product: newProduct, marginWarning});
    }
  );

  // Edit product details
  app.patch(
    '/api/ops/products/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({error: 'Produk tidak ditemukan.'});
        return;
      }
      const nextName = String(req.body?.name || '').trim();
      if (nextName.length >= 2) {
        product.name = nextName;
        product.imageAlt = nextName;
      }
      if (req.body?.category && VALID_CATEGORIES.includes(req.body.category)) {
        product.category = req.body.category;
      }
      if (typeof req.body?.description === 'string' && req.body.description.trim()) {
        product.description = req.body.description.trim();
      }
      const defaultUnitLabel = String(req.body?.defaultUnitLabel || '').trim().slice(0, 48);
      if (typeof req.body?.sellByWeight === 'boolean') {
        if (req.body.sellByWeight) {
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
      if (!product.sellByWeight && req.body?.unitPrice !== undefined && product.variants[0]) {
        const nextUnitPrice = Math.round(Number(req.body.unitPrice));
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
      if (req.body?.pricePerKg !== undefined && product.sellByWeight) {
        const nextKg = Math.round(Number(req.body.pricePerKg));
        if (Number.isFinite(nextKg) && nextKg >= 500) {
          product.pricePerKg = nextKg;
          if (product.variants[0]) {
            product.variants[0].price = nextKg;
          }
        }
      }
      if (
        req.body?.image !== undefined &&
        String(req.body.image).trim() !== '' &&
        !isValidUploadedPhoto(req.body.image)
      ) {
        res.status(400).json({error: 'Format foto produk wajib berupa gambar JPG, PNG, atau WebP.'});
        return;
      }
      if (isValidUploadedPhoto(req.body?.image)) {
        product.image = req.body.image.trim();
      }
      syncProductAvailability(product);
      recordAuditLog(db, req.user!, 'EDIT_PRODUK', product.name, `Update info produk`);
      saveDatabase(db);
      res.json({product});
    }
  );

  // Add new variant to existing product
  app.post(
    '/api/ops/products/:id/variants',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({error: 'Produk tidak ditemukan.'});
        return;
      }
      const label = String(req.body?.label || '').trim();
      const sku = String(req.body?.sku || '').trim() || undefined;
      const price = Math.max(500, Math.round(Number(req.body?.price || 0)));
      const costPrice = Math.max(0, Math.round(Number(req.body?.costPrice || 0)));
      const stock = Math.max(0, Math.floor(Number(req.body?.stock || 0)));
      const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? 5)));
      const expiryDate = String(req.body?.expiryDate || '').trim() || undefined;

      if (label.length < 1 || !Number.isFinite(price)) {
        res.status(400).json({error: 'Nama kemasan dan harga jual wajib valid.'});
        return;
      }

      const variantId = `var-${crypto.randomUUID().slice(0, 6)}`;
      product.variants.push({
        id: variantId,
        label,
        sku,
        price,
        costPrice: costPrice || Math.round(price * 0.85),
        stock,
        minStock,
        expiryDate,
      });
      product.unitSummary = product.variants.map((v) => v.label).join(' · ');
      syncProductAvailability(product);
      const createdVar = product.variants[product.variants.length - 1];
      const marginWarning = getNegativeMarginWarning(product, createdVar);
      recordAuditLog(
        db,
        req.user!,
        'TAMBAH_VARIAN',
        product.name,
        `${label} Rp ${price}${marginWarning ? ' [PERINGATAN MARGIN NEGATIF]' : ''}`
      );
      saveDatabase(db);
      res.status(201).json({product, marginWarning});
    }
  );

  // Update Product Variant Price, Cost, MinStock, Expiry, SKU
  app.patch(
    '/api/ops/products/:id/variant/:variantId',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id);
      const variant = product?.variants.find((v) => v.id === req.params.variantId);
      if (!product || !variant) {
        res.status(404).json({error: 'Produk atau varian tidak ditemukan.'});
        return;
      }

      const prevPrice = variant.price;
      const prevCost = variant.costPrice ?? 0;

      if (req.body?.label && String(req.body.label).trim()) {
        variant.label = String(req.body.label).trim();
        product.unitSummary = product.variants.map((v) => v.label).join(' · ');
      }
      if (req.body?.sku !== undefined) {
        variant.sku = String(req.body.sku || '').trim() || undefined;
      }
      if (req.body?.price !== undefined) {
        const nextPrice = Math.round(Number(req.body.price));
        if (Number.isFinite(nextPrice) && nextPrice >= 500) {
          variant.price = nextPrice;
          if (product.sellByWeight && product.variants[0]?.id === variant.id) {
            product.pricePerKg = nextPrice;
          }
        }
      }
      if (req.body?.costPrice !== undefined) {
        const nextCost = Math.round(Number(req.body.costPrice));
        if (Number.isFinite(nextCost) && nextCost >= 0) {
          variant.costPrice = nextCost;
        }
      }
      if (req.body?.minStock !== undefined) {
        const nextMin = Math.floor(Number(req.body.minStock));
        if (Number.isFinite(nextMin) && nextMin >= 0) {
          variant.minStock = nextMin;
        }
      }
      if (req.body?.expiryDate !== undefined) {
        variant.expiryDate = String(req.body.expiryDate || '').trim() || undefined;
      }
      if (req.body?.clearDiscount) {
        delete variant.compareAtPrice;
        delete variant.discountReason;
        delete variant.discountNote;
      } else {
        if (req.body?.compareAtPrice !== undefined) {
          const nextCompare = Math.round(Number(req.body.compareAtPrice || 0));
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
          req.body?.discountReason !== undefined &&
          variant.compareAtPrice &&
          variant.compareAtPrice > variant.price
        ) {
          const rawReason = String(req.body.discountReason || '').trim();
          if (rawReason === 'NEAR_EXPIRY' || rawReason === 'PRICE_DROP' || rawReason === 'PROMO') {
            variant.discountReason = rawReason;
          }
        }
        if (
          req.body?.discountNote !== undefined &&
          variant.compareAtPrice &&
          variant.compareAtPrice > variant.price
        ) {
          variant.discountNote = String(req.body.discountNote || '').trim().slice(0, 120) || undefined;
        }
      }

      syncProductAvailability(product);
      const marginWarning = getNegativeMarginWarning(product, variant);
      recordAuditLog(
        db,
        req.user!,
        'UBAH_HARGA',
        `${product.name} (${variant.label})`,
        `Jual Rp ${prevPrice.toLocaleString('id-ID')}->Rp ${variant.price.toLocaleString('id-ID')}, Modal Rp ${prevCost.toLocaleString('id-ID')}->Rp ${(variant.costPrice ?? 0).toLocaleString('id-ID')}${marginWarning ? ' [MARGIN NEGATIF/IMPAS]' : ''}`
      );
      saveDatabase(db);
      res.json({product, marginWarning});
    }
  );

  // Apply or restore Clearance (Near-Expiry) / Market Price-Drop Discount
  app.post(
    '/api/ops/products/:id/variant/:variantId/discount',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id);
      const variant = product?.variants.find((v) => v.id === req.params.variantId);
      if (!product || !variant) {
        res.status(404).json({error: 'Produk atau varian tidak ditemukan.'});
        return;
      }

      const mode = String(req.body?.mode || 'APPLY').toUpperCase();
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
        const marginWarning = getNegativeMarginWarning(product, variant);
        recordAuditLog(
          db,
          req.user!,
          'PULIHKAN_HARGA',
          `${product.name} (${variant.label})`,
          `Kembalikan harga normal Rp ${prevPrice.toLocaleString('id-ID')} -> Rp ${restoredPrice.toLocaleString('id-ID')}`
        );
        saveDatabase(db);
        res.json({product, marginWarning});
        return;
      }

      const normalBase =
        typeof variant.compareAtPrice === 'number' && variant.compareAtPrice > variant.price
          ? variant.compareAtPrice
          : variant.price;
      const discountType = String(req.body?.discountType || 'PERCENT').toUpperCase();
      const rawValue = Number(req.body?.discountValue ?? 0);

      let nextPrice = variant.price;
      if (discountType === 'FIXED_PRICE') {
        if (!Number.isFinite(rawValue) || rawValue < 500) {
          res.status(400).json({error: 'Harga promo minimal Rp 500.'});
          return;
        }
        nextPrice = Math.round(rawValue);
      } else {
        if (!Number.isFinite(rawValue) || rawValue < 1 || rawValue > 90) {
          res.status(400).json({error: 'Persentase diskon harus antara 1% sampai 90%.'});
          return;
        }
        const computed = Math.round((normalBase * (100 - rawValue)) / 100 / 100) * 100;
        nextPrice = Math.max(500, Math.min(normalBase - 100, computed));
      }

      if (nextPrice >= normalBase) {
        res.status(400).json({
          error: `Harga diskon (Rp ${nextPrice.toLocaleString('id-ID')}) harus lebih rendah dari harga normal (Rp ${normalBase.toLocaleString('id-ID')}).`,
        });
        return;
      }

      const rawReason = String(req.body?.reason || 'NEAR_EXPIRY').toUpperCase();
      const reason: VariantDiscountReason =
        rawReason === 'PRICE_DROP' || rawReason === 'PROMO' ? rawReason : 'NEAR_EXPIRY';
      const note = String(req.body?.note || '').trim().slice(0, 120) || undefined;

      variant.compareAtPrice = normalBase;
      variant.price = nextPrice;
      variant.discountReason = reason;
      variant.discountNote = note;
      if (product.sellByWeight && product.variants[0]?.id === variant.id) {
        product.pricePerKg = nextPrice;
      }

      syncProductAvailability(product);
      const marginWarning = getNegativeMarginWarning(product, variant);
      const pct = Math.max(1, Math.round(((normalBase - nextPrice) / normalBase) * 100));
      recordAuditLog(
        db,
        req.user!,
        'TERAPKAN_DISKON',
        `${product.name} (${variant.label})`,
        `[${reason}] -${pct}%: Rp ${normalBase.toLocaleString('id-ID')} -> Rp ${nextPrice.toLocaleString('id-ID')}${note ? ` (${note})` : ''}${marginWarning ? ' [MARGIN NEGATIF/IMPAS]' : ''}`
      );
      saveDatabase(db);
      res.json({product, marginWarning});
    }
  );

  // Delete specific variant (requires > 1 variant remaining)
  app.delete(
    '/api/ops/products/:id/variant/:variantId',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const product = db.products.find((p) => p.id === req.params.id);
      if (!product) {
        res.status(404).json({error: 'Produk tidak ditemukan.'});
        return;
      }
      if (product.variants.length <= 1) {
        res.status(400).json({error: 'Minimal harus tersisa 1 varian kemasan. Hapus produk jika ingin menghapus seluruhnya.'});
        return;
      }
      const idx = product.variants.findIndex((v) => v.id === req.params.variantId);
      if (idx === -1) {
        res.status(404).json({error: 'Varian kemasan tidak ditemukan.'});
        return;
      }
      const [removedVar] = product.variants.splice(idx, 1);
      product.unitSummary = product.variants.map((v) => v.label).join(' · ');
      syncProductAvailability(product);
      recordAuditLog(db, req.user!, 'HAPUS_VARIAN', product.name, `Hapus varian ${removedVar.label}`);
      saveDatabase(db);
      res.json({product});
    }
  );

  // Delete product
  app.delete(
    '/api/ops/products/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const idx = db.products.findIndex((p) => p.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({error: 'Produk tidak ditemukan.'});
        return;
      }
      const [removed] = db.products.splice(idx, 1);
      recordAuditLog(db, req.user!, 'HAPUS_PRODUK', removed.name, `Hapus dari katalog toko`);
      saveDatabase(db);
      res.json({deletedId: removed.id});
    }
  );

  // Gudang, Direktur & Pemilik: Stock Movement (Masuk / Opname / Rusak)
  app.post(
    '/api/ops/stock',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const productId = String(req.body?.productId || '');
      const variantId = String(req.body?.variantId || '');
      const rawType = req.body?.type;
      const type: 'MASUK' | 'OPNAME' | 'RUSAK' =
        rawType === 'OPNAME' ? 'OPNAME' : rawType === 'RUSAK' ? 'RUSAK' : 'MASUK';
      const rawQuantity = Number(req.body?.quantity ?? 0);
      const note = String(req.body?.note || '').trim();
      const recordExpense = Boolean(req.body?.recordExpense);

      const db = loadDatabase();
      const product = db.products.find((p) => p.id === productId);
      const variant = product?.variants.find((v) => v.id === variantId);

      if (!product || !variant || !Number.isFinite(rawQuantity)) {
        res.status(400).json({error: 'Data stok tidak valid.'});
        return;
      }

      const isWeighedStock = Boolean(product.sellByWeight || typeof variant.stockGrams === 'number');
      const quantity = isWeighedStock ? Math.round(rawQuantity * 1000) / 1000 : Math.floor(rawQuantity);
      const now = new Date().toISOString();
      let delta = 0;

      if (isWeighedStock) {
        if (type === 'MASUK') {
          if (quantity <= 0) {
            res.status(400).json({error: 'Jumlah stok masuk harus lebih dari 0.'});
            return;
          }
          delta = quantity;
        } else if (type === 'RUSAK') {
          const currentGrams = getVariantStockGrams(variant);
          const dmgGrams = Math.round(quantity * 1000);
          if (dmgGrams <= 0 || dmgGrams > currentGrams) {
            res.status(400).json({
              error: `Jumlah barang rusak/susut harus antara 0,001 dan ${(currentGrams / 1000).toLocaleString('id-ID')} kg.`,
            });
            return;
          }
          delta = -quantity;
        } else {
          if (quantity < 0) {
            res.status(400).json({error: 'Hasil opname stok tidak boleh negatif.'});
            return;
          }
          const prevKg = Math.round((getVariantStockGrams(variant) / 1000) * 1000) / 1000;
          delta = Math.round((quantity - prevKg) * 1000) / 1000;
        }
      } else {
        if (type === 'MASUK') {
          if (quantity <= 0) {
            res.status(400).json({error: 'Jumlah stok masuk harus lebih dari 0.'});
            return;
          }
          delta = quantity;
        } else if (type === 'RUSAK') {
          if (quantity <= 0 || quantity > variant.stock) {
            res.status(400).json({
              error: `Jumlah barang rusak/kedaluwarsa harus antara 1 dan ${variant.stock}.`,
            });
            return;
          }
          delta = -quantity;
        } else {
          if (quantity < 0) {
            res.status(400).json({error: 'Hasil opname stok tidak boleh negatif.'});
            return;
          }
          delta = quantity - variant.stock;
        }
      }

      const estimatedLoss = Math.round(Math.abs(delta) * Number(variant.costPrice || 0));
      if (
        req.user!.role === 'GUDANG' &&
        (type === 'OPNAME' || type === 'RUSAK') &&
        (Math.abs(delta) >= 25 || (type === 'RUSAK' && estimatedLoss >= 150000))
      ) {
        res.status(403).json({
          error: `Penyesuaian/rusak stok skala besar (${Math.abs(delta)} ${isWeighedStock ? 'kg' : 'unit'}, estimasi modal Rp ${estimatedLoss.toLocaleString('id-ID')}) memerlukan persetujuan Pemilik atau Direktur.`,
          requiresApproval: true,
        });
        return;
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

      const defaultNote =
        type === 'MASUK'
          ? 'Kulakan stok masuk'
          : type === 'RUSAK'
            ? 'Barang rusak / kedaluwarsa / susut'
            : 'Penyesuaian stok opname';

      const movement = {
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        type,
        quantityDelta: delta,
        note: note || defaultNote,
        actorName: req.user!.displayName,
        createdAt: now,
      } as const;

      db.stockMovements.unshift({...movement});

      if (type === 'MASUK' && recordExpense && variant.costPrice) {
        db.ledger.unshift({
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'KELUAR',
          category: 'Kulakan Barang',
          description: `Stok masuk ${product.name} (${variant.label}) x${quantity}`,
          amount: Math.round(variant.costPrice * quantity),
          paymentMethod: 'TUNAI',
          actorName: req.user!.displayName,
          createdAt: now,
        });
      }

      recordAuditLog(
        db,
        req.user!,
        `STOK_${type}`,
        `${product.name} (${variant.label})`,
        `${delta >= 0 ? '+' : ''}${delta}${isWeighedStock ? ' kg' : ' pcs'} · ${movement.note}`
      );
      saveDatabase(db);
      res.status(201).json({product, movement});
    }
  );

  // Pecah Karung / Kemasan Eceran (Unit Conversion Stock Transfer)
  app.post(
    '/api/ops/stock/convert',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const productId = String(req.body?.productId || '');
      const sourceVariantId = String(req.body?.sourceVariantId || req.body?.fromVariantId || '');
      const targetVariantId = String(req.body?.targetVariantId || req.body?.toVariantId || '');
      const sourceQty = Math.floor(Number(req.body?.sourceQty || 1));
      const targetPerSource = Math.floor(Number(req.body?.targetPerSource || 0));
      const note = String(req.body?.note || '').trim();

      if (
        !productId ||
        !sourceVariantId ||
        !targetVariantId ||
        sourceVariantId === targetVariantId ||
        !Number.isFinite(sourceQty) ||
        sourceQty < 1 ||
        !Number.isFinite(targetPerSource) ||
        targetPerSource < 1
      ) {
        res.status(400).json({
          error:
            'Pilih produk dengan dua varian berbeda, minimal 1 kemasan induk, dan jumlah eceran per kemasan valid.',
        });
        return;
      }

      const db = loadDatabase();
      const product = db.products.find((p) => p.id === productId);
      const sourceVar = product?.variants.find((v) => v.id === sourceVariantId);
      const targetVar = product?.variants.find((v) => v.id === targetVariantId);

      if (!product || !sourceVar || !targetVar) {
        res.status(404).json({error: 'Produk atau varian kemasan tidak ditemukan.'});
        return;
      }

      if (typeof sourceVar.stockGrams === 'number') {
        const availGrams = getVariantStockGrams(sourceVar);
        if (availGrams < sourceQty * 1000) {
          res.status(409).json({
            error: `Stok ${sourceVar.label} hanya tersisa ${formatGramsSummary(availGrams).compactWeightLabel}, tidak cukup untuk dipecah.`,
          });
          return;
        }
      } else if (sourceVar.stock < sourceQty) {
        res.status(409).json({
          error: `Stok ${sourceVar.label} hanya tersisa ${sourceVar.stock}, tidak cukup untuk dipecah.`,
        });
        return;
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

      const desc =
        note ||
        `Pecah ${sourceQty} ${sourceVar.label} menjadi ${addedQty} ${targetVar.label}`;

      db.stockMovements.unshift({
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        variantId: targetVar.id,
        variantLabel: targetVar.label,
        type: 'MASUK',
        quantityDelta: addedQty,
        note: desc,
        actorName: req.user!.displayName,
        createdAt: now,
      });

      db.stockMovements.unshift({
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        variantId: sourceVar.id,
        variantLabel: sourceVar.label,
        type: 'KELUAR',
        quantityDelta: -sourceQty,
        note: desc,
        actorName: req.user!.displayName,
        createdAt: now,
      });

      recordAuditLog(
        db,
        req.user!,
        'PECAH_KEMASAN',
        product.name,
        desc
      );
      saveDatabase(db);
      res.status(200).json({product});
    }
  );

  // Pemasok, Direktur & Pemilik: Submit incoming supplier restock delivery (single or multi-item batch)
  app.post(
    '/api/ops/supplier/deliveries',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'PEMASOK']),
    (req: AuthenticatedRequest, res) => {
      const rawItems = Array.isArray(req.body?.items) && req.body.items.length > 0
        ? req.body.items
        : [
            {
              productId: req.body?.productId,
              variantId: req.body?.variantId,
              quantity: req.body?.quantity,
              unitCost: req.body?.unitCost,
            },
          ];

      const note = String(req.body?.note || '').trim();
      const paymentStatus = req.body?.paymentStatus === 'TEMPO' ? 'TEMPO' : 'TUNAI';
      const dueDate = String(req.body?.dueDate || '').trim() || undefined;
      if (
        req.body?.invoicePhoto !== undefined &&
        String(req.body.invoicePhoto).trim() !== '' &&
        !isValidUploadedPhoto(req.body.invoicePhoto)
      ) {
        res.status(400).json({error: 'Format foto nota suplai wajib berupa gambar JPG, PNG, atau WebP.'});
        return;
      }
      const invoicePhoto = isValidUploadedPhoto(req.body?.invoicePhoto)
        ? req.body.invoicePhoto.trim()
        : undefined;
      const batchCode =
        String(req.body?.batchCode || '').trim() ||
        (rawItems.length > 1 ? `SJ-${crypto.randomUUID().slice(0, 4).toUpperCase()}` : undefined);

      const db = loadDatabase();
      const preparedDeliveries: SupplierDelivery[] = [];
      const now = new Date().toISOString();

      for (const rawItem of rawItems) {
        const productId = String(rawItem?.productId || '');
        const variantId = String(rawItem?.variantId || '');
        const quantity = Math.floor(Number(rawItem?.quantity || 0));
        const unitCost = Math.max(0, Math.round(Number(rawItem?.unitCost || 0)));

        if (!productId || !variantId || !Number.isFinite(quantity) || quantity <= 0) {
          res.status(400).json({error: 'Pilih produk, varian, dan jumlah suplai lebih dari 0.'});
          return;
        }
        const product = db.products.find((p) => p.id === productId);
        const variant = product?.variants.find((v) => v.id === variantId);
        if (!product || !variant) {
          res.status(404).json({error: 'Produk atau varian barang tidak ditemukan.'});
          return;
        }

        preparedDeliveries.push({
          id: `sup-${crypto.randomUUID().slice(0, 8)}`,
          batchCode,
          supplierId: req.user!.id,
          supplierName: req.user!.displayName,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantLabel: variant.label,
          quantity,
          unitCost: unitCost || variant.costPrice || Math.round(variant.price * 0.85),
          note: note || 'Pengiriman suplai barang ke gudang Toko Dimas Jaya',
          invoicePhoto,
          status: 'MENUNGGU_TERIMA',
          paymentStatus,
          dueDate,
          createdAt: now,
        });
      }

      for (let i = preparedDeliveries.length - 1; i >= 0; i -= 1) {
        db.supplierDeliveries.unshift(preparedDeliveries[i]);
      }
      recordAuditLog(
        db,
        req.user!,
        'KIRIM_SUPLAI',
        batchCode || preparedDeliveries[0].productName,
        `${preparedDeliveries.length} item kiriman dari ${req.user!.displayName}`
      );
      saveDatabase(db);
      res.status(201).json({
        delivery: preparedDeliveries[0],
        deliveries: preparedDeliveries,
      });
    }
  );

  // Edit pending supplier delivery
  app.patch(
    '/api/ops/supplier/deliveries/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'PEMASOK']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const delivery = db.supplierDeliveries.find((d) => d.id === req.params.id);
      if (!delivery) {
        res.status(404).json({error: 'Catatan kiriman pemasok tidak ditemukan.'});
        return;
      }
      const isLeadership = req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR';
      if (!isLeadership && delivery.supplierId !== req.user!.id) {
        res.status(403).json({error: 'Anda hanya dapat mengubah kiriman milik Anda sendiri.'});
        return;
      }
      if (delivery.status !== 'MENUNGGU_TERIMA') {
        res.status(409).json({error: 'Kiriman yang sudah diterima gudang tidak dapat diubah lagi.'});
        return;
      }

      if (req.body?.quantity !== undefined) {
        const qty = Math.floor(Number(req.body.quantity));
        if (!Number.isFinite(qty) || qty <= 0) {
          res.status(400).json({error: 'Jumlah kiriman harus lebih dari 0.'});
          return;
        }
        delivery.quantity = qty;
      }
      if (req.body?.unitCost !== undefined) {
        const cost = Math.round(Number(req.body.unitCost));
        if (Number.isFinite(cost) && cost >= 0) {
          delivery.unitCost = cost;
        }
      }
      if (typeof req.body?.note === 'string') {
        delivery.note = req.body.note.trim() || delivery.note;
      }
      if (req.body?.paymentStatus === 'TEMPO' || req.body?.paymentStatus === 'TUNAI') {
        delivery.paymentStatus = req.body.paymentStatus;
      }
      if (req.body?.dueDate !== undefined) {
        delivery.dueDate = String(req.body.dueDate || '').trim() || undefined;
      }
      if (
        req.body?.invoicePhoto !== undefined &&
        String(req.body.invoicePhoto).trim() !== '' &&
        !isValidUploadedPhoto(req.body.invoicePhoto)
      ) {
        res.status(400).json({error: 'Format foto nota suplai wajib berupa gambar JPG, PNG, atau WebP.'});
        return;
      }
      if (isValidUploadedPhoto(req.body?.invoicePhoto)) {
        delivery.invoicePhoto = req.body.invoicePhoto.trim();
      }

      recordAuditLog(
        db,
        req.user!,
        'UBAH_SUPLAI',
        delivery.productName,
        `Update kiriman x${delivery.quantity} (${delivery.paymentStatus})`
      );
      saveDatabase(db);
      res.json({delivery});
    }
  );

  // Cancel/delete pending supplier delivery
  app.delete(
    '/api/ops/supplier/deliveries/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'PEMASOK']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const idx = db.supplierDeliveries.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({error: 'Catatan kiriman pemasok tidak ditemukan.'});
        return;
      }
      const delivery = db.supplierDeliveries[idx];
      const isLeadership = req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR';
      if (!isLeadership && delivery.supplierId !== req.user!.id) {
        res.status(403).json({error: 'Anda hanya dapat membatalkan kiriman milik Anda sendiri.'});
        return;
      }
      if (delivery.status !== 'MENUNGGU_TERIMA') {
        res.status(409).json({error: 'Kiriman yang sudah diterima gudang tidak dapat dibatalkan.'});
        return;
      }
      db.supplierDeliveries.splice(idx, 1);
      recordAuditLog(
        db,
        req.user!,
        'BATAL_SUPLAI',
        delivery.productName,
        `Batalkan kiriman ${delivery.supplierName} x${delivery.quantity}`
      );
      saveDatabase(db);
      res.json({deletedId: delivery.id});
    }
  );

  // Gudang, Direktur & Pemilik: Verify & receive supplier delivery into stock
  app.patch(
    '/api/ops/supplier/deliveries/:id/receive',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const delivery = db.supplierDeliveries.find((d) => d.id === req.params.id);
      if (!delivery) {
        res.status(404).json({error: 'Catatan kiriman pemasok tidak ditemukan.'});
        return;
      }
      if (delivery.status === 'DITERIMA') {
        res.json({delivery});
        return;
      }

      const product = db.products.find((p) => p.id === delivery.productId);
      const variant = product?.variants.find((v) => v.id === delivery.variantId);
      if (!product || !variant) {
        res.status(404).json({error: 'Produk tujuan di gudang tidak ditemukan.'});
        return;
      }

      const now = new Date().toISOString();
      delivery.status = 'DITERIMA';
      delivery.receivedBy = req.user!.displayName;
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
        id: `stk-${crypto.randomUUID().slice(0, 8)}`,
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantLabel: variant.label,
        type: 'MASUK',
        quantityDelta: delivery.quantity,
        note: `Terima kiriman pemasok ${delivery.supplierName} (${delivery.note})${costNote}`,
        actorName: req.user!.displayName,
        createdAt: now,
      });

      if (delivery.paymentStatus !== 'TEMPO' && req.body?.recordExpense && delivery.unitCost > 0) {
        delivery.paymentStatus = 'LUNAS';
        db.ledger.unshift({
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'KELUAR',
          category: 'Kulakan Pemasok',
          description: `Suplai ${delivery.supplierName}: ${product.name} (${variant.label}) x${delivery.quantity}`,
          amount: delivery.unitCost * delivery.quantity,
          paymentMethod: 'TUNAI',
          actorName: req.user!.displayName,
          createdAt: now,
        });
      }

      recordAuditLog(
        db,
        req.user!,
        'TERIMA_SUPLAI',
        `${product.name} (${variant.label})`,
        `Terima x${delivery.quantity} dari ${delivery.supplierName}${costNote}`
      );
      saveDatabase(db);
      res.json({delivery, product});
    }
  );

  // Keuangan, Direktur & Pemilik: Settle TEMPO supplier payable
  app.patch(
    '/api/ops/supplier/deliveries/:id/pay',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const delivery = db.supplierDeliveries.find((d) => d.id === req.params.id);
      if (!delivery) {
        res.status(404).json({error: 'Tagihan suplai pemasok tidak ditemukan.'});
        return;
      }
      if (delivery.paymentStatus === 'LUNAS') {
        res.status(409).json({error: 'Tagihan suplai ini sudah berstatus LUNAS.'});
        return;
      }
      const validPayMethods = ['TUNAI', 'QRIS', 'TRANSFER'] as const;
      const requestedMethod = String(req.body?.paymentMethod || 'TRANSFER')
        .trim()
        .toUpperCase();
      if (!validPayMethods.includes(requestedMethod as (typeof validPayMethods)[number])) {
        res.status(400).json({error: 'Metode pelunasan suplai harus TUNAI, QRIS, atau TRANSFER.'});
        return;
      }
      const totalBill = delivery.unitCost * delivery.quantity;
      const now = new Date().toISOString();
      delivery.paymentStatus = 'LUNAS';

      if (totalBill > 0) {
        db.ledger.unshift({
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'KELUAR',
          category: 'Bayar Hutang Pemasok',
          description: `Pelunasan suplai ${delivery.supplierName}: ${delivery.productName} x${delivery.quantity}`,
          amount: totalBill,
          paymentMethod: requestedMethod,
          actorName: req.user!.displayName,
          createdAt: now,
        });
      }

      recordAuditLog(
        db,
        req.user!,
        'BAYAR_PEMASOK',
        delivery.supplierName,
        `Pelunasan suplai ${delivery.productName} Rp ${totalBill.toLocaleString('id-ID')}`
      );
      saveDatabase(db);
      res.json({delivery});
    }
  );

  // Keuangan, Direktur & Pemilik: Read & Write Ledger / Kasbon with strict RBAC
  app.get(
    '/api/ops/ledger',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN']),
    (_req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      res.json({ledger: db.ledger});
    }
  );

  app.get(
    '/api/ops/kasbon',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR']),
    (_req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      res.json({kasbon: db.kasbon});
    }
  );

  app.post(
    '/api/ops/customers/:id/issue-otp',
    requireAuth,
    requireRoles(['PEMILIK']),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const customer = db.customers.find((c) => c.id === req.params.id);
      if (!customer) {
        res.status(404).json({error: 'Akun pelanggan tidak ditemukan.'});
        return;
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const phoneNorm = normalizePhoneDigits(customer.phone);

      for (const prev of db.customerResetOtps) {
        if (prev.phoneNorm === phoneNorm && !prev.usedAt) {
          prev.usedAt = nowIso;
        }
      }
      const otpCode = String(crypto.randomInt(100000, 1000000));
      const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();
      db.customerResetOtps.unshift({
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        customerId: customer.id,
        phoneNorm,
        otpHash: hashResetOtp(phoneNorm, otpCode),
        expiresAt,
        createdAt: nowIso,
        failedAttempts: 0,
      });
      if (db.customerResetOtps.length > 100) {
        db.customerResetOtps = db.customerResetOtps.slice(0, 100);
      }

      const waRes = await sendOfficialWhatsappViaApi(db, {
        to: customer.phone,
        customerName: customer.name,
        message: `[${db.settings.name}] Kode OTP reset kata sandi akun Anda: ${otpCode} (berlaku 10 menit, 1x pakai).`,
      });
      recordAuditLog(
        db,
        req.user!,
        'BUAT_OTP_PELANGGAN',
        customer.phone,
        `Pemilik membuat OTP reset sandi 10 menit a/n ${customer.name}`
      );
      saveDatabase(db);
      res.json({
        otpCode,
        expiresAt,
        waSent: waRes.sent,
        customerName: customer.name,
        phone: customer.phone,
      });
    }
  );

  app.patch(
    '/api/ops/customers/:id/reset-password',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const newPasscode = String(req.body?.newPasscode || '');
      if (newPasscode.length < 6) {
        res.status(400).json({error: 'Kata sandi baru minimal 6 karakter.'});
        return;
      }
      const db = loadDatabase();
      const customer = db.customers.find((c) => c.id === req.params.id);
      if (!customer) {
        res.status(404).json({error: 'Akun pelanggan tidak ditemukan.'});
        return;
      }
      const nowIso = new Date().toISOString();
      customer.passcodeHash = hashPasscode(newPasscode);
      for (const rec of db.customerResetOtps) {
        if (rec.customerId === customer.id && !rec.usedAt) {
          rec.usedAt = nowIso;
        }
      }
      recordAuditLog(
        db,
        req.user!,
        'RESET_SANDI_PELANGGAN_ADMIN',
        customer.phone,
        `Pemilik/Direktur mereset kata sandi akun ${customer.name}`
      );
      saveDatabase(db);
      res.json({reset: true, customerName: customer.name});
    }
  );

  app.post(
    '/api/ops/ledger',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN']),
    (req: AuthenticatedRequest, res) => {
      const type = req.body?.type === 'MASUK' ? 'MASUK' : 'KELUAR';
      const category = String(req.body?.category || 'Operasional Toko').trim();
      const description = String(req.body?.description || '').trim();
      const amount = Math.round(Number(req.body?.amount || 0));
      const paymentMethod = String(req.body?.paymentMethod || 'TUNAI').trim();

      if (
        req.body?.receiptPhoto !== undefined &&
        String(req.body.receiptPhoto).trim() !== '' &&
        !isValidUploadedPhoto(req.body.receiptPhoto)
      ) {
        res.status(400).json({error: 'Format foto bukti nota kas wajib JPG, PNG, atau WebP.'});
        return;
      }
      const receiptPhoto = isValidUploadedPhoto(req.body?.receiptPhoto)
        ? req.body.receiptPhoto.trim()
        : undefined;

      if (description.length < 3 || !Number.isFinite(amount) || amount <= 0) {
        res.status(400).json({error: 'Keterangan dan nominal kas wajib diisi dengan benar.'});
        return;
      }

      const db = loadDatabase();
      const entry = {
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        type,
        category,
        description,
        amount,
        paymentMethod,
        receiptPhoto,
        actorName: req.user!.displayName,
        createdAt: new Date().toISOString(),
      } as const;

      db.ledger.unshift({...entry});
      recordAuditLog(
        db,
        req.user!,
        'CATAT_KAS',
        category,
        `${type} Rp ${amount.toLocaleString('id-ID')} (${paymentMethod}): ${description}`
      );
      saveDatabase(db);
      res.status(201).json({entry});
    }
  );

  // Direktur & Pemilik: Delete Ledger Entry directly; Keuangan must request Owner Approval
  app.delete(
    '/api/ops/ledger/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN']),
    (req: AuthenticatedRequest, res) => {
      if (req.user!.role === 'KEUANGAN') {
        res.status(403).json({
          error:
            'Penghapusan catatan kas oleh Divisi Keuangan memerlukan persetujuan Pemilik atau Direktur. Ajukan permintaan persetujuan terlebih dahulu.',
          requiresApproval: true,
        });
        return;
      }
      const db = loadDatabase();
      const idx = db.ledger.findIndex((l) => l.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({error: 'Catatan kas tidak ditemukan.'});
        return;
      }
      const [removed] = db.ledger.splice(idx, 1);
      recordAuditLog(
        db,
        req.user!,
        'HAPUS_KAS',
        removed.category,
        `Hapus catatan ${removed.type} Rp ${removed.amount.toLocaleString('id-ID')}: ${removed.description}`
      );
      saveDatabase(db);
      res.json({deletedId: removed.id});
    }
  );

  // Keuangan, Kasir, Direktur & Pemilik: Create manual Kasbon record (with credit limit check)
  app.post(
    '/api/ops/kasbon',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const customerName = String(req.body?.customerName || '').trim();
      const phone = String(req.body?.phone || '').trim();
      const address = String(req.body?.address || '').trim() || 'Warga Gunung Batin Udik';
      const amountDue = Math.round(Number(req.body?.amountDue || 0));
      const dueDate = String(req.body?.dueDate || '').trim() || undefined;
      const note = String(req.body?.note || '').trim() || 'Catatan bon / kasbon manual';
      const rawLimit = req.body?.creditLimit !== undefined ? Math.max(0, Math.round(Number(req.body.creditLimit) || 0)) : undefined;

      if (customerName.length < 2 || !Number.isFinite(amountDue) || amountDue <= 0) {
        res.status(400).json({error: 'Nama warga/warung dan nominal tagihan wajib valid.'});
        return;
      }

      const db = loadDatabase();
      const standing = getCustomerKasbonStanding(db, customerName, phone);
      const effectiveLimit = rawLimit && rawLimit > 0 ? rawLimit : standing.effectiveLimit;
      const canOverride =
        (req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR') &&
        Boolean(req.body?.overrideCreditLimit);

      if (
        effectiveLimit > 0 &&
        standing.existingRemaining + amountDue > effectiveLimit &&
        !canOverride
      ) {
        res.status(409).json({
          error: `Total kasbon a/n ${customerName} (${(standing.existingRemaining + amountDue).toLocaleString('id-ID')}) melebihi batas kredit Rp ${effectiveLimit.toLocaleString('id-ID')}.`,
          code: 'KASBON_LIMIT_EXCEEDED',
          existingRemaining: standing.existingRemaining,
          effectiveLimit,
        });
        return;
      }

      const now = new Date().toISOString();
      const record = {
        id: `ksb-${crypto.randomUUID().slice(0, 8)}`,
        customerName,
        phone,
        address,
        amountDue,
        totalPaid: 0,
        creditLimit: effectiveLimit > 0 ? effectiveLimit : undefined,
        dueDate,
        note,
        updatedAt: now,
      };
      db.kasbon.unshift(record);
      recordAuditLog(
        db,
        req.user!,
        'TAMBAH_KASBON',
        customerName,
        `Catat kasbon Rp ${amountDue.toLocaleString('id-ID')}${effectiveLimit > 0 ? ` (limit Rp ${effectiveLimit.toLocaleString('id-ID')})` : ''}`
      );
      saveDatabase(db);
      res.status(201).json({kasbon: record});
    }
  );

  // Keuangan, Kasir, Direktur & Pemilik: Kasbon Payment
  app.post(
    '/api/ops/kasbon/:id/pay',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR']),
    (req: AuthenticatedRequest, res) => {
      const paymentAmount = Math.round(Number(req.body?.amount || 0));
      const db = loadDatabase();
      const record = db.kasbon.find((k) => k.id === req.params.id);
      if (!record) {
        res.status(404).json({error: 'Catatan kasbon tidak ditemukan.'});
        return;
      }

      const remaining = Math.max(0, record.amountDue - record.totalPaid);
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0 || paymentAmount > remaining) {
        res.status(400).json({
          error: `Nominal cicilan harus antara Rp 1 dan Rp ${remaining.toLocaleString('id-ID')}.`,
        });
        return;
      }

      const paymentMethod = (
        ['TUNAI', 'QRIS', 'TRANSFER', 'EWALLET'].includes(req.body?.paymentMethod)
          ? req.body.paymentMethod
          : 'TUNAI'
      ) as 'TUNAI' | 'QRIS' | 'TRANSFER' | 'EWALLET';

      const now = new Date().toISOString();
      record.totalPaid += paymentAmount;
      record.updatedAt = now;

      db.ledger.unshift({
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        type: 'MASUK',
        category: 'Pelunasan Kasbon',
        description: `Bayar bon a/n ${record.customerName} (${paymentMethod})`,
        amount: paymentAmount,
        paymentMethod,
        actorName: req.user!.displayName,
        createdAt: now,
      });

      const activeShift = findActorOpenShift(db, req.user!.id);
      if (activeShift) {
        if (isNonCashPayment(paymentMethod)) {
          activeShift.qrisSalesTotal += paymentAmount;
        } else if (paymentMethod === 'TUNAI') {
          activeShift.expectedCash += paymentAmount;
        }
      }

      recordAuditLog(
        db,
        req.user!,
        'BAYAR_KASBON',
        record.customerName,
        `Cicilan Rp ${paymentAmount.toLocaleString('id-ID')} via ${paymentMethod}`
      );
      saveDatabase(db);
      res.json({kasbon: record});
    }
  );

  // Complaints & Returns resolution (scoped by role)
  app.patch(
    '/api/ops/complaints/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const complaint = db.complaints.find((c) => c.id === req.params.id);
      if (!complaint) {
        res.status(404).json({error: 'Laporan komplain tidak ditemukan.'});
        return;
      }

      const nextStatus = req.body?.status as ComplaintStatus;
      const validStatuses: ComplaintStatus[] = [
        'BARU',
        'DIPROSES',
        'DISETUJUI',
        'SELESAI',
        'DITOLAK',
      ];
      if (!validStatuses.includes(nextStatus)) {
        res.status(400).json({error: 'Status komplain tidak valid.'});
        return;
      }

      const isLeadership = req.user!.role === 'PEMILIK' || req.user!.role === 'DIREKTUR';
      if (!isLeadership && ['DISETUJUI', 'DITOLAK'].includes(nextStatus)) {
        res.status(403).json({
          error: 'Persetujuan akhir atau penolakan retur/refund dilakukan oleh Pemilik atau Direktur.',
        });
        return;
      }

      const prevStatus = complaint.status;
      const now = new Date().toISOString();
      complaint.status = nextStatus;
      complaint.handledBy = req.user!.displayName;
      complaint.updatedAt = now;
      if (typeof req.body?.staffResponse === 'string') {
        complaint.staffResponse = req.body.staffResponse.trim();
      }

      const refundAmount = Math.max(0, Math.round(Number(req.body?.refundAmount || 0)));
      const linkedOrder = db.orders.find((o) => o.id === complaint.orderId);
      if (refundAmount > 0 && linkedOrder && refundAmount > linkedOrder.total) {
        res.status(400).json({
          error: `Nominal refund/potongan tidak boleh melebihi total pesanan (${linkedOrder.orderNumber}: Rp ${linkedOrder.total.toLocaleString('id-ID')}).`,
        });
        return;
      }
      if (refundAmount > 0) {
        complaint.refundAmount = refundAmount;
      }

      const isFinalizingResolution =
        (nextStatus === 'DISETUJUI' || nextStatus === 'SELESAI') &&
        prevStatus !== 'DISETUJUI' &&
        prevStatus !== 'SELESAI' &&
        (complaint.refundAmount || 0) > 0;

      // Record refund expense in ledger and adjust open cash drawer when REFUND_DANA is finalized
      if (
        isFinalizingResolution &&
        complaint.requestedResolution === 'REFUND_DANA' &&
        !db.ledger.some((l) => hasLedgerTag(l.description, complaint.complaintNumber))
      ) {
        db.ledger.unshift({
          id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
          type: 'KELUAR',
          category: 'Refund / Retur Pelanggan',
          description: `Refund ${complaint.complaintNumber} (${complaint.orderNumber} a/n ${complaint.customerName})`,
          amount: complaint.refundAmount!,
          paymentMethod: 'TUNAI',
          actorName: req.user!.displayName,
          createdAt: now,
        });
        const activeShift = db.shifts.find((s) => s.status === 'TERBUKA');
        if (activeShift) {
          activeShift.expectedCash = Math.max(0, activeShift.expectedCash - complaint.refundAmount!);
        }
      }

      // Deduct open Kasbon balance automatically when POTONG_TAGIHAN is approved/finalized
      if (
        isFinalizingResolution &&
        complaint.requestedResolution === 'POTONG_TAGIHAN' &&
        !db.ledger.some((l) => hasLedgerTag(l.description, complaint.complaintNumber))
      ) {
        const cmpPhone = normalizePhoneDigits(complaint.phone);
        const openKasbon = db.kasbon.find((k) => {
          const remaining = Math.max(0, k.amountDue - k.totalPaid);
          if (remaining <= 0) return false;
          const kp = normalizePhoneDigits(k.phone);
          if (cmpPhone && kp) return kp === cmpPhone;
          return k.customerName.trim().toLowerCase() === complaint.customerName.trim().toLowerCase();
        });
        let appliedCut = complaint.refundAmount!;
        if (openKasbon) {
          const remaining = Math.max(0, openKasbon.amountDue - openKasbon.totalPaid);
          appliedCut = Math.min(remaining, complaint.refundAmount!);
          if (appliedCut > 0) {
            openKasbon.totalPaid += appliedCut;
            openKasbon.updatedAt = now;
            openKasbon.note = `${openKasbon.note} · [Potongan ${complaint.complaintNumber}: Rp ${appliedCut.toLocaleString('id-ID')}]`;
          }
        }
        if (appliedCut > 0) {
          db.ledger.unshift({
            id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
            type: 'KELUAR',
            category: 'Potongan / Retur Pelanggan',
            description: `Potong tagihan ${complaint.complaintNumber} (${complaint.orderNumber} a/n ${complaint.customerName})`,
            amount: appliedCut,
            paymentMethod: 'KASBON',
            actorName: req.user!.displayName,
            createdAt: now,
          });
        }
      }

      // Optional stock return recording when product/variant specified
      if (req.body?.returnProductId && req.body?.returnVariantId && Number(req.body?.returnQty) > 0) {
        const retProduct = db.products.find((p) => p.id === req.body.returnProductId);
        const retVariant = retProduct?.variants.find((v) => v.id === req.body.returnVariantId);
        const retQty = Math.floor(Number(req.body.returnQty));
        if (retProduct && retVariant && retQty > 0) {
          if (retProduct.sellByWeight || typeof retVariant.stockGrams === 'number') {
            setVariantStockGrams(retVariant, getVariantStockGrams(retVariant) + retQty * 1000);
          } else {
            retVariant.stock += retQty;
          }
          syncProductAvailability(retProduct);
          db.stockMovements.unshift({
            id: `stk-${crypto.randomUUID().slice(0, 8)}`,
            productId: retProduct.id,
            productName: retProduct.name,
            variantId: retVariant.id,
            variantLabel: retVariant.label,
            type: 'RETUR',
            quantityDelta: retQty,
            note: `Retur masuk ${complaint.complaintNumber} (#${complaint.orderNumber})`,
            actorName: req.user!.displayName,
            createdAt: now,
          });
        }
      }

      recordAuditLog(
        db,
        req.user!,
        'TANGANI_KOMPLAIN',
        complaint.complaintNumber,
        `Status -> ${nextStatus}: ${complaint.staffResponse || '-'}`
      );
      saveDatabase(db);
      res.json({complaint});
    }
  );

  // Set per-customer Kasbon credit limit (Pemilik, Direktur, Keuangan)
  app.patch(
    '/api/ops/kasbon/:id/limit',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KEUANGAN']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const record = db.kasbon.find((k) => k.id === req.params.id);
      if (!record) {
        res.status(404).json({error: 'Catatan kasbon tidak ditemukan.'});
        return;
      }
      const nextLimit = Math.max(0, Math.round(Number(req.body?.creditLimit || 0)));
      record.creditLimit = nextLimit > 0 ? nextLimit : undefined;
      record.updatedAt = new Date().toISOString();
      recordAuditLog(
        db,
        req.user!,
        'ATUR_LIMIT_KASBON',
        record.customerName,
        nextLimit > 0
          ? `Set batas kredit kasbon Rp ${nextLimit.toLocaleString('id-ID')}`
          : 'Hapus batas kredit khusus (ikuti aturan toko)'
      );
      saveDatabase(db);
      res.json({kasbon: record});
    }
  );

  // Owner Approval Queue: submit sensitive action request
  app.post(
    '/api/ops/approvals',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG', 'KEUANGAN']),
    (req: AuthenticatedRequest, res) => {
      const actionType = String(req.body?.actionType || '').trim() as OwnerApprovalRequest['actionType'];
      const validTypes: OwnerApprovalRequest['actionType'][] = [
        'HAPUS_KAS',
        'BATAL_ORDER',
        'KOREKSI_STOK_BESAR',
        'OVERRIDE_KASBON',
      ];
      if (!validTypes.includes(actionType)) {
        res.status(400).json({error: 'Jenis pengajuan persetujuan tidak valid.'});
        return;
      }
      const targetId = String(req.body?.targetId || '').trim();
      const targetLabel = String(req.body?.targetLabel || targetId).trim().slice(0, 120);
      const reason = String(req.body?.reason || '').trim().slice(0, 260);
      if (!targetId || reason.length < 4) {
        res.status(400).json({error: 'Target dan alasan pengajuan wajib diisi minimal 4 karakter.'});
        return;
      }
      const db = loadDatabase();
      const duplicatePending = db.approvalRequests.find(
        (r) => r.status === 'MENUNGGU' && r.actionType === actionType && r.targetId === targetId
      );
      if (duplicatePending) {
        res.status(409).json({
          error: 'Pengajuan persetujuan untuk item ini masih menunggu tinjauan Pemilik.',
        });
        return;
      }
      const payload =
        req.body?.payload && typeof req.body.payload === 'object'
          ? (req.body.payload as Record<string, unknown>)
          : undefined;
      const item: OwnerApprovalRequest = {
        id: `apr-${crypto.randomUUID().slice(0, 8)}`,
        actionType,
        targetId,
        targetLabel,
        reason,
        payload,
        status: 'MENUNGGU',
        requestedById: req.user!.id,
        requestedByName: req.user!.displayName,
        requestedByRole: req.user!.role,
        createdAt: new Date().toISOString(),
      };
      db.approvalRequests.unshift(item);
      if (db.approvalRequests.length > 150) {
        db.approvalRequests = db.approvalRequests.slice(0, 150);
      }
      recordAuditLog(
        db,
        req.user!,
        'AJUKAN_PERSETUJUAN',
        targetLabel,
        `${actionType}: ${reason}`
      );
      saveDatabase(db);
      res.status(201).json({approval: item});
    }
  );

  // Owner & Direktur: Review & execute pending sensitive action
  app.patch(
    '/api/ops/approvals/:id',
    requireAuth,
    requireRoles(['PEMILIK', 'DIREKTUR']),
    (req: AuthenticatedRequest, res) => {
      const decision = req.body?.decision === 'APPROVE' ? 'APPROVE' : req.body?.decision === 'REJECT' ? 'REJECT' : '';
      if (!decision) {
        res.status(400).json({error: 'Keputusan persetujuan wajib APPROVE atau REJECT.'});
        return;
      }
      const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 220);
      const db = loadDatabase();
      const requestItem = db.approvalRequests.find((r) => r.id === req.params.id);
      if (!requestItem) {
        res.status(404).json({error: 'Pengajuan persetujuan tidak ditemukan.'});
        return;
      }
      if (requestItem.status !== 'MENUNGGU') {
        res.status(409).json({error: 'Pengajuan ini sudah diproses sebelumnya.'});
        return;
      }

      const now = new Date().toISOString();
      if (decision === 'REJECT') {
        requestItem.status = 'DITOLAK';
        requestItem.reviewedByName = req.user!.displayName;
        requestItem.reviewNote = reviewNote || 'Ditolak pimpinan';
        requestItem.reviewedAt = now;
        recordAuditLog(
          db,
          req.user!,
          'TOLAK_PERSETUJUAN',
          requestItem.targetLabel,
          `Tolak ${requestItem.actionType}: ${requestItem.reviewNote}`
        );
        saveDatabase(db);
        res.json({approval: requestItem});
        return;
      }

      if (requestItem.actionType === 'HAPUS_KAS') {
        const idx = db.ledger.findIndex((l) => l.id === requestItem.targetId);
        if (idx === -1) {
          res.status(404).json({error: 'Catatan kas target sudah tidak ada.'});
          return;
        }
        const [removed] = db.ledger.splice(idx, 1);
        recordAuditLog(
          db,
          req.user!,
          'SETUJUI_HAPUS_KAS',
          removed.category,
          `Disetujui untuk ${requestItem.requestedByName}: Hapus ${removed.type} Rp ${removed.amount.toLocaleString('id-ID')}`
        );
      } else if (requestItem.actionType === 'BATAL_ORDER') {
        const order = db.orders.find((o) => o.id === requestItem.targetId);
        if (!order || order.status === 'DIBATALKAN' || order.status === 'SELESAI') {
          res.status(409).json({error: 'Pesanan target tidak tersedia atau sudah berstatus final.'});
          return;
        }
        const wasPaid = order.paymentStatus === 'LUNAS';
        order.status = 'DIBATALKAN';
        order.updatedAt = now;
        if (order.qris && order.qris.gatewayStatus === 'PENDING') {
          order.qris.gatewayStatus = 'EXPIRED';
        }
        if (wasPaid) {
          order.paymentStatus = 'BELUM_BAYAR';
          if (
            db.ledger.some((l) => l.type === 'MASUK' && hasLedgerTag(l.description, `#${order.orderNumber}`))
          ) {
            db.ledger.unshift({
              id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
              type: 'KELUAR',
              category: 'Pembatalan / Refund Pesanan',
              description: `Pengembalian Pembatalan #${order.orderNumber} (${order.customerName})`,
              amount: order.total,
              paymentMethod: order.paymentMethod,
              actorName: req.user!.displayName,
              createdAt: now,
            });
          }
        }
        for (const item of order.items) {
          const product = db.products.find((p) => p.id === item.productId);
          const variant = product?.variants.find((v) => v.id === item.variantId);
          if (product && variant) {
            applyOrderItemStockDelta(variant, item, 1);
            syncProductAvailability(product);
            db.stockMovements.unshift({
              id: `stk-${crypto.randomUUID().slice(0, 8)}`,
              productId: product.id,
              productName: product.name,
              variantId: variant.id,
              variantLabel: item.variantLabel || variant.label,
              type: 'MASUK',
              quantityDelta: item.quantity,
              note: `Pembatalan disetujui #${order.orderNumber}`,
              actorName: req.user!.displayName,
              createdAt: now,
            });
          }
        }
        recordAuditLog(
          db,
          req.user!,
          'SETUJUI_BATAL_ORDER',
          order.orderNumber,
          `Setujui pembatalan oleh ${requestItem.requestedByName}: ${requestItem.reason}`
        );
      } else if (requestItem.actionType === 'KOREKSI_STOK_BESAR') {
        const p = requestItem.payload || {};
        const productId = String(p.productId || '');
        const variantId = String(p.variantId || '');
        const adjType = p.type === 'RUSAK' ? 'RUSAK' : 'OPNAME';
        const rawQuantity = Number(p.quantity ?? 0);
        const product = db.products.find((pr) => pr.id === productId);
        const variant = product?.variants.find((vr) => vr.id === variantId);
        if (!product || !variant || !Number.isFinite(rawQuantity)) {
          res.status(404).json({error: 'Produk/varian target koreksi stok tidak ditemukan.'});
          return;
        }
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
          id: `stk-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantLabel: variant.label,
          type: adjType,
          quantityDelta: delta,
          note: `${String(p.note || requestItem.reason).trim()} (Disetujui ${req.user!.displayName})`,
          actorName: requestItem.requestedByName,
          createdAt: now,
        });
        recordAuditLog(
          db,
          req.user!,
          `SETUJUI_STOK_${adjType}`,
          `${product.name} (${variant.label})`,
          `${delta >= 0 ? '+' : ''}${delta} disetujui untuk ${requestItem.requestedByName}`
        );
      }

      requestItem.status = 'DISETUJUI';
      requestItem.reviewedByName = req.user!.displayName;
      requestItem.reviewNote = reviewNote || 'Disetujui pimpinan';
      requestItem.reviewedAt = now;
      saveDatabase(db);
      res.json({approval: requestItem});
    }
  );

  // Pemilik Only: Full Database Export Backup (.json) - omits private gateway API secrets
  app.get(
    '/api/ops/backup',
    requireAuth,
    requireRoles(['PEMILIK']),
    (req: AuthenticatedRequest, res) => {
      const db = loadDatabase();
      const now = new Date().toISOString();
      db.settings.lastBackupAt = now;
      recordAuditLog(
        db,
        req.user!,
        'EKSPOR_BACKUP',
        'Database Penuh',
        `Pemilik mengunduh cadangan penuh database (${db.products.length} produk, ${db.orders.length} transaksi)`
      );
      saveDatabase(db);

      const safeBackupDb = {
        ...db,
        whatsappGateway: db.whatsappGateway
          ? {
              enabled: db.whatsappGateway.enabled,
              provider: db.whatsappGateway.provider,
              phoneNumberId: db.whatsappGateway.phoneNumberId,
              apiUrl: db.whatsappGateway.apiUrl,
              updatedAt: db.whatsappGateway.updatedAt,
            }
          : undefined,
      };

      res.json({
        backupFormat: 'TOKO_DIMAS_JAYA_FULL_V1',
        exportedAt: now,
        exportedBy: req.user!.displayName,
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
        data: safeBackupDb,
      });
    }
  );

  // Pemilik Only: Restore Full Database from Backup (.json)
  app.post(
    '/api/ops/restore',
    requireAuth,
    requireRoles(['PEMILIK']),
    (req: AuthenticatedRequest, res) => {
      const rawData =
        req.body?.data && typeof req.body.data === 'object' ? (req.body.data as Partial<TokoDatabase>) : null;
      if (
        !rawData ||
        !rawData.settings ||
        typeof rawData.settings !== 'object' ||
        !Array.isArray(rawData.products) ||
        !Array.isArray(rawData.orders) ||
        !Array.isArray(rawData.ledger) ||
        !Array.isArray(rawData.kasbon) ||
        !Array.isArray(rawData.staff)
      ) {
        res.status(400).json({
          error: 'File cadangan tidak valid. Pastikan file JSON berasal dari fitur Unduh Cadangan Penuh.',
        });
        return;
      }

      const currentDb = loadDatabase();
      const restoredStaff = rawData.staff.filter(
        (s) => s && typeof s.id === 'string' && typeof s.username === 'string' && typeof s.passcodeHash === 'string'
      );
      if (!restoredStaff.some((s) => s.role === 'PEMILIK' && s.active)) {
        for (const curOwner of currentDb.staff.filter((s) => s.role === 'PEMILIK' && s.active)) {
          if (!restoredStaff.some((s) => s.id === curOwner.id)) {
            restoredStaff.push(curOwner);
          }
        }
      }

      const now = new Date().toISOString();
      const safeRestoredGateway =
        currentDb.whatsappGateway ??
        (rawData.whatsappGateway && typeof rawData.whatsappGateway === 'object'
          ? {
              enabled: Boolean(rawData.whatsappGateway.enabled),
              provider:
                rawData.whatsappGateway.provider === 'META_CLOUD' ||
                rawData.whatsappGateway.provider === 'WEBHOOK'
                  ? rawData.whatsappGateway.provider
                  : ('FONNTE' as const),
              phoneNumberId: String(rawData.whatsappGateway.phoneNumberId || '').slice(0, 80),
              apiUrl:
                rawData.whatsappGateway.apiUrl &&
                isValidSafeExternalHttpsUrl(String(rawData.whatsappGateway.apiUrl))
                  ? String(rawData.whatsappGateway.apiUrl)
                  : undefined,
              apiToken: '',
              updatedAt: now,
            }
          : undefined);
      const restoredDb: TokoDatabase = {
        catalogVersion: typeof rawData.catalogVersion === 'number' ? rawData.catalogVersion : currentDb.catalogVersion,
        settings: {
          ...currentDb.settings,
          ...rawData.settings,
          lastBackupAt: rawData.settings.lastBackupAt || currentDb.settings.lastBackupAt,
        },
        whatsappGateway: safeRestoredGateway,
        products: rawData.products,
        orders: rawData.orders,
        stockMovements: Array.isArray(rawData.stockMovements) ? rawData.stockMovements : [],
        ledger: rawData.ledger,
        kasbon: rawData.kasbon,
        supplierDeliveries: Array.isArray(rawData.supplierDeliveries) ? rawData.supplierDeliveries : [],
        complaints: Array.isArray(rawData.complaints) ? rawData.complaints : [],
        shifts: Array.isArray(rawData.shifts) ? rawData.shifts : [],
        auditLogs: Array.isArray(rawData.auditLogs) ? rawData.auditLogs : [],
        customers: Array.isArray(rawData.customers) ? rawData.customers : [],
        customerResetOtps: Array.isArray(rawData.customerResetOtps) ? rawData.customerResetOtps : [],
        approvalRequests: Array.isArray(rawData.approvalRequests) ? rawData.approvalRequests : [],
        staff: restoredStaff,
        orderSeq: typeof rawData.orderSeq === 'number' ? rawData.orderSeq : currentDb.orderSeq,
        complaintSeq: typeof rawData.complaintSeq === 'number' ? rawData.complaintSeq : currentDb.complaintSeq,
      };

      recordAuditLog(
        restoredDb,
        req.user!,
        'RESTORE_DATABASE',
        'Database Penuh',
        `Pulihkan cadangan penuh (${restoredDb.products.length} produk, ${restoredDb.orders.length} transaksi)`
      );
      restoredDb.settings.lastBackupAt = now;
      saveDatabase(restoredDb);
      res.json({
        restored: true,
        counts: {
          products: restoredDb.products.length,
          orders: restoredDb.orders.length,
          kasbon: restoredDb.kasbon.length,
          ledger: restoredDb.ledger.length,
          staff: restoredDb.staff.length,
        },
      });
    }
  );

  const httpServer = http.createServer(app);

  // --- VITE / STATIC FRONTEND ---
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Toko Dimas Jaya server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
