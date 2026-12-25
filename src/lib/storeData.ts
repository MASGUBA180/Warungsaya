import type {
  ComplaintCategory,
  ComplaintResolution,
  ComplaintStatus,
  CustomerAddressLabel,
  CustomerDeliverySlot,
  CustomerGender,
  CustomerPaymentChoice,
  CustomerProfile,
  CustomerType,
  DeliveryCheckpoint,
  DeliveryZone,
  DivisionRole,
  GeoPoint,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
  ProductVariant,
  StorefrontContentConfig,
  StoreGalleryItem,
  StoreHighlightItem,
  StoreOrderStepItem,
  StoreSettings,
  StoreTestimonialItem,
  VariantDiscountReason,
  WarehouseUnitOption,
  WarehouseUnitOptionGroup,
  WarehouseUnitSettings,
} from '../types/store.ts';
import {isValidUploadedPhoto} from './imageHelpers.ts';

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function toSafeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^(?:[=+@\t\r]|-(?!\d+(?:\.\d+)?$))/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export const CATALOG_SEED_VERSION = 8;

export const DEPRECATED_BUNDLED_PRODUCT_IDS = [
  'sayur-hijau-harian',
  'cabai-tomat-wortel',
  'buah-harian-segar',
  'tepung-terigu-margarin',
  'tahu-tempe-segar',
  'frozen-sosis-nugget',
  'bumbu-dapur-harian',
  'saus-garam-kaldu',
  'biskuit-wafer-keripik',
  'deterjen-sabun-cuci',
  'pel-pewangi-rumah',
  'kayu-putih-herbal',
  'plester-antiseptik-p3k',
  'sosis-bakso-beku',
  'mie-instan-paket',
  'garam-kaldu-dapur',
  'teh-celup-keluarga',
  'roti-tawar-sobek',
  'wafer-keripik-camilan',
  'air-galon-minuman',
  'susu-uht-kental',
  'popok-bayi-tisu',
  'sabun-mandi-shampo',
  'pasta-sikat-gigi',
];

export const DEFAULT_STORE_HERO_IMAGE =
  '/src/assets/images/hero_toko_dimas_jaya_1795680105174.jpg';

export const DEFAULT_STORE_GALLERY: StoreGalleryItem[] = [
  {
    id: 'gal-sembako',
    title: 'Rak Sembako & Kebutuhan Pokok',
    caption: 'Beras karungan, minyak goreng, telur ayam segar, dan tepung harian tertata rapi.',
    image: '/src/assets/images/produk_beras_minyak_telur_1795680105474.jpg',
  },
  {
    id: 'gal-sayur',
    title: 'Sayur Segar, Buah & Lauk Pagi',
    caption: 'Sayuran petik pagi, cabai-tomat, tahu tempe, hingga chiller sosis & nugget.',
    image: '/src/assets/images/produk_sayur_buah_segar_1796096766621.jpg',
  },
  {
    id: 'gal-galon',
    title: 'Galon Mineral, Gas LPG 3 kg & Dingin',
    caption: 'Stok galon isi ulang, tabung gas LPG 3 kg segel resmi, dan minuman dingin.',
    image: '/src/assets/images/produk_galon_gas_minuman_1795680107564.jpg',
  },
  {
    id: 'gal-minimarket',
    title: 'Rak Susu, Bayi & Kebersihan Rumah',
    caption: 'Lengkap selengkap minimarket: susu UHT, popok bayi, sabun mandi, hingga P3K.',
    image: '/src/assets/images/produk_susu_bayi_1796096768836.jpg',
  },
];

export const DEFAULT_STORE_HIGHLIGHTS_LIST: StoreHighlightItem[] = [
  {
    id: 'hl-1',
    title: 'Sayur, Lauk & Sembako Segar',
    detail: 'Lengkap dari beras, telur, sayuran pagi, tahu tempe, hingga bumbu masak harian.',
  },
  {
    id: 'hl-2',
    title: 'Selengkap Minimarket Modern',
    detail: 'Tersedia snack, roti, susu & popok bayi, perawatan diri, gas LPG 3 kg, dan P3K.',
  },
  {
    id: 'hl-3',
    title: 'Antar Cepat & COD / QRIS',
    detail: 'Pengantaran warga sekitar atau ambil sendiri langsung di warung tanpa antre.',
  },
  {
    id: 'hl-4',
    title: 'Akun Warga & Garansi Retur',
    detail: 'Riwayat belanja tersimpan rapi lengkap dengan layanan komplain dan retur.',
  },
];

export const DEFAULT_ORDER_STEPS_LIST: StoreOrderStepItem[] = [
  {
    id: 'step-1',
    title: 'Pilih Barang di Katalog',
    text: 'Masukkan beras, minyak, telur, galon, atau keperluan rumah tangga ke keranjang belanja.',
  },
  {
    id: 'step-2',
    title: 'Isi Alamat atau Patokan Rumah',
    text: 'Pilih antar langsung ke rumah, sesuaikan pin peta, atau ambil sendiri langsung di toko.',
  },
  {
    id: 'step-3',
    title: 'Bayar COD / QRIS Saat Barang Tiba',
    text: 'Pantau kode pesanan Anda lewat menu Lacak Pesanan lalu bayar tunai di tempat atau QRIS.',
  },
];

export const DEFAULT_STORE_TESTIMONIALS: StoreTestimonialItem[] = [
  {
    id: 'testi-1',
    customerName: 'Bu Sari',
    areaOrNote: 'Warga Gang Makam',
    quote: 'Beras, telur, dan gas LPG tinggal pesan lewat HP langsung diantar ke teras, tidak perlu antre kalau lagi masak.',
  },
  {
    id: 'testi-2',
    customerName: 'Pak Hendra',
    areaOrNote: 'Pelanggan Tetap',
    quote: 'Timbangan kopinya pas, bisa beli mulai 1 ons sampai kiloan. Harganya juga jelas dan ramah.',
  },
  {
    id: 'testi-3',
    customerName: 'Mbak Nita',
    areaOrNote: 'Gunung Batin Udik',
    quote: 'Praktis sekali buat belanja harian dan popok bayi. Bisa bayar COD di rumah atau langsung scan QRIS.',
  },
];

export const DEFAULT_STOREFRONT_CONTENT: StorefrontContentConfig = {
  heroKicker: 'Gang Makam · Gunung Batin Udik · Lampung Tengah',
  heroTitle: 'Belanja Sembako & Kebutuhan Harian Dekat Rumah',
  heroDescription:
    'Toko Dimas Jaya melayani warga sekitar setiap hari. Tersedia sayur segar, lauk harian, beras & sembako lengkap, susu & popok bayi, perawatan diri, hingga gas LPG dan galon siap antar ke rumah.',
  heroSearchPlaceholder: 'Cari beras, telur, sayur...',
  heroPrimaryCta: 'Lihat Katalog Lengkap',
  heroSecondaryCta: 'Lokasi & Jam Buka',
  heroPhotoLabel: '',
  showQuickCategories: true,
  quickCategoriesTitle: 'Pilih Kebutuhan Cepat',
  quickCategoriesSubtitle:
    'Ketuk salah satu rak kategori untuk langsung melihat stok dan harga.',
  showHighlights: true,
  highlights: DEFAULT_STORE_HIGHLIGHTS_LIST.map((h) => ({...h})),
  catalogBadge: 'Katalog Toko · Stok & Harga Real-Time',
  catalogTitle: 'Daftar Kebutuhan Pokok, Sayur Segar & Minimarket',
  catalogSearchPlaceholder: 'Cari beras, sayur, susu, gas...',
  locationBadge: 'Lokasi Fisik & Area Layanan',
  locationTitle: '',
  showOrderGuide: true,
  orderGuideBadge: 'Panduan Belanja Praktis',
  orderGuideTitle: 'Cara Pesan & Lacak Pengiriman',
  orderGuideSteps: DEFAULT_ORDER_STEPS_LIST.map((s) => ({...s})),
  returnPolicyNote: 'Komplain & retur maksimal 1 hari setelah barang diterima (sertakan foto bukti).',
  showTestimonials: true,
  testimonialsBadge: 'Kata Warga Sekitar',
  testimonialsTitle: 'Testimoni Pelanggan Tetap',
  testimonials: DEFAULT_STORE_TESTIMONIALS.map((t) => ({...t})),
  showGallery: true,
  galleryBadge: 'Kelengkapan Rak & Etalase Toko',
  galleryTitle: 'Foto Suasana & Kelengkapan Stok Toko',
  footerServiceNote: 'Melayani warga Gunung Batin Udik, Lampung Tengah.',
  footerPaymentNote: 'Pembayaran Tunai, COD, QRIS (Simulasi Uji), Transfer Bank & E-Wallet',
  addressPlaceholder: 'Contoh: Gang Makam RT 02, rumah pagar hijau',
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  name: 'Toko Dimas Jaya',
  tagline: 'Warung & Minimarket Harian Lengkap',
  streetAddress: 'Gang Makam, Kampung Gunung Batin Udik',
  district: 'Kecamatan Terusan Nunyai, Kabupaten Lampung Tengah',
  province: 'Lampung',
  fullAddress:
    'Gang Makam, Kampung Gunung Batin Udik, Kec. Terusan Nunyai, Kab. Lampung Tengah, Lampung',
  hours: '06.30 – 21.00 WIB',
  daysOpen: 'Buka Setiap Hari (Senin – Minggu)',
  deliveryArea:
    'Gratis antar sekitar Gang Makam ≤ 1,5 km (min. belanja Rp 50.000; ongkir Rp 5.000 di bawah batas). Luar Gang Makam / antardusun (> 1,5–7 km): ongkir Rp 10.000 (gratis min. Rp 150.000).',
  deliveryFee: 5000,
  freeDeliveryMin: 50000,
  outsideDeliveryFee: 10000,
  outsideFreeDeliveryMin: 150000,
  localDeliveryRadiusKm: 1.5,
  maxDeliveryRadiusKm: 7,
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Gunung+Batin+Udik+Terusan+Nunyai+Lampung+Tengah',
  storeUrl: '',
  logoImage: '',
  heroImage: DEFAULT_STORE_HERO_IMAGE,
  galleryImages: DEFAULT_STORE_GALLERY,
  whatsappNumber: '6285769535733',
  email: 'kontak@tokodimasjaya.id',
  qrisMerchantName: 'TOKO DIMAS JAYA',
  qrisNmid: 'ID1020260000188',
  transferBankInfo:
    'Transfer Bank BRI / BCA / Mandiri a.n. Toko Dimas Jaya — kirim bukti transfer ke WA 085769535733',
  ewalletInfo: 'DANA / GoPay / ShopeePay / OVO a.n. Toko Dimas Jaya — 085769535733',
  isPkp: false,
  npwp: '',
  outsideHoursPolicy: 'ALLOW_PREORDER',
  maskCustomerPhoneForStaff: false,
  defaultKasbonLimit: 200000,
  kasbonDueDays: 14,
  requireApprovalForOverdueKasbon: true,
  reportAnyCashDiscrepancy: true,
  backupOwnerName: '',
  backupOwnerPhone: '',
  promoBanner: {
    enabled: true,
    badge: 'Promo Hari Ini',
    title: 'Gratis Ongkir Gang Makam & Belanja Sayur Segar Bisa Timbang 1 Ons',
    description:
      'Belanja minimal Rp 50.000 langsung diantar gratis ke rumah. Sayur segar, buah, beras, telur, dan bumbu dapur bisa pilih berat mulai 1 ons.',
    ctaLabel: 'Lihat Sayur & Sembako',
    targetCategory: 'Sayur & Buah',
  },
  storefrontContent: DEFAULT_STOREFRONT_CONTENT,
  unitSettings: {
    defaultSellingMode: 'UNIT',
    defaultMinStock: 5,
    options: [
      {id: 'ikat', label: '1 Ikat', shortUnit: 'ikat', group: 'SEGAR_IKAT', enabled: true, defaultMinStock: 8, isBuiltIn: true},
      {id: 'sisir', label: '1 Sisir', shortUnit: 'sisir', group: 'SEGAR_IKAT', enabled: true, defaultMinStock: 3, isBuiltIn: true},
      {id: 'papan', label: '1 Papan', shortUnit: 'papan', group: 'SEGAR_IKAT', enabled: true, defaultMinStock: 6, isBuiltIn: true},
      {id: 'potong', label: '1 Potong', shortUnit: 'ptg', group: 'SEGAR_IKAT', enabled: true, defaultMinStock: 5, isBuiltIn: true},
      {id: 'buah', label: '1 Buah', shortUnit: 'buah', group: 'SEGAR_IKAT', enabled: true, defaultMinStock: 5, isBuiltIn: true},
      {id: 'pcs', label: '1 Pcs', shortUnit: 'pcs', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 10, isBuiltIn: true},
      {id: 'lembar', label: '1 Lembar', shortUnit: 'lembar', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 10, isBuiltIn: true},
      {id: 'bungkus', label: '1 Bungkus', shortUnit: 'bks', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 10, isBuiltIn: true},
      {id: 'sachet', label: '1 Sachet', shortUnit: 'sch', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 12, isBuiltIn: true},
      {id: 'botol', label: '1 Botol', shortUnit: 'btl', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 6, isBuiltIn: true},
      {id: 'kaleng', label: '1 Kaleng', shortUnit: 'klg', group: 'ECERAN_SATUAN', enabled: true, defaultMinStock: 6, isBuiltIn: true},
      {id: 'renceng', label: '1 Renceng', shortUnit: 'rcg', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 12, defaultMinStock: 5, isBuiltIn: true},
      {id: 'pak', label: '1 Pak', shortUnit: 'pak', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 10, defaultMinStock: 4, isBuiltIn: true},
      {id: 'kotak', label: '1 Kotak', shortUnit: 'ktk', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 12, defaultMinStock: 4, isBuiltIn: true},
      {id: 'slop', label: '1 Slop', shortUnit: 'slop', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 10, defaultMinStock: 2, isBuiltIn: true},
      {id: 'dus', label: '1 Dus', shortUnit: 'dus', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 40, defaultMinStock: 2, isBuiltIn: true},
      {id: 'karung', label: '1 Karung', shortUnit: 'krg', group: 'GROSIR_DUS', enabled: true, defaultContentQty: 25, defaultMinStock: 2, isBuiltIn: true},
    ],
  },
};

