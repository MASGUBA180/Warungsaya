import {AlertTriangle, Check, MessageCircle, X} from 'lucide-react';
import {MotionConfig} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {CartDrawer, CartItem} from './components/CartDrawer';
import {ConnectivityBanner} from './components/ConnectivityBanner';
import {CustomerAccountModal} from './components/CustomerAccountModal';
import {Footer} from './components/Footer';
import {Header} from './components/Header';
import {HeroSection} from './components/HeroSection';
import {LocationSection} from './components/LocationSection';
import {MobileBottomNav} from './components/MobileBottomNav';
import {StaffPortal} from './components/ops/StaffPortal';
import {OrderTrackModal} from './components/OrderTrackModal';
import {ProductCatalog} from './components/ProductCatalog';
import {ProductModal} from './components/ProductModal';
import {PromotionalBanner} from './components/PromotionalBanner';
import {PWAInstallButton} from './components/PWAInstallButton';
import {SplashIntro} from './components/SplashIntro';
import {
  type BrowserNotificationPermissionState,
  buildOrderNotificationContent,
  getBrowserNotificationPermission,
  getWatchedOrders,
  hasNotifiedOrderStatus,
  isNotifiableOrderStatus,
  markNotifiedOrderStatus,
  replaceWatchedOrderCode,
  requestBrowserNotificationPermission,
  sendTestOrderNotification,
  showOrderStatusPushNotification,
  upsertWatchedOrder,
} from './lib/browserNotifications';
import {
  clearOfflineReadCachesByScope,
  registerOfflineTokenProviders,
  syncOfflineQueueNow,
} from './lib/offlineSync';
import {normalizeWhatsappNumber} from './lib/qrisHelpers';
import {calculatePriceFromGrams, DEFAULT_SCALE_SETTINGS} from './lib/scaleCalculator';
import {
  DEFAULT_STORE_SETTINGS,
  getVariantStockGrams,
  INITIAL_PUBLIC_PRODUCTS,
} from './lib/storeData';
import {ThemeProvider} from './lib/themeContext';
import {apiFetch} from './lib/apiClient';
import {isFirebaseConfigured} from './lib/firebase';
import {logoutFirebaseSession, subscribePublicStoreSignal} from './lib/firebaseStore';
import type {
  AuthUser,
  CustomerProfile,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  ProductVariant,
  StoreSection,
  StoreSettings,
} from './types/store';

const CART_STORAGE_KEY = 'tdj_cart_v1';
const LEGACY_CUSTOMER_SESSION_KEY = 'tdj_customer_session_v1';
const LEGACY_STAFF_TOKEN_KEY = 'tdj_staff_token_v1';

function readSectionFromHash(): StoreSection {
  try {
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    if (hash === 'katalog') return 'katalog';
    if (hash === 'lokasi' || hash === 'cara-pesan') return 'lokasi';
  } catch {
    // ignore
  }
  return 'beranda';
}

function readInitialCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </MotionConfig>
  );
}

