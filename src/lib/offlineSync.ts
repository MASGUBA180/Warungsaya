import {useEffect, useState} from 'react';

export type OfflineAuthScope = 'public' | 'customer' | 'staff';

export interface OfflineQueuedMutation {
  id: string;
  url: string;
  method: string;
  bodyText: string;
  label: string;
  authScope: OfflineAuthScope;
  actorId?: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  tempOrderNumber?: string;
}

export interface OfflineSyncOutcome {
  syncedCount: number;
  failedCount: number;
  authBlockedCount: number;
  remainingCount: number;
  syncedLabels: string[];
  syncedOrders: {tempOrderNumber?: string; realOrderNumber: string; phoneLast4?: string}[];
  errorMessages: string[];
}

export interface OfflineConnectivitySnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  pendingItems: OfflineQueuedMutation[];
  lastSyncAt: string | null;
  lastOutcome: OfflineSyncOutcome | null;
}

const OFFLINE_QUEUE_KEY = 'tdj_offline_queue_v1';
const OFFLINE_CACHE_KEY = 'tdj_offline_read_cache_v1';
const MAX_CACHED_ENTRIES = 16;

let staffTokenProvider: () => string | null = () => null;
let customerTokenProvider: () => string | null = () => null;
let staffActorIdProvider: () => string | null = () => null;
let customerActorIdProvider: () => string | null = () => null;
let activeSyncPromise: Promise<OfflineSyncOutcome> | null = null;
let isSyncingFlag = false;
let lastSyncAtValue: string | null = null;
let lastOutcomeValue: OfflineSyncOutcome | null = null;

const listeners = new Set<() => void>();

export function registerOfflineTokenProviders(providers: {
  getStaffToken: () => string | null;
  getCustomerToken: () => string | null;
  getStaffActorId?: () => string | null;
  getCustomerActorId?: () => string | null;
}): void {
  staffTokenProvider = providers.getStaffToken;
  customerTokenProvider = providers.getCustomerToken;
  if (providers.getStaffActorId) staffActorIdProvider = providers.getStaffActorId;
  if (providers.getCustomerActorId) customerActorIdProvider = providers.getCustomerActorId;
}

export function getRegisteredOfflineActorId(scope: OfflineAuthScope): string | null {
  if (scope === 'staff') return staffActorIdProvider();
  if (scope === 'customer') return customerActorIdProvider();
  return null;
}

export function getBrowserIsOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function readOfflineQueue(): OfflineQueuedMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedMutation[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineQueuedMutation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
  notifyOfflineListeners();
}