export const STORE_CATEGORIES: ProductCategory[] = [
  'Semua',
  'Sembako',
  'Sayur & Buah',
  'Lauk & Frozen',
  'Dapur & Bumbu',
  'Kopi & Gula',
  'Snack & Roti',
  'Galon & Minuman',
  'Susu & Bayi',
  'Perawatan Diri',
  'Kebersihan',
  'Obat & P3K',
  'Rokok & Korek',
];

export const CATEGORY_FALLBACK_IMAGES: Record<
  Exclude<ProductCategory, 'Semua'>,
  string
> = {
  Sembako: '/src/assets/images/produk_beras_minyak_telur_1795680105474.jpg',
  'Sayur & Buah': '/src/assets/images/produk_sayur_buah_segar_1796096766621.jpg',
  'Lauk & Frozen': '/src/assets/images/produk_lauk_frozen_segar_1796096766914.jpg',
  'Dapur & Bumbu': '/src/assets/images/produk_bumbu_dapur_mie_1795680106723.jpg',
  'Kopi & Gula': '/src/assets/images/produk_kopi_lampung_gula_1795680105852.jpg',
  'Snack & Roti': '/src/assets/images/produk_snack_roti_biskuit_1796096767871.jpg',
  'Galon & Minuman': '/src/assets/images/produk_galon_gas_minuman_1795680107564.jpg',
  'Susu & Bayi': '/src/assets/images/produk_susu_bayi_1796096768836.jpg',
  'Perawatan Diri': '/src/assets/images/produk_perawatan_diri_1796096768897.jpg',
  Kebersihan: '/src/assets/images/produk_sabun_deterjen_rumah_1795680106836.jpg',
  'Obat & P3K': '/src/assets/images/produk_obat_p3k_1796096769171.jpg',
  'Rokok & Korek': '/src/assets/images/rokok_kretek_asli_1796171351480.jpg',
};

export const STORE_HIGHLIGHTS = [
  {
    index: '01.',
    title: 'Sayur, Lauk & Sembako Segar',
    detail: 'Lengkap dari beras, telur, sayuran pagi, tahu tempe, hingga bumbu masak harian.',
  },
  {
    index: '02.',
    title: 'Selengkap Minimarket Modern',
    detail: 'Tersedia snack, roti, susu & popok bayi, perawatan diri, gas LPG 3 kg, dan P3K.',
  },
  {
    index: '03.',
    title: 'Antar Cepat & COD / QRIS',
    detail: 'Pengantaran warga sekitar Gang Makam atau ambil sendiri langsung di toko.',
  },
  {
    index: '04.',
    title: 'Akun Warga & Garansi Retur',
    detail: 'Riwayat belanja tersimpan rapi lengkap dengan layanan komplain dan retur.',
  },
];

export const SEED_VARIANT_COSTS: Record<string, number> = {
  'beras-kg': 12500,
  'minyak-1l': 15200,
  'minyak-2l': 30000,
  'telur-kg': 24500,
  'terigu-kg': 11000,
  'margarin-200g': 7500,
  'kangkung-ikat': 2000,
  'bayam-ikat': 2300,
  'sawi-ikat': 2300,
  'daun-bawang-seledri-ikat': 2000,
  'cabai-merah-kg': 39000,
  'tomat-kg': 12000,
  'wortel-kg': 14000,
  'kentang-kg': 16000,
  'jeruk-manis-kg': 19000,
  'pisang-cavendish-sisir': 16000,
  'tahu-putih-isi10': 7000,
  'tempe-papan-1pcs': 4000,
  'tempe-papan-2pcs': 7500,
  'nugget-ayam-500': 31000,
  'sosis-sapi-360': 21000,
  'bakso-sapi-360': 22000,
  'bawang-merah-kg': 29000,
  'bawang-putih-kg': 33000,
  'kecap-sedang': 11500,
  'mie-goreng-1pcs': 2800,
  'mie-goreng-5pcs': 13800,
  'mie-goreng-1dus': 108000,
  'mie-kuah-1pcs': 2700,
  'mie-kuah-5pcs': 13200,
  'mie-kuah-1dus': 104000,
  'saus-sambal-btl': 10500,
  'garam-halus-500': 4500,
  'kaldu-renceng': 4500,
  'kopi-kg': 70000,
  'gula-pasir-kg': 15500,
  'gula-aren-kg': 26000,
  'teh-celup-kotak': 6500,
  'teh-tubruk-3pcs': 12000,
  'roti-tawar-kupas': 13500,
  'roti-sobek-cokelat': 15000,
  'biskuit-kaleng-keluarga': 27000,
  'wafer-cokelat': 8000,
  'keripik-kentang': 9000,
  'galon-tukar': 16500,
  'galon-isi-ulang-ro': 5000,
  'air-dus-24': 18500,
  'teh-dingin-6': 19500,
  'lpg-3kg-tukar': 19500,
  'lpg-3kg-pasang': 22000,
  'susu-uht-1l': 17500,
  'susu-uht-anak-4': 16000,
  'kental-manis-kaleng': 11000,
  'popok-celana-m20': 34000,
  'popok-celana-l20': 36000,
  'tisu-basah-bayi-2': 14000,
  'sabun-cair-450': 19500,
  'shampo-pump-340': 26000,
  'sabun-batang-3pcs': 10500,
  'pasta-gigi-190': 11500,
  'sikat-gigi-isi2': 12500,
  'sabun-piring-750': 11000,
  'deterjen-1500': 24500,
  'deterjen-bubuk-800': 14500,
  'minuman-sachet-1renceng': 11000,
  'pel-lantai-780': 12500,
  'pewangi-pakaian-800': 14500,
  'kayu-putih-60ml': 21000,
  'tolak-angin-5sachet': 19000,
  'plester-luka-10pcs': 8000,
  'antiseptik-30ml': 10500,
  'masker-medis-10': 8500,
  'rokok-kretek-12-bks': 23500,
  'rokok-kretek-12-slop': 232000,
  'rokok-bold-16-bks': 31000,
  'rokok-bold-16-slop': 307000,
  'rokok-mild-16-bks': 29000,
  'rokok-mild-16-slop': 287000,
  'korek-gas-pcs': 1800,
  'korek-kayu-pak': 4200,
  'obat-nyamuk-bakar-kotak': 6800,
  'tisu-wajah-200': 11500,
  'baterai-aa-4pcs': 21000,
};

