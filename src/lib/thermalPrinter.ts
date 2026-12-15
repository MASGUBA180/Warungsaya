import {
  buildOrderVerificationCode,
  computePkpTaxBreakdown,
  formatReceiptDateTime,
  formatReceiptTaxLabel,
  maskPhoneCode,
} from './storeData';
import type {Order, StoreSettings} from '../types/store';

export type ThermalPaperWidth = '58mm' | '80mm';

export interface ThermalPrinterStatus {
  supported: boolean;
  connected: boolean;
  deviceName: string;
}

interface BleGattCharacteristic {
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BleGattService {
  getCharacteristics: () => Promise<BleGattCharacteristic[]>;
}

interface BleGattServer {
  connected: boolean;
  connect: () => Promise<BleGattServer>;
  disconnect: () => void;
  getPrimaryService: (uuid: string | number) => Promise<BleGattService>;
  getPrimaryServices: () => Promise<BleGattService[]>;
}

interface BleDevice {
  name?: string;
  gatt?: BleGattServer;
  addEventListener: (type: 'gattserverdisconnected', listener: () => void) => void;
}

interface WebBluetoothNavigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      filters?: Array<{services?: Array<string | number>; namePrefix?: string}>;
      optionalServices?: Array<string | number>;
    }) => Promise<BleDevice>;
  };
}

const COMMON_THERMAL_SERVICE_UUIDS: Array<string | number> = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  0x18f0,
  0xff00,
  0xffe0,
];

let activeDevice: BleDevice | null = null;
let activeCharacteristic: BleGattCharacteristic | null = null;
const listeners = new Set<(status: ThermalPrinterStatus) => void>();

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & WebBluetoothNavigator;
  return Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

export function getThermalPrinterStatus(): ThermalPrinterStatus {
  const connected = Boolean(activeDevice?.gatt?.connected && activeCharacteristic);
  return {
    supported: isWebBluetoothSupported(),
    connected,
    deviceName: connected ? activeDevice?.name?.trim() || 'Printer Thermal BLE' : '',
  };
}

function notifyListeners(): void {
  const snapshot = getThermalPrinterStatus();
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function subscribeThermalPrinter(
  listener: (status: ThermalPrinterStatus) => void
): () => void {
  listeners.add(listener);
  listener(getThermalPrinterStatus());
  return () => {
    listeners.delete(listener);
  };
}

async function discoverWritableCharacteristic(
  server: BleGattServer
): Promise<BleGattCharacteristic> {
  // Try primary services first if permitted by browser
  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      const chars = await service.getCharacteristics();
      const match = chars.find(
        (c) => c.properties.writeWithoutResponse || c.properties.write
      );
      if (match) return match;
    }
  } catch {
    // Fallback to querying known printer UUIDs directly
  }

  for (const uuid of COMMON_THERMAL_SERVICE_UUIDS) {
    try {
      const service = await server.getPrimaryService(uuid);
      const chars = await service.getCharacteristics();
      const match = chars.find(
        (c) => c.properties.writeWithoutResponse || c.properties.write
      );
      if (match) return match;
    } catch {
      // Continue trying next UUID
    }
  }

  throw new Error(
    'Karakteristik tulis printer thermal BLE tidak ditemukan. Pastikan printer mendukung Bluetooth Low Energy (BLE).'
  );
}

export function formatThermalPrinterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('user cancelled') || lower.includes('canceled') || lower.includes('notfounderror')) {
    return 'Pemilihan printer Bluetooth dibatalkan atau perangkat belum dipasangkan.';
  }
  if (lower.includes('securityerror')) {
    return 'Akses Bluetooth diblokir browser. Pastikan halaman dibuka lewat HTTPS atau localhost.';
  }
  if (lower.includes('notsupportederror') || lower.includes('bluetooth')) {
    return 'Perangkat atau browser ini belum mendukung koneksi Bluetooth Web (gunakan Chrome/Edge).';
  }
  if (lower.includes('networkerror') || lower.includes('gatt') || lower.includes('disconnected')) {
    return 'Koneksi Bluetooth ke printer terputus. Pastikan printer menyala, baterai cukup, dan dekat perangkat.';
  }
  if (lower.includes('timeout')) {
    return 'Waktu koneksi ke printer thermal habis. Nyalakan ulang printer lalu coba hubungkan kembali.';
  }
  return raw || 'Terjadi kendala saat menghubungkan atau mencetak ke printer thermal Bluetooth.';
}

export async function connectThermalPrinter(): Promise<ThermalPrinterStatus> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome atau Microsoft Edge di perangkat dengan Bluetooth aktif.'
    );
  }

  try {
    const nav = navigator as Navigator & WebBluetoothNavigator;
    const device = await nav.bluetooth!.requestDevice({
      acceptAllDevices: true,
      optionalServices: COMMON_THERMAL_SERVICE_UUIDS,
    });

    if (!device.gatt) {
      throw new Error('Perangkat Bluetooth tidak menyediakan layanan GATT BLE.');
    }

    const server = await device.gatt.connect();
    const characteristic = await discoverWritableCharacteristic(server);

    activeDevice = device;
    activeCharacteristic = characteristic;
    device.addEventListener('gattserverdisconnected', () => {
      if (activeDevice === device) {
        activeCharacteristic = null;
        notifyListeners();
      }
    });

    const status = getThermalPrinterStatus();
    notifyListeners();
    return status;
  } catch (err) {
    throw new Error(formatThermalPrinterError(err));
  }
}

