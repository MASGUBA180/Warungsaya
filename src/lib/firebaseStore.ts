import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_OWNER_EMAIL,
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  signInWithGooglePopup,
  signOutFirebase,
  waitForAuthReady,
} from './firebase';
import {
  buildCourierWhatsappLink,
  buildOrderQrisInfo,
  normalizePhoneDigits,
} from './qrisHelpers';
import {
  calculatePriceFromGrams,
  DEFAULT_SCALE_SETTINGS,
  formatGramsSummary,
} from './scaleCalculator';
import {
  buildCustomerProfileResponse,
  CATEGORY_FALLBACK_IMAGES,
  computeDeliveryFeeSummary,
  DEFAULT_STORE_SETTINGS,
  getVariantStockGrams,
  INITIAL_PUBLIC_PRODUCTS,
  resolveStorefrontContent,
  sanitizeCustomerOptionalFields,
  SEED_VARIANT_COSTS,
  setVariantStockGrams,
} from './storeData';
import type {
  AuditLogEntry,
  AuthUser,
  CashierShift,
  ComplaintRecord,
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
  ProductVariant,
  PublicStaffProfile,
  StockMovement,
  StoreSettings,
  SupplierDelivery,
  WhatsappNotification,
} from '../types/store';

export interface FirebaseApiResult<T = Record<string, any>> {
  ok: boolean;
  status: number;
  data: T;
  storageMode: 'server' | 'browser';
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

const DIVISION_ROLES: DivisionRole[] = ['KASIR', 'GUDANG', 'PEMASOK', 'KURIR', 'KEUANGAN'];

function safeId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

function generateOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `DJ-${yy}${mm}-${suffix}`;
}

function deterministicLedgerId(prefix: 'ord' | 'sup', refId: string): string {
  const clean = String(refId || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return `ldg_${prefix}_${clean}`;
}

function generateComplaintNumber(): string {
  const num = 10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000);
  return `KMP-${num}`;
}

function buildTrackId(orderNumber: string, phone: string): string {
  const digits = normalizePhoneDigits(phone);
  const last4 = digits.slice(-4).padStart(4, '0');
  const cleanCode = orderNumber.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return `${cleanCode}_${last4}`;
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as {toDate: () => Date}).toDate === 'function') {
    return (val as {toDate: () => Date}).toDate().toISOString();
  }
  return new Date().toISOString();
}

function isPlainObject(input: unknown): input is Record<string, unknown> {
  if (!input || typeof input !== 'object') return false;
  const proto = Object.getPrototypeOf(input);
  return proto === Object.prototype || proto === null;
}

function stripUndefined<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripUndefined(item)) as unknown as T;
  }
  // Preserve Firestore FieldValue sentinels (serverTimestamp, increment, deleteField), Timestamp, Date, GeoPoint, etc.
  if (isPlainObject(input)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return input;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function parseGeoPoint(raw: unknown): GeoPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as {lat?: unknown; lng?: unknown};
  const lat = Number(candidate.lat);
  const lng = Number(candidate.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return {lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6))};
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

function splitProductForFirestore(product: Product): {
  publicDoc: Record<string, unknown>;
  costDoc: Record<string, unknown>;
} {
  const variantCosts: Record<string, number> = {};
  const cleanVariants = product.variants.map((v) => {
    variantCosts[v.id] = Math.max(0, Number(v.costPrice ?? SEED_VARIANT_COSTS[v.id] ?? Math.round(v.price * 0.85)));
    const {costPrice: _c, ...rest} = v;
    return stripUndefined(rest);
  });
  return {
    publicDoc: stripUndefined({
      id: product.id,
      name: clampStr(product.name, 160),
      category: clampStr(product.category, 60),
      unitSummary: clampStr(product.unitSummary, 120),
      availability: clampStr(product.availability || 'Stok Tersedia', 40),
      description: clampStr(product.description, 1000),
      image: clampStr(product.image, 600),
      imageAlt: clampStr(product.imageAlt, 240),
      sellByWeight: Boolean(product.sellByWeight),
      pricePerKg: product.sellByWeight ? Math.max(0, Number(product.pricePerKg ?? 0)) : undefined,
      variants: cleanVariants,
      updatedAt: serverTimestamp(),
    }),
    costDoc: stripUndefined({
      productId: product.id,
      variantCosts,
      updatedAt: serverTimestamp(),
    }),
  };
}

function safeNonNegNum(val: unknown, fallback = 0): number {
  const n = Number(val ?? fallback);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function splitSettingsForFirestore(settings: StoreSettings, catalogSeeded?: boolean): {
  publicDoc: Record<string, unknown>;
  privateDoc: Record<string, unknown>;
} {
  const {
    defaultKasbonLimit,
    maskCustomerPhoneForStaff,
    npwp,
    lastBackupAt,
    ...pubRest
  } = settings;
  const coords = pubRest.storeCoords ? parseGeoPoint(pubRest.storeCoords) : null;
  return {
    publicDoc: stripUndefined({
      name: clampStr(pubRest.name || DEFAULT_STORE_SETTINGS.name, 120),
      tagline: clampStr(pubRest.tagline, 200),
      streetAddress: clampStr(pubRest.streetAddress, 240),
      district: clampStr(pubRest.district, 160),
      province: clampStr(pubRest.province, 120),
      fullAddress: clampStr(pubRest.fullAddress, 360),
      hours: clampStr(pubRest.hours, 120),
      daysOpen: clampStr(pubRest.daysOpen, 120),
      deliveryArea: clampStr(pubRest.deliveryArea, 240),
      deliveryFee: safeNonNegNum(pubRest.deliveryFee, 0),
      freeDeliveryMin: safeNonNegNum(pubRest.freeDeliveryMin, 0),
      outsideDeliveryFee: safeNonNegNum(pubRest.outsideDeliveryFee, 0),
      outsideFreeDeliveryMin: safeNonNegNum(pubRest.outsideFreeDeliveryMin, 0),
      localDeliveryRadiusKm: safeNonNegNum(pubRest.localDeliveryRadiusKm, 2),
      maxDeliveryRadiusKm: safeNonNegNum(pubRest.maxDeliveryRadiusKm, 10),
      mapsUrl: clampStr(pubRest.mapsUrl, 500),
      storeUrl: clampStr(pubRest.storeUrl, 300),
      logoImage: clampStr(pubRest.logoImage, 600),
      heroImage: clampStr(pubRest.heroImage, 600),
      galleryImages: Array.isArray(pubRest.galleryImages) ? pubRest.galleryImages.slice(0, 20) : undefined,
      ...(coords ? {storeCoords: coords} : {}),
      whatsappNumber: clampStr(pubRest.whatsappNumber, 32),
      email: clampStr(pubRest.email, 160),
      qrisMerchantName: clampStr(pubRest.qrisMerchantName, 120),
      qrisNmid: clampStr(pubRest.qrisNmid, 64),
      transferBankInfo: clampStr(pubRest.transferBankInfo, 400),
      ewalletInfo: clampStr(pubRest.ewalletInfo, 400),
      isPkp: Boolean(pubRest.isPkp),
      outsideHoursPolicy: pubRest.outsideHoursPolicy === 'BLOCK' ? 'BLOCK' : 'ALLOW_PREORDER',
      promoBanner: isPlainObject(pubRest.promoBanner) ? pubRest.promoBanner : undefined,
      storefrontContent: resolveStorefrontContent(pubRest.storefrontContent),
      unitSettings: isPlainObject(pubRest.unitSettings) ? pubRest.unitSettings : undefined,
      ...(typeof catalogSeeded === 'boolean' ? {catalogSeeded} : {}),
      updatedAt: serverTimestamp(),
    }),
    privateDoc: stripUndefined({
      defaultKasbonLimit: safeNonNegNum(defaultKasbonLimit, 0),
      maskCustomerPhoneForStaff: Boolean(maskCustomerPhoneForStaff),
      npwp: clampStr(npwp, 40),
      lastBackupAt: clampStr(lastBackupAt, 64),
      updatedAt: serverTimestamp(),
    }),
  };
}

function buildOrderTrackProjection(order: Order, orderId: string, useServerTs: boolean): Record<string, unknown> {
  const cleanItems = order.items.map(({costPrice: _c, ...rest}) => stripUndefined(rest));
  return stripUndefined({
    orderId,
    orderNumber: order.orderNumber,
    customerName: clampStr(order.customerName, 120),
    deliveryMethod: order.deliveryMethod,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus || (order.paymentMethod === 'QRIS' ? 'MENUNGGU_QRIS' : 'BELUM_BAYAR'),
    status: order.status,
    items: cleanItems,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    discountAmount: order.discountAmount || 0,
    total: order.total,
    courierName: clampStr(order.courierName, 120),
    tracking: order.tracking || undefined,
    qris: order.qris || undefined,
    createdAt: useServerTs ? serverTimestamp() : order.createdAt,
    updatedAt: serverTimestamp(),
  });
}

function mapDocTimestamps<T>(raw: DocumentData): T {
  const out: Record<string, unknown> = {...raw};
  for (const key of ['createdAt', 'updatedAt', 'openedAt', 'closedAt', 'receivedAt', 'reviewedAt']) {
    if (key in out && out[key] && typeof out[key] === 'object' && 'toDate' in (out[key] as Record<string, unknown>)) {
      out[key] = toIsoString(out[key]);
    }
  }
  return out as T;
}

async function resolveCurrentStaffMember(): Promise<AuthUser | null> {
  const current = auth?.currentUser ?? (await waitForAuthReady());
  if (!current || !current.email || !current.emailVerified) return null;
  const email = current.email.toLowerCase();
  const uid = current.uid;

  if (email === BOOTSTRAPPED_OWNER_EMAIL) {
    const ref = doc(db, 'staff', uid);
    try {
      const snap = await getDoc(ref);
      const displayName = current.displayName || 'Pemilik Toko Dimas Jaya';
      if (!snap.exists()) {
        await setDoc(ref, {
          uid,
          email,
          displayName: clampStr(displayName, 120),
          role: 'PEMILIK',
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return {
        id: uid,
        username: email,
        displayName: (snap.exists() ? String(snap.data().displayName || displayName) : displayName),
        role: 'PEMILIK',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `staff/${uid}`);
    }
  }

  try {
    const staffSnap = await getDoc(doc(db, 'staff', uid));
    if (staffSnap.exists()) {
      const d = staffSnap.data();
      if (d.active === true && VALID_ROLES.includes(d.role)) {
        return {
          id: uid,
          username: String(d.email || email),
          displayName: String(d.displayName || current.displayName || email),
          role: d.role as DivisionRole,
        };
      }
      return null;
    }

    const inviteSnap = await getDoc(doc(db, 'staffInvites', email));
    if (inviteSnap.exists()) {
      const inv = inviteSnap.data();
      if (inv.active === true && VALID_ROLES.includes(inv.role)) {
        const displayName = clampStr(inv.displayName || current.displayName || email, 120);
        await setDoc(doc(db, 'staff', uid), {
          uid,
          email,
          displayName,
          role: inv.role,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {id: uid, username: email, displayName, role: inv.role as DivisionRole};
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function loginStaffWithGoogle(): Promise<FirebaseApiResult<{token?: string; user?: AuthUser; error?: string}>> {
  if (!isFirebaseConfigured) {
    return {ok: false, status: 503, storageMode: 'server', data: {error: 'Firebase belum dikonfigurasi.'}};
  }
  try {
    const fbUser = await signInWithGooglePopup();
    if (!fbUser.email || !fbUser.emailVerified) {
      return {
        ok: false,
        status: 403,
        storageMode: 'server',
        data: {error: 'Akun Google Anda belum terverifikasi.'},
      };
    }
    const staffUser = await resolveCurrentStaffMember();
    if (!staffUser) {
      await signOutFirebase();
      return {
        ok: false,
        status: 403,
        storageMode: 'server',
        data: {
          error: `Email ${fbUser.email} belum terdaftar sebagai Pemilik atau Staf Toko Dimas Jaya. Minta Pemilik menambahkan email Anda di menu Etalase, Staf & Pengaturan.`,
        },
      };
    }
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {token: `firebase:${fbUser.uid}`, user: staffUser},
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('popup-closed-by-user')) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Login Google dibatalkan.'}};
    }
    if (msg.includes('unauthorized-domain')) {
      return {
        ok: false,
        status: 403,
        storageMode: 'server',
        data: {
          error: `Domain ${window.location.hostname} belum didaftarkan di Firebase Console → Authentication → Settings → Authorized domains.`,
        },
      };
    }
    return {ok: false, status: 500, storageMode: 'server', data: {error: `Gagal login Google: ${msg}`}};
  }
}

export async function loginCustomerWithGoogle(): Promise<FirebaseApiResult<{customerToken?: string; customer?: CustomerProfile; error?: string}>> {
  if (!isFirebaseConfigured) {
    return {ok: false, status: 503, storageMode: 'server', data: {error: 'Firebase belum dikonfigurasi.'}};
  }
  try {
    const fbUser = await signInWithGooglePopup();
    if (!fbUser.emailVerified) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akun Google belum terverifikasi.'}};
    }
    const custRef = doc(db, 'customers', fbUser.uid);
    const snap = await getDoc(custRef);
    let profileData: DocumentData;
    if (snap.exists()) {
      profileData = snap.data();
    } else {
      const payload = stripUndefined({
        id: fbUser.uid,
        uid: fbUser.uid,
        name: clampStr(fbUser.displayName || 'Pelanggan Toko Dimas Jaya', 120),
        phone: '',
        defaultAddress: 'Gang Makam, Gunung Batin Udik',
        email: clampStr(fbUser.email || '', 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(custRef, payload);
      profileData = {...payload, createdAt: new Date().toISOString()};
    }
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        customerToken: `fb-cust:${fbUser.uid}`,
        customer: buildCustomerProfileResponse(mapDocTimestamps<CustomerProfile>(profileData)),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('popup-closed-by-user')) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Login Google dibatalkan.'}};
    }
    if (msg.includes('unauthorized-domain')) {
      return {
        ok: false,
        status: 403,
        storageMode: 'server',
        data: {
          error: `Domain ${window.location.hostname} belum didaftarkan di Firebase Console → Authentication → Settings → Authorized domains.`,
        },
      };
    }
    return {ok: false, status: 500, storageMode: 'server', data: {error: `Gagal login Google: ${msg}`}};
  }
}

export async function logoutFirebaseSession(): Promise<void> {
  await signOutFirebase();
}

export async function seedCatalogToFirestore(): Promise<FirebaseApiResult<{seededCount: number; error?: string}>> {
  const actor = await resolveCurrentStaffMember();
  if (!actor || (actor.role !== 'PEMILIK' && actor.role !== 'DIREKTUR')) {
    return {ok: false, status: 403, storageMode: 'server', data: {seededCount: 0, error: 'Hanya Pemilik atau Direktur yang dapat menginisialisasi katalog cloud.'}};
  }
  try {
    await auth?.currentUser?.getIdToken(true);
  } catch {
    // proceed with current cached token
  }

  const {publicDoc: pubSettings, privateDoc: privSettings} = splitSettingsForFirestore(DEFAULT_STORE_SETTINGS, true);

  try {
    const pubRef = doc(db, 'store', 'public');
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      const mergedPub = stripUndefined({
        ...pubSnap.data(),
        ...pubSettings,
        catalogSeeded: true,
        updatedAt: serverTimestamp(),
      });
      await setDoc(pubRef, mergedPub);
    } else {
      await setDoc(pubRef, pubSettings);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'store/public');
  }

  try {
    await setDoc(doc(db, 'store', 'private'), privSettings);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'store/private');
  }

  const prepared = INITIAL_PUBLIC_PRODUCTS.map((p) =>
    splitProductForFirestore({
      ...p,
      variants: p.variants.map((v) => ({
        ...v,
        costPrice: SEED_VARIANT_COSTS[v.id] ?? Math.round(v.price * 0.85),
      })),
    })
  );

  // Commit products and productCosts in small chunks (25 docs per batch)
  const chunkSize = 25;
  for (let i = 0; i < prepared.length; i += chunkSize) {
    const slice = prepared.slice(i, i + chunkSize);
    const firstId = String(slice[0]?.publicDoc.id || i);
    const lastId = String(slice[slice.length - 1]?.publicDoc.id || i + slice.length - 1);
    try {
      const prodBatch = writeBatch(db);
      for (const item of slice) {
        prodBatch.set(doc(db, 'products', String(item.publicDoc.id)), item.publicDoc);
      }
      await prodBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `products/${firstId}..${lastId}`);
    }

    try {
      const costBatch = writeBatch(db);
      for (const item of slice) {
        costBatch.set(doc(db, 'productCosts', String(item.costDoc.productId)), item.costDoc);
      }
      await costBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `productCosts/${firstId}..${lastId}`);
    }
  }

  await recordAuditLog(actor, 'INISIALISASI_KATALOG_CLOUD', 'products', `Menyimpan ${INITIAL_PUBLIC_PRODUCTS.length} produk awal ke Firebase Firestore.`);
  return {ok: true, status: 200, storageMode: 'server', data: {seededCount: INITIAL_PUBLIC_PRODUCTS.length}};
}

export function subscribeStaffOrders(
  onOrders: (orders: Order[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!isFirebaseConfigured || !auth?.currentUser) return () => {};
  const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapDocTimestamps<Order>(d.data()));
      onOrders(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  );
}

export async function restoreCurrentStaffSession(): Promise<{token: string; user: AuthUser} | null> {
  if (!isFirebaseConfigured) return null;
  const user = await resolveCurrentStaffMember();
  const current = auth?.currentUser;
  if (!user || !current) return null;
  return {token: `firebase:${current.uid}`, user};
}

export function subscribePublicStoreSignal(onChanged: () => void): () => void {
  if (!isFirebaseConfigured) return () => {};
  let first = true;
  return onSnapshot(
    doc(db, 'store', 'public'),
    () => {
      if (first) {
        first = false;
        return;
      }
      onChanged();
    },
    () => {
      // ignore transient listener errors on public signal
    }
  );
}

export function subscribeOrderTrack(
  orderNumber: string,
  phone: string,
  onUpdate: (track: Record<string, unknown> | null) => void
): () => void {
  if (!isFirebaseConfigured) return () => {};
  const trackId = buildTrackId(orderNumber, phone);
  return onSnapshot(
    doc(db, 'orderTracks', trackId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapDocTimestamps<Record<string, unknown>>(snap.data()));
    },
    () => {
      onUpdate(null);
    }
  );
}

async function fetchPublicSettings(): Promise<StoreSettings> {
  try {
    const snap = await getDoc(doc(db, 'store', 'public'));
    if (!snap.exists()) return DEFAULT_STORE_SETTINGS;
    const raw = snap.data() as Partial<StoreSettings>;
    return {
      ...DEFAULT_STORE_SETTINGS,
      ...raw,
      storefrontContent: resolveStorefrontContent(raw.storefrontContent),
    };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

async function fetchMergedSettingsForStaff(): Promise<StoreSettings> {
  const pub = await fetchPublicSettings();
  try {
    const privSnap = await getDoc(doc(db, 'store', 'private'));
    if (privSnap.exists()) {
      const priv = privSnap.data();
      return {
        ...pub,
        defaultKasbonLimit: Number(priv.defaultKasbonLimit ?? 0),
        maskCustomerPhoneForStaff: Boolean(priv.maskCustomerPhoneForStaff),
        npwp: priv.npwp ? String(priv.npwp) : undefined,
        lastBackupAt: priv.lastBackupAt ? String(priv.lastBackupAt) : undefined,
      };
    }
  } catch {
    // ignore private fallback error
  }
  return pub;
}

async function fetchPublicProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(250)));
    if (snap.empty) return [];
    return snap.docs.map((d) => {
      const p = mapDocTimestamps<Product>(d.data());
      return {
        ...p,
        variants: Array.isArray(p.variants)
          ? p.variants.map(({costPrice: _c, ...rest}) => rest)
          : [],
      };
    });
  } catch {
    return [];
  }
}

async function fetchProductsWithCosts(includeCosts: boolean): Promise<Product[]> {
  const products = await fetchPublicProducts();
  if (!includeCosts || products.length === 0) return products;
  try {
    const costsSnap = await getDocs(query(collection(db, 'productCosts'), limit(250)));
    const costMap = new Map<string, Record<string, number>>();
    for (const d of costsSnap.docs) {
      costMap.set(d.id, (d.data().variantCosts as Record<string, number>) || {});
    }
    return products.map((p) => {
      const vc = costMap.get(p.id) || {};
      return {
        ...p,
        variants: p.variants.map((v) => ({
          ...v,
          costPrice: Number(vc[v.id] ?? 0),
        })),
      };
    });
  } catch {
    return products;
  }
}

async function recordAuditLog(
  actor: AuthUser,
  action: string,
  target: string,
  detail: string
): Promise<void> {
  const id = safeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      actorId: actor.id,
      actorName: clampStr(actor.displayName, 120),
      actorRole: actor.role,
      action: clampStr(action, 100),
      target: clampStr(target, 160),
      detail: clampStr(detail, 600),
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal audit logging
  }
}

