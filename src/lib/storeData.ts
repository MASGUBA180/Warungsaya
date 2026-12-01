import type {
  ComplaintCategory,
  ComplaintResolution,
  ComplaintStatus,
  DeliveryCheckpoint,
  DivisionRole,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
  StoreGalleryItem,
  StoreSettings,
} from '../types/store';

function daysFromNowIso(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const CATALOG_SEED_VERSION = 2;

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
  deliveryArea: 'Gratis antar sekitar Gang Makam & Gunung Batin Udik (min. belanja Rp 50.000)',
  deliveryFee: 5000,
  freeDeliveryMin: 50000,
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Gunung+Batin+Udik+Terusan+Nunyai+Lampung+Tengah',
  storeUrl: '',
  heroImage: DEFAULT_STORE_HERO_IMAGE,
  galleryImages: DEFAULT_STORE_GALLERY,
  whatsappNumber: '6281279008899',
  qrisMerchantName: 'TOKO DIMAS JAYA',
  qrisNmid: 'ID1020260000188',
  promoBanner: {
    enabled: true,
    badge: 'Promo Hari Ini',
    title: 'Gratis Ongkir Gang Makam & Hemat Paket Sembako Harian',
    description:
      'Belanja minimal Rp 50.000 langsung diantar gratis ke rumah, tersedia sayur segar, sembako, susu bayi, hingga gas LPG.',
    ctaLabel: 'Lihat Promo Sembako',
    targetCategory: 'Sembako',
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
  'beras-5kg': 64000,
  'beras-10kg': 127000,
  'beras-25kg': 318000,
  'minyak-1l': 15200,
  'minyak-2l': 30000,
  'telur-half': 12500,
  'telur-1kg': 24500,
  'telur-karpet': 46500,
  'terigu-1kg': 11000,
  'margarin-200g': 7500,
  'bayam-kangkung-ikat': 5000,
  'paket-sayur-sop': 9500,
  'cabai-tomat-250': 11500,
  'wortel-kentang-500': 10000,
  'pisang-cavendish-sisir': 16000,
  'jeruk-manis-1kg': 19000,
  'tahu-putih-isi10': 7000,
  'tempe-papan-2pcs': 7500,
  'nugget-ayam-500': 31000,
  'sosis-bakso-pack': 21000,
  'bumbu-paket': 21500,
  'bawang-merah-half': 15000,
  'kecap-sedang': 11500,
  'mie-5pcs': 13800,
  'mie-1dus': 108000,
  'saus-sambal-btl': 10500,
  'garam-kaldu-paket': 8500,
  'kopi-250': 18000,
  'kopi-500': 35000,
  'gula-pasir-1kg': 15500,
  'gula-aren-500g': 13000,
  'paket-kopi-gula': 33000,
  'teh-celup-kotak': 6500,
  'teh-tubruk-3pcs': 12000,
  'roti-tawar-kupas': 13500,
  'roti-sobek-cokelat': 15000,
  'biskuit-kaleng-keluarga': 27000,
  'wafer-keripik-paket': 16500,
  'galon-tukar': 16500,
  'air-dus-24': 18500,
  'teh-dingin-6': 19500,
  'lpg-3kg-tukar': 19500,
  'lpg-3kg-paket-antar': 22000,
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
  'paket-bersih': 35000,
  'pel-lantai-780': 12500,
  'pewangi-pakaian-800': 14500,
  'kayu-putih-60ml': 21000,
  'tolak-angin-5sachet': 19000,
  'plester-luka-10pcs': 8000,
  'antiseptik-masker-set': 18500,
};

export const INITIAL_PUBLIC_PRODUCTS: Product[] = [
  // === SEMBAKO ===
  {
    id: 'beras-pandan-wangi',
    name: 'Beras Pulen Pilihan',
    category: 'Sembako',
    unitSummary: '5 kg · 10 kg · 25 kg',
    availability: 'Stok Tersedia',
    description:
      'Beras putih bersih, pulen, tidak berbau apek, dan cocok untuk nasi harian keluarga maupun hajatan warga.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Karung beras putih pilihan di Toko Dimas Jaya',
    variants: [
      {id: 'beras-5kg', label: 'Karung 5 kg', sku: '8991001', price: 72000, stock: 24, minStock: 6},
      {id: 'beras-10kg', label: 'Karung 10 kg', sku: '8991002', price: 142000, stock: 16, minStock: 4},
      {id: 'beras-25kg', label: 'Karung 25 kg', sku: '8991003', price: 350000, stock: 8, minStock: 2},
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
    id: 'telur-ayam-negeri',
    name: 'Telur Ayam Negeri Segar',
    category: 'Sembako',
    unitSummary: '½ kg · 1 kg · 1 Karpet',
    availability: 'Stok Pagi Ini',
    description:
      'Telur ayam segar pilihan dengan cangkang tebal dan kuning telur pekat. Bisa beli ecer setengah kilo atau satu karpet.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Telur ayam negeri segar dalam wadah kayu',
    variants: [
      {id: 'telur-half', label: '½ kg (± 8 butir)', sku: '8991006', price: 14500, stock: 20, minStock: 5, expiryDate: daysFromNowIso(14)},
      {id: 'telur-1kg', label: '1 kg (± 16 butir)', sku: '8991007', price: 28000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(14)},
      {id: 'telur-karpet', label: '1 Karpet (± 30 butir)', sku: '8991008', price: 52000, stock: 7, minStock: 3, expiryDate: daysFromNowIso(14)},
    ],
  },
  {
    id: 'tepung-terigu-margarin',
    name: 'Tepung Terigu & Margarin Serbaguna',
    category: 'Sembako',
    unitSummary: '1 kg · 200 gr',
    availability: 'Stok Tersedia',
    description:
      'Tepung terigu protein sedang untuk gorengan, roti, dan kue rumahan beserta margarin gurih kemasan sachet.',
    image: CATEGORY_FALLBACK_IMAGES.Sembako,
    imageAlt: 'Tepung terigu dan margarin keperluan baking dan gorengan',
    variants: [
      {id: 'terigu-1kg', label: 'Tepung Terigu 1 kg', sku: '8991009', price: 13500, stock: 25, minStock: 6, expiryDate: daysFromNowIso(180)},
      {id: 'margarin-200g', label: 'Margarin Sachet 200 gr', sku: '8991010', price: 9500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(120)},
    ],
  },

  // === SAYUR & BUAH SEGAR ===
  {
    id: 'sayur-hijau-harian',
    name: 'Sayur Bayam, Kangkung & Paket Sop Segar',
    category: 'Sayur & Buah',
    unitSummary: '2 Ikat · Paket Sayur Sop',
    availability: 'Segar Pagi Ini',
    description:
      'Sayuran hijau petik pagi dari kebun warga sekitar Gunung Batin: bayam hijau, kangkung segar, serta paket komplit sayur sop.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Sayur bayam, kangkung, wortel, dan paket sayur sop segar',
    variants: [
      {id: 'bayam-kangkung-ikat', label: '2 Ikat (Bayam / Kangkung)', sku: '8992001', price: 7000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(3)},
      {id: 'paket-sayur-sop', label: 'Paket Komplit Sayur Sop + Bawang', sku: '8992002', price: 12000, stock: 15, minStock: 4, expiryDate: daysFromNowIso(4)},
    ],
  },
  {
    id: 'cabai-tomat-wortel',
    name: 'Cabai Merah, Tomat & Wortel Segar',
    category: 'Sayur & Buah',
    unitSummary: '250 gr · 500 gr',
    availability: 'Segar Pagi Ini',
    description:
      'Cabai rawit/merah keriting, tomat sayur matang pohon, dan wortel kentang segar siap olah untuk masakan harian.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Keranjang cabai merah, tomat segar, dan wortel',
    variants: [
      {id: 'cabai-tomat-250', label: 'Paket Cabai & Tomat 250 gr', sku: '8992003', price: 14500, stock: 16, minStock: 4, expiryDate: daysFromNowIso(5)},
      {id: 'wortel-kentang-500', label: 'Wortel & Kentang ½ kg', sku: '8992004', price: 12500, stock: 20, minStock: 5, expiryDate: daysFromNowIso(7)},
    ],
  },
  {
    id: 'buah-harian-segar',
    name: 'Pisang Cavendish & Jeruk Manis Segar',
    category: 'Sayur & Buah',
    unitSummary: '1 Sisir · 1 kg',
    availability: 'Stok Pagi Ini',
    description:
      'Buah segar kaya vitamin untuk keluarga dan bekal anak sekolah: pisang matang kuning manis dan jeruk peras/makan.',
    image: CATEGORY_FALLBACK_IMAGES['Sayur & Buah'],
    imageAlt: 'Pisang kuning segar dan buah-buahan harian',
    variants: [
      {id: 'pisang-cavendish-sisir', label: 'Pisang Segar 1 Sisir', sku: '8992005', price: 20000, stock: 12, minStock: 3, expiryDate: daysFromNowIso(5)},
      {id: 'jeruk-manis-1kg', label: 'Jeruk Manis 1 kg', sku: '8992006', price: 24000, stock: 14, minStock: 4, expiryDate: daysFromNowIso(9)},
    ],
  },

  // === LAUK & FROZEN ===
  {
    id: 'tahu-tempe-segar',
    name: 'Tahu Putih & Tempe Papan Segar',
    category: 'Lauk & Frozen',
    unitSummary: 'Isi 10 · 2 Papan',
    availability: 'Segar Harian',
    description:
      'Lauk protein nabati segar produksi harian: tahu putih lembut tanpa pengawet dan tempe daun/plastik padat gurih.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Tahu putih segar dan tempe papan kemasan higienis',
    variants: [
      {id: 'tahu-putih-isi10', label: 'Tahu Putih Segar (10 Potong)', sku: '8993001', price: 9000, stock: 20, minStock: 5, expiryDate: daysFromNowIso(3)},
      {id: 'tempe-papan-2pcs', label: 'Tempe Segar (2 Papan)', sku: '8993002', price: 10000, stock: 22, minStock: 6, expiryDate: daysFromNowIso(4)},
    ],
  },
  {
    id: 'frozen-sosis-nugget',
    name: 'Chicken Nugget, Sosis & Bakso Beku',
    category: 'Lauk & Frozen',
    unitSummary: '500 gr · Pack Praktis',
    availability: 'Chiller Ready',
    description:
      'Lauk beku praktis ala minimarket modern yang tersimpan rapi di freezer toko: nugget renyah, sosis siap goreng, dan bakso sapi.',
    image: CATEGORY_FALLBACK_IMAGES['Lauk & Frozen'],
    imageAlt: 'Display chiller chicken nugget, sosis, dan bakso sapi beku',
    variants: [
      {id: 'nugget-ayam-500', label: 'Chicken Nugget 500 gr', sku: '8993003', price: 37000, stock: 14, minStock: 4, expiryDate: daysFromNowIso(150)},
      {id: 'sosis-bakso-pack', label: 'Sosis / Bakso Sapi Pack 360 gr', sku: '8993004', price: 25500, stock: 16, minStock: 4, expiryDate: daysFromNowIso(150)},
    ],
  },

  // === DAPUR & BUMBU ===
  {
    id: 'bumbu-dapur-harian',
    name: 'Bawang, Kecap & Bumbu Dapur',
    category: 'Dapur & Bumbu',
    unitSummary: 'Ecer & Paket Masak',
    availability: 'Stok Tersedia',
    description:
      'Paket kebutuhan masak harian berisi bawang merah, bawang putih pilihan, dan kecap manis botol untuk keperluan dapur.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Bawang merah, bawang putih, dan kecap untuk bumbu dapur',
    variants: [
      {id: 'bumbu-paket', label: 'Paket Bawang ½ kg + Kecap', sku: '8994001', price: 26000, stock: 18, minStock: 5},
      {id: 'bawang-merah-half', label: 'Bawang Merah ½ kg', sku: '8994002', price: 18000, stock: 22, minStock: 5},
      {id: 'kecap-sedang', label: 'Kecap Manis Botol', sku: '8994003', price: 14000, stock: 26, minStock: 6},
    ],
  },
  {
    id: 'mie-instan-paket',
    name: 'Mi Instan Goreng & Kuah',
    category: 'Dapur & Bumbu',
    unitSummary: '5 Bungkus · 1 Dus',
    availability: 'Stok Tersedia',
    description:
      'Stok mi instan goreng dan kuah favorit keluarga untuk persediaan di rumah, harga lebih hemat per paket maupun dus.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Tumpukan kemasan mi instan goreng dan kuah',
    variants: [
      {id: 'mie-5pcs', label: 'Paket 5 Bungkus Campur', sku: '8994004', price: 16000, stock: 34, minStock: 8, expiryDate: daysFromNowIso(210)},
      {id: 'mie-1dus', label: '1 Dus (40 Bungkus)', sku: '8994005', price: 118000, stock: 11, minStock: 3, expiryDate: daysFromNowIso(210)},
    ],
  },
  {
    id: 'saus-garam-kaldu',
    name: 'Saus Sambal, Garam Beryodium & Kaldu',
    category: 'Dapur & Bumbu',
    unitSummary: 'Botol · Paket Bumbu',
    availability: 'Stok Tersedia',
    description:
      'Pelengkap wajib dapur rumah tangga dan warung makan: saus sambal pedas nikmat, garam halus beryodium, dan kaldu bubuk.',
    image: CATEGORY_FALLBACK_IMAGES['Dapur & Bumbu'],
    imageAlt: 'Saus sambal botol dan bumbu penyedap dapur',
    variants: [
      {id: 'saus-sambal-btl', label: 'Saus Sambal Botol 335 ml', sku: '8994006', price: 13500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(240)},
      {id: 'garam-kaldu-paket', label: 'Paket Garam 500gr + 1 Renceng Kaldu', sku: '8994007', price: 11000, stock: 28, minStock: 8, expiryDate: daysFromNowIso(300)},
    ],
  },

  // === KOPI & GULA ===
  {
    id: 'kopi-bubuk-lampung',
    name: 'Kopi Robusta Asli Lampung',
    category: 'Kopi & Gula',
    unitSummary: '250 gr · 500 gr',
    availability: 'Stok Tersedia',
    description:
      'Kopi bubuk robusta sangrai gelap khas Lampung Tengah dengan aroma kuat dan rasa mantap untuk seduhan pagi.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Kemasan kopi bubuk robusta asli Lampung',
    variants: [
      {id: 'kopi-250', label: 'Kemasan 250 gr', sku: '8995001', price: 22000, stock: 28, minStock: 6},
      {id: 'kopi-500', label: 'Kemasan 500 gr', sku: '8995002', price: 42000, stock: 14, minStock: 4},
    ],
  },
  {
    id: 'gula-pasir-putih',
    name: 'Gula Pasir & Gula Aren',
    category: 'Kopi & Gula',
    unitSummary: '1 kg · Paket Hemat',
    availability: 'Stok Tersedia',
    description:
      'Gula pasir kristal tebu manis alami dan gula merah batok pilihan untuk campuran kopi, teh, atau bumbu masak.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Gula pasir tebu dan gula aren pilihan',
    variants: [
      {id: 'gula-pasir-1kg', label: 'Gula Pasir 1 kg', sku: '8995003', price: 17500, stock: 40, minStock: 10},
      {id: 'gula-aren-500g', label: 'Gula Aren 500 gr', sku: '8995004', price: 16000, stock: 15, minStock: 5},
      {id: 'paket-kopi-gula', label: 'Paket Kopi 250gr + Gula 1kg', sku: '8995005', price: 38000, stock: 12, minStock: 4},
    ],
  },
  {
    id: 'teh-celup-keluarga',
    name: 'Teh Celup & Teh Tubruk Wangi',
    category: 'Kopi & Gula',
    unitSummary: 'Kotak 25 Kantong · 3 Pak',
    availability: 'Stok Tersedia',
    description:
      'Teh hitam dan teh melati harum untuk suguhan tamu dan santai sore keluarga di rumah.',
    image: CATEGORY_FALLBACK_IMAGES['Kopi & Gula'],
    imageAlt: 'Teh celup dan teh wangi pilihan',
    variants: [
      {id: 'teh-celup-kotak', label: 'Teh Celup (Isi 25 Kantong)', sku: '8995006', price: 8500, stock: 30, minStock: 8, expiryDate: daysFromNowIso(260)},
      {id: 'teh-tubruk-3pcs', label: 'Teh Tubruk Wangi (3 Pak)', sku: '8995007', price: 15000, stock: 20, minStock: 6, expiryDate: daysFromNowIso(260)},
    ],
  },

  // === SNACK & ROTI ===
  {
    id: 'roti-tawar-sobek',
    name: 'Roti Tawar Kupas & Roti Sobek Manis',
    category: 'Snack & Roti',
    unitSummary: 'Roti Tawar · Roti Sobek',
    availability: 'Segar Mingguan',
    description:
      'Roti tawar lembut dan roti sobek isi cokelat/keju untuk sarapan cepat sebelum berangkat kerja atau sekolah.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Roti tawar kupas dan roti sobek harian',
    variants: [
      {id: 'roti-tawar-kupas', label: 'Roti Tawar Kupas (1 Pak)', sku: '8996001', price: 16500, stock: 14, minStock: 4, expiryDate: daysFromNowIso(6)},
      {id: 'roti-sobek-cokelat', label: 'Roti Sobek Cokelat Keju', sku: '8996002', price: 18500, stock: 10, minStock: 3, expiryDate: daysFromNowIso(6)},
    ],
  },
  {
    id: 'biskuit-wafer-keripik',
    name: 'Biskuit Kaleng, Wafer & Keripik Camilan',
    category: 'Snack & Roti',
    unitSummary: 'Kaleng · Paket Camilan',
    availability: 'Stok Tersedia',
    description:
      'Aneka camilan favorit anak dan suguhan ruang tamu ala minimarket: biskuit mentega kaleng, wafer renyah, cokelat, dan keripik kentang.',
    image: CATEGORY_FALLBACK_IMAGES['Snack & Roti'],
    imageAlt: 'Biskuit kaleng, wafer, cokelat, dan keripik kemasan',
    variants: [
      {id: 'biskuit-kaleng-keluarga', label: 'Biskuit Mentega Kaleng 300 gr', sku: '8996003', price: 33000, stock: 15, minStock: 4, expiryDate: daysFromNowIso(240)},
      {id: 'wafer-keripik-paket', label: 'Paket Camilan (Wafer + Keripik + Cokelat)', sku: '8996004', price: 21000, stock: 24, minStock: 6, expiryDate: daysFromNowIso(180)},
    ],
  },

  // === GALON, GAS LPG & MINUMAN ===
  {
    id: 'air-galon-minuman',
    name: 'Air Mineral Galon & Teh Botol',
    category: 'Galon & Minuman',
    unitSummary: 'Isi Ulang · Segel · Dus',
    availability: 'Siap Antar',
    description:
      'Air mineral galon higienis siap antar ke rumah sekitar Gang Makam, tersedia juga minuman teh dan air kemasan dingin.',
    image: CATEGORY_FALLBACK_IMAGES['Galon & Minuman'],
    imageAlt: 'Air mineral galon dan minuman kemasan dingin',
    variants: [
      {id: 'galon-tukar', label: 'Galon Mineral Tukar Tabung (19 L)', sku: '8997001', price: 20000, stock: 20, minStock: 6},
      {id: 'air-dus-24', label: 'Air Mineral Gelas (1 Dus / 48 cup)', sku: '8997002', price: 22000, stock: 15, minStock: 4},
      {id: 'teh-dingin-6', label: 'Teh Kemasan Dingin (6 Botol)', sku: '8997003', price: 24000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(180)},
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
      {id: 'lpg-3kg-paket-antar', label: 'Gas LPG 3 kg + Pasang Regulator', sku: '8997005', price: 26000, stock: 10, minStock: 3},
    ],
  },

  // === SUSU & BAYI ===
  {
    id: 'susu-uht-kental',
    name: 'Susu UHT Kotak & Kental Manis',
    category: 'Susu & Bayi',
    unitSummary: '1 Liter · Pack 4 · Kaleng',
    availability: 'Stok Tersedia',
    description:
      'Susu UHT Full Cream & Cokelat ukuran keluarga maupun anak serta susu kental manis kaleng untuk sarapan dan minuman.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Rak susu kotak UHT dan susu kental manis kaleng',
    variants: [
      {id: 'susu-uht-1l', label: 'Susu UHT Full Cream 1 Liter', sku: '8998001', price: 21500, stock: 22, minStock: 6, expiryDate: daysFromNowIso(90)},
      {id: 'susu-uht-anak-4', label: 'Susu UHT Anak 200 ml (4 Kotak)', sku: '8998002', price: 20000, stock: 20, minStock: 6, expiryDate: daysFromNowIso(90)},
      {id: 'kental-manis-kaleng', label: 'Kental Manis Kaleng 370 gr', sku: '8998003', price: 13500, stock: 26, minStock: 8, expiryDate: daysFromNowIso(210)},
    ],
  },
  {
    id: 'popok-bayi-tisu',
    name: 'Popok Celana Bayi & Tisu Basah Lembut',
    category: 'Susu & Bayi',
    unitSummary: 'Size M · Size L · Tisu Basah',
    availability: 'Stok Tersedia',
    description:
      'Popok celana bayi daya serap tinggi anti bocor ukuran M dan L isi 20 pcs serta tisu basah bayi bebas alkohol.',
    image: CATEGORY_FALLBACK_IMAGES['Susu & Bayi'],
    imageAlt: 'Popok bayi celana ukuran M/L dan tisu basah bayi',
    variants: [
      {id: 'popok-celana-m20', label: 'Popok Celana Size M (20 pcs)', sku: '8998004', price: 41000, stock: 14, minStock: 4},
      {id: 'popok-celana-l20', label: 'Popok Celana Size L (20 pcs)', sku: '8998005', price: 43000, stock: 12, minStock: 4},
      {id: 'tisu-basah-bayi-2', label: 'Tisu Basah Bayi (Beli 2 Pack 50s)', sku: '8998006', price: 18000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(240)},
    ],
  },

  // === PERAWATAN DIRI ===
  {
    id: 'sabun-mandi-shampo',
    name: 'Sabun Mandi & Shampo Keluarga',
    category: 'Perawatan Diri',
    unitSummary: 'Botol Pump · Refill · Batang',
    availability: 'Stok Tersedia',
    description:
      'Perlengkapan mandi harian lengkap sekeluarga: sabun mandi cair antibakteri, sabun batang paket isi 3, dan shampo anti ketombe.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Botol shampo, sabun mandi cair, dan sabun batang keluarga',
    variants: [
      {id: 'sabun-cair-450', label: 'Sabun Mandi Cair Refill 450 ml', sku: '8999001', price: 24500, stock: 18, minStock: 5, expiryDate: daysFromNowIso(365)},
      {id: 'shampo-pump-340', label: 'Shampo Botol Pump 340 ml', sku: '8999002', price: 32000, stock: 14, minStock: 4, expiryDate: daysFromNowIso(365)},
      {id: 'sabun-batang-3pcs', label: 'Sabun Mandi Batang (Paket 3 pcs)', sku: '8999003', price: 13500, stock: 24, minStock: 6},
    ],
  },
  {
    id: 'pasta-sikat-gigi',
    name: 'Pasta Gigi Mint & Sikat Gigi Lembut',
    category: 'Perawatan Diri',
    unitSummary: '190 gr · Paket Sikat',
    availability: 'Stok Tersedia',
    description:
      'Pasta gigi keluarga ukuran besar 190 gr untuk perlindungan gigi berlubang dan paket sikat gigi bulu halus isi 2.',
    image: CATEGORY_FALLBACK_IMAGES['Perawatan Diri'],
    imageAlt: 'Pasta gigi mint ukuran keluarga dan sikat gigi kemasan',
    variants: [
      {id: 'pasta-gigi-190', label: 'Pasta Gigi Besar 190 gr', sku: '8999004', price: 14500, stock: 25, minStock: 6, expiryDate: daysFromNowIso(300)},
      {id: 'sikat-gigi-isi2', label: 'Sikat Gigi Lembut (Isi 2 pcs)', sku: '8999005', price: 16000, stock: 16, minStock: 5},
    ],
  },

  // === KEBERSIHAN RUMAH ===
  {
    id: 'deterjen-sabun-cuci',
    name: 'Deterjen & Sabun Cuci Piring',
    category: 'Kebersihan',
    unitSummary: '750 ml · 1,5 Liter',
    availability: 'Stok Tersedia',
    description:
      'Perlengkapan kebersihan rumah tangga: deterjen cair wangi bersih dan cairan pencuci piring ekstrak jeruk nipis.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Deterjen cair dan sabun cuci piring keperluan rumah tangga',
    variants: [
      {id: 'sabun-piring-750', label: 'Sabun Cuci Piring 750 ml', sku: '8999101', price: 13500, stock: 25, minStock: 6},
      {id: 'deterjen-1500', label: 'Deterjen Cair 1,5 Liter', sku: '8999102', price: 29000, stock: 14, minStock: 4},
      {id: 'paket-bersih', label: 'Paket Deterjen + Sabun Piring', sku: '8999103', price: 40000, stock: 9, minStock: 3},
    ],
  },
  {
    id: 'pel-pewangi-rumah',
    name: 'Pembersih Lantai Karbol & Pewangi Pakaian',
    category: 'Kebersihan',
    unitSummary: '780 ml · 800 ml',
    availability: 'Stok Tersedia',
    description:
      'Cairan pembersih lantai anti kuman wangi sereh/pinus dan pewangi pelembut pakaian konsentrat sekali bilas.',
    image: CATEGORY_FALLBACK_IMAGES.Kebersihan,
    imageAlt: 'Cairan pembersih lantai dan pelembut pewangi pakaian',
    variants: [
      {id: 'pel-lantai-780', label: 'Pembersih Lantai Pouch 780 ml', sku: '8999104', price: 15500, stock: 18, minStock: 5},
      {id: 'pewangi-pakaian-800', label: 'Pewangi & Pelembut Pakaian 800 ml', sku: '8999105', price: 18500, stock: 16, minStock: 5},
    ],
  },

  // === OBAT RINGAN & P3K ===
  {
    id: 'kayu-putih-herbal',
    name: 'Minyak Kayu Putih & Jamu Masuk Angin',
    category: 'Obat & P3K',
    unitSummary: 'Botol 60 ml · Box 5 Sachet',
    availability: 'Stok Tersedia',
    description:
      'Sediaan kesehatan rumahan wajib ada: minyak kayu putih hangat ukuran keluarga dan jamu herbal pereda masuk angin.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Minyak kayu putih dan sachet jamu herbal masuk angin',
    variants: [
      {id: 'kayu-putih-60ml', label: 'Minyak Kayu Putih 60 ml', sku: '8999201', price: 26000, stock: 18, minStock: 5, expiryDate: daysFromNowIso(365)},
      {id: 'tolak-angin-5sachet', label: 'Jamu Masuk Angin (Box 5 Sachet)', sku: '8999202', price: 23000, stock: 22, minStock: 6, expiryDate: daysFromNowIso(240)},
    ],
  },
  {
    id: 'plester-antiseptik-p3k',
    name: 'Plester Luka, Antiseptik & Masker Medis',
    category: 'Obat & P3K',
    unitSummary: 'Kotak 10 · Set P3K',
    availability: 'Stok Tersedia',
    description:
      'Perlengkapan pertolongan pertama di rumah: plester luka elastis tahan air, cairan antiseptik luka, dan masker medis 3 ply.',
    image: CATEGORY_FALLBACK_IMAGES['Obat & P3K'],
    imageAlt: 'Plester luka, botol antiseptik, dan masker kesehatan',
    variants: [
      {id: 'plester-luka-10pcs', label: 'Plester Luka Elastis (10 Lembar)', sku: '8999203', price: 10500, stock: 24, minStock: 6, expiryDate: daysFromNowIso(365)},
      {id: 'antiseptik-masker-set', label: 'Set Antiseptik 30ml + Masker 10pcs', sku: '8999204', price: 23500, stock: 14, minStock: 4, expiryDate: daysFromNowIso(300)},
    ],
  },
];

export const ROLE_HIERARCHY_LEVEL: Record<DivisionRole, string> = {
  PEMILIK: 'Pimpinan Tertinggi (Level 1)',
  DIREKTUR: 'Manajemen Operasional (Level 2)',
  KEUANGAN: 'Staf Keuangan (Level 3)',
  KASIR: 'Staf Kasir (Level 3)',
  GUDANG: 'Staf Gudang (Level 3)',
  KURIR: 'Staf Kurir (Level 3)',
  PEMASOK: 'Mitra Pemasok Eksternal',
};

export const ROLE_LABELS: Record<DivisionRole, string> = {
  PEMILIK: 'Pemilik Toko',
  DIREKTUR: 'Direktur Operasional',
  KASIR: 'Divisi Kasir',
  GUDANG: 'Divisi Gudang & Stok',
  PEMASOK: 'Mitra Pemasok / Supplier',
  KURIR: 'Divisi Kurir Antar',
  KEUANGAN: 'Divisi Keuangan & Kasbon',
};

export const ROLE_SCOPE_DESCRIPTIONS: Record<DivisionRole, string> = {
  PEMILIK:
    'Wewenang tertinggi atas omzet, laba produk, manajemen Direktur & seluruh staf, konfigurasi QRIS/WA, serta log audit toko.',
  DIREKTUR:
    'Mengawasi operasional harian seluruh divisi di bawah Pemilik (Kasir, Gudang, Pemasok, Kurir, Keuangan), menyetujui komplain/retur, dan mengelola akun staf divisi.',
  KASIR:
    'Fokus transaksi meja kasir (POS), scan SKU/kategori, buka/tutup shift laci tunai, verifikasi QRIS pesanan masuk, dan pencatatan cicilan kasbon pelanggan.',
  GUDANG:
    'Mengelola stok fisik, edit produk & kedaluwarsa, opname, cetak label harga rak, penyiapan pesanan online, penerimaan suplai pemasok, serta stok barang retur.',
  PEMASOK:
    'Melihat kebutuhan stok menipis dan mengirim catatan suplai serta memantau status pembayaran tagihan suplainya tanpa akses data pelanggan/kas.',
  KURIR:
    'Khusus antrean antar COD, berbagi lokasi langsung kurir di peta, kirim notifikasi WhatsApp otomatis ke pembeli, dan konfirmasi terima tunai.',
  KEUANGAN:
    'Mengelola buku kas harian, filter & ekspor laporan keuangan, pelunasan kasbon pelanggan, serta pembayaran tagihan hutang pemasok.',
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
