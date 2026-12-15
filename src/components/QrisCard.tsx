import {Check, CheckCircle2, Copy, QrCode} from 'lucide-react';
import {useEffect, useState} from 'react';
import {renderQrDataUrl} from '../lib/qris';
import {formatRupiah, formatShortDate} from '../lib/storeData';
import type {QrisPaymentInfo} from '../types/store';

interface QrisCardProps {
  qris: QrisPaymentInfo;
  orderNumber: string;
  onConfirmPayment?: () => Promise<void>;
  confirming?: boolean;
  confirmLabel?: string;
}

export function QrisCard({
  qris,
  orderNumber,
  onConfirmPayment,
  confirming = false,
  confirmLabel = 'Simulasi / Konfirmasi Sudah Bayar QRIS',
}: QrisCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedPayload, setCopiedPayload] = useState(false);

  useEffect(() => {
    let active = true;
    renderQrDataUrl(qris.payload)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qris.payload]);

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(qris.payload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      setCopiedPayload(false);
    }
  };

  const isPaid = qris.gatewayStatus === 'PAID';

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
            <span>QRIS (Simulasi Uji) · {qris.merchantName}</span>
          </p>
          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
            NMID: {qris.nmid} · Ref: {qris.reference}
          </p>
        </div>

        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
            isPaid
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-[#14532D] dark:text-emerald-300'
              : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
          }`}
        >
          {isPaid ? 'LUNAS (Simulasi)' : 'Menunggu Scan'}
        </span>
      </div>

      <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
        <strong>Simulasi Uji QRIS:</strong> Belum terhubung gateway bank/switching otomatis. Setelah bayar di QRIS toko, kasir memverifikasi mutasi masuk secara manual.
      </div>

      {isPaid ? (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3 flex items-center gap-2.5 text-xs text-[#14532D] dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Pembayaran QRIS (Simulasi) {formatRupiah(qris.amount)} tercatat lunas ({orderNumber})
            </p>
            {qris.paidAt && (
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                Terverifikasi pada {formatShortDate(qris.paidAt)}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
          <div className="p-2.5 bg-white border border-zinc-200 dark:border-zinc-700 rounded-lg shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Kode QRIS ${orderNumber}`}
                className="w-40 h-40 object-contain"
              />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center bg-zinc-50 text-xs text-zinc-400">
                Memuat QR...
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-2 text-xs text-zinc-600 dark:text-zinc-300 w-full">
            <div>
              <p className="text-zinc-500 dark:text-zinc-400">Nominal Pembayaran Otomatis</p>
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-price">
                {formatRupiah(qris.amount)}
              </p>
            </div>
            <p className="leading-relaxed">
              Scan menggunakan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking. Nominal otomatis terisi sesuai tagihan.
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-price">
              Berlaku s/d {formatShortDate(qris.expiresAt)}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyPayload}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                {copiedPayload ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" />
                    <span>Kode QRIS Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin String QRIS</span>
                  </>
                )}
              </button>

              {onConfirmPayment && (
                <button
                  type="button"
                  disabled={confirming}
                  onClick={onConfirmPayment}
                  className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-[11px] font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 disabled:opacity-60 cursor-pointer"
                >
                  {confirming ? 'Memverifikasi...' : confirmLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
