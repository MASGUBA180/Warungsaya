import {CheckCircle2, CloudOff, CloudUpload, RefreshCw, Wifi} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  syncOfflineQueueNow,
  useOfflineConnectivity,
} from '../lib/offlineSync';

interface ConnectivityBannerProps {
  className?: string;
  isStaff?: boolean;
  onOpenDetails?: () => void;
}

export function ConnectivityBanner({
  className = '',
  isStaff = false,
  onOpenDetails,
}: ConnectivityBannerProps) {
  const {isOnline, isSyncing, pendingCount, lastOutcome} = useOfflineConnectivity();
  const prevOnlineRef = useRef(isOnline);
  const [onlineNoticeText, setOnlineNoticeText] = useState<string | null>(null);

  useEffect(() => {
    const prev = prevOnlineRef.current;
    prevOnlineRef.current = isOnline;
    if (!prev && isOnline) {
      setOnlineNoticeText(
        pendingCount > 0
          ? isStaff
            ? `Koneksi kembali Online — Mengirim ${pendingCount} data offline ke server...`
            : `Koneksi kembali Online — Mengirim ${pendingCount} pesanan Anda...`
          : 'Koneksi kembali Online — Data toko aktif & terhubung.'
      );
      const timer = window.setTimeout(() => {
        setOnlineNoticeText(null);
      }, 6500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isOnline, pendingCount, isStaff]);

  useEffect(() => {
    const onSyncDone = (e: Event) => {
      const detail = (e as CustomEvent<{syncedCount?: number; remainingCount?: number}>).detail;
      if (detail && (detail.syncedCount ?? 0) > 0) {
        setOnlineNoticeText(
          isStaff
            ? `Sinkronisasi selesai — ${detail.syncedCount} data offline berhasil dikirim ke server.`
            : `Pesanan Anda (${detail.syncedCount}) berhasil dikirim setelah kembali online.`
        );
        window.setTimeout(() => setOnlineNoticeText(null), 6500);
      }
    };
    window.addEventListener('tdj-offline-sync-complete', onSyncDone);
    return () => window.removeEventListener('tdj-offline-sync-complete', onSyncDone);
  }, [isStaff]);

  if (isOnline && pendingCount === 0 && !isSyncing && !onlineNoticeText) {
    return null;
  }

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-950 dark:text-amber-100 print:hidden ${className}`}
      >
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <p className="font-medium leading-snug">
              {isStaff
                ? 'Mode Offline aktif — Kasir & pencatatan tetap dapat digunakan. Data disimpan di perangkat dan otomatis dikirim saat kembali online.'
                : 'Mode Offline aktif — Katalog & keranjang tetap dapat dipakai. Pesanan sementara disimpan di perangkat dan otomatis dikirim saat kembali online.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-200/80 dark:bg-amber-900 text-amber-950 dark:text-amber-100 font-semibold whitespace-nowrap shrink-0 tabular-price">
                <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {pendingCount} {isStaff ? 'menunggu sinkron' : 'pesanan menunggu'}
                </span>
              </span>
            )}
            {isStaff && onOpenDetails && (
              <button
                type="button"
                onClick={onOpenDetails}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-amber-900/50 text-amber-950 dark:text-amber-100 font-semibold hover:bg-white dark:hover:bg-amber-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Info &amp; Antrean
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (isSyncing || pendingCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`bg-emerald-50 dark:bg-emerald-950/85 border-b border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs text-[#14532D] dark:text-emerald-100 print:hidden ${className}`}
      >
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isSyncing ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <Wifi className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <p className="font-medium leading-snug">
              {isSyncing
                ? isStaff
                  ? `Kembali Online — Mengirim ${pendingCount} data offline ke server...`
                  : `Kembali Online — Mengirim ${pendingCount} pesanan Anda...`
                : `${isStaff ? `Koneksi Online · ${pendingCount} data offline menunggu dikirim.` : `Koneksi Online · ${pendingCount} pesanan menunggu dikirim.`}${
                    lastOutcome?.authBlockedCount
                      ? ' Masuk kembali ke akun terkait untuk melanjutkan unggah.'
                      : ''
                  }`}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isSyncing && pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void syncOfflineQueueNow()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Kirim Sekarang</span>
              </button>
            )}
            {isStaff && onOpenDetails && (
              <button
                type="button"
                onClick={onOpenDetails}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white/80 dark:bg-emerald-900/50 text-[#14532D] dark:text-emerald-100 font-semibold hover:bg-white dark:hover:bg-emerald-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Detail
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`bg-emerald-50 dark:bg-emerald-950/85 border-b border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs text-[#14532D] dark:text-emerald-100 print:hidden ${className}`}
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <p className="font-medium">{onlineNoticeText}</p>
        </div>
        {isStaff && onOpenDetails && (
          <button
            type="button"
            onClick={onOpenDetails}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white/80 dark:bg-emerald-900/50 text-[#14532D] dark:text-emerald-100 font-semibold hover:bg-white dark:hover:bg-emerald-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Info &amp; Antrean
          </button>
        )}
      </div>
    </div>
  );
}
