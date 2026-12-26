import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudSun,
  RefreshCw,
  Settings,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Plane,
  Wind,
  History,
  Activity,
  BarChart3,
  Calendar,
  ClipboardList,
  X
} from 'lucide-react';
import {
  NotificationLog,
  OccurrenceReport,
  PatrolReport,
  WildlifeStrikeReport
} from '../../types';
import {
  WbwhiWeatherConfig,
  WbwhiWeatherSummaryResponse,
  WeatherDataSourceStatus,
  WeatherForecastRecord,
  WeatherIngestionLog,
  WeatherObservationRecord,
  WildlifeEventRecord,
  WildlifeIntegrationSummary
} from '../../types/wbwhi';
import {
  fetchWbwhiForecasts,
  fetchWbwhiObservationHistory,
  fetchWbwhiSourcesAndLogs,
  fetchWbwhiWeatherSummary,
  fetchWbwhiWildlifeEvents,
  fetchWbwhiWildlifeSummary,
  syncWbwhiWildlifeEvents,
  triggerManualWbwhiRefresh,
  updateWbwhiWeatherConfig
} from '../../services/wbwhiService';
import { useAuth } from '../../context/AuthContext';
import { formatWibDateTime, HistoryTimePreset } from '../../utils/wbwhiChartUtils';
import { normalizeAllWildlifeReports } from '../../utils/wbwhiWildlifeNormalizer';
import { CurrentWeatherPanel } from './CurrentWeatherPanel';
import { MetarTafPanel } from './MetarTafPanel';
import { WeatherForecastPanel } from './WeatherForecastPanel';
import { WindMonitoringPanel } from './WindMonitoringPanel';
import { WeatherHistoryPanel } from './WeatherHistoryPanel';
import { CorrelationStrikePanel } from './CorrelationStrikePanel';
import { WeatherAnalyticsPanel } from './WeatherAnalyticsPanel';
import { OperationalShiftBriefingModal } from './OperationalShiftBriefingModal';

export type WbwhiSection =
  | 'current'
  | 'metar-taf'
  | 'forecast'
  | 'wind'
  | 'history'
  | 'correlation'
  | 'analytics';

interface WeatherIntelligenceHubProps {
  activeSection: WbwhiSection;
  onSelectSection: (section: WbwhiSection) => void;
  patrols?: PatrolReport[];
  occurrences?: OccurrenceReport[];
  strikes?: WildlifeStrikeReport[];
  wildlifeCounts: {
    patrols: number;
    occurrences: number;
    strikes: number;
  };
  onRecordBroadcastLog?: (log: NotificationLog) => void;
}

const SUBMENU_ITEMS: Array<{
  id: WbwhiSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'current', label: 'Current Weather', icon: CloudSun },
  { id: 'metar-taf', label: 'METAR / TAF Monitoring', icon: Plane },
  { id: 'forecast', label: 'Weather Forecast', icon: Calendar },
  { id: 'wind', label: 'Wind Monitoring', icon: Wind },
  { id: 'history', label: 'Weather History', icon: History },
  { id: 'correlation', label: 'Weather & Wildlife Correlation', icon: Activity },
  { id: 'analytics', label: 'Weather Analytics', icon: BarChart3 }
];

