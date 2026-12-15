import {Check, Copy, Printer, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {renderQrDataUrl} from '../lib/qris';
import {buildOrderVerificationCode} from '../lib/storeData';
import type {StoreSettings} from '../types/store';
import {buildReceiptPlainText, ReceiptPaper, type ReceiptOrderLike} from './ReceiptPaper';

interface CustomerReceiptModalProps {
  order: ReceiptOrderLike | null;
  settings?: StoreSettings;
  onClose: () => void;
}

export function CustomerReceiptModal({
  order,
  settings,
  onClose,
}: CustomerReceiptModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!order) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    const verificationCode = buildOrderVerificationCode(order);
    renderQrDataUrl(verificationCode)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [order, onClose]);

  if (!order) return null;

  const handleCopy = async () => {
    const text = buildReceiptPlainText(order, settings);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-receipt-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4 print:static print:inset-auto print:block print:p-0 print:bg-white print:backdrop-blur-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:w-[76mm] print:mx-auto print:border-0 print:rounded-none print:shadow-none print:bg-white print:text-black"
      >
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 print:hidden">
          <div>
            <h2
              id="customer-receipt-title"
              className="text-sm font-bold text-zinc-900 dark:text-zinc-100"
            >
              Struk Belanja · #{order.orderNumber}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Format struk ritel siap cetak atau simpan PDF
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="p-2 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto bg-zinc-100 dark:bg-zinc-950/90 print:overflow-visible print:bg-white print:p-0">
          <ReceiptPaper order={order} settings={settings} qrDataUrl={qrDataUrl} />
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-wrap items-center justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" aria-hidden="true" />
                <span>Teks Struk Disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Salin Teks Struk</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-[#14532D] dark:bg-emerald-700 text-white text-xs font-semibold hover:bg-[#166534] dark:hover:bg-emerald-600 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cetak / Simpan PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
