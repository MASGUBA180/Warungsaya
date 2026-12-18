import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquareWarning,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import {ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {apiFetch} from '../lib/apiClient';
import {isFirebaseConfigured} from '../lib/firebase';
import {loginCustomerWithGoogle} from '../lib/firebaseStore';
import type {BrowserNotificationPermissionState} from '../lib/browserNotifications';
import {compressImageFileToDataUrl} from '../lib/imageHelpers';
import {useOfflineConnectivity} from '../lib/offlineSync';
import {normalizeWhatsappNumber} from '../lib/qrisHelpers';
import {
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_RESOLUTION_LABELS,
  COMPLAINT_STATUS_LABELS,
  computeCustomerProfileCompleteness,
  CUSTOMER_ADDRESS_LABEL_NAMES,
  CUSTOMER_DELIVERY_SLOT_LABELS,
  formatRupiah,
  formatShortDate,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  resolveStorefrontContent,
} from '../lib/storeData';
import type {
  ComplaintCategory,
  ComplaintRecord,
  ComplaintResolution,
  CustomerAddressLabel,
  CustomerDeliverySlot,
  CustomerGender,
  CustomerPaymentChoice,
  CustomerProfile,
  CustomerType,
  DeliveryZone,
  GeoPoint,
  KasbonRecord,
  Order,
  StoreSettings,
} from '../types/store';
import {CustomerLocationPicker} from './CustomerLocationPicker';
import {CustomerReceiptModal} from './CustomerReceiptModal';
import {OrderNotificationOptIn} from './OrderNotificationOptIn';

interface CustomerAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings?: StoreSettings;
  customer: CustomerProfile | null;
  customerToken: string | null;
  notificationPermission?: BrowserNotificationPermissionState;
  onRequestNotificationPermission?: () => Promise<void>;
  onSendTestNotification?: () => boolean;
  onOrdersSynced?: (orders: Order[]) => void;
  onAuthenticated: (token: string, profile: CustomerProfile) => void;
  onLogout: () => void;
  onOpenOrderTracker: (orderNumber: string) => void;
  onReorderItems: (items: Order['items']) => void;
}

