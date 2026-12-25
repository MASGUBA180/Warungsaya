export type DivisionRole =
  | 'PEMILIK'
  | 'DIREKTUR'
  | 'KASIR'
  | 'GUDANG'
  | 'PEMASOK'
  | 'KURIR'
  | 'KEUANGAN';

export type StoreSection = 'beranda' | 'katalog' | 'lokasi';

export type ProductCategory =
  | 'Semua'
  | 'Sembako'
  | 'Sayur & Buah'
  | 'Lauk & Frozen'
  | 'Dapur & Bumbu'
  | 'Kopi & Gula'
  | 'Snack & Roti'
  | 'Galon & Minuman'
  | 'Susu & Bayi'
  | 'Perawatan Diri'
  | 'Kebersihan'
  | 'Obat & P3K'
  | 'Rokok & Korek';

export type OrderStatus =
  | 'MENUNGGU'
  | 'DISIAPKAN'
  | 'DIANTAR'
  | 'SELESAI'
  | 'DIBATALKAN';

export type DeliveryCheckpoint =
  | 'PERSIAPAN_TOKO'
  | 'MENUJU_LOKASI'
  | 'DEKAT_TUJUAN'
  | 'SUDAH_TIBA';

export type PaymentMethod = 'COD' | 'TUNAI' | 'QRIS' | 'TRANSFER' | 'EWALLET' | 'KASBON';

export type PaymentStatus = 'BELUM_BAYAR' | 'MENUNGGU_QRIS' | 'LUNAS' | 'KASBON';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface DeliveryTrackingInfo {
  checkpoint: DeliveryCheckpoint;
  locationNote: string;
  progressPercent: number;
  etaMinutes?: number;
  courierCoords?: GeoPoint | null;
  proofNote?: string;
  proofPhoto?: string;
  updatedAt: string;
}

export interface QrisPaymentInfo {
  reference: string;
  nmid: string;
  merchantName: string;
  payload: string;
  amount: number;
  expiresAt: string;
  paidAt?: string;
  gatewayStatus: 'PENDING' | 'PAID' | 'EXPIRED';
  isSimulation?: boolean;
}

export type WhatsappProvider = 'META_CLOUD' | 'FONNTE' | 'WEBHOOK';

export interface WhatsappGatewayPublicStatus {
  configured: boolean;
  enabled: boolean;
  provider: WhatsappProvider;
  phoneNumberId?: string;
  apiUrl?: string;
  hasEnvToken: boolean;
  hasSavedToken: boolean;
  maskedTokenHint?: string;
}

export interface WhatsappNotification {
  id: string;
  trigger: 'DISIAPKAN' | 'DIANTAR' | 'SELESAI' | 'QRIS_LUNAS' | 'POS_STRUK';
  recipientPhone: string;
  message: string;
  waLink: string;
  deliveryMode?: 'AUTO_API' | 'MANUAL_LINK';
  apiStatus?: 'SENT' | 'FAILED' | 'SKIPPED';
  apiDetail?: string;
  actorName: string;
  sentAt: string;
}

export type VariantDiscountReason = 'NEAR_EXPIRY' | 'PRICE_DROP' | 'PROMO';

export interface ProductVariant {
  id: string;
  label: string;
  sku?: string;
  price: number;
  compareAtPrice?: number;
  discountReason?: VariantDiscountReason;
  discountNote?: string;
  costPrice?: number;
  stock: number;
  stockGrams?: number;
  minStock: number;
  expiryDate?: string;
}

export interface Product {
  id: string;
  name: string;
  category: Exclude<ProductCategory, 'Semua'>;
  unitSummary: string;
  availability: string;
  description: string;
  image: string;
  imageAlt: string;
  sellByWeight?: boolean;
  pricePerKg?: number;
  variants: ProductVariant[];
}

export interface PromotionalBannerConfig {
  enabled: boolean;
  badge: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetCategory?: ProductCategory;
}

export interface StoreGalleryItem {
  id: string;
  title: string;
  caption?: string;
  image: string;
}

export interface StoreHighlightItem {
  id: string;
  title: string;
  detail: string;
}

export interface StoreOrderStepItem {
  id: string;
  title: string;
  text: string;
}

export interface StoreTestimonialItem {
  id: string;
  customerName: string;
  areaOrNote?: string;
  quote: string;
}

