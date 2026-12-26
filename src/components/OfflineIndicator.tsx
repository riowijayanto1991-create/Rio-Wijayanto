import React, { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuth } from '../context/AuthContext';
import {
  readOfflineSyncQueue,
  subscribeOfflineQueueUpdates
} from '../utils/offlineSyncQueue';
import { WifiOff, CloudUpload, CheckCircle2, RefreshCw } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { user } = useAuth();
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [justSynced, setJustSynced] = useState<boolean>(false);
  const prevPendingRef = useRef<number>(0);

  useEffect(() => {
    const refresh = () => {
      const nextCount = user?.id ? readOfflineSyncQueue(user.id).length : 0;
      if (prevPendingRef.current > 0 && nextCount === 0 && isOnline) {
        setJustSynced(true);
        setTimeout(() => setJustSynced(false), 4500);
      }
      prevPendingRef.current = nextCount;
      setPendingCount(nextCount);
    };

    refresh();
    return subscribeOfflineQueueUpdates(refresh);
  }, [user?.id, isOnline]);

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="no-print fixed bottom-20 lg:bottom-4 left-3 right-3 sm:right-auto sm:max-w-md z-50 flex items-center gap-2.5 rounded-xl bg-amber-600/95 backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-white shadow-xl border border-amber-400/40"
      >
        <WifiOff className="w-4 h-4 text-white shrink-0" />
        <div className="leading-snug">
          <span className="font-bold block">Tidak Ada Sinyal (Mode Offline)</span>
          <span className="text-[11px] text-amber-50">
            {pendingCount > 0
              ? `${pendingCount} laporan tersimpan di perangkat — otomatis terkirim saat sinyal kembali.`
              : 'Draft & laporan tersimpan otomatis di perangkat dan akan sinkron saat online.'}
          </span>
        </div>
      </div>
    );
  }

  if (pendingCount > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="no-print fixed bottom-20 lg:bottom-4 left-3 right-3 sm:right-auto sm:max-w-md z-50 flex items-center justify-between gap-3 rounded-xl bg-sky-900/95 backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-white shadow-xl border border-sky-500/40"
      >
        <div className="flex items-center gap-2.5">
          <CloudUpload className="w-4 h-4 text-sky-300 shrink-0 animate-bounce" />
          <div>
            <span className="font-bold block">Tersimpan di perangkat ({pendingCount})</span>
            <span className="text-[11px] text-sky-200">Menunggu sinkronisasi ke cloud...</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('whu-force-offline-sync'))}
          className="px-3 py-2 min-h-[44px] bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Kirim</span>
        </button>
      </div>
    );
  }

  if (justSynced) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="no-print fixed bottom-20 lg:bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-50 flex items-center gap-2 rounded-xl bg-emerald-700/95 backdrop-blur-md px-3.5 py-2.5 text-xs font-semibold text-white shadow-xl border border-emerald-400/40"
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
        <span>Terkirim — seluruh laporan offline berhasil disinkronkan ke cloud.</span>
      </div>
    );
  }

  return null;
};
