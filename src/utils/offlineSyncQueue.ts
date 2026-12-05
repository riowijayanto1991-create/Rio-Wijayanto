export type OfflineQueuedReportType = 'patrol' | 'occurrence' | 'strike' | 'vehicle';

export interface OfflineQueuedReport {
  id: string;
  type: OfflineQueuedReportType;
  report: Record<string, any>;
  queuedAt: string;
  status: 'pending_offline' | 'syncing' | 'error';
  attempts: number;
  lastError?: string;
}

export const OFFLINE_QUEUE_EVENT = 'whu-offline-queue-changed';

export const getUserDraftStorageKey = (
  uid: string | undefined | null,
  formType: OfflineQueuedReportType
): string => {
  const safeUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `whu_draft_${formType}_auto_${safeUid}`;
};

export const getOfflineQueueStorageKey = (uid: string | undefined | null): string => {
  const safeUid = (uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `whu_sync_queue_${safeUid}`;
};

const emitQueueChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
};

export const readOfflineSyncQueue = (uid?: string | null): OfflineQueuedReport[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getOfflineQueueStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeOfflineSyncQueue = (uid: string | undefined | null, items: OfflineQueuedReport[]): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getOfflineQueueStorageKey(uid), JSON.stringify(items));
    emitQueueChanged();
  } catch {
    // Ignore storage quota errors gracefully
  }
};

export const enqueueOfflineReport = (
  uid: string | undefined | null,
  type: OfflineQueuedReportType,
  report: Record<string, any>
): OfflineQueuedReport => {
  const existing = readOfflineSyncQueue(uid);
  const nowIso = new Date().toISOString();
  const entry: OfflineQueuedReport = {
    id: String(report.id || `${type}-${Date.now()}`),
    type,
    report: {
      ...report,
      syncStatus: 'pending_offline',
    },
    queuedAt: nowIso,
    status: 'pending_offline',
    attempts: 0,
  };
  const filtered = existing.filter((item) => !(item.type === type && item.id === entry.id));
  filtered.push(entry);
  writeOfflineSyncQueue(uid, filtered);
  return entry;
};

export const removeOfflineQueuedReport = (
  uid: string | undefined | null,
  type: OfflineQueuedReportType,
  id: string
): void => {
  const existing = readOfflineSyncQueue(uid);
  const next = existing.filter((item) => !(item.type === type && item.id === id));
  writeOfflineSyncQueue(uid, next);
};

export const getPendingQueuedReportIds = (uid?: string | null): Set<string> => {
  const items = readOfflineSyncQueue(uid);
  return new Set(items.map((item) => item.id));
};

export const isLikelyOfflineOrNetworkError = (error: unknown): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const errObj = error as { code?: string; message?: string; name?: string } | null;
  const code = String(errObj?.code || '').toLowerCase();
  const message = String(errObj?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    message.includes('failed to fetch') ||
    message.includes('network') ||
    message.includes('offline') ||
    message.includes('unavailable') ||
    message.includes('timeout') ||
    message.includes('tidak ada koneksi')
  );
};

export const flushOfflineSyncQueue = async (
  uid: string | undefined | null,
  senders: {
    patrol: (report: any) => Promise<void>;
    occurrence: (report: any) => Promise<void>;
    strike: (report: any) => Promise<void>;
    vehicle: (report: any) => Promise<void>;
  }
): Promise<{
  syncedCount: number;
  failedCount: number;
  syncedItems: OfflineQueuedReport[];
  remaining: OfflineQueuedReport[];
}> => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const current = readOfflineSyncQueue(uid);
    return { syncedCount: 0, failedCount: 0, syncedItems: [], remaining: current };
  }

  const queue = readOfflineSyncQueue(uid);
  if (queue.length === 0) {
    return { syncedCount: 0, failedCount: 0, syncedItems: [], remaining: [] };
  }

  let syncedCount = 0;
  let failedCount = 0;
  const syncedItems: OfflineQueuedReport[] = [];
  const remaining: OfflineQueuedReport[] = [];

  for (const item of queue) {
    const sender = senders[item.type];
    if (!sender) {
      remaining.push(item);
      continue;
    }

    try {
      const cleanReport = { ...item.report };
      delete cleanReport.syncStatus;
      await sender(cleanReport);
      syncedCount += 1;
      syncedItems.push(item);
    } catch (err: any) {
      failedCount += 1;
      remaining.push({
        ...item,
        status: 'error',
        attempts: (item.attempts || 0) + 1,
        lastError: err?.message || 'Gagal sinkronisasi ke server',
      });
    }
  }

  writeOfflineSyncQueue(uid, remaining);
  return { syncedCount, failedCount, syncedItems, remaining };
};

export const subscribeOfflineQueueUpdates = (listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const onEvent = () => listener();
  window.addEventListener(OFFLINE_QUEUE_EVENT, onEvent);
  window.addEventListener('storage', onEvent);
  return () => {
    window.removeEventListener(OFFLINE_QUEUE_EVENT, onEvent);
    window.removeEventListener('storage', onEvent);
  };
};