export function enqueueOfflineMutation(
  entry: Omit<OfflineQueuedMutation, 'id' | 'createdAt' | 'attempts'>
): OfflineQueuedMutation {
  const queue = readOfflineQueue();
  const next: OfflineQueuedMutation = {
    ...entry,
    id: `oq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  queue.push(next);
  writeOfflineQueue(queue);
  return next;
}

export function removeOfflineQueuedMutation(id: string): void {
  const next = readOfflineQueue().filter((item) => item.id !== id);
  writeOfflineQueue(next);
}

export function clearOfflineQueue(): void {
  writeOfflineQueue([]);
}

export function cacheOfflineReadSnapshot(cacheKey: string, data: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    const parsed: Record<string, {savedAt: string; data: unknown}> = raw ? JSON.parse(raw) : {};
    parsed[cacheKey] = {
      savedAt: new Date().toISOString(),
      data,
    };
    const keys = Object.keys(parsed);
    if (keys.length > MAX_CACHED_ENTRIES) {
      keys
        .sort((a, b) => Date.parse(parsed[a]?.savedAt || '') - Date.parse(parsed[b]?.savedAt || ''))
        .slice(0, keys.length - MAX_CACHED_ENTRIES)
        .forEach((k) => {
          delete parsed[k];
        });
    }
    window.localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}

export function readOfflineReadSnapshot<T = unknown>(cacheKey: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, {savedAt: string; data: T}>;
    return parsed[cacheKey]?.data ?? null;
  } catch {
    return null;
  }
}

export function clearOfflineReadCachesByScope(prefix: 'staff:' | 'customer:'): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(OFFLINE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, {savedAt: string; data: unknown}>;
    let changed = false;
    for (const key of Object.keys(parsed)) {
      if (key.startsWith(prefix)) {
        delete parsed[key];
        changed = true;
      }
    }
    if (changed) {
      window.localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(parsed));
      notifyOfflineListeners();
    }
  } catch {
    // ignore storage errors
  }
}

export function notifyOfflineListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function getOfflineConnectivitySnapshot(): OfflineConnectivitySnapshot {
  const items = readOfflineQueue();
  return {
    isOnline: getBrowserIsOnline(),
    isSyncing: isSyncingFlag,
    pendingCount: items.length,
    pendingItems: items,
    lastSyncAt: lastSyncAtValue,
    lastOutcome: lastOutcomeValue,
  };
}

export async function syncOfflineQueueNow(): Promise<OfflineSyncOutcome> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async (): Promise<OfflineSyncOutcome> => {
    const initialQueue = readOfflineQueue();
    if (initialQueue.length === 0) {
      return {
        syncedCount: 0,
        failedCount: 0,
        authBlockedCount: 0,
        remainingCount: 0,
        syncedLabels: [],
        syncedOrders: [],
        errorMessages: [],
      };
    }

    if (!getBrowserIsOnline()) {
      return {
        syncedCount: 0,
        failedCount: 0,
        authBlockedCount: 0,
        remainingCount: initialQueue.length,
        syncedLabels: [],
        syncedOrders: [],
        errorMessages: ['Perangkat masih offline.'],
      };
    }

    isSyncingFlag = true;
    notifyOfflineListeners();

    const remaining: OfflineQueuedMutation[] = [];
    const syncedLabels: string[] = [];
    const syncedOrders: {tempOrderNumber?: string; realOrderNumber: string; phoneLast4?: string}[] =
      [];
    const errorMessages: string[] = [];
    let syncedCount = 0;
    let failedCount = 0;
    let authBlockedCount = 0;
    let networkDropped = false;

    for (let i = 0; i < initialQueue.length; i++) {
      const item = initialQueue[i];
      if (networkDropped) {
        remaining.push(item);
        continue;
      }

      const headers: Record<string, string> = {'Content-Type': 'application/json'};
      if (item.authScope === 'staff') {
        const token = staffTokenProvider();
        const activeActorId = staffActorIdProvider();
        if (!token) {
          authBlockedCount += 1;
          remaining.push({
            ...item,
            lastError: 'Menunggu login Portal Staf untuk menyinkronkan data.',
          });
          continue;
        }
        if (item.actorId && activeActorId && item.actorId !== activeActorId) {
          authBlockedCount += 1;
          remaining.push({
            ...item,
            lastError: 'Menunggu login akun staf pembuat antrean untuk mengirim data ini.',
          });
          continue;
        }
        headers.Authorization = `Bearer ${token}`;
      } else if (item.authScope === 'customer') {
        const token = customerTokenProvider();
        const activeActorId = customerActorIdProvider();
        if (!token) {
          authBlockedCount += 1;
          remaining.push({
            ...item,
            lastError: 'Menunggu login Akun Pelanggan untuk menyinkronkan data.',
          });
          continue;
        }
        if (item.actorId && activeActorId && item.actorId !== activeActorId) {
          authBlockedCount += 1;
          remaining.push({
            ...item,
            lastError: 'Menunggu login akun pelanggan pembuat antrean untuk mengirim data ini.',
          });
          continue;
        }
        headers.Authorization = `Bearer ${token}`;
      }

      try {
        const res = await fetch(item.url, {
          method: item.method,
          headers,
          body: item.method === 'GET' || item.method === 'HEAD' ? undefined : item.bodyText,
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          // Static hosting mode doesn't have Express API; discard queued server sync safely
          syncedCount += 1;
          continue;
        }
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          order?: {orderNumber?: string; phone?: string};
        };

        if (res.ok) {
          syncedCount += 1;
          syncedLabels.push(item.label);
          if (payload.order?.orderNumber) {
            syncedOrders.push({
              tempOrderNumber: item.tempOrderNumber,
              realOrderNumber: payload.order.orderNumber,
              phoneLast4: payload.order.phone ? payload.order.phone.replace(/\D/g, '').slice(-4) : undefined,
            });
          }
          continue;
        }

        if (res.status === 401 || res.status === 403) {
          authBlockedCount += 1;
          remaining.push({
            ...item,
            attempts: item.attempts + 1,
            lastError: payload.error || 'Sesi berakhir — silakan masuk kembali.',
          });
          continue;
        }

        if (res.status >= 500) {
          networkDropped = true;
          remaining.push({
            ...item,
            attempts: item.attempts + 1,
            lastError: payload.error || `Server sibuk (${res.status}), akan dicoba lagi.`,
          });
          continue;
        }

        // 4xx permanent validation conflict — drop from queue and report reason
        failedCount += 1;
        if (payload.error) {
          errorMessages.push(`${item.label}: ${payload.error}`);
        }
      } catch {
        networkDropped = true;
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: 'Koneksi terputus saat mengirim data.',
        });
      }
    }

    isSyncingFlag = false;
    lastSyncAtValue = new Date().toISOString();
    const outcome: OfflineSyncOutcome = {
      syncedCount,
      failedCount,
      authBlockedCount,
      remainingCount: remaining.length,
      syncedLabels,
      syncedOrders,
      errorMessages,
    };
    lastOutcomeValue = outcome;
    writeOfflineQueue(remaining);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tdj-offline-sync-complete', {detail: outcome}));
    }

    return outcome;
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}

export function useOfflineConnectivity(): OfflineConnectivitySnapshot {
  const [snapshot, setSnapshot] = useState<OfflineConnectivitySnapshot>(
    getOfflineConnectivitySnapshot
  );

  useEffect(() => {
    const syncState = () => {
      setSnapshot(getOfflineConnectivitySnapshot());
    };
    listeners.add(syncState);
    window.addEventListener('online', syncState);
    window.addEventListener('offline', syncState);
    window.addEventListener('storage', syncState);
    return () => {
      listeners.delete(syncState);
      window.removeEventListener('online', syncState);
      window.removeEventListener('offline', syncState);
      window.removeEventListener('storage', syncState);
    };
  }, []);

  return snapshot;
}
