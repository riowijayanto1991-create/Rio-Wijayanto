import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  ShieldAlert,
  Plane,
  Truck,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Clock,
  CloudSun,
  Wifi,
  WifiOff,
  HelpCircle,
  Printer,
  Download,
  Eye,
  Bird,
  MapPin,
  BarChart3,
  ClipboardList,
  FlaskConical,
  RefreshCw,
  ChevronRight,
  Bookmark,
  Users
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  VehicleCheckReport,
  MonthlyReportDocument,
  GeminiTrendAnalysis,
  ManualMonthlyWSREntry,
  ExecutiveReportConfig
} from '../types';
import type { DailyActivityReport } from '../types/dailyReport';
import type { WbwhiSection } from './wbwhi/WeatherIntelligenceHub';
import type { ZoneConfigItem } from '../types/zoneConfig';
import {
  subscribeToExecutiveReportConfig,
  subscribeToManualMonthlyWSR,
  subscribeToZoneConfig
} from '../services/firestoreService';
import { DEFAULT_ZONES_SEED } from '../config/defaultZoneConfig';
import {
  createDefaultExecutiveReportConfig,
  normalizeExecutiveReportConfig
} from '../utils/executiveReportEngine';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import { toNumber } from '../utils/monthlyExcelParser';
import { authFetch, isJsonApiResponse } from '../utils/apiClient';
import { AirportWeatherResponse } from '../types/weather';
import { interpretWmoCode } from '../utils/weatherCalculations';
import { exportOperationalSummaryPdf } from '../utils/operationalSummaryPdf';
import { OperationalSummaryPdfModal } from './OperationalSummaryPdfModal';
import { printChartSection } from '../utils/printChart';
import { getCachedKkopConfig, getCachedKkopSurfaces, subscribeToKkopLayer } from '../services/kkopService';
import { KkopConfigDocument, KkopSurface } from '../types/kkop';
import { cloneDefaultKkopConfig } from '../config/defaultKkopConfig';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { formatSpeciesDisplay, getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleNumber, formatLocaleTime } from '../utils/i18nFormat';
import { WHMP_60_SPECIES } from '../config/whmpRiskConfig';
import { readOfflineSyncQueue } from '../utils/offlineSyncQueue';
import {
  computeDashboardMetrics,
  DashboardDataMode,
  filterDatasetByDataMode,
  resolveReportPletonCode,
  toJakartaYmd
} from '../utils/dashboardMetrics';

interface DashboardProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles?: VehicleCheckReport[];
  dailyReports?: DailyActivityReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  geminiAnalysis?: GeminiTrendAnalysis | null;
  onOpenGeminiAnalytics?: () => void;
  onOpenMonthlyDraft?: () => void;
  onNavigateToForm: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle' | 'daily-report') => void;
  onPreviewReport: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', id: string) => void;
  onOpenBroadcast: (type: 'PATROL' | 'OCCURRENCE' | 'STRIKE', report: any) => void;
  onOpenUploadMonthly?: () => void;
  onNavigateToHistory?: () => void;
  onNavigateToAnalytics?: () => void;
  onOpenDutyRoster?: () => void;
  onOpenUploadRoster?: () => void;
  onOpenKkopAdmin?: () => void;
  onOpenWeatherIntelligence?: (section?: WbwhiSection) => void;
  onCreateReportWithLocation?: (type: 'occurrence' | 'strike', locationData: {
    latitude: number;
    longitude: number;
    gridLocation: string;
    runwayTaxiway: string;
    lokasi: string;
    distanceFromArpKm: number;
  }) => void;
  onCreateStrikeForPeriod?: (prefill: {
    year: number;
    monthIndex: number;
    monthName: string;
    suggestedHariTanggal: string;
  }) => void;
  syncStatus?: 'connecting' | 'synced' | 'error';
  lastSyncTime?: string;
  isOnline?: boolean;
  dataMode?: DashboardDataMode;
  onToggleDataMode?: (mode: DashboardDataMode) => void;
}

const WEATHER_CACHE_KEY = 'whms_cached_weather_v2_WIII';

function readCachedWeatherBrief(): AirportWeatherResponse | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: AirportWeatherResponse };
    return parsed?.data || null;
  } catch {
    return null;
  }
}

