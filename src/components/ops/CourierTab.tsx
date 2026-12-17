import {
  Calculator,
  Camera,
  ExternalLink,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Radio,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {type ChangeEvent, FormEvent, useEffect, useRef, useState} from 'react';
import {apiFetch} from '../../lib/apiClient';
import {compressImageFileToDataUrl} from '../../lib/imageHelpers';
import {buildCourierWhatsappLink} from '../../lib/qrisHelpers';
import {
  DELIVERY_CHECKPOINT_LABELS,
  formatRupiah,
  formatShortDate,
  haversineDistanceKm,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../lib/storeData';
import type {
  AuthUser,
  DeliveryCheckpoint,
  GeoPoint,
  Order,
  OrderStatus,
  PublicStaffProfile,
  StoreSettings,
} from '../../types/store';
import {DeliveryMap} from '../DeliveryMap';

interface CourierTabProps {
  currentUser?: AuthUser;
  couriers?: PublicStaffProfile[];
  orders: Order[];
  settings: StoreSettings;
  whatsappAutoEnabled?: boolean;
  authToken: string;
  onRefresh: () => Promise<void>;
}

const CHECKPOINT_ORDER: DeliveryCheckpoint[] = [
  'PERSIAPAN_TOKO',
  'MENUJU_LOKASI',
  'DEKAT_TUJUAN',
  'SUDAH_TIBA',
];

export function CourierTab({
  currentUser,
  orders,
  settings,
  whatsappAutoEnabled = false,
  authToken,
  onRefresh,
}: CourierTabProps) {
  const codOrders = orders.filter((o) => o.deliveryMethod === 'cod');
  const allActiveDeliveries = codOrders.filter(
    (o) => o.status === 'MENUNGGU' || o.status === 'DISIAPKAN' || o.status === 'DIANTAR'
  );
  const myAssignedCount = currentUser
    ? allActiveDeliveries.filter((o) => o.assignedCourierId === currentUser.id).length
    : 0;

  const [filterScope, setFilterScope] = useState<'ALL' | 'MINE'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PICKUP_READY' | 'ON_WAY'>('ALL');
  const [activeSearch, setActiveSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  const scopedActiveDeliveries =
    filterScope === 'MINE' && currentUser
      ? allActiveDeliveries.filter((o) => o.assignedCourierId === currentUser.id)
      : allActiveDeliveries;

  const activeNorm = activeSearch.trim().toLowerCase();
  const activeDeliveries = scopedActiveDeliveries.filter((o) => {
    if (statusFilter === 'PICKUP_READY' && o.status === 'DIANTAR') return false;
    if (statusFilter === 'ON_WAY' && o.status !== 'DIANTAR') return false;
    if (
      activeNorm &&
      !o.orderNumber.toLowerCase().includes(activeNorm) &&
      !o.customerName.toLowerCase().includes(activeNorm) &&
      !o.addressNote.toLowerCase().includes(activeNorm) &&
      !o.phone.toLowerCase().includes(activeNorm)
    ) {
      return false;
    }
    return true;
  });

  const completedDeliveries = codOrders.filter((o) => o.status === 'SELESAI');
  const histNorm = historySearch.trim().toLowerCase();
  const filteredCompletedDeliveries = completedDeliveries.filter(
    (o) =>
      !histNorm ||
      o.orderNumber.toLowerCase().includes(histNorm) ||
      o.customerName.toLowerCase().includes(histNorm) ||
      o.addressNote.toLowerCase().includes(histNorm)
  );

  // Daily & Unsettled COD summary
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayCutoff = todayStart.getTime();
  const completedToday = completedDeliveries.filter((o) => {
    const ts = new Date(o.updatedAt || o.createdAt).getTime();
    return Number.isFinite(ts) && ts >= todayCutoff;
  });
  const unsettledCashCodOrders = completedDeliveries.filter(
    (o) =>
      (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') && !o.codSettledAt
  );
  const unsettledCashCodTotal = unsettledCashCodOrders.reduce((sum, o) => sum + o.total, 0);
  const codSettledTodayTotal = completedToday
    .filter(
      (o) =>
        (o.paymentMethod === 'COD' || o.paymentMethod === 'TUNAI') && Boolean(o.codSettledAt)
    )
    .reduce((sum, o) => sum + o.total, 0);
  const nonCashCodTodayTotal = completedToday
    .filter(
      (o) =>
        o.paymentMethod === 'QRIS' ||
        o.paymentMethod === 'TRANSFER' ||
        o.paymentMethod === 'EWALLET'
    )
    .reduce((sum, o) => sum + o.total, 0);

  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [checkpoint, setCheckpoint] = useState<DeliveryCheckpoint>('MENUJU_LOKASI');
  const [locationNote, setLocationNote] = useState('');
  const [etaMinutes, setEtaMinutes] = useState('10');
  const [actionError, setActionError] = useState<{orderId: string; text: string} | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [proofPhoto, setProofPhoto] = useState<string | undefined>(undefined);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [previewProofPhoto, setPreviewProofPhoto] = useState<string | null>(null);
  const [courierCoords, setCourierCoords] = useState<GeoPoint | null>(null);
  const [autoGpsActive, setAutoGpsActive] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [savingTrack, setSavingTrack] = useState(false);
  const [sendingWaId, setSendingWaId] = useState<string | null>(null);
  const [waFeedbackMap, setWaFeedbackMap] = useState<Record<string, {ok: boolean; text: string}>>({});
  const [codCashReceivedInput, setCodCashReceivedInput] = useState('');

  const lastAutoPushRef = useRef<number>(0);
  const trackingDraftRef = useRef({checkpoint, locationNote, etaMinutes});
  trackingDraftRef.current = {checkpoint, locationNote, etaMinutes};

  const selectedOrder =
    activeDeliveries.find((o) => o.id === selectedOrderId) ||
    activeDeliveries[0] ||
    null;

  useEffect(() => {
    if (!selectedOrder) return;
    if (selectedOrder.id !== selectedOrderId) {
      setSelectedOrderId(selectedOrder.id);
    }
    setCheckpoint(selectedOrder.tracking?.checkpoint || 'MENUJU_LOKASI');
    setLocationNote(selectedOrder.tracking?.locationNote || '');
    setProofNote(selectedOrder.tracking?.proofNote || '');
    setProofPhoto(selectedOrder.tracking?.proofPhoto);
    setEtaMinutes(
      selectedOrder.tracking?.etaMinutes !== undefined
        ? String(selectedOrder.tracking.etaMinutes)
        : '10'
    );
    setCourierCoords(selectedOrder.tracking?.courierCoords ?? null);
    setCodCashReceivedInput('');
    setGpsMessage('');
  }, [selectedOrder?.id, selectedOrder?.updatedAt]);

  // Real-time background watchPosition when GPS Otomatis Aktif is enabled
  useEffect(() => {
    if (!autoGpsActive || !selectedOrder) return;
    if (!navigator.geolocation) {
      setGpsMessage('Browser tidak mendukung pelacakan GPS otomatis.');
      setAutoGpsActive(false);
      return;
    }

    const orderId = selectedOrder.id;

    setGpsMessage('GPS Otomatis Aktif: mengirim pembaruan posisi kurir tiap ~15 detik.');

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const pt: GeoPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCourierCoords(pt);

        const now = Date.now();
        if (now - lastAutoPushRef.current >= 15000) {
          lastAutoPushRef.current = now;
          const {
            checkpoint: activeCheckpoint,
            locationNote: activeNote,
            etaMinutes: activeEtaRaw,
          } = trackingDraftRef.current;
          const activeEta = Number(activeEtaRaw || 0);
          apiFetch(`/api/ops/orders/${orderId}/tracking`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              checkpoint: activeCheckpoint,
              locationNote:
                activeNote.trim() || DELIVERY_CHECKPOINT_LABELS[activeCheckpoint].label,
              progressPercent: DELIVERY_CHECKPOINT_LABELS[activeCheckpoint].progress,
              etaMinutes: activeEta,
              courierCoords: pt,
            }),
          })
            .then((res) => {
              if (res.ok) {
                setGpsMessage(
                  `GPS terkirim (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}) · ${new Date().toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'})}`
                );
              }
            })
            .catch(() => {
              // ignore transient background error
            });
        }
      },
      () => {
        setGpsMessage('Izin GPS otomatis ditolak atau sinyal lemah. Anda tetap bisa geser pin manual.');
        setAutoGpsActive(false);
      },
      {enableHighAccuracy: true, maximumAge: 10000, timeout: 10000}
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [autoGpsActive, selectedOrder?.id, authToken]);

  const handleProofPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    setGpsMessage('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 720, 0.72);
      setProofPhoto(dataUrl);
      setGpsMessage('Foto bukti serah terima siap disimpan.');
    } catch (err) {
      setGpsMessage(err instanceof Error ? err.message : 'Gagal membaca foto bukti.');
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const updateDeliveryStatus = async (orderId: string, status: OrderStatus) => {
    setActionError(null);
    setUpdatingOrderId(orderId);
    try {
      const useSelectedProof = selectedOrder?.id === orderId;
      const res = await apiFetch<{error?: string}>(`/api/ops/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          status,
          proofNote:
            status === 'SELESAI'
              ? (useSelectedProof ? proofNote.trim() : '') || undefined
              : undefined,
          proofPhoto: status === 'SELESAI' && useSelectedProof ? proofPhoto : undefined,
        }),
      });
      if (res.ok) {
        if (status === 'SELESAI' && useSelectedProof) {
          setAutoGpsActive(false);
        }
        await onRefresh();
      } else {
        setActionError({
          orderId,
          text: res.data.error || 'Gagal memperbarui status pengantaran.',
        });
      }
    } catch {
      setActionError({
        orderId,
        text: 'Tidak dapat terhubung ke server saat memperbarui status antaran.',
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleTriggerWhatsapp = async (ord: Order) => {
    setSendingWaId(ord.id);
    try {
      const res = await apiFetch<{
        notification?: {apiStatus?: string; apiDetail?: string; deliveryMode?: string};
        error?: string;
      }>(`/api/ops/orders/${ord.id}/whatsapp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          trigger:
            ord.status === 'SELESAI'
              ? 'SELESAI'
              : ord.status === 'DISIAPKAN'
                ? 'DISIAPKAN'
                : 'DIANTAR',
        }),
      });
      if (res.ok) {
        const n = res.data.notification;
        setWaFeedbackMap((prev) => ({
          ...prev,
          [ord.id]: {
            ok: n?.apiStatus !== 'FAILED',
            text:
              n?.apiStatus === 'SENT'
                ? 'Notifikasi WhatsApp terkirim otomatis via API resmi.'
                : n?.apiDetail || 'Log notifikasi WhatsApp dicatat. Gunakan link manual bila perlu.',
          },
        }));
        await onRefresh();
      } else {
        setWaFeedbackMap((prev) => ({
          ...prev,
          [ord.id]: {
            ok: false,
            text: res.data.error || 'Gagal mencatat notifikasi WhatsApp.',
          },
        }));
      }
    } catch {
      setWaFeedbackMap((prev) => ({
        ...prev,
        [ord.id]: {
          ok: false,
          text: 'Gagal menghubungi server saat mencatat notifikasi WhatsApp.',
        },
      }));
    } finally {
      setSendingWaId(null);
    }
  };

  const handleCaptureCourierGps = () => {
    if (!navigator.geolocation) {
      setGpsMessage('Browser tidak mendukung GPS. Klik titik peta atau pilih status tahap di bawah.');
      return;
    }
    setGpsMessage('Mengambil posisi GPS kurir...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt: GeoPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCourierCoords(pt);
        setGpsMessage(
          `Pin kurir disetel ke GPS Anda (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}). Tekan Simpan untuk mengirim.`
        );
      },
      () => {
        setGpsMessage(
          'Izin GPS belum aktif. Anda tetap bisa klik langsung pada peta atau update tahap perjalanan.'
        );
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const handleSaveTracking = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingTrack(true);
    setGpsMessage('');
    try {
      const res = await apiFetch<{error?: string}>(`/api/ops/orders/${selectedOrder.id}/tracking`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          checkpoint,
          locationNote: locationNote.trim() || DELIVERY_CHECKPOINT_LABELS[checkpoint].label,
          progressPercent: DELIVERY_CHECKPOINT_LABELS[checkpoint].progress,
          etaMinutes: Number(etaMinutes || 0),
          proofNote: proofNote.trim() || undefined,
          proofPhoto,
          courierCoords,
        }),
      });
      if (res.ok) {
        setGpsMessage('Posisi, foto bukti, dan status kurir diperbarui untuk dilihat pelanggan.');
        await onRefresh();
      } else {
        setGpsMessage(res.data?.error || 'Gagal memperbarui posisi kurir.');
      }
    } catch {
      setGpsMessage('Tidak dapat terhubung ke server saat memperbarui posisi kurir.');
    } finally {
      setSavingTrack(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Rekap Tugas & Setoran COD Hari Ini */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Antrean COD Aktif</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-price mt-1">
            {scopedActiveDeliveries.length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Selesai Antar Hari Ini</p>
          <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {completedToday.length}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-900/70 rounded-xl p-4">
          <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">
            Tunai COD Belum Disetor ({unsettledCashCodOrders.length})
          </p>
          <p className="text-xl font-bold text-amber-800 dark:text-amber-300 tabular-price mt-1">
            {formatRupiah(unsettledCashCodTotal)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price mt-0.5">
            Sudah disetor hari ini: {formatRupiah(codSettledTodayTotal)}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">QRIS / Non-Tunai COD Lunas</p>
          <p className="text-xl font-bold text-[#14532D] dark:text-emerald-400 tabular-price mt-1">
            {formatRupiah(nonCashCodTodayTotal)}
          </p>
        </div>
      </div>

      {/* Interactive Courier Map & Live Position Panel */}
      {selectedOrder && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Peta Pengantaran Kurir — {selectedOrder.orderNumber} ({selectedOrder.customerName})
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {selectedOrder.assignedCourierName
                  ? `Ditugaskan ke: ${selectedOrder.assignedCourierName} · `
                  : ''}
                Saat Anda memulai pengantaran, notifikasi WhatsApp otomatis dibuat agar pelanggan siap menerima barang.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoGpsActive((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  autoGpsActive
                    ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700'
                    : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{autoGpsActive ? 'GPS Otomatis Aktif' : 'Aktifkan GPS Otomatis'}</span>
              </button>

              {activeDeliveries.length > 1 && (
                <select
                  aria-label="Pilih pesanan COD di peta"
                  value={selectedOrder.id}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="px-3 py-2 min-h-[38px] text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                >
                  {activeDeliveries.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">
              <DeliveryMap
                mapInstanceId={`courier-map-${selectedOrder.id}`}
                storeName={settings.name}
                storeAddress={settings.fullAddress}
                storeCoords={settings.storeCoords}
                customerLabel={selectedOrder.customerName}
                customerAddress={selectedOrder.addressNote}
                customerCoords={selectedOrder.customerCoords}
                courierName={
                  selectedOrder.assignedCourierName ||
                  selectedOrder.courierName ||
                  'Kurir Toko'
                }
                orderStatus={selectedOrder.status}
                tracking={{
                  checkpoint,
                  locationNote:
                    locationNote || DELIVERY_CHECKPOINT_LABELS[checkpoint].label,
                  progressPercent: DELIVERY_CHECKPOINT_LABELS[checkpoint].progress,
                  etaMinutes: Number(etaMinutes || 0),
                  courierCoords,
                  updatedAt: selectedOrder.updatedAt,
                }}
                mapsUrl={settings.mapsUrl}
                heightClass="h-72"
                interactivePickTarget="courier"
                onPickCoords={(coords) => {
                  setCourierCoords(coords);
                  setGpsMessage(
                    `Pin kurir dipindahkan (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}). Klik Simpan Posisi.`
                  );
                }}
              />
            </div>

            <form onSubmit={handleSaveTracking} className="lg:col-span-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Tahap Perjalanan Kurir
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {CHECKPOINT_ORDER.map((cp) => {
                    const active = checkpoint === cp;
                    return (
                      <button
                        key={cp}
                        type="button"
                        onClick={() => {
                          setCheckpoint(cp);
                          setLocationNote(DELIVERY_CHECKPOINT_LABELS[cp].label);
                          if (cp === 'SUDAH_TIBA') setEtaMinutes('0');
                        }}
                        className={`p-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#14532D] dark:bg-emerald-700 text-white border-[#14532D] dark:border-emerald-700 font-semibold'
                            : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {DELIVERY_CHECKPOINT_LABELS[cp].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="cur-note" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Catatan Posisi Kurir (Dilihat Pelanggan)
                </label>
                <input
                  id="cur-note"
                  type="text"
                  value={locationNote}
                  onChange={(e) => setLocationNote(e.target.value)}
                  placeholder="Contoh: Lewat Gang Makam dekat masjid"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="cur-proof" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Bukti / Catatan Serah Terima (Opsional)
                </label>
                <input
                  id="cur-proof"
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Contoh: Diterima Ibu Santi di teras rumah"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div>
                <p className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                  Foto Bukti Serah Terima Barang (Opsional)
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap">
                    <Camera className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>{uploadingProof ? 'Memproses...' : proofPhoto ? 'Ganti Foto Bukti' : 'Unggah Foto Bukti'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleProofPhotoChange}
                      className="sr-only"
                    />
                  </label>
                  {proofPhoto && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewProofPhoto(proofPhoto)}
                        className="w-9 h-9 rounded border border-zinc-300 dark:border-zinc-600 overflow-hidden cursor-pointer"
                        aria-label="Lihat foto bukti"
                      >
                        <img src={proofPhoto} alt="Bukti serah terima" className="w-full h-full object-cover" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setProofPhoto(undefined)}
                        aria-label="Hapus foto bukti"
                        className="p-1.5 text-zinc-400 dark:text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cur-eta" className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1">
                    Estimasi Tiba (menit)
                  </label>
                  <input
                    id="cur-eta"
                    type="number"
                    min={0}
                    max={180}
                    value={etaMinutes}
                    onChange={(e) => setEtaMinutes(e.target.value)}
                    className="w-full px-3 py-2 min-h-[38px] text-sm tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={handleCaptureCourierGps}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                    <span>Ambil GPS Saya</span>
                  </button>
                </div>
              </div>

              {gpsMessage && (
                <p className="text-[11px] text-[#14532D] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 rounded-lg p-2.5">
                  {gpsMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={savingTrack}
                className="w-full py-2.5 px-4 min-h-[42px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
              >
                {savingTrack ? 'Menyimpan Posisi...' : 'Simpan Posisi & Info Kurir'}
              </button>

              {(selectedOrder.paymentMethod === 'COD' || selectedOrder.paymentMethod === 'TUNAI') &&
                selectedOrder.paymentStatus !== 'LUNAS' && (() => {
                  const cashVal = Number(codCashReceivedInput.replace(/\D/g, '') || 0);
                  const changeVal = cashVal - selectedOrder.total;
                  return (
                    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                          <Calculator className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                          <span>Hitung Kembalian Tunai COD</span>
                        </span>
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                          Tagihan: {formatRupiah(selectedOrder.total)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          {label: 'Uang Pas', value: selectedOrder.total},
                          {label: 'Rp 20rb', value: 20000},
                          {label: 'Rp 50rb', value: 50000},
                          {label: 'Rp 100rb', value: 100000},
                        ].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => setCodCashReceivedInput(String(chip.value))}
                            className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer tabular-price"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 items-center">
                        <input
                          type="number"
                          min={0}
                          step={500}
                          value={codCashReceivedInput}
                          onChange={(e) => setCodCashReceivedInput(e.target.value)}
                          placeholder="Uang pembeli (Rp)"
                          aria-label="Nominal uang tunai dari pembeli"
                          className="w-full px-3 py-1.5 min-h-[36px] text-xs tabular-price bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                        />
                        <div className="text-right">
                          {codCashReceivedInput === '' ? (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Masukkan uang diterima
                            </span>
                          ) : changeVal >= 0 ? (
                            <p className="text-xs font-bold text-[#14532D] dark:text-emerald-400 tabular-price">
                              Kembalian: {formatRupiah(changeVal)}
                            </p>
                          ) : (
                            <p className="text-xs font-bold text-red-700 dark:text-red-400 tabular-price">
                              Kurang: {formatRupiah(Math.abs(changeVal))}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
            </form>
          </div>
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Antrean Pengantaran COD {settings.streetAddress} &amp; {settings.district}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Pilih kartu pesanan untuk memperbarui titik lokasi di peta, kirim WhatsApp pemberitahuan, lalu konfirmasi setelah barang diterima.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={activeSearch}
              onChange={(e) => setActiveSearch(e.target.value)}
              placeholder="Cari kode, nama, alamat..."
              aria-label="Cari antrean pengantaran"
              className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-48"
            />
            {currentUser?.role === 'KURIR' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterScope('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                    filterScope === 'ALL'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  Semua ({allActiveDeliveries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterScope('MINE')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                    filterScope === 'MINE'
                      ? 'bg-[#14532D] dark:bg-emerald-700 text-white'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  Tugas Saya ({myAssignedCount})
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(
            [
              {id: 'ALL', label: `Semua (${scopedActiveDeliveries.length})`},
              {
                id: 'PICKUP_READY',
                label: `Perlu Diambil (${
                  scopedActiveDeliveries.filter((o) => o.status !== 'DIANTAR').length
                })`,
              },
              {
                id: 'ON_WAY',
                label: `Sedang Diantar (${
                  scopedActiveDeliveries.filter((o) => o.status === 'DIANTAR').length
                })`,
              },
            ] as {id: 'ALL' | 'PICKUP_READY' | 'ON_WAY'; label: string}[]
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                statusFilter === chip.id
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                  : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {activeDeliveries.length === 0 ? (
          <div className="mt-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {filterScope === 'MINE' && scopedActiveDeliveries.length === 0
              ? 'Belum ada pesanan COD yang ditugaskan khusus ke akun Anda.'
              : allActiveDeliveries.length === 0
                ? 'Semua pengantaran COD saat ini sudah selesai.'
                : 'Tidak ada pesanan pada filter pengantaran ini.'}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeDeliveries.map((ord) => {
              const isSelected = selectedOrder?.id === ord.id;
              const isMine =
                Boolean(currentUser?.id) && ord.assignedCourierId === currentUser?.id;
              const latestWa = ord.whatsappNotifications?.[0];
              const effectiveStoreUrl =
                (settings.storeUrl || '').trim() ||
                (typeof window !== 'undefined' && window.location?.origin
                  ? window.location.origin
                  : '');
              const generatedWaLink = buildCourierWhatsappLink({
                phone: ord.phone,
                customerName: ord.customerName,
                orderNumber: ord.orderNumber,
                courierName: ord.assignedCourierName || ord.courierName || 'Kurir Toko',
                etaMinutes: ord.tracking?.etaMinutes,
                addressNote: ord.addressNote,
                total: ord.total,
                paymentMethod: ord.paymentMethod,
                paymentStatus: ord.paymentStatus,
                deliveryMethod: ord.deliveryMethod,
                trigger:
                  ord.status === 'SELESAI'
                    ? 'SELESAI'
                    : ord.status === 'DISIAPKAN'
                      ? 'DISIAPKAN'
                      : 'DIANTAR',
                storeUrl: effectiveStoreUrl,
              }).waLink;
              const isPhoneMasked = (ord.phone || '').includes('*');
              const directWaLink = isPhoneMasked
                ? ord.waContactLink || generatedWaLink
                : latestWa?.waLink && /https?:\/\//i.test(latestWa.message || '')
                  ? latestWa.waLink
                  : ord.waContactLink || generatedWaLink;
              const distKm =
                settings.storeCoords && ord.customerCoords
                  ? haversineDistanceKm(settings.storeCoords, ord.customerCoords)
                  : null;
              const isOutsideGangMakam =
                (distKm !== null && distKm > 1.5) ||
                /luar\s+gang\s+makam|antardusun|dusun/i.test(ord.addressNote || '');
              return (
                <div
                  key={ord.id}
                  className={`bg-white dark:bg-zinc-900 rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isSelected
                      ? 'border-2 border-[#14532D] dark:border-emerald-500 shadow-sm'
                      : 'border border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs font-semibold text-[#14532D] dark:text-emerald-400 tabular-price">
                          {ord.orderNumber} · {ORDER_STATUS_LABELS[ord.status]}
                          {isMine ? ' · Tugas Anda' : ''}
                        </p>
                        <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {ord.customerName}
                        </h4>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {ord.paymentMethod} ·{' '}
                          {ord.paymentStatus
                            ? PAYMENT_STATUS_LABELS[ord.paymentStatus]
                            : 'Bayar di Tempat'}
                          {ord.assignedCourierName
                            ? ` · Kurir: ${ord.assignedCourierName}`
                            : ''}
                        </p>
                      </div>
                      <p className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                        {formatRupiah(ord.total)}
                      </p>
                    </div>

                    <div className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                      <p className="flex items-start gap-2">
                        <MapPin className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{ord.addressNote}</span>
                      </p>
                      {(distKm !== null || isOutsideGangMakam) && (
                        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          {isOutsideGangMakam
                            ? 'Luar Gang Makam / Antardusun'
                            : 'Radius Dekat'}
                          {distKm !== null ? ` · ±${distKm.toFixed(1)} km dari toko` : ''}
                        </p>
                      )}
                      <p className="flex items-center gap-2">
                        <Phone className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
                        <span>{ord.phone}</span>
                      </p>
                      {ord.tracking?.locationNote && (
                        <p className="text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
                          Posisi terakhir: {ord.tracking.locationNote} ({ord.tracking.progressPercent}%)
                        </p>
                      )}
                    </div>

                    <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-300 space-y-1">
                      {ord.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span>
                            {item.productName} ({item.weightDisplay || item.variantLabel})
                            {item.isWeighedItem && item.pricePerKg
                              ? ` · @ Rp${item.pricePerKg.toLocaleString('id-ID')}/kg`
                              : ''}
                          </span>
                          <span className="font-mono tabular-price">x{item.quantity}</span>
                        </div>
                      ))}
                    </div>

                    {/* Automatic WhatsApp notification status & instant link */}
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#14532D] dark:text-emerald-300 flex items-center gap-1.5">
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {latestWa
                              ? latestWa.apiStatus === 'SENT'
                                ? `Terkirim Otomatis via API (${formatShortDate(latestWa.sentAt)})`
                                : latestWa.apiStatus === 'FAILED'
                                  ? `API Gagal — Gunakan Link Manual (${formatShortDate(latestWa.sentAt)})`
                                  : `Notifikasi WA tercatat (${formatShortDate(latestWa.sentAt)})`
                              : whatsappAutoEnabled
                                ? 'API WA Resmi Aktif (Siap Kirim Otomatis)'
                                : 'Siap Kirim Notifikasi WA Kurir'}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={sendingWaId === ord.id}
                          onClick={() => handleTriggerWhatsapp(ord)}
                          className="text-[11px] font-semibold text-[#14532D] dark:text-emerald-400 underline cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {sendingWaId === ord.id
                            ? 'Mengirim...'
                            : whatsappAutoEnabled
                              ? 'Kirim WA Otomatis'
                              : 'Log Notif WA'}
                        </button>
                      </div>
                      {waFeedbackMap[ord.id] && (
                        <p
                          className={`text-[11px] ${
                            waFeedbackMap[ord.id].ok
                              ? 'text-[#14532D] dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {waFeedbackMap[ord.id].text}
                        </p>
                      )}
                      {latestWa?.apiDetail && latestWa.apiStatus === 'FAILED' && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          Info API: {latestWa.apiDetail}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-0.5">
                        <a
                          href={directWaLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#14532D] dark:text-emerald-300 hover:underline"
                        >
                          <span>Buka Chat WhatsApp Pelanggan</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        {ord.phone && ord.phone !== '-' && !isPhoneMasked ? (
                          <a
                            href={`tel:${ord.phone.replace(/[^0-9+]/g, '')}`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 hover:underline"
                          >
                            <Phone className="w-3 h-3" aria-hidden="true" />
                            <span>Telepon Langsung</span>
                          </a>
                        ) : isPhoneMasked ? (
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Privasi aktif · hubungi via tombol WhatsApp
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                    {!isSelected && (
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(ord.id)}
                        className="px-3 py-2.5 min-h-[40px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
                      >
                        Atur di Peta
                      </button>
                    )}

                    {(ord.status === 'MENUNGGU' || ord.status === 'DISIAPKAN') && (
                      <button
                        type="button"
                        disabled={updatingOrderId === ord.id}
                        onClick={() => updateDeliveryStatus(ord.id, 'DIANTAR')}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[40px] rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        <Truck className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {updatingOrderId === ord.id ? 'Memproses...' : 'Mulai Antar + Notif WA'}
                        </span>
                      </button>
                    )}

                    {ord.status === 'DIANTAR' && (
                      <button
                        type="button"
                        disabled={updatingOrderId === ord.id}
                        onClick={() => updateDeliveryStatus(ord.id, 'SELESAI')}
                        className="flex-1 py-2.5 px-4 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        {updatingOrderId === ord.id
                          ? 'Memproses...'
                          : ord.paymentStatus === 'LUNAS'
                            ? 'Selesai Diserahkan (Sudah Lunas)'
                            : 'Selesai Diterima & Terima Tunai'}
                      </button>
                    )}
                  </div>
                  {actionError && actionError.orderId === ord.id && updatingOrderId === null && (
                    <p
                      role="alert"
                      className="text-[11px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2.5 py-1.5"
                    >
                      {actionError.text}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Completed COD History */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Riwayat Pengantaran Selesai</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-price">
              Menampilkan {Math.min(15, filteredCompletedDeliveries.length)} dari{' '}
              {completedDeliveries.length} pengantaran selesai
            </p>
          </div>
          <input
            type="search"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Cari riwayat pengantaran..."
            aria-label="Cari riwayat pengantaran"
            className="px-3 py-1.5 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 border border-zinc-300 dark:border-zinc-700 rounded-lg w-48"
          />
        </div>
        {filteredCompletedDeliveries.length === 0 ? (
          <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {completedDeliveries.length === 0
              ? 'Belum ada riwayat pengantaran COD selesai.'
              : 'Tidak ada riwayat pengantaran yang cocok.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 px-4 font-medium">Kode</th>
                  <th className="py-3 px-4 font-medium">Pelanggan &amp; Alamat</th>
                  <th className="py-3 px-4 font-medium">Kurir &amp; Bukti</th>
                  <th className="py-3 px-4 font-medium text-right">Setoran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {filteredCompletedDeliveries.slice(0, 15).map((ord) => (
                  <tr key={ord.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="py-3 px-4 font-mono text-zinc-700 dark:text-zinc-300 tabular-price">
                      {ord.orderNumber}
                      <div className="font-sans text-zinc-400 dark:text-zinc-500">
                        {formatShortDate(ord.updatedAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{ord.customerName}</p>
                      <p className="text-zinc-500 dark:text-zinc-400">{ord.addressNote}</p>
                    </td>
                    <td className="py-3 px-4 text-zinc-700 dark:text-zinc-300">
                      <div className="flex items-center gap-2.5">
                        {ord.tracking?.proofPhoto && (
                          <button
                            type="button"
                            onClick={() => setPreviewProofPhoto(ord.tracking?.proofPhoto || null)}
                            className="w-10 h-10 rounded border border-zinc-300 dark:border-zinc-600 overflow-hidden shrink-0 cursor-pointer"
                            aria-label={`Lihat bukti foto ${ord.orderNumber}`}
                          >
                            <img
                              src={ord.tracking.proofPhoto}
                              alt={`Bukti ${ord.orderNumber}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                        <div>
                          <p>{ord.assignedCourierName || ord.courierName || '-'}</p>
                          {ord.tracking?.proofNote && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{ord.tracking.proofNote}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-price space-y-1">
                      <div className="text-zinc-900 dark:text-zinc-100">
                        {formatRupiah(ord.total)}
                      </div>
                      {ord.paymentMethod === 'COD' || ord.paymentMethod === 'TUNAI' ? (
                        ord.codSettledAt ? (
                          <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-[#14532D] dark:text-emerald-300">
                            Sudah Disetor{ord.codSettledBy ? ` · ${ord.codSettledBy}` : ''}
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            Belum Disetor ke Kasir
                          </span>
                        )
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                          {ord.paymentMethod} Lunas
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewProofPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto bukti serah terima"
          onClick={() => setPreviewProofPhoto(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-xl w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-xl"
          >
            <button
              type="button"
              onClick={() => setPreviewProofPhoto(null)}
              aria-label="Tutup foto"
              className="absolute top-3 right-3 p-2 rounded-full bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-800 shadow cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewProofPhoto}
              alt="Bukti serah terima kurir"
              className="w-full max-h-[80vh] object-contain bg-zinc-900"
            />
          </div>
        </div>
      )}
    </div>
  );
}
