import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  CloudUpload,
  Database,
  HardDrive,
  Info,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  clearOfflineQueue,
  syncOfflineQueueNow,
  useOfflineConnectivity,
} from '../lib/offlineSync';
import {useTheme} from '../lib/themeContext';
import {PWAInstallButton} from './PWAInstallButton';

interface AppStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeName?: string;
  onRefreshData?: () => Promise<void> | void;
}

function computeLocalStorageUsageKb(): number {
  try {
    let bytes = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) || '';
      const v = window.localStorage.getItem(k) || '';
      bytes += (k.length + v.length) * 2;
    }
    return Math.max(1, Math.round(bytes / 1024));
  } catch {
    return 0;
  }
}

export function AppStatusModal({
  isOpen,
  onClose,
  storeName = 'Toko Dimas Jaya',
  onRefreshData,
}: AppStatusModalProps) {
  const {isOnline, isSyncing, pendingCount, pendingItems, lastSyncAt, lastOutcome} =
    useOfflineConnectivity();
  const {theme, toggleTheme} = useTheme();
  const [maintenanceNotice, setMaintenanceNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const storageKb = useMemo(() => (isOpen ? computeLocalStorageUsageKb() : 0), [isOpen, pendingCount]);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true);

  if (!isOpen) return null;

  const handleSyncNow = async () => {
    setMaintenanceNotice(null);
    const outcome = await syncOfflineQueueNow();
    if (outcome.syncedCount > 0) {
      setMaintenanceNotice(
        `${outcome.syncedCount} data antrean offline berhasil diunggah ke server.`
      );
      await onRefreshData?.();
    } else if (outcome.authBlockedCount > 0) {
      setMaintenanceNotice(
        'Ada data menunggu login ulang (Portal Staf / Akun Pelanggan) sebelum bisa diunggah.'
      );
    } else if (outcome.failedCount > 0) {
      setMaintenanceNotice(outcome.errorMessages[0] || 'Sebagian data gagal dikirim.');
    } else {
      setMaintenanceNotice('Semua data sudah sinkron dengan server.');
    }
  };

  const handleRefreshCatalog = async () => {
    setRefreshing(true);
    setMaintenanceNotice(null);
    try {
      await onRefreshData?.();
      setMaintenanceNotice('Katalog dan data toko berhasil diperbarui.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleClearCache = () => {
    try {
      window.localStorage.removeItem('tdj_offline_read_cache_v1');
      if (pendingCount === 0) {
        clearOfflineQueue();
      }
      setMaintenanceNotice(
        pendingCount > 0
          ? 'Cache baca dibersihkan (antrean offline yang belum dikirim tetap dipertahankan).'
          : 'Cache offline lokal berhasil dibersihkan.'
      );
    } catch {
      setMaintenanceNotice('Gagal membersihkan cache lokal.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-status-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="app-status-modal-title"
                className="font-display text-base font-bold truncate"
              >
                Status Offline &amp; Penyimpanan Lokal
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {storeName} · Sinkronisasi &amp; Pemeliharaan Perangkat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup status aplikasi"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* App Information Card */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
              <Info className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Informasi Aplikasi</span>
            </div>
            <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Nama Aplikasi</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{storeName}</span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Mode Tampilan</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {isStandalone ? 'Aplikasi Terpasang (Standalone)' : 'Browser Web'}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Tema Layar</span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="font-semibold text-[#14532D] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {theme === 'dark' ? 'Mode Gelap (Ubah)' : 'Mode Terang (Ubah)'}
                </button>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Status Koneksi</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    isOnline
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isOnline ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                    }`}
                    aria-hidden="true"
                  />
                  {isOnline ? 'Online · Terhubung' : 'Mode Offline'}
                </span>
              </div>
            </div>
            <div className="pt-1">
              <PWAInstallButton variant="banner" />
            </div>
          </div>

          {/* Local Workspace & Sync Status */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                <HardDrive className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Penyimpanan Lokal &amp; Antrean Offline</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
                {storageKb} KB terpakai
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Menunggu Unggah</p>
                <p className="text-base font-bold font-mono tabular-price text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {pendingCount} item
                </p>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Sinkron Terakhir</p>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mt-1 truncate">
                  {lastSyncAt
                    ? new Date(lastSyncAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Belum ada antrean'}
                </p>
              </div>
            </div>

            <div
              className={`rounded-lg border p-3 flex items-start gap-2.5 ${
                isOnline
                  ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              {isOnline ? (
                <Database className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <CloudOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              )}
              <div>
                <p className="font-semibold">
                  {isOnline
                    ? 'Penyimpanan lokal siap & terhubung ke server.'
                    : 'Penyimpanan lokal aktif untuk mode offline.'}
                </p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  Katalog barang, keranjang belanja, dan transaksi sementara disimpan di perangkat ini.
                </p>
              </div>
            </div>

            {pendingItems.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  Daftar Antrean Menunggu Dikirim:
                </p>
                {pendingItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.label}
                      </p>
                      {item.lastError && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 truncate">
                          {item.lastError}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                      {new Date(item.createdAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Maintenance */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
              <Wrench className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Pemeliharaan &amp; Sinkronisasi</span>
            </div>

            {maintenanceNotice && (
              <p
                role="status"
                className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[#14532D] dark:text-emerald-200 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{maintenanceNotice}</span>
              </p>
            )}

            {lastOutcome && lastOutcome.errorMessages.length > 0 && (
              <p
                role="alert"
                className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{lastOutcome.errorMessages[0]}</span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!isOnline || isSyncing || pendingCount === 0}
                onClick={handleSyncNow}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isSyncing ? 'Mengirim...' : 'Kirim Antrean Offline'}</span>
              </button>

              <button
                type="button"
                disabled={!isOnline || refreshing}
                onClick={handleRefreshCatalog}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Segarkan Katalog</span>
              </button>

              <button
                type="button"
                onClick={handleClearCache}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Bersihkan Cache Baca</span>
              </button>

              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Muat Ulang Aplikasi</span>
              </button>
            </div>
          </div>

          {/* Transparent offline limits */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
              <Wifi className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Ketentuan Mode Offline &amp; Online</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed list-disc pl-4">
              <li>
                <strong>Berjalan saat offline:</strong> melihat katalog terakhir, timbangan curah, keranjang belanja, membuat pesanan online sementara, serta mencatat transaksi kasir POS / buku kas / stok ke antrean perangkat.
              </li>
              <li>
                <strong>Otomatis naik saat online:</strong> begitu internet aktif kembali, antrean offline otomatis dikirim ke server dan notifikasi status tampil di layar.
              </li>
              <li>
                <strong>Memerlukan koneksi online:</strong> masuk/daftar akun pelanggan, login staf baru, reset OTP WhatsApp, serta peta Google Maps langsung.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