export function disconnectThermalPrinter(): void {
  try {
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  }
  activeDevice = null;
  activeCharacteristic = null;
  notifyListeners();
}

function sanitizeAscii(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatRp(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

function padLine(left: string, right: string, width: number): string {
  const cleanLeft = sanitizeAscii(left);
  const cleanRight = sanitizeAscii(right);
  if (cleanLeft.length + cleanRight.length + 1 <= width) {
    const spaces = width - cleanLeft.length - cleanRight.length;
    return `${cleanLeft}${' '.repeat(spaces)}${cleanRight}`;
  }
  const maxLeft = Math.max(4, width - cleanRight.length - 1);
  return `${cleanLeft.slice(0, maxLeft)} ${cleanRight}`;
}

function wrapText(text: string, width: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.slice(0, width);
    } else if (current.length + 1 + word.length <= width) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function encodeAscii(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out.push(code >= 0x20 && code <= 0x7e ? code : 0x20);
  }
  return out;
}

export function buildEscPosReceiptBytes(
  order: Order,
  settings: StoreSettings,
  paperWidth: ThermalPaperWidth = '58mm',
  cashDetails?: {cashPaid?: number; changeDue?: number}
): Uint8Array {
  const cols = paperWidth === '80mm' ? 48 : 32;
  const divider = '-'.repeat(cols);
  const bytes: number[] = [];

  const pushCmd = (...cmd: number[]) => bytes.push(...cmd);
  const pushLine = (line: string) => {
    bytes.push(...encodeAscii(line), 0x0a);
  };

  // ESC @ (Initialize printer)
  pushCmd(0x1b, 0x40);

  // Header centered & emphasized
  pushCmd(0x1b, 0x61, 0x01); // Center
  if (settings.npwp?.trim()) {
    pushLine(sanitizeAscii(`NPWP: ${settings.npwp.trim()}`));
  }
  pushCmd(0x1b, 0x45, 0x01); // Bold ON
  pushCmd(0x1d, 0x21, 0x01); // Double height
  pushLine(sanitizeAscii(settings.name || 'TOKO DIMAS JAYA').toUpperCase());
  pushCmd(0x1d, 0x21, 0x00); // Normal size
  pushCmd(0x1b, 0x45, 0x00); // Bold OFF

  for (const addrLine of wrapText(
    settings.streetAddress || settings.fullAddress || 'Gang Makam, Gunung Batin Udik',
    cols
  )) {
    pushLine(addrLine);
  }
  if (settings.district) {
    for (const dLine of wrapText(settings.district, cols)) {
      pushLine(dLine);
    }
  }

  // Left align body
  pushCmd(0x1b, 0x61, 0x00);
  pushLine(divider);

  const dateText = formatReceiptDateTime(order.createdAt);
  const terminalLabel = order.source === 'POS' ? 'POS-01' : 'ONLINE-WEB';

  pushLine(padLine('No. Struk', order.orderNumber, cols));
  pushLine(padLine('Terminal', terminalLabel, cols));
  pushLine(padLine('Kasir', order.handledBy || 'Kasir Toko', cols));
  pushLine(padLine('Pelanggan', order.customerName || 'Pelanggan Toko', cols));
  const maskedMember = maskPhoneCode(order.phone);
  if (maskedMember) {
    pushLine(padLine('Member', maskedMember, cols));
  }

  const salesLabel = ' Sales ';
  const sideDash = Math.max(2, Math.floor((cols - salesLabel.length) / 2));
  const salesHeader = `${'-'.repeat(sideDash)}${salesLabel}${'-'.repeat(
    Math.max(2, cols - sideDash - salesLabel.length)
  )}`;
  pushLine(salesHeader);

  // Line items
  for (const item of order.items) {
    if (item.isWeighedItem) {
      const wText = item.weightDisplay || item.variantLabel;
      for (const nameLine of wrapText(`${item.productName} ${wText}`, cols)) {
        pushLine(nameLine);
      }
      const leftRate = item.pricePerKg
        ? `  @ ${formatRp(item.pricePerKg)}/kg`
        : `  ${item.quantity} item`;
      pushLine(padLine(leftRate, formatRp(item.unitPrice * item.quantity), cols));
      if (
        item.rawSubtotalBeforeRounding !== undefined &&
        item.rawSubtotalBeforeRounding !== item.unitPrice * item.quantity
      ) {
        pushLine(
          padLine(
            `  Sblm bulat ${formatRp(item.rawSubtotalBeforeRounding)}`,
            `Jadi ${formatRp(item.unitPrice * item.quantity)}`,
            cols
          )
        );
      }
      continue;
    }

    for (const nameLine of wrapText(
      `${item.productName} (${item.variantLabel})`,
      cols
    )) {
      pushLine(nameLine);
    }
    pushLine(
      padLine(
        `  ${formatRp(item.unitPrice)} x${item.quantity}`,
        formatRp(item.unitPrice * item.quantity),
        cols
      )
    );
  }

  pushLine(divider);
  pushLine(padLine('Subtotal', formatRp(order.subtotal), cols));
  if (order.deliveryFee > 0) {
    pushLine(padLine('Ongkos Kirim', formatRp(order.deliveryFee), cols));
  }
  if (order.discountAmount && order.discountAmount > 0) {
    pushLine(padLine('Total Diskon', `-${formatRp(order.discountAmount)}`, cols));
  }
  if (settings.isPkp) {
    const {dpp, ppn} = computePkpTaxBreakdown(order.total);
    pushLine(padLine('DPP (Non-PPN)', formatRp(dpp), cols));
    pushLine(padLine('PPN 11%', formatRp(ppn), cols));
  }

  pushCmd(0x1b, 0x45, 0x01); // Bold ON
  pushLine(padLine('TOTAL', formatRp(order.total), cols));
  pushCmd(0x1b, 0x45, 0x00); // Bold OFF

  const paymentLabel =
    order.paymentMethod === 'QRIS' ? 'QRIS (Simulasi)' : order.paymentMethod;
  pushLine(padLine('Pembayaran', paymentLabel, cols));
  const resolvedCashPaid = cashDetails?.cashPaid ?? order.cashPaid;
  const resolvedChangeDue = cashDetails?.changeDue ?? order.changeDue;
  if (
    order.paymentMethod === 'TUNAI' &&
    resolvedCashPaid !== undefined &&
    resolvedCashPaid > 0
  ) {
    pushLine(padLine('Tunai Rp', formatRp(resolvedCashPaid), cols));
    pushLine(
      padLine(
        'Kembalian',
        formatRp(Math.max(0, resolvedChangeDue ?? resolvedCashPaid - order.total)),
        cols
      )
    );
  }
  if (order.paymentMethod === 'QRIS' && order.qris?.reference) {
    pushLine(padLine('Ref QRIS', order.qris.reference, cols));
    pushLine(
      padLine(
        'Status QRIS',
        order.paymentStatus === 'LUNAS' ? 'LUNAS (Simulasi)' : 'MENUNGGU',
        cols
      )
    );
  }
  pushLine(padLine('Tanggal', dateText, cols));

  const verificationCode = buildOrderVerificationCode(order);
  const taxLabel = formatReceiptTaxLabel(settings.isPkp);

  pushLine(divider);
  pushCmd(0x1b, 0x61, 0x01); // Center
  pushLine(sanitizeAscii(taxLabel));
  pushLine(sanitizeAscii(`Verifikasi: ${verificationCode}`));
  if (settings.whatsappNumber || settings.email) {
    pushLine(divider);
    pushLine('LAYANAN PELANGGAN');
    if (settings.whatsappNumber) {
      pushLine(sanitizeAscii(`WA: ${settings.whatsappNumber}`));
    }
    if (settings.email) {
      pushLine(sanitizeAscii(settings.email));
    }
  }
  pushLine(divider);
  pushLine('Terima kasih telah berbelanja');
  pushLine('Barang yang sudah dibeli dicek');
  pushLine('kembali di kasir.');
  pushCmd(0x1b, 0x61, 0x00);

  // Feed 3 lines and partial paper cut (GS V 66 0)
  pushCmd(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
}

async function writeBleBytesInChunks(
  characteristic: BleGattCharacteristic,
  payload: Uint8Array
): Promise<void> {
  const chunkSize = 100;
  for (let offset = 0; offset < payload.length; offset += chunkSize) {
    const chunk = payload.slice(offset, offset + chunkSize);
    if (
      characteristic.properties.writeWithoutResponse &&
      characteristic.writeValueWithoutResponse
    ) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else if (characteristic.writeValueWithResponse) {
      await characteristic.writeValueWithResponse(chunk);
    } else if (characteristic.writeValue) {
      await characteristic.writeValue(chunk);
    } else {
      throw new Error('Karakteristik printer tidak mendukung operasi tulis BLE.');
    }
    // Small pacing delay so thermal printer buffer does not overflow
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export async function printOrderThermalReceipt(
  order: Order,
  settings: StoreSettings,
  paperWidth: ThermalPaperWidth = '58mm',
  cashDetails?: {cashPaid?: number; changeDue?: number}
): Promise<void> {
  try {
    if (!activeDevice?.gatt?.connected || !activeCharacteristic) {
      await connectThermalPrinter();
    }
    if (!activeCharacteristic) {
      throw new Error('Printer thermal belum terhubung.');
    }
    const bytes = buildEscPosReceiptBytes(order, settings, paperWidth, cashDetails);
    await writeBleBytesInChunks(activeCharacteristic, bytes);
  } catch (err) {
    throw new Error(formatThermalPrinterError(err));
  }
}
