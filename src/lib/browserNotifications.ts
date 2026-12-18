import {buildOrderTrackingUrl} from './qrisHelpers';
import type {Order, OrderStatus} from '../types/store';

export type BrowserNotificationPermissionState = NotificationPermission | 'unsupported';

export interface WatchedOrderEntry {
  orderNumber: string;
  phoneLast4: string;
  lastStatus: OrderStatus;
  deliveryMethod?: Order['deliveryMethod'];
  updatedAt: string;
}

const WATCHED_ORDERS_KEY = 'tdj_watched_orders_v1';
const NOTIFIED_STATUS_KEY = 'tdj_notified_order_statuses_v1';

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermissionState {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    return window.Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermissionState> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    const result = await window.Notification.requestPermission();
    return result;
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function isNotifiableOrderStatus(
  status: OrderStatus
): status is 'DIANTAR' | 'SELESAI' {
  return status === 'DIANTAR' || status === 'SELESAI';
}

export function getWatchedOrders(): WatchedOrderEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is WatchedOrderEntry =>
        Boolean(item && typeof item.orderNumber === 'string' && typeof item.lastStatus === 'string')
    );
  } catch {
    return [];
  }
}

export function upsertWatchedOrder(entry: WatchedOrderEntry): WatchedOrderEntry[] {
  if (typeof window === 'undefined') return [];
  const normalizedCode = entry.orderNumber.trim().toUpperCase();
  if (!normalizedCode) return getWatchedOrders();

  const existing = getWatchedOrders().filter(
    (item) => item.orderNumber.toUpperCase() !== normalizedCode
  );
  const next: WatchedOrderEntry[] = [
    {
      ...entry,
      orderNumber: normalizedCode,
      phoneLast4: entry.phoneLast4.replace(/\D/g, '').slice(-4),
    },
    ...existing,
  ].slice(0, 10);

  try {
    window.localStorage.setItem(WATCHED_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function replaceWatchedOrderCode(
  oldOrderNumber: string,
  newEntry: WatchedOrderEntry
): WatchedOrderEntry[] {
  if (typeof window === 'undefined') return [];
  const oldCode = oldOrderNumber.trim().toUpperCase();
  const newCode = newEntry.orderNumber.trim().toUpperCase();
  if (!newCode) return getWatchedOrders();

  const oldMatched = getWatchedOrders().find(
    (item) => item.orderNumber.toUpperCase() === oldCode
  );
  const filtered = getWatchedOrders().filter(
    (item) =>
      item.orderNumber.toUpperCase() !== oldCode &&
      item.orderNumber.toUpperCase() !== newCode
  );
  const next: WatchedOrderEntry[] = [
    {
      ...newEntry,
      orderNumber: newCode,
      phoneLast4: (newEntry.phoneLast4 || oldMatched?.phoneLast4 || '')
        .replace(/\D/g, '')
        .slice(-4),
      deliveryMethod: newEntry.deliveryMethod ?? oldMatched?.deliveryMethod,
    },
    ...filtered,
  ].slice(0, 10);

  try {
    window.localStorage.setItem(WATCHED_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function readNotifiedKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NOTIFIED_STATUS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function hasNotifiedOrderStatus(orderNumber: string, status: OrderStatus): boolean {
  const key = `${orderNumber.trim().toUpperCase()}:${status}`;
  return readNotifiedKeys().includes(key);
}

export function markNotifiedOrderStatus(orderNumber: string, status: OrderStatus): void {
  if (typeof window === 'undefined') return;
  const key = `${orderNumber.trim().toUpperCase()}:${status}`;
  const current = readNotifiedKeys().filter((k) => k !== key);
  const next = [key, ...current].slice(0, 60);
  try {
    window.localStorage.setItem(NOTIFIED_STATUS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function buildOrderNotificationContent(params: {
  orderNumber: string;
  status: 'DIANTAR' | 'SELESAI';
  deliveryMethod?: Order['deliveryMethod'];
  courierName?: string;
  storeName?: string;
}): {title: string; body: string} {
  const storeLabel = params.storeName?.trim() || 'Toko Dimas Jaya';
  if (params.status === 'DIANTAR') {
    if (params.deliveryMethod === 'pickup') {
      return {
        title: `Pesanan ${params.orderNumber} Siap Diambil`,
        body: `Pesanan Anda di ${storeLabel} sudah selesai disiapkan dan siap diambil di toko.`,
      };
    }
    return {
      title: `Pesanan ${params.orderNumber} Sedang Diantar`,
      body: `${
        params.courierName?.trim() ? `Kurir ${params.courierName.trim()}` : 'Kurir toko'
      } sedang mengantar pesanan Anda dari ${storeLabel}.`,
    };
  }

  return {
    title: `Pesanan ${params.orderNumber} Selesai`,
    body: `Pesanan Anda dari ${storeLabel} telah selesai diserahkan. Terima kasih telah berbelanja!`,
  };
}

export function showOrderStatusPushNotification(params: {
  orderNumber: string;
  status: 'DIANTAR' | 'SELESAI';
  deliveryMethod?: Order['deliveryMethod'];
  courierName?: string;
  storeName?: string;
  storeUrl?: string;
  onClick?: () => void;
}): {shown: boolean; title: string; body: string} {
  const {title, body} = buildOrderNotificationContent(params);
  if (getBrowserNotificationPermission() !== 'granted') {
    return {shown: false, title, body};
  }

  try {
    const trackUrl = buildOrderTrackingUrl(params.storeUrl, params.orderNumber);
    const notification = new window.Notification(title, {
      body,
      tag: `tdj-order-${params.orderNumber.toUpperCase()}-${params.status}`,
      data: {orderNumber: params.orderNumber, status: params.status, url: trackUrl},
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restrictions
      }
      notification.close();
      params.onClick?.();
    };
    return {shown: true, title, body};
  } catch {
    return {shown: false, title, body};
  }
}

export function sendTestOrderNotification(storeName?: string): boolean {
  if (getBrowserNotificationPermission() !== 'granted') return false;
  try {
    const notification = new window.Notification(
      `Notifikasi ${storeName?.trim() || 'Toko Dimas Jaya'} Aktif`,
      {
        body: 'Anda akan mendapat pemberitahuan otomatis saat status pesanan berubah menjadi Diantar atau Selesai.',
        tag: 'tdj-order-notification-test',
      }
    );
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