export interface StorefrontContentConfig {
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  heroSearchPlaceholder: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  heroPhotoLabel?: string;
  showQuickCategories: boolean;
  quickCategoriesTitle: string;
  quickCategoriesSubtitle: string;
  showHighlights: boolean;
  highlights: StoreHighlightItem[];
  catalogBadge: string;
  catalogTitle: string;
  catalogSearchPlaceholder: string;
  locationBadge: string;
  locationTitle: string;
  showOrderGuide: boolean;
  orderGuideBadge: string;
  orderGuideTitle: string;
  orderGuideSteps: StoreOrderStepItem[];
  returnPolicyNote: string;
  showTestimonials: boolean;
  testimonialsBadge: string;
  testimonialsTitle: string;
  testimonials: StoreTestimonialItem[];
  showGallery: boolean;
  galleryBadge: string;
  galleryTitle: string;
  footerServiceNote: string;
  footerPaymentNote: string;
  addressPlaceholder: string;
}

export type DeliveryZone = 'SEKITAR_GANG_MAKAM' | 'LUAR_GANG_MAKAM';

export type WarehouseUnitOptionGroup = 'SEGAR_IKAT' | 'ECERAN_SATUAN' | 'GROSIR_DUS';

export interface WarehouseUnitOption {
  id: string;
  label: string;
  shortUnit: string;
  group: WarehouseUnitOptionGroup;
  enabled: boolean;
  defaultContentQty?: number;
  defaultMinStock?: number;
  isBuiltIn?: boolean;
}

export interface WarehouseUnitSettings {
  options: WarehouseUnitOption[];
  defaultSellingMode: 'UNIT' | 'TIMBANG';
  defaultMinStock: number;
}

export interface StoreSettings {
  name: string;
  tagline: string;
  streetAddress: string;
  district: string;
  province: string;
  fullAddress: string;
  hours: string;
  daysOpen: string;
  deliveryArea: string;
  deliveryFee: number;
  freeDeliveryMin: number;
  outsideDeliveryFee?: number;
  outsideFreeDeliveryMin?: number;
  localDeliveryRadiusKm?: number;
  maxDeliveryRadiusKm?: number;
  mapsUrl: string;
  storeUrl?: string;
  logoImage?: string;
  heroImage: string;
  galleryImages?: StoreGalleryItem[];
  storeCoords?: GeoPoint | null;
  whatsappNumber?: string;
  email?: string;
  qrisMerchantName?: string;
  qrisNmid?: string;
  transferBankInfo?: string;
  ewalletInfo?: string;
  isPkp?: boolean;
  npwp?: string;
  outsideHoursPolicy?: 'ALLOW_PREORDER' | 'BLOCK';
  maskCustomerPhoneForStaff?: boolean;
  defaultKasbonLimit?: number;
  kasbonDueDays?: number;
  requireApprovalForOverdueKasbon?: boolean;
  reportAnyCashDiscrepancy?: boolean;
  backupOwnerName?: string;
  backupOwnerPhone?: string;
  lastBackupAt?: string;
  promoBanner?: PromotionalBannerConfig;
  storefrontContent?: StorefrontContentConfig;
  unitSettings?: WarehouseUnitSettings;
}

export interface OrderItem {
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  unitPrice: number;
  costPrice: number;
  quantity: number;
  isWeighedItem?: boolean;
  weightGrams?: number;
  weightDisplay?: string;
  pricePerKg?: number;
  rawSubtotalBeforeRounding?: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  source: 'ONLINE' | 'POS';
  customerId?: string | null;
  customerName: string;
  phone: string;
  deliveryMethod: 'cod' | 'pickup' | 'instore';
  deliveryZone?: DeliveryZone;
  addressNote: string;
  notes: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  qris?: QrisPaymentInfo;
  discountAmount?: number;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  cashPaid?: number;
  changeDue?: number;
  codCollectedAt?: string;
  codSettledAt?: string;
  codSettledBy?: string;
  handledBy: string;
  courierName: string;
  assignedCourierId?: string;
  assignedCourierName?: string;
  customerCoords?: GeoPoint | null;
  tracking?: DeliveryTrackingInfo;
  whatsappNotifications?: WhatsappNotification[];
  waContactLink?: string;
  clientRequestId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  type: 'MASUK' | 'KELUAR' | 'OPNAME' | 'RETUR' | 'RUSAK';
  quantityDelta: number;
  note: string;
  actorName: string;
  createdAt: string;
}

export interface SupplierDelivery {
  id: string;
  batchCode?: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  quantity: number;
  unitCost: number;
  note: string;
  invoicePhoto?: string;
  status: 'MENUNGGU_TERIMA' | 'DITERIMA';
  paymentStatus?: 'TUNAI' | 'TEMPO' | 'LUNAS';
  dueDate?: string;
  receivedBy?: string;
  createdAt: string;
  receivedAt?: string;
}

