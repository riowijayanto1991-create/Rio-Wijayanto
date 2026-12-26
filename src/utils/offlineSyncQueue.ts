export type OfflineQueuedReportType = 'patrol' | 'occurrence' | 'strike' | 'vehicle' | 'daily';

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

export const extractFirestoreErrorText = (error: unknown): string => {
  if (!error) return '';
  const errObj = error as { code?: string; message?: string; name?: string } | null;
  const rawMessage = error instanceof Error ? error.message : String(errObj?.message || error || '');
  const code = String(errObj?.code || '');
  // handleFirestoreError wraps error details in JSON string `{ error, operationType, path }`
  let innerError = '';
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed && typeof parsed.error === 'string') {
        innerError = parsed.error;
      }
    } catch {
      // ignore non-JSON message
    }
  }
  return `${code} ${rawMessage} ${innerError}`.trim();
};

export const isLikelyOfflineOrNetworkError = (error: unknown): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  const combined = extractFirestoreErrorText(error).toLowerCase();
  if (
    combined.includes('permission-denied') ||
    combined.includes('insufficient permissions') ||
    combined.includes('invalid-argument') ||
    combined.includes('payload_too_large') ||
    combined.includes('exceeds the maximum') ||
    combined.includes('document exceeds')
  ) {
    return false;
  }
  const errObj = error as { code?: string } | null;
  const code = String(errObj?.code || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    combined.includes('unavailable') ||
    combined.includes('deadline-exceeded') ||
    combined.includes('failed to fetch') ||
    combined.includes('network') ||
    combined.includes('client is offline') ||
    combined.includes('offline') ||
    combined.includes('timeout') ||
    combined.includes('tidak ada koneksi')
  );
};

export const mergeWithOfflineQueue = <
  T extends { id: string; createdAt?: string; updatedAt?: string }
>(
  serverItems: T[],
  uid: string | undefined | null,
  type: OfflineQueuedReportType
): T[] => {
  const queued = readOfflineSyncQueue(uid).filter((item) => item.type === type);
  if (queued.length === 0) return serverItems;

  const byId = new Map<string, T>();
  for (const srv of serverItems) {
    if (srv && srv.id) {
      byId.set(srv.id, srv);
    }
  }

  for (const qItem of queued) {
    const queuedDoc = {
      ...(qItem.report as T),
      syncStatus: 'pending_offline',
    };
    const existing = byId.get(qItem.id);
    if (!existing) {
      byId.set(qItem.id, queuedDoc);
      continue;
    }
    const qTime = Date.parse(queuedDoc.updatedAt || qItem.queuedAt || queuedDoc.createdAt || '') || 0;
    const sTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
    if (qTime >= sTime) {
      byId.set(qItem.id, queuedDoc);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ta = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const tb = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    return tb - ta;
  });
};

export const flushOfflineSyncQueue = async (
  uid: string | undefined | null,
  senders: {
    patrol: (report: any) => Promise<void>;
    occurrence: (report: any) => Promise<void>;
    strike: (report: any) => Promise<void>;
    vehicle: (report: any) => Promise<void>;
    daily?: (report: any) => Promise<void>;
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