function appendWhatsappNotificationObj(
  settings: StoreSettings,
  order: Order,
  trigger: WhatsappNotification['trigger'],
  actorName: string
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
    storeUrl: typeof window !== 'undefined' ? window.location.origin : '',
    storeName: settings.name,
    discountAmount: order.discountAmount,
    cashPaid: trigger === 'POS_STRUK' ? order.cashPaid : undefined,
    changeDue: trigger === 'POS_STRUK' ? order.changeDue : undefined,
    items: trigger === 'POS_STRUK' ? order.items : undefined,
  });
  return {
    id: safeId('wa'),
    trigger,
    recipientPhone: order.phone,
    message,
    waLink,
    deliveryMode: 'MANUAL_LINK',
    apiStatus: 'SKIPPED',
    apiDetail: 'Gunakan tombol kirim WhatsApp langsung dari perangkat.',
    actorName,
    sentAt: new Date().toISOString(),
  };
}

function computeOverview(
  orders: Order[],
  products: Product[],
  ledger: LedgerEntry[],
  kasbon: KasbonRecord[],
  complaints: ComplaintRecord[],
  supplierDeliveries: SupplierDelivery[]
) {
  const now = new Date();
  const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let todayOrdersCount = 0;
  let pendingOrdersCount = 0;
  let todayRevenue = 0;
  let todayCashSales = 0;
  let todayQrisSales = 0;
  let todayKasbonSales = 0;
  let todayPendingCodCash = 0;
  let todayEstimatedProfit = 0;

  for (const ord of orders) {
    if (ord.status === 'MENUNGGU' || ord.status === 'DISIAPKAN' || ord.status === 'DIANTAR') {
      pendingOrdersCount += 1;
    }
    if (ord.status === 'DIBATALKAN') continue;
    const ms = Date.parse(ord.createdAt);
    if (!Number.isFinite(ms) || ms < startOfTodayMs) continue;
    todayOrdersCount += 1;
    todayRevenue += ord.total;
    if (ord.paymentMethod === 'KASBON') todayKasbonSales += ord.total;
    else if (ord.paymentMethod === 'QRIS' || ord.paymentMethod === 'TRANSFER' || ord.paymentMethod === 'EWALLET') {
      if (ord.paymentStatus === 'LUNAS' || ord.source === 'POS') todayQrisSales += ord.total;
    } else if (ord.deliveryMethod === 'cod') {
      if (ord.codSettledAt) todayCashSales += ord.total;
      else if (ord.status === 'SELESAI' && ord.paymentStatus === 'LUNAS') todayPendingCodCash += ord.total;
    } else if (ord.source === 'POS' || ord.status === 'SELESAI' || ord.paymentStatus === 'LUNAS') {
      todayCashSales += ord.total;
    }
    if (ord.source === 'POS' || ord.status === 'SELESAI') {
      const p = ord.items.reduce((s, i) => {
        const hpp = i.costPrice > 0 ? i.costPrice : Math.round(i.unitPrice * 0.85);
        return s + (i.unitPrice - hpp) * i.quantity;
      }, 0);
      todayEstimatedProfit += p - (ord.discountAmount || 0);
    }
  }

  const totalCashIn = ledger.filter((l) => l.type === 'MASUK').reduce((s, l) => s + l.amount, 0);
  const totalCashOut = ledger.filter((l) => l.type === 'KELUAR').reduce((s, l) => s + l.amount, 0);
  const totalKasbonOutstanding = kasbon.reduce((s, k) => s + Math.max(0, k.amountDue - k.totalPaid), 0);
  const lowStockCount = products.filter((p) => p.variants.some((v) => v.stock <= v.minStock)).length;
  const openComplaintsCount = complaints.filter((c) => c.status === 'BARU' || c.status === 'DIPROSES').length;
  const pendingSupplierCount = supplierDeliveries.filter((d) => d.status === 'MENUNGGU_TERIMA').length;

  return {
    todayOrdersCount,
    pendingOrdersCount,
    todayRevenue,
    todayCashSales,
    todayQrisSales,
    todayKasbonSales,
    todayPendingCodCash,
    todayEstimatedProfit,
    totalCashIn,
    totalCashOut,
    netCash: totalCashIn - totalCashOut,
    totalKasbonOutstanding,
    lowStockCount,
    openComplaintsCount,
    pendingSupplierCount,
    totalProductsCount: products.length,
  };
}

function applyStockDelta(variant: ProductVariant, item: OrderItem, direction: -1 | 1): void {
  if (item.isWeighedItem && item.weightGrams && item.weightGrams > 0) {
    const currentGrams = getVariantStockGrams(variant);
    const deltaGrams = item.weightGrams * item.quantity * direction;
    setVariantStockGrams(variant, currentGrams + deltaGrams);
    return;
  }
  variant.stock = Math.max(0, variant.stock + item.quantity * direction);
}