export const INITIAL_PUBLIC_PRODUCTS: Product[] = [
  // === SAYUR & BUAH SEGAR (SATUAN & BISA TIMBANG MULAI 1 ONS) ===
  {
    id: 'kangkung-segar',
    name: 'Kangkung Segar',
    category: 'Sayur & Buah',
    unitSummary: '1 Ikat',
    availability: 'Segar Pagi Ini',
    description:
      'Kangkung petik pagi daun hijau segar dan batang renyah, dijual praktis per ikat siap tumis.',
    image: '/src/assets/images/sayur_kangkung_segar_1797309342127.jpg',
    imageAlt: 'Kangkung segar per ikat di Toko Dimas Jaya',
    variants: [
      {
        id: 'kangkung-ikat',
        label: '1 Ikat',
        sku: '8992001',
        price: 3000,
        stock: 35,
        minStock: 8,
        expiryDate: daysFromNowIso(2),
      },
    ],
  },
  {
    id: 'bayam-hijau-segar',
    name: 'Bayam Hijau Segar',
    category: 'Sayur & Buah',
    unitSummary: '1 Ikat',
    availability: 'Segar Pagi Ini',
    description:
      'Bayam hijau segar petik pagi dari kebun warga sekitar Gunung Batin, dijual per ikat besar siap sayur bening.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Bayam hijau segar per ikat pilihan',
    variants: [
      {
        id: 'bayam-ikat',
        label: '1 Ikat',
        sku: '8992002',
        price: 3500,
        stock: 30,
        minStock: 8,
        expiryDate: daysFromNowIso(2),
      },
    ],
  },
  {
    id: 'sawi-hijau-segar',
    name: 'Sawi Hijau / Caisim Segar',
    category: 'Sayur & Buah',
    unitSummary: '1 Ikat',
    availability: 'Segar Pagi Ini',
    description:
      'Sawi hijau caisim segar daun lebar untuk campuran mi goreng, bakso, atau tumisan harian, dijual per ikat.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Sawi hijau caisim segar per ikat',
    variants: [
      {
        id: 'sawi-ikat',
        label: '1 Ikat',
        sku: '8992009',
        price: 3500,
        stock: 25,
        minStock: 6,
        expiryDate: daysFromNowIso(2),
      },
    ],
  },
  {
    id: 'daun-bawang-seledri',
    name: 'Daun Bawang & Seledri',
    category: 'Sayur & Buah',
    unitSummary: '1 Ikat',
    availability: 'Segar Pagi Ini',
    description:
      'Ikatan daun bawang dan seledri segar harum untuk pelengkap sayur sop, bakso, soto, dan telur dadar.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Daun bawang dan seledri segar per ikat',
    variants: [
      {
        id: 'daun-bawang-seledri-ikat',
        label: '1 Ikat',
        sku: '8992010',
        price: 3000,
        stock: 24,
        minStock: 6,
        expiryDate: daysFromNowIso(2),
      },
    ],
  },
  {
    id: 'cabai-merah-segar',
    name: 'Cabai Merah Keriting',
    category: 'Sayur & Buah',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Harga Turun · Segar',
    sellByWeight: true,
    pricePerKg: 40000,
    description:
      'Cabai merah keriting segar pedas dan wangi. Bisa beli ecer mulai 1 ons (100 gram) sampai kiloan.',
    image: '/src/assets/images/sayur_cabai_merah_1797309341247.jpg',
    imageAlt: 'Cabai merah keriting segar',
    variants: [
      {
        id: 'cabai-merah-kg',
        label: 'Timbang (per kg)',
        sku: '8992003',
        price: 40000,
        compareAtPrice: 48000,
        discountReason: 'PRICE_DROP',
        discountNote: 'Harga pasar cabai merah sedang turun',
        stock: 15,
        stockGrams: 15000,
        minStock: 3,
        expiryDate: daysFromNowIso(5),
      },
    ],
  },
  {
    id: 'tomat-sayur-segar',
    name: 'Tomat Sayur Segar',
    category: 'Sayur & Buah',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Segar Pagi Ini',
    sellByWeight: true,
    pricePerKg: 16000,
    description:
      'Tomat merah segar berdaging tebal untuk sambal, tumisan, dan sayur sop. Bebas pilih berat timbangan mulai 1 ons.',
    image: '/src/assets/images/sayur_tomat_segar_1797309341359.jpg',
    imageAlt: 'Tomat sayur merah segar',
    variants: [
      {
        id: 'tomat-kg',
        label: 'Timbang (per kg)',
        sku: '8992004',
        price: 16000,
        stock: 20,
        stockGrams: 20000,
        minStock: 4,
        expiryDate: daysFromNowIso(5),
      },
    ],
  },
  {
    id: 'wortel-segar',
    name: 'Wortel Segar',
    category: 'Sayur & Buah',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Segar Pagi Ini',
    sellByWeight: true,
    pricePerKg: 18000,
    description:
      'Wortel oranye manis dan renyah untuk sayur sop, capcay, atau jus sehat keluarga.',
    image: '/src/assets/images/sayur_wortel_segar_1797309342154.jpg',
    imageAlt: 'Wortel segar pilihan',
    variants: [
      {
        id: 'wortel-kg',
        label: 'Timbang (per kg)',
        sku: '8992005',
        price: 18000,
        stock: 18,
        stockGrams: 18000,
        minStock: 4,
        expiryDate: daysFromNowIso(7),
      },
    ],
  },
  {
    id: 'kentang-kuning',
    name: 'Kentang Kuning',
    category: 'Sayur & Buah',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Segar Pagi Ini',
    sellByWeight: true,
    pricePerKg: 20000,
    description:
      'Kentang kuning pulen cocok untuk balado, perkedel, dan sayur sop harian.',
    image: '/src/assets/images/sayur_kentang_kuning_1797309342375.jpg',
    imageAlt: 'Kentang kuning segar',
    variants: [
      {
        id: 'kentang-kg',
        label: 'Timbang (per kg)',
        sku: '8992006',
        price: 20000,
        stock: 22,
        stockGrams: 22000,
        minStock: 5,
        expiryDate: daysFromNowIso(10),
      },
    ],
  },
  {
    id: 'jeruk-manis-segar',
    name: 'Jeruk Manis Segar',
    category: 'Sayur & Buah',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Pagi Ini',
    sellByWeight: true,
    pricePerKg: 24000,
    description:
      'Jeruk manis kaya vitamin C untuk konsumsi keluarga. Bisa beli mulai 1 ons, ½ kg, 1 kg, atau lebih.',
    image: '/src/assets/images/buah_jeruk_manis_1797309343781.jpg',
    imageAlt: 'Jeruk manis segar',
    variants: [
      {
        id: 'jeruk-manis-kg',
        label: 'Timbang (per kg)',
        sku: '8992007',
        price: 24000,
        stock: 16,
        stockGrams: 16000,
        minStock: 4,
        expiryDate: daysFromNowIso(9),
      },
    ],
  },
  {
    id: 'pisang-cavendish-segar',
    name: 'Pisang Cavendish Segar',
    category: 'Sayur & Buah',
    unitSummary: '1 Sisir',
    availability: 'Stok Pagi Ini',
    description:
      'Pisang kuning matang manis pilihan untuk sajian meja makan keluarga dan bekal anak sekolah.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Pisang kuning segar',
    variants: [
      {id: 'pisang-cavendish-sisir', label: '1 Sisir', sku: '8992008', price: 20000, stock: 12, minStock: 3, expiryDate: daysFromNowIso(5)},
    ],
  },

  // === SEMBAKO ===
  {
    id: 'beras-pandan-wangi',
    name: 'Beras Pulen Pilihan',
    category: 'Sembako',
    unitSummary: 'Pilih timbangan: 1 ons – 25 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 14000,
    description:
      'Beras putih bersih, pulen, tidak berbau apek. Bisa beli ecer mulai 1 ons, ¼ kg, ½ kg, 1 kg, 5 kg, sampai karungan.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Beras putih pulen di Toko Dimas Jaya',
    variants: [
      {
        id: 'beras-kg',
        label: 'Timbang (per kg)',
        sku: '8991001',
        price: 14000,
        stock: 250,
        stockGrams: 250000,
        minStock: 25,
      },
    ],
  },
  {
    id: 'telur-ayam-negeri',
    name: 'Telur Ayam Negeri Segar',
    category: 'Sembako',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Pagi Ini',
    sellByWeight: true,
    pricePerKg: 28000,
    description:
      'Telur ayam segar pilihan dengan cangkang tebal dan kuning telur pekat. Bisa timbang mulai 1 ons, ¼ kg, ½ kg, 1 kg, atau lebih.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Telur ayam negeri segar dalam wadah kayu',
    variants: [
      {
        id: 'telur-kg',
        label: 'Timbang (per kg)',
        sku: '8991006',
        price: 28000,
        stock: 45,
        stockGrams: 45000,
        minStock: 8,
        expiryDate: daysFromNowIso(14),
      },
    ],
  },
  {
    id: 'tepung-terigu',
    name: 'Tepung Terigu Serbaguna',
    category: 'Sembako',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 13500,
    description:
      'Tepung terigu protein sedang untuk gorengan, roti, dan kue rumahan. Bisa timbang sesuai kebutuhan.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Tepung terigu serbaguna',
    variants: [
      {
        id: 'terigu-kg',
        label: 'Timbang (per kg)',
        sku: '8991009',
        price: 13500,
        stock: 40,
        stockGrams: 40000,
        minStock: 8,
        expiryDate: daysFromNowIso(180),
      },
    ],
  },
  {
    id: 'minyak-goreng-kemasan',
    name: 'Minyak Goreng Sawit Jernih',
    category: 'Sembako',
    unitSummary: '1 Liter · 2 Liter',
    availability: 'Stok Tersedia',
    description:
      'Minyak goreng kelapa sawit dua kali penyaringan. Jernih, hemat dipakai menggoreng lauk dan gorengan.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Minyak goreng sawit kemasan jernih',
    variants: [
      {id: 'minyak-1l', label: 'Pouch 1 Liter', sku: '8991004', price: 17500, stock: 36, minStock: 10},
      {id: 'minyak-2l', label: 'Pouch 2 Liter', sku: '8991005', price: 34500, stock: 22, minStock: 6},
    ],
  },
  {
    id: 'margarin-kemasan',
    name: 'Margarin Serbaguna 200 gr',
    category: 'Sembako',
    unitSummary: 'Sachet 200 gr',
    availability: 'Stok Tersedia',
    description:
      'Margarin gurih kemasan 200 gram untuk olesan roti, tumisan, dan adonan kue rumahan.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Margarin kemasan sachet 200 gram',
    variants: [
      {id: 'margarin-200g', label: 'Sachet 200 gr', sku: '8991010', price: 9500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(120)},
    ],
  },

  // === LAUK & FROZEN ===
  {
    id: 'tahu-putih-segar',
    name: 'Tahu Putih Segar',
    category: 'Lauk & Frozen',
    unitSummary: '10 Potong',
    availability: 'Segar Harian',
    description:
      'Tahu putih lembut tanpa pengawet produksi segar setiap pagi.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Tahu putih segar',
    variants: [
      {
        id: 'tahu-putih-isi10',
        label: 'Isi 10 Potong',
        sku: '8993001',
        price: 7500,
        compareAtPrice: 9000,
        discountReason: 'NEAR_EXPIRY',
        discountNote: 'Diskon segar harian agar langsung habis terjual',
        stock: 20,
        minStock: 5,
        expiryDate: daysFromNowIso(3),
      },
    ],
  },
  {
    id: 'tempe-papan-segar',
    name: 'Tempe Papan Segar',
    category: 'Lauk & Frozen',
    unitSummary: '1 Papan · 2 Papan',
    availability: 'Segar Harian',
    description:
      'Tempe kedelai padat gurih produksi harian siap goreng atau bacem.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Tempe papan segar',
    variants: [
      {id: 'tempe-papan-1pcs', label: '1 Papan', sku: '8993005', price: 5000, stock: 26, minStock: 6, expiryDate: daysFromNowIso(4)},
      {id: 'tempe-papan-2pcs', label: '2 Papan', sku: '8993002', price: 10000, stock: 22, minStock: 6, expiryDate: daysFromNowIso(4)},
    ],
  },
  {
    id: 'nugget-ayam-beku',
    name: 'Chicken Nugget 500 gr',
    category: 'Lauk & Frozen',
    unitSummary: 'Pack 500 gr',
    availability: 'Chiller Ready',
    description:
      'Nugget ayam renyah tersimpan rapi di freezer toko untuk lauk praktis sarapan dan bekal sekolah.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Chicken nugget beku 500 gram',
    variants: [
      {id: 'nugget-ayam-500', label: 'Pack 500 gr', sku: '8993003', price: 37000, stock: 14, minStock: 4, expiryDate: daysFromNowIso(150)},
    ],
  },
  {
    id: 'sosis-sapi-beku',
    name: 'Sosis Sapi Beku 360 gr',
    category: 'Lauk & Frozen',
    unitSummary: 'Pack 360 gr',
    availability: 'Chiller Ready',
    description:
      'Sosis sapi pilihan siap goreng atau bakar dari lemari pendingin toko untuk bekal dan lauk praktis.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Sosis sapi beku 360 gram',
    variants: [
      {id: 'sosis-sapi-360', label: 'Pack 360 gr', sku: '8993004', price: 25500, stock: 16, minStock: 4, expiryDate: daysFromNowIso(150)},
    ],
  },
  {
    id: 'bakso-sapi-beku',
    name: 'Bakso Sapi Beku 360 gr',
    category: 'Lauk & Frozen',
    unitSummary: 'Pack 360 gr',
    availability: 'Chiller Ready',
    description:
      'Bakso daging sapi kenyal higienis siap kuah, tumis, atau campur mi instan.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Bakso sapi beku 360 gram',
    variants: [
      {id: 'bakso-sapi-360', label: 'Pack 360 gr', sku: '8993006', price: 26500, stock: 14, minStock: 4, expiryDate: daysFromNowIso(150)},
    ],
  },

  // === DAPUR & BUMBU ===
  {
    id: 'bawang-merah',
    name: 'Bawang Merah Segar',
    category: 'Dapur & Bumbu',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 36000,
    description:
      'Bawang merah pilihan kering bersih dan wangi. Bebas pilih berat mulai 1 ons (100 gram) sampai kiloan.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Bawang merah segar siap timbang',
    variants: [
      {
        id: 'bawang-merah-kg',
        label: 'Timbang (per kg)',
        sku: '8994002',
        price: 36000,
        stock: 25,
        stockGrams: 25000,
        minStock: 5,
      },
    ],
  },
  {
    id: 'bawang-putih',
    name: 'Bawang Putih Kating',
    category: 'Dapur & Bumbu',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 40000,
    description:
      'Bawang putih kating siung besar dan gurih untuk segala tumisan dan masakan. Bisa beli mulai 1 ons.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Bawang putih kating siap timbang',
    variants: [
      {
        id: 'bawang-putih-kg',
        label: 'Timbang (per kg)',
        sku: '8994001',
        price: 40000,
        stock: 20,
        stockGrams: 20000,
        minStock: 4,
      },
    ],
  },
  {
    id: 'kecap-manis-botol',
    name: 'Kecap Manis Botol',
    category: 'Dapur & Bumbu',
    unitSummary: 'Botol Sedang',
    availability: 'Stok Tersedia',
    description:
      'Kecap manis kedelai hitam kental dan gurih untuk tumisan, semur, dan sambal kecap.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Kecap manis botol',
    variants: [
      {id: 'kecap-sedang', label: 'Botol Sedang', sku: '8994003', price: 14000, stock: 26, minStock: 6},
    ],
  },
  {
    id: 'mi-instan-goreng',
    name: 'Mi Instan Goreng Original',
    category: 'Dapur & Bumbu',
    unitSummary: '1 Bungkus · 5 Bungkus · 1 Dus',
    availability: 'Stok Tersedia',
    description:
      'Mi instan goreng favorit keluarga lengkap dengan bumbu kecap dan bawang goreng.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Kemasan mi instan goreng original',
    variants: [
      {id: 'mie-goreng-1pcs', label: '1 Bungkus', sku: '8994008', price: 3500, stock: 80, minStock: 15, expiryDate: daysFromNowIso(210)},
      {id: 'mie-goreng-5pcs', label: '5 Bungkus', sku: '8994004', price: 16000, stock: 34, minStock: 8, expiryDate: daysFromNowIso(210)},
      {id: 'mie-goreng-1dus', label: '1 Dus (40 Bungkus)', sku: '8994005', price: 118000, stock: 11, minStock: 3, expiryDate: daysFromNowIso(210)},
    ],
  },
  {
    id: 'mi-instan-kuah',
    name: 'Mi Instan Kuah Soto Ayam',
    category: 'Dapur & Bumbu',
    unitSummary: '1 Bungkus · 5 Bungkus · 1 Dus',
    availability: 'Stok Tersedia',
    description:
      'Mi instan kuah rasa soto ayam hangat nikmat untuk stok camilan malam dan sarapan praktis.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Kemasan mi instan kuah soto ayam',
    variants: [
      {id: 'mie-kuah-1pcs', label: '1 Bungkus', sku: '8994010', price: 3300, stock: 64, minStock: 12, expiryDate: daysFromNowIso(210)},
      {id: 'mie-kuah-5pcs', label: '5 Bungkus', sku: '8994011', price: 15500, stock: 26, minStock: 6, expiryDate: daysFromNowIso(210)},
      {id: 'mie-kuah-1dus', label: '1 Dus (40 Bungkus)', sku: '8994012', price: 114000, stock: 9, minStock: 3, expiryDate: daysFromNowIso(210)},
    ],
  },
  {
    id: 'saus-sambal-botol',
    name: 'Saus Sambal Botol 335 ml',
    category: 'Dapur & Bumbu',
    unitSummary: 'Botol 335 ml',
    availability: 'Stok Tersedia',
    description:
      'Saus sambal pedas nikmat kemasan botol 335 ml untuk gorengan, bakso, dan lauk harian.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Saus sambal botol 335 ml',
    variants: [
      {id: 'saus-sambal-btl', label: 'Botol 335 ml', sku: '8994006', price: 13500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(240)},
    ],
  },
  {
    id: 'garam-halus-beryodium',
    name: 'Garam Halus Beryodium 500 gr',
    category: 'Dapur & Bumbu',
    unitSummary: 'Bungkus 500 gr',
    availability: 'Stok Tersedia',
    description:
      'Garam meja halus beryodium bersih dan higienis untuk kebutuhan masak sehari-hari.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Garam halus beryodium 500 gram',
    variants: [
      {id: 'garam-halus-500', label: 'Bungkus 500 gr', sku: '8994007', price: 6000, stock: 28, minStock: 8, expiryDate: daysFromNowIso(300)},
    ],
  },
  {
    id: 'kaldu-bubuk-masak',
    name: 'Kaldu Bubuk Masak 1 Renceng',
    category: 'Dapur & Bumbu',
    unitSummary: '1 Renceng (12 Sachet)',
    availability: 'Stok Tersedia',
    description:
      'Kaldu bubuk rasa ayam gurih kemasan 1 renceng praktis untuk sup, tumisan, dan gorengan.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Kaldu bubuk masak 1 renceng',
    variants: [
      {id: 'kaldu-renceng', label: '1 Renceng (12 Sachet)', sku: '8994009', price: 6000, stock: 30, minStock: 8, expiryDate: daysFromNowIso(300)},
    ],
  },

  // === KOPI & GULA ===
  {
    id: 'kopi-bubuk-lampung',
    name: 'Kopi Robusta Asli Lampung',
    category: 'Kopi & Gula',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 84000,
    description:
      'Kopi bubuk robusta sangrai gelap khas Lampung Tengah dengan aroma kuat. Bisa beli timbangan mulai 1 ons, 2,5 ons, ½ kg, atau 1 kg.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Kopi bubuk robusta asli Lampung',
    variants: [
      {
        id: 'kopi-kg',
        label: 'Timbang (per kg)',
        sku: '8995001',
        price: 84000,
        stock: 25,
        stockGrams: 25000,
        minStock: 5,
      },
    ],
  },
  {
    id: 'gula-pasir-putih',
    name: 'Gula Pasir Tebu',
    category: 'Kopi & Gula',
    unitSummary: 'Pilih timbangan: 1 ons – 25 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 17500,
    description:
      'Gula pasir kristal tebu manis alami. Tinggal pilih berat mulai 1 ons, ¼ kg, ½ kg, 1 kg, sampai karungan.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Gula pasir tebu pilihan',
    variants: [
      {
        id: 'gula-pasir-kg',
        label: 'Timbang (per kg)',
        sku: '8995003',
        price: 17500,
        stock: 60,
        stockGrams: 60000,
        minStock: 10,
      },
    ],
  },
  {
    id: 'gula-aren-asli',
    name: 'Gula Aren Batok',
    category: 'Kopi & Gula',
    unitSummary: 'Pilih timbangan: 1 ons – 5 kg',
    availability: 'Stok Tersedia',
    sellByWeight: true,
    pricePerKg: 32000,
    description:
      'Gula merah aren batok wangi dan pulen untuk bumbu masakan, kolak, dan minuman tradisional.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Gula aren batok asli',
    variants: [
      {
        id: 'gula-aren-kg',
        label: 'Timbang (per kg)',
        sku: '8995004',
        price: 32000,
        stock: 18,
        stockGrams: 18000,
        minStock: 4,
      },
    ],
  },
  {
    id: 'teh-celup-kotak',
    name: 'Teh Celup Kotak (25 Kantong)',
    category: 'Kopi & Gula',
    unitSummary: 'Kotak 25 Kantong',
    availability: 'Stok Tersedia',
    description:
      'Teh hitam celup harum praktis untuk suguhan tamu dan santai sore keluarga di rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Teh celup kotak isi 25 kantong',
    variants: [
      {id: 'teh-celup-kotak', label: 'Kotak 25 Kantong', sku: '8995006', price: 8500, stock: 30, minStock: 8, expiryDate: daysFromNowIso(260)},
    ],
  },
  {
    id: 'teh-tubruk-wangi',
    name: 'Teh Tubruk Melati Wangi (3 Pak)',
    category: 'Kopi & Gula',
    unitSummary: '3 Pak Teh Tubruk',
    availability: 'Stok Tersedia',
    description:
      'Teh tubruk daun melati wangi sepet mantap untuk diseduh di teko keluarga.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Teh tubruk melati wangi 3 pak',
    variants: [
      {id: 'teh-tubruk-3pcs', label: '3 Pak Teh Tubruk', sku: '8995007', price: 15000, stock: 20, minStock: 6, expiryDate: daysFromNowIso(260)},
    ],
  },
  {
    id: 'minuman-sachet-kopi',
    name: 'Minuman Kopi Instan Sachet (1 Renceng)',
    category: 'Kopi & Gula',
    unitSummary: '1 Renceng (10 Sachet)',
    availability: 'Stok Tersedia',
    description:
      'Minuman kopi instan sachet praktis siap seduh panas atau dingin, isi 1 renceng (10 sachet).',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Minuman kopi instan sachet 1 renceng isi 10 sachet',
    variants: [
      {id: 'minuman-sachet-1renceng', label: '1 Renceng (10 Sachet)', sku: '8995008', price: 14000, stock: 28, minStock: 6, expiryDate: daysFromNowIso(240)},
    ],
  },

  // === SNACK & ROTI ===
  {
    id: 'roti-tawar-kupas',
    name: 'Roti Tawar Kupas (1 Pak)',
    category: 'Snack & Roti',
    unitSummary: '1 Pak Roti Tawar',
    availability: 'Segar Mingguan',
    description:
      'Roti tawar kupas lembut tanpa pinggiran untuk sarapan selai, meses, atau panggang pagi.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Roti tawar kupas lembut',
    variants: [
      {
        id: 'roti-tawar-kupas',
        label: '1 Pak Roti Tawar',
        sku: '8996001',
        price: 14000,
        compareAtPrice: 16500,
        discountReason: 'NEAR_EXPIRY',
        discountNote: 'Cuci gudang batch minggu ini',
        stock: 14,
        minStock: 4,
        expiryDate: daysFromNowIso(6),
      },
    ],
  },
  {
    id: 'roti-sobek-manis',
    name: 'Roti Sobek Cokelat Keju',
    category: 'Snack & Roti',
    unitSummary: '1 Loyang Roti Sobek',
    availability: 'Segar Mingguan',
    description:
      'Roti sobek empuk isi cokelat lumer dan keju gurih untuk bekal anak sekolah dan teman ngopi.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Roti sobek isi cokelat keju',
    variants: [
      {id: 'roti-sobek-cokelat', label: '1 Loyang Isi Cokelat Keju', sku: '8996002', price: 18500, stock: 10, minStock: 3, expiryDate: daysFromNowIso(6)},
    ],
  },
  {
    id: 'biskuit-kaleng-keluarga',
    name: 'Biskuit Mentega Kaleng 300 gr',
    category: 'Snack & Roti',
    unitSummary: 'Kaleng 300 gr',
    availability: 'Stok Tersedia',
    description:
      'Biskuit mentega renyah dalam kemasan kaleng rapi untuk suguhan ruang tamu dan camilan keluarga.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Biskuit mentega kaleng',
    variants: [
      {id: 'biskuit-kaleng-keluarga', label: 'Kaleng 300 gr', sku: '8996003', price: 33000, stock: 15, minStock: 4, expiryDate: daysFromNowIso(240)},
    ],
  },
  {
    id: 'wafer-cokelat-renyah',
    name: 'Wafer Cokelat Renyah',
    category: 'Snack & Roti',
    unitSummary: '1 Bungkus Besar',
    availability: 'Stok Tersedia',
    description:
      'Wafer cokelat krim tebal renyah favorit anak dan camilan keluarga di rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Wafer cokelat renyah',
    variants: [
      {id: 'wafer-cokelat', label: '1 Bungkus Besar', sku: '8996004', price: 10000, stock: 26, minStock: 6, expiryDate: daysFromNowIso(180)},
    ],
  },
  {
    id: 'keripik-kentang-gurih',
    name: 'Keripik Kentang Gurih',
    category: 'Snack & Roti',
    unitSummary: '1 Bungkus',
    availability: 'Stok Tersedia',
    description:
      'Keripik kentang renyah gurih siap santap untuk teman santai di rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Keripik kentang gurih',
    variants: [
      {id: 'keripik-kentang', label: '1 Bungkus', sku: '8996005', price: 11500, stock: 22, minStock: 6, expiryDate: daysFromNowIso(180)},
    ],
  },

  // === GALON, GAS LPG & MINUMAN ===
  {
    id: 'air-mineral-galon',
    name: 'Air Mineral Galon 19 Liter',
    category: 'Galon & Minuman',
    unitSummary: 'Isi Ulang RO · Tukar Galon 19 L',
    availability: 'Siap Antar',
    description:
      'Tersedia isi ulang air galon depot RO higienis dan tukar galon mineral segel pabrik siap antar ke rumah sekitar Gang Makam.',
    image: CATEGORY_FALLBACK_IMAGES['Galon & Minuman'],
    imageAlt: 'Air mineral galon 19 liter',
    variants: [
      {id: 'galon-isi-ulang-ro', label: 'Isi Ulang Depot RO (19 L)', sku: '8997006', price: 7000, stock: 30, minStock: 8},
      {id: 'galon-tukar', label: 'Tukar Galon Pabrik (19 L)', sku: '8997001', price: 20000, stock: 20, minStock: 6},
    ],
  },
  {
    id: 'air-mineral-gelas-dus',
    name: 'Air Mineral Gelas 1 Dus (48 Cup)',
    category: 'Galon & Minuman',
    unitSummary: '1 Dus (48 Cup)',
    availability: 'Siap Antar',
    description:
      'Air mineral gelas kemasan dus isi 48 cup praktis untuk acara keluarga, pengajian, atau tamu.',
    image: CATEGORY_FALLBACK_IMAGES['Galon & Minuman'],
    imageAlt: 'Air mineral gelas 1 dus',
    variants: [
      {id: 'air-dus-24', label: '1 Dus (48 Cup)', sku: '8997002', price: 22000, stock: 15, minStock: 4},
    ],
  },
  {
    id: 'teh-botol-dingin',
    name: 'Teh Kemasan Dingin (6 Botol)',
    category: 'Galon & Minuman',
    unitSummary: 'Pack 6 Botol',
    availability: 'Siap Antar',
    description:
      'Minuman teh kemasan botol dingin segar dari kulkas toko.',
    image: CATEGORY_FALLBACK_IMAGES['Galon & Minuman'],
    imageAlt: 'Teh kemasan dingin 6 botol',
    variants: [
      {id: 'teh-dingin-6', label: 'Pack 6 Botol', sku: '8997003', price: 24000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(180)},
    ],
  },
  {
    id: 'gas-lpg-3kg',
    name: 'Gas LPG 3 kg (Isi Ulang Tukar Tabung)',
    category: 'Galon & Minuman',
    unitSummary: 'Tabung 3 kg · Segel Resmi',
    availability: 'Siap Antar',
    description:
      'Tabung gas LPG 3 kg bersegel resmi dan timbangan pas untuk kebutuhan memasak keluarga di sekitar Gang Makam.',
    image: CATEGORY_FALLBACK_IMAGES['Galon & Minuman'],
    imageAlt: 'Gas LPG 3 kg segel resmi siap antar ke rumah',
    variants: [
      {id: 'lpg-3kg-tukar', label: 'Isi Ulang Tukar Tabung 3 kg', sku: '8997004', price: 23000, stock: 16, minStock: 5},
      {id: 'lpg-3kg-pasang', label: 'Gas LPG 3 kg + Pasang Regulator', sku: '8997005', price: 26000, stock: 10, minStock: 3},
    ],
  },

  // === SUSU & BAYI ===
  {
    id: 'susu-uht-full-cream',
    name: 'Susu UHT Full Cream 1 Liter',
    category: 'Susu & Bayi',
    unitSummary: 'Kotak 1 Liter',
    availability: 'Stok Tersedia',
    description:
      'Susu cair UHT Full Cream kemasan kotak keluarga 1 Liter untuk sarapan, kopi, atau kue.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Susu UHT Full Cream 1 liter',
    variants: [
      {id: 'susu-uht-1l', label: 'Kotak 1 Liter', sku: '8998001', price: 21500, stock: 22, minStock: 6, expiryDate: daysFromNowIso(90)},
    ],
  },
  {
    id: 'susu-uht-anak',
    name: 'Susu UHT Anak 200 ml (4 Kotak)',
    category: 'Susu & Bayi',
    unitSummary: 'Pack 4 Kotak',
    availability: 'Stok Tersedia',
    description:
      'Susu cair UHT rasa cokelat dan stroberi ukuran anak 200 ml isi 4 kotak untuk bekal sekolah.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Susu UHT anak 200 ml isi 4 kotak',
    variants: [
      {id: 'susu-uht-anak-4', label: 'Pack 4 Kotak (200 ml)', sku: '8998002', price: 20000, stock: 20, minStock: 6, expiryDate: daysFromNowIso(90)},
    ],
  },
  {
    id: 'susu-kental-manis',
    name: 'Susu Kental Manis Kaleng 370 gr',
    category: 'Susu & Bayi',
    unitSummary: 'Kaleng 370 gr',
    availability: 'Stok Tersedia',
    description:
      'Krimer kental manis kaleng 370 gr gurih manis untuk kopi susu, es campur, dan olesan roti.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Susu kental manis kaleng 370 gram',
    variants: [
      {id: 'kental-manis-kaleng', label: 'Kaleng 370 gr', sku: '8998003', price: 13500, stock: 26, minStock: 8, expiryDate: daysFromNowIso(210)},
    ],
  },
  {
    id: 'popok-celana-bayi',
    name: 'Popok Celana Bayi (Isi 20 pcs)',
    category: 'Susu & Bayi',
    unitSummary: 'Size M · Size L',
    availability: 'Stok Tersedia',
    description:
      'Popok celana bayi daya serap tinggi anti bocor dan lembut di kulit, tersedia ukuran M dan L isi 20 pcs.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Popok celana bayi isi 20 pcs',
    variants: [
      {id: 'popok-celana-m20', label: 'Size M (20 pcs)', sku: '8998004', price: 41000, stock: 14, minStock: 4},
      {id: 'popok-celana-l20', label: 'Size L (20 pcs)', sku: '8998005', price: 43000, stock: 12, minStock: 4},
    ],
  },
  {
    id: 'tisu-basah-bayi',
    name: 'Tisu Basah Bayi (2 Pack 50s)',
    category: 'Susu & Bayi',
    unitSummary: '2 Pack (100 Lembar)',
    availability: 'Stok Tersedia',
    description:
      'Tisu basah lembut bebas alkohol untuk membersihkan kulit sensitif bayi dan tangan.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Tisu basah bayi bebas alkohol',
    variants: [
      {id: 'tisu-basah-bayi-2', label: '2 Pack (50s)', sku: '8998006', price: 18000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(240)},
    ],
  },

  // === PERAWATAN DIRI ===
  {
    id: 'sabun-mandi-cair',
    name: 'Sabun Mandi Cair Refill 450 ml',
    category: 'Perawatan Diri',
    unitSummary: 'Pouch 450 ml',
    availability: 'Stok Tersedia',
    description:
      'Sabun mandi cair antibakteri wangi segar kemasan isi ulang 450 ml untuk kulit bersih lembut.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Sabun mandi cair refill 450 ml',
    variants: [
      {id: 'sabun-cair-450', label: 'Pouch 450 ml', sku: '8999001', price: 24500, stock: 18, minStock: 5, expiryDate: daysFromNowIso(365)},
    ],
  },
  {
    id: 'shampo-botol-pump',
    name: 'Shampo Botol Pump 340 ml',
    category: 'Perawatan Diri',
    unitSummary: 'Botol Pump 340 ml',
    availability: 'Stok Tersedia',
    description:
      'Shampo perawatan rambut anti ketombe dan rontok kemasan botol pump keluarga 340 ml.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Shampo botol pump 340 ml',
    variants: [
      {id: 'shampo-pump-340', label: 'Botol Pump 340 ml', sku: '8999002', price: 32000, stock: 14, minStock: 4, expiryDate: daysFromNowIso(365)},
    ],
  },
  {
    id: 'sabun-mandi-batang',
    name: 'Sabun Mandi Batang (Isi 3 pcs)',
    category: 'Perawatan Diri',
    unitSummary: 'Band 3 pcs',
    availability: 'Stok Tersedia',
    description:
      'Sabun mandi batang keluarga busa lembut wangi menyegarkan isi 3 batang.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Sabun mandi batang isi 3 pcs',
    variants: [
      {id: 'sabun-batang-3pcs', label: 'Band 3 pcs', sku: '8999003', price: 13500, stock: 24, minStock: 6},
    ],
  },
  {
    id: 'pasta-gigi-mint',
    name: 'Pasta Gigi Mint Besar 190 gr',
    category: 'Perawatan Diri',
    unitSummary: 'Tube 190 gr',
    availability: 'Stok Tersedia',
    description:
      'Pasta gigi mint ukuran keluarga 190 gr untuk perlindungan gigi berlubang dan napas segar.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Pasta gigi mint 190 gram',
    variants: [
      {id: 'pasta-gigi-190', label: 'Tube 190 gr', sku: '8999004', price: 14500, stock: 25, minStock: 6, expiryDate: daysFromNowIso(300)},
    ],
  },
  {
    id: 'sikat-gigi-lembut',
    name: 'Sikat Gigi Bulu Lembut (Isi 2 pcs)',
    category: 'Perawatan Diri',
    unitSummary: 'Pack 2 pcs',
    availability: 'Stok Tersedia',
    description:
      'Sikat gigi dewasa bulu halus nyaman di gusi dalam kemasan hemat isi 2 buah.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Sikat gigi bulu lembut isi 2 pcs',
    variants: [
      {id: 'sikat-gigi-isi2', label: 'Pack 2 pcs', sku: '8999005', price: 16000, stock: 16, minStock: 5},
    ],
  },

  // === KEBERSIHAN RUMAH ===
  {
    id: 'sabun-cuci-piring',
    name: 'Sabun Cuci Piring Ekstrak Jeruk 750 ml',
    category: 'Kebersihan',
    unitSummary: 'Pouch 750 ml',
    availability: 'Stok Tersedia',
    description:
      'Cairan pencuci piring ekstrak jeruk nipis ampuh hilangkan lemak membandel.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Sabun cuci piring 750 ml',
    variants: [
      {id: 'sabun-piring-750', label: 'Pouch 750 ml', sku: '8999101', price: 13500, stock: 25, minStock: 6},
    ],
  },
  {
    id: 'deterjen-cair-rumah',
    name: 'Deterjen Cair Pakaian 1,5 Liter',
    category: 'Kebersihan',
    unitSummary: 'Pouch 1,5 Liter',
    availability: 'Stok Tersedia',
    description:
      'Deterjen cair wangi bersih untuk cuci manual maupun mesin cuci.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Deterjen cair 1,5 Liter',
    variants: [
      {id: 'deterjen-1500', label: 'Pouch 1,5 Liter', sku: '8999102', price: 29000, stock: 14, minStock: 4},
    ],
  },
  {
    id: 'deterjen-bubuk-kiloan',
    name: 'Deterjen Bubuk Bersih 800 gr',
    category: 'Kebersihan',
    unitSummary: 'Bungkus 800 gr',
    availability: 'Stok Tersedia',
    description:
      'Deterjen bubuk konsentrat berbusa lembut angkat noda membandel dan wangi segar tahan lama.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Deterjen bubuk pakaian 800 gram',
    variants: [
      {id: 'deterjen-bubuk-800', label: 'Bungkus 800 gr', sku: '8999108', price: 18000, stock: 22, minStock: 5},
    ],
  },
  {
    id: 'pembersih-lantai-karbol',
    name: 'Pembersih Lantai Karbol 780 ml',
    category: 'Kebersihan',
    unitSummary: 'Pouch 780 ml',
    availability: 'Stok Tersedia',
    description:
      'Cairan pembersih lantai anti kuman wangi sereh/pinus agar lantai rumah bersih higienis.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Cairan pembersih lantai karbol 780 ml',
    variants: [
      {id: 'pel-lantai-780', label: 'Pouch 780 ml', sku: '8999104', price: 15500, stock: 18, minStock: 5},
    ],
  },
  {
    id: 'pewangi-pakaian-konsentrat',
    name: 'Pewangi Pelembut Pakaian 800 ml',
    category: 'Kebersihan',
    unitSummary: 'Pouch 800 ml',
    availability: 'Stok Tersedia',
    description:
      'Pewangi pelembut pakaian konsentrat sekali bilas tahan harum seharian.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Pewangi pelembut pakaian 800 ml',
    variants: [
      {id: 'pewangi-pakaian-800', label: 'Pouch 800 ml', sku: '8999105', price: 18500, stock: 16, minStock: 5},
    ],
  },

  // === OBAT RINGAN & P3K ===
  {
    id: 'minyak-kayu-putih-60',
    name: 'Minyak Kayu Putih 60 ml',
    category: 'Obat & P3K',
    unitSummary: 'Botol 60 ml',
    availability: 'Stok Tersedia',
    description:
      'Minyak kayu putih hangat alami untuk masuk angin, perut kembung, dan gigitan serangga.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Minyak kayu putih 60 ml',
    variants: [
      {id: 'kayu-putih-60ml', label: 'Botol 60 ml', sku: '8999201', price: 26000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(365)},
    ],
  },
  {
    id: 'jamu-masuk-angin',
    name: 'Jamu Herbal Masuk Angin',
    category: 'Obat & P3K',
    unitSummary: 'Box 5 Sachet',
    availability: 'Stok Tersedia',
    description:
      'Jamu herbal hangat pereda masuk angin, pegal, dan meriang untuk persediaan di rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Jamu herbal masuk angin',
    variants: [
      {id: 'tolak-angin-5sachet', label: 'Box 5 Sachet', sku: '8999202', price: 23000, stock: 22, minStock: 6, expiryDate: daysFromNowIso(240)},
    ],
  },
  {
    id: 'plester-luka-elastis',
    name: 'Plester Luka Elastis (10 Lembar)',
    category: 'Obat & P3K',
    unitSummary: '10 Lembar',
    availability: 'Stok Tersedia',
    description:
      'Plester luka elastis tahan air dengan bantalan antiseptik nyaman dipakai.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Plester luka elastis 10 lembar',
    variants: [
      {id: 'plester-luka-10pcs', label: 'Pack 10 Lembar', sku: '8999203', price: 10500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(365)},
    ],
  },
  {
    id: 'cairan-antiseptik-luka',
    name: 'Cairan Antiseptik Luka 30 ml',
    category: 'Obat & P3K',
    unitSummary: 'Botol 30 ml',
    availability: 'Stok Tersedia',
    description:
      'Larutan antiseptik pembersih luka ringan, lecet, dan goresan untuk P3K rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Cairan antiseptik luka 30 ml',
    variants: [
      {id: 'antiseptik-30ml', label: 'Botol 30 ml', sku: '8999204', price: 13500, stock: 16, minStock: 4, expiryDate: daysFromNowIso(300)},
    ],
  },
  {
    id: 'masker-medis-3ply',
    name: 'Masker Medis 3 Ply (10 pcs)',
    category: 'Obat & P3K',
    unitSummary: 'Pack 10 pcs',
    availability: 'Stok Tersedia',
    description:
      'Masker medis 3 lapis dengan tali telinga elastis yang nyaman untuk perlindungan harian.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Masker medis 3 ply isi 10',
    variants: [
      {id: 'masker-medis-10', label: 'Pack 10 pcs', sku: '8999205', price: 11000, stock: 20, minStock: 5, expiryDate: daysFromNowIso(365)},
    ],
  },

  // === ROKOK, KOREK & PERLENGKAPAN KASIR HARIAN ===
  {
    id: 'rokok-kretek-filter-12',
    name: 'Rokok Kretek Filter 12 Batang',
    category: 'Rokok & Korek',
    unitSummary: '1 Bungkus / 1 Slop',
    availability: 'Stok Tersedia',
    description:
      'Rokok kretek filter isi 12 batang berpita cukai resmi asli. Tersedia pembelian eceran per bungkus maupun 1 slop isi 10 bungkus.',
    image: '/src/assets/images/rokok_kretek_asli_1796171351480.jpg',
    imageAlt: 'Rokok kretek filter 12 batang berpita cukai resmi di rak Toko Dimas Jaya',
    variants: [
      {id: 'rokok-kretek-12-bks', label: '1 Bungkus (12 Batang)', sku: '8999301', price: 26000, stock: 45, minStock: 10},
      {id: 'rokok-kretek-12-slop', label: '1 Slop (10 Bungkus)', sku: '8999302', price: 255000, stock: 6, minStock: 2},
    ],
  },
  {
    id: 'rokok-filter-bold-16',
    name: 'Rokok Kretek Bold 16 Batang',
    category: 'Rokok & Korek',
    unitSummary: '1 Bungkus / 1 Slop',
    availability: 'Stok Tersedia',
    description:
      'Rokok kretek filter bold isi 16 batang bersegel cukai resmi. Rasa mantap khas kretek Indonesia, bisa beli per bungkus atau 1 slop.',
    image: '/src/assets/images/rokok_kretek_hitam_1796171352294.jpg',
    imageAlt: 'Rokok kretek bold 16 batang kemasan hitam gold berpita cukai asli',
    variants: [
      {id: 'rokok-bold-16-bks', label: '1 Bungkus (16 Batang)', sku: '8999303', price: 34000, stock: 36, minStock: 10},
      {id: 'rokok-bold-16-slop', label: '1 Slop (10 Bungkus)', sku: '8999304', price: 335000, stock: 5, minStock: 2},
    ],
  },
  {
    id: 'rokok-mild-slim-16',
    name: 'Rokok Filter Mild 16 Batang',
    category: 'Rokok & Korek',
    unitSummary: '1 Bungkus / 1 Slop',
    availability: 'Stok Tersedia',
    description:
      'Rokok filter mild slim isi 16 batang tarikan ringan berpita cukai resmi. Tersedia kemasan 1 bungkus dan 1 slop hemat.',
    image: '/src/assets/images/rokok_filter_mild_1796171352235.jpg',
    imageAlt: 'Rokok filter mild 16 batang kemasan putih silver asli di rak kasir',
    variants: [
      {id: 'rokok-mild-16-bks', label: '1 Bungkus (16 Batang)', sku: '8999305', price: 32000, stock: 40, minStock: 10},
      {id: 'rokok-mild-16-slop', label: '1 Slop (10 Bungkus)', sku: '8999306', price: 315000, stock: 5, minStock: 2},
    ],
  },
  {
    id: 'korek-api-gas-roda',
    name: 'Korek Api Gas Roda',
    category: 'Rokok & Korek',
    unitSummary: '1 Pcs Korek Gas',
    availability: 'Stok Tersedia',
    description:
      'Korek api gas saku model roda nyala stabil dan tahan lama, praktis untuk menyalakan rokok, kompor, atau lilin.',
    image: '/src/assets/images/korek_api_gas_1796171352741.jpg',
    imageAlt: 'Korek api gas warna-warni siap pakai di meja kasir warung',
    variants: [
      {id: 'korek-gas-pcs', label: '1 Pcs Korek Gas', sku: '8999307', price: 3000, stock: 60, minStock: 15},
    ],
  },
  {
    id: 'korek-api-kayu-pak',
    name: 'Korek Api Kayu Kotak (1 Pak)',
    category: 'Rokok & Korek',
    unitSummary: '1 Pak (10 Kotak)',
    availability: 'Stok Tersedia',
    description:
      'Korek api kayu klasik kemasan 1 pak isi 10 kotak kecil untuk kebutuhan dapur, tungku, dan obat nyamuk bakar.',
    image: '/src/assets/images/korek_api_gas_1796171352741.jpg',
    imageAlt: 'Korek api kayu kotak kemasan pak di rak kasir',
    variants: [
      {id: 'korek-kayu-pak', label: '1 Pak (10 Kotak)', sku: '8999308', price: 6000, stock: 30, minStock: 8},
    ],
  },
  {
    id: 'obat-nyamuk-bakar-jumbo',
    name: 'Obat Nyamuk Bakar Jumbo',
    category: 'Kebersihan',
    unitSummary: '1 Kotak (10 Lingkar)',
    availability: 'Stok Tersedia',
    description:
      'Obat nyamuk bakar ukuran jumbo tahan lama hingga semalaman penuh, efektif mengusir nyamuk di teras dan ruangan rumah.',
    image: '/src/assets/images/perlengkapan_kasir_harian_1796171353181.jpg',
    imageAlt: 'Obat nyamuk bakar jumbo kemasan kotak di rak Toko Dimas Jaya',
    variants: [
      {id: 'obat-nyamuk-bakar-kotak', label: '1 Kotak (10 Lingkar)', sku: '8999106', price: 9000, stock: 28, minStock: 6, expiryDate: daysFromNowIso(365)},
    ],
  },
  {
    id: 'tisu-wajah-lembut-200',
    name: 'Tisu Wajah Lembut 200 Sheets',
    category: 'Perawatan Diri',
    unitSummary: 'Soft Pack 200 Sheets',
    availability: 'Stok Tersedia',
    description:
      'Tisu wajah 2 ply lembut dan higienis isi 200 lembar untuk meja makan, kamar tidur, maupun perjalanan.',
    image: '/src/assets/images/perlengkapan_kasir_harian_1796171353181.jpg',
    imageAlt: 'Tisu wajah lembut 200 sheets di rak perlengkapan harian',
    variants: [
      {id: 'tisu-wajah-200', label: 'Soft Pack 200 Sheets', sku: '8999006', price: 15000, stock: 24, minStock: 6},
    ],
  },
  {
    id: 'baterai-alkaline-aa-4pcs',
    name: 'Baterai Alkaline AA (Isi 4 pcs)',
    category: 'Kebersihan',
    unitSummary: '1 Pack (4 pcs)',
    availability: 'Stok Tersedia',
    description:
      'Baterai alkaline ukuran AA isi 4 pcs daya tahan lama untuk remote TV, jam dinding, senter, dan mainan anak.',
    image: '/src/assets/images/perlengkapan_kasir_harian_1796171353181.jpg',
    imageAlt: 'Baterai alkaline AA isi 4 pcs untuk kebutuhan harian rumah tangga',
    variants: [
      {id: 'baterai-aa-4pcs', label: '1 Pack (4 pcs)', sku: '8999107', price: 26500, stock: 18, minStock: 5},
    ],
  },
];