export interface LedgerEntry {
  id: string;
  type: 'MASUK' | 'KELUAR';
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  receiptPhoto?: string;
  actorName: string;
  createdAt: string;
}

export interface KasbonRecord {
  id: string;
  customerName: string;
  phone: string;
  address: string;
  amountDue: number;
  totalPaid: number;
  creditLimit?: number;
  dueDate?: string;
  note: string;
  updatedAt: string;
}

export type ComplaintCategory =
  | 'BARANG_RUSAK'
  | 'KURANG_ITEM'
  | 'SALAH_VARIAN'
  | 'KEDALUWARSA'
  | 'LAINNYA';

export type ComplaintResolution =
  | 'GANTI_BARANG'
  | 'REFUND_DANA'
  | 'POTONG_TAGIHAN';

export type ComplaintStatus =
  | 'BARU'
  | 'DIPROSES'
  | 'DISETUJUI'
  | 'SELESAI'
  | 'DITOLAK';

export interface ComplaintRecord {
  id: string;
  complaintNumber: string;
  orderId: string;
  orderNumber: string;
  customerId?: string | null;
  customerName: string;
  phone: string;
  category: ComplaintCategory;
  description: string;
  evidencePhoto?: string;
  requestedResolution: ComplaintResolution;
  refundAmount?: number;
  status: ComplaintStatus;
  staffResponse: string;
  handledBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashierShift {
  id: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingCash: number;
  expectedCash: number;
  countedCash?: number;
  qrisSalesTotal: number;
  discrepancy?: number;
  note: string;
  status: 'TERBUKA' | 'DITUTUP';
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface PublicStaffProfile {
  id: string;
  username: string;
  displayName: string;
  role: DivisionRole;
  active: boolean;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: DivisionRole;
}

export type CustomerType = 'PRIBADI' | 'WARUNG_USAHA';
export type CustomerGender = 'L' | 'P' | '';
export type CustomerAddressLabel = 'RUMAH' | 'WARUNG' | 'KANTOR' | 'LAINNYA';
export type CustomerDeliverySlot = 'PAGI' | 'SIANG' | 'SORE' | 'BEBAS' | '';
export type CustomerPaymentChoice = 'PAY_ON_DELIVERY' | 'QRIS' | 'TRANSFER' | 'EWALLET' | '';

export interface CustomerProfile {
  id: string;
  name: string;
  phone: string;
  defaultAddress: string;
  savedCoords?: GeoPoint | null;
  nickname?: string;
  email?: string;
  avatarPhoto?: string;
  gender?: CustomerGender;
  birthDate?: string;
  secondaryPhone?: string;
  customerType?: CustomerType;
  businessName?: string;
  addressLabel?: CustomerAddressLabel;
  rtRw?: string;
  landmark?: string;
  preferredDeliveryMethod?: 'cod' | 'pickup' | '';
  preferredDeliveryZone?: DeliveryZone | '';
  preferredPaymentMethod?: CustomerPaymentChoice;
  preferredDeliverySlot?: CustomerDeliverySlot;
  defaultDeliveryNote?: string;
  allowPromoWhatsapp?: boolean;
  createdAt: string;
}

export type ApprovalActionType =
  | 'HAPUS_KAS'
  | 'BATAL_ORDER'
  | 'KOREKSI_STOK_BESAR'
  | 'OVERRIDE_KASBON';

export type ApprovalStatus = 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';

export interface OwnerApprovalRequest {
  id: string;
  actionType: ApprovalActionType;
  targetId: string;
  targetLabel: string;
  reason: string;
  payload?: Record<string, unknown>;
  status: ApprovalStatus;
  requestedById: string;
  requestedByName: string;
  requestedByRole: DivisionRole;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export type TrialRecordKind = 'PLAN' | 'DAILY_CLOSING' | 'TRIAL_LOG';

export interface TrialRecord {
  id: string;
  kind: TrialRecordKind;
  dateKey: string;
  step1Done?: boolean;
  step2Done?: boolean;
  step3Done?: boolean;
  step4Done?: boolean;
  step5Done?: boolean;
  step6Done?: boolean;
  decisionNote?: string;
  posExpected?: number;
  posActual?: number | null;
  codExpected?: number;
  codActual?: number | null;
  paraf1?: string;
  paraf2?: string;
  note?: string;
  codLateNote?: string;
  stockDiffNote?: string;
  pendingApprovalNote?: string;
  staffIssueNote?: string;
  updatedBy: string;
  updatedAt: string;
}