export function CustomerAccountModal({
  isOpen,
  onClose,
  settings,
  customer,
  customerToken,
  notificationPermission,
  onRequestNotificationPermission,
  onSendTestNotification,
  onOrdersSynced,
  onAuthenticated,
  onLogout,
  onOpenOrderTracker,
  onReorderItems,
}: CustomerAccountModalProps) {
  const {isOnline} = useOfflineConnectivity();
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('Gang Makam, Gunung Batin Udik');
  const [passcode, setPasscode] = useState('');
  const [showRegisterOptional, setShowRegisterOptional] = useState(false);
  const [regNickname, setRegNickname] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regCustomerType, setRegCustomerType] = useState<CustomerType>('PRIBADI');
  const [regBusinessName, setRegBusinessName] = useState('');
  const [regAddressLabel, setRegAddressLabel] = useState<CustomerAddressLabel>('RUMAH');
  const [regRtRw, setRegRtRw] = useState('');
  const [regLandmark, setRegLandmark] = useState('');
  const [regPreferredDeliveryMethod, setRegPreferredDeliveryMethod] = useState<
    'cod' | 'pickup' | ''
  >('');
  const [regPreferredDeliveryZone, setRegPreferredDeliveryZone] = useState<DeliveryZone | ''>('');
  const [regPreferredPaymentMethod, setRegPreferredPaymentMethod] =
    useState<CustomerPaymentChoice>('');
  const [regDefaultDeliveryNote, setRegDefaultDeliveryNote] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Authenticated portal tabs
  const [activeTab, setActiveTab] = useState<'orders' | 'complaints' | 'profile'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [kasbonList, setKasbonList] = useState<KasbonRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState('');

  // Order history search & status filter
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'ACTIVE' | 'DONE' | 'CANCELLED'>('ALL');

  // Order cancellation & receipt modal state
  const [confirmCancelOrderNo, setConfirmCancelOrderNo] = useState<string | null>(null);
  const [cancellingOrderNo, setCancellingOrderNo] = useState<string | null>(null);
  const [cancelOrderError, setCancelOrderError] = useState('');
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  // Complaint submission state
  const [selectedOrderNo, setSelectedOrderNo] = useState('');
  const [complaintCategory, setComplaintCategory] =
    useState<ComplaintCategory>('BARANG_RUSAK');
  const [requestedResolution, setRequestedResolution] =
    useState<ComplaintResolution>('GANTI_BARANG');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [evidencePhoto, setEvidencePhoto] = useState<string>('');
  const [complaintError, setComplaintError] = useState('');
  const [complaintSuccess, setComplaintSuccess] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // Profile & password edit state
  const [editName, setEditName] = useState('');
  const [editAddr, setEditAddr] = useState('');
  const [editSavedCoords, setEditSavedCoords] = useState<GeoPoint | null>(
    customer?.savedCoords ?? null
  );
  const [editAvatarPhoto, setEditAvatarPhoto] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editGender, setEditGender] = useState<CustomerGender>('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editSecondaryPhone, setEditSecondaryPhone] = useState('');
  const [editCustomerType, setEditCustomerType] = useState<CustomerType>('PRIBADI');
  const [editBusinessName, setEditBusinessName] = useState('');
  const [editAddressLabel, setEditAddressLabel] = useState<CustomerAddressLabel>('RUMAH');
  const [editRtRw, setEditRtRw] = useState('');
  const [editLandmark, setEditLandmark] = useState('');
  const [editPreferredDeliveryMethod, setEditPreferredDeliveryMethod] = useState<
    'cod' | 'pickup' | ''
  >('');
  const [editPreferredDeliveryZone, setEditPreferredDeliveryZone] = useState<DeliveryZone | ''>('');
  const [editPreferredPaymentMethod, setEditPreferredPaymentMethod] =
    useState<CustomerPaymentChoice>('');
  const [editPreferredDeliverySlot, setEditPreferredDeliverySlot] =
    useState<CustomerDeliverySlot>('');
  const [editDefaultDeliveryNote, setEditDefaultDeliveryNote] = useState('');
  const [editAllowPromoWhatsapp, setEditAllowPromoWhatsapp] = useState(false);
  const [profileSaved, setProfileSaved] = useState('');
  const [profileError, setProfileError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [passMessage, setPassMessage] = useState('');
  const [passError, setPassError] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const syncEditFieldsFromProfile = useCallback((prof: CustomerProfile) => {
    setEditName(prof.name);
    setEditAddr(prof.defaultAddress);
    setEditSavedCoords(prof.savedCoords ?? null);
    setEditAvatarPhoto(prof.avatarPhoto || '');
    setEditNickname(prof.nickname || '');
    setEditEmail(prof.email || '');
    setEditGender(prof.gender || '');
    setEditBirthDate(prof.birthDate || '');
    setEditSecondaryPhone(prof.secondaryPhone || '');
    setEditCustomerType(prof.customerType || 'PRIBADI');
    setEditBusinessName(prof.businessName || '');
    setEditAddressLabel(prof.addressLabel || 'RUMAH');
    setEditRtRw(prof.rtRw || '');
    setEditLandmark(prof.landmark || '');
    setEditPreferredDeliveryMethod(prof.preferredDeliveryMethod || '');
    setEditPreferredDeliveryZone(prof.preferredDeliveryZone || '');
    setEditPreferredPaymentMethod(prof.preferredPaymentMethod || '');
    setEditPreferredDeliverySlot(prof.preferredDeliverySlot || '');
    setEditDefaultDeliveryNote(prof.defaultDeliveryNote || '');
    setEditAllowPromoWhatsapp(Boolean(prof.allowPromoWhatsapp));
  }, []);

  const fetchOrderHistory = useCallback(async () => {
    if (!customerToken) return;
    setLoadingOrders(true);
    setOrdersError('');
    try {
      const res = await apiFetch<{orders?: Order[]; error?: string}>('/api/customer/orders', {
        headers: {Authorization: `Bearer ${customerToken}`},
      });
      if (res.status === 401) {
        setOrders([]);
        setSessionExpiredNotice('Sesi akun pelanggan telah berakhir. Silakan masuk kembali.');
        onLogout();
        return;
      }
      if (!res.ok) {
        setOrdersError(res.data.error || 'Gagal memuat riwayat pesanan Anda.');
        return;
      }
      const fetchedOrders = res.data.orders || [];
      setOrders(fetchedOrders);
      onOrdersSynced?.(fetchedOrders);
      if (fetchedOrders.length > 0) {
        setSelectedOrderNo((prev) => prev || fetchedOrders[0].orderNumber);
      }
    } catch {
      setOrdersError('Tidak dapat terhubung ke server untuk memuat riwayat pesanan.');
    } finally {
      setLoadingOrders(false);
    }
  }, [customerToken, onLogout, onOrdersSynced]);

  const loadCustomerPortal = useCallback(async () => {
    if (!customerToken) return;
    setLoadingData(true);
    setLoadingOrders(true);
    setOrdersError('');
    try {
      const [meRes, ordersRes] = await Promise.all([
        apiFetch<{
          customer?: CustomerProfile;
          orders?: Order[];
          complaints?: ComplaintRecord[];
          kasbon?: KasbonRecord[];
          error?: string;
        }>('/api/customer/me', {
          headers: {Authorization: `Bearer ${customerToken}`},
        }),
        apiFetch<{orders?: Order[]; error?: string}>('/api/customer/orders', {
          headers: {Authorization: `Bearer ${customerToken}`},
        }),
      ]);

      if (meRes.status === 401 || ordersRes.status === 401) {
        setOrders([]);
        setComplaints([]);
        setKasbonList([]);
        setSessionExpiredNotice('Sesi akun pelanggan telah berakhir. Silakan masuk kembali.');
        onLogout();
        return;
      }

      if (ordersRes.ok) {
        const fetchedOrders = ordersRes.data.orders || [];
        setOrders(fetchedOrders);
        onOrdersSynced?.(fetchedOrders);
        if (fetchedOrders.length > 0) {
          setSelectedOrderNo((prev) => prev || fetchedOrders[0].orderNumber);
        }
      } else if (meRes.ok && meRes.data.orders) {
        const fallbackOrders = meRes.data.orders;
        setOrders(fallbackOrders);
        onOrdersSynced?.(fallbackOrders);
        if (fallbackOrders.length > 0) {
          setSelectedOrderNo((prev) => prev || fallbackOrders[0].orderNumber);
        }
      } else if (meRes.status === 503 || ordersRes.status === 503) {
        setOrdersError(
          'Perangkat sedang offline — riwayat terbaru akan diperbarui otomatis saat kembali online.'
        );
      } else {
        setOrdersError(
          ordersRes.data?.error || meRes.data?.error || 'Gagal memuat riwayat pesanan.'
        );
      }

      if (meRes.ok) {
        setComplaints(meRes.data.complaints || []);
        setKasbonList(meRes.data.kasbon || []);
        if (meRes.data.customer) {
          syncEditFieldsFromProfile(meRes.data.customer);
        }
      }
    } catch {
      setOrdersError('Gagal menghubungi server Toko Dimas Jaya.');
    } finally {
      setLoadingData(false);
      setLoadingOrders(false);
    }
  }, [customerToken, onLogout, onOrdersSynced, syncEditFieldsFromProfile]);

  useEffect(() => {
    if (!customerToken) {
      setOrders([]);
      setComplaints([]);
      setKasbonList([]);
      setOrdersError('');
    }
  }, [customerToken]);

  useEffect(() => {
    if (!isOpen) return;
    if (customerToken) {
      loadCustomerPortal();
    }
  }, [isOpen, customerToken, loadCustomerPortal]);

  useEffect(() => {
    if (customer) {
      syncEditFieldsFromProfile(customer);
      setSessionExpiredNotice('');
    }
  }, [customer, syncEditFieldsFromProfile]);

  const orderSummary = useMemo(() => {
    const activeCount = orders.filter((o) =>
      ['MENUNGGU', 'DISIAPKAN', 'DIANTAR'].includes(o.status)
    ).length;
    const completedCount = orders.filter((o) => o.status === 'SELESAI').length;
    const cancelledCount = orders.filter((o) => o.status === 'DIBATALKAN').length;
    const totalSpent = orders
      .filter((o) => o.status !== 'DIBATALKAN')
      .reduce((sum, o) => sum + o.total, 0);
    return {activeCount, completedCount, cancelledCount, totalSpent};
  }, [orders]);

  const totalActiveKasbon = useMemo(
    () => kasbonList.reduce((sum, k) => sum + Math.max(0, k.amountDue - k.totalPaid), 0),
    [kasbonList]
  );

  const frequentItems = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        item: Order['items'][number];
        timesOrdered: number;
        totalQty: number;
      }
    >();
    for (const ord of orders) {
      if (ord.status === 'DIBATALKAN') continue;
      for (const item of ord.items) {
        const key = `${item.productId}__${item.variantId}`;
        const existing = map.get(key);
        if (existing) {
          existing.timesOrdered += 1;
          existing.totalQty += item.quantity;
        } else {
          map.set(key, {
            key,
            item: {...item, quantity: 1},
            timesOrdered: 1,
            totalQty: item.quantity,
          });
        }
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.timesOrdered - a.timesOrdered || b.totalQty - a.totalQty)
      .slice(0, 4);
  }, [orders]);

  const customerInitials = useMemo(() => {
    if (!customer?.name) return 'P';
    const parts = customer.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }, [customer?.name]);

  const profileCompleteness = useMemo(
    () => computeCustomerProfileCompleteness(customer),
    [customer]
  );

  const filteredOrders = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter === 'ACTIVE' && !['MENUNGGU', 'DISIAPKAN', 'DIANTAR'].includes(o.status)) {
        return false;
      }
      if (orderFilter === 'DONE' && o.status !== 'SELESAI') {
        return false;
      }
      if (orderFilter === 'CANCELLED' && o.status !== 'DIBATALKAN') {
        return false;
      }
      if (!query) return true;
      const matchesCode = o.orderNumber.toLowerCase().includes(query);
      const matchesItem = o.items.some(
        (item) =>
          item.productName.toLowerCase().includes(query) ||
          item.variantLabel.toLowerCase().includes(query)
      );
      return matchesCode || matchesItem;
    });
  }, [orders, orderFilter, orderSearch]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleRequestResetOtp = async () => {
    setAuthError('');
    setAuthSuccess('');
    if (phone.replace(/\D/g, '').length < 8) {
      setAuthError('Masukkan nomor HP/WhatsApp terdaftar terlebih dahulu (min. 8 digit).');
      return;
    }
    setRequestingOtp(true);
    try {
      const res = await apiFetch<{
        requested?: boolean;
        message?: string;
        error?: string;
      }>('/api/customer/request-reset-otp', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone: phone.trim()}),
      });
      if (!res.ok || !res.data.requested) {
        setAuthError(res.data.error || 'Gagal meminta kode OTP reset sandi.');
        return;
      }
      setOtpSent(true);
      setAuthSuccess(
        res.data.message ||
          'Permintaan OTP 6 digit tercatat (berlaku 10 menit). Cek WhatsApp Anda atau hubungi Pemilik Toko.'
      );
    } catch {
      setAuthError('Gagal menghubungi server untuk mengirim permintaan OTP.');
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      if (authMode === 'forgot') {
        const res = await apiFetch<{reset?: boolean; error?: string}>('/api/customer/reset-password', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            phone: phone.trim(),
            otpCode: otpCode.trim(),
            newPasscode: passcode,
          }),
        });
        if (!res.ok || !res.data.reset) {
          setAuthError(res.data.error || 'Gagal mereset kata sandi akun pelanggan.');
          return;
        }
        setPasscode('');
        setOtpCode('');
        setOtpSent(false);
        setAuthMode('login');
        setAuthSuccess('Kata sandi baru berhasil disimpan. Silakan masuk dengan nomor HP dan kata sandi baru Anda.');
        return;
      }

      const endpoint =
        authMode === 'register' ? '/api/customer/register' : '/api/customer/login';
      const payload =
        authMode === 'register'
          ? {
              name: name.trim(),
              phone: phone.trim(),
              defaultAddress: defaultAddress.trim(),
              passcode,
              nickname: regNickname.trim(),
              email: regEmail.trim(),
              customerType: regCustomerType,
              businessName: regCustomerType === 'WARUNG_USAHA' ? regBusinessName.trim() : '',
              addressLabel: regAddressLabel,
              rtRw: regRtRw.trim(),
              landmark: regLandmark.trim(),
              preferredDeliveryMethod: regPreferredDeliveryMethod,
              preferredDeliveryZone: regPreferredDeliveryZone,
              preferredPaymentMethod: regPreferredPaymentMethod,
              defaultDeliveryNote: regDefaultDeliveryNote.trim(),
            }
          : {phone: phone.trim(), passcode};

      const res = await apiFetch<{
        customerToken?: string;
        customer?: CustomerProfile;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });

      if (!res.ok || !res.data.customerToken || !res.data.customer) {
        setAuthError(res.data.error || 'Gagal memproses akun pelanggan.');
        return;
      }

      setPasscode('');
      onAuthenticated(res.data.customerToken, res.data.customer);
    } catch {
      setAuthError('Gagal terhubung ke server Toko Dimas Jaya.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setComplaintError('');
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setEvidencePhoto(compressed);
    } catch (err) {
      setComplaintError(err instanceof Error ? err.message : 'Gagal memuat foto bukti.');
    }
    e.target.value = '';
  };

  const handleSubmitComplaint = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setComplaintError('');
    setComplaintSuccess('');
    setSubmittingComplaint(true);
    try {
      const res = await apiFetch<{complaint?: ComplaintRecord; error?: string}>(
        '/api/public/complaints',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`,
          },
          body: JSON.stringify({
            orderNumber: selectedOrderNo,
            category: complaintCategory,
            requestedResolution,
            description: complaintDesc.trim(),
            evidencePhoto: evidencePhoto || undefined,
          }),
        }
      );
      if (!res.ok || !res.data.complaint) {
        setComplaintError(res.data.error || 'Gagal mengirim laporan komplain.');
        return;
      }
      setComplaintSuccess(
        `Laporan ${res.data.complaint.complaintNumber} tercatat dan akan segera ditinjau admin toko.`
      );
      setComplaintDesc('');
      setEvidencePhoto('');
      await loadCustomerPortal();
    } catch {
      setComplaintError('Gagal menghubungi server toko.');
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const handleCancelOrder = async (orderNumber: string) => {
    if (!customerToken) return;
    setCancellingOrderNo(orderNumber);
    setCancelOrderError('');
    try {
      const res = await apiFetch<{order?: Order; error?: string}>(
        `/api/public/orders/${orderNumber}/cancel`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`,
          },
          body: JSON.stringify({}),
        }
      );
      if (!res.ok) {
        setCancelOrderError(res.data.error || `Gagal membatalkan pesanan ${orderNumber}.`);
        return;
      }
      setConfirmCancelOrderNo(null);
      await fetchOrderHistory();
    } catch {
      setCancelOrderError('Tidak dapat terhubung ke server saat membatalkan pesanan.');
    } finally {
      setCancellingOrderNo(null);
    }
  };

  const handleAvatarPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError('');
    setProfileSaved('');
    try {
      const compressed = await compressImageFileToDataUrl(file, 480, 0.78);
      setEditAvatarPhoto(compressed);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal memuat foto profil.');
    }
    e.target.value = '';
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setProfileSaved('');
    setProfileError('');
    setSavingProfile(true);
    try {
      const res = await apiFetch<{customer?: CustomerProfile; error?: string}>(
        '/api/customer/profile',
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${customerToken}`,
          },
          body: JSON.stringify({
            name: editName.trim(),
            defaultAddress: editAddr.trim(),
            savedCoords: editSavedCoords,
            avatarPhoto: editAvatarPhoto,
            nickname: editNickname.trim(),
            email: editEmail.trim(),
            gender: editGender,
            birthDate: editBirthDate.trim(),
            secondaryPhone: editSecondaryPhone.trim(),
            customerType: editCustomerType,
            businessName: editCustomerType === 'WARUNG_USAHA' ? editBusinessName.trim() : '',
            addressLabel: editAddressLabel,
            rtRw: editRtRw.trim(),
            landmark: editLandmark.trim(),
            preferredDeliveryMethod: editPreferredDeliveryMethod,
            preferredDeliveryZone: editPreferredDeliveryZone,
            preferredPaymentMethod: editPreferredPaymentMethod,
            preferredDeliverySlot: editPreferredDeliverySlot,
            defaultDeliveryNote: editDefaultDeliveryNote.trim(),
            allowPromoWhatsapp: editAllowPromoWhatsapp,
          }),
        }
      );
      if (res.ok && res.data.customer) {
        onAuthenticated(customerToken, res.data.customer);
        setProfileSaved('Profil lengkap, alamat & preferensi belanja berhasil disimpan.');
      } else {
        setProfileError(res.data.error || 'Gagal menyimpan profil pelanggan.');
      }
    } catch {
      setProfileError('Tidak dapat terhubung ke server saat menyimpan profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerToken) return;
    setPassError('');
    setPassMessage('');
    setSavingPass(true);
    try {
      const res = await apiFetch<{updated?: boolean; error?: string}>('/api/customer/password', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({currentPasscode, newPasscode}),
      });
      if (!res.ok) {
        setPassError(res.data.error || 'Gagal mengganti kata sandi.');
        return;
      }
      setCurrentPasscode('');
      setNewPasscode('');
      setPassMessage('Kata sandi akun pelanggan berhasil diperbarui.');
    } catch {
      setPassError('Tidak dapat terhubung ke server saat mengganti kata sandi.');
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <>
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Akun Pelanggan Toko Dimas Jaya"
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] ${
        receiptOrder ? 'print:hidden' : ''
      }`}
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-zinc-950 w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 shrink-0 bg-zinc-50/70 dark:bg-zinc-900/70">
          <div className="flex items-center gap-3 min-w-0">
            {customer?.avatarPhoto ? (
              <img
                src={customer.avatarPhoto}
                alt={customer.name}
                className="w-10 h-10 rounded-xl object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#14532D] dark:bg-emerald-700 text-white flex items-center justify-center font-display text-sm font-bold shrink-0">
                {customer ? customerInitials : <User className="w-4 h-4" aria-hidden="true" />}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {customer
                  ? customer.nickname
                    ? `${customer.name} (${customer.nickname})`
                    : customer.name
                  : 'Akun Pelanggan Warga'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {customer
                  ? `${customer.phone}${
                      customer.customerType === 'WARUNG_USAHA'
                        ? ` · ${customer.businessName || 'Warung/Usaha'}`
                        : ''
                    } · ${customer.defaultAddress}`
                  : 'Masuk untuk melihat riwayat belanja tanpa mengetik ulang kode pesanan'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup akun pelanggan"
            className="p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!customer || !customerToken ? (
          <div className="p-6 overflow-y-auto space-y-5">
            {!isOnline && (
              <div
                role="status"
                className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg p-3"
              >
                <CloudOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                <span>
                  Perangkat sedang offline — Masuk/Daftar akun dan reset kata sandi memerlukan koneksi internet. Anda tetap dapat melihat katalog dan mengirim pesanan sementara lewat keranjang.
                </span>
              </div>
            )}

            {sessionExpiredNotice && (
              <div
                role="alert"
                className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg p-3"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                <span>{sessionExpiredNotice}</span>
              </div>
            )}

            {isFirebaseConfigured ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 space-y-1.5">
                  <p className="text-sm font-bold text-[#14532D] dark:text-emerald-300">
                    Akun Pelanggan Cloud
                  </p>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200/90 leading-relaxed">
                    Masuk sekali dengan Google untuk menyimpan alamat antar, melihat riwayat pesanan, dan melacak status kiriman dari HP mana pun.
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
                  onClick={async () => {
                    setAuthError('');
                    setAuthLoading(true);
                    try {
                      const res = await loginCustomerWithGoogle();
                      if (!res.ok || !res.data.customerToken || !res.data.customer) {
                        setAuthError(res.data.error || 'Gagal masuk dengan Google.');
                        return;
                      }
                      onAuthenticated(res.data.customerToken, res.data.customer);
                    } finally {
                      setAuthLoading(false);
                    }
                  }}
                  className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                >
                  {authLoading ? 'Menghubungkan...' : 'Masuk / Daftar dengan Google'}
                </button>
              </div>
            ) : (
            <>
            <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-900 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthSuccess('');
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'login' || authMode === 'forgot'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {authMode === 'forgot' ? 'Reset Kata Sandi' : 'Masuk Pelanggan'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                  setAuthSuccess('');
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Daftar Akun Baru
              </button>
            </div>

            {authSuccess && (
              <p
                role="status"
                className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3"
              >
                {authSuccess}
              </p>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authMode === 'register' && (
                <div>
                  <label htmlFor="cust-name" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Ibu Rina"
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                  />
                </div>
              )}

              <div>
                <label htmlFor="cust-phone" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  {authMode === 'forgot' ? 'Nomor HP Terdaftar' : 'Nomor HP / WhatsApp'}
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08xx-xxxx-xxxx"
                  className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                />
              </div>

              {authMode === 'forgot' && (
                <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Langkah 1 — Minta Kode OTP 6 Digit
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Kode berlaku 10 menit dan hanya untuk 1 kali pakai.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={requestingOtp}
                      onClick={handleRequestResetOtp}
                      className="px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {requestingOtp
                        ? 'Memproses...'
                        : otpSent
                          ? 'Kirim Ulang OTP'
                          : 'Minta Kode OTP 6 Digit'}
                    </button>
                  </div>

                  <div>
                    <label htmlFor="cust-reset-otp" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Langkah 2 — Masukkan Kode OTP (6 Digit Angka)
                    </label>
                    <input
                      id="cust-reset-otp"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono tracking-widest bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {authMode === 'register' && (
                <>
                  <div>
                    <label htmlFor="cust-addr" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                      Alamat Utama Pengantaran
                    </label>
                    <input
                      id="cust-addr"
                      type="text"
                      required
                      value={defaultAddress}
                      onChange={(e) => setDefaultAddress(e.target.value)}
                      placeholder="Gang Makam RT ..., Gunung Batin Udik"
                      className="w-full px-3 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowRegisterOptional((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 cursor-pointer"
                    >
                      <span>Lengkapi Data Opsional (Panggilan, Patokan, Preferensi)</span>
                      {showRegisterOptional ? (
                        <ChevronUp className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
                      )}
                    </button>

                    {showRegisterOptional && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label htmlFor="reg-nick" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Nama Panggilan (Opsional)
                            </label>
                            <input
                              id="reg-nick"
                              type="text"
                              value={regNickname}
                              onChange={(e) => setRegNickname(e.target.value)}
                              placeholder="Contoh: Bu Rina"
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor="reg-email" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Email (Opsional)
                            </label>
                            <input
                              id="reg-email"
                              type="email"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
                              placeholder="nama@email.com"
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label htmlFor="reg-type" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Tipe Pelanggan
                            </label>
                            <select
                              id="reg-type"
                              value={regCustomerType}
                              onChange={(e) => setRegCustomerType(e.target.value as CustomerType)}
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              <option value="PRIBADI">Rumah Tangga / Pribadi</option>
                              <option value="WARUNG_USAHA">Warung / Usaha / Reseller</option>
                            </select>
                          </div>
                          {regCustomerType === 'WARUNG_USAHA' ? (
                            <div>
                              <label htmlFor="reg-biz" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                                Nama Warung / Usaha (Opsional)
                              </label>
                              <input
                                id="reg-biz"
                                type="text"
                                value={regBusinessName}
                                onChange={(e) => setRegBusinessName(e.target.value)}
                                placeholder="Contoh: Warung Bu Rina"
                                className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                              />
                            </div>
                          ) : (
                            <div>
                              <label htmlFor="reg-addr-label" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                                Label Alamat
                              </label>
                              <select
                                id="reg-addr-label"
                                value={regAddressLabel}
                                onChange={(e) =>
                                  setRegAddressLabel(e.target.value as CustomerAddressLabel)
                                }
                                className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                              >
                                {Object.entries(CUSTOMER_ADDRESS_LABEL_NAMES).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {lbl}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label htmlFor="reg-rtrw" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              RT / RW / Dusun (Opsional)
                            </label>
                            <input
                              id="reg-rtrw"
                              type="text"
                              value={regRtRw}
                              onChange={(e) => setRegRtRw(e.target.value)}
                              placeholder="Contoh: RT 02 / RW 01"
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor="reg-landmark" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Patokan Rumah (Opsional)
                            </label>
                            <input
                              id="reg-landmark"
                              type="text"
                              value={regLandmark}
                              onChange={(e) => setRegLandmark(e.target.value)}
                              placeholder="Pagar hijau / depan mushola"
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label htmlFor="reg-deliv" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Pengiriman Favorit
                            </label>
                            <select
                              id="reg-deliv"
                              value={regPreferredDeliveryMethod}
                              onChange={(e) =>
                                setRegPreferredDeliveryMethod(
                                  e.target.value as 'cod' | 'pickup' | ''
                                )
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              <option value="">Pilih saat checkout</option>
                              <option value="cod">Antar Kurir</option>
                              <option value="pickup">Ambil di Toko</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="reg-zone" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Area Antar
                            </label>
                            <select
                              id="reg-zone"
                              value={regPreferredDeliveryZone}
                              onChange={(e) =>
                                setRegPreferredDeliveryZone(e.target.value as DeliveryZone | '')
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              <option value="">Otomatis</option>
                              <option value="SEKITAR_GANG_MAKAM">Gang Makam</option>
                              <option value="LUAR_GANG_MAKAM">Luar Gang Makam</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="reg-pay" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                              Cara Bayar Favorit
                            </label>
                            <select
                              id="reg-pay"
                              value={regPreferredPaymentMethod}
                              onChange={(e) =>
                                setRegPreferredPaymentMethod(
                                  e.target.value as CustomerPaymentChoice
                                )
                              }
                              className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              <option value="">Pilih saat checkout</option>
                              <option value="PAY_ON_DELIVERY">COD / Tunai</option>
                              <option value="QRIS">QRIS</option>
                              <option value="TRANSFER">Transfer Bank</option>
                              <option value="EWALLET">E-Wallet</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="reg-note" className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                            Catatan Tetap Kurir (Opsional)
                          </label>
                          <input
                            id="reg-note"
                            type="text"
                            value={regDefaultDeliveryNote}
                            onChange={(e) => setRegDefaultDeliveryNote(e.target.value)}
                            placeholder="Contoh: Titip di teras kalau pagar tertutup"
                            className="w-full px-2.5 py-2 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="cust-pass" className="block text-xs text-zinc-600 dark:text-zinc-400">
                    {authMode === 'forgot'
                      ? 'Kata Sandi Baru (Minimal 6 karakter)'
                      : 'Kata Sandi (Minimal 6 karakter)'}
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setAuthError('');
                        setAuthSuccess('');
                        setPasscode('');
                        setOtpCode('');
                        setOtpSent(false);
                      }}
                      className="text-xs font-medium text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="cust-pass"
                    type={showPass ? 'text' : 'password'}
                    autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={authMode === 'forgot' ? 'Buat kata sandi baru' : 'Masukkan kata sandi'}
                    className="w-full px-3 pr-10 py-2.5 min-h-[42px] text-sm bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                    aria-label={showPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-3"
                >
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 min-h-[44px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
              >
                {authLoading
                  ? 'Memproses...'
                  : authMode === 'register'
                    ? 'Daftar Akun Pelanggan'
                    : authMode === 'forgot'
                      ? 'Simpan Kata Sandi Baru'
                      : 'Masuk ke Akun Saya'}
              </button>

              {authMode === 'forgot' && (
                <div className="pt-2 space-y-2.5 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError('');
                        setOtpSent(false);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kembali ke Masuk</span>
                    </button>
                    <a
                      href={`https://wa.me/${normalizeWhatsappNumber(
                        settings?.whatsappNumber || '6285769535733'
                      )}?text=${encodeURIComponent(
                        `Halo Pemilik ${settings?.name || 'Toko Dimas Jaya'}, saya meminta kode OTP 6 digit reset kata sandi akun pelanggan untuk nomor HP ${
                          phone.trim() || '(isi nomor HP Anda)'
                        }.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] dark:text-emerald-400 hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Belum terima OTP? Hubungi WhatsApp Pemilik</span>
                    </a>
                  </div>
                </div>
              )}
            </form>
            </>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Subnav */}
            <div className="px-6 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeTab === 'orders'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Riwayat Pesanan ({orders.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('complaints')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeTab === 'complaints'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  <MessageSquareWarning className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Komplain &amp; Retur ({complaints.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeTab === 'profile'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Alamat &amp; Profil</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={activeTab === 'orders' ? fetchOrderHistory : loadCustomerPortal}
                  disabled={loadingData || loadingOrders}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer disabled:opacity-60"
                  aria-label="Muat ulang riwayat"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingData || loadingOrders ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Muat Ulang</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {activeTab === 'orders' && (
                <section aria-labelledby="order-history-heading" className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3
                        id="order-history-heading"
                        className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2"
                      >
                        <Package className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                        <span>Ringkasan &amp; Riwayat Belanja</span>
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Terhubung ke nomor {customer.phone}. Klik Pesan Lagi untuk belanja cepat.
                      </p>
                    </div>
                  </div>

                  {notificationPermission !== undefined && onRequestNotificationPermission && (
                    <OrderNotificationOptIn
                      compact
                      permission={notificationPermission}
                      onRequestPermission={onRequestNotificationPermission}
                      onSendTest={onSendTestNotification}
                    />
                  )}

                  {(orders.length > 0 || totalActiveKasbon > 0) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5">
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Belanja</p>
                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5 truncate">
                          {formatRupiah(orderSummary.totalSpent)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5">
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Selesai</p>
                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-0.5">
                          {orderSummary.completedCount} dari {orders.length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5">
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Dalam Proses</p>
                        <p className="text-sm font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-0.5">
                          {orderSummary.activeCount} aktif
                        </p>
                      </div>
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5">
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Sisa Kasbon</p>
                        <p
                          className={`text-sm font-bold tabular-price mt-0.5 truncate ${
                            totalActiveKasbon > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {formatRupiah(totalActiveKasbon)}
                        </p>
                      </div>
                    </div>
                  )}

                  {frequentItems.length > 0 && (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/80 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Barang Langganan Anda (Pesan Cepat 1-Klik)
                        </p>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Berdasarkan riwayat belanja
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {frequentItems.map((entry) => (
                          <div
                            key={entry.key}
                            className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {entry.item.productName}
                              </p>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-price">
                                {entry.item.variantLabel} · {formatRupiah(entry.item.unitPrice)} · {entry.timesOrdered}× beli
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onReorderItems([entry.item]);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              + Pesan
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {kasbonList.some((k) => k.amountDue - k.totalPaid > 0) && (
                    <div className="border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 rounded-xl p-4 space-y-2">
                      <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                        Catatan Kasbon / Bon Aktif Anda
                      </p>
                      <div className="space-y-1.5">
                        {kasbonList
                          .filter((k) => k.amountDue - k.totalPaid > 0)
                          .map((k) => {
                            const remaining = Math.max(0, k.amountDue - k.totalPaid);
                            return (
                              <div
                                key={k.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-zinc-900 dark:text-zinc-100">
                                    {k.note}
                                  </p>
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                    Terbayar {formatRupiah(k.totalPaid)} dari {formatRupiah(k.amountDue)}
                                    {k.dueDate ? ` · Jatuh tempo ${k.dueDate}` : ''}
                                  </p>
                                </div>
                                <span className="font-bold text-amber-900 dark:text-amber-300 tabular-price whitespace-nowrap">
                                  Sisa {formatRupiah(remaining)}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {ordersError && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3.5 text-xs text-red-800 dark:text-red-200"
                    >
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                        <span>{ordersError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={fetchOrderHistory}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-red-300 dark:border-red-700 font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                      >
                        Coba Lagi
                      </button>
                    </div>
                  )}

                  {cancelOrderError && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200"
                    >
                      <span>{cancelOrderError}</span>
                      <button
                        type="button"
                        onClick={() => setCancelOrderError('')}
                        className="text-red-600 dark:text-red-300 hover:underline cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                  )}

                  {loadingOrders && orders.length === 0 ? (
                    <div className="space-y-3" aria-label="Memuat riwayat pesanan">
                      {[0, 1].map((idx) => (
                        <div
                          key={idx}
                          className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-white dark:bg-zinc-900 space-y-3 animate-pulse"
                        >
                          <div className="flex justify-between gap-4">
                            <div className="space-y-2 flex-1">
                              <div className="h-3.5 w-36 bg-zinc-200 dark:bg-zinc-800 rounded" />
                              <div className="h-4 w-48 bg-zinc-200 dark:bg-zinc-800 rounded" />
                            </div>
                            <div className="h-5 w-24 bg-zinc-200 dark:bg-zinc-800 rounded" />
                          </div>
                          <div className="h-14 bg-zinc-100 dark:bg-zinc-800/70 rounded-lg" />
                        </div>
                      ))}
                    </div>
                  ) : orders.length === 0 && !ordersError ? (
                    <div className="p-8 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl space-y-2">
                      <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center mx-auto text-zinc-500 dark:text-zinc-400">
                        <ShoppingBag className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Belum ada pesanan tercatat di akun ini
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Setiap belanja sembako memakai nomor HP {customer.phone} akan tersimpan di sini otomatis.
                      </p>
                    </div>
                  ) : orders.length > 0 ? (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              ['ALL', `Semua (${orders.length})`],
                              ['ACTIVE', `Aktif (${orderSummary.activeCount})`],
                              ['DONE', `Selesai (${orderSummary.completedCount})`],
                              ['CANCELLED', `Batal (${orderSummary.cancelledCount})`],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setOrderFilter(id)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                orderFilter === id
                                  ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                                  : 'border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="relative w-full sm:w-56">
                          <Search
                            className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            value={orderSearch}
                            onChange={(e) => setOrderSearch(e.target.value)}
                            placeholder="Cari kode / nama barang..."
                            aria-label="Cari riwayat pesanan"
                            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                          {orderSearch && (
                            <button
                              type="button"
                              onClick={() => setOrderSearch('')}
                              aria-label="Hapus pencarian pesanan"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {filteredOrders.length === 0 ? (
                        <div className="p-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl space-y-2.5">
                          <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            Tidak ada pesanan yang cocok dengan filter ini.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setOrderFilter('ALL');
                              setOrderSearch('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Tampilkan Semua Pesanan</span>
                          </button>
                        </div>
                      ) : (
                        filteredOrders.map((ord) => {
                          const latestWa = ord.whatsappNotifications?.[0];
                          const StatusIcon =
                            ord.status === 'SELESAI'
                              ? CheckCircle2
                              : ord.status === 'DIANTAR'
                                ? Truck
                                : ord.status === 'DIBATALKAN'
                                  ? AlertCircle
                                  : Clock;
                          const statusBadgeClass =
                            ord.status === 'SELESAI'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#14532D] dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : ord.status === 'DIBATALKAN'
                                ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';

                          return (
                            <article
                              key={ord.id}
                              className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-white dark:bg-zinc-900 space-y-3"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-mono text-xs font-semibold text-[#14532D] dark:text-emerald-400 tabular-price">
                                      {ord.orderNumber} · {formatShortDate(ord.createdAt)}
                                    </p>
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusBadgeClass}`}
                                    >
                                      <StatusIcon className="w-3 h-3" aria-hidden="true" />
                                      <span>{ORDER_STATUS_LABELS[ord.status]}</span>
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {ord.deliveryMethod === 'cod'
                                      ? `Antar ke Rumah${
                                          ord.deliveryZone === 'LUAR_GANG_MAKAM'
                                            ? ' (Zona Luar Gang Makam)'
                                            : ord.deliveryZone === 'SEKITAR_GANG_MAKAM'
                                              ? ' (Zona Gang Makam)'
                                              : ''
                                        }`
                                      : ord.deliveryMethod === 'pickup'
                                        ? 'Ambil di Toko'
                                        : 'Belanja di Toko'}{' '}
                                    ·{' '}
                                    {ord.paymentMethod === 'TRANSFER'
                                      ? 'Transfer Bank'
                                      : ord.paymentMethod === 'EWALLET'
                                        ? 'E-Wallet'
                                        : ord.paymentMethod}{' '}
                                    ·{' '}
                                    {ord.paymentStatus
                                      ? PAYMENT_STATUS_LABELS[ord.paymentStatus]
                                      : 'Tunai/COD'}
                                  </p>
                                </div>
                                <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                                  {formatRupiah(ord.total)}
                                </p>
                              </div>

                              <div className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/70 rounded-lg p-3 space-y-1.5">
                                {ord.items.map((item, idx) => (
                                  <div key={idx} className="flex justify-between gap-2">
                                    <span>
                                      {item.productName} ({item.weightDisplay || item.variantLabel}
                                      {item.isWeighedItem && item.pricePerKg
                                        ? ` @ ${formatRupiah(item.pricePerKg)}/kg`
                                        : ''}
                                      ) x{item.quantity}
                                    </span>
                                    <span className="tabular-price font-medium text-zinc-900 dark:text-zinc-100">
                                      {formatRupiah(item.unitPrice * item.quantity)}
                                    </span>
                                  </div>
                                ))}
                                {(ord.deliveryFee > 0 || (ord.discountAmount || 0) > 0) && (
                                  <div className="pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-zinc-700/80 space-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                    <div className="flex justify-between gap-2">
                                      <span>Subtotal Barang</span>
                                      <span className="tabular-price">
                                        {formatRupiah(ord.subtotal)}
                                      </span>
                                    </div>
                                    {ord.deliveryFee > 0 && (
                                      <div className="flex justify-between gap-2">
                                        <span>
                                          Ongkos Antar
                                          {ord.deliveryZone
                                            ? ` (${
                                                ord.deliveryZone === 'LUAR_GANG_MAKAM'
                                                  ? 'Luar Gang Makam'
                                                  : 'Gang Makam'
                                              })`
                                            : ''}
                                        </span>
                                        <span className="tabular-price">
                                          {formatRupiah(ord.deliveryFee)}
                                        </span>
                                      </div>
                                    )}
                                    {(ord.discountAmount || 0) > 0 && (
                                      <div className="flex justify-between gap-2 text-[#14532D] dark:text-emerald-400">
                                        <span>Diskon Toko</span>
                                        <span className="tabular-price">
                                          -{formatRupiah(ord.discountAmount || 0)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {(ord.tracking?.proofNote || ord.tracking?.proofPhoto) && (
                                <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 p-3 flex items-center gap-3 text-xs">
                                  {ord.tracking?.proofPhoto && (
                                    <img
                                      src={ord.tracking.proofPhoto}
                                      alt={`Bukti serah terima ${ord.orderNumber}`}
                                      className="w-12 h-12 rounded-md object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                                    />
                                  )}
                                  <div>
                                    <p className="font-semibold text-zinc-800 dark:text-zinc-100">
                                      Bukti Serah Terima Kurir
                                    </p>
                                    {ord.tracking?.proofNote && (
                                      <p className="text-zinc-600 dark:text-zinc-300 mt-0.5">
                                        {ord.tracking.proofNote}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}

                              {latestWa && (
                                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 text-[11px] text-emerald-950 dark:text-emerald-100 space-y-1">
                                  <p className="font-semibold">
                                    Notifikasi WhatsApp ({latestWa.trigger}) ·{' '}
                                    {formatShortDate(latestWa.sentAt)}
                                  </p>
                                  <p className="whitespace-pre-line text-emerald-900 dark:text-emerald-200">
                                    {latestWa.message}
                                  </p>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenOrderTracker(ord.orderNumber);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer whitespace-nowrap"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>Lacak &amp; Detail Bayar</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setReceiptOrder(ord)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                                >
                                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Lihat Struk</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    onReorderItems(ord.items);
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Pesan Lagi</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedOrderNo(ord.orderNumber);
                                    setActiveTab('complaints');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                                >
                                  <MessageSquareWarning className="w-3.5 h-3.5" />
                                  <span>Ajukan Komplain</span>
                                </button>

                                {ord.status === 'MENUNGGU' &&
                                  ord.paymentStatus !== 'LUNAS' &&
                                  (confirmCancelOrderNo === ord.orderNumber ? (
                                    <span className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2.5 py-1 text-[11px]">
                                      <span className="text-red-800 dark:text-red-300 font-medium">
                                        Batalkan pesanan?
                                      </span>
                                      <button
                                        type="button"
                                        disabled={cancellingOrderNo === ord.orderNumber}
                                        onClick={() => handleCancelOrder(ord.orderNumber)}
                                        className="font-bold text-red-700 dark:text-red-300 underline cursor-pointer"
                                      >
                                        {cancellingOrderNo === ord.orderNumber ? '...' : 'Ya, Batal'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmCancelOrderNo(null)}
                                        className="text-zinc-600 dark:text-zinc-400 cursor-pointer"
                                      >
                                        Tidak
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmCancelOrderNo(ord.orderNumber)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer whitespace-nowrap"
                                    >
                                      Batalkan Pesanan
                                    </button>
                                  ))}
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  ) : null}
                </section>
              )}

              {activeTab === 'complaints' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSubmitComplaint}
                    className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-zinc-50 dark:bg-zinc-900 space-y-3"
                  >
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      Ajukan Komplain / Retur Barang
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 flex items-start gap-2 bg-white dark:bg-zinc-800/70 rounded-lg p-3 border border-zinc-200 dark:border-zinc-700">
                      <RotateCcw className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{resolveStorefrontContent(settings?.storefrontContent).returnPolicyNote}</span>
                    </p>

                    {orders.length === 0 ? (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 text-zinc-400" />
                        <span>Anda belum memiliki pesanan untuk dikomplain.</span>
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label htmlFor="cmp-ord" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                              Pilih Pesanan
                            </label>
                            <select
                              id="cmp-ord"
                              value={selectedOrderNo}
                              onChange={(e) => setSelectedOrderNo(e.target.value)}
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              {orders.map((o) => (
                                <option key={o.id} value={o.orderNumber}>
                                  {o.orderNumber} ({formatRupiah(o.total)})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="cmp-cat" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                              Kendala Barang
                            </label>
                            <select
                              id="cmp-cat"
                              value={complaintCategory}
                              onChange={(e) =>
                                setComplaintCategory(e.target.value as ComplaintCategory)
                              }
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              {Object.entries(COMPLAINT_CATEGORY_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="cmp-res" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                              Solusi Diinginkan
                            </label>
                            <select
                              id="cmp-res"
                              value={requestedResolution}
                              onChange={(e) =>
                                setRequestedResolution(e.target.value as ComplaintResolution)
                              }
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                            >
                              {Object.entries(COMPLAINT_RESOLUTION_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="cmp-desc" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                            Penjelasan Detail (Nama barang &amp; kendala)
                          </label>
                          <textarea
                            id="cmp-desc"
                            rows={2}
                            required
                            value={complaintDesc}
                            onChange={(e) => setComplaintDesc(e.target.value)}
                            placeholder="Contoh: Telur 2 butir retak saat diterima / gula kurang 1 bungkus"
                            className="w-full px-3 py-2 text-xs bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs text-zinc-600 dark:text-zinc-400">
                            Foto Bukti Barang (Opsional)
                          </label>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer">
                              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{evidencePhoto ? 'Ganti Foto Bukti' : 'Pilih Foto Bukti'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handlePhotoChange}
                                className="hidden"
                              />
                            </label>
                            {evidencePhoto && (
                              <div className="flex items-center gap-2">
                                <img
                                  src={evidencePhoto}
                                  alt="Pratinjau foto bukti komplain"
                                  className="w-12 h-12 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700"
                                />
                                <button
                                  type="button"
                                  onClick={() => setEvidencePhoto('')}
                                  className="p-1 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded cursor-pointer"
                                  aria-label="Hapus foto bukti"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {complaintError && (
                          <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                            {complaintError}
                          </p>
                        )}
                        {complaintSuccess && (
                          <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
                            {complaintSuccess}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={submittingComplaint}
                          className="px-4 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                        >
                          {submittingComplaint ? 'Mengirim...' : 'Kirim Pengajuan Komplain'}
                        </button>
                      </>
                    )}
                  </form>

                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Riwayat Laporan Komplain Anda
                    </h4>
                    {complaints.length === 0 ? (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Belum ada laporan komplain.
                      </p>
                    ) : (
                      complaints.map((c) => (
                        <div
                          key={c.id}
                          className="border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-white dark:bg-zinc-900 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                              {c.complaintNumber} · Pesanan {c.orderNumber}
                            </p>
                            <span className="px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-semibold text-zinc-800 dark:text-zinc-200">
                              {COMPLAINT_STATUS_LABELS[c.status]}
                            </span>
                          </div>
                          <p className="text-zinc-700 dark:text-zinc-300">
                            <strong>{COMPLAINT_CATEGORY_LABELS[c.category]}</strong> —{' '}
                            {c.description}
                          </p>
                          {c.evidencePhoto && (
                            <img
                              src={c.evidencePhoto}
                              alt={`Foto bukti ${c.complaintNumber}`}
                              className="w-24 h-24 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700"
                            />
                          )}
                          <p className="text-zinc-500 dark:text-zinc-400">
                            Permintaan: {COMPLAINT_RESOLUTION_LABELS[c.requestedResolution]}
                            {c.refundAmount ? ` · Nominal: ${formatRupiah(c.refundAmount)}` : ''}
                          </p>
                          {c.staffResponse && (
                            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200">
                              <strong>Tanggapan Toko ({c.handledBy || 'Admin'}):</strong>{' '}
                              {c.staffResponse}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'profile' && (
                <div className="space-y-5">
                  {/* Account Identity & Completeness Strip */}
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {editAvatarPhoto || customer.avatarPhoto ? (
                          <img
                            src={editAvatarPhoto || customer.avatarPhoto}
                            alt={customer.name}
                            className="w-12 h-12 rounded-xl object-cover border border-emerald-200 dark:border-emerald-800 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#14532D] dark:bg-emerald-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                            {customerInitials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {customer.name}
                            {customer.nickname ? (
                              <span className="ml-1.5 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                                ({customer.nickname})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate">
                            {customer.phone} · Bergabung {formatShortDate(customer.createdAt)}
                          </p>
                          {customer.customerType === 'WARUNG_USAHA' && (
                            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14532D] dark:text-emerald-400 mt-0.5">
                              <Store className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>
                                {customer.businessName
                                  ? `Pelanggan Warung / Usaha: ${customer.businessName}`
                                  : 'Pelanggan Warung / Usaha'}
                              </span>
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onLogout}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Keluar Akun</span>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Kelengkapan Profil Pelanggan
                        </span>
                        <span className="font-mono font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
                          {profileCompleteness.percent}% ({profileCompleteness.filledCount}/
                          {profileCompleteness.totalCount})
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-[#14532D] dark:bg-emerald-500 transition-[width] duration-300"
                          style={{width: `${profileCompleteness.percent}%`}}
                        />
                      </div>
                      {profileCompleteness.missingLabels.length > 0 && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Opsional belum diisi: {profileCompleteness.missingLabels.slice(0, 3).join(', ')}
                          {profileCompleteness.missingLabels.length > 3 ? ', dll.' : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                    {/* Left: Complete Profile, Optional Fields, Address & Preferences */}
                    <form
                      onSubmit={handleSaveProfile}
                      className="md:col-span-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-5"
                    >
                      {/* Section 1: Foto & Identitas */}
                      <div className="space-y-3.5">
                        <div>
                          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                            Data Diri &amp; Profil Opsional
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            Semua kolom opsional membantu kasir &amp; kurir mengenal pesanan Anda lebih cepat.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60">
                          {editAvatarPhoto ? (
                            <img
                              src={editAvatarPhoto}
                              alt="Foto profil"
                              className="w-12 h-12 rounded-xl object-cover border border-zinc-300 dark:border-zinc-700 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-display font-bold text-sm flex items-center justify-center shrink-0">
                              {customerInitials}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                              Foto Profil (Opsional)
                            </p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Format JPG, PNG, atau WebP (dikompres otomatis).
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 cursor-pointer">
                              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{editAvatarPhoto ? 'Ganti' : 'Unggah'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleAvatarPhotoChange}
                                className="hidden"
                              />
                            </label>
                            {editAvatarPhoto && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditAvatarPhoto('');
                                  setProfileSaved('');
                                }}
                                aria-label="Hapus foto profil"
                                className="p-1.5 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-phone" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Nomor HP Utama (Terkunci)
                            </label>
                            <input
                              id="prof-phone"
                              type="text"
                              disabled
                              value={customer.phone}
                              className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800 rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor="prof-phone2" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Nomor HP Cadangan (Opsional)
                            </label>
                            <input
                              id="prof-phone2"
                              type="tel"
                              value={editSecondaryPhone}
                              onChange={(e) => setEditSecondaryPhone(e.target.value)}
                              placeholder="No. keluarga / penerima"
                              className="w-full px-3 py-2 min-h-[40px] text-sm font-mono bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-name" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Nama Lengkap Pemesan
                            </label>
                            <input
                              id="prof-name"
                              type="text"
                              required
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label htmlFor="prof-nick" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Nama Panggilan / Sapaan (Opsional)
                            </label>
                            <input
                              id="prof-nick"
                              type="text"
                              value={editNickname}
                              onChange={(e) => setEditNickname(e.target.value)}
                              placeholder="Contoh: Bu Rina / Mas Budi"
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-email" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Email (Opsional)
                            </label>
                            <input
                              id="prof-email"
                              type="email"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              placeholder="nama@email.com"
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label htmlFor="prof-birth" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Tanggal Lahir (Opsional)
                            </label>
                            <input
                              id="prof-birth"
                              type="date"
                              value={editBirthDate}
                              onChange={(e) => setEditBirthDate(e.target.value)}
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-gender" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Jenis Kelamin (Opsional)
                            </label>
                            <select
                              id="prof-gender"
                              value={editGender}
                              onChange={(e) => setEditGender(e.target.value as CustomerGender)}
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="">Tidak disebutkan</option>
                              <option value="P">Perempuan</option>
                              <option value="L">Laki-laki</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="prof-type" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Tipe Pelanggan (Opsional)
                            </label>
                            <select
                              id="prof-type"
                              value={editCustomerType}
                              onChange={(e) => setEditCustomerType(e.target.value as CustomerType)}
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="PRIBADI">Rumah Tangga / Pribadi</option>
                              <option value="WARUNG_USAHA">Warung / Usaha / Reseller</option>
                            </select>
                          </div>
                        </div>

                        {editCustomerType === 'WARUNG_USAHA' && (
                          <div>
                            <label htmlFor="prof-biz" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Nama Warung / Usaha (Opsional)
                            </label>
                            <input
                              id="prof-biz"
                              type="text"
                              value={editBusinessName}
                              onChange={(e) => setEditBusinessName(e.target.value)}
                              placeholder="Contoh: Warung Sembako Bu Tini"
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                        )}
                      </div>

                      {/* Section 2: Alamat & Patokan */}
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3.5">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                            Detail Alamat &amp; Patokan Pengantaran
                          </h4>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            Otomatis digabungkan ke alamat antar saat Anda checkout.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-addr-label" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Label Alamat
                            </label>
                            <select
                              id="prof-addr-label"
                              value={editAddressLabel}
                              onChange={(e) =>
                                setEditAddressLabel(e.target.value as CustomerAddressLabel)
                              }
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              {Object.entries(CUSTOMER_ADDRESS_LABEL_NAMES).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="prof-rtrw" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              RT / RW &amp; Dusun (Opsional)
                            </label>
                            <input
                              id="prof-rtrw"
                              type="text"
                              value={editRtRw}
                              onChange={(e) => setEditRtRw(e.target.value)}
                              placeholder="Contoh: RT 02 / RW 01, Dusun II"
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="prof-addr" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Alamat Jalan / Gang Utama
                          </label>
                          <textarea
                            id="prof-addr"
                            rows={2}
                            required
                            value={editAddr}
                            onChange={(e) => setEditAddr(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label htmlFor="prof-landmark" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Patokan Rumah / Ciri Bangunan (Opsional)
                          </label>
                          <input
                            id="prof-landmark"
                            type="text"
                            value={editLandmark}
                            onChange={(e) => setEditLandmark(e.target.value)}
                            placeholder="Contoh: Rumah cat krem pagar hijau, sebelah mushola"
                            className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>

                        <CustomerLocationPicker
                          mapInstanceId="account-profile-pin-map"
                          coords={editSavedCoords}
                          onChangeCoords={(pt) => {
                            setEditSavedCoords(pt);
                            setProfileSaved('');
                          }}
                          addressText={editAddr}
                          customerLabel={editName.trim() || customer.name}
                          storeName={settings?.name}
                          storeAddress={settings?.fullAddress}
                          storeCoords={settings?.storeCoords}
                        />
                      </div>

                      {/* Section 3: Preferensi Belanja & Pengantaran */}
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3.5">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                            Preferensi Belanja &amp; Pengantaran (Opsional)
                          </h4>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                            Dipilih otomatis di keranjang belanja agar checkout lebih cepat.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-pref-deliv" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Metode Pengiriman Favorit
                            </label>
                            <select
                              id="prof-pref-deliv"
                              value={editPreferredDeliveryMethod}
                              onChange={(e) =>
                                setEditPreferredDeliveryMethod(
                                  e.target.value as 'cod' | 'pickup' | ''
                                )
                              }
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="">Pilih saat checkout</option>
                              <option value="cod">Antar Kurir ke Rumah</option>
                              <option value="pickup">Ambil Sendiri di Toko</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="prof-pref-zone" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Zona Antar Langganan
                            </label>
                            <select
                              id="prof-pref-zone"
                              value={editPreferredDeliveryZone}
                              onChange={(e) =>
                                setEditPreferredDeliveryZone(e.target.value as DeliveryZone | '')
                              }
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="">Deteksi Otomatis / Default</option>
                              <option value="SEKITAR_GANG_MAKAM">Gang Makam &amp; Sekitar</option>
                              <option value="LUAR_GANG_MAKAM">Luar Gang Makam / Antardusun</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="prof-pref-pay" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Cara Bayar Favorit
                            </label>
                            <select
                              id="prof-pref-pay"
                              value={editPreferredPaymentMethod}
                              onChange={(e) =>
                                setEditPreferredPaymentMethod(
                                  e.target.value as CustomerPaymentChoice
                                )
                              }
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="">Pilih saat checkout</option>
                              <option value="PAY_ON_DELIVERY">Bayar COD / Tunai di Toko</option>
                              <option value="QRIS">QRIS</option>
                              <option value="TRANSFER">Transfer Bank</option>
                              <option value="EWALLET">E-Wallet (DANA/GoPay/OVO)</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="prof-pref-slot" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Waktu Antar Favorit
                            </label>
                            <select
                              id="prof-pref-slot"
                              value={editPreferredDeliverySlot}
                              onChange={(e) =>
                                setEditPreferredDeliverySlot(
                                  e.target.value as CustomerDeliverySlot
                                )
                              }
                              className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                            >
                              <option value="">Tidak ditentukan</option>
                              {Object.entries(CUSTOMER_DELIVERY_SLOT_LABELS).map(([k, lbl]) => (
                                <option key={k} value={k}>
                                  {lbl}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="prof-pref-note" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Catatan Tetap untuk Kasir &amp; Kurir (Opsional)
                          </label>
                          <textarea
                            id="prof-pref-note"
                            rows={2}
                            value={editDefaultDeliveryNote}
                            onChange={(e) => setEditDefaultDeliveryNote(e.target.value)}
                            placeholder="Contoh: Tolong pilih telur ukuran sedang; kalau pagar dikunci titip di teras."
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>

                        <label className="flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={editAllowPromoWhatsapp}
                            onChange={(e) => setEditAllowPromoWhatsapp(e.target.checked)}
                            className="mt-0.5 rounded border-zinc-300 dark:border-zinc-600 text-[#14532D] focus:ring-[#14532D]"
                          />
                          <span>
                            Saya bersedia menerima info promo sembako &amp; jadwal toko melalui WhatsApp (opsional).
                          </span>
                        </label>
                      </div>

                      {profileError && (
                        <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                          {profileError}
                        </p>
                      )}
                      {profileSaved && (
                        <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
                          {profileSaved}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="w-full py-2.5 px-4 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                      >
                        {savingProfile ? 'Menyimpan...' : 'Simpan Profil Lengkap & Preferensi'}
                      </button>
                    </form>

                    {/* Right: Security & Notifications */}
                    <div className="md:col-span-5 space-y-4">
                      <form
                        onSubmit={handleChangePassword}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3.5"
                      >
                        <div>
                          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                            Keamanan Kata Sandi
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            Ganti kata sandi secara berkala untuk menjaga akun belanja Anda.
                          </p>
                        </div>

                        <div>
                          <label htmlFor="cur-pass" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Kata Sandi Saat Ini
                          </label>
                          <input
                            id="cur-pass"
                            type="password"
                            required
                            value={currentPasscode}
                            onChange={(e) => setCurrentPasscode(e.target.value)}
                            className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label htmlFor="new-pass" className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                            Kata Sandi Baru (Min. 6 karakter)
                          </label>
                          <input
                            id="new-pass"
                            type="password"
                            required
                            minLength={6}
                            value={newPasscode}
                            onChange={(e) => setNewPasscode(e.target.value)}
                            className="w-full px-3 py-2 min-h-[40px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>

                        {passError && (
                          <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                            {passError}
                          </p>
                        )}
                        {passMessage && (
                          <p className="text-xs text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
                            {passMessage}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={savingPass}
                          className="w-full px-4 py-2.5 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-60 cursor-pointer"
                        >
                          {savingPass ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
                        </button>
                      </form>

                      {notificationPermission !== undefined && onRequestNotificationPermission && (
                        <OrderNotificationOptIn
                          compact
                          permission={notificationPermission}
                          onRequestPermission={onRequestNotificationPermission}
                          onSendTest={onSendTestNotification}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    <CustomerReceiptModal
      order={receiptOrder}
      settings={settings}
      onClose={() => setReceiptOrder(null)}
    />
    </>
  );
}