export async function handleFirebaseRequest<T = Record<string, any>>(
  url: string,
  options: RequestInit = {}
): Promise<FirebaseApiResult<T>> {
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const body = options.body ? JSON.parse(String(options.body)) : {};

  // --- AUTH STATUS ---
  if (path === '/api/auth/status' && method === 'GET') {
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        ownerClaimed: true,
        envPasscodeActive: false,
        requiresSetupCode: false,
        firebaseAuthEnabled: true,
        staffDisabledInStatic: false,
      } as T,
    };
  }

  // --- PUBLIC STOREFRONT ---
  if (path === '/api/public/store' && method === 'GET') {
    const [settings, liveProducts] = await Promise.all([
      fetchPublicSettings(),
      fetchPublicProducts(),
    ]);
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        settings,
        products: liveProducts.length > 0 ? liveProducts : INITIAL_PUBLIC_PRODUCTS,
        cloudCatalogSeeded: liveProducts.length > 0,
      } as T,
    };
  }

  // --- PUBLIC CREATE ORDER ---
  if (path === '/api/public/orders' && method === 'POST') {
    const customerName = clampStr(body.customerName, 120);
    const phone = normalizePhoneDigits(String(body.phone || ''));
    const deliveryMethod: 'cod' | 'pickup' = body.deliveryMethod === 'pickup' ? 'pickup' : 'cod';
    const deliveryZone = body.deliveryZone === 'LUAR_GANG_MAKAM' ? 'LUAR_GANG_MAKAM' : 'SEKITAR_GANG_MAKAM';
    const addressNote = clampStr(body.addressNote, 500);
    const notes = clampStr(body.notes, 500);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (customerName.length < 2 || phone.length < 6 || rawItems.length === 0) {
      return {
        ok: false,
        status: 400,
        storageMode: 'server',
        data: {error: 'Lengkapi nama, nomor HP valid, dan minimal 1 item belanja.'} as T,
      };
    }

    const [settings, cloudProducts] = await Promise.all([
      fetchPublicSettings(),
      fetchPublicProducts(),
    ]);
    const catalog = cloudProducts.length > 0 ? cloudProducts : INITIAL_PUBLIC_PRODUCTS;

    const orderItems: OrderItem[] = [];
    let subtotal = 0;
    for (const raw of rawItems.slice(0, 50)) {
      const prod = catalog.find((p) => p.id === raw.productId);
      if (!prod) continue;
      const quantity = Math.max(1, Math.min(99, Math.floor(Number(raw.quantity || 1))));
      if (raw.isWeighedItem && Number(raw.weightGrams) > 0 && prod.sellByWeight && prod.pricePerKg) {
        const primary = prod.variants[0];
        if (!primary) continue;
        const calc = calculatePriceFromGrams({
          grossGrams: Math.floor(Number(raw.weightGrams)),
          pricePerKg: prod.pricePerKg,
          settings: DEFAULT_SCALE_SETTINGS,
        });
        if (!calc.ok) continue;
        subtotal += calc.finalSubtotal * quantity;
        orderItems.push({
          productId: prod.id,
          productName: prod.name,
          variantId: primary.id,
          variantLabel: calc.weightDisplay,
          unitPrice: calc.finalSubtotal,
          costPrice: 0,
          quantity,
          isWeighedItem: true,
          weightGrams: calc.netGrams,
          weightDisplay: calc.weightDisplay,
          pricePerKg: prod.pricePerKg,
          rawSubtotalBeforeRounding: calc.finalSubtotal,
        });
      } else {
        const variant = prod.variants.find((v) => v.id === raw.variantId) || prod.variants[0];
        if (!variant) continue;
        subtotal += variant.price * quantity;
        orderItems.push({
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: variant.label,
          unitPrice: variant.price,
          costPrice: 0,
          quantity,
        });
      }
    }

    if (orderItems.length === 0) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Item pesanan tidak valid.'} as T};
    }

    const deliveryFeeSummary = computeDeliveryFeeSummary({
      subtotal,
      deliveryMethod,
      requestedZone: deliveryZone,
      settings,
    });
    const deliveryFee = deliveryFeeSummary.deliveryFee;
    const total = subtotal + deliveryFee;

    const paymentMethodInput = String(body.paymentMethod || 'COD').toUpperCase();
    const paymentMethod: PaymentMethod = ['COD', 'TUNAI', 'QRIS', 'TRANSFER', 'EWALLET'].includes(paymentMethodInput)
      ? (paymentMethodInput as PaymentMethod)
      : 'COD';
    const paymentStatus = paymentMethod === 'QRIS' ? 'MENUNGGU_QRIS' : 'BELUM_BAYAR';

    const orderId = safeId('ord');
    const orderNumber = generateOrderNumber();
    const trackId = buildTrackId(orderNumber, phone);
    const qris = paymentMethod === 'QRIS'
      ? buildOrderQrisInfo({
          orderNumber,
          amount: total,
          merchantName: settings.qrisMerchantName || settings.name,
          nmid: settings.qrisNmid || 'ID1020260000188',
        })
      : undefined;

    const customerCoords = parseGeoPoint(body.customerCoords);
    const customerUid = auth?.currentUser?.emailVerified ? auth.currentUser.uid : null;
    const nowIso = new Date().toISOString();

    const orderObj: Order & {trackId: string; customerUid: string | null; stockDeducted: boolean} = {
      id: orderId,
      orderNumber,
      trackId,
      source: 'ONLINE',
      customerUid,
      customerName,
      phone,
      deliveryMethod,
      deliveryZone,
      addressNote,
      notes,
      paymentMethod,
      paymentStatus,
      qris,
      discountAmount: 0,
      status: 'MENUNGGU',
      items: orderItems,
      subtotal,
      deliveryFee,
      total,
      stockDeducted: false,
      handledBy: '',
      courierName: '',
      customerCoords,
      tracking: {
        checkpoint: 'PERSIAPAN_TOKO',
        locationNote: 'Pesanan masuk ke Toko Dimas Jaya dan menunggu konfirmasi.',
        progressPercent: 15,
        updatedAt: nowIso,
      },
      whatsappNotifications: [],
      clientRequestId: clampStr(body.idempotencyKey, 80) || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'orders', orderId),
        stripUndefined({
          ...orderObj,
          items: orderItems.map(({costPrice: _c, ...rest}) => stripUndefined(rest)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(doc(db, 'orderTracks', trackId), buildOrderTrackProjection(orderObj, orderId, true));
      await batch.commit();

      const waNotif = appendWhatsappNotificationObj(settings, orderObj, 'DISIAPKAN', settings.name);
      return {
        ok: true,
        status: 201,
        storageMode: 'server',
        data: {
          order: {
            ...orderObj,
            waContactLink: waNotif.waLink,
          },
          storeWhatsapp: settings.whatsappNumber,
        } as T,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
    }
  }

  // --- PUBLIC ORDER TRACK ---
  if (path === '/api/public/orders/track' && (method === 'GET' || method === 'POST')) {
    const code = String(method === 'GET' ? parsedUrl.searchParams.get('code') : body.code || '').trim().toUpperCase();
    const phone = String(method === 'GET' ? parsedUrl.searchParams.get('phone') : body.phoneLast4 || body.phone || '').trim();
    if (!code) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Masukkan nomor pesanan.'} as T};
    }

    const digits = normalizePhoneDigits(phone);
    if (digits.length >= 4) {
      const trackId = buildTrackId(code, digits);
      try {
        const snap = await getDoc(doc(db, 'orderTracks', trackId));
        if (!snap.exists()) {
          return {ok: false, status: 404, storageMode: 'server', data: {error: 'Pesanan tidak ditemukan atau 4 digit terakhir HP tidak cocok.'} as T};
        }
        const track = mapDocTimestamps<Record<string, unknown>>(snap.data());
        const settings = await fetchPublicSettings();
        return {
          ok: true,
          status: 200,
          storageMode: 'server',
          data: {order: track, complaints: [], storeCoords: settings.storeCoords ?? null} as T,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `orderTracks/${trackId}`);
      }
    }

    // Signed-in customer lookup by orderNumber
    const uid = auth?.currentUser?.emailVerified ? auth.currentUser.uid : null;
    if (uid) {
      const snap = await getDocs(
        query(collection(db, 'orders'), where('customerUid', '==', uid), limit(50))
      );
      const found = snap.docs
        .map((d) => mapDocTimestamps<Order>(d.data()))
        .find((o) => o.orderNumber.toUpperCase() === code);
      if (found) {
        const settings = await fetchPublicSettings();
        return {
          ok: true,
          status: 200,
          storageMode: 'server',
          data: {order: found, complaints: [], storeCoords: settings.storeCoords ?? null} as T,
        };
      }
    }
    return {ok: false, status: 404, storageMode: 'server', data: {error: 'Masukkan nomor pesanan dan 4 digit terakhir nomor HP Anda.'} as T};
  }

  // --- CUSTOMER CANCEL OWN PENDING ORDER ---
  const cancelMatch = path.match(/^\/api\/public\/orders\/([^/]+)\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const uid = auth?.currentUser?.emailVerified ? auth.currentUser.uid : null;
    if (!uid) {
      return {ok: false, status: 401, storageMode: 'server', data: {error: 'Silakan masuk dengan Google untuk membatalkan pesanan.'} as T};
    }
    const orderNumber = decodeURIComponent(cancelMatch[1]).toUpperCase();
    const snap = await getDocs(query(collection(db, 'orders'), where('customerUid', '==', uid), limit(50)));
    const foundDoc = snap.docs.find((d) => String(d.data().orderNumber || '').toUpperCase() === orderNumber);
    if (!foundDoc) {
      return {ok: false, status: 404, storageMode: 'server', data: {error: 'Pesanan tidak ditemukan.'} as T};
    }
    const data = foundDoc.data();
    if (data.status !== 'MENUNGGU') {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Pesanan sudah diproses dan tidak bisa dibatalkan mandiri.'} as T};
    }
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', foundDoc.id), {status: 'DIBATALKAN', updatedAt: serverTimestamp()});
    if (data.trackId) {
      batch.update(doc(db, 'orderTracks', String(data.trackId)), {status: 'DIBATALKAN', updatedAt: serverTimestamp()});
    }
    await batch.commit();
    return {ok: true, status: 200, storageMode: 'server', data: {cancelled: true} as T};
  }

  // --- PUBLIC COMPLAINTS ---
  if (path === '/api/public/complaints' && method === 'POST') {
    const orderNumber = clampStr(body.orderNumber, 40).toUpperCase();
    const customerName = clampStr(body.customerName || 'Pelanggan', 120);
    const description = clampStr(body.description, 1000);
    if (!orderNumber || description.length < 3) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Isi nomor pesanan dan keterangan komplain.'} as T};
    }
    const id = safeId('cmp');
    const complaintNumber = generateComplaintNumber();
    const customerUid = auth?.currentUser?.emailVerified ? auth.currentUser.uid : null;
    const rec = stripUndefined({
      id,
      complaintNumber,
      orderId: clampStr(body.orderId, 128),
      orderNumber,
      customerUid,
      customerName,
      phone: clampStr(body.phone, 32),
      category: ['BARANG_RUSAK', 'KURANG_ITEM', 'SALAH_VARIAN', 'KEDALUWARSA', 'LAINNYA'].includes(body.category)
        ? body.category
        : 'LAINNYA',
      description,
      requestedResolution: ['GANTI_BARANG', 'REFUND_DANA', 'POTONG_TAGIHAN'].includes(body.requestedResolution)
        ? body.requestedResolution
        : 'GANTI_BARANG',
      refundAmount: 0,
      status: 'BARU',
      staffResponse: '',
      handledBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'complaints', id), rec);
    return {ok: true, status: 201, storageMode: 'server', data: {complaint: {...rec, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()}} as T};
  }

  // --- CUSTOMER PORTAL ---
  if (path === '/api/customer/me' && method === 'GET') {
    const fbUser = auth?.currentUser ?? (await waitForAuthReady());
    if (!fbUser || !fbUser.emailVerified) {
      return {ok: false, status: 401, storageMode: 'server', data: {error: 'Silakan masuk dengan Google.'} as T};
    }
    const custSnap = await getDoc(doc(db, 'customers', fbUser.uid));
    const cust = custSnap.exists()
      ? buildCustomerProfileResponse(mapDocTimestamps<CustomerProfile>(custSnap.data()))
      : buildCustomerProfileResponse({
          id: fbUser.uid,
          name: fbUser.displayName || 'Pelanggan',
          phone: '',
          defaultAddress: 'Gang Makam, Gunung Batin Udik',
          email: fbUser.email || '',
          createdAt: new Date().toISOString(),
        });
    const [ordSnap, cmpSnap] = await Promise.all([
      getDocs(query(collection(db, 'orders'), where('customerUid', '==', fbUser.uid), limit(50))),
      getDocs(query(collection(db, 'complaints'), where('customerUid', '==', fbUser.uid), limit(30))),
    ]);
    const orders = ordSnap.docs
      .map((d) => mapDocTimestamps<Order>(d.data()))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const complaints = cmpSnap.docs.map((d) => mapDocTimestamps<ComplaintRecord>(d.data()));
    return {ok: true, status: 200, storageMode: 'server', data: {customer: cust, orders, complaints, kasbon: []} as T};
  }

  if (path === '/api/customer/orders' && method === 'GET') {
    const fbUser = auth?.currentUser ?? (await waitForAuthReady());
    if (!fbUser || !fbUser.emailVerified) {
      return {ok: false, status: 401, storageMode: 'server', data: {error: 'Silakan masuk dengan Google.'} as T};
    }
    const ordSnap = await getDocs(query(collection(db, 'orders'), where('customerUid', '==', fbUser.uid), limit(50)));
    const orders = ordSnap.docs
      .map((d) => mapDocTimestamps<Order>(d.data()))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return {ok: true, status: 200, storageMode: 'server', data: {orders} as T};
  }

  if (path === '/api/customer/profile' && method === 'PATCH') {
    const fbUser = auth?.currentUser ?? (await waitForAuthReady());
    if (!fbUser || !fbUser.emailVerified) {
      return {ok: false, status: 401, storageMode: 'server', data: {error: 'Silakan masuk dengan Google.'} as T};
    }
    const ref = doc(db, 'customers', fbUser.uid);
    const snap = await getDoc(ref);
    const existing = snap.exists() ? snap.data() : {};
    const optional = sanitizeCustomerOptionalFields(body, existing as CustomerProfile);
    const payload = stripUndefined({
      id: fbUser.uid,
      uid: fbUser.uid,
      name: clampStr(body.name || existing.name || fbUser.displayName || 'Pelanggan', 120),
      phone: clampStr(body.phone ?? existing.phone ?? '', 32),
      defaultAddress: clampStr(body.defaultAddress || existing.defaultAddress || 'Gang Makam, Gunung Batin Udik', 500),
      email: clampStr(optional.email ?? existing.email ?? fbUser.email ?? '', 160),
      savedCoords: body.savedCoords === null ? null : parseGeoPoint(body.savedCoords) ?? existing.savedCoords ?? null,
      nickname: optional.nickname ? clampStr(optional.nickname, 80) : undefined,
      gender: optional.gender ? clampStr(optional.gender, 4) : undefined,
      birthDate: optional.birthDate ? clampStr(optional.birthDate, 20) : undefined,
      secondaryPhone: optional.secondaryPhone ? clampStr(optional.secondaryPhone, 32) : undefined,
      customerType: optional.customerType || 'PRIBADI',
      businessName: optional.businessName ? clampStr(optional.businessName, 120) : undefined,
      addressLabel: optional.addressLabel ? clampStr(optional.addressLabel, 20) : undefined,
      rtRw: optional.rtRw ? clampStr(optional.rtRw, 40) : undefined,
      landmark: optional.landmark ? clampStr(optional.landmark, 240) : undefined,
      preferredDeliveryMethod: optional.preferredDeliveryMethod || undefined,
      preferredDeliveryZone: optional.preferredDeliveryZone || undefined,
      preferredPaymentMethod: optional.preferredPaymentMethod || undefined,
      preferredDeliverySlot: optional.preferredDeliverySlot || undefined,
      defaultDeliveryNote: optional.defaultDeliveryNote ? clampStr(optional.defaultDeliveryNote, 300) : undefined,
      allowPromoWhatsapp: Boolean(optional.allowPromoWhatsapp),
      createdAt: snap.exists() ? existing.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(ref, payload);
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {customer: buildCustomerProfileResponse(mapDocTimestamps<CustomerProfile>(payload))} as T,
    };
  }

  // --- QRIS SIMULASI MESSAGE ---
  if (path.match(/^\/api\/public\/orders\/[^/]+\/qris-pay$/) && method === 'POST') {
    return {
      ok: false,
      status: 400,
      storageMode: 'server',
      data: {error: 'Konfirmasi pembayaran QRIS diverifikasi langsung oleh Kasir / Pemilik melalui Portal Staf.'} as T,
    };
  }

  // --- STAFF OPS ROUTES ---
  const actor = await resolveCurrentStaffMember();
  if (!actor) {
    return {ok: false, status: 401, storageMode: 'server', data: {error: 'Sesi staf tidak valid. Silakan masuk dengan akun Google terdaftar.'} as T};
  }

  const isManager = actor.role === 'PEMILIK' || actor.role === 'DIREKTUR';
  const canReadCosts = isManager || ['GUDANG', 'PEMASOK', 'KEUANGAN'].includes(actor.role);
  const canReadOrders = isManager || ['KASIR', 'GUDANG', 'KURIR', 'KEUANGAN'].includes(actor.role);
  const canReadFinance = isManager || ['KEUANGAN', 'KASIR'].includes(actor.role);
  const canReadSupply = isManager || ['GUDANG', 'PEMASOK', 'KEUANGAN'].includes(actor.role);
  const canReadComplaints = isManager || ['KASIR', 'GUDANG'].includes(actor.role);

  if (path === '/api/ops/bootstrap' && method === 'GET') {
    const [settings, products, ordSnap, stkSnap, supSnap, ldgSnap, ksbSnap, cmpSnap, shfSnap, audSnap, aprSnap, stfSnap, invSnap, cstSnap] =
      await Promise.all([
        fetchMergedSettingsForStaff(),
        fetchProductsWithCosts(canReadCosts),
        canReadOrders ? getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(1000))) : Promise.resolve(null),
        getDocs(query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(500))),
        canReadSupply ? getDocs(query(collection(db, 'supplierDeliveries'), orderBy('createdAt', 'desc'), limit(500))) : Promise.resolve(null),
        canReadFinance ? getDocs(query(collection(db, 'ledger'), orderBy('createdAt', 'desc'), limit(1000))) : Promise.resolve(null),
        canReadFinance ? getDocs(query(collection(db, 'kasbon'), limit(500))) : Promise.resolve(null),
        canReadComplaints ? getDocs(query(collection(db, 'complaints'), orderBy('createdAt', 'desc'), limit(300))) : Promise.resolve(null),
        isManager || actor.role === 'KASIR' ? getDocs(query(collection(db, 'shifts'), orderBy('openedAt', 'desc'), limit(120))) : Promise.resolve(null),
        isManager ? getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(300))) : Promise.resolve(null),
        isManager
          ? getDocs(query(collection(db, 'approvalRequests'), orderBy('createdAt', 'desc'), limit(200)))
          : getDocs(query(collection(db, 'approvalRequests'), where('requestedById', '==', actor.id), limit(100))),
        getDocs(query(collection(db, 'staff'), limit(100))),
        isManager ? getDocs(query(collection(db, 'staffInvites'), limit(100))) : Promise.resolve(null),
        isManager ? getDocs(query(collection(db, 'customers'), limit(500))) : Promise.resolve(null),
      ]);

    const orders = ordSnap ? ordSnap.docs.map((d) => mapDocTimestamps<Order>(d.data())) : [];
    const stockMovements = stkSnap.docs.map((d) => mapDocTimestamps<StockMovement>(d.data()));
    const supplierDeliveries = supSnap ? supSnap.docs.map((d) => mapDocTimestamps<SupplierDelivery>(d.data())) : [];
    const ledger = ldgSnap ? ldgSnap.docs.map((d) => mapDocTimestamps<LedgerEntry>(d.data())) : [];
    const kasbon = ksbSnap ? ksbSnap.docs.map((d) => mapDocTimestamps<KasbonRecord>(d.data())) : [];
    const complaints = cmpSnap ? cmpSnap.docs.map((d) => mapDocTimestamps<ComplaintRecord>(d.data())) : [];
    const shifts = shfSnap ? shfSnap.docs.map((d) => mapDocTimestamps<CashierShift>(d.data())) : [];
    const auditLogs = audSnap ? audSnap.docs.map((d) => mapDocTimestamps<AuditLogEntry>(d.data())) : [];
    const approvalRequests = aprSnap.docs.map((d) => mapDocTimestamps<OwnerApprovalRequest>(d.data()));

    const activeStaff: PublicStaffProfile[] = stfSnap.docs.map((d) => {
      const s = d.data();
      return {
        id: d.id,
        username: String(s.email || ''),
        displayName: String(s.displayName || ''),
        role: s.role as DivisionRole,
        active: Boolean(s.active),
        createdAt: toIsoString(s.createdAt),
      };
    });

    // Include invited emails not yet claimed so Owner sees them in staff list
    const existingEmails = new Set(activeStaff.map((s) => s.username.toLowerCase()));
    if (invSnap) {
      for (const d of invSnap.docs) {
        const inv = d.data();
        const email = String(inv.email || d.id).toLowerCase();
        if (!existingEmails.has(email)) {
          activeStaff.push({
            id: `invite:${email}`,
            username: email,
            displayName: `${String(inv.displayName || email)} (Belum Login)`,
            role: inv.role as DivisionRole,
            active: Boolean(inv.active),
            createdAt: toIsoString(inv.createdAt),
          });
        }
      }
    }

    const couriers = activeStaff.filter((s) => s.active && (s.role === 'KURIR' || s.role === 'PEMILIK' || s.role === 'DIREKTUR'));
    const customers = cstSnap ? cstSnap.docs.map((d) => buildCustomerProfileResponse(mapDocTimestamps<CustomerProfile>(d.data()))) : [];

    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        user: actor,
        overview: computeOverview(orders, products, ledger, kasbon, complaints, supplierDeliveries),
        products,
        orders,
        stockMovements,
        supplierDeliveries,
        ledger,
        kasbon,
        complaints,
        shifts,
        auditLogs,
        approvalRequests,
        staff: activeStaff,
        customers,
        couriers,
        settings,
        whatsappAutoEnabled: false,
        whatsappGatewayStatus: null,
        cloudCatalogSeeded: products.length > 0,
      } as T,
    };
  }

  // --- SETTINGS ---
  if (path === '/api/ops/settings' && method === 'PATCH') {
    if (!isManager) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik atau Direktur yang dapat mengubah pengaturan toko.'} as T};
    }
    const current = await fetchMergedSettingsForStaff();
    const merged: StoreSettings = {...current, ...body};
    const {publicDoc, privateDoc} = splitSettingsForFirestore(merged);
    await setDoc(doc(db, 'store', 'public'), publicDoc);
    await setDoc(doc(db, 'store', 'private'), privateDoc);
    await recordAuditLog(actor, 'UBAH_PENGATURAN_TOKO', 'store/public', 'Memperbarui profil & pengaturan Toko Dimas Jaya');
    return {ok: true, status: 200, storageMode: 'server', data: {settings: merged} as T};
  }

  if (path === '/api/ops/warehouse/unit-settings' && method === 'PATCH') {
    if (!isManager && actor.role !== 'GUDANG') {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akses ditolak.'} as T};
    }
    const current = await fetchPublicSettings();
    const updated = {...current, unitSettings: body.unitSettings || body};
    const {publicDoc} = splitSettingsForFirestore(updated);
    await setDoc(doc(db, 'store', 'public'), publicDoc);
    return {ok: true, status: 200, storageMode: 'server', data: {settings: updated} as T};
  }

  // --- STAFF INVITES (BY GOOGLE EMAIL) ---
  if (path === '/api/ops/staff' && method === 'POST') {
    if (!isManager) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik/Direktur yang dapat menambah staf.'} as T};
    }
    const email = String(body.email || body.username || '').trim().toLowerCase();
    const displayName = clampStr(body.displayName || email.split('@')[0], 120);
    const role = String(body.role || 'KASIR').toUpperCase() as DivisionRole;
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Masukkan alamat email Google staf yang valid (contoh: kasir@gmail.com).'} as T};
    }
    if (!VALID_ROLES.includes(role)) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Peran staf tidak valid.'} as T};
    }
    if (actor.role === 'DIREKTUR' && !DIVISION_ROLES.includes(role)) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Direktur hanya dapat menambah staf divisi.'} as T};
    }
    await setDoc(doc(db, 'staffInvites', email), {
      email,
      displayName,
      role,
      active: true,
      createdByUid: actor.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(actor, 'UNDANG_STAF_GOOGLE', email, `Mengizinkan ${email} sebagai ${role}`);
    return {ok: true, status: 201, storageMode: 'server', data: {staff: {id: `invite:${email}`, username: email, displayName, role, active: true, createdAt: new Date().toISOString()}} as T};
  }

  const staffPatchMatch = path.match(/^\/api\/ops\/staff\/([^/]+)$/);
  if (staffPatchMatch && (method === 'PATCH' || method === 'DELETE')) {
    if (!isManager) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akses ditolak.'} as T};
    }
    const rawId = decodeURIComponent(staffPatchMatch[1]);
    if (method === 'DELETE') {
      if (rawId.startsWith('invite:')) {
        await deleteDoc(doc(db, 'staffInvites', rawId.slice(7)));
      } else {
        const stSnap = await getDoc(doc(db, 'staff', rawId));
        if (stSnap.exists() && stSnap.data().email) {
          await deleteDoc(doc(db, 'staffInvites', String(stSnap.data().email).toLowerCase())).catch(() => {});
        }
        await deleteDoc(doc(db, 'staff', rawId));
      }
      await recordAuditLog(actor, 'HAPUS_STAF', rawId, 'Menghapus akses staf');
      return {ok: true, status: 200, storageMode: 'server', data: {deleted: true} as T};
    }
    const active = typeof body.active === 'boolean' ? body.active : true;
    if (rawId.startsWith('invite:')) {
      const email = rawId.slice(7);
      const invRef = doc(db, 'staffInvites', email);
      const invSnap = await getDoc(invRef);
      if (invSnap.exists()) {
        await updateDoc(invRef, {
          active,
          displayName: clampStr(body.displayName || invSnap.data().displayName, 120),
          role: VALID_ROLES.includes(body.role) ? body.role : invSnap.data().role,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const stRef = doc(db, 'staff', rawId);
      const stSnap = await getDoc(stRef);
      if (stSnap.exists()) {
        const nextRole = VALID_ROLES.includes(body.role) ? body.role : stSnap.data().role;
        await updateDoc(stRef, {
          active,
          displayName: clampStr(body.displayName || stSnap.data().displayName, 120),
          role: nextRole,
          updatedAt: serverTimestamp(),
        });
        if (stSnap.data().email) {
          await updateDoc(doc(db, 'staffInvites', String(stSnap.data().email).toLowerCase()), {
            active,
            role: nextRole,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    }
    await recordAuditLog(actor, 'UBAH_STAF', rawId, `Memperbarui status/peran staf`);
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  // --- PRODUCTS ---
  const resolveSafeProductImage = (raw: unknown, category: string): string => {
    const str = String(raw || '').trim();
    const fallback =
      (CATEGORY_FALLBACK_IMAGES as Record<string, string>)[category] ||
      DEFAULT_STORE_SETTINGS.heroImage;
    if (!str || str.startsWith('data:') || str.length > 600) {
      return fallback;
    }
    return str;
  };

  if (path === '/api/ops/products' && method === 'POST') {
    if (!isManager && actor.role !== 'GUDANG') {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akses ditolak.'} as T};
    }
    const name = clampStr(body.name, 160);
    if (name.length < 2) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Nama produk minimal 2 karakter.'} as T};
    }
    const category = clampStr(body.category || 'Sembako', 60) as Product['category'];
    const sellByWeight = Boolean(body.sellByWeight);
    const slugBase = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const id = clampStr(body.id || `${slugBase || 'prd'}-${safeId('p').slice(-6)}`, 128).replace(/[^a-zA-Z0-9_-]/g, '-');

    let variants: ProductVariant[] = [];
    if (Array.isArray(body.variants) && body.variants.length > 0) {
      variants = body.variants.map((v: Partial<ProductVariant>) => ({
        id: clampStr(v.id || safeId('var'), 80).replace(/[^a-zA-Z0-9_-]/g, '-'),
        label: clampStr(v.label || 'Satuan', 80),
        sku: v.sku ? clampStr(v.sku, 60) : undefined,
        price: Math.max(0, Number(v.price || 0)),
        costPrice: Math.max(0, Number(v.costPrice || 0)),
        stock: Math.max(0, Number(v.stock || 0)),
        ...(sellByWeight ? {stockGrams: Math.max(0, Math.round(Number(v.stock || 0) * 1000))} : {}),
        minStock: Math.max(0, Math.floor(Number(v.minStock ?? 5))),
        expiryDate: v.expiryDate ? clampStr(v.expiryDate, 40) : undefined,
      }));
    } else {
      const price = Math.max(0, Number(body.price ?? body.pricePerKg ?? 0));
      if (price <= 0) {
        return {ok: false, status: 400, storageMode: 'server', data: {error: 'Harga jual produk harus lebih dari Rp 0.'} as T};
      }
      const stockNum = Math.max(0, Number(body.stock || 0));
      variants = [
        {
          id: safeId('var'),
          label: clampStr(
            body.variantLabel || (sellByWeight ? 'Timbang (per kg)' : '1 Pcs'),
            80
          ),
          sku: body.sku ? clampStr(body.sku, 60) : undefined,
          price,
          costPrice: Math.max(0, Number(body.costPrice || 0)),
          stock: stockNum,
          ...(sellByWeight ? {stockGrams: Math.round(stockNum * 1000)} : {}),
          minStock: Math.max(0, Math.floor(Number(body.minStock ?? 5))),
          expiryDate: body.expiryDate ? clampStr(body.expiryDate, 40) : undefined,
        },
      ];
    }

    const rawPricePerKg = Number(body.pricePerKg ?? variants[0].price ?? 0);
    const product: Product = {
      id,
      name,
      category,
      unitSummary: clampStr(
        body.unitSummary ||
          (sellByWeight ? 'Pilih timbangan: 1 ons – 5 kg' : variants[0].label),
        120
      ),
      availability: 'Stok Tersedia',
      description: clampStr(body.description || '', 1000),
      image: resolveSafeProductImage(body.image, category),
      imageAlt: clampStr(body.imageAlt || name, 240),
      sellByWeight,
      pricePerKg: sellByWeight ? Math.max(0, rawPricePerKg) : undefined,
      variants,
    };
    syncProductAvailability(product);
    const {publicDoc, costDoc} = splitProductForFirestore(product);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'products', id), publicDoc);
      batch.set(doc(db, 'productCosts', id), costDoc);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
    }
    await recordAuditLog(actor, 'TAMBAH_PRODUK', id, `Menambahkan ${product.name}`);
    const marginWarning =
      (variants[0].costPrice ?? 0) >= variants[0].price
        ? `Peringatan margin negatif/impas pada ${product.name}: Harga modal >= harga jual.`
        : undefined;
    return {
      ok: true,
      status: 201,
      storageMode: 'server',
      data: {product, ...(marginWarning ? {marginWarning} : {})} as T,
    };
  }

  const productMatch = path.match(/^\/api\/ops\/products\/([^/]+)$/);
  if (productMatch && (method === 'PATCH' || method === 'DELETE')) {
    const productId = decodeURIComponent(productMatch[1]);
    if (method === 'DELETE') {
      if (!isManager) return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik/Direktur.'} as T};
      const batch = writeBatch(db);
      batch.delete(doc(db, 'products', productId));
      batch.delete(doc(db, 'productCosts', productId));
      await batch.commit();
      await recordAuditLog(actor, 'HAPUS_PRODUK', productId, 'Menghapus produk');
      return {ok: true, status: 200, storageMode: 'server', data: {deleted: true} as T};
    }
    const snap = await getDoc(doc(db, 'products', productId));
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Produk tidak ditemukan.'} as T};
    const existing = mapDocTimestamps<Product>(snap.data());
    const nextCategory = clampStr(body.category || existing.category, 60) as Product['category'];
    const merged: Product = {
      ...existing,
      ...body,
      id: productId,
      category: nextCategory,
      image: body.image !== undefined ? resolveSafeProductImage(body.image, nextCategory) : existing.image,
    };
    syncProductAvailability(merged);
    const {publicDoc, costDoc} = splitProductForFirestore(merged);
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', productId), publicDoc);
    if (body.variants) batch.set(doc(db, 'productCosts', productId), costDoc, {merge: true});
    await batch.commit();
    return {ok: true, status: 200, storageMode: 'server', data: {product: merged} as T};
  }

  const addVariantsMatch = path.match(/^\/api\/ops\/products\/([^/]+)\/variants$/);
  if (addVariantsMatch && method === 'POST') {
    if (!isManager && actor.role !== 'GUDANG') {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akses ditolak.'} as T};
    }
    const productId = decodeURIComponent(addVariantsMatch[1]);
    const snap = await getDoc(doc(db, 'products', productId));
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Produk tidak ditemukan.'} as T};
    const product = mapDocTimestamps<Product>(snap.data());
    const costSnap = await getDoc(doc(db, 'productCosts', productId)).catch(() => null);
    const existingCosts = (costSnap?.exists() ? costSnap.data().variantCosts : {}) as Record<string, number>;
    const stockNum = Math.max(0, Number(body.stock || 0));
    const newVariant: ProductVariant = {
      id: safeId('var'),
      label: clampStr(body.label || 'Kemasan Baru', 80),
      sku: body.sku ? clampStr(body.sku, 60) : undefined,
      price: Math.max(0, Number(body.price || 0)),
      costPrice: Math.max(0, Number(body.costPrice || 0)),
      stock: stockNum,
      ...(product.sellByWeight ? {stockGrams: Math.round(stockNum * 1000)} : {}),
      minStock: Math.max(0, Math.floor(Number(body.minStock ?? 4))),
      expiryDate: body.expiryDate ? clampStr(body.expiryDate, 40) : undefined,
    };
    product.variants = [
      ...product.variants.map((v) => ({...v, costPrice: Number(existingCosts[v.id] ?? v.costPrice ?? 0)})),
      newVariant,
    ];
    syncProductAvailability(product);
    const {publicDoc, costDoc} = splitProductForFirestore(product);
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', productId), publicDoc);
    batch.set(doc(db, 'productCosts', productId), costDoc);
    await batch.commit();
    return {ok: true, status: 201, storageMode: 'server', data: {product, variant: newVariant} as T};
  }

  const variantMatch = path.match(/^\/api\/ops\/products\/([^/]+)\/variant\/([^/]+)(\/discount)?$/);
  if (variantMatch && (method === 'PATCH' || method === 'POST' || method === 'DELETE')) {
    const [, rawProductId, rawVariantId, isDiscount] = variantMatch;
    const productId = decodeURIComponent(rawProductId);
    const variantId = decodeURIComponent(rawVariantId);
    const snap = await getDoc(doc(db, 'products', productId));
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Produk tidak ditemukan.'} as T};
    const product = mapDocTimestamps<Product>(snap.data());
    const costSnap = await getDoc(doc(db, 'productCosts', productId)).catch(() => null);
    const existingCosts = (costSnap?.exists() ? costSnap.data().variantCosts : {}) as Record<string, number>;
    product.variants = product.variants.map((v) => ({
      ...v,
      costPrice: Number(existingCosts[v.id] ?? v.costPrice ?? 0),
    }));
    const vIdx = product.variants.findIndex((v) => v.id === variantId);
    if (vIdx === -1) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Varian tidak ditemukan.'} as T};

    if (method === 'DELETE' && !isDiscount) {
      if (product.variants.length <= 1) {
        return {ok: false, status: 400, storageMode: 'server', data: {error: 'Minimal harus tersisa 1 varian pada setiap produk.'} as T};
      }
      product.variants.splice(vIdx, 1);
    } else if (isDiscount && method === 'POST') {
      const target = product.variants[vIdx];
      if (body.mode === 'RESTORE') {
        const restored = target.compareAtPrice && target.compareAtPrice > 0 ? target.compareAtPrice : target.price;
        product.variants[vIdx] = {
          ...target,
          price: restored,
          compareAtPrice: undefined,
          discountReason: undefined,
          discountNote: undefined,
        };
      } else {
        const basePrice = target.compareAtPrice && target.compareAtPrice > target.price ? target.compareAtPrice : target.price;
        const val = Number(body.discountValue || 0);
        const nextPrice =
          body.discountType === 'PERCENT'
            ? Math.max(100, Math.round(basePrice * (1 - Math.min(90, Math.max(0, val)) / 100)))
            : Math.max(100, Math.round(val));
        product.variants[vIdx] = {
          ...target,
          price: nextPrice,
          compareAtPrice: basePrice,
          discountReason: body.reason || undefined,
          discountNote: body.note ? clampStr(body.note, 200) : undefined,
        };
      }
      if (product.sellByWeight && vIdx === 0) {
        product.pricePerKg = product.variants[vIdx].price;
      }
    } else if (isDiscount) {
      product.variants[vIdx] = {
        ...product.variants[vIdx],
        price: Number(body.price ?? product.variants[vIdx].price),
        compareAtPrice: body.compareAtPrice ? Number(body.compareAtPrice) : undefined,
        discountReason: body.discountReason || undefined,
        discountNote: body.discountNote || undefined,
      };
    } else {
      product.variants[vIdx] = {
        ...product.variants[vIdx],
        ...body,
        id: variantId,
      };
      if (product.sellByWeight && body.price !== undefined) {
        product.pricePerKg = Number(body.price);
      }
    }
    syncProductAvailability(product);
    const {publicDoc, costDoc} = splitProductForFirestore(product);
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', productId), publicDoc);
    batch.set(doc(db, 'productCosts', productId), costDoc);
    await batch.commit();
    return {ok: true, status: 200, storageMode: 'server', data: {product} as T};
  }

  // --- STOCK ADJUST ---
  if (path === '/api/ops/stock' && method === 'POST') {
    if (!isManager && actor.role !== 'GUDANG') {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Khusus Gudang / Pimpinan.'} as T};
    }
    const {productId, variantId, note} = body;
    const rawType = String(body.type || 'MASUK').toUpperCase();
    const type: 'MASUK' | 'KELUAR' | 'OPNAME' | 'RETUR' | 'RUSAK' =
      ['MASUK', 'KELUAR', 'OPNAME', 'RETUR', 'RUSAK'].includes(rawType)
        ? (rawType as 'MASUK' | 'KELUAR' | 'OPNAME' | 'RETUR' | 'RUSAK')
        : 'MASUK';
    const snap = await getDoc(doc(db, 'products', String(productId)));
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Produk tidak ditemukan.'} as T};
    const product = mapDocTimestamps<Product>(snap.data());
    const costSnap = await getDoc(doc(db, 'productCosts', product.id)).catch(() => null);
    const existingCosts = (costSnap?.exists() ? costSnap.data().variantCosts : {}) as Record<string, number>;
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Varian tidak ditemukan.'} as T};

    const isWeighedStock = Boolean(product.sellByWeight || typeof variant.stockGrams === 'number');
    let delta = 0;
    if (body.quantity !== undefined && body.quantityDelta === undefined) {
      const rawQty = Number(body.quantity ?? 0);
      if (!Number.isFinite(rawQty)) {
        return {ok: false, status: 400, storageMode: 'server', data: {error: 'Jumlah stok tidak valid.'} as T};
      }
      const quantity = isWeighedStock ? Math.round(rawQty * 1000) / 1000 : Math.floor(rawQty);
      if (type === 'MASUK' || type === 'RETUR') {
        if (quantity <= 0) {
          return {ok: false, status: 400, storageMode: 'server', data: {error: 'Jumlah stok masuk harus lebih dari 0.'} as T};
        }
        delta = quantity;
        if (isWeighedStock) {
          setVariantStockGrams(variant, getVariantStockGrams(variant) + Math.round(quantity * 1000));
        } else {
          variant.stock = Math.max(0, variant.stock + quantity);
        }
      } else if (type === 'RUSAK' || type === 'KELUAR') {
        if (isWeighedStock) {
          const curGrams = getVariantStockGrams(variant);
          const dmgGrams = Math.round(quantity * 1000);
          if (dmgGrams <= 0 || dmgGrams > curGrams) {
            return {ok: false, status: 400, storageMode: 'server', data: {error: 'Jumlah barang keluar/rusak melebihi stok.'} as T};
          }
          setVariantStockGrams(variant, curGrams - dmgGrams);
        } else {
          if (quantity <= 0 || quantity > variant.stock) {
            return {ok: false, status: 400, storageMode: 'server', data: {error: 'Jumlah barang keluar/rusak melebihi stok.'} as T};
          }
          variant.stock = Math.max(0, variant.stock - quantity);
        }
        delta = -quantity;
      } else {
        // OPNAME sets exact target stock
        if (quantity < 0) {
          return {ok: false, status: 400, storageMode: 'server', data: {error: 'Hasil opname tidak boleh negatif.'} as T};
        }
        if (isWeighedStock) {
          const prevKg = Math.round((getVariantStockGrams(variant) / 1000) * 1000) / 1000;
          delta = Math.round((quantity - prevKg) * 1000) / 1000;
          setVariantStockGrams(variant, Math.round(quantity * 1000));
        } else {
          delta = quantity - variant.stock;
          variant.stock = quantity;
        }
      }
    } else {
      delta = Number(body.quantityDelta || 0);
      if (isWeighedStock) {
        const nextGrams = Math.max(0, getVariantStockGrams(variant) + Math.round(delta * 1000));
        setVariantStockGrams(variant, nextGrams);
      } else {
        variant.stock = Math.max(0, variant.stock + Math.round(delta));
      }
    }

    syncProductAvailability(product);
    const {publicDoc} = splitProductForFirestore(product);
    const moveId = safeId('stk');
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', product.id), publicDoc);
    batch.set(doc(db, 'stockMovements', moveId), {
      id: moveId,
      productId: product.id,
      productName: clampStr(product.name, 160),
      variantId: variant.id,
      variantLabel: clampStr(variant.label, 120),
      type,
      quantityDelta: delta,
      note: clampStr(note, 400),
      actorName: clampStr(actor.displayName || 'Petugas', 120),
      actorUid: actor.id,
      createdAt: serverTimestamp(),
    });
    if (type === 'MASUK' && body.recordExpense && delta > 0) {
      const unitCost = Number(body.unitCost ?? existingCosts[variant.id] ?? 0);
      const expenseAmount = Math.round(unitCost * delta);
      if (expenseAmount > 0 && canReadFinance) {
        const lId = safeId('ldg');
        batch.set(doc(db, 'ledger', lId), {
          id: lId,
          type: 'KELUAR',
          category: 'Kulakan Barang',
          description: clampStr(`Restok ${product.name} (${variant.label}) +${delta}`, 500),
          amount: expenseAmount,
          paymentMethod: clampStr(body.paymentMethod || 'TUNAI', 60),
          actorName: clampStr(actor.displayName || 'Petugas', 120),
          actorUid: actor.id,
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return {ok: true, status: 200, storageMode: 'server', data: {product} as T};
  }

  // --- STOCK CONVERT (Pecah Kemasan Grosir -> Eceran) ---
  if (path === '/api/ops/stock/convert' && method === 'POST') {
    if (!isManager && actor.role !== 'GUDANG') {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Khusus Gudang / Pimpinan.'} as T};
    }
    const {productId, sourceVariantId, targetVariantId, note} = body;
    const sourceQty = Math.max(0, Math.floor(Number(body.sourceQty || 0)));
    const targetPerSource = Math.max(0, Math.floor(Number(body.targetPerSource || 0)));
    if (sourceQty <= 0 || targetPerSource <= 0 || sourceVariantId === targetVariantId) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: 'Jumlah konversi atau pilihan varian tidak valid.'} as T};
    }
    const snap = await getDoc(doc(db, 'products', String(productId)));
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Produk tidak ditemukan.'} as T};
    const product = mapDocTimestamps<Product>(snap.data());
    const srcVar = product.variants.find((v) => v.id === sourceVariantId);
    const dstVar = product.variants.find((v) => v.id === targetVariantId);
    if (!srcVar || !dstVar) {
      return {ok: false, status: 404, storageMode: 'server', data: {error: 'Varian asal atau tujuan tidak ditemukan.'} as T};
    }
    if (srcVar.stock < sourceQty) {
      return {ok: false, status: 400, storageMode: 'server', data: {error: `Stok ${srcVar.label} tidak cukup (tersisa ${srcVar.stock}).`} as T};
    }
    const addedQty = sourceQty * targetPerSource;
    srcVar.stock -= sourceQty;
    dstVar.stock += addedQty;
    syncProductAvailability(product);
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', product.id), splitProductForFirestore(product).publicDoc);
    const moveOutId = safeId('stk');
    const moveInId = safeId('stk');
    const reason = clampStr(note || `Pecah ${sourceQty} ${srcVar.label} -> ${addedQty} ${dstVar.label}`, 400);
    batch.set(doc(db, 'stockMovements', moveOutId), {
      id: moveOutId,
      productId: product.id,
      productName: clampStr(product.name, 160),
      variantId: srcVar.id,
      variantLabel: clampStr(srcVar.label, 120),
      type: 'KELUAR',
      quantityDelta: -sourceQty,
      note: reason,
      actorName: clampStr(actor.displayName || 'Petugas', 120),
      actorUid: actor.id,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stockMovements', moveInId), {
      id: moveInId,
      productId: product.id,
      productName: clampStr(product.name, 160),
      variantId: dstVar.id,
      variantLabel: clampStr(dstVar.label, 120),
      type: 'MASUK',
      quantityDelta: addedQty,
      note: reason,
      actorName: clampStr(actor.displayName || 'Petugas', 120),
      actorUid: actor.id,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return {ok: true, status: 200, storageMode: 'server', data: {product} as T};
  }

  // --- POS ORDER ---
  if (path === '/api/ops/pos' && method === 'POST') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) return {ok: false, status: 400, storageMode: 'server', data: {error: 'Keranjang kasir kosong.'} as T};
    const [settings, allProducts] = await Promise.all([fetchPublicSettings(), fetchProductsWithCosts(canReadCosts)]);
    const batch = writeBatch(db);
    const orderItems: OrderItem[] = [];
    const touchedProducts = new Map<string, Product>();
    let subtotal = 0;

    for (const raw of rawItems.slice(0, 50)) {
      const prod = touchedProducts.get(raw.productId) || allProducts.find((p) => p.id === raw.productId);
      if (!prod) continue;
      const variant = prod.variants.find((v) => v.id === raw.variantId) || prod.variants[0];
      if (!variant) continue;
      const quantity = Math.max(1, Math.floor(Number(raw.quantity || 1)));
      let itemObj: OrderItem;
      if (raw.isWeighedItem && Number(raw.weightGrams) > 0 && prod.sellByWeight && prod.pricePerKg) {
        const calc = calculatePriceFromGrams({grossGrams: Number(raw.weightGrams), pricePerKg: prod.pricePerKg, settings: DEFAULT_SCALE_SETTINGS});
        const unitPrice = calc.ok ? calc.finalSubtotal : variant.price;
        itemObj = {
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: formatGramsSummary(Number(raw.weightGrams)).compactWeightLabel,
          unitPrice,
          costPrice: variant.costPrice ?? 0,
          quantity,
          isWeighedItem: true,
          weightGrams: Number(raw.weightGrams),
          weightDisplay: formatGramsSummary(Number(raw.weightGrams)).compactWeightLabel,
          pricePerKg: prod.pricePerKg,
        };
      } else {
        itemObj = {
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantLabel: variant.label,
          unitPrice: variant.price,
          costPrice: variant.costPrice ?? 0,
          quantity,
        };
      }
      subtotal += itemObj.unitPrice * quantity;
      orderItems.push(itemObj);
      applyStockDelta(variant, itemObj, -1);
      syncProductAvailability(prod);
      touchedProducts.set(prod.id, prod);
    }

    const discountAmount = Math.max(0, Number(body.discountAmount || 0));
    const total = Math.max(0, subtotal - discountAmount);
    const paymentMethod = (['TUNAI', 'QRIS', 'TRANSFER', 'EWALLET', 'KASBON'].includes(body.paymentMethod) ? body.paymentMethod : 'TUNAI') as PaymentMethod;
    const orderId = safeId('pos');
    const orderNumber = generateOrderNumber();
    const phone = normalizePhoneDigits(String(body.phone || '000000')) || '000000';
    const trackId = buildTrackId(orderNumber, phone);
    const nowIso = new Date().toISOString();
    const orderObj: Order & {trackId: string; stockDeducted: boolean} = {
      id: orderId,
      orderNumber,
      trackId,
      source: 'POS',
      customerName: clampStr(body.customerName || 'Pembeli Toko', 120),
      phone,
      deliveryMethod: 'instore',
      addressNote: 'Belanja langsung di Toko Dimas Jaya',
      notes: clampStr(body.notes, 500),
      paymentMethod,
      paymentStatus: paymentMethod === 'KASBON' ? 'KASBON' : 'LUNAS',
      discountAmount,
      status: 'SELESAI',
      items: orderItems,
      subtotal,
      deliveryFee: 0,
      total,
      cashPaid: Number(body.cashPaid || total),
      changeDue: Math.max(0, Number(body.cashPaid || total) - total),
      stockDeducted: true,
      handledBy: actor.displayName,
      courierName: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    for (const prod of touchedProducts.values()) {
      const {publicDoc} = splitProductForFirestore(prod);
      batch.set(doc(db, 'products', prod.id), publicDoc);
    }
    batch.set(
      doc(db, 'orders', orderId),
      stripUndefined({
        ...orderObj,
        items: orderItems.map(({costPrice: _c, ...rest}) => stripUndefined(rest)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.set(doc(db, 'orderTracks', trackId), buildOrderTrackProjection(orderObj, orderId, true));
    if (paymentMethod === 'KASBON') {
      const kId = `ksb_${orderId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100)}`;
      batch.set(doc(db, 'kasbon', kId), {
        id: kId,
        customerName: orderObj.customerName,
        phone: orderObj.phone,
        address: clampStr(body.addressNote, 300),
        amountDue: total,
        totalPaid: 0,
        note: `Kasbon POS #${orderNumber}`,
        updatedAt: serverTimestamp(),
      });
    } else if (total > 0) {
      const lId = deterministicLedgerId('ord', orderId);
      batch.set(doc(db, 'ledger', lId), {
        id: lId,
        type: 'MASUK',
        category:
          paymentMethod === 'TRANSFER'
            ? 'Penjualan Transfer Bank'
            : paymentMethod === 'EWALLET'
              ? 'Penjualan E-Wallet'
              : paymentMethod === 'QRIS'
                ? 'Penjualan QRIS'
                : 'Penjualan Toko',
        description: clampStr(`Transaksi Kasir #${orderNumber} (${orderObj.customerName})`, 500),
        amount: total,
        paymentMethod,
        actorName: clampStr(actor.displayName || 'Kasir', 120),
        actorUid: actor.id,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    const waNotif = appendWhatsappNotificationObj(settings, orderObj, 'POS_STRUK', actor.displayName);
    return {ok: true, status: 201, storageMode: 'server', data: {order: orderObj, waReceiptLink: waNotif.waLink} as T};
  }

  // --- ORDER STATUS / PAYMENT / TRACKING / COURIER ---
  const orderActionMatch = path.match(
    /^\/api\/ops\/orders\/([^/]+)\/(status|confirm-payment|qris-confirm|tracking|assign-courier|delivery-fee|whatsapp)$/
  );
  if (orderActionMatch) {
    const [, orderId, action] = orderActionMatch;
    const ordRef = doc(db, 'orders', decodeURIComponent(orderId));
    const snap = await getDoc(ordRef);
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Pesanan tidak ditemukan.'} as T};
    const order = mapDocTimestamps<Order & {trackId?: string; stockDeducted?: boolean}>(snap.data());
    const trackId = order.trackId || buildTrackId(order.orderNumber, order.phone);
    const trackRef = doc(db, 'orderTracks', trackId);
    const isNonCash = (pm: string) => ['QRIS', 'TRANSFER', 'EWALLET'].includes(pm);
    const hasExistingOrderLedger = async (ordId: string): Promise<boolean> => {
      try {
        const lSnap = await getDoc(doc(db, 'ledger', deterministicLedgerId('ord', ordId)));
        return lSnap.exists();
      } catch {
        return false;
      }
    };
    const settings = await fetchPublicSettings();
    const batch = writeBatch(db);

    if (action === 'status' && method === 'PATCH') {
      const nextStatus = String(body.status || '').toUpperCase() as OrderStatus;
      const wasPaidBefore = order.paymentStatus === 'LUNAS';
      const nowIso = new Date().toISOString();
      const canModifyStockAndHandledBy = isManager || actor.role === 'KASIR' || actor.role === 'GUDANG';
      order.status = nextStatus;
      const updates: Record<string, unknown> = {status: nextStatus, updatedAt: serverTimestamp()};
      if (canModifyStockAndHandledBy) {
        updates.handledBy = actor.displayName;
      } else if (actor.role === 'KURIR') {
        updates.courierName = order.courierName || actor.displayName;
      }
      // Deduct stock when moving out of MENUNGGU for the first time (never by KURIR due to rules)
      if (canModifyStockAndHandledBy && !order.stockDeducted && ['DISIAPKAN', 'DIANTAR', 'SELESAI'].includes(nextStatus)) {
        const prods = await fetchPublicProducts();
        const touched = new Map<string, Product>();
        for (const item of order.items) {
          const p = touched.get(item.productId) || prods.find((x) => x.id === item.productId);
          const v = p?.variants.find((x) => x.id === item.variantId);
          if (p && v) {
            applyStockDelta(v, item, -1);
            syncProductAvailability(p);
            touched.set(p.id, p);
          }
        }
        for (const p of touched.values()) {
          batch.set(doc(db, 'products', p.id), splitProductForFirestore(p).publicDoc);
        }
        updates.stockDeducted = true;
        order.stockDeducted = true;
      }
      // Restore stock if cancelling a deducted order
      if (canModifyStockAndHandledBy && order.stockDeducted && nextStatus === 'DIBATALKAN') {
        const prods = await fetchPublicProducts();
        const touched = new Map<string, Product>();
        for (const item of order.items) {
          const p = touched.get(item.productId) || prods.find((x) => x.id === item.productId);
          const v = p?.variants.find((x) => x.id === item.variantId);
          if (p && v) {
            applyStockDelta(v, item, 1);
            syncProductAvailability(p);
            touched.set(p.id, p);
          }
        }
        for (const p of touched.values()) {
          batch.set(doc(db, 'products', p.id), splitProductForFirestore(p).publicDoc);
        }
        updates.stockDeducted = false;
        order.stockDeducted = false;
      }
      if (nextStatus === 'DIBATALKAN') {
        if (order.qris && order.qris.gatewayStatus === 'PENDING') {
          order.qris = {...order.qris, gatewayStatus: 'EXPIRED'};
          updates.qris = order.qris;
        }
        if (wasPaidBefore) {
          const isUnsettledCashCod =
            order.deliveryMethod === 'cod' &&
            !isNonCash(order.paymentMethod) &&
            order.paymentMethod !== 'KASBON' &&
            !order.codSettledAt;
          order.paymentStatus = 'BELUM_BAYAR';
          updates.paymentStatus = 'BELUM_BAYAR';
          if (isUnsettledCashCod) {
            order.codCollectedAt = undefined;
            updates.codCollectedAt = null;
          }
        }
      }
      if (nextStatus === 'SELESAI') {
        order.paymentStatus = 'LUNAS';
        updates.paymentStatus = 'LUNAS';
        if (order.qris && order.qris.gatewayStatus === 'PENDING') {
          order.qris = {...order.qris, gatewayStatus: 'PAID', paidAt: nowIso};
          updates.qris = order.qris;
        }
        const isCashCodDelivery =
          order.deliveryMethod === 'cod' &&
          !isNonCash(order.paymentMethod) &&
          order.paymentMethod !== 'KASBON';
        if (isCashCodDelivery) {
          // Cash stays in courier's hand until settled via POST /api/ops/courier/settle-cod
          const collectedAt = order.codCollectedAt || nowIso;
          order.codCollectedAt = collectedAt;
          updates.codCollectedAt = collectedAt;
        } else if (!wasPaidBefore && order.paymentMethod !== 'KASBON' && Number(order.total || 0) > 0) {
          // Pickup cash paid directly at warung OR non-cash not yet confirmed -> log to ledger once
          const alreadyLogged = await hasExistingOrderLedger(order.id);
          if (!alreadyLogged) {
            const lId = deterministicLedgerId('ord', order.id);
            batch.set(doc(db, 'ledger', lId), {
              id: lId,
              type: 'MASUK',
              category:
                order.paymentMethod === 'TRANSFER'
                  ? 'Penjualan Transfer Bank'
                  : order.paymentMethod === 'EWALLET'
                    ? 'Penjualan E-Wallet'
                    : order.paymentMethod === 'QRIS'
                      ? 'Penjualan QRIS'
                      : 'Penjualan Toko',
              description: clampStr(`Pesanan #${order.orderNumber} (${order.customerName})`, 500),
              amount: Number(order.total),
              paymentMethod: order.paymentMethod === 'COD' ? 'TUNAI' : order.paymentMethod,
              actorName: clampStr(actor.displayName || 'Petugas', 120),
              actorUid: actor.id,
              createdAt: serverTimestamp(),
            });
          }
        }
      }
      batch.update(ordRef, updates);
      const trackSnap = await getDoc(trackRef);
      if (trackSnap.exists()) {
        batch.update(
          trackRef,
          stripUndefined({
            status: order.status,
            paymentStatus: order.paymentStatus,
            updatedAt: serverTimestamp(),
          })
        );
      }
      await batch.commit();
      return {ok: true, status: 200, storageMode: 'server', data: {order} as T};
    }

    if ((action === 'confirm-payment' || action === 'qris-confirm') && (method === 'PATCH' || method === 'POST')) {
      if (!canReadFinance) {
        return {ok: false, status: 403, storageMode: 'server', data: {error: 'Akses ditolak.'} as T};
      }
      if (!isNonCash(order.paymentMethod)) {
        return {
          ok: false,
          status: 400,
          storageMode: 'server',
          data: {error: 'Konfirmasi ini untuk pesanan non-tunai (QRIS / Transfer / E-Wallet). Untuk COD tunai gunakan Setoran Tunai Kurir (COD).'} as T,
        };
      }
      if (order.status === 'DIBATALKAN') {
        return {
          ok: false,
          status: 409,
          storageMode: 'server',
          data: {error: 'Pesanan sudah dibatalkan dan tidak dapat dikonfirmasi lunas.'} as T,
        };
      }
      const nowIso = new Date().toISOString();
      const orderUpdates: Record<string, unknown> = {paymentStatus: 'LUNAS', updatedAt: serverTimestamp()};
      if (order.qris) {
        order.qris = {...order.qris, gatewayStatus: 'PAID', paidAt: nowIso};
        orderUpdates.qris = order.qris;
      }
      order.paymentStatus = 'LUNAS';
      batch.update(ordRef, orderUpdates);
      const trackSnap = await getDoc(trackRef);
      if (trackSnap.exists()) {
        batch.update(trackRef, {
          paymentStatus: 'LUNAS',
          updatedAt: serverTimestamp(),
        });
      }
      const alreadyLogged = await hasExistingOrderLedger(order.id);
      if (!alreadyLogged && Number(order.total || 0) > 0) {
        const lId = deterministicLedgerId('ord', order.id);
        const catLabel =
          order.paymentMethod === 'TRANSFER'
            ? 'Penjualan Transfer Bank'
            : order.paymentMethod === 'EWALLET'
              ? 'Penjualan E-Wallet'
              : 'Penjualan QRIS';
        batch.set(doc(db, 'ledger', lId), {
          id: lId,
          type: 'MASUK',
          category: catLabel,
          description: clampStr(`Verifikasi ${order.paymentMethod} #${order.orderNumber} (${order.customerName})`, 500),
          amount: Number(order.total),
          paymentMethod: order.paymentMethod,
          actorName: clampStr(actor.displayName || 'Petugas', 120),
          actorUid: actor.id,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await recordAuditLog(
        actor,
        'KONFIRMASI_PEMBAYARAN',
        order.orderNumber,
        `Verifikasi ${order.paymentMethod} Lunas Rp ${Number(order.total || 0).toLocaleString('id-ID')}`
      );
      return {ok: true, status: 200, storageMode: 'server', data: {order} as T};
    }

    if (action === 'tracking' && method === 'PATCH') {
      const checkpoint = (body.checkpoint || 'MENUJU_LOKASI') as DeliveryCheckpoint;
      order.tracking = {
        checkpoint,
        locationNote: clampStr(body.locationNote || '', 300),
        progressPercent: Math.max(0, Math.min(100, Number(body.progressPercent ?? 60))),
        etaMinutes: body.etaMinutes ? Number(body.etaMinutes) : undefined,
        courierCoords: parseGeoPoint(body.courierCoords) ?? order.tracking?.courierCoords ?? null,
        updatedAt: new Date().toISOString(),
      };
      if (body.courierName) order.courierName = clampStr(body.courierName, 120);
      batch.update(ordRef, stripUndefined({tracking: order.tracking, courierName: order.courierName, updatedAt: serverTimestamp()}));
      const trackSnap = await getDoc(trackRef);
      if (trackSnap.exists()) {
        batch.update(
          trackRef,
          stripUndefined({tracking: order.tracking, courierName: order.courierName, updatedAt: serverTimestamp()})
        );
      }
      await batch.commit();
      return {ok: true, status: 200, storageMode: 'server', data: {order} as T};
    }

    if (action === 'assign-courier' && method === 'PATCH') {
      order.assignedCourierId = clampStr(body.courierId, 128);
      order.assignedCourierName = clampStr(body.courierName, 120);
      order.courierName = order.assignedCourierName;
      batch.update(ordRef, {
        assignedCourierId: order.assignedCourierId,
        assignedCourierName: order.assignedCourierName,
        courierName: order.courierName,
        updatedAt: serverTimestamp(),
      });
      const trackSnap = await getDoc(trackRef);
      if (trackSnap.exists()) {
        batch.update(trackRef, {
          courierName: order.courierName,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return {ok: true, status: 200, storageMode: 'server', data: {order} as T};
    }

    if (action === 'delivery-fee' && method === 'PATCH') {
      const fee = Math.max(0, Number(body.deliveryFee || 0));
      order.deliveryFee = fee;
      order.total = Math.max(0, order.subtotal - (order.discountAmount || 0) + fee);
      batch.update(ordRef, {deliveryFee: fee, total: order.total, updatedAt: serverTimestamp()});
      const trackSnap = await getDoc(trackRef);
      if (trackSnap.exists()) {
        batch.update(trackRef, {
          deliveryFee: fee,
          total: order.total,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return {ok: true, status: 200, storageMode: 'server', data: {order} as T};
    }

    if (action === 'whatsapp' && method === 'POST') {
      const notif = appendWhatsappNotificationObj(settings, order, body.trigger || 'DIANTAR', actor.displayName);
      const list = [notif, ...(order.whatsappNotifications || [])].slice(0, 20);
      await updateDoc(ordRef, {whatsappNotifications: list, updatedAt: serverTimestamp()});
      return {ok: true, status: 200, storageMode: 'server', data: {notification: notif, waLink: notif.waLink} as T};
    }
  }

  // --- SETTLE COURIER COD CASH INTO STORE LEDGER ---
  if (path === '/api/ops/courier/settle-cod' && method === 'POST') {
    if (!canReadFinance) {
      return {
        ok: false,
        status: 403,
        storageMode: 'server',
        data: {error: 'Khusus Kasir / Keuangan / Pimpinan.'} as T,
      };
    }
    const requestedIds: string[] = Array.isArray(body.orderIds)
      ? Array.from(new Set<string>(body.orderIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)))
      : body.orderId
        ? [String(body.orderId).trim()]
        : [];

    // O(k) targeted fetch when orderIds are passed; bounded query otherwise (never full-scan 3 yrs of orders!)
    const candidateOrders: Array<Order & {trackId?: string}> = [];
    if (requestedIds.length > 0) {
      const snaps = await Promise.all(requestedIds.map((id) => getDoc(doc(db, 'orders', id))));
      for (const s of snaps) {
        if (s.exists()) {
          candidateOrders.push(mapDocTimestamps<Order & {trackId?: string}>(s.data()));
        }
      }
    } else {
      const ordersSnap = await getDocs(
        query(collection(db, 'orders'), where('status', '==', 'SELESAI'), limit(250))
      );
      for (const d of ordersSnap.docs) {
        candidateOrders.push(mapDocTimestamps<Order & {trackId?: string}>(d.data()));
      }
    }

    const targets = candidateOrders.filter(
      (o) =>
        o.deliveryMethod === 'cod' &&
        o.status === 'SELESAI' &&
        (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') &&
        !o.codSettledAt
    );

    if (targets.length === 0) {
      return {
        ok: false,
        status: 404,
        storageMode: 'server',
        data: {error: 'Tidak ada setoran tunai COD kurir yang menunggu diterima kasir/keuangan.'} as T,
      };
    }

    const nowIso = new Date().toISOString();
    const note = clampStr(body.note, 200);
    const settledBy = clampStr(actor.displayName || 'Petugas', 120);
    let settledTotal = 0;

    // Chunk at 120 orders per batch (<= 360 ops, safely below Firestore 500-op hard limit)
    const CHUNK_SIZE = 120;
    for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
      const chunk = targets.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const ord of chunk) {
        const amount = Number(ord.total || 0);
        ord.paymentStatus = 'LUNAS';
        ord.codSettledAt = nowIso;
        ord.codSettledBy = settledBy;
        ord.updatedAt = nowIso;
        settledTotal += amount;

        batch.update(doc(db, 'orders', ord.id), {
          paymentStatus: 'LUNAS',
          codSettledAt: nowIso,
          codSettledBy: settledBy,
          updatedAt: serverTimestamp(),
        });

        const trackId = ord.trackId || buildTrackId(ord.orderNumber, ord.phone);
        const trackRef = doc(db, 'orderTracks', trackId);
        const lId = deterministicLedgerId('ord', ord.id);
        const [trackSnap, existingLedgerSnap] = await Promise.all([
          getDoc(trackRef),
          amount > 0 ? getDoc(doc(db, 'ledger', lId)) : Promise.resolve(null),
        ]);
        if (trackSnap.exists()) {
          batch.update(trackRef, {
            paymentStatus: 'LUNAS',
            updatedAt: serverTimestamp(),
          });
        }
        if (amount > 0 && existingLedgerSnap && !existingLedgerSnap.exists()) {
          const courierLabel = ord.assignedCourierName || ord.courierName || 'Kurir Toko';
          batch.set(doc(db, 'ledger', lId), {
            id: lId,
            type: 'MASUK',
            category: 'Setoran Tunai COD',
            description: clampStr(
              `Setoran COD #${ord.orderNumber} (${courierLabel} -> ${settledBy})${note ? ` · ${note}` : ''}`,
              500
            ),
            amount,
            paymentMethod: 'TUNAI',
            actorName: settledBy,
            actorUid: actor.id,
            createdAt: serverTimestamp(),
          });
        }
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'courier/settle-cod');
      }
    }

    await recordAuditLog(
      actor,
      'SETOR_TUNAI_COD',
      clampStr(targets.map((o) => o.orderNumber).join(', '), 160),
      `Terima setoran tunai COD ${targets.length} pesanan sebesar Rp ${settledTotal.toLocaleString('id-ID')}`
    );

    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        settledCount: targets.length,
        totalAmount: settledTotal,
        settledTotal,
        orders: targets,
      } as T,
    };
  }

  // --- LEDGER ---
  if (path === '/api/ops/ledger' && method === 'POST') {
    const id = safeId('ldg');
    const entry = {
      id,
      type: body.type === 'KELUAR' ? 'KELUAR' : 'MASUK',
      category: clampStr(body.category || 'Operasional', 120),
      description: clampStr(body.description || '-', 500),
      amount: Math.max(1, Number(body.amount || 0)),
      paymentMethod: clampStr(body.paymentMethod || 'TUNAI', 60),
      actorName: actor.displayName,
      actorUid: actor.id,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'ledger', id), entry);
    return {ok: true, status: 201, storageMode: 'server', data: {entry: {...entry, createdAt: new Date().toISOString()}} as T};
  }

  const ledgerDelMatch = path.match(/^\/api\/ops\/ledger\/([^/]+)$/);
  if (ledgerDelMatch && method === 'DELETE') {
    if (!isManager) return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik/Direktur.'} as T};
    await deleteDoc(doc(db, 'ledger', decodeURIComponent(ledgerDelMatch[1])));
    return {ok: true, status: 200, storageMode: 'server', data: {deleted: true} as T};
  }

  // --- KASBON ---
  if (path === '/api/ops/kasbon' && method === 'POST') {
    const id = safeId('ksb');
    const rec = stripUndefined({
      id,
      customerName: clampStr(body.customerName, 120),
      phone: clampStr(body.phone, 32),
      address: clampStr(body.address, 300),
      amountDue: Math.max(0, Number(body.amountDue || 0)),
      totalPaid: 0,
      creditLimit: body.creditLimit ? Number(body.creditLimit) : undefined,
      dueDate: body.dueDate ? clampStr(body.dueDate, 40) : undefined,
      note: clampStr(body.note, 400),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'kasbon', id), rec);
    return {ok: true, status: 201, storageMode: 'server', data: {record: {...rec, updatedAt: new Date().toISOString()}} as T};
  }

  const kasbonPayMatch = path.match(/^\/api\/ops\/kasbon\/([^/]+)\/(pay|limit)$/);
  if (kasbonPayMatch && (method === 'POST' || method === 'PATCH')) {
    const [, kId, action] = kasbonPayMatch;
    const ref = doc(db, 'kasbon', decodeURIComponent(kId));
    const snap = await getDoc(ref);
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Data kasbon tidak ditemukan.'} as T};
    const rec = snap.data() as KasbonRecord;
    if (action === 'pay') {
      const payAmount = Math.max(0, Number(body.amount || 0));
      if (payAmount <= 0) {
        return {ok: false, status: 400, storageMode: 'server', data: {error: 'Nominal pembayaran harus lebih dari Rp 0.'} as T};
      }
      const batch = writeBatch(db);
      batch.update(ref, {totalPaid: Number(rec.totalPaid || 0) + payAmount, updatedAt: serverTimestamp()});
      const lId = safeId('ldg');
      batch.set(doc(db, 'ledger', lId), {
        id: lId,
        type: 'MASUK',
        category: 'Pelunasan Kasbon',
        description: clampStr(`Cicilan kasbon ${rec.customerName}`, 500),
        amount: payAmount,
        paymentMethod: clampStr(body.paymentMethod || 'TUNAI', 60),
        actorName: clampStr(actor.displayName || 'Petugas', 120),
        actorUid: actor.id,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(ref, {creditLimit: Math.max(0, Number(body.creditLimit || 0)), updatedAt: serverTimestamp()});
    }
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  // --- SUPPLIER DELIVERIES ---
  if (path === '/api/ops/supplier/deliveries' && method === 'POST') {
    const id = safeId('sup');
    const rec = stripUndefined({
      id,
      batchCode: clampStr(body.batchCode || id.toUpperCase(), 80),
      supplierId: actor.id,
      supplierName: clampStr(body.supplierName || actor.displayName, 160),
      productId: clampStr(body.productId, 128),
      productName: clampStr(body.productName, 160),
      variantId: clampStr(body.variantId, 128),
      variantLabel: clampStr(body.variantLabel, 120),
      quantity: Math.max(1, Number(body.quantity || 1)),
      unitCost: Math.max(0, Number(body.unitCost || 0)),
      note: clampStr(body.note, 400),
      status: 'MENUNGGU_TERIMA',
      paymentStatus: ['TUNAI', 'TEMPO', 'LUNAS'].includes(body.paymentStatus) ? body.paymentStatus : 'TEMPO',
      dueDate: body.dueDate ? clampStr(body.dueDate, 40) : undefined,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'supplierDeliveries', id), rec);
    return {ok: true, status: 201, storageMode: 'server', data: {delivery: {...rec, createdAt: new Date().toISOString()}} as T};
  }

  const supActionMatch = path.match(/^\/api\/ops\/supplier\/deliveries\/([^/]+)\/(receive|pay)$/);
  if (supActionMatch && (method === 'PATCH' || method === 'POST')) {
    const [, dId, action] = supActionMatch;
    const ref = doc(db, 'supplierDeliveries', decodeURIComponent(dId));
    const snap = await getDoc(ref);
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Surat jalan tidak ditemukan.'} as T};
    const del = snap.data() as SupplierDelivery;
    if (action === 'receive') {
      if (!isManager && actor.role !== 'GUDANG') {
        return {ok: false, status: 403, storageMode: 'server', data: {error: 'Khusus Gudang / Pimpinan.'} as T};
      }
      if (del.status === 'DITERIMA') {
        return {ok: false, status: 409, storageMode: 'server', data: {error: 'Kiriman ini sudah diterima sebelumnya.'} as T};
      }
      const prodSnap = await getDoc(doc(db, 'products', del.productId));
      const batch = writeBatch(db);
      if (prodSnap.exists()) {
        const prod = mapDocTimestamps<Product>(prodSnap.data());
        const v = prod.variants.find((x) => x.id === del.variantId);
        if (v) {
          if (prod.sellByWeight) setVariantStockGrams(v, getVariantStockGrams(v) + Math.round(del.quantity * 1000));
          else v.stock += Math.round(del.quantity);
          syncProductAvailability(prod);
          batch.set(doc(db, 'products', prod.id), splitProductForFirestore(prod).publicDoc);
          const moveId = safeId('stk');
          batch.set(doc(db, 'stockMovements', moveId), {
            id: moveId,
            productId: prod.id,
            productName: clampStr(prod.name, 160),
            variantId: v.id,
            variantLabel: clampStr(v.label, 120),
            type: 'MASUK',
            quantityDelta: Number(del.quantity),
            note: clampStr(`Terima suplai ${del.supplierName} (${del.batchCode || del.id})`, 400),
            actorName: clampStr(actor.displayName || 'Gudang', 120),
            actorUid: actor.id,
            createdAt: serverTimestamp(),
          });
        }
      }
      const receiveUpdates: Record<string, unknown> = {
        status: 'DITERIMA',
        receivedBy: clampStr(actor.displayName || 'Gudang', 120),
        receivedAt: new Date().toISOString(),
      };
      const totalCost = Math.round(Number(del.unitCost || 0) * Number(del.quantity || 0));
      if (body.recordExpense && totalCost > 0 && canReadFinance) {
        receiveUpdates.paymentStatus = 'LUNAS';
        const lId = safeId('ldg');
        batch.set(doc(db, 'ledger', lId), {
          id: lId,
          type: 'KELUAR',
          category: 'Kulakan Pemasok',
          description: clampStr(`Kulakan ${del.supplierName} - ${del.productName} (${del.quantity})`, 500),
          amount: totalCost,
          paymentMethod: clampStr(body.paymentMethod || 'TUNAI', 60),
          actorName: clampStr(actor.displayName || 'Petugas', 120),
          actorUid: actor.id,
          createdAt: serverTimestamp(),
        });
      }
      batch.update(ref, receiveUpdates);
      await batch.commit();
    } else {
      if (!isManager && actor.role !== 'KEUANGAN') {
        return {ok: false, status: 403, storageMode: 'server', data: {error: 'Khusus Keuangan / Pimpinan.'} as T};
      }
      if (del.paymentStatus === 'LUNAS') {
        return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
      }
      const totalCost = Math.round(Number(del.unitCost || 0) * Number(del.quantity || 0));
      const batch = writeBatch(db);
      batch.update(ref, {paymentStatus: 'LUNAS'});
      if (totalCost > 0) {
        const lId = deterministicLedgerId('sup', del.id);
        const existingSupLdg = await getDoc(doc(db, 'ledger', lId));
        if (!existingSupLdg.exists()) {
          batch.set(doc(db, 'ledger', lId), {
            id: lId,
            type: 'KELUAR',
            category: 'Bayar Hutang Pemasok',
            description: clampStr(`Pelunasan suplai ${del.supplierName} - ${del.productName} (${del.batchCode || del.id})`, 500),
            amount: totalCost,
            paymentMethod: clampStr(body.paymentMethod || 'TRANSFER', 60),
            actorName: clampStr(actor.displayName || 'Keuangan', 120),
            actorUid: actor.id,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  const supItemMatch = path.match(/^\/api\/ops\/supplier\/deliveries\/([^/]+)$/);
  if (supItemMatch && (method === 'PATCH' || method === 'DELETE')) {
    const ref = doc(db, 'supplierDeliveries', decodeURIComponent(supItemMatch[1]));
    if (method === 'DELETE') {
      if (!isManager) {
        return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik/Direktur yang dapat membatalkan surat jalan.'} as T};
      }
      await deleteDoc(ref);
      return {ok: true, status: 200, storageMode: 'server', data: {deleted: true} as T};
    }
    const updates = stripUndefined({
      quantity: body.quantity !== undefined ? Math.max(1, Number(body.quantity)) : undefined,
      unitCost: body.unitCost !== undefined ? Math.max(0, Number(body.unitCost)) : undefined,
      paymentStatus: ['TUNAI', 'TEMPO', 'LUNAS'].includes(body.paymentStatus) ? body.paymentStatus : undefined,
      dueDate: body.dueDate !== undefined ? clampStr(body.dueDate, 40) : undefined,
      note: body.note !== undefined ? clampStr(body.note, 400) : undefined,
    });
    await updateDoc(ref, updates);
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  // --- CLOUD BACKUP EXPORT (OWNER/DIRECTOR) ---
  if (path === '/api/ops/backup' && method === 'GET') {
    if (!isManager) {
      return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik / Direktur.'} as T};
    }
    const [settings, products, ordersSnap, ledgerSnap, kasbonSnap, stockSnap, supSnap, cmpSnap, shiftsSnap, staffSnap, custSnap] =
      await Promise.all([
        fetchMergedSettingsForStaff(),
        fetchProductsWithCosts(true),
        getDocs(collection(db, 'orders')),
        getDocs(collection(db, 'ledger')),
        getDocs(collection(db, 'kasbon')),
        getDocs(collection(db, 'stockMovements')),
        getDocs(collection(db, 'supplierDeliveries')),
        getDocs(collection(db, 'complaints')),
        getDocs(collection(db, 'shifts')),
        getDocs(collection(db, 'staff')),
        getDocs(collection(db, 'customers')),
      ]);
    const payload = {
      settings,
      products,
      orders: ordersSnap.docs.map((d) => mapDocTimestamps(d.data())),
      ledger: ledgerSnap.docs.map((d) => mapDocTimestamps(d.data())),
      kasbon: kasbonSnap.docs.map((d) => mapDocTimestamps(d.data())),
      stockMovements: stockSnap.docs.map((d) => mapDocTimestamps(d.data())),
      supplierDeliveries: supSnap.docs.map((d) => mapDocTimestamps(d.data())),
      complaints: cmpSnap.docs.map((d) => mapDocTimestamps(d.data())),
      shifts: shiftsSnap.docs.map((d) => mapDocTimestamps(d.data())),
      staff: staffSnap.docs.map((d) => mapDocTimestamps(d.data())),
      customers: custSnap.docs.map((d) => mapDocTimestamps(d.data())),
    };
    return {
      ok: true,
      status: 200,
      storageMode: 'server',
      data: {
        backupFormat: 'toko-dimas-jaya-firebase-v1',
        exportedAt: new Date().toISOString(),
        counts: {
          products: payload.products.length,
          orders: payload.orders.length,
          ledger: payload.ledger.length,
          kasbon: payload.kasbon.length,
          customers: payload.customers.length,
          supplierDeliveries: payload.supplierDeliveries.length,
        },
        data: payload,
      } as T,
    };
  }

  // --- COMPLAINTS ---
  const cmpMatch = path.match(/^\/api\/ops\/complaints\/([^/]+)$/);
  if (cmpMatch && method === 'PATCH') {
    await updateDoc(doc(db, 'complaints', decodeURIComponent(cmpMatch[1])), stripUndefined({
      status: body.status,
      staffResponse: clampStr(body.staffResponse, 1000),
      refundAmount: Number(body.refundAmount || 0),
      handledBy: actor.displayName,
      updatedAt: serverTimestamp(),
    }));
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  // --- SHIFTS ---
  if (path === '/api/ops/shifts/open' && method === 'POST') {
    const id = safeId('shf');
    const shift = {
      id,
      cashierId: actor.id,
      cashierName: actor.displayName,
      openedAt: new Date().toISOString(),
      openingCash: Math.max(0, Number(body.openingCash || 0)),
      expectedCash: Math.max(0, Number(body.openingCash || 0)),
      note: clampStr(body.note, 400),
      status: 'TERBUKA',
    };
    await setDoc(doc(db, 'shifts', id), shift);
    return {ok: true, status: 201, storageMode: 'server', data: {shift} as T};
  }

  if (path === '/api/ops/shifts/close' && method === 'POST') {
    const shiftId = String(body.shiftId || '');
    const ref = doc(db, 'shifts', shiftId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return {ok: false, status: 404, storageMode: 'server', data: {error: 'Shift tidak ditemukan.'} as T};
    const counted = Number(body.countedCash || 0);
    const expected = Number(snap.data().expectedCash || 0);
    await updateDoc(ref, {
      status: 'DITUTUP',
      closedAt: new Date().toISOString(),
      countedCash: counted,
      discrepancy: counted - expected,
      note: clampStr(body.note, 400),
    });
    return {ok: true, status: 200, storageMode: 'server', data: {closed: true} as T};
  }

  // --- APPROVALS ---
  if (path === '/api/ops/approvals' && method === 'POST') {
    const id = safeId('apr');
    const reqDoc = {
      id,
      actionType: body.actionType || 'BATAL_ORDER',
      targetId: clampStr(body.targetId, 128),
      targetLabel: clampStr(body.targetLabel, 200),
      reason: clampStr(body.reason, 500),
      status: 'MENUNGGU',
      requestedById: actor.id,
      requestedByName: actor.displayName,
      requestedByRole: actor.role,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'approvalRequests', id), reqDoc);
    return {ok: true, status: 201, storageMode: 'server', data: {approval: {...reqDoc, createdAt: new Date().toISOString()}} as T};
  }

  const aprMatch = path.match(/^\/api\/ops\/approvals\/([^/]+)$/);
  if (aprMatch && method === 'PATCH') {
    if (!isManager) return {ok: false, status: 403, storageMode: 'server', data: {error: 'Hanya Pemilik/Direktur.'} as T};
    await updateDoc(doc(db, 'approvalRequests', decodeURIComponent(aprMatch[1])), {
      status: body.status === 'DISETUJUI' ? 'DISETUJUI' : 'DITOLAK',
      reviewedByName: actor.displayName,
      reviewNote: clampStr(body.reviewNote, 400),
      reviewedAt: new Date().toISOString(),
    });
    return {ok: true, status: 200, storageMode: 'server', data: {updated: true} as T};
  }

  return {
    ok: false,
    status: 404,
    storageMode: 'server',
    data: {error: `Fitur (${method} ${path}) belum tersedia pada mode Firebase Cloud.`} as T,
  };
}
