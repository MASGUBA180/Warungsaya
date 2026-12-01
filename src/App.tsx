import {AlertTriangle, Check, MessageCircle, X} from 'lucide-react';
import {MotionConfig} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {CartDrawer, CartItem} from './components/CartDrawer';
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
import {
  type BrowserNotificationPermissionState,
  buildOrderNotificationContent,
  getBrowserNotificationPermission,
  getWatchedOrders,
  hasNotifiedOrderStatus,
  isNotifiableOrderStatus,
  markNotifiedOrderStatus,
  requestBrowserNotificationPermission,
  sendTestOrderNotification,
  showOrderStatusPushNotification,
  upsertWatchedOrder,
} from './lib/browserNotifications';
import {normalizeWhatsappNumber} from './lib/qrisHelpers';
import {
  DEFAULT_STORE_SETTINGS,
  INITIAL_PUBLIC_PRODUCTS,
} from './lib/storeData';
import {ThemeProvider} from './lib/themeContext';
import {apiFetch} from './lib/apiClient';
import type {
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
const CUSTOMER_SESSION_KEY = 'tdj_customer_session_v1';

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

function readInitialCustomerSession(): {token: string | null; customer: CustomerProfile | null} {
  try {
    const raw = window.sessionStorage.getItem(CUSTOMER_SESSION_KEY);
    if (!raw) return {token: null, customer: null};
    const parsed = JSON.parse(raw) as {token?: string; customer?: CustomerProfile};
    if (parsed.token && parsed.customer) {
      return {token: parsed.token, customer: parsed.customer};
    }
  } catch {
    // ignore
  }
  return {token: null, customer: null};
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
  const initialCustomer = readInitialCustomerSession();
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

  // Customer session persisted in sessionStorage
  const [customerToken, setCustomerToken] = useState<string | null>(initialCustomer.token);
  const [customer, setCustomer] = useState<CustomerProfile | null>(initialCustomer.customer);
  const [isAccountOpen, setIsAccountOpen] = useState(false);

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
      if (Array.isArray(res.data.products)) setProducts(res.data.products);
    } catch {
      // keep existing state on transient error
    } finally {
      setCatalogLoading(false);
    }
  }, []);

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
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore quota errors
    }
  }, [cartItems]);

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
          try {
            window.sessionStorage.setItem(
              CUSTOMER_SESSION_KEY,
              JSON.stringify({token: customerToken, customer: res.data.customer})
            );
          } catch {
            // ignore
          }
        } else if (res.status === 401) {
          setCustomerToken(null);
          setCustomer(null);
          window.sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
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
    const timer = window.setTimeout(() => setToast(null), 3200);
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
        const params = new URLSearchParams({
          code: watched.orderNumber,
          phone: watched.phoneLast4,
        });
        const res = await apiFetch<{
          order?: {
            orderNumber: string;
            status: OrderStatus;
            deliveryMethod: Order['deliveryMethod'];
            courierName?: string;
            updatedAt: string;
          };
        }>(`/api/public/orders/track?${params.toString()}`);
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

  const handleReorderItems = (orderItems: Order['items']) => {
    let addedCount = 0;
    for (const item of orderItems) {
      const prod = products.find((p) => p.id === item.productId);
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
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const next = Math.min(item.variant.stock, item.quantity + delta);
          return {...item, quantity: next};
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (key: string) => {
    setCartItems((prev) => prev.filter((item) => item.key !== key));
  };

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartQuantities = useMemo(
    () => Object.fromEntries(cartItems.map((item) => [item.key, item.quantity])),
    [cartItems]
  );
  const storeWaDigits = normalizeWhatsappNumber(settings.whatsappNumber || '6281279008899');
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

  if (viewMode === 'portal') {
    return (
      <>
        {quotaBanner}
        <StaffPortal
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
      {quotaBanner}
      <Header
        storeName={settings.name}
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
              onSelectSection={navigateSection}
              onOpenCategoryCatalog={(category, initialQuery) => {
                setSelectedCategory(category);
                setSearchQuery(initialQuery || '');
                navigateSection('katalog');
              }}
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
            cartQuantities={cartQuantities}
            onUpdateCartQuantity={handleUpdateQuantity}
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

      <Footer
        settings={settings}
        activeSection={activeSection}
        whatsappHref={storeWaDigits ? floatingWaHref : undefined}
        onSelectSection={navigateSection}
        onOpenTracker={() => {
          setTrackerInitialCode('');
          setIsTrackerOpen(true);
        }}
        onOpenAccount={() => setIsAccountOpen(true)}
        onOpenPortal={() => setViewMode('portal')}
      />

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        cartQuantities={cartQuantities}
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
      />

      <CustomerAccountModal
        isOpen={isAccountOpen}
        onClose={() => setIsAccountOpen(false)}
        customer={customer}
        customerToken={customerToken}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        onSendTestNotification={handleSendTestNotification}
        onOrdersSynced={processOrderStatusUpdates}
        onAuthenticated={(token, profile) => {
          setCustomerToken(token);
          setCustomer(profile);
          try {
            window.sessionStorage.setItem(
              CUSTOMER_SESSION_KEY,
              JSON.stringify({token, customer: profile})
            );
          } catch {
            // ignore
          }
        }}
        onLogout={() => {
          setCustomerToken(null);
          setCustomer(null);
          try {
            window.sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
          } catch {
            // ignore
          }
        }}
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
          className="fixed bottom-18 lg:bottom-20 left-4 right-4 sm:left-auto sm:right-5 z-40 sm:max-w-sm bg-zinc-900 dark:bg-zinc-800 border border-zinc-800 dark:border-zinc-700 text-white px-4 py-3 rounded-lg shadow-lg flex items-center justify-between sm:justify-start gap-3 text-sm"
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
          className="hidden lg:inline-flex fixed bottom-5 right-5 z-30 items-center gap-2 px-4 py-3 rounded-xl bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold shadow-lg hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors"
        >
          <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Pesan via WA</span>
        </a>
      )}

      <MobileBottomNav
        activeSection={activeSection}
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
  );
}