export const ROLE_HIERARCHY_LEVEL: Record<DivisionRole, string> = {
  PEMILIK: 'Pemilik Utama',
  DIREKTUR: 'Pengelola Harian',
  KEUANGAN: 'Bagian Keuangan',
  KASIR: 'Bagian Kasir',
  GUDANG: 'Bagian Gudang',
  KURIR: 'Kurir Antar',
  PEMASOK: 'Pemasok Barang',
};

export const ROLE_LABELS: Record<DivisionRole, string> = {
  PEMILIK: 'Pemilik Warung',
  DIREKTUR: 'Pengelola Harian',
  KASIR: 'Kasir Toko',
  GUDANG: 'Gudang & Stok',
  PEMASOK: 'Pemasok Barang',
  KURIR: 'Kurir Antar',
  KEUANGAN: 'Keuangan & Kasbon',
};

export const ROLE_SCOPE_DESCRIPTIONS: Record<DivisionRole, string> = {
  PEMILIK:
    'Akses penuh untuk melihat omzet, laba produk, mengatur pengelola & staf, pengaturan QRIS/WA, serta catatan audit toko.',
  DIREKTUR:
    'Membantu pemilik mengawasi operasional harian (Kasir, Gudang, Pemasok, Kurir, Keuangan), menyetujui retur/komplain, dan mengelola akun staf.',
  KASIR:
    'Melayani transaksi meja kasir (POS), buka/tutup shift laci tunai, verifikasi pembayaran masuk, setoran COD, dan cicilan kasbon pelanggan.',
  GUDANG:
    'Mengelola stok fisik, edit harga & kedaluwarsa, opname, label harga rak, penyiapan pesanan online, penerimaan barang pemasok, dan barang retur.',
  PEMASOK:
    'Melihat daftar barang menipis, mengirim catatan suplai ke toko, dan memantau status pembayaran tagihan suplainya.',
  KURIR:
    'Mengantar pesanan COD, memperbarui posisi & bukti antar barang, kirim notifikasi WA ke pembeli, serta mencatat setoran uang COD ke kasir.',
  KEUANGAN:
    'Mengelola buku kas masuk/keluar, menerima setoran tunai COD kurir, memantau cicilan kasbon warga, dan pelunasan tagihan pemasok.',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  MENUNGGU: 'Menunggu Konfirmasi',
  DISIAPKAN: 'Sedang Disiapkan',
  DIANTAR: 'Sedang Diantar',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  BELUM_BAYAR: 'Bayar Saat Terima / di Toko',
  MENUNGGU_QRIS: 'Menunggu Pembayaran QRIS',
  LUNAS: 'Lunas',
  KASBON: 'Kasbon / Bon Warga',
};

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  BARANG_RUSAK: 'Barang Rusak / Pecah',
  KURANG_ITEM: 'Jumlah / Item Kurang',
  SALAH_VARIAN: 'Salah Barang / Kemasan',
  KEDALUWARSA: 'Mendekati / Lewat Kedaluwarsa',
  LAINNYA: 'Kendala Lainnya',
};