function AppContent() {
  const [viewMode, setViewMode] = useState<'storefront' | 'portal'>('storefront');
  const [activeSection, setActiveSection] = useState<StoreSection>(readSectionFromHash);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [products, setProducts] = useState<Product[]>(INITIAL_PUBLIC_PRODUCTS);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<ProductCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>(readInitialCart);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [trackerInitialCode, setTrackerInitialCode] = useState('');

  // Customer & staff auth tokens kept strictly in JS memory
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [staffUser, setStaffUser] = useState<AuthUser | null>(null);
  const [isAccountOpen, setIsAccountOpen] = useState(false);

  const customerTokenRef = useRef(customerToken);
  customerTokenRef.current = customerToken;
  const customerIdRef = useRef(customer?.id ?? null);
  customerIdRef.current = customer?.id ?? null;
  const staffTokenRef = useRef(staffToken);
  staffTokenRef.current = staffToken;
  const staffIdRef = useRef(staffUser?.id ?? null);
  staffIdRef.current = staffUser?.id ?? null;

  useEffect(() => {
    registerOfflineTokenProviders({
      getStaffToken: () => staffTokenRef.current,
      getCustomerToken: () => customerTokenRef.current,
      getStaffActorId: () => staffIdRef.current,
      getCustomerActorId: () => customerIdRef.current,
    });
  }, []);

  const [toast, setToast] = useState<{
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [mapsQuotaBanner, setMapsQuotaBanner] = useState(false);
  const [promoDismissedKey, setPromoDismissedKey] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermissionState>(getBrowserNotificationPermission);

  const knownOrderStatusRef = useRef<Record<string, OrderStatus>>(
    Object.fromEntries(getWatchedOrders().map((w) => [w.orderNumber.toUpperCase(), w.lastStatus]))
  );

  const promoSignature = settings.promoBanner
    ? `${settings.promoBanner.enabled}-${settings.promoBanner.badge}-${settings.promoBanner.title}`
    : '';
  const isPromoDismissed = Boolean(promoDismissedKey && promoDismissedKey === promoSignature);

  const navigateSection = useCallback((section: StoreSection) => {
    setActiveSection(section);
    try {
      const targetHash = `#${section}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    } catch {
      // ignore history errors
    }
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveSection(readSectionFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const fetchStoreCatalog = useCallback(async () => {
    try {
      const res = await apiFetch<{settings?: StoreSettings; products?: Product[]}>(
        '/api/public/store'
      );
      if (!res.ok) return;
      if (res.data.settings) setSettings(res.data.settings);
      if (Array.isArray(res.data.products)) {
        const liveProducts = res.data.products;
        setProducts(liveProducts);
        setSelectedProduct((prev) =>
          prev ? (liveProducts.find((p) => p.id === prev.id) ?? prev) : null
        );
        setCartItems((prev) => {
          if (prev.length === 0) return prev;
          const usedGramsByProduct: Record<string, number> = {};
          const reconciled: CartItem[] = [];
          for (const item of prev) {
            const liveProd = liveProducts.find((p) => p.id === item.product.id);
            if (!liveProd) continue;
            if (item.isWeighedItem && item.weightGrams) {
              const primaryVar = liveProd.variants[0];
              if (!primaryVar) continue;
              const availableGrams = getVariantStockGrams(primaryVar);
              const alreadyUsed = usedGramsByProduct[liveProd.id] || 0;
              const remainingGrams = Math.max(0, availableGrams - alreadyUsed);
              const maxQty = Math.min(50, Math.floor(remainingGrams / item.weightGrams));
              const nextQty = Math.min(item.quantity, maxQty);
              if (nextQty <= 0) continue;
              usedGramsByProduct[liveProd.id] = alreadyUsed + nextQty * item.weightGrams;
              const effectivePricePerKg = liveProd.pricePerKg ?? primaryVar.price;
              const calc = calculatePriceFromGrams({
                grossGrams: item.weightGrams,
                pricePerKg: effectivePricePerKg,
                settings: DEFAULT_SCALE_SETTINGS,
              });
              const liveUnitPrice = calc.ok ? calc.finalSubtotal : item.variant.price;
              reconciled.push({
                ...item,
                product: liveProd,
                variant: {
                  ...primaryVar,
                  label: item.weightDisplay || item.variant.label,
                  price: liveUnitPrice,
                },
                quantity: nextQty,
                pricePerKg: effectivePricePerKg,
              });
            } else {
              const liveVar = liveProd.variants.find((v) => v.id === item.variant.id);
              if (!liveVar || liveVar.stock <= 0) continue;
              reconciled.push({
                ...item,
                product: liveProd,
                variant: liveVar,
                quantity: Math.min(item.quantity, liveVar.stock),
              });
            }
          }
          return reconciled;
        });
      }
    } catch {
      // keep existing state on transient error
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (settings.name) {
      document.title = settings.tagline
        ? `${settings.name} — ${settings.tagline}`
        : settings.name;
    }
  }, [settings.name, settings.tagline]);

  useEffect(() => {
    fetchStoreCatalog();
    try {
      const params = new URLSearchParams(window.location.search);
      const trackCode = (params.get('lacak') || params.get('order') || '')
        .trim()
        .toUpperCase();
      if (trackCode) {
        setTrackerInitialCode(trackCode);
        setIsTrackerOpen(true);
      }
    } catch {
      // ignore invalid URLSearchParams
    }
  }, [fetchStoreCatalog]);

  useEffect(() => {
    if (!isFirebaseConfigured || viewMode !== 'storefront') return;
    const unsubscribe = subscribePublicStoreSignal(() => {
      void fetchStoreCatalog();
    });
    return unsubscribe;
  }, [viewMode, fetchStoreCatalog]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(LEGACY_CUSTOMER_SESSION_KEY);
      window.sessionStorage.removeItem(LEGACY_STAFF_TOKEN_KEY);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!customerToken) return;
    let active = true;
    apiFetch<{customer?: CustomerProfile}>('/api/customer/me', {
      headers: {Authorization: `Bearer ${customerToken}`},
    })
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data.customer) {
          setCustomer(res.data.customer);
        } else if (res.status === 401) {
          setCustomerToken(null);
          setCustomer(null);
        }
      })
      .catch(() => {
        // ignore transient errors
      });
    return () => {
      active = false;
    };
  }, [customerToken]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const processOrderStatusUpdates = useCallback(
    (
      snapshots: {
        orderNumber: string;
        status: OrderStatus;
        deliveryMethod?: Order['deliveryMethod'];
        courierName?: string;
        updatedAt: string;
      }[]
    ) => {
      if (snapshots.length === 0) return;
      const watchedList = getWatchedOrders();
      const watchedMap = new Map(
        watchedList.map((w) => [w.orderNumber.toUpperCase(), w])
      );

      for (const ord of snapshots) {
        const code = ord.orderNumber.trim().toUpperCase();
        if (!code) continue;
        const watched = watchedMap.get(code);
        const prevStatus = knownOrderStatusRef.current[code] ?? watched?.lastStatus;

        if (
          prevStatus &&
          prevStatus !== ord.status &&
          isNotifiableOrderStatus(ord.status) &&
          !hasNotifiedOrderStatus(code, ord.status)
        ) {
          markNotifiedOrderStatus(code, ord.status);
          const {title} = buildOrderNotificationContent({
            orderNumber: code,
            status: ord.status,
            deliveryMethod: ord.deliveryMethod,
            courierName: ord.courierName,
            storeName: settings.name,
          });
          showOrderStatusPushNotification({
            orderNumber: code,
            status: ord.status,
            deliveryMethod: ord.deliveryMethod,
            courierName: ord.courierName,
            storeName: settings.name,
            storeUrl: settings.storeUrl,
            onClick: () => {
              setViewMode('storefront');
              setTrackerInitialCode(code);
              setIsTrackerOpen(true);
            },
          });
          setToast({
            text: title,
            actionLabel: 'Lacak',
            onAction: () => {
              setTrackerInitialCode(code);
              setIsTrackerOpen(true);
            },
          });
        }

        knownOrderStatusRef.current[code] = ord.status;
        if (watched && watched.lastStatus !== ord.status) {
          upsertWatchedOrder({
            ...watched,
            lastStatus: ord.status,
            deliveryMethod: ord.deliveryMethod ?? watched.deliveryMethod,
            updatedAt: ord.updatedAt,
          });
        }
      }
    },
    [settings.name, settings.storeUrl]
  );

  const pollActiveOrderUpdates = useCallback(async () => {
    if (viewMode !== 'storefront') return;
    const syncedCodes = new Set<string>();

    if (customerToken) {
      try {
        const res = await apiFetch<{orders?: Order[]}>('/api/customer/orders', {
          headers: {Authorization: `Bearer ${customerToken}`},
        });
        if (res.ok && Array.isArray(res.data.orders)) {
          processOrderStatusUpdates(res.data.orders);
          for (const ord of res.data.orders) {
            syncedCodes.add(ord.orderNumber.trim().toUpperCase());
          }
        }
      } catch {
        // ignore transient polling error
      }
    }

    const activeWatched = getWatchedOrders().filter(
      (w) =>
        !syncedCodes.has(w.orderNumber.toUpperCase()) &&
        w.lastStatus !== 'SELESAI' &&
        w.lastStatus !== 'DIBATALKAN' &&
        w.phoneLast4.length >= 4
    );

    for (const watched of activeWatched.slice(0, 4)) {
      try {
        const headers: Record<string, string> = {'Content-Type': 'application/json'};
        if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
        const res = await apiFetch<{
          order?: {
            orderNumber: string;
            status: OrderStatus;
            deliveryMethod: Order['deliveryMethod'];
            courierName?: string;
            updatedAt: string;
          };
        }>('/api/public/orders/track', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: watched.orderNumber,
            phoneLast4: watched.phoneLast4,
          }),
        });
        if (res.ok && res.data.order) {
          processOrderStatusUpdates([res.data.order]);
        }
      } catch {
        // ignore transient polling error
      }
    }
  }, [viewMode, customerToken, processOrderStatusUpdates]);

  useEffect(() => {
    if (viewMode !== 'storefront') return;
    pollActiveOrderUpdates();
    const timer = window.setInterval(() => {
      pollActiveOrderUpdates();
    }, 10000);
    const onFocusOrVisible = () => {
      setNotificationPermission(getBrowserNotificationPermission());
      if (document.visibilityState === 'visible') {
        pollActiveOrderUpdates();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [viewMode, pollActiveOrderUpdates]);

  const handleRequestNotificationPermission = useCallback(async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      sendTestOrderNotification(settings.name);
      setToast({text: 'Notifikasi status pesanan di browser sudah aktif'});
    } else if (perm === 'denied') {
      setToast({text: 'Izin notifikasi diblokir oleh browser'});
    }
  }, [settings.name]);

  const handleSendTestNotification = useCallback(
    () => sendTestOrderNotification(settings.name),
    [settings.name]
  );

  useEffect(() => {
    const handleOffline = () => {
      setToast({
        text: 'Mode Offline aktif — Katalog & keranjang tetap berjalan di perangkat.',
      });
      if (getBrowserNotificationPermission() === 'granted') {
        try {
          new window.Notification(`${settings.name} · Mode Offline`, {
            body: 'Koneksi terputus. Pesanan sementara disimpan di perangkat dan otomatis dikirim saat online.',
            tag: 'tdj-connectivity-status',
          });
        } catch {
          // ignore notification errors
        }
      }
    };

    const handleOnline = () => {
      setToast({
        text: 'Koneksi kembali Online — Menyinkronkan data toko...',
      });
      if (getBrowserNotificationPermission() === 'granted') {
        try {
          new window.Notification(`${settings.name} · Kembali Online`, {
            body: 'Koneksi internet pulih. Antrean offline sedang diunggah ke server.',
            tag: 'tdj-connectivity-status',
          });
        } catch {
          // ignore notification errors
        }
      }
      void syncOfflineQueueNow().then(() => {
        fetchStoreCatalog();
        pollActiveOrderUpdates();
      });
    };

    const handleSyncComplete = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          syncedCount: number;
          remainingCount: number;
          syncedOrders?: {tempOrderNumber?: string; realOrderNumber: string; phoneLast4?: string}[];
          errorMessages?: string[];
        }>
      ).detail;
      if (!detail) return;
      if (Array.isArray(detail.syncedOrders) && detail.syncedOrders.length > 0) {
        for (const ord of detail.syncedOrders) {
          if (ord.tempOrderNumber) {
            replaceWatchedOrderCode(ord.tempOrderNumber, {
              orderNumber: ord.realOrderNumber,
              phoneLast4: ord.phoneLast4 || '',
              lastStatus: 'MENUNGGU',
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }
      if (detail.syncedCount > 0) {
        const firstRealOrder = detail.syncedOrders?.[0]?.realOrderNumber;
        setToast({
          text: `${detail.syncedCount} data offline berhasil dikirim ke server.`,
          actionLabel: firstRealOrder ? 'Lacak' : undefined,
          onAction: firstRealOrder
            ? () => {
                setTrackerInitialCode(firstRealOrder);
                setIsTrackerOpen(true);
              }
            : undefined,
        });
        if (getBrowserNotificationPermission() === 'granted') {
          try {
            new window.Notification(`${settings.name} · Data Tersinkronisasi`, {
              body: `${detail.syncedCount} transaksi/pesanan offline berhasil diunggah ke server.`,
              tag: 'tdj-connectivity-sync',
            });
          } catch {
            // ignore notification errors
          }
        }
        fetchStoreCatalog();
        pollActiveOrderUpdates();
      } else if (detail.errorMessages && detail.errorMessages.length > 0) {
        setToast({
          text: detail.errorMessages[0],
        });
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('tdj-offline-sync-complete', handleSyncComplete);
    if (navigator.onLine !== false) {
      void syncOfflineQueueNow();
    }
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('tdj-offline-sync-complete', handleSyncComplete);
    };
  }, [settings.name, fetchStoreCatalog, pollActiveOrderUpdates]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaBanner(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const handleAddToCart = (product: Product, variant: ProductVariant, quantity: number) => {
    if (variant.stock <= 0) return;
    const itemKey = `${product.id}__${variant.id}`;
    setCartItems((prev) => {
      const existing = prev.find((item) => item.key === itemKey);
      if (existing) {
        const nextQty = Math.min(variant.stock, existing.quantity + quantity);
        return prev.map((item) =>
          item.key === itemKey ? {...item, quantity: nextQty} : item
        );
      }
      return [
        ...prev,
        {
          key: itemKey,
          product,
          variant,
          quantity: Math.min(variant.stock, quantity),
        },
      ];
    });
    setToast({
      text: `${product.name} (${variant.label}) ditambahkan ke keranjang`,
      actionLabel: 'Buka',
      onAction: () => setIsCartOpen(true),
    });
  };

  const handleAddWeighedToCart = (
    product: Product,
    weightGrams: number,
    weightDisplay: string,
    unitPrice: number,
    quantity: number
  ) => {
    const primaryVar = product.variants[0];
    if (!primaryVar) return;
    const availableGrams = getVariantStockGrams(primaryVar);
    const alreadyInCartGrams = cartItems.reduce(
      (sum, item) =>
        item.product.id === product.id && item.isWeighedItem && item.weightGrams
          ? sum + item.weightGrams * item.quantity
          : sum,
      0
    );
    const remainingGrams = Math.max(0, availableGrams - alreadyInCartGrams);
    if (remainingGrams < weightGrams) {
      setToast({
        text: `Sisa stok ${product.name} tidak mencukupi untuk ditambah ke keranjang.`,
        actionLabel: 'Buka',
        onAction: () => setIsCartOpen(true),
      });
      return;
    }
    const maxAdditionalUnits = Math.min(50, Math.floor(remainingGrams / weightGrams));
    const clampedAddQty = Math.min(maxAdditionalUnits, Math.max(1, quantity));
    const itemKey = `${product.id}__${primaryVar.id}__w${weightGrams}`;
    setCartItems((prev) => {
      const existing = prev.find((item) => item.key === itemKey);
      if (existing) {
        const nextQty = Math.min(50, existing.quantity + clampedAddQty);
        return prev.map((item) =>
          item.key === itemKey ? {...item, quantity: nextQty} : item
        );
      }
      return [
        ...prev,
        {
          key: itemKey,
          product,
          variant: {
            ...primaryVar,
            label: weightDisplay,
            price: unitPrice,
          },
          quantity: clampedAddQty,
          isWeighedItem: true,
          weightGrams,
          weightDisplay,
          pricePerKg: product.pricePerKg ?? primaryVar.price,
        },
      ];
    });
    setToast({
      text: `${product.name} (${weightDisplay}) ditambahkan ke keranjang`,
      actionLabel: 'Buka',
      onAction: () => setIsCartOpen(true),
    });
  };

  const handleReorderItems = (orderItems: Order['items']) => {
    let addedCount = 0;
    for (const item of orderItems) {
      const prod = products.find((p) => p.id === item.productId);
      if (item.isWeighedItem && item.weightGrams && prod?.sellByWeight && prod.pricePerKg) {
        const primaryVar = prod.variants[0];
        if (primaryVar && getVariantStockGrams(primaryVar) >= item.weightGrams) {
          const calc = calculatePriceFromGrams({
            grossGrams: item.weightGrams,
            pricePerKg: prod.pricePerKg,
            settings: DEFAULT_SCALE_SETTINGS,
          });
          if (calc.ok) {
            handleAddWeighedToCart(
              prod,
              calc.netGrams,
              calc.weightDisplay,
              calc.finalSubtotal,
              item.quantity
            );
            addedCount += 1;
            continue;
          }
        }
      }
      const variant = prod?.variants.find((v) => v.id === item.variantId);
      if (prod && variant && variant.stock > 0) {
        handleAddToCart(prod, variant, Math.min(variant.stock, item.quantity));
        addedCount += 1;
      }
    }
    if (addedCount > 0) {
      setIsCartOpen(true);
    } else {
      setToast({text: 'Stok produk dari pesanan sebelumnya sedang habis.'});
    }
  };

  const handleUpdateQuantity = (key: string, delta: number) => {
    setCartItems((prev) => {
      const target = prev.find((item) => item.key === key);
      if (!target) return prev;
      return prev
        .map((item) => {
          if (item.key !== key) return item;
          if (item.isWeighedItem && item.weightGrams) {
            const otherUsedGrams = prev.reduce(
              (sum, other) =>
                other.key !== key &&
                other.product.id === item.product.id &&
                other.isWeighedItem &&
                other.weightGrams
                  ? sum + other.weightGrams * other.quantity
                  : sum,
              0
            );
            const liveProd = products.find((p) => p.id === item.product.id);
            const liveVar = liveProd?.variants[0] ?? item.variant;
            const remainingForThisItem = Math.max(
              0,
              getVariantStockGrams(liveVar) - otherUsedGrams
            );
            const maxCap = Math.min(50, Math.floor(remainingForThisItem / item.weightGrams));
            const next = Math.min(maxCap, item.quantity + delta);
            return {...item, quantity: next};
          }
            const liveProd = products.find((p) => p.id === item.product.id);
            const liveVar = liveProd?.variants.find((v) => v.id === item.variant.id) ?? item.variant;
            const maxCap = liveVar.stock;
            const next = Math.min(maxCap, item.quantity + delta);
            return {...item, variant: liveVar, quantity: next};
          })
        .filter((item) => item.quantity > 0);
    });
  };

  const handleRemoveItem = (key: string) => {
    setCartItems((prev) => prev.filter((item) => item.key !== key));
  };

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartQuantities = useMemo(
    () => Object.fromEntries(cartItems.map((item) => [item.key, item.quantity])),
    [cartItems]
  );
  const storeWaDigits = normalizeWhatsappNumber(settings.whatsappNumber || '6285769535733');
  const floatingWaHref = `https://wa.me/${storeWaDigits}?text=${encodeURIComponent(
    `Halo ${settings.name}, saya mau pesan kebutuhan harian.`
  )}`;

  const quotaBanner = mapsQuotaBanner ? (
    <div
      role="alert"
      className="sticky top-0 z-50 bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-950 dark:text-amber-100"
    >
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <p className="truncate sm:whitespace-normal">
            Batas kuota Google Maps tercapai atau kunci peta belum diaktifkan — tampilan beralih ke peta rute lokal.{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 text-amber-900 dark:text-amber-200"
            >
              Panduan Kuota &amp; Billing
            </a>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMapsQuotaBanner(false)}
          aria-label="Tutup pemberitahuan peta"
          className="p-1 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900 rounded cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  ) : null;

  const handleStaffAuthChange = useCallback(
    (nextToken: string | null, nextUser: AuthUser | null) => {
      setStaffToken(nextToken);
      setStaffUser(nextUser);
    },
    []
  );

  const handleCustomerLogout = useCallback(
    (showNotice = false) => {
      if (isFirebaseConfigured) {
        void logoutFirebaseSession();
      }
      setCustomerToken(null);
      setCustomer(null);
      clearOfflineReadCachesByScope('customer:');
      try {
        window.sessionStorage.removeItem(LEGACY_CUSTOMER_SESSION_KEY);
      } catch {
        // ignore
      }
      if (showNotice) {
        setToast({text: 'Anda telah keluar dari akun pelanggan.'});
      }
    },
    []
  );

  const handleModalLogout = useCallback(
    () => handleCustomerLogout(false),
    [handleCustomerLogout]
  );

  if (viewMode === 'portal') {
    return (
      <>
        <SplashIntro storeName={settings.name} logoImage={settings.logoImage} />
        {quotaBanner}
        <StaffPortal
          staffToken={staffToken}
          staffUser={staffUser}
          onStaffAuthChange={handleStaffAuthChange}
          onBackToStorefront={() => {
            setViewMode('storefront');
            fetchStoreCatalog();
          }}
          onStoreDataChanged={fetchStoreCatalog}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors pb-16 lg:pb-0">
      <SplashIntro storeName={settings.name} logoImage={settings.logoImage} />
      <div className={`flex-1 flex flex-col ${isTrackerOpen ? 'print:hidden' : ''}`}>
        {quotaBanner}
        <PWAInstallButton variant="top-strip" storeName={settings.name} />
        <ConnectivityBanner />
        <Header
          storeName={settings.name}
          logoImage={settings.logoImage}
          cartCount={totalCartCount}
          customer={customer}
          activeSection={activeSection}
          whatsappHref={storeWaDigits ? floatingWaHref : undefined}
          onSelectSection={navigateSection}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenTracker={() => {
            setTrackerInitialCode('');
            setIsTrackerOpen(true);
          }}
          onOpenAccount={() => setIsAccountOpen(true)}
          onCustomerLogout={
            customer && customerToken ? () => handleCustomerLogout(true) : undefined
          }
          onOpenPortal={() => setViewMode('portal')}
        />

        <main className="flex-1">
          {activeSection === 'beranda' && (
            <>
              <PromotionalBanner
                promoBanner={settings.promoBanner}
                dismissed={isPromoDismissed}
                onDismiss={() => setPromoDismissedKey(promoSignature)}
                onAction={(targetCategory) => {
                  setSelectedCategory(targetCategory || 'Semua');
                  navigateSection('katalog');
                }}
              />
              <HeroSection
                settings={settings}
                products={products}
                onSelectSection={navigateSection}
                onOpenCategoryCatalog={(category, initialQuery) => {
                  setSelectedCategory(category);
                  setSearchQuery(initialQuery || '');
                  navigateSection('katalog');
                }}
                onSelectProduct={(product) => setSelectedProduct(product)}
                onQuickAdd={(product, variant) => handleAddToCart(product, variant, 1)}
              />
            </>
          )}

          {activeSection === 'katalog' && (
            <ProductCatalog
              products={products}
              loading={catalogLoading}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onSelectProduct={(product) => setSelectedProduct(product)}
              onQuickAdd={(product, variant) => handleAddToCart(product, variant, 1)}
              onQuickAddWeighed={(product, grams, display, price) =>
                handleAddWeighedToCart(product, grams, display, price, 1)
              }
              cartQuantities={cartQuantities}
              onUpdateCartQuantity={handleUpdateQuantity}
              settings={settings}
            />
          )}

          {activeSection === 'lokasi' && (
            <LocationSection
              settings={settings}
              onOpenTracker={() => {
                setTrackerInitialCode('');
                setIsTrackerOpen(true);
              }}
              onSelectSection={navigateSection}
            />
          )}
        </main>

        <Footer settings={settings} />
      </div>

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onAddWeighedToCart={handleAddWeighedToCart}
        cartQuantities={cartQuantities}
        unitOptions={settings?.unitSettings?.options}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        settings={settings}
        customer={customer}
        customerToken={customerToken}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        onSendTestNotification={handleSendTestNotification}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCartItems([])}
        onOrderCreated={(created) => {
          setCartItems([]);
          fetchStoreCatalog();
          const code = created.orderNumber.trim().toUpperCase();
          knownOrderStatusRef.current[code] = 'MENUNGGU';
          upsertWatchedOrder({
            orderNumber: code,
            phoneLast4: created.phoneLast4,
            lastStatus: 'MENUNGGU',
            deliveryMethod: created.deliveryMethod,
            updatedAt: new Date().toISOString(),
          });
        }}
        onOpenTracker={(code) => {
          setTrackerInitialCode(code);
          setIsTrackerOpen(true);
        }}
      />

      <OrderTrackModal
        isOpen={isTrackerOpen}
        onClose={() => setIsTrackerOpen(false)}
        initialCode={trackerInitialCode}
        settings={settings}
        customerToken={customerToken}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        onSendTestNotification={handleSendTestNotification}
        onOrderSynced={(ord) => processOrderStatusUpdates([ord])}
        onCatalogChanged={fetchStoreCatalog}
        onReorderItems={handleReorderItems}
      />

      <CustomerAccountModal
        isOpen={isAccountOpen}
        onClose={() => setIsAccountOpen(false)}
        settings={settings}
        customer={customer}
        customerToken={customerToken}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        onSendTestNotification={handleSendTestNotification}
        onOrdersSynced={processOrderStatusUpdates}
        onAuthenticated={(token, profile) => {
          setCustomerToken(token);
          setCustomer(profile);
        }}
        onLogout={handleModalLogout}
        onOpenOrderTracker={(code) => {
          setTrackerInitialCode(code);
          setIsTrackerOpen(true);
        }}
        onReorderItems={handleReorderItems}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-18 lg:bottom-20 left-4 right-4 sm:left-auto sm:right-5 z-40 sm:max-w-sm bg-zinc-900 dark:bg-zinc-800 border border-zinc-800 dark:border-zinc-700 text-white px-4 py-3 rounded-lg shadow-lg flex items-center justify-between sm:justify-start gap-3 text-sm print:hidden"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{toast.text}</span>
          </span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const action = toast.onAction;
                setToast(null);
                action?.();
              }}
              className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {storeWaDigits && !isCartOpen && !isTrackerOpen && !isAccountOpen && (
        <a
          href={floatingWaHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Pesan langsung lewat WhatsApp ${settings.name}`}
          className="hidden lg:inline-flex fixed bottom-5 right-5 z-30 items-center gap-2 px-4 py-3 rounded-xl bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold shadow-lg hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors print:hidden"
        >
          <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Pesan via WA</span>
        </a>
      )}

      <div className="print:hidden">
        <MobileBottomNav
          activeSection={activeSection}
          activeOverlay={
            isCartOpen
              ? 'cart'
              : isTrackerOpen
                ? 'tracker'
                : isAccountOpen
                  ? 'account'
                  : null
          }
          cartCount={totalCartCount}
          hasCustomer={Boolean(customer && customerToken)}
          onSelectSection={navigateSection}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenTracker={() => {
            setTrackerInitialCode('');
            setIsTrackerOpen(true);
          }}
          onOpenAccount={() => setIsAccountOpen(true)}
        />
      </div>
    </div>
  );
}