export const Dashboard: React.FC<DashboardProps> = ({
  patrols,
  occurrences,
  strikes,
  vehicles = [],
  dailyReports = [],
  monthlyDocuments = [],
  onNavigateToForm,
  onPreviewReport,
  onNavigateToHistory,
  onNavigateToAnalytics,
  onOpenDutyRoster,
  onOpenWeatherIntelligence,
  syncStatus = 'synced',
  lastSyncTime = '-',
  isOnline = true,
  dataMode = 'live',
  onToggleDataMode
}) => {
  const { user, isAdmin, isSupervisor, authBannerMessage, clearAuthBanner } = useAuth();
  const { lang, speciesOverrides } = useI18n();
  const isViewer = user?.role === 'Viewer';

  // Live WIB Clock & Active Duty
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [activeDuty, setActiveDuty] = useState(() => getActiveDutyInfo());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowDate(new Date());
      setActiveDuty(getActiveDutyInfo());
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  // Firestore Configs (Zone 1-6, Executive Config, Manual WSR, KKOP)
  const [zones, setZones] = useState<ZoneConfigItem[]>(DEFAULT_ZONES_SEED);
  const [execConfig, setExecConfig] = useState<ExecutiveReportConfig>(() =>
    createDefaultExecutiveReportConfig()
  );
  const [manualEntries, setManualEntries] = useState<Record<number, ManualMonthlyWSREntry>>({});
  const [kkopSurfaces, setKkopSurfaces] = useState<KkopSurface[]>(() => getCachedKkopSurfaces().surfaces);
  const [kkopConfig, setKkopConfig] = useState<KkopConfigDocument>(
    () => getCachedKkopConfig() || cloneDefaultKkopConfig()
  );

  const currentJakartaYmd = toJakartaYmd(nowDate) || new Date().toISOString().slice(0, 10);
  const currentYear = Number(currentJakartaYmd.slice(0, 4)) || new Date().getFullYear();

  useEffect(() => {
    const unsubZone = subscribeToZoneConfig((cfg) => {
      if (cfg?.zones?.length) setZones(cfg.zones);
    });
    const unsubExec = subscribeToExecutiveReportConfig((cfg) => {
      setExecConfig(normalizeExecutiveReportConfig(cfg));
    });
    const unsubKkop = subscribeToKkopLayer((snap) => {
      setKkopSurfaces(snap.surfaces);
      setKkopConfig(snap.config);
    });
    return () => {
      unsubZone();
      unsubExec();
      unsubKkop();
    };
  }, []);

  useEffect(() => {
    const unsubManual = subscribeToManualMonthlyWSR(String(currentYear), (entries) => {
      const normalized: Record<number, ManualMonthlyWSREntry> = {};
      if (entries) {
        Object.keys(entries).forEach((k) => {
          const idx = Number(k);
          const item = entries[idx];
          if (idx >= 0 && idx < 12 && item) {
            normalized[idx] = {
              monthIndex: idx,
              monthName: item.monthName || '',
              year: currentYear,
              totalStrike: toNumber(item.totalStrike),
              strikeWithDamage: toNumber(item.strikeWithDamage),
              confirmedNoDamage: toNumber(item.confirmedNoDamage),
              damageUnknown: toNumber(item.damageUnknown),
              strikeNoDamage: toNumber(item.confirmedNoDamage),
              totalOccurrence: toNumber(item.totalOccurrence),
              totalPatroli: toNumber(item.totalPatroli),
              totalSatwa: toNumber(item.totalSatwa),
              notes: item.notes || ''
            };
          }
        });
      }
      setManualEntries(normalized);
    });
    return () => unsubManual();
  }, [currentYear]);

  // Compact Weather Brief from existing /api/weather/WIII + cache
  const [weatherData, setWeatherData] = useState<AirportWeatherResponse | null>(() =>
    readCachedWeatherBrief()
  );
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);

  const loadWeatherBrief = async (force = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      setWeatherLoading(true);
      const res = await authFetch(`/api/weather/WIII${force ? '?refresh=true' : ''}`, {
        skipAuthErrorEvent: true
      });
      if (res.ok && isJsonApiResponse(res)) {
        const json = (await res.json()) as AirportWeatherResponse;
        if (json?.current) {
          setWeatherData(json);
          try {
            localStorage.setItem(
              WEATHER_CACHE_KEY,
              JSON.stringify({ data: json, cachedAtMs: Date.now() })
            );
          } catch {}
        }
      }
    } catch {
      // Fall back quietly to cached weather or "Cuaca tidak tersedia"
    } finally {
      setWeatherLoading(false);
    }
  };

  useEffect(() => {
    if (!weatherData) {
      void loadWeatherBrief(false);
    }
  }, []);

  // UI Interactive States
  const [activeTooltipKey, setActiveTooltipKey] = useState<string | null>(null);
  const [pletonFilter, setPletonFilter] = useState<'ALL' | 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA'>('ALL');
  const [isOpSummaryModalOpen, setIsOpSummaryModalOpen] = useState(false);

  const offlineQueueCount = readOfflineSyncQueue(user?.id).length;

  // Single-source Dashboard Metrics
  const metrics = useMemo(() => {
    return computeDashboardMetrics({
      patrols,
      occurrences,
      strikes,
      vehicles,
      dailyReports,
      monthlyDocuments,
      manualEntries,
      execConfig,
      zones,
      currentShift: {
        dateYmd: currentJakartaYmd,
        shiftType: activeDuty.shiftType,
        shiftCode: activeDuty.shiftType === 'PAGI' ? 'APME' : 'APMG',
        pletonCode: activeDuty.pletonCode
      },
      dataMode,
      pletonFilter,
      lang
    });
  }, [
    patrols,
    occurrences,
    strikes,
    vehicles,
    dailyReports,
    monthlyDocuments,
    manualEntries,
    execConfig,
    zones,
    currentJakartaYmd,
    activeDuty.shiftType,
    activeDuty.pletonCode,
    dataMode,
    pletonFilter,
    lang
  ]);

  const formatObservedSpeciesLabel = (rawName: string): string => {
    const clean = (rawName || '').trim();
    if (!clean) return 'Tidak dicatat';
    const matched = WHMP_60_SPECIES.find(
      (sp) =>
        sp.common_name_id.toLowerCase() === clean.toLowerCase() ||
        sp.latin_name_corrected.toLowerCase() === clean.toLowerCase() ||
        sp.latin_name_as_written.toLowerCase() === clean.toLowerCase()
    );
    if (matched) {
      return formatSpeciesDisplay(matched, lang, speciesOverrides);
    }
    return clean;
  };

  // Recent non-draft operational feed (sorted newest first, filtered by dataMode & pletonFilter)
  const recentFeed = useMemo(() => {
    const matchesP = (p?: string, pc?: string) =>
      pletonFilter === 'ALL' ? true : resolveReportPletonCode(p, pc) === pletonFilter;

    type FeedItem = {
      id: string;
      kind: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
      kindLabel: string;
      reportNumber: string;
      title: string;
      meta: string;
      createdAt: string;
      isValidated: boolean;
      statusTone: 'green' | 'yellow' | 'red';
      statusText: string;
    };

    const items: FeedItem[] = [];

    filterDatasetByDataMode(patrols, dataMode)
      .filter((p) => !p.isDraft && matchesP(p.pleton, p.pletonCode))
      .forEach((p) => {
        const validated = p.reportStatusCode === 'VALIDATED';
        items.push({
          id: p.id,
          kind: 'patrol',
          kindLabel: 'WOR',
          reportNumber: p.reportNumber || p.id,
          title: p.rutePatroli || 'Observasi Zona Airside',
          meta: `${getDomainLabel('platoon', p.pletonCode || p.pleton, lang)} · ${p.hariTanggal || p.createdAt.slice(0, 10)}`,
          createdAt: p.createdAt,
          isValidated: validated,
          statusTone: validated ? 'green' : 'yellow',
          statusText: validated ? 'Disahkan' : 'Belum disahkan'
        });
      });

    filterDatasetByDataMode(occurrences, dataMode)
      .filter((o) => !o.isDraft && matchesP(o.pleton, o.pletonCode))
      .forEach((o) => {
        const isDone = o.status === 'Selesai' || o.statusCode === 'COMPLETED';
        const isImmediate = o.status === 'Perlu Tindak Lanjut';
        items.push({
          id: o.id,
          kind: 'occurrence',
          kindLabel: 'WHR',
          reportNumber: o.reportNumber || o.id,
          title: `${o.jenisSatwa || 'Satwa'} — ${o.lokasi || '-'}`,
          meta: `${o.hariTanggal || o.createdAt.slice(0, 10)} · ${o.waktuKejadian || ''}`.trim(),
          createdAt: o.createdAt,
          isValidated: o.reportStatusCode === 'VALIDATED',
          statusTone: isDone ? 'green' : isImmediate ? 'red' : 'yellow',
          statusText: isDone ? 'Selesai' : isImmediate ? 'Perlu Tindakan' : 'Dalam Monitoring'
        });
      });

    filterDatasetByDataMode(strikes, dataMode)
      .filter((s) => !s.isDraft)
      .forEach((s) => {
        items.push({
          id: s.id,
          kind: 'strike',
          kindLabel: 'WSR',
          reportNumber: s.reportNumber || s.id,
          title: `${s.flightNumber || 'Penerbangan'} · ${s.jenisWildlife || 'Satwa'}`,
          meta: `${s.hariTanggal || s.createdAt.slice(0, 10)} · ${s.damageStatus || 'Damage Unknown'}`,
          createdAt: s.createdAt,
          isValidated: s.reportStatusCode === 'VALIDATED',
          statusTone: 'red',
          statusText: s.statusLaporan || 'Strike'
        });
      });

    filterDatasetByDataMode(vehicles, dataMode)
      .filter((v) => !v.isDraft && matchesP(v.pleton, v.pletonCode))
      .forEach((v) => {
        const unitLabel = [v.nomorLambung, v.merkModel].filter(Boolean).join(' · ') || 'Kendaraan';
        const isUnserviceable = v.statusKelayakan === 'TIDAK SIAP OPERASI (UNSERVICEABLE)' || v.statusKelayakanCode === 'UNSERVICEABLE';
        const isCaution = v.statusKelayakan === 'SIAP DENGAN CATATAN (SERVICEABLE WITH LIMITATION)' || v.statusKelayakanCode === 'SERVICEABLE_NOTE';
        items.push({
          id: v.id,
          kind: 'vehicle',
          kindLabel: 'Kendaraan',
          reportNumber: v.reportNumber || v.id,
          title: `${unitLabel} (${v.platNomor || '-'})`,
          meta: `${v.hariTanggal || v.createdAt.slice(0, 10)} · ${v.statusKelayakan || 'Terperiksa'}`,
          createdAt: v.createdAt,
          isValidated: v.reportStatusCode === 'VALIDATED',
          statusTone: isUnserviceable ? 'red' : isCaution ? 'yellow' : 'green',
          statusText: v.statusKelayakan || 'Terperiksa'
        });
      });

    return items
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8);
  }, [patrols, occurrences, strikes, vehicles, dataMode, pletonFilter, lang]);

  // Formatted date & time WIB
  const fullDateWib = formatLocaleDate(nowDate, 'id', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const liveClockWib = formatLocaleTime(nowDate, 'id', true);
  const shiftLabel = getShiftDisplay(activeDuty.shiftType === 'PAGI' ? 'APME' : 'APMG', lang);
  const pletonLabel = getDomainLabel('platoon', activeDuty.pletonCode, lang);

  // Weather summary string (or "Cuaca tidak tersedia")
  const weatherSummaryText = useMemo(() => {
    const cur = weatherData?.current;
    if (!cur || (cur.temperature_c === null && cur.windSpeed_kt === null)) {
      return 'Cuaca tidak tersedia';
    }
    const cond = cur.weatherCode !== undefined ? interpretWmoCode(cur.weatherCode, 'id').label : cur.conditionText;
    const temp = cur.temperature_c !== null ? `${cur.temperature_c}°C` : '';
    const wind =
      cur.windSpeed_kt !== null
        ? `Angin ${cur.windSpeed_kt} kt ${cur.windDirection_compass || ''}`.trim()
        : '';
    const vis = cur.visibility_km !== null ? `Vis ${cur.visibility_km} km` : '';
    return [temp, cond, wind, vis].filter(Boolean).join(' · ');
  }, [weatherData]);

  // Loading Skeleton check (when still connecting and zero records loaded yet)
  const isInitialLoading =
    syncStatus === 'connecting' &&
    patrols.length === 0 &&
    occurrences.length === 0 &&
    strikes.length === 0 &&
    vehicles.length === 0;

  const currentMonthLabel = formatLocaleDate(nowDate, 'id', { month: 'long', year: 'numeric' });

  // Printable 30-day trend SVG helper dimensions
  const maxTrendVal = Math.max(
    4,
    ...metrics.trend30Days.map((d) => d.worCount + d.whrCount + d.wsrCount)
  );

  return (
    <div className="space-y-4">
      {/* System State Banners: Auth Warning / Simulation Mode / Offline or Error */}
      {authBannerMessage && (
        <div className="rounded-2xl bg-[var(--status-red-bg)] border border-[var(--status-red-border)] text-[var(--status-red-text)] p-3.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{authBannerMessage}</span>
          </div>
          <button
            type="button"
            data-compact-btn="true"
            onClick={clearAuthBanner}
            className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/60 font-semibold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {dataMode === 'simulation' && (
        <div className="rounded-2xl bg-[var(--status-yellow-bg)] border border-[var(--status-yellow-border)] text-[var(--status-yellow-text)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>
              <strong>Mode SIMULASI / DEMO aktif.</strong> Angka berasal dari dataset uji terpisah dan tidak tercampur ke laporan LIVE.
            </span>
          </div>
          {onToggleDataMode && (
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => onToggleDataMode('live')}
              className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--status-yellow-border)] text-[var(--text-primary)] font-semibold self-start sm:self-auto cursor-pointer"
            >
              Kembali ke Data LIVE
            </button>
          )}
        </div>
      )}

      {(!isOnline || syncStatus === 'error') && (
        <div className="rounded-2xl bg-[var(--status-red-bg)] border border-[var(--status-red-border)] text-[var(--status-red-text)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              {!isOnline
                ? `Perangkat sedang Offline. Perubahan baru disimpan lokal${offlineQueueCount > 0 ? ` (${offlineQueueCount} menunggu sinkron)` : ''}.`
                : 'Sinkronisasi cloud tertunda. Menampilkan data cache lokal terbaru.'}
            </span>
          </div>
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--status-red-border)] text-[var(--text-primary)] font-semibold self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* 3a. Banner Konteks: Gradien Navy-Teal + Ilustrasi Vektor Garis Landasan & Burung (Tanpa Foto/Logo Eksternal) */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1B34] via-[#102A4A] to-[#0D5C63] text-white p-4 sm:p-6 shadow-[var(--card-shadow)]">
        {/* Vector Line-Art Backdrop (Runway & Bird Silhouettes) */}
        <svg
          viewBox="0 0 600 220"
          className="pointer-events-none absolute right-0 bottom-0 h-full w-auto opacity-20 select-none"
          fill="none"
          aria-hidden="true"
        >
          {/* Runway perspective lines */}
          <path d="M260 220L410 75H475L585 220" stroke="#5EEAD4" strokeWidth="2" />
          <path d="M442 82V215" stroke="#E2E8F0" strokeWidth="2" strokeDasharray="10 10" />
          <path d="M315 220L424 75" stroke="#2DD4BF" strokeWidth="1" strokeOpacity="0.6" />
          <path d="M530 220L460 75" stroke="#2DD4BF" strokeWidth="1" strokeOpacity="0.6" />
          {/* Threshold markings */}
          <path d="M335 190H365M390 190H420M465 190H495M515 190H545" stroke="#99F6E4" strokeWidth="3" strokeLinecap="round" />
          {/* Bird silhouettes in flight */}
          <path
            d="M170 62C185 45 205 47 215 62C227 46 247 44 264 59C245 58 230 66 215 79C200 66 186 60 170 62Z"
            stroke="#5EEAD4"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M295 38C304 28 317 29 323 39C331 28 344 27 355 37C343 36 333 41 323 50C313 42 304 37 295 38Z"
            stroke="#CBD5E1"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-200 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                CGK / Soekarno-Hatta
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {isOnline && syncStatus !== 'error' ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>
                  {isOnline && syncStatus !== 'error' ? 'Online' : 'Offline'} · terakhir sinkron{' '}
                  <span className="tabular-nums">{lastSyncTime}</span>
                </span>
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
              Dashboard Wildlife Hazard
            </h2>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs sm:text-sm text-slate-200">
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => onOpenDutyRoster?.()}
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-teal-200 underline-offset-2 hover:underline cursor-pointer text-left"
              >
                <Users className="w-4 h-4 text-teal-300 shrink-0" />
                <span>
                  {pletonLabel} · {shiftLabel}
                </span>
              </button>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-4 h-4 text-teal-300 shrink-0" />
                <span>
                  {fullDateWib} · {liveClockWib}
                </span>
              </span>
            </div>

            {/* Compact Weather Line */}
            <div className="pt-0.5 flex items-center gap-2 text-xs text-teal-100">
              <CloudSun className="w-4 h-4 text-teal-300 shrink-0" />
              <button
                type="button"
                data-compact-btn="true"
                onClick={() => onOpenWeatherIntelligence?.('current')}
                className="text-left hover:underline cursor-pointer truncate"
                title="Buka Intelijen Cuaca WBWHI"
              >
                {weatherLoading && !weatherData ? 'Memuat cuaca bandara...' : weatherSummaryText}
              </button>
            </div>
          </div>

          {/* Right Action Cluster on Banner: Real-time Operational PDF + Role Context */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsOpSummaryModalOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#0B1B34] hover:bg-teal-50 text-xs font-bold shadow-sm transition flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-[#0D9488]" />
              <span>Ringkasan PDF (Live)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportOperationalSummaryPdf({
                  patrols,
                  occurrences,
                  strikes,
                  vehicles,
                  dailyReports,
                  monthlyDocuments,
                  manualEntries,
                  execConfig,
                  kkopSurfaces,
                  kkopConfig,
                  scope: 'dashboard',
                  selectedMonth: nowDate.getMonth(),
                  selectedYear: currentYear,
                  isDashboardAllTime: false,
                  selectedKkopFilter: 'ALL',
                  includeDrafts: false,
                  includeTestData: dataMode === 'simulation',
                  syncStatus,
                  lastSyncTime,
                  userUid: user?.id,
                  generatedBy: user?.fullName || user?.email || 'Unit Wildlife Hazard CGK',
                  lang
                })
              }
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Unduh langsung PDF Ringkasan Operasional"
            >
              <Download className="w-4 h-4" />
              <span>Unduh PDF</span>
            </button>
          </div>
        </div>
      </section>

      {/* Role-specific attention strip (Supervisor/Admin validation notice or Viewer read-only notice) */}
      {isViewer ? (
        <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] px-4 py-3 text-xs text-[var(--text-secondary)] flex items-center gap-2.5">
          <Eye className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span>Mode Tampilan Eksekutif / Viewer — seluruh KPI dan grafik menampilkan data baca-saja yang tersinkronisasi.</span>
        </div>
      ) : (
        <section aria-label="Aksi Cepat Pelaporan" className="space-y-2">
          {/* 3b. Aksi Cepat: 4 Tombol Besar (Mobile 2x2, Desktop 4 kolom) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigateToForm('patrol')}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-bold text-sm shadow-[var(--card-shadow)] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Buat WOR</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToForm('occurrence')}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[var(--bg-card)] hover:bg-[var(--bg-muted)] text-[var(--text-primary)] border border-[var(--border-color)] font-bold text-sm shadow-[var(--card-shadow)] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4 text-[var(--status-yellow-text)] shrink-0" />
              <span>Buat WHR</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToForm('strike')}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[var(--bg-card)] hover:bg-[var(--bg-muted)] text-[var(--text-primary)] border border-[var(--border-color)] font-bold text-sm shadow-[var(--card-shadow)] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plane className="w-4 h-4 text-[var(--status-red-text)] shrink-0" />
              <span>Buat WSR</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToForm('vehicle')}
              className="min-h-[52px] px-4 py-3 rounded-2xl bg-[var(--bg-card)] hover:bg-[var(--bg-muted)] text-[var(--text-primary)] border border-[var(--border-color)] font-bold text-sm shadow-[var(--card-shadow)] transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Truck className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span>Cek Kendaraan</span>
            </button>
          </div>

          {(isAdmin || isSupervisor) && metrics.pendingValidationCount > 0 && (
            <div className="rounded-2xl bg-[var(--status-yellow-bg)] border border-[var(--status-yellow-border)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[var(--status-yellow-text)]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Terdapat <strong className="tabular-nums">{metrics.pendingValidationCount}</strong> laporan berstatus diajukan yang menunggu pengesahan Supervisor/Admin.
                </span>
              </div>
              {onNavigateToHistory && (
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={onNavigateToHistory}
                  className="font-bold underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Tinjau Laporan
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3c. Empat Kartu KPI */}
      <section aria-label="Ringkasan Indikator Utama">
        {isInitialLoading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 space-y-3"
              >
                <div className="h-3.5 w-24 rounded bg-[var(--bg-muted)]" />
                <div className="h-8 w-16 rounded bg-[var(--bg-muted)]" />
                <div className="h-3 w-32 rounded bg-[var(--bg-muted)]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* KPI 1: Zona Diamati (dinas ini) */}
            <div className="relative rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                    Zona Diamati
                  </span>
                </div>
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() =>
                    setActiveTooltipKey((prev) => (prev === 'zona' ? null : 'zona'))
                  }
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer shrink-0"
                  aria-label="Definisi Zona Diamati"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] tabular-nums tracking-tight">
                {metrics.observedZoneCount}/{metrics.totalZoneCount}
              </div>

              <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                <span>Dinas ini ({shiftLabel.split(' ')[0]})</span>
                {metrics.zonesHaveUnvalidatedSource && (
                  <>
                    {' · '}
                    <span className="font-semibold text-[var(--status-yellow-text)]">
                      belum disahkan
                    </span>
                  </>
                )}
              </div>

              {activeTooltipKey === 'zona' && (
                <div className="mt-1 p-2.5 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Zona dihitung diamati bila berstatus <strong>Nihil</strong> atau <strong>Ada temuan</strong> pada WOR dinas berjalan. Zona <strong>Tidak diamati</strong> atau <strong>Belum diamati</strong> tidak dihitung.
                </div>
              )}
            </div>

            {/* KPI 2: Populasi Teramati (dinas ini) */}
            <div className="relative rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Bird className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                    Populasi Teramati
                  </span>
                </div>
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() =>
                    setActiveTooltipKey((prev) => (prev === 'pop' ? null : 'pop'))
                  }
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer shrink-0"
                  aria-label="Definisi Populasi Teramati"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] tabular-nums tracking-tight">
                  {formatLocaleNumber(metrics.currentShiftPopulation, lang)}
                </span>
                <span className="text-xs font-medium text-[var(--text-muted)]">ekor</span>
              </div>

              <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                <span>
                  {metrics.observedZoneCount < metrics.totalZoneCount
                    ? `dari ${metrics.observedZoneCount} zona · dinas ini`
                    : `dari ${metrics.totalZoneCount} zona · dinas ini`}
                </span>
                {metrics.populationHasUnvalidatedSource && (
                  <>
                    {' · '}
                    <span className="font-semibold text-[var(--status-yellow-text)]">
                      belum disahkan
                    </span>
                  </>
                )}
              </div>

              {activeTooltipKey === 'pop' && (
                <div className="mt-1 p-2.5 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Total individu satwa dari laporan WOR non-draft dinas berjalan. Jika sebagian zona belum diamati, cakupan zona ditampilkan di subjudul.
                </div>
              )}
            </div>

            {/* KPI 3: WHR Terbuka */}
            <div className="relative rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldAlert
                    className={`w-4 h-4 shrink-0 ${
                      metrics.openWhrCount > 0
                        ? 'text-[var(--status-yellow-text)]'
                        : 'text-[var(--status-green-text)]'
                    }`}
                  />
                  <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                    WHR Terbuka
                  </span>
                </div>
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() =>
                    setActiveTooltipKey((prev) => (prev === 'whr' ? null : 'whr'))
                  }
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer shrink-0"
                  aria-label="Definisi WHR Terbuka"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] tabular-nums tracking-tight">
                {formatLocaleNumber(metrics.openWhrCount, lang)}
              </div>

              <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                {metrics.openWhrCount === 0 ? (
                  <span className="inline-flex items-center gap-1 text-[var(--status-green-text)] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Semua tindak lanjut selesai
                  </span>
                ) : (
                  <span>
                    Tindak lanjut belum selesai
                    {metrics.openWhrHighExtremeCount > 0 && (
                      <>
                        {' · '}
                        <strong className="text-[var(--status-red-text)]">
                          {metrics.openWhrHighExtremeCount} High/Extreme
                        </strong>
                      </>
                    )}
                  </span>
                )}
              </div>

              {activeTooltipKey === 'whr' && (
                <div className="mt-1 p-2.5 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Jumlah laporan bahaya satwa (WHR non-draft) yang status penanganannya masih <em>Perlu Tindak Lanjut</em> atau <em>Dalam Monitoring</em>.
                </div>
              )}
            </div>

            {/* KPI 4: WSR Bulan Ini + Strike Rate YTD (Tersinkronisasi 1:1 dengan Analitik) */}
            <div className="relative rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)] flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Plane
                    className={`w-4 h-4 shrink-0 ${
                      metrics.wsrMonthCount > 0
                        ? 'text-[var(--status-red-text)]'
                        : 'text-[var(--status-green-text)]'
                    }`}
                  />
                  <span className="text-xs font-semibold text-[var(--text-secondary)] truncate">
                    WSR Bulan Ini
                  </span>
                </div>
                <button
                  type="button"
                  data-compact-btn="true"
                  onClick={() =>
                    setActiveTooltipKey((prev) => (prev === 'wsr' ? null : 'wsr'))
                  }
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer shrink-0"
                  aria-label="Definisi WSR dan Strike Rate"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] tabular-nums tracking-tight">
                {formatLocaleNumber(metrics.wsrMonthCount, lang)}
              </div>

              <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                <span>{currentMonthLabel}</span>
                {' · '}
                <span>
                  Rate YTD:{' '}
                  <strong className="text-[var(--text-primary)] tabular-nums">
                    {metrics.ytdStrikeRateDisplay}
                  </strong>
                </span>
                {metrics.wsrMonthUnvalidatedCount > 0 && (
                  <>
                    {' · '}
                    <span className="font-semibold text-[var(--status-yellow-text)]">
                      belum disahkan
                    </span>
                  </>
                )}
              </div>

              {activeTooltipKey === 'wsr' && (
                <div className="mt-1 p-2.5 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Jumlah insiden strike periode berjalan (sama persis dengan halaman Analitik). Strike Rate YTD per 10.000 pergerakan; <em>Damage Unknown</em> tidak dianggap tanpa kerusakan; jika data pergerakan kosong tampil &ldquo;—&rdquo;.
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Main Content Grid: Status Zona 1-6 + Tren 30 Hari & Top 5 Spesies */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 3d. Panel Status Zona 1–6 (Dinas Berjalan) */}
        <section
          aria-label="Status Zona 1 sampai 6"
          className="lg:col-span-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Status Zona 1–6 (Dinas Berjalan)
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {metrics.observedZoneCount}/{metrics.totalZoneCount} zona diamati · {pletonLabel}
              </p>
            </div>
            {onNavigateToAnalytics && (
              <button
                type="button"
                data-compact-btn="true"
                onClick={onNavigateToAnalytics}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span>Analitik</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {metrics.zoneRows.map((zone) => {
              const isGreen = zone.status === 'nihil';
              const isYellow = zone.status === 'ada_temuan';
              const statusColorClass = isGreen
                ? 'bg-[var(--status-green-bg)] border-[var(--status-green-border)] text-[var(--status-green-text)]'
                : isYellow
                ? 'bg-[var(--status-yellow-bg)] border-[var(--status-yellow-border)] text-[var(--status-yellow-text)]'
                : 'bg-[var(--status-red-bg)] border-[var(--status-red-border)] text-[var(--status-red-text)]';

              const StatusIcon = isGreen
                ? CheckCircle2
                : isYellow
                ? AlertTriangle
                : AlertOctagon;

              const statusText = isGreen
                ? 'Nihil'
                : isYellow
                ? 'Ada Temuan'
                : zone.status === 'tidak_diamati'
                ? 'Tidak Diamati'
                : 'Belum Diamati';

              return (
                <button
                  key={zone.zoneId}
                  type="button"
                  onClick={() => {
                    if (zone.sourceReportId) {
                      onPreviewReport('patrol', zone.sourceReportId);
                    } else if (!isViewer) {
                      onNavigateToForm('patrol');
                    }
                  }}
                  className="w-full py-2.5 px-1 text-left flex items-center justify-between gap-2.5 hover:bg-[var(--bg-muted)] rounded-xl transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                      Zona {zone.zoneId} · {zone.shortName}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                      Sub-area {zone.subAreaFilled}/{zone.subAreaTotal}
                      {' · '}
                      <strong className="text-[var(--text-primary)]">{zone.totalEkor} ekor</strong>
                      {zone.alasan ? ` · ${zone.alasan}` : ''}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-semibold shrink-0 ${statusColorClass}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{statusText}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3e–f. Tren 30 Hari & Top 5 Spesies (Printable Card) */}
        <section
          id="dashboard-30day-trend-print"
          aria-label="Tren 30 Hari dan Top 5 Spesies"
          className="lg:col-span-7 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 sm:p-5 shadow-[var(--card-shadow)] flex flex-col justify-between gap-4 print-avoid-break"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Tren 30 Hari Terakhir &amp; Top 5 Spesies</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                {metrics.trend30Totals.wor} WOR · {metrics.trend30Totals.whr} WHR · {metrics.trend30Totals.wsr} WSR · {formatLocaleNumber(metrics.trend30Totals.populasi, lang)} ekor
              </p>
            </div>

            <button
              type="button"
              data-compact-btn="true"
              onClick={() => void printChartSection('dashboard-30day-trend-print')}
              className="no-print min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--bg-muted)] hover:opacity-90 text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Cetak Grafik Tren 30 Hari dan Top 5 Spesies"
            >
              <Printer className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Cetak</span>
            </button>
          </div>

          {/* Interactive Chart (Screen) */}
          <div className="print-chart-screen-only h-48 w-full">
            {metrics.trend30Totals.wor + metrics.trend30Totals.whr + metrics.trend30Totals.wsr === 0 ? (
              <div className="h-full rounded-xl bg-[var(--bg-muted)] flex flex-col items-center justify-center text-center p-4">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Belum ada laporan operasional dalam 30 hari terakhir
                </p>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Tambahkan laporan WOR, WHR, atau WSR untuk menampilkan grafik tren harian.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={metrics.trend30Days} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                    interval={4}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-color)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: 'var(--text-primary)'
                    }}
                  />
                  <Bar dataKey="worCount" name="WOR" fill="#0D9488" radius={[4, 4, 0, 0]} barSize={8} />
                  <Bar dataKey="whrCount" name="WHR" fill="#D97706" radius={[4, 4, 0, 0]} barSize={8} />
                  <Line type="monotone" dataKey="wsrCount" name="WSR" stroke="#DC2626" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Static Inline SVG Chart for Print Reliability */}
          <div className="print-chart-static-only print-static-chart-wrapper">
            <svg viewBox="0 0 640 160" className="print-static-chart-svg">
              <line x1="28" y1="130" x2="625" y2="130" stroke="#CBD5E1" strokeWidth="1" />
              {metrics.trend30Days.map((bucket, idx) => {
                const x = 32 + idx * 19.5;
                const total = bucket.worCount + bucket.whrCount + bucket.wsrCount;
                const barH = Math.round((total / maxTrendVal) * 105);
                return (
                  <g key={bucket.dateYmd}>
                    <rect
                      x={x}
                      y={130 - barH}
                      width="11"
                      height={Math.max(2, barH)}
                      fill={bucket.wsrCount > 0 ? '#DC2626' : '#0D9488'}
                      rx="2"
                    />
                    {idx % 5 === 0 && (
                      <text x={x + 5} y="146" fontSize="9" textAnchor="middle" fill="#475569">
                        {bucket.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Top 5 Spesies (30 Hari Terakhir) */}
          <div className="pt-3 border-t border-[var(--border-color)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wide">
                Top 5 Spesies Teramati (30 Hari)
              </h4>
              <span className="text-[11px] text-[var(--text-muted)]">Sumber: WOR non-draft</span>
            </div>

            {metrics.topSpecies30Days.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                Belum ada catatan spesies pada laporan WOR 30 hari terakhir.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                {metrics.topSpecies30Days.map((sp) => (
                  <div key={sp.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {formatObservedSpeciesLabel(sp.name)}
                      </span>
                      <span className="font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                        {formatLocaleNumber(sp.count, lang)} ekor ({sp.percentage}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)]"
                        style={{ width: `${Math.max(6, sp.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3g-h. Aktivitas Dinas Terkini + Filter Per Pleton + Draft Belum Selesai */}
      <section className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 sm:p-5 shadow-[var(--card-shadow)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Aktivitas Operasional Terkini
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Filter per pleton berlaku konsisten pada panel zona, tren, dan daftar laporan.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-muted)] overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'Semua Pleton' },
                { id: 'ALPHA', label: 'Alpha' },
                { id: 'BRAVO', label: 'Bravo' },
                { id: 'CHARLIE', label: 'Charlie' },
                { id: 'DELTA', label: 'Delta' }
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-compact-btn="true"
                onClick={() => setPletonFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  pletonFilter === opt.id
                    ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pending Draft Notice (including LKH dailyReports) */}
        {metrics.draftCounts.total > 0 && (
          <div className="rounded-xl bg-[var(--status-yellow-bg)] border border-[var(--status-yellow-border)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--status-yellow-text)]">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 shrink-0" />
              <span>
                <strong className="tabular-nums">{metrics.draftCounts.total} draft belum selesai</strong>
                {' ('}
                {[
                  metrics.draftCounts.wor > 0 ? `${metrics.draftCounts.wor} WOR` : '',
                  metrics.draftCounts.whr > 0 ? `${metrics.draftCounts.whr} WHR` : '',
                  metrics.draftCounts.wsr > 0 ? `${metrics.draftCounts.wsr} WSR` : '',
                  metrics.draftCounts.veh > 0 ? `${metrics.draftCounts.veh} Kendaraan` : '',
                  metrics.draftCounts.daily > 0 ? `${metrics.draftCounts.daily} LKH` : ''
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {') — tidak dihitung ke statistik resmi.'}
              </span>
            </div>
            {onNavigateToHistory && (
              <button
                type="button"
                data-compact-btn="true"
                onClick={onNavigateToHistory}
                className="font-bold underline self-start sm:self-auto cursor-pointer"
              >
                Lanjutkan di Riwayat
              </button>
            )}
          </div>
        )}

        {/* Recent Reports List */}
        {recentFeed.length === 0 ? (
          <div className="py-8 px-4 rounded-xl bg-[var(--bg-muted)] text-center space-y-2">
            <ClipboardList className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Belum ada laporan terbit pada filter ini
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Gunakan tombol Buat WOR, WHR, WSR, atau Cek Kendaraan di atas untuk mulai mencatat.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {recentFeed.map((item) => {
              const toneClass =
                item.statusTone === 'green'
                  ? 'text-[var(--status-green-text)]'
                  : item.statusTone === 'red'
                  ? 'text-[var(--status-red-text)]'
                  : 'text-[var(--status-yellow-text)]';
              const ToneIcon =
                item.statusTone === 'green'
                  ? CheckCircle2
                  : item.statusTone === 'red'
                  ? AlertOctagon
                  : AlertTriangle;

              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => onPreviewReport(item.kind, item.id)}
                  className="w-full py-3 px-2 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-muted)] rounded-xl transition cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] flex-wrap">
                      <span className="font-bold text-[var(--text-primary)] font-mono tabular-nums">
                        {item.reportNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[var(--accent-text)]">{item.kindLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.meta}</span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate mt-0.5">
                      {item.title}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${toneClass}`}>
                      <ToneIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">{item.statusText}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal Unduh Ringkasan Operasional Real-Time (PDF) */}
      <OperationalSummaryPdfModal
        isOpen={isOpSummaryModalOpen}
        onClose={() => setIsOpSummaryModalOpen(false)}
        patrols={patrols}
        occurrences={occurrences}
        strikes={strikes}
        vehicles={vehicles}
        dailyReports={dailyReports}
        monthlyDocuments={monthlyDocuments}
        manualEntries={manualEntries}
        execConfig={execConfig}
        kkopSurfaces={kkopSurfaces}
        kkopConfig={kkopConfig}
        selectedMonth={nowDate.getMonth()}
        selectedYear={currentYear}
        isDashboardAllTime={false}
        selectedKkopFilter="ALL"
        showTestData={dataMode === 'simulation'}
        syncStatus={syncStatus}
        lastSyncTime={lastSyncTime}
        userUid={user?.id}
        generatedBy={user?.fullName || user?.email || 'Unit Wildlife Hazard CGK'}
      />
    </div>
  );
};