export const COMPLAINT_RESOLUTION_LABELS: Record<ComplaintResolution, string> = {
  GANTI_BARANG: 'Tukar / Ganti Barang Baru',
  REFUND_DANA: 'Pengembalian Dana (Refund)',
  POTONG_TAGIHAN: 'Potong Tagihan / Saldo',
};

export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  BARU: 'Laporan Masuk',
  DIPROSES: 'Sedang Dicek Toko',
  DISETUJUI: 'Disetujui (Proses Ganti/Refund)',
  SELESAI: 'Selesai Ditangani',
  DITOLAK: 'Tidak Disetujui',
};

export const DELIVERY_CHECKPOINT_LABELS: Record<
  DeliveryCheckpoint,
  {label: string; progress: number}
> = {
  PERSIAPAN_TOKO: {label: 'Disiapkan di Toko Dimas Jaya', progress: 20},
  MENUJU_LOKASI: {label: 'Kurir Dalam Perjalanan (Gang Makam)', progress: 55},
  DEKAT_TUJUAN: {label: 'Kurir Sudah Dekat Rumah Tujuan', progress: 85},
  SUDAH_TIBA: {label: 'Kurir Sudah Tiba / Barang Diterima', progress: 100},
};

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface DeliveryFeeCalculation {
  distanceKm: number | null;
  effectiveZone: DeliveryZone;
  forcedOutsideByDistance: boolean;
  outOfRange: boolean;
  localRadiusKm: number;
  maxRadiusKm: number;
  zoneBaseFee: number;
  zoneFreeMin: number;
  freeDelivery: boolean;
  freeDeliveryShortfall: number;
  freeDeliveryProgress: number;
  deliveryFee: number;
}

