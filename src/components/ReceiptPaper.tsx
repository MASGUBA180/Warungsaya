import {
  buildOrderVerificationCode,
  computePkpTaxBreakdown,
  formatReceiptDateTime,
  formatReceiptTaxLabel,
  formatRupiah,
  maskPhoneCode,
} from '../lib/storeData';
import type {
  DeliveryZone,
  PaymentMethod,
  PaymentStatus,
  QrisPaymentInfo,
  StoreSettings,
} from '../types/store';

export interface ReceiptOrderItemLike {
  productName: string;
  variantId?: string;
  variantLabel: string;
  unitPrice: number;
  quantity: number;
  isWeighedItem?: boolean;
  weightDisplay?: string;
  pricePerKg?: number;
  rawSubtotalBeforeRounding?: number;
}

export interface ReceiptOrderLike {
  orderNumber: string;
  source?: 'ONLINE' | 'POS';
  customerName: string;
  phone?: string;
  deliveryMethod: 'cod' | 'pickup' | 'instore';
  deliveryZone?: DeliveryZone;
  addressNote?: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  qris?: QrisPaymentInfo;
  discountAmount?: number;
  items: ReceiptOrderItemLike[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  cashPaid?: number;
  changeDue?: number;
  handledBy?: string;
  createdAt?: string;
}

interface ReceiptPaperProps {
  order: ReceiptOrderLike;
  settings?: StoreSettings;
  qrDataUrl?: string;
}

export function buildReceiptPlainText(
  order: ReceiptOrderLike,
  settings?: StoreSettings
): string {
  const storeName = (settings?.name || 'Toko Dimas Jaya').toUpperCase();
  const address =
    settings?.fullAddress || 'Gang Makam, Gunung Batin Udik, Kec. Terusan Nunyai, Lampung Tengah';
  const terminal = order.source === 'POS' ? 'POS-01' : 'ONLINE-WEB';
  const dateText = formatReceiptDateTime(order.createdAt);
  const memberCode = maskPhoneCode(order.phone);
  const payLabel =
    order.paymentMethod === 'QRIS'
      ? `QRIS (${order.paymentStatus === 'LUNAS' ? 'Lunas - Simulasi' : 'Menunggu'})`
      : order.paymentMethod || (order.deliveryMethod === 'pickup' ? 'TUNAI DI TOKO' : 'COD');

  const lines: string[] = [];
  if (settings?.npwp?.trim()) {
    lines.push(`NPWP: ${settings.npwp.trim()}`);
  }
  lines.push(storeName);
  lines.push(address);
  lines.push('--------------------------------');
  lines.push(`No. Struk : ${order.orderNumber}`);
  lines.push(`Terminal  : ${terminal}`);
  lines.push(`Kasir     : ${order.handledBy || 'Kasir Toko'}`);
  lines.push(`Pelanggan : ${order.customerName || 'Pelanggan Toko'}`);
  if (memberCode) {
    lines.push(`MemberCode: ${memberCode}`);
  }
  lines.push('------------ Sales -------------');
  for (const item of order.items) {
    const lineTotal = item.unitPrice * item.quantity;
    if (item.isWeighedItem) {
      const wLabel = item.weightDisplay || item.variantLabel;
      lines.push(`${item.productName} (${wLabel})`);
      if (item.pricePerKg) {
        lines.push(`  @ ${formatRupiah(item.pricePerKg)}/kg -> ${formatRupiah(lineTotal)}`);
      } else {
        lines.push(`  ${item.quantity}x -> ${formatRupiah(lineTotal)}`);
      }
    } else {
      lines.push(`${item.productName} (${item.variantLabel})`);
      lines.push(`  ${formatRupiah(item.unitPrice)} x${item.quantity} = ${formatRupiah(lineTotal)}`);
    }
  }
  lines.push('--------------------------------');
  lines.push(`Subtotal      : ${formatRupiah(order.subtotal)}`);
  if (order.deliveryFee > 0) {
    lines.push(`Ongkos Kirim  : ${formatRupiah(order.deliveryFee)}`);
  }
  if ((order.discountAmount || 0) > 0) {
    lines.push(`Total Diskon  : -${formatRupiah(order.discountAmount || 0)}`);
  }
  if (settings?.isPkp) {
    const {dpp, ppn} = computePkpTaxBreakdown(order.total);
    lines.push(`DPP (Excl)    : ${formatRupiah(dpp)}`);
    lines.push(`PPN 11%       : ${formatRupiah(ppn)}`);
  }
  lines.push(`TOTAL         : ${formatRupiah(order.total)}`);
  lines.push(`Pembayaran    : ${payLabel}`);
  if (order.paymentMethod === 'TUNAI' && order.cashPaid !== undefined && order.cashPaid > 0) {
    lines.push(`Tunai Rp      : ${formatRupiah(order.cashPaid)}`);
    lines.push(
      `Kembalian     : ${formatRupiah(
        Math.max(0, order.changeDue ?? order.cashPaid - order.total)
      )}`
    );
  }
  lines.push(`Tanggal       : ${dateText}`);
  lines.push('--------------------------------');
  lines.push(formatReceiptTaxLabel(settings?.isPkp));
  lines.push(`Verifikasi    : ${buildOrderVerificationCode(order)}`);
  if (settings?.whatsappNumber) {
    lines.push(`Customer Care : WA ${settings.whatsappNumber}`);
  }
  if (settings?.email) {
    lines.push(`Email         : ${settings.email}`);
  }
  lines.push('Terima kasih telah berbelanja!');
  return lines.join('\n');
}

export function ReceiptPaper({order, settings, qrDataUrl}: ReceiptPaperProps) {
  const storeName = (settings?.name || 'Toko Dimas Jaya').toUpperCase();
  const streetLine =
    settings?.streetAddress || 'Gang Makam, Kampung Gunung Batin Udik';
  const districtLine =
    settings?.district || 'Kec. Terusan Nunyai, Kab. Lampung Tengah';
  const terminalLabel = order.source === 'POS' ? 'POS-01 (KASIR)' : 'ONLINE-WEB';
  const maskedMember = maskPhoneCode(order.phone);
  const dateText = formatReceiptDateTime(order.createdAt);
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const pkpBreakdown = settings?.isPkp ? computePkpTaxBreakdown(order.total) : null;
  const paymentLabel =
    order.paymentMethod === 'QRIS'
      ? order.paymentStatus === 'LUNAS'
        ? 'QRIS (Lunas - Simulasi)'
        : 'QRIS (Simulasi)'
      : order.paymentMethod === 'TRANSFER'
        ? 'Transfer Bank'
        : order.paymentMethod === 'EWALLET'
          ? 'E-Wallet'
          : order.paymentMethod || (order.deliveryMethod === 'pickup' ? 'TUNAI DI TOKO' : 'COD');
  const verificationCode = buildOrderVerificationCode(order);

  return (
    <div className="relative mx-auto w-full max-w-[360px] bg-white text-zinc-900 border border-zinc-300 shadow-sm rounded-sm px-4 py-5 font-mono text-[11px] leading-[1.45] tabular-price print:max-w-none print:w-[74mm] print:border-0 print:shadow-none print:px-1.5 print:py-2 print:text-[10px]">
      {/* Store & NPWP Header */}
      <div className="space-y-0.5 text-left pb-2.5 border-b border-dashed border-zinc-400">
        {settings?.npwp?.trim() && (
          <p className="text-[10px] tracking-tight text-zinc-700">
            NPWP : {settings.npwp.trim()}
          </p>
        )}
        <p className="text-[13px] font-bold tracking-wide text-zinc-950">
          {storeName}
        </p>
        {settings?.tagline && (
          <p className="text-[10px] text-zinc-700">{settings.tagline}</p>
        )}
        <p className="text-[10px] text-zinc-700">{streetLine}</p>
        <p className="text-[10px] text-zinc-700">{districtLine}</p>
        <div className="pt-1 space-y-0.5 text-[10.5px]">
          <div className="flex justify-between gap-2">
            <span>Serial No.</span>
            <span className="font-semibold text-zinc-950">{order.orderNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>POS NO.</span>
            <span>{terminalLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Kasir</span>
            <span>{order.handledBy || (order.source === 'POS' ? 'Kasir Toko' : 'Admin Toko')}</span>
          </div>
        </div>
      </div>

      {/* Sales Divider */}
      <div className="flex items-center gap-2 py-1.5 text-[10.5px] font-semibold text-zinc-800">
        <span className="flex-1 border-t border-dashed border-zinc-400" />
        <span>Sales</span>
        <span className="flex-1 border-t border-dashed border-zinc-400" />
      </div>

      {/* Column Header */}
      <div className="grid grid-cols-12 gap-1 pb-1 border-b border-zinc-300 text-[10px] font-bold text-zinc-700">
        <span className="col-span-6">Barang / Kode</span>
        <span className="col-span-2 text-right">Harga</span>
        <span className="col-span-1 text-right">Qty</span>
        <span className="col-span-3 text-right">Jumlah</span>
      </div>

      {/* Line Items */}
      <div className="py-2 space-y-2 border-b border-dashed border-zinc-400">
        {order.items.map((item, idx) => {
          const lineTotal = item.unitPrice * item.quantity;
          return (
            <div key={`${item.productName}-${idx}`} className="space-y-0.5">
              <p className="font-medium text-zinc-950 leading-snug">
                {item.productName}{' '}
                <span className="text-zinc-600 font-normal">
                  ({item.weightDisplay || item.variantLabel})
                </span>
              </p>
              <div className="grid grid-cols-12 gap-1 text-[10.5px] text-zinc-800">
                <span className="col-span-5 text-[10px] text-zinc-500 truncate">
                  {item.variantId ? item.variantId.toUpperCase() : `#${idx + 1}`}
                </span>
                <span className="col-span-3 text-right">
                  {item.isWeighedItem && item.pricePerKg
                    ? `${Math.round(item.pricePerKg).toLocaleString('id-ID')}/kg`
                    : Math.round(item.unitPrice).toLocaleString('id-ID')}
                </span>
                <span className="col-span-1 text-right">{item.quantity}</span>
                <span className="col-span-3 text-right font-semibold text-zinc-950">
                  {Math.round(lineTotal).toLocaleString('id-ID')}
                </span>
              </div>
              {item.isWeighedItem &&
                item.rawSubtotalBeforeRounding !== undefined &&
                item.rawSubtotalBeforeRounding !== lineTotal && (
                  <p className="text-[10px] text-zinc-500">
                    Sebelum pembulatan {formatRupiah(item.rawSubtotalBeforeRounding)} →{' '}
                    {formatRupiah(lineTotal)}
                  </p>
                )}
            </div>
          );
        })}
      </div>

      {/* Tax, Discount, Shipping & Totals */}
      <div className="py-2.5 space-y-1 border-b border-dashed border-zinc-400 text-[11px]">
        <div className="flex justify-between gap-2">
          <span>Jumlah Item</span>
          <span>{totalQty}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Subtotal</span>
          <span>{formatRupiah(order.subtotal)}</span>
        </div>
        {order.deliveryFee > 0 && (
          <div className="flex justify-between gap-2">
            <span>
              Ongkos Kirim
              {order.deliveryZone === 'LUAR_GANG_MAKAM'
                ? ' (Luar Gang)'
                : order.deliveryZone === 'SEKITAR_GANG_MAKAM'
                  ? ' (Gang Makam)'
                  : ''}
            </span>
            <span>{formatRupiah(order.deliveryFee)}</span>
          </div>
        )}
        {(order.discountAmount || 0) > 0 && (
          <div className="flex justify-between gap-2 font-semibold text-zinc-900">
            <span>Total Diskon</span>
            <span>-{formatRupiah(order.discountAmount || 0)}</span>
          </div>
        )}
        {pkpBreakdown && (
          <>
            <div className="flex justify-between gap-2 text-zinc-700">
              <span>DPP (Dasar Pajak)</span>
              <span>{formatRupiah(pkpBreakdown.dpp)}</span>
            </div>
            <div className="flex justify-between gap-2 text-zinc-700">
              <span>PPN 11%</span>
              <span>{formatRupiah(pkpBreakdown.ppn)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between gap-2 pt-1 mt-1 border-t border-zinc-300 text-[13px] font-bold text-zinc-950">
          <span>TOTAL</span>
          <span>{formatRupiah(order.total)}</span>
        </div>
        <div className="flex justify-between gap-2 pt-1 text-[10.5px]">
          <span>Pelanggan</span>
          <span className="text-right font-medium">{order.customerName}</span>
        </div>
        {maskedMember && (
          <div className="flex justify-between gap-2 text-[10.5px]">
            <span>MemberCode</span>
            <span>{maskedMember}</span>
          </div>
        )}
      </div>

      {/* Payment, Cash & Timestamp */}
      <div className="py-2.5 space-y-1 border-b border-dashed border-zinc-400 text-[11px]">
        <div className="flex justify-between gap-2">
          <span>Pembayaran</span>
          <span className="font-semibold">{paymentLabel}</span>
        </div>
        {order.paymentMethod === 'TUNAI' &&
          order.cashPaid !== undefined &&
          order.cashPaid > 0 && (
            <>
              <div className="flex justify-between gap-2">
                <span>Tunai Rp</span>
                <span>{formatRupiah(order.cashPaid)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold">
                <span>Kembalian</span>
                <span>
                  {formatRupiah(Math.max(0, order.changeDue ?? order.cashPaid - order.total))}
                </span>
              </div>
            </>
          )}
        {order.paymentMethod === 'QRIS' && order.qris?.reference && (
          <div className="flex justify-between gap-2 text-[10px]">
            <span>Ref QRIS</span>
            <span className="truncate">{order.qris.reference}</span>
          </div>
        )}
        <div className="flex justify-between gap-2 text-[10.5px]">
          <span>Date</span>
          <span>{dateText}</span>
        </div>
      </div>

      {/* Footer Verification & Customer Care Hotline */}
      <div className="pt-3 flex flex-col items-center text-center gap-1.5 text-[10px] text-zinc-700">
        <p className="font-semibold text-zinc-900">
          {formatReceiptTaxLabel(settings?.isPkp)}
        </p>
        {qrDataUrl && (
          <img
            src={qrDataUrl}
            alt={`QR Verifikasi ${order.orderNumber}`}
            className="w-20 h-20 object-contain bg-white p-1 border border-zinc-300"
          />
        )}
        <p className="text-[10px] tracking-tight text-zinc-600">
          Verifikasi: {verificationCode}
        </p>

        {(settings?.whatsappNumber || settings?.email) && (
          <div className="w-full pt-2 mt-1 border-t border-dashed border-zinc-400 space-y-0.5">
            <p className="font-bold tracking-wider text-zinc-900">
              CUSTOMER CARE HOTLINE
            </p>
            {settings.email && <p>{settings.email}</p>}
            {settings.whatsappNumber && <p>WA: {settings.whatsappNumber}</p>}
          </div>
        )}

        <div className="w-full pt-2 mt-1 border-t border-dashed border-zinc-400 space-y-0.5">
          <p className="font-semibold text-zinc-900">
            Terima kasih telah berbelanja di {settings?.name || 'Toko Dimas Jaya'}!
          </p>
          <p className="text-[9.5px] text-zinc-500">
            Retur / komplain maksimal 1 hari dengan struk &amp; foto bukti.
          </p>
        </div>
      </div>
    </div>
  );
}
