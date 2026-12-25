import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Boxes,
  Calculator,
  Check,
  CloudOff,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Moon,
  Navigation,
  PackagePlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  UserCircle2,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import {FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {AppStatusModal} from '../AppStatusModal';
import {ConnectivityBanner} from '../ConnectivityBanner';
import {PWAInstallButton} from '../PWAInstallButton';
import {computeStockAlerts, StockNotificationCenter} from './StockNotificationCenter';
import {apiFetch} from '../../lib/apiClient';
import {isFirebaseConfigured} from '../../lib/firebase';
import {
  loginStaffWithGoogle,
  logoutFirebaseSession,
  restoreCurrentStaffSession,
  seedCatalogToFirestore,
  subscribeStaffOrders,
} from '../../lib/firebaseStore';
import {
  clearOfflineReadCachesByScope,
  useOfflineConnectivity,
} from '../../lib/offlineSync';
import {
  formatRupiah,
  ROLE_HIERARCHY_LEVEL,
  ROLE_LABELS,
  ROLE_SCOPE_DESCRIPTIONS,
} from '../../lib/storeData';
import {useTheme} from '../../lib/themeContext';
import type {
  AuditLogEntry,
  AuthUser,
  CashierShift,
  ComplaintRecord,
  CustomerProfile,
  DivisionRole,
  KasbonRecord,
  LedgerEntry,
  Order,
  OwnerApprovalRequest,
  Product,
  PublicStaffProfile,
  StockMovement,
  StoreSettings,
  SupplierDelivery,
  TrialRecord,
  WhatsappGatewayPublicStatus,
} from '../../types/store';
import {CashierPosTab} from './CashierPosTab';
import {ComplaintsTab} from './ComplaintsTab';
import {CourierTab} from './CourierTab';
import {FinanceTab} from './FinanceTab';
import {OverviewMetrics, OwnerOverviewTab} from './OwnerOverviewTab';
import {SupplierTab} from './SupplierTab';
import {WarehouseTab} from './WarehouseTab';

type OpsTab =
  | 'overview'
  | 'kasir'
  | 'gudang'
  | 'pemasok'
  | 'kurir'
  | 'keuangan'
  | 'komplain'
  | 'admin';

interface StaffPortalProps {
  staffToken: string | null;
  staffUser: AuthUser | null;
  onStaffAuthChange: (token: string | null, user: AuthUser | null) => void;
  onBackToStorefront: () => void;
  onStoreDataChanged: () => void;
}

const TAB_CONFIG: {
  id: OpsTab;
  label: string;
  roles: DivisionRole[];
}[] = [
  {id: 'overview', label: 'Ringkasan Pemilik', roles: ['PEMILIK', 'DIREKTUR']},
  {id: 'kasir', label: 'Kasir & POS', roles: ['PEMILIK', 'DIREKTUR', 'KASIR']},
  {id: 'gudang', label: 'Gudang & Stok', roles: ['PEMILIK', 'DIREKTUR', 'GUDANG']},
  {
    id: 'pemasok',
    label: 'Pemasok & Suplai',
    roles: ['PEMILIK', 'DIREKTUR', 'GUDANG', 'PEMASOK'],
  },
  {id: 'kurir', label: 'Kurir & Peta Antar', roles: ['PEMILIK', 'DIREKTUR', 'KURIR']},
  {
    id: 'keuangan',
    label: 'Keuangan & Kasbon',
    roles: ['PEMILIK', 'DIREKTUR', 'KEUANGAN', 'KASIR'],
  },
  {
    id: 'komplain',
    label: 'Komplain & Retur',
    roles: ['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG'],
  },
  {id: 'admin', label: 'Etalase, Staf & Pengaturan', roles: ['PEMILIK', 'DIREKTUR']},
];

const TAB_ICONS: Record<OpsTab, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  kasir: Calculator,
  gudang: Boxes,
  pemasok: PackagePlus,
  kurir: Navigation,
  keuangan: Wallet,
  komplain: MessageSquareWarning,
  admin: UserCog,
};

function getTabLabelForRole(tab: {id: OpsTab; label: string}, role: DivisionRole): string {
  if (tab.id === 'overview' && role === 'DIREKTUR') {
    return 'Ringkasan Direktur';
  }
  if (tab.id === 'pemasok') {
    if (role === 'PEMASOK') return 'Suplai Pemasok';
    if (role === 'GUDANG') return 'Terima Pemasok';
    return 'Pemasok & Suplai';
  }
  if (tab.id === 'keuangan' && role === 'KASIR') {
    return 'Kasbon Pelanggan';
  }
  return tab.label;
}

const LEGACY_STAFF_TOKEN_KEY = 'tdj_staff_token_v1';

function playStaffOnlineOrderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [
      {freq: 880, start: 0, dur: 0.14},
      {freq: 1174.66, start: 0.16, dur: 0.22},
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = t.freq;
      gain.gain.setValueAtTime(0.14, now + t.start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // ignore Web Audio block prior to user interaction
  }
}