export function computeDeliveryFeeSummary(params: {
  deliveryMethod: 'cod' | 'pickup' | 'instore';
  subtotal: number;
  settings: Pick<
    StoreSettings,
    | 'deliveryFee'
    | 'freeDeliveryMin'
    | 'outsideDeliveryFee'
    | 'outsideFreeDeliveryMin'
    | 'localDeliveryRadiusKm'
    | 'maxDeliveryRadiusKm'
    | 'storeCoords'
  >;
  requestedZone?: DeliveryZone | string | null;
  customerCoords?: GeoPoint | null;
}): DeliveryFeeCalculation {
  const localRadiusKm =
    typeof params.settings.localDeliveryRadiusKm === 'number' &&
    params.settings.localDeliveryRadiusKm > 0
      ? params.settings.localDeliveryRadiusKm
      : 1.5;
  const maxRadiusKm =
    typeof params.settings.maxDeliveryRadiusKm === 'number' &&
    params.settings.maxDeliveryRadiusKm >= 0
      ? params.settings.maxDeliveryRadiusKm
      : 7;

  const distanceKm =
    params.settings.storeCoords && params.customerCoords
      ? haversineDistanceKm(params.settings.storeCoords, params.customerCoords)
      : null;

  const forcedOutsideByDistance = distanceKm !== null && distanceKm > localRadiusKm;
  const effectiveZone: DeliveryZone = forcedOutsideByDistance
    ? 'LUAR_GANG_MAKAM'
    : params.requestedZone === 'LUAR_GANG_MAKAM'
      ? 'LUAR_GANG_MAKAM'
      : 'SEKITAR_GANG_MAKAM';

  const outOfRange =
    params.deliveryMethod === 'cod' &&
    maxRadiusKm > 0 &&
    distanceKm !== null &&
    distanceKm > maxRadiusKm;

  const localFee = Math.max(0, Math.round(params.settings.deliveryFee ?? 5000));
  const localFreeMin = Math.max(0, Math.round(params.settings.freeDeliveryMin ?? 50000));
  const outsideFee = Math.max(
    0,
    Math.round(params.settings.outsideDeliveryFee ?? Math.max(localFee, 10000))
  );
  const outsideFreeMin = Math.max(
    0,
    Math.round(params.settings.outsideFreeDeliveryMin ?? 150000)
  );

  const zoneBaseFee = effectiveZone === 'LUAR_GANG_MAKAM' ? outsideFee : localFee;
  const zoneFreeMin = effectiveZone === 'LUAR_GANG_MAKAM' ? outsideFreeMin : localFreeMin;

  if (params.deliveryMethod !== 'cod') {
    return {
      distanceKm,
      effectiveZone,
      forcedOutsideByDistance,
      outOfRange: false,
      localRadiusKm,
      maxRadiusKm,
      zoneBaseFee: 0,
      zoneFreeMin: 0,
      freeDelivery: true,
      freeDeliveryShortfall: 0,
      freeDeliveryProgress: 100,
      deliveryFee: 0,
    };
  }

  const freeDelivery = zoneFreeMin > 0 && params.subtotal >= zoneFreeMin;
  const freeDeliveryShortfall = zoneFreeMin > 0 ? Math.max(0, zoneFreeMin - params.subtotal) : 0;
  const freeDeliveryProgress =
    zoneFreeMin > 0 ? Math.min(100, Math.round((params.subtotal / zoneFreeMin) * 100)) : 0;

  return {
    distanceKm,
    effectiveZone,
    forcedOutsideByDistance,
    outOfRange,
    localRadiusKm,
    maxRadiusKm,
    zoneBaseFee,
    zoneFreeMin,
    freeDelivery,
    freeDeliveryShortfall,
    freeDeliveryProgress,
    deliveryFee: freeDelivery ? 0 : zoneBaseFee,
  };
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export interface StoreOpenStatus {
  isOpen: boolean;
  statusLabel: string;
  hoursLabel: string;
  daysLabel: string;
  currentWibTime: string;
}

export function parseStoreOpenStatus(hours?: string, daysOpen?: string): StoreOpenStatus {
  const hoursLabel = (hours || '06.30 – 21.00 WIB').trim();
  const daysLabel = (daysOpen || 'Buka Setiap Hari (Senin – Minggu)').trim();
  const nowUtcMs = Date.now();
  const wibDate = new Date(nowUtcMs + 7 * 60 * 60 * 1000);
  const wibHour = wibDate.getUTCHours();
  const wibMin = wibDate.getUTCMinutes();
  const wibDay = wibDate.getUTCDay(); // 0=Min .. 6=Sab
  const currentMins = wibHour * 60 + wibMin;
  const currentWibTime = `${String(wibHour).padStart(2, '0')}.${String(wibMin).padStart(2, '0')} WIB`;

  if (/tutup sementara|libur/i.test(hoursLabel) || /tutup sementara|libur/i.test(daysLabel)) {
    return {isOpen: false, statusLabel: 'Sedang Tutup', hoursLabel, daysLabel, currentWibTime};
  }

  let dayAllowed = true;
  if (/senin\s*[-–]\s*sabtu/i.test(daysLabel) && wibDay === 0) {
    dayAllowed = false;
  } else if (/senin\s*[-–]\s*jumat/i.test(daysLabel) && (wibDay === 0 || wibDay === 6)) {
    dayAllowed = false;
  }

  const timeMatch = hoursLabel.match(/(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/);
  if (!timeMatch) {
    return {
      isOpen: dayAllowed,
      statusLabel: dayAllowed ? 'Buka Sekarang' : 'Sedang Tutup',
      hoursLabel,
      daysLabel,
      currentWibTime,
    };
  }

  const openMins = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
  const closeMins = Number(timeMatch[3]) * 60 + Number(timeMatch[4]);
  const withinHours =
    closeMins >= openMins
      ? currentMins >= openMins && currentMins <= closeMins
      : currentMins >= openMins || currentMins <= closeMins;

  const isOpen = dayAllowed && withinHours;
  return {
    isOpen,
    statusLabel: isOpen ? 'Buka Sekarang' : 'Sedang Tutup',
    hoursLabel,
    daysLabel,
    currentWibTime,
  };
}

export function buildOrderVerificationCode(order: {
  orderNumber: string;
  createdAt?: string;
  total: number;
}): string {
  const seed = `${order.orderNumber}|${order.createdAt || ''}|${Math.round(order.total)}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  return `VER-${order.orderNumber}-${code}`;
}

export function formatReceiptTaxLabel(isPkp?: boolean): string {
  return isPkp ? 'PKP · Harga Termasuk PPN 11%' : 'Non-PKP · Tidak Memungut PPN';
}

export function maskPhoneCode(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  return `${digits.slice(0, 4)}*****${digits.slice(-3)}`;
}

export function formatReceiptDateTime(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function computePkpTaxBreakdown(totalAmount: number): {dpp: number; ppn: number} {
  const total = Math.max(0, Math.round(Number(totalAmount) || 0));
  const dpp = Math.round(total / 1.11);
  return {
    dpp,
    ppn: Math.max(0, total - dpp),
  };
}

export const LEDGER_OPERATIONAL_CATEGORIES = [
  'Kulakan Barang',
  'Plastik & Kemasan',
  'Gaji Karyawan',
  'Listrik & Air',
  'Bensin Kurir',
  'Sewa & Perawatan',
  'Operasional Toko',
  'Modal Tambahan',
] as const;

export const APPROVAL_ACTION_LABELS: Record<
  'HAPUS_KAS' | 'BATAL_ORDER' | 'KOREKSI_STOK_BESAR' | 'OVERRIDE_KASBON',
  string
> = {
  HAPUS_KAS: 'Hapus Catatan Kas',
  BATAL_ORDER: 'Pembatalan Transaksi / Order',
  KOREKSI_STOK_BESAR: 'Penyesuaian / Catat Rusak Stok Besar',
  OVERRIDE_KASBON: 'Tambah Kasbon Melebihi Limit',
};

export function getVariantStockGrams(variant: {stock: number; stockGrams?: number}): number {
  if (typeof variant.stockGrams === 'number' && Number.isFinite(variant.stockGrams)) {
    return Math.max(0, Math.round(variant.stockGrams));
  }
  return Math.max(0, Math.round((variant.stock || 0) * 1000));
}

export function setVariantStockGrams(
  variant: {stock: number; stockGrams?: number},
  nextGrams: number
): void {
  const clamped = Math.max(0, Math.round(nextGrams));
  variant.stockGrams = clamped;
  variant.stock = clamped > 0 ? Math.max(1, Math.floor(clamped / 1000)) : 0;
}

export function getExpiryDaysRemaining(expiryDate?: string): number | null {
  const raw = (expiryDate || '').trim();
  if (!raw) return null;
  const isoDayMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDayMatch) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const expStart = new Date(
      Number(isoDayMatch[1]),
      Number(isoDayMatch[2]) - 1,
      Number(isoDayMatch[3])
    ).getTime();
    return Math.round((expStart - todayStart) / (1000 * 60 * 60 * 24));
  }
  const ts = new Date(raw).getTime();
  if (!Number.isFinite(ts)) return null;
  return Math.floor((ts - Date.now()) / (1000 * 60 * 60 * 24));
}

export function isVariantDiscounted(
  variant?: Pick<ProductVariant, 'price' | 'compareAtPrice'> | null
): boolean {
  return Boolean(
    variant &&
      typeof variant.compareAtPrice === 'number' &&
      Number.isFinite(variant.compareAtPrice) &&
      variant.compareAtPrice > variant.price
  );
}

export function getVariantDiscountPercent(
  variant?: Pick<ProductVariant, 'price' | 'compareAtPrice'> | null
): number {
  if (!variant || !isVariantDiscounted(variant) || !variant.compareAtPrice) return 0;
  return Math.max(
    1,
    Math.round(((variant.compareAtPrice - variant.price) / variant.compareAtPrice) * 100)
  );
}

export function getDiscountReasonBadge(reason?: VariantDiscountReason): {
  label: string;
  shortLabel: string;
  tone: 'expiry' | 'drop' | 'promo';
} {
  if (reason === 'NEAR_EXPIRY') {
    return {
      label: 'Cuci Gudang · Dekat Kadaluarsa',
      shortLabel: 'Dekat Exp',
      tone: 'expiry',
    };
  }
  if (reason === 'PRICE_DROP') {
    return {
      label: 'Harga Sedang Turun',
      shortLabel: 'Harga Turun',
      tone: 'drop',
    };
  }
  return {
    label: 'Promo Toko',
    shortLabel: 'Promo',
    tone: 'promo',
  };
}

export const WAREHOUSE_UNIT_GROUP_LABELS: Record<WarehouseUnitOptionGroup, string> = {
  SEGAR_IKAT: 'Sayur, Ikat & Segar',
  ECERAN_SATUAN: 'Eceran, Lembar & Pcs',
  GROSIR_DUS: 'Grosir, Pak & Dus',
};

export const DEFAULT_WAREHOUSE_UNIT_SETTINGS: WarehouseUnitSettings =
  DEFAULT_STORE_SETTINGS.unitSettings!;

export const WARUNG_UNIT_GROUPS: {group: string; labels: string[]}[] = [
  {
    group: 'Sayur & Pasar',
    labels: ['1 Ikat', '1 Sisir', '1 Papan', '1 Potong', '1 Buah'],
  },
  {
    group: 'Eceran / Harian',
    labels: ['1 Pcs', '1 Lembar', '1 Bungkus', '1 Sachet', '1 Botol', '1 Kaleng'],
  },
  {
    group: 'Grosir / Pak',
    labels: ['1 Renceng', '1 Pak', '1 Kotak', '1 Slop', '1 Dus', '1 Karung'],
  },
];

export function resolveWarehouseUnitSettings(
  raw?: Partial<WarehouseUnitSettings> | null
): WarehouseUnitSettings {
  const base = DEFAULT_WAREHOUSE_UNIT_SETTINGS;
  if (!raw || typeof raw !== 'object') {
    return {
      defaultSellingMode: base.defaultSellingMode,
      defaultMinStock: base.defaultMinStock,
      options: base.options.map((o) => ({...o})),
    };
  }
  const rawList = Array.isArray(raw.options) ? raw.options : [];
  const validGroups = new Set<WarehouseUnitOptionGroup>([
    'SEGAR_IKAT',
    'ECERAN_SATUAN',
    'GROSIR_DUS',
  ]);
  const sanitized = rawList
    .filter((o): o is WarehouseUnitOption => Boolean(o && typeof o === 'object' && o.label))
    .slice(0, 40)
    .map((o, idx) => {
      const label = String(o.label).trim().slice(0, 36);
      const shortUnit =
        String(o.shortUnit || '')
          .trim()
          .toLowerCase()
          .slice(0, 14) || extractShortUnitWord(label);
      const group: WarehouseUnitOptionGroup = validGroups.has(o.group)
        ? o.group
        : 'ECERAN_SATUAN';
      const defaultContentQty =
        typeof o.defaultContentQty === 'number' &&
        Number.isFinite(o.defaultContentQty) &&
        o.defaultContentQty >= 2
          ? Math.min(1000, Math.round(o.defaultContentQty))
          : undefined;
      const defaultMinStock =
        typeof o.defaultMinStock === 'number' &&
        Number.isFinite(o.defaultMinStock) &&
        o.defaultMinStock >= 0
          ? Math.min(500, Math.round(o.defaultMinStock))
          : undefined;
      return {
        id:
          String(o.id || '')
            .trim()
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 32) || `unit-${idx + 1}`,
        label,
        shortUnit,
        group,
        enabled: o.enabled !== false,
        defaultContentQty,
        defaultMinStock,
        isBuiltIn: Boolean(o.isBuiltIn),
      };
    });

  return {
    defaultSellingMode: raw.defaultSellingMode === 'TIMBANG' ? 'TIMBANG' : 'UNIT',
    defaultMinStock:
      typeof raw.defaultMinStock === 'number' && Number.isFinite(raw.defaultMinStock)
        ? Math.max(0, Math.min(200, Math.round(raw.defaultMinStock)))
        : base.defaultMinStock,
    options: sanitized.length > 0 ? sanitized : base.options.map((o) => ({...o})),
  };
}

export type ProductSellingMode = 'TIMBANG' | 'IKAT_SEGAR' | 'KEMASAN';

export function getProductSellingMode(product: Pick<Product, 'sellByWeight' | 'variants'>): ProductSellingMode {
  if (product.sellByWeight) return 'TIMBANG';
  const joinedLabels = product.variants.map((v) => v.label.toLowerCase()).join(' ');
  if (/(ikat|sisir|papan|potong|buah)/.test(joinedLabels)) {
    return 'IKAT_SEGAR';
  }
  return 'KEMASAN';
}

export function extractShortUnitWord(
  label?: string,
  unitOptions?: WarehouseUnitOption[]
): string {
  const norm = (label || '').trim().toLowerCase();
  if (!norm) return 'unit';
  if (Array.isArray(unitOptions)) {
    const exactMatch = unitOptions.find((o) => o.label.trim().toLowerCase() === norm);
    if (exactMatch?.shortUnit) return exactMatch.shortUnit;
    const partialMatch = unitOptions.find(
      (o) => o.shortUnit && norm.includes(o.shortUnit.trim().toLowerCase())
    );
    if (partialMatch?.shortUnit) return partialMatch.shortUnit;
  }
  if (norm.includes('ikat')) return 'ikat';
  if (norm.includes('lembar')) return 'lembar';
  if (norm.includes('lusin')) return 'lsn';
  if (norm.includes('kodi')) return 'kodi';
  if (norm.includes('krat')) return 'krat';
  if (norm.includes('bal')) return 'bal';
  if (norm.includes('sisir')) return 'sisir';
  if (norm.includes('papan')) return 'papan';
  if (norm.includes('potong')) return 'ptg';
  if (norm.includes('buah')) return 'buah';
  if (norm.includes('pcs')) return 'pcs';
  if (norm.includes('bungkus')) return 'bks';
  if (norm.includes('sachet')) return 'sch';
  if (norm.includes('renceng')) return 'rcg';
  if (norm.includes('botol')) return 'btl';
  if (norm.includes('kaleng')) return 'klg';
  if (norm.includes('kotak') || norm.includes('box')) return 'ktk';
  if (norm.includes('slop')) return 'slop';
  if (norm.includes('dus')) return 'dus';
  if (norm.includes('karung')) return 'krg';
  if (norm.includes('galon')) return 'gln';
  if (norm.includes('tabung')) return 'tbg';
  if (norm.includes('loyang')) return 'lyg';
  if (norm.includes('pouch')) return 'pch';
  if (norm.includes('pack') || norm.includes('pak')) return 'pak';
  if (norm.includes('tube')) return 'tube';
  if (norm.includes('band')) return 'band';
  return 'unit';
}

export function formatStockCountWithUnit(
  stock: number,
  variantLabel?: string,
  unitOptions?: WarehouseUnitOption[]
): string {
  return `${stock} ${extractShortUnitWord(variantLabel, unitOptions)}`;
}

export function getRecommendedExpiryDiscountPct(daysLeft: number | null): number {
  if (daysLeft === null) return 10;
  if (daysLeft <= 2) return 30;
  if (daysLeft <= 5) return 20;
  if (daysLeft <= 14) return 15;
  return 10;
}

export function migrateCatalogProductsToSeed(
  existingProducts: Product[],
  seededProducts: Product[]
): Product[] {
  const deprecatedSet = new Set(DEPRECATED_BUNDLED_PRODUCT_IDS);
  const seededIds = new Set(seededProducts.map((p) => p.id));
  const cleanExisting = existingProducts.filter((p) => !deprecatedSet.has(p.id));
  const existingMap = new Map(cleanExisting.map((p) => [p.id, p]));

  const customProducts = cleanExisting.filter((p) => !seededIds.has(p.id));
  const migratedSeeded: Product[] = [];

  for (const seedProduct of seededProducts) {
    const existing = existingMap.get(seedProduct.id);
    if (!existing) {
      migratedSeeded.push({
        ...seedProduct,
        variants: seedProduct.variants.map((v) => ({...v})),
      });
      continue;
    }

    // Migrate legacy weighed leafy greens (kangkung-kg / bayam-kg) to per ikat
    const isLegacyWeighedLeafy =
      !seedProduct.sellByWeight &&
      Boolean(existing.sellByWeight) &&
      existing.variants.some((v) => v.id === 'kangkung-kg' || v.id === 'bayam-kg');
    if (isLegacyWeighedLeafy) {
      migratedSeeded.push({
        ...seedProduct,
        variants: seedProduct.variants.map((v) => ({...v})),
      });
      continue;
    }

    if (seedProduct.sellByWeight && seedProduct.pricePerKg) {
      const seedVar = seedProduct.variants[0];
      const existingFirst = existing.variants[0];
      const effectivePricePerKg =
        existing.sellByWeight && existing.pricePerKg && existing.pricePerKg >= 500
          ? existing.pricePerKg
          : seedProduct.pricePerKg;
      const effectiveStockGrams =
        existing.sellByWeight && existingFirst && typeof existingFirst.stockGrams === 'number'
          ? Math.max(0, Math.round(existingFirst.stockGrams))
          : getVariantStockGrams(seedVar);
      const nextVar = {
        ...seedVar,
        price: effectivePricePerKg,
        costPrice: existingFirst?.costPrice ?? seedVar.costPrice,
        stockGrams: effectiveStockGrams,
        stock: effectiveStockGrams > 0 ? Math.max(1, Math.floor(effectiveStockGrams / 1000)) : 0,
      };
      const updatedName =
        existing.name === 'Gula Pasir & Gula Aren' ? seedProduct.name : existing.name;
      migratedSeeded.push({
        ...existing,
        name: updatedName,
        unitSummary: seedProduct.unitSummary,
        description: seedProduct.description,
        sellByWeight: true,
        pricePerKg: effectivePricePerKg,
        image:
          !existing.image || existing.image === CATEGORY_FALLBACK_IMAGES['Sayur & Buah']
            ? seedProduct.image
            : existing.image,
        imageAlt: seedProduct.imageAlt,
        variants: [nextVar],
      });
      continue;
    }

    const updatedVariants = existing.variants.map((ev) => {
      const seedVar = seedProduct.variants.find((sv) => sv.id === ev.id);
      if (!seedVar) return ev;
      return {
        ...ev,
        sku: ev.sku || seedVar.sku,
        expiryDate: ev.expiryDate || seedVar.expiryDate,
        costPrice: ev.costPrice === undefined ? seedVar.costPrice : ev.costPrice,
        compareAtPrice: ev.compareAtPrice,
        discountReason: ev.discountReason,
        discountNote: ev.discountNote,
      };
    });
    const updatedName =
      existing.name.includes(' & ') || /paket/i.test(existing.name)
        ? seedProduct.name
        : existing.name;
    migratedSeeded.push({
      ...existing,
      name: updatedName,
      variants: updatedVariants,
    });
  }

  return [...customProducts, ...migratedSeeded];
}

function cleanText(val: unknown, fallback: string, maxLen: number, allowEmpty = false): string {
  if (val === undefined || val === null) return fallback;
  const trimmed = String(val).trim().slice(0, maxLen);
  if (!trimmed && !allowEmpty) return fallback;
  return trimmed;
}

export function resolveStorefrontContent(
  raw?: Partial<StorefrontContentConfig> | null
): StorefrontContentConfig {
  const base = DEFAULT_STOREFRONT_CONTENT;
  if (!raw || typeof raw !== 'object') {
    return {
      ...base,
      highlights: base.highlights.map((h) => ({...h})),
      orderGuideSteps: base.orderGuideSteps.map((s) => ({...s})),
      testimonials: base.testimonials.map((t) => ({...t})),
    };
  }
  return {
    heroKicker: cleanText(raw.heroKicker, base.heroKicker, 140),
    heroTitle: cleanText(raw.heroTitle, base.heroTitle, 140),
    heroDescription: cleanText(raw.heroDescription, base.heroDescription, 420),
    heroSearchPlaceholder: cleanText(raw.heroSearchPlaceholder, base.heroSearchPlaceholder, 100),
    heroPrimaryCta: cleanText(raw.heroPrimaryCta, base.heroPrimaryCta, 50),
    heroSecondaryCta: cleanText(raw.heroSecondaryCta, base.heroSecondaryCta, 50),
    heroPhotoLabel: cleanText(raw.heroPhotoLabel, base.heroPhotoLabel || '', 140, true),
    showQuickCategories:
      raw.showQuickCategories === undefined ? base.showQuickCategories : Boolean(raw.showQuickCategories),
    quickCategoriesTitle: cleanText(raw.quickCategoriesTitle, base.quickCategoriesTitle, 80),
    quickCategoriesSubtitle: cleanText(raw.quickCategoriesSubtitle, base.quickCategoriesSubtitle, 180),
    showHighlights:
      raw.showHighlights === undefined ? base.showHighlights : Boolean(raw.showHighlights),
    highlights: Array.isArray(raw.highlights)
      ? raw.highlights
          .slice(0, 8)
          .filter((h): h is StoreHighlightItem => Boolean(h && typeof h === 'object'))
          .map((h, idx) => ({
            id:
              String(h.id || '')
                .trim()
                .replace(/[^a-zA-Z0-9_-]/g, '')
                .slice(0, 40) || `hl-${idx + 1}`,
            title: cleanText(h.title, `Keunggulan ${idx + 1}`, 80),
            detail: cleanText(h.detail, '', 220, true),
          }))
      : base.highlights.map((h) => ({...h})),
    catalogBadge: cleanText(raw.catalogBadge, base.catalogBadge, 100),
    catalogTitle: cleanText(raw.catalogTitle, base.catalogTitle, 140),
    catalogSearchPlaceholder: cleanText(
      raw.catalogSearchPlaceholder,
      base.catalogSearchPlaceholder,
      100
    ),
    locationBadge: cleanText(raw.locationBadge, base.locationBadge, 100),
    locationTitle: cleanText(raw.locationTitle, base.locationTitle, 120, true),
    showOrderGuide:
      raw.showOrderGuide === undefined ? base.showOrderGuide : Boolean(raw.showOrderGuide),
    orderGuideBadge: cleanText(raw.orderGuideBadge, base.orderGuideBadge, 100),
    orderGuideTitle: cleanText(raw.orderGuideTitle, base.orderGuideTitle, 120),
    orderGuideSteps: Array.isArray(raw.orderGuideSteps)
      ? raw.orderGuideSteps
          .slice(0, 8)
          .filter((s): s is StoreOrderStepItem => Boolean(s && typeof s === 'object'))
          .map((s, idx) => ({
            id:
              String(s.id || '')
                .trim()
                .replace(/[^a-zA-Z0-9_-]/g, '')
                .slice(0, 40) || `step-${idx + 1}`,
            title: cleanText(s.title, `Langkah ${idx + 1}`, 80),
            text: cleanText(s.text, '', 240, true),
          }))
      : base.orderGuideSteps.map((s) => ({...s})),
    returnPolicyNote: cleanText(raw.returnPolicyNote, base.returnPolicyNote, 240),
    showTestimonials:
      raw.showTestimonials === undefined ? base.showTestimonials : Boolean(raw.showTestimonials),
    testimonialsBadge: cleanText(raw.testimonialsBadge, base.testimonialsBadge, 100),
    testimonialsTitle: cleanText(raw.testimonialsTitle, base.testimonialsTitle, 120),
    testimonials: Array.isArray(raw.testimonials)
      ? raw.testimonials
          .slice(0, 6)
          .filter((t): t is StoreTestimonialItem => Boolean(t && typeof t === 'object'))
          .map((t, idx) => ({
            id:
              String(t.id || '')
                .trim()
                .replace(/[^a-zA-Z0-9_-]/g, '')
                .slice(0, 40) || `testi-${idx + 1}`,
            customerName: cleanText(t.customerName, `Warga ${idx + 1}`, 40),
            areaOrNote: cleanText(t.areaOrNote, '', 60, true),
            quote: cleanText(t.quote, '', 260, true),
          }))
          .filter((t) => t.quote.length > 0)
      : base.testimonials.map((t) => ({...t})),
    showGallery: raw.showGallery === undefined ? base.showGallery : Boolean(raw.showGallery),
    galleryBadge: cleanText(raw.galleryBadge, base.galleryBadge, 100),
    galleryTitle: cleanText(raw.galleryTitle, base.galleryTitle, 140),
    footerServiceNote: cleanText(raw.footerServiceNote, base.footerServiceNote, 160),
    footerPaymentNote: cleanText(raw.footerPaymentNote, base.footerPaymentNote, 160),
    addressPlaceholder: cleanText(raw.addressPlaceholder, base.addressPlaceholder, 140),
  };
}

export function sanitizeStorefrontContent(
  incoming: unknown,
  existing?: StorefrontContentConfig | null
): StorefrontContentConfig {
  const current = resolveStorefrontContent(existing);
  if (!incoming || typeof incoming !== 'object') {
    return current;
  }
  const raw = incoming as Record<string, unknown>;

  const nextHighlights = Array.isArray(raw.highlights)
    ? raw.highlights
        .slice(0, 8)
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map((h, idx) => ({
          id:
            String(h.id || '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 40) || `hl-${idx + 1}`,
          title: String(h.title || '').trim().slice(0, 80),
          detail: String(h.detail || '').trim().slice(0, 220),
        }))
        .filter((h) => h.title.length > 0)
    : current.highlights;

  const nextOrderSteps = Array.isArray(raw.orderGuideSteps)
    ? raw.orderGuideSteps
        .slice(0, 8)
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s, idx) => ({
          id:
            String(s.id || '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 40) || `step-${idx + 1}`,
          title: String(s.title || '').trim().slice(0, 80),
          text: String(s.text || '').trim().slice(0, 240),
        }))
        .filter((s) => s.title.length > 0)
    : current.orderGuideSteps;

  const nextTestimonials = Array.isArray(raw.testimonials)
    ? raw.testimonials
        .slice(0, 6)
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .map((t, idx) => ({
          id:
            String(t.id || '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '')
              .slice(0, 40) || `testi-${idx + 1}`,
          customerName: String(t.customerName || '').trim().slice(0, 40),
          areaOrNote: String(t.areaOrNote || '').trim().slice(0, 60),
          quote: String(t.quote || '').trim().slice(0, 260),
        }))
        .filter((t) => t.customerName.length > 0 && t.quote.length > 0)
    : current.testimonials;

  return {
    heroKicker: cleanText(raw.heroKicker, current.heroKicker, 140),
    heroTitle: cleanText(raw.heroTitle, current.heroTitle, 140),
    heroDescription: cleanText(raw.heroDescription, current.heroDescription, 420),
    heroSearchPlaceholder: cleanText(raw.heroSearchPlaceholder, current.heroSearchPlaceholder, 100),
    heroPrimaryCta: cleanText(raw.heroPrimaryCta, current.heroPrimaryCta, 50),
    heroSecondaryCta: cleanText(raw.heroSecondaryCta, current.heroSecondaryCta, 50),
    heroPhotoLabel:
      raw.heroPhotoLabel !== undefined
        ? String(raw.heroPhotoLabel ?? '').trim().slice(0, 140)
        : current.heroPhotoLabel || '',
    showQuickCategories:
      raw.showQuickCategories === undefined
        ? current.showQuickCategories
        : Boolean(raw.showQuickCategories),
    quickCategoriesTitle: cleanText(raw.quickCategoriesTitle, current.quickCategoriesTitle, 80),
    quickCategoriesSubtitle: cleanText(
      raw.quickCategoriesSubtitle,
      current.quickCategoriesSubtitle,
      180
    ),
    showHighlights:
      raw.showHighlights === undefined ? current.showHighlights : Boolean(raw.showHighlights),
    highlights: nextHighlights,
    catalogBadge: cleanText(raw.catalogBadge, current.catalogBadge, 100),
    catalogTitle: cleanText(raw.catalogTitle, current.catalogTitle, 140),
    catalogSearchPlaceholder: cleanText(
      raw.catalogSearchPlaceholder,
      current.catalogSearchPlaceholder,
      100
    ),
    locationBadge: cleanText(raw.locationBadge, current.locationBadge, 100),
    locationTitle:
      raw.locationTitle !== undefined
        ? String(raw.locationTitle ?? '').trim().slice(0, 120)
        : current.locationTitle,
    showOrderGuide:
      raw.showOrderGuide === undefined ? current.showOrderGuide : Boolean(raw.showOrderGuide),
    orderGuideBadge: cleanText(raw.orderGuideBadge, current.orderGuideBadge, 100),
    orderGuideTitle: cleanText(raw.orderGuideTitle, current.orderGuideTitle, 120),
    orderGuideSteps: nextOrderSteps,
    returnPolicyNote: cleanText(raw.returnPolicyNote, current.returnPolicyNote, 240),
    showTestimonials:
      raw.showTestimonials === undefined
        ? current.showTestimonials
        : Boolean(raw.showTestimonials),
    testimonialsBadge: cleanText(raw.testimonialsBadge, current.testimonialsBadge, 100),
    testimonialsTitle: cleanText(raw.testimonialsTitle, current.testimonialsTitle, 120),
    testimonials: nextTestimonials,
    showGallery: raw.showGallery === undefined ? current.showGallery : Boolean(raw.showGallery),
    galleryBadge: cleanText(raw.galleryBadge, current.galleryBadge, 100),
    galleryTitle: cleanText(raw.galleryTitle, current.galleryTitle, 140),
    footerServiceNote: cleanText(raw.footerServiceNote, current.footerServiceNote, 160),
    footerPaymentNote: cleanText(raw.footerPaymentNote, current.footerPaymentNote, 160),
    addressPlaceholder: cleanText(raw.addressPlaceholder, current.addressPlaceholder, 140),
  };
}

export const CUSTOMER_ADDRESS_LABEL_NAMES: Record<CustomerAddressLabel, string> = {
  RUMAH: 'Rumah Tinggal',
  WARUNG: 'Warung / Toko',
  KANTOR: 'Kantor / Tempat Kerja',
  LAINNYA: 'Alamat Lainnya',
};

export const CUSTOMER_DELIVERY_SLOT_LABELS: Record<
  Exclude<CustomerDeliverySlot, ''>,
  string
> = {
  PAGI: 'Pagi (07.00 – 11.00 WIB)',
  SIANG: 'Siang (11.00 – 15.00 WIB)',
  SORE: 'Sore (15.00 – 19.00 WIB)',
  BEBAS: 'Jam Bebas (Selama Toko Buka)',
};

const VALID_CUSTOMER_GENDERS = new Set<CustomerGender>(['', 'L', 'P']);
const VALID_CUSTOMER_TYPES = new Set<CustomerType>(['PRIBADI', 'WARUNG_USAHA']);
const VALID_ADDRESS_LABELS = new Set<CustomerAddressLabel>(['RUMAH', 'WARUNG', 'KANTOR', 'LAINNYA']);
const VALID_DELIVERY_SLOTS = new Set<CustomerDeliverySlot>(['', 'PAGI', 'SIANG', 'SORE', 'BEBAS']);
const VALID_PAYMENT_CHOICES = new Set<CustomerPaymentChoice>([
  '',
  'PAY_ON_DELIVERY',
  'QRIS',
  'TRANSFER',
  'EWALLET',
]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeCustomerOptionalFields(
  incoming: unknown,
  existing?: Partial<CustomerProfile> | null
): Omit<CustomerProfile, 'id' | 'name' | 'phone' | 'defaultAddress' | 'savedCoords' | 'createdAt'> {
  const raw =
    incoming && typeof incoming === 'object' ? (incoming as Record<string, unknown>) : {};
  const prev = existing || {};

  const pickStr = (key: string, prevVal: string | undefined, maxLen: number): string => {
    if (!(key in raw)) return (prevVal || '').trim().slice(0, maxLen);
    return String(raw[key] ?? '').trim().slice(0, maxLen);
  };

  const nickname = pickStr('nickname', prev.nickname, 40);

  let email = prev.email || '';
  if ('email' in raw) {
    const candidate = String(raw.email ?? '').trim().slice(0, 120);
    email = candidate && EMAIL_PATTERN.test(candidate) ? candidate.toLowerCase() : '';
  }

  let avatarPhoto = prev.avatarPhoto || '';
  if ('avatarPhoto' in raw) {
    const candidate = raw.avatarPhoto;
    if (!candidate) {
      avatarPhoto = '';
    } else if (isValidUploadedPhoto(candidate)) {
      avatarPhoto = candidate.trim();
    }
  }

  let gender: CustomerGender = prev.gender || '';
  if ('gender' in raw) {
    const g = String(raw.gender ?? '').trim().toUpperCase() as CustomerGender;
    gender = VALID_CUSTOMER_GENDERS.has(g) ? g : '';
  }

  let birthDate = prev.birthDate || '';
  if ('birthDate' in raw) {
    const bd = String(raw.birthDate ?? '').trim();
    birthDate = bd && DATE_PATTERN.test(bd) ? bd : '';
  }

  let secondaryPhone = prev.secondaryPhone || '';
  if ('secondaryPhone' in raw) {
    const sp = String(raw.secondaryPhone ?? '')
      .replace(/[^\d+\-\s]/g, '')
      .trim()
      .slice(0, 20);
    secondaryPhone = sp.replace(/\D/g, '').length >= 6 ? sp : '';
  }

  let customerType: CustomerType = prev.customerType || 'PRIBADI';
  if ('customerType' in raw) {
    const ct = String(raw.customerType ?? '').trim().toUpperCase() as CustomerType;
    customerType = VALID_CUSTOMER_TYPES.has(ct) ? ct : 'PRIBADI';
  }

  const businessName =
    customerType === 'WARUNG_USAHA' ? pickStr('businessName', prev.businessName, 80) : '';

  let addressLabel: CustomerAddressLabel = prev.addressLabel || 'RUMAH';
  if ('addressLabel' in raw) {
    const al = String(raw.addressLabel ?? '').trim().toUpperCase() as CustomerAddressLabel;
    addressLabel = VALID_ADDRESS_LABELS.has(al) ? al : 'RUMAH';
  }

  const rtRw = pickStr('rtRw', prev.rtRw, 40);
  const landmark = pickStr('landmark', prev.landmark, 140);

  let preferredDeliveryMethod: 'cod' | 'pickup' | '' = prev.preferredDeliveryMethod || '';
  if ('preferredDeliveryMethod' in raw) {
    const dm = String(raw.preferredDeliveryMethod ?? '').trim().toLowerCase();
    preferredDeliveryMethod = dm === 'cod' || dm === 'pickup' ? dm : '';
  }

  let preferredDeliveryZone: DeliveryZone | '' = prev.preferredDeliveryZone || '';
  if ('preferredDeliveryZone' in raw) {
    const dz = String(raw.preferredDeliveryZone ?? '').trim().toUpperCase();
    preferredDeliveryZone =
      dz === 'SEKITAR_GANG_MAKAM' || dz === 'LUAR_GANG_MAKAM' ? dz : '';
  }

  let preferredPaymentMethod: CustomerPaymentChoice = prev.preferredPaymentMethod || '';
  if ('preferredPaymentMethod' in raw) {
    const pm = String(raw.preferredPaymentMethod ?? '').trim().toUpperCase() as CustomerPaymentChoice;
    preferredPaymentMethod = VALID_PAYMENT_CHOICES.has(pm) ? pm : '';
  }

  let preferredDeliverySlot: CustomerDeliverySlot = prev.preferredDeliverySlot || '';
  if ('preferredDeliverySlot' in raw) {
    const ds = String(raw.preferredDeliverySlot ?? '').trim().toUpperCase() as CustomerDeliverySlot;
    preferredDeliverySlot = VALID_DELIVERY_SLOTS.has(ds) ? ds : '';
  }

  const defaultDeliveryNote = pickStr('defaultDeliveryNote', prev.defaultDeliveryNote, 200);
  const allowPromoWhatsapp =
    'allowPromoWhatsapp' in raw
      ? Boolean(raw.allowPromoWhatsapp)
      : Boolean(prev.allowPromoWhatsapp);

  return {
    nickname,
    email,
    avatarPhoto,
    gender,
    birthDate,
    secondaryPhone,
    customerType,
    businessName,
    addressLabel,
    rtRw,
    landmark,
    preferredDeliveryMethod,
    preferredDeliveryZone,
    preferredPaymentMethod,
    preferredDeliverySlot,
    defaultDeliveryNote,
    allowPromoWhatsapp,
  };
}

export function buildCustomerProfileResponse(
  record: CustomerProfile & {passcodeHash?: unknown}
): CustomerProfile {
  const {passcodeHash: _removed, ...rest} = record;
  return {
    id: rest.id,
    name: rest.name,
    phone: rest.phone,
    defaultAddress: rest.defaultAddress,
    savedCoords: rest.savedCoords ?? null,
    ...sanitizeCustomerOptionalFields(rest, rest),
    createdAt: rest.createdAt,
  };
}

export function formatCustomerDeliveryAddress(customer?: CustomerProfile | null): string {
  if (!customer) return 'Gang Makam, Gunung Batin Udik';
  const parts = [customer.defaultAddress?.trim()];
  if (customer.rtRw?.trim() && !customer.defaultAddress?.toLowerCase().includes(customer.rtRw.trim().toLowerCase())) {
    parts.push(customer.rtRw.trim());
  }
  if (customer.landmark?.trim() && !customer.defaultAddress?.toLowerCase().includes(customer.landmark.trim().toLowerCase())) {
    parts.push(`Patokan: ${customer.landmark.trim()}`);
  }
  return parts.filter(Boolean).join(', ') || 'Gang Makam, Gunung Batin Udik';
}

export function computeCustomerProfileCompleteness(customer?: CustomerProfile | null): {
  filledCount: number;
  totalCount: number;
  percent: number;
  missingLabels: string[];
} {
  if (!customer) {
    return {filledCount: 0, totalCount: 8, percent: 0, missingLabels: []};
  }
  const checks: {label: string; done: boolean}[] = [
    {label: 'Nama & Alamat Utama', done: Boolean(customer.name && customer.defaultAddress)},
    {label: 'Foto Profil', done: Boolean(customer.avatarPhoto)},
    {label: 'RT/RW & Patokan Rumah', done: Boolean(customer.rtRw || customer.landmark)},
    {label: 'Pin Peta Lokasi', done: Boolean(customer.savedCoords)},
    {label: 'Nama Panggilan / Jenis Pelanggan', done: Boolean(customer.nickname || customer.customerType === 'WARUNG_USAHA')},
    {label: 'Email / Nomor HP Cadangan', done: Boolean(customer.email || customer.secondaryPhone)},
    {label: 'Preferensi Pengiriman & Bayar', done: Boolean(customer.preferredDeliveryMethod || customer.preferredPaymentMethod)},
    {label: 'Catatan / Jam Antar Favorit', done: Boolean(customer.preferredDeliverySlot || customer.defaultDeliveryNote)},
  ];
  const filledCount = checks.filter((c) => c.done).length;
  const totalCount = checks.length;
  return {
    filledCount,
    totalCount,
    percent: Math.round((filledCount / totalCount) * 100),
    missingLabels: checks.filter((c) => !c.done).map((c) => c.label),
  };
}



