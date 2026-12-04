import {Html5Qrcode, Html5QrcodeSupportedFormats} from 'html5-qrcode';
import React, {useCallback, useEffect, useRef, useState} from 'react';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

const SCANNER_ELEMENT_ID = 'tdj-barcode-reader';

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

function playBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1080, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio context errors on restricted browsers
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  title = 'Pindai Barcode / SKU',
  subtitle = 'Arahkan kamera ke barcode kemasan atau QR, atau ketik/scan memakai scanner USB/Bluetooth.',
  onDetected,
  onClose,
}) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors if camera stream already ended
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors on unmount
      }
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      handledRef.current = false;
      void stopCamera();
      setManualCode('');
      setCameraError('');
      return;
    }

    let cancelled = false;
    handledRef.current = false;

    const focusTimer = window.setTimeout(() => {
      manualInputRef.current?.focus();
    }, 120);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera tidak tersedia di perangkat atau browser ini. Gunakan kolom input manual / scanner USB.'
      );
      return () => {
        window.clearTimeout(focusTimer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }

    const startScanner = async () => {
      try {
        setCameraError('');
        const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID, {
          verbose: false,
          useBarCodeDetectorIfSupported: true,
          formatsToSupport: SUPPORTED_FORMATS,
        });
        scannerRef.current = scanner;

        await scanner.start(
          {facingMode: 'environment'},
          {
            fps: 12,
            qrbox: {width: 240, height: 110},
          },
          (decodedText) => {
            const clean = decodedText.trim();
            if (!clean || cancelled || handledRef.current) return;
            handledRef.current = true;
            playBeep();
            void stopCamera().then(() => {
              onDetected(clean);
              onClose();
            });
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        if (cancelled) {
          await stopCamera();
          return;
        }

        setCameraReady(true);

        try {
          const caps = scanner.getRunningTrackCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          if (caps?.torch) {
            setTorchSupported(true);
          }
        } catch {
          // Torch capabilities not available on all devices
        }
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? `Kamera belum dapat dibuka (${err.message}). Gunakan input kode manual atau scanner USB/Bluetooth.`
              : 'Kamera gagal diakses. Gunakan input kode manual atau scanner USB/Bluetooth.'
          );
        }
      }
    };

    const startTimer = window.setTimeout(() => {
      void startScanner();
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
      window.clearTimeout(startTimer);
      window.removeEventListener('keydown', handleKeyDown);
      void stopCamera();
    };
  }, [isOpen, onDetected, onClose, stopCamera]);

  const handleToggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !instance.isScanning) return;
    const next = !torchOn;
    try {
      await instance.applyVideoConstraints({
        advanced: [{torch: next} as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    playBeep();
    void stopCamera();
    onDetected(cleaned);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div>
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {title}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            className="whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Tutup
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
            <div
              id={SCANNER_ELEMENT_ID}
              className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
            />
            {cameraReady && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-56 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
              </div>
            )}
            {!cameraReady && !cameraError && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-300">
                Membuka kamera...
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/90 p-4 text-center text-xs text-amber-300">
                {cameraError}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Format: EAN-13, EAN-8, Code-128, UPC, QR (HP &amp; Laptop)
            </span>
            {torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                className="whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {torchOn ? 'Matikan Senter' : 'Nyalakan Senter'}
              </button>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <label
              htmlFor="manual-barcode-input"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Input Manual / Scanner USB & Bluetooth
            </label>
            <div className="flex gap-2">
              <input
                ref={manualInputRef}
                id="manual-barcode-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan atau ketik kode SKU/Barcode lalu Enter"
                className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Gunakan
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
