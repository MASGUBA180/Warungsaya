import React, {useEffect, useRef, useState} from 'react';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: {formats?: string[]}): BarcodeDetectorLike;
}

interface BarcodeScannerModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

const SUPPORTED_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'upc_a',
  'upc_e',
  'itf',
  'qr_code',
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [detectorSupported, setDetectorSupported] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setManualCode('');
      setCameraError('');
      return;
    }

    let cancelled = false;
    let frameTimer: number | null = null;
    let lastScanTime = 0;

    const focusTimer = window.setTimeout(() => {
      manualInputRef.current?.focus();
    }, 120);

    const DetectorClass = (
      window as unknown as {BarcodeDetector?: BarcodeDetectorCtor}
    ).BarcodeDetector;
    const hasNativeDetector = typeof DetectorClass === 'function';
    setDetectorSupported(hasNativeDetector);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera tidak tersedia di perangkat atau browser ini. Gunakan kolom input manual / scanner USB.'
      );
      return () => {
        window.clearTimeout(focusTimer);
      };
    }

    const startCamera = async () => {
      try {
        setCameraError('');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: {ideal: 'environment'},
            width: {ideal: 1280},
            height: {ideal: 720},
          },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
          setCameraReady(true);
        }

        const [track] = stream.getVideoTracks();
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
          };
          if (caps.torch) {
            setTorchSupported(true);
          }
        }

        if (!hasNativeDetector || !DetectorClass) {
          return;
        }

        let detector: BarcodeDetectorLike;
        try {
          detector = new DetectorClass({formats: SUPPORTED_BARCODE_FORMATS});
        } catch {
          detector = new DetectorClass();
        }

        const scanLoop = async () => {
          if (cancelled) return;
          const el = videoRef.current;
          if (el && el.readyState >= 2) {
            try {
              const codes = await detector.detect(el);
              const firstCode = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim();
              const now = Date.now();
              if (firstCode && now - lastScanTime > 1200) {
                lastScanTime = now;
                playBeep();
                stopCamera();
                onDetected(firstCode);
                onClose();
                return;
              }
            } catch {
              // Ignore single-frame detector glitches
            }
          }
          frameTimer = window.setTimeout(scanLoop, 180);
        };

        frameTimer = window.setTimeout(scanLoop, 250);
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? `Izin kamera belum aktif (${err.message}). Gunakan input kode manual atau scanner USB/Bluetooth.`
              : 'Kamera gagal diakses. Gunakan input kode manual atau scanner USB/Bluetooth.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
      if (frameTimer !== null) window.clearTimeout(frameTimer);
      stopCamera();
    };
  }, [isOpen, onDetected, onClose]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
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
    stopCamera();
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
              stopCamera();
              onClose();
            }}
            className="whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Tutup
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            {cameraReady && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-56 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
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

          {!detectorSupported && !cameraError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              Browser ini tidak memiliki API deteksi barcode kamera bawaan (disarankan Chrome Android/Desktop). Anda tetap dapat memindai dengan scanner USB/Bluetooth atau ketik kode di bawah.
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Format: EAN-13, EAN-8, Code-128, UPC, QR
            </span>
            {torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                className="whitespace-nowrap shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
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
                className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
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