export function StaffPortal({
  staffToken,
  staffUser,
  onStaffAuthChange,
  onBackToStorefront,
  onStoreDataChanged,
}: StaffPortalProps) {
  const {theme, toggleTheme} = useTheme();
  const isDark = theme === 'dark';
  const {isOnline} = useOfflineConnectivity();
  const [showAppStatusModal, setShowAppStatusModal] = useState(false);

  // Staff session kept strictly in JS memory via lifted App state
  const authToken = staffToken;
  const user = staffUser;
  const userRef = useRef(user);
  userRef.current = user;
  const [authStatus, setAuthStatus] = useState<{
    ownerClaimed: boolean;
    envPasscodeActive: boolean;
    requiresSetupCode?: boolean;
    staffDisabledInStatic?: boolean;
  } | null>(null);
  const [authStorageMode, setAuthStorageMode] = useState<'server' | 'browser' | null>(null);
  const [authTab, setAuthTab] = useState<'claim' | 'login'>('login');

  // Claim / Login forms
  const [claimName, setClaimName] = useState('');
  const [claimUsername, setClaimUsername] = useState('');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [claimSetupCode, setClaimSetupCode] = useState('');
  const [showClaimPass, setShowClaimPass] = useState(false);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPasscode, setLoginPasscode] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Operational state
  const [activeTab, setActiveTab] = useState<OpsTab>('overview');
  const [opsLoading, setOpsLoading] = useState(false);
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [supplierDeliveries, setSupplierDeliveries] = useState<SupplierDelivery[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [kasbon, setKasbon] = useState<KasbonRecord[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [shifts, setShifts] = useState<CashierShift[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<OwnerApprovalRequest[]>([]);
  const [trialRecords, setTrialRecords] = useState<TrialRecord[]>([]);
  const [staff, setStaff] = useState<PublicStaffProfile[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [couriers, setCouriers] = useState<PublicStaffProfile[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [whatsappAutoEnabled, setWhatsappAutoEnabled] = useState(false);
  const [whatsappGatewayStatus, setWhatsappGatewayStatus] =
    useState<WhatsappGatewayPublicStatus | null>(null);
  const [stockNotifOpen, setStockNotifOpen] = useState(false);
  const [dismissedStockSignature, setDismissedStockSignature] = useState<string | null>(null);
  const [dismissedOnlineSig, setDismissedOnlineSig] = useState<string | null>(null);
  const [cloudCatalogSeeded, setCloudCatalogSeeded] = useState<boolean>(true);
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');
  const seenOnlinePendingIdsRef = useRef<Set<string> | null>(null);

  // Self-service password change modal, user profile modal & mobile sidebar drawer state
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [showCurrentPassInput, setShowCurrentPassInput] = useState(false);
  const [showNewPassInput, setShowNewPassInput] = useState(false);
  const [passChangeError, setPassChangeError] = useState('');
  const [passChangeSuccess, setPassChangeSuccess] = useState('');
  const [savingPassChange, setSavingPassChange] = useState(false);

  useEffect(() => {
    if (!mobileSidebarOpen && !showProfileModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSidebarOpen(false);
        setShowProfileModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen, showProfileModal]);

  useEffect(() => {
    apiFetch<{
      ownerClaimed: boolean;
      envPasscodeActive: boolean;
      requiresSetupCode?: boolean;
      staffDisabledInStatic?: boolean;
    }>('/api/auth/status')
      .then((res) => {
        setAuthStorageMode(res.storageMode);
        if (!res.ok) {
          setAuthStatus({
            ownerClaimed: true,
            envPasscodeActive: false,
            requiresSetupCode: false,
            staffDisabledInStatic: res.storageMode === 'browser',
          });
          setAuthTab('login');
          return;
        }
        setAuthStatus(res.data);
        const canClaim =
          res.storageMode === 'server' &&
          !res.data.staffDisabledInStatic &&
          !res.data.ownerClaimed &&
          !res.data.envPasscodeActive &&
          Boolean(res.data.requiresSetupCode);
        setAuthTab(canClaim ? 'claim' : 'login');
      })
      .catch(() => {
        setAuthStatus({
          ownerClaimed: true,
          envPasscodeActive: false,
          requiresSetupCode: false,
          staffDisabledInStatic: true,
        });
        setAuthTab('login');
      });
  }, []);

  const loadOperationalData = useCallback(
    async (token: string, silent = false) => {
      if (!silent) setOpsLoading(true);
      try {
        const res = await apiFetch<{
          user: AuthUser;
          overview: OverviewMetrics;
          products?: Product[];
          orders?: Order[];
          stockMovements?: StockMovement[];
          supplierDeliveries?: SupplierDelivery[];
          ledger?: LedgerEntry[];
          kasbon?: KasbonRecord[];
          complaints?: ComplaintRecord[];
          shifts?: CashierShift[];
          auditLogs?: AuditLogEntry[];
          approvalRequests?: OwnerApprovalRequest[];
          trialRecords?: TrialRecord[];
          staff?: PublicStaffProfile[];
          customers?: CustomerProfile[];
          couriers?: PublicStaffProfile[];
          settings?: StoreSettings | null;
          whatsappAutoEnabled?: boolean;
          whatsappGatewayStatus?: WhatsappGatewayPublicStatus | null;
          cloudCatalogSeeded?: boolean;
        }>('/api/ops/bootstrap', {
          headers: {Authorization: `Bearer ${token}`},
        });
        if (!res.ok) {
          if (res.status === 401) {
            try {
              window.sessionStorage.removeItem(LEGACY_STAFF_TOKEN_KEY);
            } catch {
              // ignore storage errors
            }
            onStaffAuthChange(null, null);
          }
          return;
        }
        const data = res.data;
        const prevUser = userRef.current;
        if (
          !prevUser ||
          prevUser.id !== data.user.id ||
          prevUser.role !== data.user.role ||
          prevUser.displayName !== data.user.displayName ||
          prevUser.username !== data.user.username
        ) {
          onStaffAuthChange(token, data.user);
        }
        setActiveTab((prev) => {
          const allowed = TAB_CONFIG.filter((t) => t.roles.includes(data.user.role));
          return allowed.some((t) => t.id === prev) ? prev : allowed[0]?.id || 'kasir';
        });
        setOverview(data.overview);
        setProducts(data.products || []);
        setOrders(data.orders || []);
        setStockMovements(data.stockMovements || []);
        setSupplierDeliveries(data.supplierDeliveries || []);
        setLedger(data.ledger || []);
        setKasbon(data.kasbon || []);
        setComplaints(data.complaints || []);
        setShifts(data.shifts || []);
        setAuditLogs(data.auditLogs || []);
        setApprovalRequests(data.approvalRequests || []);
        setTrialRecords(data.trialRecords || []);
        setStaff(data.staff || []);
        setCustomers(data.customers || []);
        setCouriers(data.couriers || []);
        setSettings(data.settings || null);
        setWhatsappAutoEnabled(Boolean(data.whatsappAutoEnabled));
        setWhatsappGatewayStatus(data.whatsappGatewayStatus ?? null);
        if (typeof data.cloudCatalogSeeded === 'boolean') {
          setCloudCatalogSeeded(data.cloudCatalogSeeded);
        }
        onStoreDataChanged();
      } finally {
        if (!silent) setOpsLoading(false);
      }
    },
    [onStoreDataChanged, onStaffAuthChange]
  );

  useEffect(() => {
    if (authToken && !overview) {
      loadOperationalData(authToken);
    }
  }, [authToken, overview, loadOperationalData]);

  useEffect(() => {
    if (!authToken || !user) return;
    const timer = window.setInterval(() => {
      loadOperationalData(authToken, true);
    }, 20000);
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        loadOperationalData(authToken, true);
      }
    };
    const onOfflineSynced = (e: Event) => {
      const detail = (e as CustomEvent<{syncedCount?: number}>).detail;
      if ((detail?.syncedCount ?? 0) > 0) {
        loadOperationalData(authToken, true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('tdj-offline-sync-complete', onOfflineSynced);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('tdj-offline-sync-complete', onOfflineSynced);
    };
  }, [authToken, user, loadOperationalData]);

  // Auto-restore active Google Firebase staff session after page reload
  useEffect(() => {
    if (!isFirebaseConfigured || authToken || user) return;
    let cancelled = false;
    void restoreCurrentStaffSession().then((session) => {
      if (cancelled || !session) return;
      onStaffAuthChange(session.token, session.user);
      setActiveTab(pickDefaultTabForRole(session.user.role));
    });
    return () => {
      cancelled = true;
    };
  }, [authToken, user, onStaffAuthChange]);

  // Live Firestore order listener for instant incoming order updates & chime
  useEffect(() => {
    if (!isFirebaseConfigured || !authToken || !user) return;
    if (!['PEMILIK', 'DIREKTUR', 'KASIR', 'GUDANG', 'KURIR', 'KEUANGAN'].includes(user.role)) return;
    const unsubscribe = subscribeStaffOrders(
      (liveOrders) => {
        setOrders(liveOrders);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('Live order listener error:', msg);
        setSeedMessage(`Sinkronisasi pesanan live tertunda: ${msg}`);
      }
    );
    return unsubscribe;
  }, [authToken, user]);

  useEffect(() => {
    if (!authToken || !user) {
      seenOnlinePendingIdsRef.current = null;
      return;
    }
    const pendingIds = orders
      .filter((o) => o.source === 'ONLINE' && o.status === 'MENUNGGU')
      .map((o) => o.id);
    if (seenOnlinePendingIdsRef.current === null) {
      seenOnlinePendingIdsRef.current = new Set(pendingIds);
      return;
    }
    const hasNewOrder = pendingIds.some((id) => !seenOnlinePendingIdsRef.current?.has(id));
    if (hasNewOrder) {
      playStaffOnlineOrderChime();
    }
    seenOnlinePendingIdsRef.current = new Set(pendingIds);
  }, [orders, authToken, user]);

  const pickDefaultTabForRole = (role: DivisionRole): OpsTab => {
    const firstAllowed = TAB_CONFIG.find((t) => t.roles.includes(role));
    return firstAllowed ? firstAllowed.id : 'kasir';
  };

  const handleBootstrapOwner = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const cleanId = claimUsername
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '');

      const res = await apiFetch<{token?: string; user?: AuthUser; error?: string}>(
        '/api/auth/bootstrap-owner',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            displayName: claimName.trim(),
            username: cleanId,
            passcode: claimPasscode,
            setupCode: claimSetupCode.trim().toUpperCase(),
          }),
        }
      );
      if (!res.ok || !res.data.token || !res.data.user) {
        setAuthError(res.data.error || 'Gagal membuat akun pemilik.');
        return;
      }
      setClaimSetupCode('');
      onStaffAuthChange(res.data.token, res.data.user);
      setActiveTab(pickDefaultTabForRole(res.data.user.role));
      await loadOperationalData(res.data.token);
    } catch {
      setAuthError('Gagal menghubungi server Toko Dimas Jaya.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{token?: string; user?: AuthUser; error?: string}>(
        '/api/auth/login',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            username: loginUsername.trim().toLowerCase(),
            passcode: loginPasscode,
          }),
        }
      );
      if (!res.ok || !res.data.token || !res.data.user) {
        setAuthError(res.data.error || 'ID/username atau kata sandi salah.');
        return;
      }
      onStaffAuthChange(res.data.token, res.data.user);
      setLoginPasscode('');
      setActiveTab(pickDefaultTabForRole(res.data.user.role));
      await loadOperationalData(res.data.token);
    } catch {
      setAuthError('Gagal menghubungi server Toko Dimas Jaya.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleStaffLogin = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await loginStaffWithGoogle();
      if (!res.ok || !res.data.token || !res.data.user) {
        setAuthError(res.data.error || 'Gagal masuk dengan akun Google.');
        return;
      }
      onStaffAuthChange(res.data.token, res.data.user);
      setActiveTab(pickDefaultTabForRole(res.data.user.role));
      await loadOperationalData(res.data.token);
    } catch {
      setAuthError('Gagal menghubungi autentikasi Google Firebase.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSeedCloudCatalog = async () => {
    if (!authToken) return;
    setSeedMessage('');
    setSeedingCloud(true);
    try {
      const res = await seedCatalogToFirestore();
      if (!res.ok) {
        setSeedMessage(res.data.error || 'Gagal menyimpan katalog awal ke cloud.');
        return;
      }
      setCloudCatalogSeeded(true);
      setSeedMessage(`Berhasil menyimpan ${res.data.seededCount} produk awal ke Firebase Cloud.`);
      await loadOperationalData(authToken);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      try {
        const parsed = JSON.parse(raw) as {error?: string; path?: string};
        setSeedMessage(
          `Gagal menyimpan ke ${parsed.path || 'cloud'}: ${parsed.error || raw}`
        );
      } catch {
        setSeedMessage(`Gagal menyimpan katalog awal ke cloud: ${raw}`);
      }
    } finally {
      setSeedingCloud(false);
    }
  };

  const handleLogout = () => {
    clearOfflineReadCachesByScope('staff:');
    if (isFirebaseConfigured) {
      void logoutFirebaseSession();
    }
    try {
      window.sessionStorage.removeItem(LEGACY_STAFF_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
    setShowAppStatusModal(false);
    setLoginPasscode('');
    setClaimPasscode('');
    setClaimSetupCode('');
    setAuthError('');
    setShowProfileModal(false);
    setMobileSidebarOpen(false);
    onStaffAuthChange(null, null);
    setOverview(null);
    const canClaim =
      authStorageMode === 'server' &&
      !authStatus?.staffDisabledInStatic &&
      !authStatus?.ownerClaimed &&
      !authStatus?.envPasscodeActive &&
      Boolean(authStatus?.requiresSetupCode);
    setAuthTab(canClaim ? 'claim' : 'login');
  };

  const handleOpenChangePass = () => {
    setShowChangePassModal(true);
    setCurrentPassInput('');
    setNewPassInput('');
    setPassChangeError('');
    setPassChangeSuccess('');
  };

  const handleSubmitChangePass = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setPassChangeError('');
    setPassChangeSuccess('');
    setSavingPassChange(true);
    try {
      const res = await apiFetch<{updated?: boolean; error?: string}>('/api/ops/me/password', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPasscode: currentPassInput,
          newPasscode: newPassInput,
        }),
      });
      if (!res.ok) {
        setPassChangeError(res.data.error || 'Gagal mengganti kata sandi.');
        return;
      }
      setPassChangeSuccess('Kata sandi akun Anda berhasil diperbarui.');
      setCurrentPassInput('');
      setNewPassInput('');
    } catch {
      setPassChangeError('Gagal menghubungi server Toko Dimas Jaya.');
    } finally {
      setSavingPassChange(false);
    }
  };

  // Unauthenticated view (or static mode lockdown): Wait for authStatus, then enforce server-only login / setup-code claim
  const isStaticLocked = authStorageMode === 'browser' || Boolean(authStatus?.staffDisabledInStatic);
  if (!authToken || !user || isStaticLocked) {
    const canClaimOwner =
      !isStaticLocked &&
      Boolean(
        authStatus &&
          !authStatus.ownerClaimed &&
          !authStatus.envPasscodeActive &&
          authStatus.requiresSetupCode
      );

    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0F3F22] via-[#14532D] to-[#1D6B3C] dark:from-[#04170C] dark:via-[#082616] dark:to-[#0C3520] text-zinc-900 dark:text-zinc-100 flex flex-col justify-between transition-colors">
        <ConnectivityBanner />
        <div className="flex-1 flex flex-col justify-center p-4 sm:p-6">
        <div className="max-w-md w-full mx-auto my-auto space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToStorefront}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 border border-emerald-200/35 text-sm font-semibold text-white whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Kembali ke Etalase Toko</span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
                title={isDark ? 'Mode Terang' : 'Mode Gelap'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-xl bg-emerald-950/45 hover:bg-emerald-950/65 border border-emerald-200/30 text-xs font-semibold text-emerald-50 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    <span>Terang</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-emerald-200" aria-hidden="true" />
                    <span>Gelap</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-emerald-200/70 dark:border-emerald-800/70 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-50 via-[#ECFDF5] to-emerald-50/70 dark:from-emerald-950/70 dark:via-emerald-900/40 dark:to-emerald-950/60 border-b border-emerald-100 dark:border-emerald-900/60 px-6 sm:px-8 py-5">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-[#14532D] dark:text-emerald-300">
                <span className="w-7 h-7 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white inline-flex items-center justify-center shrink-0">
                  <Store className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span>Toko Dimas Jaya · Gang Makam, Gunung Batin Udik</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-2.5 text-balance">
                Portal Pemilik, Direktur &amp; Divisi Toko
              </h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-1.5 leading-relaxed">
                {isStaticLocked
                  ? 'Portal admin dan operasional staf dikunci pada halaman publik statis untuk melindungi akses toko.'
                  : canClaimOwner && authTab === 'claim'
                    ? 'Masukkan kode aktivasi server untuk mendaftarkan akun Pemilik utama toko.'
                    : 'Masuk menggunakan ID/username dan kata sandi akun Pemilik, Direktur, atau staf divisi.'}
              </p>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              {!isOnline && !isStaticLocked && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg p-3"
                >
                  <CloudOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>
                    Perangkat sedang offline — Masuk ke Portal Staf memerlukan koneksi internet ke server resmi toko.
                  </span>
                </div>
              )}

            {!authStatus ? (
              <div className="space-y-3 animate-pulse py-4">
                <div className="h-10 bg-zinc-100 dark:bg-zinc-800 rounded-lg" />
                <div className="h-10 bg-zinc-100 dark:bg-zinc-800 rounded-lg" />
                <div className="h-11 bg-zinc-200 dark:bg-zinc-700 rounded-lg" />
              </div>
            ) : isFirebaseConfigured ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#14532D] dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Login Cloud Terverifikasi</span>
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200/90 leading-relaxed">
                    Masuk dengan akun Google Pemilik atau email staf yang sudah diizinkan. Data pesanan, stok, dan harga langsung tersinkronisasi antara etalase pelanggan dan portal admin.
                  </p>
                </div>

                {authError && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3">
                    {authError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleGoogleStaffLogin}
                  className="w-full py-3 px-4 min-h-[46px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{authLoading ? 'Memverifikasi Google...' : 'Masuk dengan Akun Google'}</span>
                </button>

                <button
                  type="button"
                  onClick={onBackToStorefront}
                  className="w-full py-2.5 px-4 min-h-[42px] rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Kembali ke Etalase Toko
                </button>
              </div>
            ) : isStaticLocked ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-950 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    <span>Portal Pemilik &amp; Staf Terkunci di Mode Statis</span>
                  </div>
                  <p className="text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
                    Halaman publik tanpa server backend hanya melayani etalase belanja pelanggan. Pendaftaran admin dan login operasional staf dinonaktifkan sepenuhnya di mode statis agar pengunjung umum tidak bisa mengambil alih akses toko.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onBackToStorefront}
                  className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
                >
                  Kembali ke Etalase Toko
                </button>
              </div>
            ) : (
              <>
                {canClaimOwner && (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('claim');
                        setAuthError('');
                      }}
                      className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        authTab === 'claim'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      Aktivasi Pemilik
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('login');
                        setAuthError('');
                      }}
                      className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        authTab === 'login'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      Sudah Punya Akun
                    </button>
                  </div>
                )}

                {canClaimOwner && authTab === 'claim' ? (
                  <form onSubmit={handleBootstrapOwner} className="space-y-4">
                    <div>
                      <label htmlFor="claim-setup-code" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Kode Aktivasi Server (Sekali Pakai)
                      </label>
                      <input
                        id="claim-setup-code"
                        type="text"
                        required
                        value={claimSetupCode}
                        onChange={(e) => setClaimSetupCode(e.target.value)}
                        placeholder="Masukkan kode dari log server"
                        className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono uppercase bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                        Kode aktivasi hanya tampil pada log konsol server resmi toko.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="claim-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Nama Pemilik
                      </label>
                      <input
                        id="claim-name"
                        type="text"
                        required
                        value={claimName}
                        onChange={(e) => setClaimName(e.target.value)}
                        placeholder="Contoh: Dimas Jaya"
                        className="w-full px-3 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="claim-username" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Buat ID / Username Pemilik
                      </label>
                      <input
                        id="claim-username"
                        type="text"
                        required
                        minLength={3}
                        value={claimUsername}
                        onChange={(e) => setClaimUsername(e.target.value)}
                        placeholder="Contoh: dimas atau pemilik"
                        className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                        Minimal 3 karakter (huruf kecil, angka, titik, atau garis bawah tanpa spasi).
                      </p>
                    </div>

                    <div>
                      <label htmlFor="claim-pass" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Buat Kata Sandi Pemilik (Minimal 6 karakter)
                      </label>
                      <div className="relative">
                        <input
                          id="claim-pass"
                          type={showClaimPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={claimPasscode}
                          onChange={(e) => setClaimPasscode(e.target.value)}
                          placeholder="Ketik kata sandi baru Anda"
                          className="w-full px-3 pr-10 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowClaimPass((v) => !v)}
                          aria-label={showClaimPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          {showClaimPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {authError && (
                      <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3">
                        {authError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                    >
                      {authLoading ? 'Memverifikasi...' : 'Aktivasi Akun Pemilik & Masuk'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label htmlFor="login-user" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        ID / Username Pemilik, Direktur, atau Staf
                      </label>
                      <input
                        id="login-user"
                        type="text"
                        required
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        placeholder="Masukkan ID / username Anda"
                        className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="login-pass" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                        Kata Sandi
                      </label>
                      <div className="relative">
                        <input
                          id="login-pass"
                          type={showLoginPass ? 'text' : 'password'}
                          required
                          value={loginPasscode}
                          onChange={(e) => setLoginPasscode(e.target.value)}
                          placeholder="Masukkan kata sandi"
                          className="w-full px-3 pr-10 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPass((v) => !v)}
                          aria-label={showLoginPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {authError && (
                      <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3">
                        {authError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                    >
                      {authLoading ? 'Memeriksa...' : 'Masuk ke Ruang Operasional'}
                    </button>

                    {!canClaimOwner && (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                          Lupa ID atau sandi staf? Minta Pemilik atau Direktur mereset lewat menu{' '}
                          <span className="font-medium text-zinc-700 dark:text-zinc-200">
                            Etalase, Staf &amp; Pengaturan
                          </span>
                          . Lupa akses Pemilik utama? Hubungi pengelola server resmi toko.
                        </p>
                      </div>
                    )}
                  </form>
                )}
              </>
            )}
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  const canAccessDiagnostics = Boolean(
    authToken && user && (user.role === 'PEMILIK' || user.role === 'DIREKTUR')
  );
  const allowedTabs = TAB_CONFIG.filter((t) => t.roles.includes(user.role));
  const currentTabConfig = allowedTabs.find((t) => t.id === activeTab) ?? allowedTabs[0];
  const openComplaintsBadge = complaints.filter(
    (c) => c.status === 'BARU' || c.status === 'DIPROSES'
  ).length;
  const pendingSupplierBadge = supplierDeliveries.filter(
    (d) => d.status === 'MENUNGGU_TERIMA'
  ).length;
  const activeCourierBadge = orders.filter((o) => o.status === 'DIANTAR').length;
  const pendingOnlineOrders = orders.filter(
    (o) => o.source === 'ONLINE' && o.status === 'MENUNGGU'
  );
  const activeOnlineBadge = orders.filter(
    (o) => o.source === 'ONLINE' && (o.status === 'MENUNGGU' || o.status === 'DISIAPKAN')
  ).length;
  const pendingOnlineSig = pendingOnlineOrders.map((o) => `${o.id}:${o.status}`).join('|');
  const showNewOnlineOrderBanner =
    pendingOnlineOrders.length > 0 && dismissedOnlineSig !== pendingOnlineSig;

  const stockAlerts = computeStockAlerts(products, supplierDeliveries);
  const outOfStockAlertsCount = stockAlerts.filter((a) => a.severity === 'OUT_OF_STOCK').length;
  const lowStockOnlyAlertsCount = stockAlerts.filter((a) => a.severity === 'LOW_STOCK').length;
  const stockAlertSignature = stockAlerts.map((a) => `${a.key}:${a.stock}`).join('|');
  const showPriorityStockBanner =
    ['PEMILIK', 'DIREKTUR', 'GUDANG', 'PEMASOK'].includes(user.role) &&
    stockAlerts.length > 0 &&
    dismissedStockSignature !== stockAlertSignature;

  const pendingApprovalsBadge = approvalRequests.filter((a) => a.status === 'MENUNGGU').length;

  const getTabBadgeCount = (tabId: OpsTab): number => {
    if (tabId === 'overview') return pendingApprovalsBadge;
    if (tabId === 'kasir') return activeOnlineBadge;
    if (tabId === 'komplain') return openComplaintsBadge;
    if (tabId === 'pemasok') return pendingSupplierBadge;
    if (tabId === 'kurir') return activeCourierBadge;
    if (tabId === 'gudang') return stockAlerts.length;
    return 0;
  };

  const handleSelectOpsTab = (tabId: OpsTab) => {
    setActiveTab(tabId);
    setMobileSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#EEF5F0] dark:bg-[#07130C] text-zinc-900 dark:text-zinc-100 flex flex-col lg:flex-row transition-colors">
      {/* Desktop Sidebar navigation (256px) */}
      <aside className="hidden lg:flex lg:w-64 bg-white dark:bg-zinc-900 border-r border-emerald-200/80 dark:border-emerald-900/60 flex-col justify-between shrink-0 print:hidden">
        <div>
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2.5">
            {settings?.logoImage ? (
              <img
                src={settings.logoImage}
                alt={`Logo ${settings.name}`}
                className="w-8 h-8 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {settings?.name || 'Toko Dimas Jaya'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Portal Operasional</p>
            </div>
          </div>

          <nav aria-label="Navigasi divisi toko" className="p-3 space-y-1">
            <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 dark:text-zinc-500">
              Divisi &amp; Modul
            </p>
            {allowedTabs.map((tab) => {
              const isActive = currentTabConfig?.id === tab.id;
              const TabIcon = TAB_ICONS[tab.id];
              const badgeCount = getTabBadgeCount(tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectOpsTab(tab.id)}
                  className={`w-full px-3 py-2.5 min-h-[42px] rounded-lg text-left text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-between gap-2 ${
                    isActive
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      <TabIcon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="truncate">{getTabLabelForRole(tab, user.role)}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded tabular-price shrink-0 ${
                        isActive
                          ? 'bg-white text-[#14532D]'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="w-full text-left flex items-start gap-2.5 p-2 -mx-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <span className="w-9 h-9 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
              {user.displayName
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() || '')
                .join('') || 'ST'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {user.displayName}
              </p>
              <p className="text-[11px] text-zinc-700 dark:text-zinc-300 mt-0.5 truncate">
                {ROLE_LABELS[user.role]}
              </p>
              <p className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400 mt-0.5">
                Profil &amp; Kinerja Akun →
              </p>
            </div>
          </button>
          {!isFirebaseConfigured && (
            <button
              type="button"
              onClick={handleOpenChangePass}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 min-h-[38px] rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>Ganti Sandi</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <aside
            id="mobile-ops-sidebar"
            aria-label="Sidebar navigasi staf"
            className="relative z-10 w-76 max-w-[85vw] h-full bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 flex flex-col justify-between shadow-2xl overflow-y-auto"
          >
            <div>
              <div className="px-4 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                      {settings?.name || 'Toko Dimas Jaya'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Portal Operasional
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  aria-label="Tutup menu sidebar"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full text-left px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 flex items-center justify-between gap-2.5 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                    {user.displayName
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase() || '')
                      .join('') || 'ST'}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {user.displayName}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                      {ROLE_LABELS[user.role]} · {ROLE_HIERARCHY_LEVEL[user.role]}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#14532D] dark:text-emerald-400 shrink-0">
                  Profil →
                </span>
              </button>

              <nav aria-label="Daftar divisi mobile" className="p-3 space-y-1">
                <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 dark:text-zinc-500">
                  Pilih Divisi &amp; Modul
                </p>
                {allowedTabs.map((tab) => {
                  const isActive = currentTabConfig?.id === tab.id;
                  const TabIcon = TAB_ICONS[tab.id];
                  const badgeCount = getTabBadgeCount(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectOpsTab(tab.id)}
                      className={`w-full px-3 py-2.5 min-h-[44px] rounded-xl text-left text-sm font-medium transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/15 text-white'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          <TabIcon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <span className="truncate">{getTabLabelForRole(tab, user.role)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        {badgeCount > 0 && (
                          <span
                            className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded tabular-price ${
                              isActive
                                ? 'bg-white text-[#14532D]'
                                : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                        {isActive && <Check className="w-4 h-4 text-white" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onBackToStorefront();
                }}
                className="w-full inline-flex items-center gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Kembali ke Etalase Toko</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  loadOperationalData(authToken);
                }}
                disabled={opsLoading}
                className="w-full inline-flex items-center gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0 ${opsLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Muat Ulang Data</span>
              </button>
              {canAccessDiagnostics && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    setShowAppStatusModal(true);
                  }}
                  className="w-full inline-flex items-center gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <HardDrive className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Status Offline &amp; Penyimpanan</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  handleOpenChangePass();
                }}
                className="w-full inline-flex items-center gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Ganti Kata Sandi</span>
              </button>
              <PWAInstallButton
                variant="drawer"
                storeName={settings?.name || 'Toko Dimas Jaya'}
                onInstalled={() => setMobileSidebarOpen(false)}
              />
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full inline-flex items-center justify-between gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  {isDark ? (
                    <Sun className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>Tampilan: {isDark ? 'Mode Gelap' : 'Mode Terang'}</span>
                </span>
                <span className="text-[#14532D] dark:text-emerald-400 font-semibold">Ubah</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  handleLogout();
                }}
                className="w-full inline-flex items-center gap-2.5 py-2.5 px-3 min-h-[42px] rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-950/50 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <ConnectivityBanner
          isStaff
          onOpenDetails={canAccessDiagnostics ? () => setShowAppStatusModal(true) : undefined}
        />
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm border-b border-emerald-200/80 dark:border-emerald-900/60 px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 print:hidden overflow-x-clip">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-expanded={mobileSidebarOpen}
              aria-controls="mobile-ops-sidebar"
              aria-label="Buka menu navigasi divisi"
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                <span className="hidden sm:inline">Portal Staf </span>
                <span className="hidden sm:inline text-zinc-400 dark:text-zinc-600 mx-1">/</span>
                {currentTabConfig ? getTabLabelForRole(currentTabConfig, user.role) : ''}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 lg:hidden truncate">
                {user.displayName} · {ROLE_LABELS[user.role]}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {['PEMILIK', 'DIREKTUR', 'GUDANG', 'PEMASOK'].includes(user.role) && (
              <StockNotificationCenter
                userRole={user.role}
                alerts={stockAlerts}
                authToken={authToken}
                open={stockNotifOpen}
                onOpenChange={setStockNotifOpen}
                onRefresh={() => loadOperationalData(authToken)}
                onOpenWarehouse={() => handleSelectOpsTab('gudang')}
                onOpenSupplier={() => handleSelectOpsTab('pemasok')}
              />
            )}

            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              aria-label="Buka profil akun saya"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
            >
              <UserCircle2 className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              <span>Profil Saya</span>
            </button>

            <div className="hidden sm:inline-flex">
              <PWAInstallButton variant="compact" storeName={settings?.name || 'Toko Dimas Jaya'} />
            </div>

            {canAccessDiagnostics && (
              <button
                type="button"
                onClick={() => setShowAppStatusModal(true)}
                aria-label="Status Offline & Penyimpanan"
                title="Status Offline & Penyimpanan (Pemilik & Direktur)"
                className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => loadOperationalData(authToken)}
              disabled={opsLoading}
              aria-label="Muat ulang data operasional"
              className="w-9 sm:w-auto inline-flex items-center justify-center gap-1.5 sm:px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${opsLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={onBackToStorefront}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Etalase Toko</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar dari akun"
              title="Keluar dari akun"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[38px] rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {!overview || !settings ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {Array.from({length: 4}).map((_, i) => (
                  <div key={i} className="h-24 bg-zinc-200 dark:bg-zinc-800 rounded-xl" />
                ))}
              </div>
              <div className="h-64 bg-zinc-200 dark:bg-zinc-800 rounded-xl" />
            </div>
          ) : (
            <div className="space-y-6">
              {showNewOnlineOrderBanner && (
                <div
                  role="alert"
                  className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/45 text-emerald-950 dark:text-emerald-100 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Bell className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">
                        Pesanan Online Baru Masuk ({pendingOnlineOrders.length} Menunggu Diproses)
                      </p>
                      <p className="text-[11px] opacity-90 mt-0.5 truncate sm:whitespace-normal">
                        {pendingOnlineOrders
                          .slice(0, 3)
                          .map((o) => `#${o.orderNumber} (${o.customerName} · ${formatRupiah(o.total)})`)
                          .join(', ')}
                        {pendingOnlineOrders.length > 3
                          ? ` dan ${pendingOnlineOrders.length - 3} lainnya.`
                          : '.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                    {allowedTabs.some((t) => t.id === 'kasir') && activeTab !== 'kasir' && (
                      <button
                        type="button"
                        onClick={() => handleSelectOpsTab('kasir')}
                        className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 hover:bg-[#166534] dark:hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Buka Kasir &amp; Order
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDismissedOnlineSig(pendingOnlineSig)}
                      aria-label="Sembunyikan sementara banner pesanan baru"
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {showPriorityStockBanner && (
                <div
                  role="alert"
                  className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden ${
                    outOfStockAlertsCount > 0
                      ? 'border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/35 text-red-950 dark:text-red-100'
                      : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {outOfStockAlertsCount > 0 ? (
                      <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold">
                        Peringatan Stok:{' '}
                        {outOfStockAlertsCount > 0 && `${outOfStockAlertsCount} varian habis`}
                        {outOfStockAlertsCount > 0 && lowStockOnlyAlertsCount > 0 && ' · '}
                        {lowStockOnlyAlertsCount > 0 && `${lowStockOnlyAlertsCount} varian menipis`}
                      </p>
                      <p className="text-[11px] opacity-90 mt-0.5 truncate sm:whitespace-normal">
                        Perlu perhatian:{' '}
                        {stockAlerts
                          .slice(0, 3)
                          .map((a) => `${a.productName} (${a.variantLabel}: ${a.stock} unit)`)
                          .join(', ')}
                        {stockAlerts.length > 3 ? ` dan ${stockAlerts.length - 3} lainnya.` : '.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => setStockNotifOpen(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        outOfStockAlertsCount > 0
                          ? 'bg-red-700 hover:bg-red-800 text-white'
                          : 'bg-amber-700 hover:bg-amber-800 text-white'
                      }`}
                    >
                      Restok Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedStockSignature(stockAlertSignature)}
                      aria-label="Sembunyikan sementara peringatan stok"
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {isFirebaseConfigured && !cloudCatalogSeeded && (user.role === 'PEMILIK' || user.role === 'DIREKTUR') && (
                <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#14532D] dark:text-emerald-300">
                      Katalog Cloud Firebase Belum Diisi
                    </p>
                    <p className="text-xs text-emerald-900 dark:text-emerald-200/90">
                      Klik tombol di samping untuk menyimpan pengaturan toko &amp; 71 produk awal ke Firestore agar semua HP dan domain Cloudflare membaca stok yang sama.
                    </p>
                    {seedMessage && (
                      <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-300 pt-1">
                        {seedMessage}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={seedingCloud}
                    onClick={handleSeedCloudCatalog}
                    className="px-4 py-2.5 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {seedingCloud ? 'Menyimpan...' : 'Muat Katalog Awal ke Cloud'}
                  </button>
                </div>
              )}

              {(currentTabConfig?.id === 'overview' || currentTabConfig?.id === 'admin') && (
                <OwnerOverviewTab
                  mode={currentTabConfig.id === 'admin' ? 'admin' : 'overview'}
                  currentUserRole={user.role}
                  currentUserName={user.displayName}
                  overview={overview}
                  orders={orders}
                  ledger={ledger}
                  products={products}
                  kasbon={kasbon}
                  stockMovements={stockMovements}
                  approvalRequests={approvalRequests}
                  trialRecords={trialRecords}
                  staff={staff}
                  customers={customers}
                  shifts={shifts}
                  auditLogs={auditLogs}
                  settings={settings}
                  whatsappGatewayStatus={whatsappGatewayStatus}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                  onNavigateTab={(t) => setActiveTab(t)}
                />
              )}

              {currentTabConfig?.id === 'kasir' && (
                <CashierPosTab
                  role={user.role}
                  currentUserId={user.id}
                  products={products}
                  orders={orders}
                  shifts={shifts}
                  couriers={couriers}
                  kasbon={kasbon}
                  settings={settings}
                  overview={overview}
                  whatsappAutoEnabled={whatsappAutoEnabled}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}

              {currentTabConfig?.id === 'gudang' && (
                <WarehouseTab
                  products={products}
                  stockMovements={stockMovements}
                  orders={orders}
                  settings={settings}
                  pendingSupplierCount={
                    supplierDeliveries.filter((d) => d.status === 'MENUNGGU_TERIMA').length
                  }
                  onOpenSupplierTab={() => setActiveTab('pemasok')}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}

              {currentTabConfig?.id === 'pemasok' && (
                <SupplierTab
                  role={user.role}
                  products={products}
                  supplierDeliveries={supplierDeliveries}
                  storeName={settings?.name}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}

              {currentTabConfig?.id === 'kurir' && (
                <CourierTab
                  currentUser={user}
                  couriers={couriers}
                  orders={orders}
                  settings={settings}
                  whatsappAutoEnabled={whatsappAutoEnabled}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}

              {currentTabConfig?.id === 'keuangan' && (
                <FinanceTab
                  role={user.role}
                  actorName={user.displayName}
                  ledger={ledger}
                  kasbon={kasbon}
                  supplierDeliveries={supplierDeliveries}
                  orders={orders}
                  shifts={shifts}
                  approvalRequests={approvalRequests}
                  trialRecords={trialRecords}
                  settings={settings}
                  storeName={settings?.name}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}

              {currentTabConfig?.id === 'komplain' && (
                <ComplaintsTab
                  role={user.role}
                  complaints={complaints}
                  products={products}
                  orders={orders}
                  storeName={settings?.name}
                  authToken={authToken}
                  onRefresh={() => loadOperationalData(authToken)}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {showProfileModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Profil dan kinerja akun pengguna"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-xl bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center shrink-0">
                  {user.displayName
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('') || 'ST'}
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {user.displayName}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    @{user.username} · {ROLE_LABELS[user.role]}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                aria-label="Tutup profil akun"
                className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400">Tingkat Wewenang</span>
                  <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                    {ROLE_HIERARCHY_LEVEL[user.role]}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  {ROLE_SCOPE_DESCRIPTIONS[user.role]}
                </p>
              </div>

              {(() => {
                const nameLower = user.displayName.trim().toLowerCase();
                const handledOrders = orders.filter(
                  (o) =>
                    o.status !== 'DIBATALKAN' &&
                    (o.handledBy || '').trim().toLowerCase() === nameLower
                );
                const completedHandledOrders = handledOrders.filter(
                  (o) => o.status === 'SELESAI'
                );
                const handledOmzet = completedHandledOrders.reduce((s, o) => s + o.total, 0);
                const handledProfit = completedHandledOrders.reduce((sum, ord) => {
                  const hpp = ord.items.reduce(
                    (iSum, item) =>
                      iSum +
                      (item.costPrice > 0 ? item.costPrice : Math.round(item.unitPrice * 0.85)) *
                        item.quantity,
                    0
                  );
                  const goodsRev = ord.items.reduce(
                    (iSum, item) => iSum + item.unitPrice * item.quantity,
                    0
                  );
                  return sum + (goodsRev - hpp - (ord.discountAmount || 0));
                }, 0);

                const courierOrders = orders.filter(
                  (o) =>
                    o.status !== 'DIBATALKAN' &&
                    ((o.assignedCourierId && o.assignedCourierId === user.id) ||
                      (o.assignedCourierName || o.courierName || '').trim().toLowerCase() ===
                        nameLower)
                );
                const courierCompleted = courierOrders.filter((o) => o.status === 'SELESAI');
                const courierDeliveredValue = courierCompleted.reduce((s, o) => s + o.total, 0);

                const supplierOwned = supplierDeliveries.filter(
                  (d) =>
                    d.supplierId === user.id || d.supplierName.trim().toLowerCase() === nameLower
                );
                const myMovements = stockMovements.filter(
                  (m) => m.actorName.trim().toLowerCase() === nameLower
                );
                const myLedgerEntries = ledger.filter(
                  (l) => l.actorName.trim().toLowerCase() === nameLower
                );

                return (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Ringkasan Kinerja &amp; Profit Akun Anda
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {user.role === 'KURIR' ? (
                        <>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Antaran Selesai
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {courierCompleted.length}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Sedang Diantar
                            </p>
                            <p className="text-base font-bold tabular-price text-amber-700 dark:text-amber-400 mt-0.5">
                              {courierOrders.filter((o) => o.status === 'DIANTAR').length}
                            </p>
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Nilai Terkirim
                            </p>
                            <p className="text-base font-bold tabular-price text-[#14532D] dark:text-emerald-400 mt-0.5">
                              {formatRupiah(courierDeliveredValue)}
                            </p>
                          </div>
                        </>
                      ) : user.role === 'PEMASOK' ? (
                        <>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Kiriman Diterima
                            </p>
                            <p className="text-base font-bold tabular-price text-[#14532D] dark:text-emerald-400 mt-0.5">
                              {supplierOwned.filter((d) => d.status === 'DITERIMA').length}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Menunggu Terima
                            </p>
                            <p className="text-base font-bold tabular-price text-amber-700 dark:text-amber-400 mt-0.5">
                              {supplierOwned.filter((d) => d.status === 'MENUNGGU_TERIMA').length}
                            </p>
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Nilai Suplai Lunas
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {formatRupiah(
                                supplierOwned
                                  .filter((d) => d.paymentStatus !== 'TEMPO')
                                  .reduce((s, d) => s + d.unitCost * d.quantity, 0)
                              )}
                            </p>
                          </div>
                        </>
                      ) : user.role === 'GUDANG' ? (
                        <>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Mutasi Stok Anda
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {myMovements.length}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Peringatan Stok
                            </p>
                            <p className="text-base font-bold tabular-price text-amber-700 dark:text-amber-400 mt-0.5">
                              {stockAlerts.length}
                            </p>
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Suplai Masuk
                            </p>
                            <p className="text-base font-bold tabular-price text-[#14532D] dark:text-emerald-400 mt-0.5">
                              {pendingSupplierBadge} Antri
                            </p>
                          </div>
                        </>
                      ) : user.role === 'KEUANGAN' ? (
                        <>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Jurnal Kas Anda
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {myLedgerEntries.length}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Saldo Kas Toko
                            </p>
                            <p className="text-base font-bold tabular-price text-[#14532D] dark:text-emerald-400 mt-0.5">
                              {formatRupiah(overview?.netCash || 0)}
                            </p>
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Total Piutang Bon
                            </p>
                            <p className="text-base font-bold tabular-price text-amber-700 dark:text-amber-400 mt-0.5">
                              {formatRupiah(overview?.totalKasbonOutstanding || 0)}
                            </p>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Transaksi Ditangani
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {handledOrders.length}
                            </p>
                          </div>
                          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Omzet Akun Anda
                            </p>
                            <p className="text-base font-bold tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                              {formatRupiah(handledOmzet)}
                            </p>
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5">
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Kontribusi Profit
                            </p>
                            <p className="text-base font-bold tabular-price text-[#14532D] dark:text-emerald-400 mt-0.5">
                              {formatRupiah(handledProfit)}
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                    handleOpenChangePass();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                  <span>Ganti Kata Sandi</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileModal(false);
                      handleLogout();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Keluar Akun</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowProfileModal(false)}
                    className="px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showChangePassModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ganti kata sandi akun"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Ganti Kata Sandi Akun
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {user.displayName} ({ROLE_LABELS[user.role]})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePassModal(false)}
                aria-label="Tutup"
                className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {user.id === 'env-owner' ? (
              <div className="space-y-3 text-xs text-zinc-700 dark:text-zinc-300">
                <p className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-amber-900 dark:text-amber-200">
                  Anda sedang masuk menggunakan akun darurat <span className="font-mono">OWNER_PASSCODE</span>.
                  Kata sandi darurat diatur lewat panel Secrets. Untuk mengelola sandi di sini, masuk memakai akun Pemilik terdaftar.
                </p>
                <button
                  type="button"
                  onClick={() => setShowChangePassModal(false)}
                  className="w-full py-2.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitChangePass} className="space-y-3.5">
                <div>
                  <label htmlFor="me-cur-pass" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Kata Sandi Saat Ini
                  </label>
                  <div className="relative">
                    <input
                      id="me-cur-pass"
                      type={showCurrentPassInput ? 'text' : 'password'}
                      required
                      value={currentPassInput}
                      onChange={(e) => setCurrentPassInput(e.target.value)}
                      className="w-full px-3 pr-10 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassInput((v) => !v)}
                      aria-label={showCurrentPassInput ? 'Sembunyikan sandi lama' : 'Lihat sandi lama'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 dark:text-zinc-400 cursor-pointer"
                    >
                      {showCurrentPassInput ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="me-new-pass" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Kata Sandi Baru (Minimal 6 karakter)
                  </label>
                  <div className="relative">
                    <input
                      id="me-new-pass"
                      type={showNewPassInput ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassInput}
                      onChange={(e) => setNewPassInput(e.target.value)}
                      className="w-full px-3 pr-10 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassInput((v) => !v)}
                      aria-label={showNewPassInput ? 'Sembunyikan sandi baru' : 'Lihat sandi baru'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 dark:text-zinc-400 cursor-pointer"
                    >
                      {showNewPassInput ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {passChangeError && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                    {passChangeError}
                  </p>
                )}
                {passChangeSuccess && (
                  <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
                    {passChangeSuccess}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowChangePassModal(false)}
                    className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={savingPassChange}
                    className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                  >
                    {savingPassChange ? 'Menyimpan...' : 'Simpan Sandi Baru'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {canAccessDiagnostics && (
        <AppStatusModal
          isOpen={showAppStatusModal}
          onClose={() => setShowAppStatusModal(false)}
          storeName={settings?.name || 'Toko Dimas Jaya'}
          onRefreshData={() => loadOperationalData(authToken, true)}
        />
      )}
    </div>
  );
}
