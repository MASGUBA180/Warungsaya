import {Check, Copy, Download, Share, Smartphone, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {usePWAInstall} from '../hooks/usePWAInstall';

const TOP_STRIP_DISMISS_KEY = 'tdj_install_strip_dismissed_v1';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'drawer' | 'banner' | 'top-strip';
  storeName?: string;
  onInstalled?: () => void;
}

export function PWAInstallButton({
  variant = 'compact',
  storeName = 'Toko Dimas Jaya',
  onInstalled,
}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, isAndroid, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [stripDismissed, setStripDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(TOP_STRIP_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  if (variant === 'top-strip' && stripDismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) onInstalled?.();
      return;
    }
    setShowGuide(true);
  };

  const handleDismissStrip = () => {
    setStripDismissed(true);
    try {
      window.sessionStorage.setItem(TOP_STRIP_DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const guideTitle = isIOS
    ? 'Download & Pasang di iPhone / iPad'
    : isAndroid
      ? 'Download & Pasang di HP Android'
      : 'Download & Pasang Aplikasi';

  return (
    <>
      {variant === 'top-strip' ? (
        <div className="bg-emerald-50/95 dark:bg-zinc-900 border-b border-emerald-200/80 dark:border-zinc-800 px-3 sm:px-6 py-2 print:hidden">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleDismissStrip}
                aria-label="Tutup banner download aplikasi"
                className="w-6 h-6 rounded-full bg-zinc-900/85 dark:bg-zinc-800 text-white inline-flex items-center justify-center shrink-0 hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="w-8 h-8 rounded-lg bg-white dark:bg-zinc-800 border border-emerald-200 dark:border-zinc-700 text-[#14532D] dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" aria-hidden="true" />
              </span>
              <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 leading-snug line-clamp-2">
                Download aplikasi{' '}
                <strong className="font-semibold text-[#14532D] dark:text-emerald-400">
                  {storeName}
                </strong>{' '}
                agar belanja lebih cepat &amp; tetap jalan offline!
              </p>
            </div>
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-bold tracking-wide uppercase hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Download</span>
            </button>
          </div>
        </div>
      ) : variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[48px] rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-[#14532D] dark:text-emerald-300 inline-flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold truncate">
                {isIOS ? 'Download Aplikasi (iPhone/iPad)' : 'Download Aplikasi Toko'}
              </span>
              <span className="block text-xs text-[#14532D]/80 dark:text-emerald-300/80 truncate">
                Buka cepat dari layar utama &amp; tetap jalan saat offline
              </span>
            </span>
          </span>
        </button>
      ) : variant === 'banner' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Download Aplikasi (Offline)</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          title={`Download aplikasi ${storeName} agar siap dipakai saat offline`}
          aria-label={`Download aplikasi ${storeName}`}
          className="inline-flex items-center justify-center gap-1.5 w-9 h-9 xl:w-auto xl:px-3 xl:min-h-[40px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 xl:w-3.5 xl:h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden xl:inline">Download</span>
        </button>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-[1px] p-4"
          >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-3">
              <h3
                id="pwa-install-guide-title"
                className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
              >
                {guideTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan download aplikasi"
                className="p-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">1.</span>
                  <span>
                    Ketuk tombol <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline" aria-hidden="true" /> Bagikan (Share)</strong> di bilah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">2.</span>
                  <span>
                    Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">3.</span>
                  <span>Ketuk <strong>Tambah</strong> agar ikon {storeName} muncul di layar utama HP dan bisa dipakai offline.</span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">1.</span>
                  <span>
                    Buka halaman toko ini menggunakan <strong>Google Chrome</strong> atau <strong>Edge</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">2.</span>
                  <span>
                    Ketuk ikon menu titik tiga <strong>(⋮)</strong> di pojok kanan atas browser.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">3.</span>
                  <span>
                    Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>, lalu konfirmasi <strong>Install</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="text-xs text-zinc-600 dark:text-zinc-300 space-y-2 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">1.</span>
                  <span>
                    Buka di <strong>Google Chrome</strong> atau <strong>Microsoft Edge</strong> (di luar tampilan pratinjau).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">2.</span>
                  <span>
                    Klik ikon <strong>Install / Unduh</strong> di ujung kanan kolom alamat browser (atau menu <strong>⋮ → Install {storeName}</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">3.</span>
                  <span>Aplikasi akan terpasang di desktop / menu aplikasi dan mendukung mode offline.</span>
                </li>
              </ol>
            )}
            {typeof window !== 'undefined' &&
              (window.location.hostname.startsWith('ais-dev-') ||
                window.self !== window.top) && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                  Tautan pratinjau/iframe sering membatasi popup install otomatis di browser. Buka URL toko utama (hasil publish) langsung di <strong>Google Chrome</strong> untuk memasang aplikasi penuh.
                </div>
              )}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(window.location.origin);
                    setCopiedUrl(true);
                    window.setTimeout(() => setCopiedUrl(false), 2000);
                  } catch {
                    setCopiedUrl(false);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Link Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
          </div>,
          document.body
        )}
    </>
  );
}
