import type {Order, PaymentMethod, PaymentStatus, QrisPaymentInfo} from '../types/store';

type DeliveryMethod = Order['deliveryMethod'];

function formatTlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildDynamicQrisPayload(params: {
  merchantName: string;
  nmid: string;
  amount: number;
  reference: string;
}): string {
  const cleanMerchant = (params.merchantName || 'TOKO DIMAS JAYA')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .slice(0, 25);
  const cleanNmid = (params.nmid || 'ID1020260000188')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 19);
  const cleanRef = params.reference.replace(/[^A-Z0-9-]/gi, '').slice(0, 20);
  const amountStr = String(Math.max(100, Math.round(params.amount)));

  const merchantInfo =
    formatTlv('00', 'ID.CO.QRIS.WWW') +
    formatTlv('01', cleanNmid) +
    formatTlv('02', 'UMI');

  const bodyWithoutCrc =
    formatTlv('00', '01') +
    formatTlv('01', '12') + // 12 = Dynamic QRIS
    formatTlv('51', merchantInfo) +
    formatTlv('52', '5411') + // Grocery / Sembako
    formatTlv('53', '360') + // IDR
    formatTlv('54', amountStr) +
    formatTlv('58', 'ID') +
    formatTlv('59', cleanMerchant) +
    formatTlv('60', 'LAMPUNG TENGAH') +
    formatTlv('61', '34167') +
    formatTlv('62', formatTlv('05', cleanRef)) +
    '6304';

  return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
}

export function buildOrderQrisInfo(params: {
  orderNumber: string;
  amount: number;
  merchantName?: string;
  nmid?: string;
  gatewayStatus?: 'PENDING' | 'PAID';
  nowIso?: string;
}): QrisPaymentInfo {
  const now = params.nowIso ? new Date(params.nowIso) : new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const merchantName = (params.merchantName || 'TOKO DIMAS JAYA').trim();
  const nmid = (params.nmid || 'ID1020260000188').trim();
  const reference = `QR-${params.orderNumber}-${now.getTime().toString().slice(-4)}`;

  return {
    reference,
    nmid,
    merchantName,
    payload: buildDynamicQrisPayload({
      merchantName,
      nmid,
      amount: params.amount,
      reference,
    }),
    amount: Math.max(100, Math.round(params.amount)),
    expiresAt,
    paidAt: params.gatewayStatus === 'PAID' ? now.toISOString() : undefined,
    gatewayStatus: params.gatewayStatus || 'PENDING',
    isSimulation: true,
  };
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('620')) return `0${digits.slice(3)}`;
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

export function normalizeWhatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function formatDeliveryMethodLabel(method?: DeliveryMethod): string {
  if (method === 'pickup') return 'Ambil di Toko';
  if (method === 'instore') return 'Belanja di Toko';
  return 'Antar';
}

