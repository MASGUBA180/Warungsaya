import {Bell, BellOff, BellRing, CheckCircle2} from 'lucide-react';
import {useState} from 'react';
import type {BrowserNotificationPermissionState} from '../lib/browserNotifications';

interface OrderNotificationOptInProps {
  permission: BrowserNotificationPermissionState;
  onRequestPermission: () => Promise<void>;
  onSendTest?: () => boolean;
  compact?: boolean;
}

export function OrderNotificationOptIn({
  permission,
  onRequestPermission,
  onSendTest,
  compact = false,
}: OrderNotificationOptInProps) {
  const [requesting, setRequesting] = useState(false);
  const [testSent, setTestSent] = useState(false);

  if (permission === 'unsupported') {
    return null;
  }

  const handleEnable = async () => {
    setRequesting(true);
    try {
      await onRequestPermission();
    } finally {
      setRequesting(false);
    }
  };

  const handleTest = () => {
    if (!onSendTest) return;
    const ok = onSendTest();
    if (ok) {
      setTestSent(true);
      window.setTimeout(() => setTestSent(false), 3000);
    }
  };

  if (permission === 'granted') {
    return (
      <div
        className={`rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 ${
          compact ? 'px-3.5 py-2.5' : 'p-3.5'
        } flex flex-wrap items-center justify-between gap-2.5`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/20 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Notifikasi Push Browser Aktif
            </p>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug">
              Anda akan diberitahu otomatis saat pesanan berstatus Diantar atau Selesai.
            </p>
          </div>
        </div>
        {onSendTest && (
          <button
            type="button"
            onClick={handleTest}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-zinc-900 text-[11px] font-semibold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors cursor-pointer shrink-0"
          >
            <Bell className="w-3 h-3" aria-hidden="true" />
            <span>{testSent ? 'Terkirim!' : 'Tes Notifikasi'}</span>
          </button>
        )}
      </div>
    );
  }

  if (permission === 'denied') {
    return (
      <div
        className={`rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 ${
          compact ? 'px-3.5 py-2.5' : 'p-3.5'
        } flex items-start gap-2.5`}
      >
        <BellOff
          className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
            Notifikasi Browser Diblokir
          </p>
          <p className="text-[11px] text-amber-900/85 dark:text-amber-300/90 leading-snug">
            Aktifkan izin notifikasi di pengaturan situs browser agar mendapat pemberitahuan saat
            pesanan Diantar atau Selesai.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 ${
        compact ? 'px-3.5 py-2.5' : 'p-3.5'
      } flex flex-wrap items-center justify-between gap-3`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span className="w-8 h-8 rounded-lg bg-[#14532D]/10 dark:bg-emerald-500/15 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0 mt-0.5">
          <BellRing className="w-4 h-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
            Aktifkan Notifikasi Status Pesanan
          </p>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug mt-0.5">
            Terima notifikasi push di browser saat pesanan diubah ke Diantar atau Selesai.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleEnable}
        disabled={requesting}
        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 transition-colors cursor-pointer shrink-0"
      >
        <Bell className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{requesting ? 'Meminta Izin...' : 'Aktifkan'}</span>
      </button>
    </div>
  );
}