export const WeatherIntelligenceHub: React.FC<WeatherIntelligenceHubProps> = ({
  activeSection,
  onSelectSection,
  patrols = [],
  occurrences = [],
  strikes = [],
  wildlifeCounts,
  onRecordBroadcastLog
}) => {
  const { hasPerm, user } = useAuth();
  const canEditWeatherConfig =
    user?.role === 'SuperAdmin' ||
    user?.role === 'AirportAdmin' ||
    hasPerm('Users.Manage') ||
    hasPerm('RiskRules.Edit');

  const [summary, setSummary] = useState<WbwhiWeatherSummaryResponse | null>(null);
  const [observations, setObservations] = useState<WeatherObservationRecord[]>([]);
  const [forecasts, setForecasts] = useState<WeatherForecastRecord[]>([]);
  const [sources, setSources] = useState<WeatherDataSourceStatus[]>([]);
  const [logs, setLogs] = useState<WeatherIngestionLog[]>([]);

  // Phase 4 — Wildlife Database Integration state
  const [wildlifeEvents, setWildlifeEvents] = useState<WildlifeEventRecord[]>([]);
  const [wildlifeSummary, setWildlifeSummary] = useState<WildlifeIntegrationSummary | null>(null);
  const [syncingWildlife, setSyncingWildlife] = useState<boolean>(false);
  const [wildlifeSyncError, setWildlifeSyncError] = useState<string | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [analyticsRefreshKey, setAnalyticsRefreshKey] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Admin config & Shift Briefing modal state
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(false);
  const [isShiftBriefingOpen, setIsShiftBriefingOpen] = useState<boolean>(false);
  const [cfgInterval, setCfgInterval] = useState<number>(10);
  const [cfgBmkgAdm4, setCfgBmkgAdm4] = useState<string>('36.71.04.1003');
  const [cfgBmkgLabel, setCfgBmkgLabel] = useState<string>('');
  const [cfgStaleMin, setCfgStaleMin] = useState<number>(45);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  const hydrateConfigForm = (cfg: WbwhiWeatherConfig) => {
    setCfgInterval(cfg.refreshIntervalMinutes);
    setCfgBmkgAdm4(cfg.bmkgAdm4Code);
    setCfgBmkgLabel(cfg.bmkgLocationLabel);
    setCfgStaleMin(cfg.staleThresholdMinutes);
  };

  const normalizedLocalEvents = useMemo(
    () =>
      normalizeAllWildlifeReports({
        patrols,
        occurrences,
        strikes,
        includeDrafts: false
      }),
    [patrols, occurrences, strikes]
  );

  const wildlifeDatasetSignature = useMemo(() => {
    return normalizedLocalEvents
      .map((e) => `${e.id}:${e.count}:${e.eventTimestampUtc}`)
      .join('|');
  }, [normalizedLocalEvents]);

  const handleSyncWildlifeDataset = useCallback(
    async (silent: boolean = false) => {
      try {
        setSyncingWildlife(true);
        setWildlifeSyncError(null);
        const res = await syncWbwhiWildlifeEvents(normalizedLocalEvents);
        setWildlifeEvents(res.events);
        setWildlifeSummary(res.summary);
        lastSyncedSignatureRef.current = wildlifeDatasetSignature;
        setAnalyticsRefreshKey((k) => k + 1);
        if (!silent) {
          setActionBanner(
            `Dataset satwa tersinkronisasi (${res.accepted} event): ${res.summary.matchedActualCount} tertaut METAR, ${res.summary.matchedModelCount} model Open-Meteo.`
          );
          setTimeout(() => setActionBanner(null), 5000);
        }
      } catch (err: any) {
        setWildlifeSyncError(err?.message || 'Gagal menyinkronkan dataset satwa & observasi cuaca.');
      } finally {
        setSyncingWildlife(false);
      }
    },
    [normalizedLocalEvents, wildlifeDatasetSignature]
  );

  const loadAllWeatherData = useCallback(async (historyDays: number = 7) => {
    try {
      setErrorMsg(null);
      const [sumRes, obsRes, fcRes, srcRes, wlEvRes, wlSumRes] = await Promise.all([
        fetchWbwhiWeatherSummary(),
        fetchWbwhiObservationHistory({ days: historyDays, limit: 1500 }),
        fetchWbwhiForecasts({ activeOnly: false }),
        fetchWbwhiSourcesAndLogs(30),
        fetchWbwhiWildlifeEvents({ limit: 500 }).catch(() => null),
        fetchWbwhiWildlifeSummary().catch(() => null)
      ]);

      setSummary(sumRes);
      setObservations(obsRes.observations);
      setForecasts(fcRes.forecasts);
      setSources(srcRes.sources);
      setLogs(srcRes.logs);
      if (wlEvRes) setWildlifeEvents(wlEvRes.events);
      if (wlSumRes) setWildlifeSummary(wlSumRes.summary);
      hydrateConfigForm(sumRes.config);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat data Weather Intelligence WIII.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllWeatherData(7);
    const timer = setInterval(() => {
      loadAllWeatherData(7);
    }, 120_000);
    return () => clearInterval(timer);
  }, [loadAllWeatherData]);

  // Automatically synchronize wildlife dataset when real WOR/WHR/WSR reports load or change
  useEffect(() => {
    if (loading) return;
    if (wildlifeDatasetSignature !== lastSyncedSignatureRef.current) {
      handleSyncWildlifeDataset(true);
    }
  }, [loading, wildlifeDatasetSignature, handleSyncWildlifeDataset]);

  const handleManualRefresh = async () => {
    try {
      setRefreshing(true);
      setErrorMsg(null);
      const res = await triggerManualWbwhiRefresh();
      setSummary(res.summary);
      setSources(res.summary.sources);
      const [obsRes, fcRes, srcRes, wlEvRes, wlSumRes] = await Promise.all([
        fetchWbwhiObservationHistory({ days: 7, limit: 1500 }),
        fetchWbwhiForecasts({ activeOnly: false }),
        fetchWbwhiSourcesAndLogs(30),
        fetchWbwhiWildlifeEvents({ limit: 500 }).catch(() => null),
        fetchWbwhiWildlifeSummary().catch(() => null)
      ]);
      setObservations(obsRes.observations);
      setForecasts(fcRes.forecasts);
      setLogs(srcRes.logs);
      if (wlEvRes) setWildlifeEvents(wlEvRes.events);
      if (wlSumRes) setWildlifeSummary(wlSumRes.summary);
      setAnalyticsRefreshKey((k) => k + 1);
      setActionBanner(
        `Pembaruan selesai (${res.status}): ${res.insertedCount} rekaman baru ditambahkan (${res.dedupedCount} duplikat dilewati).`
      );
      setTimeout(() => setActionBanner(null), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal melakukan refresh manual cuaca.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleExtendedHistory = async (
    preset: HistoryTimePreset,
    startDate?: string,
    endDate?: string
  ) => {
    try {
      setLoading(true);
      const queryParams =
        preset === '24h'
          ? { hours: 24, limit: 1000 }
          : preset === '7d'
          ? { days: 7, limit: 1500 }
          : preset === '30d'
          ? { days: 30, limit: 2500 }
          : {
              startUtc: startDate ? new Date(`${startDate}T00:00:00+07:00`).toISOString() : undefined,
              endUtc: endDate ? new Date(`${endDate}T23:59:59+07:00`).toISOString() : undefined,
              limit: 2500
            };
      const obsRes = await fetchWbwhiObservationHistory(queryParams);
      setObservations(obsRes.observations);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat riwayat cuaca untuk rentang waktu ini.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingConfig(true);
      const res = await updateWbwhiWeatherConfig({
        refreshIntervalMinutes: cfgInterval,
        bmkgAdm4Code: cfgBmkgAdm4.trim(),
        bmkgLocationLabel: cfgBmkgLabel.trim(),
        staleThresholdMinutes: cfgStaleMin
      });
      hydrateConfigForm(res.config);
      setIsConfigOpen(false);
      setActionBanner(res.message || 'Konfigurasi Weather Intelligence diperbarui.');
      setTimeout(() => setActionBanner(null), 5000);
      await loadAllWeatherData(7);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan konfigurasi cuaca.');
    } finally {
      setSavingConfig(false);
    }
  };

  const metarHistory = observations
    .filter((o) => o.source === 'METAR_WIII')
    .sort((a, b) => new Date(b.observationTimestampUtc).getTime() - new Date(a.observationTimestampUtc).getTime());

  const tafPeriods = forecasts.filter((f) => f.forecastHorizon === 'TAF_PERIOD');

  return (
    <div className="space-y-5">
      {/* Top Operational Control Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                Weather-Based Wildlife Hazard Intelligence (WBWHI)
              </span>
              <span aria-hidden="true">·</span>
              <span>Bandara Soekarno-Hatta (CGK / WIII)</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">-6.1256, 106.6559</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Pemantauan Cuaca &amp; Intelijen Wilayah Patroli WIII
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Update Terakhir: {formatWibDateTime(summary?.lastRefreshUtc)}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>Interval Otomatis: {summary?.config.refreshIntervalMinutes ?? 10} menit</span>
              <span aria-hidden="true">·</span>
              <span>Total Arsip: {summary?.totalObservationsStored ?? observations.length} observasi</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsShiftBriefingOpen(true)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <ClipboardList className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Briefing Shift</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Memperbarui...' : 'Refresh Data Cuaca'}</span>
            </button>

            {canEditWeatherConfig && (
              <button
                type="button"
                onClick={() => setIsConfigOpen(true)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Pengaturan API</span>
              </button>
            )}
          </div>
        </div>

        {/* Source Connection Status Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          {sources.map((src) => {
            const isOk = src.connectionStatus === 'CONNECTED';
            const isDegraded = src.connectionStatus === 'DEGRADED';
            return (
              <div
                key={src.id}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{src.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                    {src.lastSourceTimestampUtc
                      ? formatWibDateTime(src.lastSourceTimestampUtc, { timeOnly: true })
                      : formatWibDateTime(src.lastSuccessUtc, { timeOnly: true })}
                  </div>
                </div>
                <div
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                    isOk
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isDegraded
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {isOk ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : isDegraded ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>{src.connectionStatus}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Stale Data Warning */}
        {summary?.isStale && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>Peringatan Data Stale:</strong> {summary.staleReason || 'Observasi terbaru melebihi ambang batas waktu segarnya.'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleManualRefresh}
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] shrink-0 cursor-pointer"
            >
              Perbarui Sekarang
            </button>
          </div>
        )}

        {/* Action Feedback / Error Banner */}
        {actionBanner && (
          <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionBanner}</span>
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 7-Submenu Navigation Bar */}
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 min-w-full sm:min-w-0">
            {SUBMENU_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                    isActive
                      ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 font-semibold shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Submenu Panel */}
      {activeSection === 'current' && (
        <CurrentWeatherPanel
          latestActualMetar={summary?.latestActualMetar ?? null}
          latestModelObservation={summary?.latestModelObservation ?? null}
          loading={loading}
          onManualRefresh={handleManualRefresh}
        />
      )}

      {activeSection === 'metar-taf' && (
        <MetarTafPanel
          latestActualMetar={summary?.latestActualMetar ?? null}
          metarHistory={metarHistory}
          tafPeriods={tafPeriods}
          loading={loading}
        />
      )}

      {activeSection === 'forecast' && (
        <WeatherForecastPanel
          forecasts={forecasts}
          bmkgLocationLabel={summary?.config.bmkgLocationLabel}
          bmkgAdm4Code={summary?.config.bmkgAdm4Code}
          loading={loading}
        />
      )}

      {activeSection === 'wind' && (
        <WindMonitoringPanel
          latestActualMetar={summary?.latestActualMetar ?? null}
          latestModelObservation={summary?.latestModelObservation ?? null}
          observations={observations}
          loading={loading}
        />
      )}

      {activeSection === 'history' && (
        <WeatherHistoryPanel
          observations={observations}
          sources={sources}
          logs={logs}
          loading={loading}
          onRequestExtendedHistory={handleExtendedHistory}
        />
      )}

      {activeSection === 'correlation' && (
        <CorrelationStrikePanel
          events={wildlifeEvents.length > 0 ? wildlifeEvents : normalizedLocalEvents}
          observations={observations}
          wildlifeSummary={wildlifeSummary}
          syncingWildlife={syncingWildlife}
          loadingWeather={loading}
          syncError={wildlifeSyncError}
          onSyncWildlifeNow={() => handleSyncWildlifeDataset(false)}
        />
      )}

      {activeSection === 'analytics' && (
        <WeatherAnalyticsPanel
          observations={observations}
          events={wildlifeEvents.length > 0 ? wildlifeEvents : normalizedLocalEvents}
          isStale={summary?.isStale}
          staleReason={summary?.staleReason}
          loadingParent={loading || refreshing || syncingWildlife}
          externalRefreshKey={analyticsRefreshKey}
        />
      )}

      {/* Admin Weather Configuration Modal */}
      {isConfigOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveConfig}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-md w-full shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pengaturan Integrasi Cuaca WIII (Admin)
              </h3>
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Interval Refresh Otomatis (5–60 menit, disarankan 10–15)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={cfgInterval}
                  onChange={(e) => setCfgInterval(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Kode Wilayah ADM4 BMKG (format xx.xx.xx.xxxx)
                </label>
                <input
                  type="text"
                  value={cfgBmkgAdm4}
                  onChange={(e) => setCfgBmkgAdm4(e.target.value)}
                  placeholder="36.71.04.1003"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Label Lokasi BMKG
                </label>
                <input
                  type="text"
                  value={cfgBmkgLabel}
                  onChange={(e) => setCfgBmkgLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ambang Peringatan Data Stale (menit)
                </label>
                <input
                  type="number"
                  min={15}
                  max={180}
                  value={cfgStaleMin}
                  onChange={(e) => setCfgStaleMin(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        </div>
      )}
      <OperationalShiftBriefingModal
        isOpen={isShiftBriefingOpen}
        onClose={() => setIsShiftBriefingOpen(false)}
        onRecordBroadcastLog={onRecordBroadcastLog}
        onNavigateSection={(sec) => onSelectSection(sec)}
      />
    </div>
  );
};