export function buildOrderTrackingUrl(
  storeUrl: string | undefined,
  orderNumber: string
): string {
  const rawBase =
    (storeUrl || '').trim() ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (!/^https?:\/\//i.test(rawBase)) return '';
  const cleanBase = rawBase.replace(/\/+$/, '');
  const code = (orderNumber || '').trim();
  return code ? `${cleanBase}/?lacak=${encodeURIComponent(code)}` : cleanBase;
}

function formatRupiahPlain(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

export function buildCartWhatsappMessage(params: {
  storeName: string;
  customerName?: string;
  phone?: string;
  deliveryMethod: 'cod' | 'pickup';
  addressNote?: string;
  storeAddress?: string;
  paymentChoice: 'PAY_ON_DELIVERY' | 'QRIS' | 'TRANSFER' | 'EWALLET';
  items: {
    productName: string;
    variantLabel: string;
    quantity: number;
    lineTotal: number;
  }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  notes?: string;
}): string {
  const methodLabel = formatDeliveryMethodLabel(params.deliveryMethod);
  const locationLabel = params.deliveryMethod === 'pickup' ? 'Lokasi Toko' : 'Alamat Antar';
  const locationValue =
    params.deliveryMethod === 'pickup'
      ? params.storeAddress?.trim() || 'Toko Dimas Jaya (Gang Makam, Gunung Batin Udik)'
      : params.addressNote?.trim() || 'Sekitar Gang Makam, Gunung Batin Udik';
  const paymentLabel =
    params.paymentChoice === 'QRIS'
      ? 'QRIS (Simulasi Uji)'
      : params.paymentChoice === 'TRANSFER'
        ? 'Transfer Bank'
        : params.paymentChoice === 'EWALLET'
          ? 'E-Wallet (DANA / GoPay / OVO)'
          : params.deliveryMethod === 'pickup'
            ? 'Tunai di Toko'
            : 'Bayar di Tempat (COD)';

  const lines: string[] = [
    `Halo *${params.storeName}*, saya ingin memesan:`,
    '',
  ];

  if (params.customerName?.trim()) {
    lines.push(`*Nama Pemesan:* ${params.customerName.trim()}`);
  }
  if (params.phone?.trim()) {
    lines.push(`*No. HP/WA:* ${params.phone.trim()}`);
  }
  lines.push(`*Metode Pengiriman:* ${methodLabel}`);
  lines.push(`*${locationLabel}:* ${locationValue}`);
  lines.push(`*Metode Pembayaran:* ${paymentLabel}`);
  lines.push('');
  lines.push('*Daftar Belanja:*');
  for (const item of params.items) {
    lines.push(
      `- ${item.productName} (${item.variantLabel}) x${item.quantity} = ${formatRupiahPlain(
        item.lineTotal
      )}`
    );
  }
  lines.push('');
  lines.push(`Subtotal: ${formatRupiahPlain(params.subtotal)}`);
  lines.push(
    `Ongkos Kirim: ${params.deliveryFee === 0 ? 'Gratis' : formatRupiahPlain(params.deliveryFee)}`
  );
  lines.push(`*Total Estimasi:* *${formatRupiahPlain(params.total)}*`);
  if (params.notes?.trim()) {
    lines.push(`*Catatan:* ${params.notes.trim()}`);
  }

  return lines.join('\n');
}

export function buildOrderConfirmationWhatsappMessage(params: {
  storeName: string;
  orderNumber: string;
  customerName: string;
  deliveryMethod: 'cod' | 'pickup';
  addressNote?: string;
  storeAddress?: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  items: {
    productName: string;
    variantLabel: string;
    unitPrice: number;
    quantity: number;
  }[];
  deliveryFee: number;
  total: number;
  notes?: string;
  storeUrl?: string;
}): string {
  const methodLabel = formatDeliveryMethodLabel(params.deliveryMethod);
  const locationLabel =
    params.deliveryMethod === 'pickup' ? 'Lokasi Pengambilan' : 'Alamat Pengantaran';
  const locationValue =
    params.deliveryMethod === 'pickup'
      ? params.addressNote?.trim() ||
        params.storeAddress?.trim() ||
        'Toko Dimas Jaya (Gang Makam)'
      : params.addressNote?.trim() || 'Sekitar Gang Makam';
  const paymentLabel =
    params.paymentMethod === 'QRIS'
      ? params.paymentStatus === 'LUNAS'
        ? 'QRIS (Lunas - Simulasi)'
        : 'QRIS (Simulasi Uji)'
      : params.paymentMethod === 'TRANSFER'
        ? params.paymentStatus === 'LUNAS'
          ? 'Transfer Bank (Lunas)'
          : 'Transfer Bank'
        : params.paymentMethod === 'EWALLET'
          ? params.paymentStatus === 'LUNAS'
            ? 'E-Wallet (Lunas)'
            : 'E-Wallet'
          : params.deliveryMethod === 'pickup'
            ? 'Tunai di Toko'
            : 'Bayar di Tempat (COD)';
  const trackUrl = buildOrderTrackingUrl(params.storeUrl, params.orderNumber);

  const lines: string[] = [
    `Halo *${params.storeName}*, saya *${params.customerName}* konfirmasi pesanan *#${params.orderNumber}*:`,
    '',
    `*Metode Pengiriman:* ${methodLabel}`,
    `*${locationLabel}:* ${locationValue}`,
    `*Pembayaran:* ${paymentLabel}`,
    '',
    '*Rincian Belanja:*',
    ...params.items.map(
      (i) =>
        `- ${i.productName} (${i.variantLabel}) x${i.quantity} = ${formatRupiahPlain(
          i.unitPrice * i.quantity
        )}`
    ),
    '',
    `Ongkos Kirim: ${params.deliveryFee === 0 ? 'Gratis' : formatRupiahPlain(params.deliveryFee)}`,
    `*Total Bayar:* *${formatRupiahPlain(params.total)}*`,
  ];

  if (params.notes?.trim()) {
    lines.push(`*Catatan:* ${params.notes.trim()}`);
  }
  if (trackUrl) {
    lines.push(`Lacak Status Pesanan: ${trackUrl}`);
  }

  return lines.join('\n');
}

export function buildCourierWhatsappMessage(params: {
  customerName: string;
  orderNumber: string;
  courierName: string;
  etaMinutes?: number;
  addressNote: string;
  total: number;
  paymentStatus?: string;
  paymentMethod?: string;
  deliveryMethod?: DeliveryMethod;
  trigger?: 'DISIAPKAN' | 'DIANTAR' | 'SELESAI' | 'QRIS_LUNAS' | 'POS_STRUK';
  storeUrl?: string;
  storeName?: string;
  discountAmount?: number;
  cashPaid?: number;
  changeDue?: number;
  items?: {
    productName: string;
    variantLabel: string;
    unitPrice: number;
    quantity: number;
    isWeighedItem?: boolean;
    weightDisplay?: string;
    pricePerKg?: number;
    rawSubtotalBeforeRounding?: number;
  }[];
}): string {
  const totalStr = formatRupiahPlain(params.total);
  const trackUrl = buildOrderTrackingUrl(params.storeUrl, params.orderNumber);
  const methodLabel = formatDeliveryMethodLabel(params.deliveryMethod);
  const isPickup = params.deliveryMethod === 'pickup';
  const shopName = params.storeName?.trim() || 'Toko Dimas Jaya';

  if (params.trigger === 'POS_STRUK') {
    const payStatusSuffix = params.paymentStatus === 'LUNAS' ? 'Lunas' : 'Menunggu';
    const payLabel =
      params.paymentStatus === 'KASBON'
        ? 'Kasbon / Tempo'
        : params.paymentMethod === 'QRIS'
          ? `QRIS (${payStatusSuffix})`
          : params.paymentMethod === 'TRANSFER'
            ? `Transfer Bank (${payStatusSuffix})`
            : params.paymentMethod === 'EWALLET'
              ? `E-Wallet (${payStatusSuffix})`
              : `Tunai (${params.paymentStatus === 'LUNAS' ? 'Lunas' : 'Selesai'})`;
    const lines: string[] = [
      `Halo ${params.customerName},`,
      `Berikut struk digital belanja Anda di *${shopName}*:`,
      `*No. Struk:* ${params.orderNumber}`,
      `*Pembayaran:* ${payLabel}`,
      '',
    ];
    if (params.items && params.items.length > 0) {
      lines.push('*Rincian Barang:*');
      for (const item of params.items) {
        if (item.isWeighedItem) {
          const wText = item.weightDisplay || item.variantLabel;
          const rateText = item.pricePerKg ? ` @ ${formatRupiahPlain(item.pricePerKg)}/kg` : '';
          const roundNote =
            item.rawSubtotalBeforeRounding !== undefined &&
            item.rawSubtotalBeforeRounding !== item.unitPrice * item.quantity
              ? ` (sebelum pembulatan ${formatRupiahPlain(item.rawSubtotalBeforeRounding)})`
              : '';
          lines.push(
            `- ${item.productName}  ${wText}${rateText} = ${formatRupiahPlain(
              item.unitPrice * item.quantity
            )}${roundNote}`
          );
        } else {
          lines.push(
            `- ${item.productName} (${item.variantLabel}) x${item.quantity} = ${formatRupiahPlain(
              item.unitPrice * item.quantity
            )}`
          );
        }
      }
      lines.push('');
    }
    if (params.discountAmount && params.discountAmount > 0) {
      lines.push(`Diskon: -${formatRupiahPlain(params.discountAmount)}`);
    }
    lines.push(`*Total Bayar:* *${totalStr}*`);
    if (
      params.paymentMethod === 'TUNAI' &&
      typeof params.cashPaid === 'number' &&
      params.cashPaid > 0
    ) {
      const computedChange = Math.max(
        0,
        typeof params.changeDue === 'number'
          ? params.changeDue
          : params.cashPaid - params.total
      );
      lines.push(`Tunai: ${formatRupiahPlain(params.cashPaid)}`);
      lines.push(`Kembalian: ${formatRupiahPlain(computedChange)}`);
    }
    lines.push('Terima kasih telah berbelanja!');
    if (trackUrl) {
      lines.push(`Detail pesanan: ${trackUrl}`);
    }
    return lines.join('\n');
  }

  if (params.trigger === 'QRIS_LUNAS') {
    return [
      `Halo ${params.customerName},`,
      `Pembayaran QRIS untuk pesanan *${params.orderNumber}* sebesar *${totalStr}* di *${shopName}* telah *LUNAS* terverifikasi.`,
      `Metode Pengiriman: *${methodLabel}*`,
      isPickup
        ? `Pesanan Anda segera kami siapkan untuk diambil di toko.`
        : `Pesanan Anda segera kami siapkan untuk pengantaran.`,
      ...(trackUrl ? [`Cek status pesanan di web: ${trackUrl}`] : []),
    ].join('\n');
  }
  if (params.trigger === 'SELESAI') {
    return [
      `Halo ${params.customerName},`,
      `Pesanan *${params.orderNumber}* (${methodLabel}) dari *${shopName}* telah selesai diserahkan.`,
      `Terima kasih telah berbelanja! Jika ada kendala barang, gunakan menu Akun Saya / Lacak Pesanan untuk pengajuan retur.`,
      ...(trackUrl ? [`Link pesanan: ${trackUrl}`] : []),
    ].join('\n');
  }

  if (isPickup) {
    const payText =
      params.paymentStatus === 'LUNAS'
        ? `Status pembayaran: LUNAS (${params.paymentMethod || 'Non-Tunai'}).`
        : params.paymentMethod === 'TRANSFER' || params.paymentMethod === 'EWALLET'
          ? `Menunggu konfirmasi ${params.paymentMethod === 'TRANSFER' ? 'Transfer Bank' : 'E-Wallet'}: ${totalStr}.`
          : `Pembayaran tunai di kasir toko: ${totalStr}.`;
    return [
      `Halo ${params.customerName},`,
      `Pesanan *${params.orderNumber}* dari *${shopName}* sedang *DISIAPKAN* untuk diambil di toko.`,
      `Metode Pengiriman: *${methodLabel}*`,
      `Lokasi Pengambilan: ${params.addressNote || 'Toko Dimas Jaya, Gang Makam'}`,
      payText,
      ...(trackUrl ? [`Cek status pesanan di web:\n${trackUrl}`] : []),
    ].join('\n');
  }

  const etaText =
    params.etaMinutes && params.etaMinutes > 0
      ? `Estimasi tiba ±${params.etaMinutes} menit.`
      : 'Sedang dalam perjalanan menuju rumah Anda.';
  const payText =
    params.paymentStatus === 'LUNAS'
      ? `Status pembayaran: LUNAS (${params.paymentMethod || 'Non-Tunai'}).`
      : params.paymentMethod === 'TRANSFER' || params.paymentMethod === 'EWALLET'
        ? `Menunggu konfirmasi ${params.paymentMethod === 'TRANSFER' ? 'Transfer Bank' : 'E-Wallet'}: ${totalStr}.`
        : `Tagihan COD saat terima: ${totalStr}.`;

  return [
    `Halo ${params.customerName},`,
    `Pesanan *${params.orderNumber}* dari *${shopName}* sedang *DIANTAR* oleh kurir *${params.courierName}*.`,
    `Metode Pengiriman: *${methodLabel}*`,
    `Tujuan: ${params.addressNote}`,
    etaText,
    payText,
    trackUrl
      ? `Pantau posisi kurir & status pesanan di web:\n${trackUrl}`
      : `Pantau posisi kurir di peta lewat menu Lacak Pesanan.`,
  ].join('\n');
}

export function buildCourierWhatsappLink(params: {
  phone: string;
  customerName: string;
  orderNumber: string;
  courierName: string;
  etaMinutes?: number;
  addressNote: string;
  total: number;
  paymentStatus?: string;
  paymentMethod?: string;
  deliveryMethod?: DeliveryMethod;
  trigger?: 'DISIAPKAN' | 'DIANTAR' | 'SELESAI' | 'QRIS_LUNAS' | 'POS_STRUK';
  storeUrl?: string;
  storeName?: string;
  discountAmount?: number;
  cashPaid?: number;
  changeDue?: number;
  items?: {
    productName: string;
    variantLabel: string;
    unitPrice: number;
    quantity: number;
    isWeighedItem?: boolean;
    weightDisplay?: string;
    pricePerKg?: number;
    rawSubtotalBeforeRounding?: number;
  }[];
}): {waLink: string; message: string} {
  const waNum = normalizeWhatsappNumber(params.phone);
  const message = buildCourierWhatsappMessage(params);
  if (!waNum) return {waLink: '', message};
  return {
    waLink: `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`,
    message,
  };
}
