import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { 
  Header 
} from './components/Header';
import type { WbwhiSection } from './components/wbwhi/WeatherIntelligenceHub';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MobileBottomNav } from './components/MobileBottomNav';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import {
  LaporanHubBar,
  AnalitikHubBar,
  AnalyticsMapWorkspace,
  SettingsWorkspacePage
} from './components/WorkspaceHubTabs';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type { DashboardDataMode } from './utils/dashboardMetrics';

const Dashboard = lazy(() => import('./components/Dashboard').then(m => ({ default: m.Dashboard })));
const PatrolForm = lazy(() => import('./components/PatrolForm').then(m => ({ default: m.PatrolForm })));
const OccurrenceForm = lazy(() => import('./components/OccurrenceForm').then(m => ({ default: m.OccurrenceForm })));
const StrikeForm = lazy(() => import('./components/StrikeForm').then(m => ({ default: m.StrikeForm })));
const VehicleCheckForm = lazy(() => import('./components/VehicleCheckForm').then(m => ({ default: m.VehicleCheckForm })));
const ReportHistory = lazy(() => import('./components/ReportHistory').then(m => ({ default: m.ReportHistory })));
const NotificationModal = lazy(() => import('./components/NotificationModal').then(m => ({ default: m.NotificationModal })));
const ReportPreviewModal = lazy(() => import('./components/ReportPreviewModal').then(m => ({ default: m.ReportPreviewModal })));
const DutyRosterModal = lazy(() => import('./components/DutyRosterModal').then(m => ({ default: m.DutyRosterModal })));
const GeminiWildlifeAnalyticsModal = lazy(() => import('./components/GeminiWildlifeAnalyticsModal').then(m => ({ default: m.GeminiWildlifeAnalyticsModal })));
const MonthlyReportDraftModal = lazy(() => import('./components/MonthlyReportDraftModal').then(m => ({ default: m.MonthlyReportDraftModal })));
const WildlifeStrikePopulationDashboard = lazy(() => import('./components/WildlifeStrikePopulationDashboard').then(m => ({ default: m.WildlifeStrikePopulationDashboard })));
const WhmpRiskDashboard = lazy(() => import('./components/WhmpRiskDashboard').then(m => ({ default: m.WhmpRiskDashboard })));
const WeatherIntelligenceHub = lazy(() => import('./components/wbwhi/WeatherIntelligenceHub').then(m => ({ default: m.WeatherIntelligenceHub })));
const DailyReportWorkspace = lazy(() => import('./components/daily/DailyReportWorkspace').then(m => ({ default: m.DailyReportWorkspace })));
const RegulationLibraryPage = lazy(() => import('./components/regulations/RegulationLibraryPage').then(m => ({ default: m.RegulationLibraryPage })));
const AskRegulationModal = lazy(() => import('./components/regulations/AskRegulationModal').then(m => ({ default: m.AskRegulationModal })));
import { 
  PatrolReport, 
  OccurrenceReport, 
  WildlifeStrikeReport, 
  VehicleCheckReport,
  ManagementRecipient, 
  NotificationLog,
  MonthlyReportDocument,
  OfficerDigitalSignature,
  GeminiTrendAnalysis
} from './types';
import {
  DailyActivityReport,
  DailyMasterConfig
} from './types/dailyReport';
import { getCachedAnalysis } from './utils/geminiAiService';
import { exportAllToExcel } from './utils/excelExport';
import { playNotificationSound } from './utils/notificationService';
import { getChronologicalDocNumber, getReportPrefix } from './utils/reportNumberGenerator';
import { 
  initializeFirestoreDatabase,
  subscribeToPatrolReports,
  subscribeToOccurrenceReports,
  subscribeToStrikeReports,
  subscribeToVehicleReports,
  subscribeToManagementRecipients,
  subscribeToNotificationLogs,
  subscribeToMonthlyDocuments,
  savePatrolReportToFirestore,
  saveOccurrenceReportToFirestore,
  saveStrikeReportToFirestore,
  saveVehicleReportToFirestore,
  saveNotificationLogToFirestore,
  saveRecipientsToFirestore,
  deleteRecipientFromFirestore,
  saveMonthlyDocumentToFirestore,
  deletePatrolReportFromFirestore,
  deleteOccurrenceReportFromFirestore,
  deleteStrikeReportFromFirestore,
  deleteVehicleReportFromFirestore,
  deleteMonthlyDocumentFromFirestore,
  subscribeToActiveRosterPersonnel,
  subscribeToAllowlistUsers,
  getLocalDailyMasterConfig,
  subscribeToDailyMasterConfig,
  saveDailyMasterConfigToFirestore,
  subscribeToDailyReports,
  saveDailyReportToFirestore,
  deleteDailyReportFromFirestore
} from './services/firestoreService';
import { setActiveRosterPersonnel } from './utils/dutyRosterService';
import { BRAND_BADGE_TEXT } from './utils/corporateTextRules';
import { recordAuditEvent } from './services/auditService';
import { authFetch } from './utils/apiClient';
import {
  enqueueOfflineReport,
  extractFirestoreErrorText,
  flushOfflineSyncQueue,
  isLikelyOfflineOrNetworkError,
  mergeWithOfflineQueue,
  removeOfflineQueuedReport
} from './utils/offlineSyncQueue';
import {
  getCachedKkopConfig,
  getCachedKkopSurfaces,
  subscribeToKkopLayer
} from './services/kkopService';
import { matchReportWithKkop } from './utils/kkopGeoUtils';
import { KkopConfigDocument, KkopSurface } from './types/kkop';
import { cloneDefaultKkopConfig } from './config/defaultKkopConfig';
import type {
  RegulationAuditEntry,
  RegulationDoc,
  RegulationLibraryConfig,
  RegulationModuleTag
} from './types/regulations';
import {
  getCachedRegulationLibraryConfig,
  subscribeToRegulationAuditLogs,
  subscribeToRegulationLibraryConfig,
  subscribeToRegulations
} from './services/regulationService';
import { Sidebar, type AppTab } from './components/Sidebar';
import { LoginPage } from './components/LoginPage';
import {
  applyVehicleChecksToDailyReport,
  extractDateYMDFromReport,
  normalizeShiftCategory
} from './utils/vehicleCheckEngine';
import { useAuth, saveLocalLoginAliases } from './context/AuthContext';
import { useI18n } from './i18n/I18nContext';
import { formatLocaleTime } from './utils/i18nFormat';

const UploadMonthlyReportModal = lazy(() => import('./components/UploadMonthlyReportModal').then(m => ({ default: m.UploadMonthlyReportModal })));
const SecurityAdminModal = lazy(() => import('./components/SecurityAdminModal').then(m => ({ default: m.SecurityAdminModal })));
import { 
  CheckCircle2
} from 'lucide-react';

type WorkspaceTab =
  | 'dashboard'
  | 'patrol'
  | 'occurrence'
  | 'strike'
  | 'vehicle'
  | 'daily-report'
  | 'history'
  | 'wildlife-dashboard'
  | 'analytics-map'
  | 'whmp-risk'
  | 'weather-current'
  | 'weather-metar-taf'
  | 'weather-forecast'
  | 'weather-wind'
  | 'weather-history'
  | 'weather-correlation'
  | 'weather-analytics'
  | 'regulations'
  | 'settings';

const PATH_TO_TAB: Record<string, WorkspaceTab> = {
  '/dashboard': 'dashboard',
  '/reports': 'history',
  '/wor': 'patrol',
  '/whr': 'occurrence',
  '/wsr': 'strike',
  '/vehicle': 'vehicle',
  '/laporan-harian': 'daily-report',
  '/analytics': 'wildlife-dashboard',
  '/analytics/map': 'analytics-map',
  '/whmp-risk': 'whmp-risk',
  '/pustaka-regulasi': 'regulations',
  '/settings': 'settings',
  '/weather': 'weather-current',
  '/weather/current': 'weather-current',
  '/weather/metar-taf': 'weather-metar-taf',
  '/weather/forecast': 'weather-forecast',
  '/weather/wind': 'weather-wind',
  '/weather/history': 'weather-history',
  '/weather/correlation': 'weather-correlation',
  '/weather/early-warning': 'weather-current',
  '/weather/analytics': 'weather-analytics'
};

const TAB_TO_PATH: Record<WorkspaceTab, string> = {
  dashboard: '/dashboard',
  patrol: '/wor',
  occurrence: '/whr',
  strike: '/wsr',
  vehicle: '/vehicle',
  'daily-report': '/laporan-harian',
  history: '/reports',
  'wildlife-dashboard': '/analytics',
  'analytics-map': '/analytics/map',
  'whmp-risk': '/whmp-risk',
  regulations: '/pustaka-regulasi',
  settings: '/settings',
  'weather-current': '/weather/current',
  'weather-metar-taf': '/weather/metar-taf',
  'weather-forecast': '/weather/forecast',
  'weather-wind': '/weather/wind',
  'weather-history': '/weather/history',
  'weather-correlation': '/weather/correlation',
  'weather-analytics': '/weather/analytics'
};

const ROUTE_TITLE_KEYS: Record<string, string> = {
  '/login': 'routes.login',
  '/dashboard': 'routes.dashboard',
  '/reports': 'routes.reports',
  '/admin': 'routes.admin',
  '/settings': 'routes.admin',
  '/wor': 'routes.wor',
  '/whr': 'routes.whr',
  '/wsr': 'routes.wsr',
  '/vehicle': 'routes.vehicle',
  '/laporan-harian': 'routes.dailyReport',
  '/analytics': 'routes.analytics',
  '/analytics/map': 'routes.analytics',
  '/whmp-risk': 'routes.whmpRisk',
  '/pustaka-regulasi': 'routes.regulations',
  '/weather/current': 'routes.weatherCurrent',
  '/weather/metar-taf': 'routes.weatherMetarTaf',
  '/weather/forecast': 'routes.weatherForecast',
  '/weather/wind': 'routes.weatherWind',
  '/weather/history': 'routes.weatherHistory',
  '/weather/correlation': 'routes.weatherCorrelation',
  '/weather/analytics': 'routes.weatherAnalytics'
};

function normalizeRoutePath(pathname: string): string {
  const clean = (pathname || '/').replace(/\/+$/, '');
  return clean === '' ? '/' : clean.toLowerCase();
}

export default function App() {
  const { lang, t } = useI18n();
  const [currentTab, setCurrentTab] = useState<WorkspaceTab>(() => {
    const path = normalizeRoutePath(typeof window !== 'undefined' ? window.location.pathname : '/');
    return PATH_TO_TAB[path] || 'dashboard';
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);

  // Core collections in state (strictly empty until authenticated Firestore sync)
  const [patrolReports, setPatrolReports] = useState<PatrolReport[]>([]);
  const [occurrenceReports, setOccurrenceReports] = useState<OccurrenceReport[]>([]);
  const [strikeReports, setStrikeReports] = useState<WildlifeStrikeReport[]>([]);
  const [vehicleReports, setVehicleReports] = useState<VehicleCheckReport[]>([]);
  const [dailyReports, setDailyReports] = useState<DailyActivityReport[]>([]);
  const [dailyMasterConfig, setDailyMasterConfig] = useState<DailyMasterConfig>(() => getLocalDailyMasterConfig());
  const [recipients, setRecipients] = useState<ManagementRecipient[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [monthlyDocuments, setMonthlyDocuments] = useState<MonthlyReportDocument[]>([]);
  const [isUploadMonthlyModalOpen, setIsUploadMonthlyModalOpen] = useState<boolean>(false);

  // Gemini AI Wildlife Hazard Trend Analysis state
  const [geminiAnalysis, setGeminiAnalysis] = useState<GeminiTrendAnalysis | null>(() => getCachedAnalysis());
  const [isGeminiModalOpen, setIsGeminiModalOpen] = useState<boolean>(false);

  // Enterprise RBAC & Security Context
  const { user, isAuthLoading, isAdmin, isSupervisor, hasPerm } = useAuth();
  const isOnline = useOnlineStatus();
  const [isSearchModalOpen, setIsSearchModalOpen] = useState<boolean>(false);
  const [dataMode, setDataMode] = useState<DashboardDataMode>(() =>
    user?.isTestAccount ? 'simulation' : 'live'
  );
  const [isSecurityAdminModalOpen, setIsSecurityAdminModalOpen] = useState<boolean>(false);
  const [securityAdminTab, setSecurityAdminTab] = useState<'users' | 'twoperson' | 'audit' | 'system' | 'zones' | 'kkop'>('users');
  const [kkopSurfaces, setKkopSurfaces] = useState<KkopSurface[]>(() => getCachedKkopSurfaces().surfaces);
  const [kkopConfig, setKkopConfig] = useState<KkopConfigDocument>(() => getCachedKkopConfig() || cloneDefaultKkopConfig());
  const skipNextPushRef = useRef<boolean>(false);

  useEffect(() => {
    if (!user) return;
    setDataMode(user.isTestAccount ? 'simulation' : 'live');
  }, [user?.id, user?.isTestAccount]);

  const simulationCount = useMemo(
    () =>
      patrolReports.filter((r) => Boolean(r.isTestData)).length +
      occurrenceReports.filter((r) => Boolean(r.isTestData)).length +
      strikeReports.filter((r) => Boolean(r.isTestData)).length +
      vehicleReports.filter((r) => Boolean(r.isTestData)).length +
      dailyReports.filter((r) => Boolean(r.isTestData)).length,
    [patrolReports, occurrenceReports, strikeReports, vehicleReports, dailyReports]
  );

  // Pustaka Regulasi state
  const [regulations, setRegulations] = useState<RegulationDoc[]>([]);
  const [regulationAuditLogs, setRegulationAuditLogs] = useState<RegulationAuditEntry[]>([]);
  const [regulationLibraryConfig, setRegulationLibraryConfig] = useState<RegulationLibraryConfig>(() =>
    getCachedRegulationLibraryConfig()
  );
  const [isAskRegulationOpen, setIsAskRegulationOpen] = useState<boolean>(false);
  const [askRegulationFilter, setAskRegulationFilter] = useState<RegulationModuleTag | 'ALL'>('ALL');
  const [regulationFocusRequest, setRegulationFocusRequest] = useState<{
    regId?: string;
    page?: number;
    key: number;
  } | null>(null);

  const openRegulationInLibrary = (regId?: string, page?: number) => {
    setIsAskRegulationOpen(false);
    setRegulationFocusRequest({ regId, page, key: Date.now() });
    setCurrentTab('regulations');
  };

  const openAskRegulation = (moduleFilter: RegulationModuleTag | 'ALL' = 'ALL') => {
    setAskRegulationFilter(moduleFilter);
    setIsAskRegulationOpen(true);
  };

  // Edit report state
  const [editingItem, setEditingItem] = useState<{
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
    data: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport;
  } | null>(null);

  // Map location prefill state
  const [prefilledLocation, setPrefilledLocation] = useState<{
    latitude: number;
    longitude: number;
    gridLocation: string;
    runwayTaxiway: string;
    lokasi: string;
    distanceFromArpKm: number;
  } | null>(null);

  // Unbacked strike reconciliation period prefill state
  const [prefilledStrikePeriod, setPrefilledStrikePeriod] = useState<{
    year: number;
    monthIndex: number;
    monthName: string;
    suggestedHariTanggal: string;
  } | null>(null);

  // Cloud multi-device synchronization status
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'synced' | 'error'>('connecting');
  const [lastSyncTime, setLastSyncTime] = useState<string>(() => t('app.connecting'));

  // Subscribe to real-time changes across all devices via Firebase Firestore (authenticated only)
  useEffect(() => {
    if (!user) {
      setPatrolReports([]);
      setOccurrenceReports([]);
      setStrikeReports([]);
      setVehicleReports([]);
      setDailyReports([]);
      setRecipients([]);
      setNotificationLogs([]);
      setMonthlyDocuments([]);
      setSyncStatus('connecting');
      setLastSyncTime(t('app.waitingLogin'));
      return;
    }

    let unsubPatrol = () => {};
    let unsubOcc = () => {};
    let unsubStrike = () => {};
    let unsubVehicle = () => {};
    let unsubDaily = () => {};
    let unsubDailyMaster = () => {};
    let unsubRecipients = () => {};
    let unsubLogs = () => {};
    let unsubMonthly = () => {};
    let unsubRosterPersonnel = () => {};

    const scopeUid = user.role === 'WildlifeOfficer' ? user.id : undefined;

    const onSyncError = () => {
      setSyncStatus('error');
      setLastSyncTime(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? t('app.offlineModeCache')
          : t('app.syncDelayedCache')
      );
    };

    const startSync = async () => {
      try {
        const connected = await initializeFirestoreDatabase(isAdmin);
        if (!connected && typeof navigator !== 'undefined' && !navigator.onLine) {
          onSyncError();
        } else {
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }

        unsubPatrol = subscribeToPatrolReports((reports) => {
          setPatrolReports(mergeWithOfflineQueue(reports, user.id, 'patrol'));
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }, onSyncError, scopeUid);

        unsubOcc = subscribeToOccurrenceReports((reports) => {
          setOccurrenceReports(mergeWithOfflineQueue(reports, user.id, 'occurrence'));
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }, onSyncError, scopeUid);

        unsubStrike = subscribeToStrikeReports((reports) => {
          setStrikeReports(mergeWithOfflineQueue(reports, user.id, 'strike'));
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }, onSyncError, scopeUid);

        unsubVehicle = subscribeToVehicleReports((reports) => {
          setVehicleReports(mergeWithOfflineQueue(reports, user.id, 'vehicle'));
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }, onSyncError, scopeUid);

        unsubDaily = subscribeToDailyReports((reports) => {
          setDailyReports(mergeWithOfflineQueue(reports, user.id, 'daily'));
          setSyncStatus('synced');
          setLastSyncTime(formatLocaleTime(new Date(), lang, false));
        }, onSyncError, scopeUid);

        unsubDailyMaster = subscribeToDailyMasterConfig((cfg) => {
          setDailyMasterConfig(cfg);
        }, onSyncError, isAdmin);

        unsubRecipients = subscribeToManagementRecipients((recs) => {
          if (recs.length > 0) {
            setRecipients(recs);
          }
        }, onSyncError);

        unsubLogs = subscribeToNotificationLogs((logs) => {
          setNotificationLogs(logs);
        }, onSyncError, scopeUid);

        if (isAdmin || isSupervisor) {
          unsubMonthly = subscribeToMonthlyDocuments((docs) => {
            setMonthlyDocuments(docs);
          }, onSyncError);
        } else {
          setMonthlyDocuments([]);
        }

        // Real-time synchronization of Active Roster Personnel across all staff devices
        unsubRosterPersonnel = subscribeToActiveRosterPersonnel((personnelMap) => {
          setActiveRosterPersonnel(personnelMap);
        }, onSyncError);
      } catch (err) {
        console.warn('Sinkronisasi cloud beralih ke mode cache lokal:', err);
        onSyncError();
      }
    };

    startSync();

    return () => {
      unsubPatrol();
      unsubOcc();
      unsubStrike();
      unsubVehicle();
      unsubDaily();
      unsubDailyMaster();
      unsubRecipients();
      unsubLogs();
      unsubMonthly();
      unsubRosterPersonnel();
    };
  }, [user?.id, user?.role, isAdmin, isSupervisor]);

  // Subscribe lazily to KKOP surfaces & config for automatic report tagging
  useEffect(() => {
    if (!user?.id) return;
    const unsubKkop = subscribeToKkopLayer((snap) => {
      setKkopSurfaces(snap.surfaces);
      setKkopConfig(snap.config);
    });
    return () => unsubKkop();
  }, [user?.id]);

  // Subscribe to Pustaka Regulasi catalog, library config, and audit logs
  useEffect(() => {
    if (!user?.id) {
      setRegulations([]);
      setRegulationAuditLogs([]);
      return;
    }
    const unsubRegs = subscribeToRegulations((docs) => {
      setRegulations(docs);
    });
    const unsubRegConfig = subscribeToRegulationLibraryConfig((cfg) => {
      setRegulationLibraryConfig(cfg);
    });
    const unsubRegAudit = subscribeToRegulationAuditLogs((logs) => {
      setRegulationAuditLogs(logs);
    });
    return () => {
      unsubRegs();
      unsubRegConfig();
      unsubRegAudit();
    };
  }, [user?.id]);

  // Background sync of NIK / Username login aliases when Administrator is active
  useEffect(() => {
    if (!user?.id || !isAdmin) return;
    const unsubAllow = subscribeToAllowlistUsers((list) => {
      saveLocalLoginAliases(list);
      void authFetch('/api/auth/sync-login-aliases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: list }),
        skipAuthErrorEvent: true
      }).catch(() => {});
    });
    return () => unsubAllow();
  }, [user?.id, isAdmin]);

  // Modal states
  const [isNotifModalOpen, setIsNotifModalOpen] = useState<boolean>(false);
  const [isDutyRosterOpen, setIsDutyRosterOpen] = useState<boolean>(false);
  const [isMonthlyDraftModalOpen, setIsMonthlyDraftModalOpen] = useState<boolean>(false);
  const [dutyRosterInitialTab, setDutyRosterInitialTab] = useState<'calendar' | 'upload' | 'archive'>('calendar');

  const handleOpenDutyRoster = (tab: 'calendar' | 'upload' | 'archive' = 'calendar') => {
    setDutyRosterInitialTab(tab);
    setIsDutyRosterOpen(true);
  };
  const [broadcastReport, setBroadcastReport] = useState<{
    type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE';
    report: any;
  } | null>(null);

  // Document preview modal state
  const [previewData, setPreviewData] = useState<{
    isOpen: boolean;
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
    data: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport | null;
    sequentialDocNumber?: string;
  }>({
    isOpen: false,
    type: 'patrol',
    data: null,
    sequentialDocNumber: undefined
  });

  // Global flash toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dark mode state with persistence (Default: Light Mode as requested)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const storedV2 = localStorage.getItem('whu_theme_mode_v2');
      if (storedV2 !== null) {
        return storedV2 === 'dark';
      }
      localStorage.removeItem('whu_theme_mode');
    } catch {
      // ignore storage errors
    }
    return false; // Always default to Light Mode
  });

  // Desktop sidebar collapse state (230px vs 64px icon mode)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('whu_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('whu_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    try {
      if (isDarkMode) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('whu_theme_mode_v2', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('whu_theme_mode_v2', 'light');
      }
    } catch {
      // ignore storage errors
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode(prev => {
      const next = !prev;
      showToast(next ? t('app.darkModeOn') : t('app.lightModeOn'));
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  // Helper: attach automatic KKOP zone match metadata on coordinate-bearing reports
  const attachKkopMetadata = <T extends { coordinates?: { latitude?: number; longitude?: number } }>(
    report: T
  ): T => {
    const activeSurfaces = kkopSurfaces.length > 0 ? kkopSurfaces : getCachedKkopSurfaces().surfaces;
    const activeVersion = kkopConfig.activeVersion || getCachedKkopConfig().activeVersion || 0;
    if (!report.coordinates || activeSurfaces.length === 0) return report;
    const matched = matchReportWithKkop(report.coordinates, activeSurfaces, activeVersion);
    if (!matched) return report;
    return {
      ...report,
      kkopInfo: matched
    };
  };

  // Auto-flush offline sync queue when network returns or authenticated session starts online
  useEffect(() => {
    if (!user?.id) return;
    let flushing = false;

    const runFlush = async () => {
      if (flushing || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      flushing = true;
      try {
        const result = await flushOfflineSyncQueue(user.id, {
          patrol: savePatrolReportToFirestore,
          occurrence: saveOccurrenceReportToFirestore,
          strike: saveStrikeReportToFirestore,
          vehicle: saveVehicleReportToFirestore,
          daily: saveDailyReportToFirestore,
        });
        if (result.syncedCount > 0) {
          const syncedIds = new Set(result.syncedItems.map((i) => i.id));
          setPatrolReports((prev) =>
            prev.map((r) => (syncedIds.has(r.id) ? { ...r, syncStatus: 'synced' } : r))
          );
          setOccurrenceReports((prev) =>
            prev.map((r) => (syncedIds.has(r.id) ? { ...r, syncStatus: 'synced' } : r))
          );
          setStrikeReports((prev) =>
            prev.map((r) => (syncedIds.has(r.id) ? { ...r, syncStatus: 'synced' } : r))
          );
          setVehicleReports((prev) =>
            prev.map((r) => (syncedIds.has(r.id) ? { ...r, syncStatus: 'synced' } : r))
          );
          setDailyReports((prev) =>
            prev.map((r) => (syncedIds.has(r.id) ? { ...r, syncStatus: 'synced' } : r))
          );
          showToast(t('app.syncFlushed', { count: result.syncedCount }));
          void recordAuditEvent({
            action: 'OFFLINE_SYNC_FLUSH',
            entityType: 'SYSTEM',
            entityId: user.id,
            details: `Sinkronisasi otomatis ${result.syncedCount} laporan tertunda saat kembali online`,
            actorRole: user.role,
          });
        }
      } finally {
        flushing = false;
      }
    };

    void runFlush();
    window.addEventListener('online', runFlush);
    window.addEventListener('whu-force-offline-sync', runFlush);
    return () => {
      window.removeEventListener('online', runFlush);
      window.removeEventListener('whu-force-offline-sync', runFlush);
    };
  }, [user?.id, user?.role]);

  // Google Maps Platform Demo Key Quota Defense listener
  const [isGmpQuotaExceeded, setIsGmpQuotaExceeded] = useState<boolean>(false);
  useEffect(() => {
    const onQuotaExceeded = () => setIsGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

  const enrichReportOwnership = <T extends Record<string, any>>(
    raw: T,
    existing?: T | null,
    isEdit = false
  ): T => {
    if (!user) return raw;
    const rawEmail = isEdit && existing?.createdByEmail ? existing.createdByEmail : user.email;
    return {
      ...raw,
      createdByUid: isEdit && existing?.createdByUid ? existing.createdByUid : user.id,
      createdByEmail: String(rawEmail || '').trim().toLowerCase(),
      createdByName: isEdit && existing?.createdByName ? existing.createdByName : user.fullName,
      createdByPleton: isEdit && existing?.createdByPleton ? existing.createdByPleton : user.pleton,
      isTestData:
        isEdit && typeof existing?.isTestData === 'boolean'
          ? existing.isTestData
          : Boolean(user.isTestAccount),
    };
  };

  const notifyCloudSaveFailure = (code: string, err: unknown) => {
    const details = extractFirestoreErrorText(err).toLowerCase();
    if (details.includes('payload_too_large') || details.includes('exceeds the maximum') || details.includes('document exceeds')) {
      showToast(`Gagal menyimpan ${code}: ukuran dokumen/foto melebihi batas 1 MB. Kurangi jumlah foto lalu coba lagi.`);
      return;
    }
    showToast(t('app.cloudSaveError', { code }));
  };

  const isReportLockedForOfficer = (report?: {
    isDraft?: boolean;
    reportStatusCode?: string;
    validatedAt?: string;
    signatures?: { supervisor?: { signedAt?: string } };
  } | null): boolean => {
    if (!report || report.isDraft) return false;
    return (
      report.reportStatusCode === 'VALIDATED' ||
      Boolean(report.validatedAt) ||
      Boolean(report.signatures?.supervisor?.signedAt)
    );
  };

  // Handlers for saving reports with verified cloud persistence + offline sync fallback
  const handleSavePatrol = async (rawReport: PatrolReport): Promise<boolean> => {
    if (!user) {
      showToast(t('app.sessionInactive'));
      return false;
    }
    if (user.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return false;
    }
    const existing = patrolReports.find((p) => p.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'patrol' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast(t('app.forbiddenOwnOnly'));
      return false;
    }
    if (isEdit && user.role === 'WildlifeOfficer' && isReportLockedForOfficer(existing)) {
      showToast('Laporan sudah disahkan (Tervalidasi) dan dikunci. Hubungi Supervisor atau Administrator untuk koreksi.');
      return false;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const enriched = enrichReportOwnership(withKkop, existing, isEdit);
    const newReport: PatrolReport = {
      ...enriched,
      reportStatusCode: enriched.isDraft
        ? 'DRAFT'
        : existing?.reportStatusCode === 'VALIDATED'
        ? 'VALIDATED'
        : 'PENDING_VERIFICATION'
    };
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'patrol', newReport);
      const localPending: PatrolReport = { ...newReport, syncStatus: 'pending_offline' };
      setPatrolReports((prev) => [localPending, ...prev.filter((p) => p.id !== newReport.id)]);
      setEditingItem(null);
      showToast(t('app.offlineSaved', { code: 'WOR', number: newReport.reportNumber }));
      return true;
    }

    try {
      await savePatrolReportToFirestore(newReport);
      removeOfflineQueuedReport(user.id, 'patrol', newReport.id);
      setPatrolReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((p) => p.id !== newReport.id)]);
      playNotificationSound();
      setEditingItem(null);
      if (newReport.isDraft) {
        showToast(t('app.cloudSavedDraft', { code: 'WOR', number: newReport.reportNumber }));
      } else {
        showToast(
          isEdit
            ? t('app.cloudUpdated', { code: 'WOR', number: newReport.reportNumber })
            : t('app.cloudCreated', { code: 'WOR', number: newReport.reportNumber })
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_PATROL_REPORT' : newReport.isDraft ? 'SAVE_PATROL_DRAFT' : 'CREATE_PATROL_REPORT',
        entityType: 'PATROL_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
      return true;
    } catch (err) {
      console.error('Error saving patrol to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'patrol', newReport);
        setPatrolReports((prev) => [
          { ...newReport, syncStatus: 'pending_offline' },
          ...prev.filter((p) => p.id !== newReport.id),
        ]);
        setEditingItem(null);
        showToast(t('app.offlineDisconnectedSaved', { code: 'WOR', number: newReport.reportNumber }));
        return true;
      }
      notifyCloudSaveFailure('WOR', err);
      return false;
    }
  };

  const handleSaveOccurrence = async (rawReport: OccurrenceReport): Promise<boolean> => {
    if (!user) {
      showToast(t('app.sessionInactive'));
      return false;
    }
    if (user.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return false;
    }
    const existing = occurrenceReports.find((o) => o.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'occurrence' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast(t('app.forbiddenOwnOnly'));
      return false;
    }
    if (isEdit && user.role === 'WildlifeOfficer' && isReportLockedForOfficer(existing)) {
      showToast('Laporan sudah disahkan (Tervalidasi) dan dikunci. Hubungi Supervisor atau Administrator untuk koreksi.');
      return false;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const enriched = enrichReportOwnership(withKkop, existing, isEdit);
    const newReport: OccurrenceReport = {
      ...enriched,
      reportStatusCode: enriched.isDraft
        ? 'DRAFT'
        : existing?.reportStatusCode === 'VALIDATED'
        ? 'VALIDATED'
        : enriched.reportStatusCode || 'PENDING_VERIFICATION'
    };
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'occurrence', newReport);
      setOccurrenceReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((o) => o.id !== newReport.id),
      ]);
      setEditingItem(null);
      setPrefilledLocation(null);
      showToast(t('app.offlineSaved', { code: 'WHR', number: newReport.reportNumber }));
      return true;
    }

    try {
      await saveOccurrenceReportToFirestore(newReport);
      removeOfflineQueuedReport(user.id, 'occurrence', newReport.id);
      setOccurrenceReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((o) => o.id !== newReport.id)]);
      playNotificationSound();
      setEditingItem(null);
      setPrefilledLocation(null);
      if (newReport.isDraft) {
        showToast(t('app.cloudSavedDraft', { code: 'WHR', number: newReport.reportNumber }));
      } else {
        showToast(
          isEdit
            ? t('app.cloudUpdated', { code: 'WHR', number: newReport.reportNumber })
            : t('app.cloudCreated', { code: 'WHR', number: newReport.reportNumber })
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_OCCURRENCE_REPORT' : newReport.isDraft ? 'SAVE_OCCURRENCE_DRAFT' : 'CREATE_OCCURRENCE_REPORT',
        entityType: 'OCCURRENCE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
      return true;
    } catch (err) {
      console.error('Error saving occurrence to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'occurrence', newReport);
        setOccurrenceReports((prev) => [
          { ...newReport, syncStatus: 'pending_offline' },
          ...prev.filter((o) => o.id !== newReport.id),
        ]);
        setEditingItem(null);
        setPrefilledLocation(null);
        showToast(t('app.offlineDisconnectedSaved', { code: 'WHR', number: newReport.reportNumber }));
        return true;
      }
      notifyCloudSaveFailure('WHR', err);
      return false;
    }
  };

  const handleSaveStrike = async (rawReport: WildlifeStrikeReport): Promise<boolean> => {
    if (!user) {
      showToast(t('app.sessionInactive'));
      return false;
    }
    if (user.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return false;
    }
    const existing = strikeReports.find((s) => s.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'strike' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast(t('app.forbiddenOwnOnly'));
      return false;
    }
    if (isEdit && user.role === 'WildlifeOfficer' && isReportLockedForOfficer(existing)) {
      showToast('Laporan sudah disahkan (Tervalidasi) dan dikunci. Hubungi Supervisor atau Administrator untuk koreksi.');
      return false;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const enriched = enrichReportOwnership(withKkop, existing, isEdit);
    const newReport: WildlifeStrikeReport = {
      ...enriched,
      reportStatusCode: enriched.isDraft
        ? 'DRAFT'
        : existing?.reportStatusCode === 'VALIDATED'
        ? 'VALIDATED'
        : enriched.reportStatusCode || 'PENDING_VERIFICATION'
    };
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'strike', newReport);
      setStrikeReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((s) => s.id !== newReport.id),
      ]);
      setEditingItem(null);
      setPrefilledLocation(null);
      showToast(t('app.offlineSaved', { code: 'WSR', number: newReport.reportNumber }));
      return true;
    }

    try {
      await saveStrikeReportToFirestore(newReport);
      removeOfflineQueuedReport(user.id, 'strike', newReport.id);
      setStrikeReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((s) => s.id !== newReport.id)]);
      playNotificationSound();
      setEditingItem(null);
      setPrefilledLocation(null);
      setPrefilledStrikePeriod(null);

      if (!isEdit && !newReport.isDraft) {
        setBroadcastReport({
          type: 'STRIKE',
          report: newReport
        });
        setIsNotifModalOpen(true);
      }

      if (newReport.isDraft) {
        showToast(t('app.cloudSavedDraft', { code: 'WSR', number: newReport.reportNumber }));
      } else {
        showToast(
          isEdit
            ? t('app.cloudUpdated', { code: 'WSR', number: newReport.reportNumber })
            : t('app.cloudCreated', { code: 'WSR', number: newReport.reportNumber })
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_STRIKE_REPORT' : newReport.isDraft ? 'SAVE_STRIKE_DRAFT' : 'CREATE_STRIKE_REPORT',
        entityType: 'STRIKE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
      return true;
    } catch (err) {
      console.error('Error saving strike to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'strike', newReport);
        setStrikeReports((prev) => [
          { ...newReport, syncStatus: 'pending_offline' },
          ...prev.filter((s) => s.id !== newReport.id),
        ]);
        setEditingItem(null);
        setPrefilledLocation(null);
        showToast(t('app.offlineDisconnectedSaved', { code: 'WSR', number: newReport.reportNumber }));
        return true;
      }
      notifyCloudSaveFailure('WSR', err);
      return false;
    }
  };

  const handleSaveVehicle = async (rawReport: VehicleCheckReport): Promise<boolean> => {
    if (!user) {
      showToast(t('app.sessionInactive'));
      return false;
    }
    if (user.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return false;
    }
    const existing = vehicleReports.find((v) => v.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'vehicle' && editingItem.data.id === rawReport.id;
    const isRevision = Boolean(existing && !existing.isDraft && !rawReport.isDraft);
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast(t('app.forbiddenOwnOnly'));
      return false;
    }
    if (isEdit && user.role === 'WildlifeOfficer' && isReportLockedForOfficer(existing)) {
      showToast('Laporan sudah disahkan (Tervalidasi) dan dikunci. Hubungi Supervisor atau Administrator untuk koreksi.');
      return false;
    }

    const newReport = enrichReportOwnership(rawReport, existing, isEdit);
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'vehicle', newReport);
      setVehicleReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((v) => v.id !== newReport.id),
      ]);
      setEditingItem(null);
      showToast(t('app.offlineSaved', { code: 'VEH', number: newReport.reportNumber }));
      return true;
    }

    try {
      await saveVehicleReportToFirestore(newReport);
      removeOfflineQueuedReport(user.id, 'vehicle', newReport.id);
      setVehicleReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((v) => v.id !== newReport.id)]);
      playNotificationSound();
      setEditingItem(null);

      if (newReport.isDraft) {
        showToast(t('app.cloudSavedDraft', { code: 'VEH', number: newReport.reportNumber }));
      } else {
        showToast(
          isRevision
            ? `Revisi #${newReport.revisionNumber || 1} dokumen ${newReport.reportNumber} tersimpan.`
            : isEdit
            ? t('app.cloudUpdated', { code: 'VEH', number: newReport.reportNumber })
            : t('app.cloudCreated', { code: 'VEH', number: newReport.reportNumber })
        );
      }
      void recordAuditEvent({
        action: isRevision
          ? 'REVISE_VEHICLE_REPORT'
          : isEdit
          ? 'UPDATE_VEHICLE_REPORT'
          : newReport.isDraft
          ? 'SAVE_VEHICLE_DRAFT'
          : 'CREATE_VEHICLE_REPORT',
        entityType: 'VEHICLE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.alasanRevisi ? ` | Alasan: ${newReport.alasanRevisi}` : ''}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });

      // Auto-sync finalized VehicleCheckReport into matching DailyActivityReport(s) for same date + shift
      if (!newReport.isDraft) {
        try {
          const targetDate = extractDateYMDFromReport(newReport);
          const targetShift = normalizeShiftCategory(newReport.dinas);
          if (targetDate && targetShift) {
            const updatedVehicleList = [newReport, ...vehicleReports.filter((v) => v.id !== newReport.id)];
            const matchingDaily = dailyReports.filter(
              (dr) => dr.tanggal === targetDate && normalizeShiftCategory(dr.dinas) === targetShift
            );
            for (const dr of matchingDaily) {
              const shiftVehicles = updatedVehicleList.filter(
                (v) => !v.isDraft && extractDateYMDFromReport(v) === dr.tanggal && normalizeShiftCategory(v.dinas) === targetShift
              );
              const { updated, syncedUnits } = applyVehicleChecksToDailyReport(dr, shiftVehicles, dailyMasterConfig);
              if (syncedUnits.length > 0) {
                const stamped = { ...updated, updatedAt: new Date().toISOString() };
                await saveDailyReportToFirestore(stamped);
                setDailyReports((prev) => prev.map((d) => (d.id === stamped.id ? stamped : d)));
              }
            }
          }
        } catch (syncDailyErr) {
          console.warn('Vehicle saved, but auto-sync into Daily Report skipped:', syncDailyErr);
        }
      }
      return true;
    } catch (err) {
      console.error('Error saving vehicle report to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'vehicle', newReport);
        setVehicleReports((prev) => [
          { ...newReport, syncStatus: 'pending_offline' },
          ...prev.filter((v) => v.id !== newReport.id),
        ]);
        setEditingItem(null);
        showToast(t('app.offlineDisconnectedSaved', { code: 'VEH', number: newReport.reportNumber }));
        return true;
      }
      notifyCloudSaveFailure('VEH', err);
      return false;
    }
  };

  const handleSaveDailyReport = async (rawReport: DailyActivityReport, isEdit: boolean): Promise<boolean> => {
    if (!user) {
      showToast(t('app.sessionInactive'));
      return false;
    }
    if (user.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return false;
    }
    const existing = dailyReports.find((r) => r.id === rawReport.id);
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast(t('app.forbiddenOwnOnly'));
      return false;
    }

    const newReport = enrichReportOwnership(
      { ...rawReport, updatedAt: new Date().toISOString() },
      existing,
      isEdit
    );
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'daily', newReport);
      setDailyReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((d) => d.id !== newReport.id),
      ]);
      showToast(t('app.offlineSaved', { code: 'LKH', number: newReport.reportNumber }));
      return true;
    }

    try {
      await saveDailyReportToFirestore(newReport);
      removeOfflineQueuedReport(user.id, 'daily', newReport.id);
      setDailyReports((prev) => [
        { ...newReport, syncStatus: 'synced' },
        ...prev.filter((d) => d.id !== newReport.id),
      ]);
      playNotificationSound();
      if (newReport.isDraft) {
        showToast(t('app.cloudSavedDraft', { code: 'LKH', number: newReport.reportNumber }));
      } else {
        showToast(
          isEdit
            ? t('app.cloudUpdated', { code: 'LKH', number: newReport.reportNumber })
            : t('app.cloudCreated', { code: 'LKH', number: newReport.reportNumber })
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_DAILY_REPORT' : newReport.isDraft ? 'SAVE_DAILY_DRAFT' : 'CREATE_DAILY_REPORT',
        entityType: 'DAILY_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
      return true;
    } catch (err) {
      console.error('Error saving daily report to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'daily', newReport);
        setDailyReports((prev) => [
          { ...newReport, syncStatus: 'pending_offline' },
          ...prev.filter((d) => d.id !== newReport.id),
        ]);
        showToast(t('app.offlineDisconnectedSaved', { code: 'LKH', number: newReport.reportNumber }));
        return true;
      }
      notifyCloudSaveFailure('LKH', err);
      return false;
    }
  };

  const handleDeleteDailyReport = async (id: string, reportNumber: string) => {
    if (!user || !isAdmin) {
      showToast(t('app.deleteAdminOnly'));
      return;
    }
    try {
      setDailyReports((prev) => prev.filter((d) => d.id !== id));
      await deleteDailyReportFromFirestore(id);
      void recordAuditEvent({
        action: 'DELETE_DAILY_REPORT',
        entityType: 'DAILY_REPORT',
        entityId: id,
        details: `Hapus laporan harian ${reportNumber}`,
        actorRole: user.role,
      });
      showToast(t('app.deleteSuccess', { number: reportNumber }));
      playNotificationSound();
    } catch (error) {
      console.error('Error deleting daily report:', error);
      showToast(
        t('app.deleteFailed', {
          number: reportNumber,
          detail: error instanceof Error ? error.message : t('errors.UNKNOWN_ERROR'),
        })
      );
    }
  };

  const handleSaveDailyMasterConfig = async (nextConfig: DailyMasterConfig) => {
    if (!user || !isAdmin) {
      showToast(t('app.dailyMasterForbidden'));
      return;
    }
    try {
      const saved = await saveDailyMasterConfigToFirestore(nextConfig, user.fullName || user.email);
      setDailyMasterConfig(saved);
      void recordAuditEvent({
        action: 'UPDATE_DAILY_MASTER_CONFIG',
        entityType: 'DAILY_MASTER_CONFIG',
        entityId: saved.id,
        details: `Perbarui Data Master Laporan Harian v${saved.version}`,
        actorRole: user.role,
      });
      showToast(t('app.dailyMasterSaved', { version: saved.version }));
      playNotificationSound();
    } catch (err) {
      console.error('Error saving daily master config:', err);
      showToast(t('app.dailyMasterError'));
    }
  };

  // Handler for saving digital signature / Supervisor / Department Head sign-off
  const handleSaveReportSignature = async (
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle',
    reportId: string,
    roleKey: 'officer' | 'receiver' | 'supervisor',
    signature: OfficerDigitalSignature
  ) => {
    if (!user) return;
    const isDeptHeadActor =
      isAdmin || /department\s*head|dept\.?\s*head|kepala\s*departemen/i.test(user.jabatan || '');

    if (roleKey === 'supervisor') {
      if (type === 'patrol' && !isDeptHeadActor) {
        showToast('Validasi WOR ("Tervalidasi") hanya dapat disetujui oleh Department Head.');
        return;
      }
      if (type !== 'patrol' && !isAdmin && !isSupervisor) {
        showToast(t('app.signatureSupervisorOnly'));
        return;
      }
    }

    let updatedReport: any = null;

    try {
      if (type === 'patrol') {
        const target = patrolReports.find((p) => p.id === reportId);
        if (target) {
          updatedReport = {
            ...target,
            signatures: { ...target.signatures, [roleKey]: signature },
            ...(roleKey === 'supervisor'
              ? {
                  reportStatusCode: 'VALIDATED' as const,
                  validatedBy: signature.signerName,
                  validatedByNip: signature.signerNipp || '',
                  validatedAt: signature.signedAt,
                  updatedAt: new Date().toISOString()
                }
              : {})
          };
          await savePatrolReportToFirestore(updatedReport);
          setPatrolReports((prev) => prev.map((p) => (p.id === reportId ? updatedReport : p)));
        }
      } else if (type === 'occurrence') {
        const target = occurrenceReports.find((o) => o.id === reportId);
        if (target) {
          updatedReport = {
            ...target,
            signatures: { ...target.signatures, [roleKey]: signature },
            ...(roleKey === 'supervisor'
              ? {
                  reportStatusCode: 'VALIDATED' as const,
                  validatedBy: signature.signerName,
                  validatedByNip: signature.signerNipp || '',
                  validatedAt: signature.signedAt,
                  updatedAt: new Date().toISOString()
                }
              : {})
          };
          await saveOccurrenceReportToFirestore(updatedReport);
          setOccurrenceReports((prev) => prev.map((o) => (o.id === reportId ? updatedReport : o)));
        }
      } else if (type === 'strike') {
        const target = strikeReports.find((s) => s.id === reportId);
        if (target) {
          updatedReport = {
            ...target,
            signatures: { ...target.signatures, [roleKey]: signature },
            ...(roleKey === 'supervisor'
              ? {
                  reportStatusCode: 'VALIDATED' as const,
                  validatedBy: signature.signerName,
                  validatedByNip: signature.signerNipp || '',
                  validatedAt: signature.signedAt,
                  updatedAt: new Date().toISOString()
                }
              : {})
          };
          await saveStrikeReportToFirestore(updatedReport);
          setStrikeReports((prev) => prev.map((s) => (s.id === reportId ? updatedReport : s)));
        }
      } else if (type === 'vehicle') {
        const target = vehicleReports.find((v) => v.id === reportId);
        if (target) {
          updatedReport = { ...target, signatures: { ...target.signatures, [roleKey]: signature } };
          await saveVehicleReportToFirestore(updatedReport);
          setVehicleReports((prev) => prev.map((v) => (v.id === reportId ? updatedReport : v)));
        }
      }
    } catch (err) {
      console.error('Error saving signature to Firestore:', err);
      notifyCloudSaveFailure('TTD', err);
      return;
    }

    if (previewData.isOpen && previewData.data && previewData.data.id === reportId) {
      setPreviewData((prev) => ({
        ...prev,
        data: prev.data
          ? {
              ...prev.data,
              signatures: {
                ...prev.data.signatures,
                [roleKey]: signature
              },
              ...(roleKey === 'supervisor' && (type === 'patrol' || type === 'occurrence' || type === 'strike')
                ? {
                    reportStatusCode: 'VALIDATED',
                    validatedBy: signature.signerName,
                    validatedByNip: signature.signerNipp || '',
                    validatedAt: signature.signedAt
                  }
                : {})
            }
          : null
      }));
    }

    void recordAuditEvent({
      action: roleKey === 'supervisor' ? 'APPROVE_REPORT_SUPERVISOR' : 'SIGN_REPORT',
      entityType: type.toUpperCase(),
      entityId: reportId,
      details: `Disahkan (${roleKey}) oleh ${signature.signerName}`,
      actorRole: user.role,
    });

    showToast(t('app.signatureSaved', { role: roleKey.toUpperCase() }));
    playNotificationSound();
  };

  // Handlers for monthly report documents archive (PDF & Word) — Supervisor & Admin only
  const handleSaveMonthlyDocument = async (newDoc: MonthlyReportDocument) => {
    if (!user || (!isAdmin && !isSupervisor)) {
      showToast(t('app.monthlyArchiveForbidden'));
      return;
    }
    const enrichedDoc: MonthlyReportDocument = {
      ...newDoc,
      createdByUid: user.id,
      isTestData: Boolean(user.isTestAccount),
    };
    setMonthlyDocuments((prev) => [enrichedDoc, ...prev.filter((d) => d.id !== enrichedDoc.id)]);
    showToast(t('app.monthlyArchived', { title: enrichedDoc.title, fileName: enrichedDoc.fileName }));
    playNotificationSound();
    try {
      await saveMonthlyDocumentToFirestore(enrichedDoc);
      void recordAuditEvent({
        action: 'SAVE_MONTHLY_DOCUMENT',
        entityType: 'MONTHLY_DOCUMENT',
        entityId: enrichedDoc.id,
        details: enrichedDoc.title,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error saving monthly document to Firestore:', err);
    }
  };

  const handleDeleteMonthlyDocument = async (id: string, title: string) => {
    if (!user || !isAdmin) {
      showToast(t('app.monthlyDeleteForbidden'));
      return;
    }
    setMonthlyDocuments((prev) => prev.filter((d) => d.id !== id));
    showToast(t('app.monthlyDeleted', { title }));
    try {
      await deleteMonthlyDocumentFromFirestore(id);
      void recordAuditEvent({
        action: 'DELETE_MONTHLY_DOCUMENT',
        entityType: 'MONTHLY_DOCUMENT',
        entityId: id,
        details: title,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error deleting monthly document from Firestore:', err);
    }
  };

  // Handler for editing an existing report
  const handleEditReport = (
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', 
    report: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport
  ) => {
    if (user?.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return;
    }
    if (user?.role === 'WildlifeOfficer' && isReportLockedForOfficer(report)) {
      showToast('Laporan sudah disahkan (Tervalidasi) dan dikunci untuk petugas. Hubungi Supervisor atau Administrator untuk koreksi.');
      return;
    }
    setEditingItem({ type, data: report });
    setCurrentTab(type);
    showToast(t('app.openingEditMode', { number: report.reportNumber }));
  };

  const handleCancelEdit = () => {
    setEditingItem(null);
    setPrefilledLocation(null);
    setPrefilledStrikePeriod(null);
  };

  const handleCreateReportWithLocation = (type: 'occurrence' | 'strike', locationData: {
    latitude: number;
    longitude: number;
    gridLocation: string;
    runwayTaxiway: string;
    lokasi: string;
    distanceFromArpKm: number;
  }) => {
    if (user?.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return;
    }
    setEditingItem(null);
    setPrefilledStrikePeriod(null);
    setPrefilledLocation(locationData);
    setCurrentTab(type);
    showToast(
      t('app.openingFormAtLocation', {
        formName: type === 'occurrence' ? 'WHR — Wildlife Hazard Report' : 'WSR — Wildlife Strike Report',
        area: locationData.runwayTaxiway
      })
    );
  };

  const handleCreateStrikeForPeriod = (prefill: {
    year: number;
    monthIndex: number;
    monthName: string;
    suggestedHariTanggal: string;
  }) => {
    if (user?.role === 'Viewer') {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return;
    }
    setEditingItem(null);
    setPrefilledLocation(null);
    setPrefilledStrikePeriod(prefill);
    setCurrentTab('strike');
    showToast(`Membuka form WSR untuk melengkapi data bulan ${prefill.monthName} ${prefill.year}`);
  };

  // Open Broadcast modal helper
  const handleOpenBroadcast = (
    type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE',
    report: any
  ) => {
    setBroadcastReport({ type, report });
    setIsNotifModalOpen(true);
  };

  // Handle Preview Document
  const handlePreviewReport = (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', id: string) => {
    let foundData: any = null;
    let listForSeq: any[] = [];
    if (type === 'patrol') {
      foundData = patrolReports.find(p => p.id === id);
      listForSeq = patrolReports;
    } else if (type === 'occurrence') {
      foundData = occurrenceReports.find(o => o.id === id);
      listForSeq = occurrenceReports;
    } else if (type === 'strike') {
      foundData = strikeReports.find(s => s.id === id);
      listForSeq = strikeReports;
    } else {
      foundData = vehicleReports.find(v => v.id === id);
      listForSeq = vehicleReports;
    }

    if (foundData) {
      const seqDocNum = getChronologicalDocNumber(
        foundData,
        listForSeq,
        type === 'patrol' ? 'WOR' : getReportPrefix(type)
      );
      setPreviewData({
        isOpen: true,
        type: type as any,
        data: foundData,
        sequentialDocNumber: seqDocNum
      });
    }
  };

  const handleAddNotificationLog = async (log: NotificationLog) => {
    setNotificationLogs(prev => [log, ...prev]);
    try {
      await saveNotificationLogToFirestore(log);
    } catch (err) {
      console.error('Error saving log to Firestore:', err);
    }
  };

  const handleUpdateRecipients = async (newRecipients: ManagementRecipient[]) => {
    setRecipients(newRecipients);
    try {
      await saveRecipientsToFirestore(newRecipients);
    } catch (err) {
      console.error('Error updating recipients in Firestore:', err);
    }
  };

  // Handler for Admin deletion of reports (strictly Administrator only)
  const handleDeleteReport = async (
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', 
    id: string, 
    reportNumber: string
  ) => {
    if (!user || !isAdmin) {
      showToast(t('app.deleteAdminOnly'));
      return;
    }
    try {
      if (type === 'patrol') {
        setPatrolReports(prev => prev.filter(p => p.id !== id));
        await deletePatrolReportFromFirestore(id);
      } else if (type === 'occurrence') {
        setOccurrenceReports(prev => prev.filter(o => o.id !== id));
        await deleteOccurrenceReportFromFirestore(id);
      } else if (type === 'strike') {
        setStrikeReports(prev => prev.filter(s => s.id !== id));
        await deleteStrikeReportFromFirestore(id);
      } else if (type === 'vehicle') {
        setVehicleReports(prev => prev.filter(v => v.id !== id));
        await deleteVehicleReportFromFirestore(id);
      }

      void recordAuditEvent({
        action: 'DELETE_REPORT',
        entityType: type.toUpperCase(),
        entityId: id,
        details: `Hapus laporan ${reportNumber}`,
        actorRole: user.role,
      });

      showToast(t('app.deleteSuccess', { number: reportNumber }));
      playNotificationSound();
    } catch (error) {
      console.error('Error deleting report:', error);
      showToast(
        t('app.deleteFailed', {
          number: reportNumber,
          detail: error instanceof Error ? error.message : t('errors.UNKNOWN_ERROR')
        })
      );
    }
  };

  const handleExportAllExcelGuarded = () => {
    if (!isAdmin && !isSupervisor) {
      showToast(t('app.exportExcelForbidden'));
      return;
    }
    const cleanPatrols = patrolReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanOccurrences = occurrenceReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanStrikes = strikeReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanVehicles = vehicleReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    exportAllToExcel(cleanPatrols, cleanOccurrences, cleanStrikes, cleanVehicles, lang);
    if (user) {
      void recordAuditEvent({
        action: 'EXPORT_ALL_EXCEL',
        entityType: 'REPORT_EXPORT',
        entityId: 'ALL_COLLECTIONS',
        details: `Ekspor Excel penuh (${cleanPatrols.length + cleanOccurrences.length + cleanStrikes.length + cleanVehicles.length} baris)`,
        actorRole: user.role,
      });
    }
  };

  // Helper to open /admin safely with RBAC enforcement
  const handleOpenAdminPanel = (tab: 'users' | 'twoperson' | 'audit' | 'system' | 'zones' | 'kkop' = 'users') => {
    if (!hasPerm('Users.Manage')) {
      showToast(t('app.adminPanelForbidden'));
      return;
    }
    setSecurityAdminTab(tab);
    setIsSecurityAdminModalOpen(true);
  };

  // Protected URL Routing & Authentication Redirect Guard
  useEffect(() => {
    if (isAuthLoading) return;

    const currentPath = normalizeRoutePath(window.location.pathname);

    if (!user) {
      // Save intended internal path so user returns there after login
      const isProtectedRoute = currentPath === '/admin' || Boolean(PATH_TO_TAB[currentPath]);
      if (isProtectedRoute) {
        try {
          sessionStorage.setItem('whms_redirect_after_login', currentPath);
        } catch {}
      }
      setIsSecurityAdminModalOpen(false);
      if (currentPath !== '/login') {
        window.history.replaceState({}, '', '/login');
      }
      document.title = t(ROUTE_TITLE_KEYS['/login']);
      return;
    }

    // Authenticated: resolve pending post-login destination or direct deep link
    let pendingPath: string | null = null;
    try {
      pendingPath = sessionStorage.getItem('whms_redirect_after_login');
    } catch {}

    const targetInitialPath =
      (currentPath === '/' || currentPath === '/login') && pendingPath
        ? normalizeRoutePath(pendingPath)
        : currentPath;

    if (pendingPath) {
      try {
        sessionStorage.removeItem('whms_redirect_after_login');
      } catch {}
    }

    if (targetInitialPath === '/admin') {
      if (hasPerm('Users.Manage')) {
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(true);
        if (window.location.pathname !== '/admin') {
          window.history.replaceState({}, '', '/admin');
        }
        document.title = t(ROUTE_TITLE_KEYS['/admin']);
      } else {
        showToast(t('errors.AUTH_FORBIDDEN'));
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(false);
        setCurrentTab('dashboard');
        window.history.replaceState({}, '', '/dashboard');
        document.title = t(ROUTE_TITLE_KEYS['/dashboard']);
      }
      return;
    }

    if (PATH_TO_TAB[targetInitialPath]) {
      const mappedTab = PATH_TO_TAB[targetInitialPath];
      if (mappedTab === 'settings' && !hasPerm('Users.Manage')) {
        showToast(t('errors.AUTH_FORBIDDEN'));
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(false);
        setCurrentTab('dashboard');
        window.history.replaceState({}, '', '/dashboard');
        document.title = t(ROUTE_TITLE_KEYS['/dashboard']);
        return;
      }
      const canonicalPath = TAB_TO_PATH[mappedTab];
      skipNextPushRef.current = true;
      setIsSecurityAdminModalOpen(false);
      setCurrentTab(mappedTab);
      if (window.location.pathname !== canonicalPath) {
        window.history.replaceState({}, '', canonicalPath);
      }
      document.title = t(ROUTE_TITLE_KEYS[canonicalPath] || ROUTE_TITLE_KEYS['/dashboard']);
      return;
    }

    // Default authenticated landing route -> /dashboard
    skipNextPushRef.current = true;
    setCurrentTab('dashboard');
    window.history.replaceState({}, '', '/dashboard');
    document.title = t(ROUTE_TITLE_KEYS['/dashboard']);
  }, [user?.id, user?.role, isAuthLoading, t]);

  // Keep browser URL & document.title synced with current tab / admin modal
  useEffect(() => {
    if (isAuthLoading || !user) return;

    const targetPath = isSecurityAdminModalOpen ? '/admin' : TAB_TO_PATH[currentTab];
    const currentPath = normalizeRoutePath(window.location.pathname);

    if (currentPath !== targetPath) {
      if (skipNextPushRef.current) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    skipNextPushRef.current = false;
    document.title = t(ROUTE_TITLE_KEYS[targetPath] || 'meta.appTitle');
  }, [currentTab, isSecurityAdminModalOpen, user?.id, isAuthLoading, t, lang]);

  // Handle browser Back/Forward navigation cleanly
  useEffect(() => {
    const handlePopState = () => {
      const nextPath = normalizeRoutePath(window.location.pathname);

      if (!user) {
        if (nextPath !== '/login') {
          window.history.replaceState({}, '', '/login');
        }
        document.title = t(ROUTE_TITLE_KEYS['/login']);
        return;
      }

      if (nextPath === '/admin') {
        if (hasPerm('Users.Manage')) {
          skipNextPushRef.current = true;
          setIsSecurityAdminModalOpen(true);
        } else {
          showToast(t('errors.AUTH_FORBIDDEN'));
          window.history.replaceState({}, '', '/dashboard');
          skipNextPushRef.current = true;
          setIsSecurityAdminModalOpen(false);
          setCurrentTab('dashboard');
        }
        return;
      }

      if (PATH_TO_TAB[nextPath]) {
        const mappedTab = PATH_TO_TAB[nextPath];
        if (mappedTab === 'settings' && !hasPerm('Users.Manage')) {
          showToast(t('errors.AUTH_FORBIDDEN'));
          window.history.replaceState({}, '', '/dashboard');
          skipNextPushRef.current = true;
          setIsSecurityAdminModalOpen(false);
          setCurrentTab('dashboard');
          return;
        }
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(false);
        setCurrentTab(mappedTab);
        return;
      }

      // Prevent returning to /login while authenticated
      window.history.replaceState({}, '', '/dashboard');
      skipNextPushRef.current = true;
      setIsSecurityAdminModalOpen(false);
      setCurrentTab('dashboard');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user, hasPerm, t]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 font-sans">
        <div className="w-10 h-10 border-4 border-sky-500/30 border-t-sky-400 rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold tracking-wide text-white">{t('login.systemTitle')}</p>
        <p className="text-xs text-sky-300/80 mt-1">{t('app.verifyingSession')}</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const handleToggleDataMode = (mode: DashboardDataMode) => {
    setDataMode(mode);
    showToast(
      mode === 'simulation'
        ? 'Mode Simulasi aktif — menampilkan data uji coba.'
        : 'Mode Live aktif — menampilkan data operasional resmi.'
    );
  };

  const handleTabSelect = (tab: AppTab) => {
    if (tab === 'notifications') {
      setBroadcastReport(null);
      setIsNotifModalOpen(true);
      return;
    }
    if (tab === 'settings' && !hasPerm('Users.Manage')) {
      showToast(t('errors.AUTH_FORBIDDEN'));
      return;
    }
    if (
      user?.role === 'Viewer' &&
      (tab === 'patrol' || tab === 'occurrence' || tab === 'strike' || tab === 'vehicle' || tab === 'daily-report')
    ) {
      showToast('Akun Viewer hanya memiliki akses baca-saja.');
      return;
    }
    if (editingItem && tab !== editingItem.type) {
      setEditingItem(null);
    }
    setCurrentTab(tab as WorkspaceTab);
  };

  const isReportsHubTab =
    currentTab === 'history' ||
    currentTab === 'patrol' ||
    currentTab === 'occurrence' ||
    currentTab === 'strike' ||
    currentTab === 'daily-report';

  const isAnalyticsHubTab =
    currentTab === 'wildlife-dashboard' ||
    currentTab === 'analytics-map' ||
    currentTab === 'whmp-risk' ||
    currentTab.startsWith('weather-');

  return (
    <div className="min-h-screen bg-[var(--bg-page)] flex font-sans text-[var(--text-primary)] transition-colors duration-200">
      {/* Toast alert */}
      {toastMessage && (
        <div className="fixed top-18 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-teal-500/30 flex items-center space-x-3 text-xs animate-in fade-in slide-in-from-top-3">
          <div className="p-1 rounded bg-teal-500 text-slate-950">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold">{t('app.systemToastTitle')}</p>
            <p className="text-slate-300 text-[11px]">{toastMessage}</p>
          </div>
        </div>
      )}

      {/* Left Sidebar Navigation (Max 6 items, Desktop collapsible + Mobile slide-over) */}
      <Sidebar
        activeTab={currentTab}
        setActiveTab={handleTabSelect}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen pb-16 lg:pb-0">
        {isGmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Dark Navy Header */}
        <Header
          activeTab={currentTab}
          setActiveTab={handleTabSelect}
          unreadCount={notificationLogs.length}
          onOpenSearch={() => setIsSearchModalOpen(true)}
          onOpenNotifications={() => {
            setBroadcastReport(null);
            setIsNotifModalOpen(true);
          }}
          onExportAllExcel={handleExportAllExcelGuarded}
          isAdmin={isAdmin}
          onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
          onOpenUploadRoster={isAdmin || isSupervisor ? () => handleOpenDutyRoster('upload') : undefined}
          onOpenGeminiAnalytics={() => setIsGeminiModalOpen(true)}
          onOpenAskRegulation={() => openAskRegulation('ALL')}
          onOpenMonthlyDraft={isAdmin || isSupervisor ? () => setIsMonthlyDraftModalOpen(true) : undefined}
          onOpenSecurityAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('users') : undefined}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(prev => !prev)}
          syncStatus={syncStatus}
          lastSyncTime={lastSyncTime}
          isOnline={isOnline}
          dataMode={dataMode}
          onToggleDataMode={handleToggleDataMode}
          simulationCount={simulationCount}
        />

      {/* Main View Area with Tab Transitions */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 lg:p-6">
        {isReportsHubTab && (
          <LaporanHubBar
            activeTab={currentTab}
            onSelectTab={handleTabSelect}
            onOpenSearch={() => setIsSearchModalOpen(true)}
            onOpenMonthlyDraft={isAdmin || isSupervisor ? () => setIsMonthlyDraftModalOpen(true) : undefined}
            onOpenUploadMonthly={isAdmin || isSupervisor ? () => setIsUploadMonthlyModalOpen(true) : undefined}
          />
        )}

        {isAnalyticsHubTab && (
          <AnalitikHubBar
            activeTab={currentTab}
            onSelectTab={handleTabSelect}
          />
        )}

        <div
          key={currentTab}
          className="tab-transition-enter"
        >
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-[var(--text-secondary)] gap-3 text-sm">
                <div className="w-6 h-6 border-2 border-teal-500/30 border-t-teal-500 rounded-full animate-spin" />
                <span>{t('app.loadingModule')}</span>
              </div>
            }
          >
            {currentTab === 'dashboard' && (
              <Dashboard
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                vehicles={vehicleReports}
                dailyReports={dailyReports}
                monthlyDocuments={monthlyDocuments}
                onNavigateToForm={(type) => {
                  if (user?.role === 'Viewer') {
                    showToast('Akun Viewer hanya memiliki akses baca-saja.');
                    return;
                  }
                  setEditingItem(null);
                  setCurrentTab(type);
                }}
                onPreviewReport={handlePreviewReport}
                onOpenBroadcast={handleOpenBroadcast}
                onOpenUploadMonthly={() => setIsUploadMonthlyModalOpen(true)}
                onCreateReportWithLocation={handleCreateReportWithLocation}
                onCreateStrikeForPeriod={handleCreateStrikeForPeriod}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onOpenUploadRoster={() => handleOpenDutyRoster('upload')}
                onOpenKkopAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('kkop') : undefined}
                geminiAnalysis={geminiAnalysis}
                onOpenGeminiAnalytics={() => setIsGeminiModalOpen(true)}
                onOpenMonthlyDraft={() => setIsMonthlyDraftModalOpen(true)}
                onOpenWeatherIntelligence={(sec) =>
                  setCurrentTab((sec ? `weather-${sec}` : 'weather-current') as WorkspaceTab)
                }
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setPrefilledLocation(null);
                  setPrefilledStrikePeriod(null);
                  setCurrentTab('history');
                }}
                onNavigateToAnalytics={() => setCurrentTab('wildlife-dashboard')}
                syncStatus={syncStatus}
                lastSyncTime={lastSyncTime}
                isOnline={isOnline}
                dataMode={dataMode}
                onToggleDataMode={handleToggleDataMode}
              />
            )}

            {currentTab === 'patrol' && (
              <PatrolForm
                initialData={editingItem?.type === 'patrol' ? (editingItem.data as PatrolReport) : null}
                isEditMode={editingItem?.type === 'patrol'}
                existingReports={patrolReports}
                isAdmin={isAdmin}
                masterConfig={dailyMasterConfig}
                regulations={regulations}
                onOpenRegulationDetail={(regId) => openRegulationInLibrary(regId)}
                onCancelEdit={handleCancelEdit}
                onSaveReport={handleSavePatrol}
                onOpenBroadcast={(rep) => handleOpenBroadcast('PATROL', rep)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setPrefilledLocation(null);
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'occurrence' && (
              <OccurrenceForm
                initialData={
                  editingItem?.type === 'occurrence'
                    ? (editingItem.data as OccurrenceReport)
                    : prefilledLocation
                    ? ({
                        lokasi: prefilledLocation.lokasi,
                        gridLocation: prefilledLocation.gridLocation,
                        runwayTaxiwayArea: prefilledLocation.runwayTaxiway,
                        coordinates: {
                          latitude: prefilledLocation.latitude,
                          longitude: prefilledLocation.longitude,
                          distanceFromArpKm: prefilledLocation.distanceFromArpKm
                        }
                      } as OccurrenceReport)
                    : null
                }
                isEditMode={editingItem?.type === 'occurrence'}
                existingReports={occurrenceReports}
                patrolReports={patrolReports}
                regulations={regulations}
                staleVerificationMonths={regulationLibraryConfig.staleVerificationMonths}
                onOpenRegulationDetail={(regId) => openRegulationInLibrary(regId)}
                onCancelEdit={handleCancelEdit}
                onSaveReport={handleSaveOccurrence}
                onOpenBroadcast={(rep) => handleOpenBroadcast('OCCURRENCE', rep)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setPrefilledLocation(null);
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'strike' && (
              <StrikeForm
                initialData={
                  editingItem?.type === 'strike'
                    ? (editingItem.data as WildlifeStrikeReport)
                    : prefilledLocation
                    ? ({
                        lokasi: prefilledLocation.lokasi,
                        gridLocation: prefilledLocation.gridLocation,
                        runwayTaxiway: prefilledLocation.runwayTaxiway,
                        coordinates: {
                          latitude: prefilledLocation.latitude,
                          longitude: prefilledLocation.longitude,
                          distanceFromArpKm: prefilledLocation.distanceFromArpKm
                        }
                      } as WildlifeStrikeReport)
                    : prefilledStrikePeriod
                    ? ({
                        hariTanggal: prefilledStrikePeriod.suggestedHariTanggal,
                        statusLaporan: 'Final Report'
                      } as WildlifeStrikeReport)
                    : null
                }
                prefilledPeriodBanner={
                  editingItem?.type !== 'strike' && prefilledStrikePeriod
                    ? `Rekonsiliasi WSR: Melengkapi data "Strike belum ber-WSR" bulan ${prefilledStrikePeriod.monthName} ${prefilledStrikePeriod.year}. Sesuaikan tanggal kejadian & rincian, lalu simpan sebagai Final Report.`
                    : null
                }
                isEditMode={editingItem?.type === 'strike'}
                existingReports={strikeReports}
                patrolReports={patrolReports}
                occurrenceReports={occurrenceReports}
                regulations={regulations}
                staleVerificationMonths={regulationLibraryConfig.staleVerificationMonths}
                onOpenRegulationDetail={(regId) => openRegulationInLibrary(regId)}
                onCancelEdit={handleCancelEdit}
                onSaveReport={handleSaveStrike}
                onOpenBroadcast={(rep) => handleOpenBroadcast('STRIKE', rep)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setPrefilledLocation(null);
                  setPrefilledStrikePeriod(null);
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'vehicle' && (
              <VehicleCheckForm
                initialData={editingItem?.type === 'vehicle' ? (editingItem.data as VehicleCheckReport) : null}
                isEditMode={editingItem?.type === 'vehicle'}
                existingReports={vehicleReports}
                masterConfig={dailyMasterConfig}
                onCancelEdit={handleCancelEdit}
                onSaveReport={handleSaveVehicle}
                onOpenBroadcast={(rep) => handleOpenBroadcast('VEHICLE', rep)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'daily-report' && (
              <DailyReportWorkspace
                reports={dailyReports}
                vehicleReports={vehicleReports}
                masterConfig={dailyMasterConfig}
                currentUserId={user.id}
                isAdmin={isAdmin}
                onSaveReport={handleSaveDailyReport}
                onDeleteReport={handleDeleteDailyReport}
                onSaveMasterConfig={handleSaveDailyMasterConfig}
              />
            )}

            {currentTab === 'history' && (
              <ReportHistory
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                vehicles={vehicleReports}
                monthlyDocuments={monthlyDocuments}
                onPreviewReport={handlePreviewReport}
                onEditReport={handleEditReport}
                onOpenBroadcast={handleOpenBroadcast}
                onDeleteReport={handleDeleteReport}
                onOpenUploadMonthlyModal={() => setIsUploadMonthlyModalOpen(true)}
                onDeleteMonthlyDocument={handleDeleteMonthlyDocument}
                onOpenMonthlyDraft={() => setIsMonthlyDraftModalOpen(true)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onOpenUploadRoster={() => handleOpenDutyRoster('upload')}
              />
            )}

            {currentTab === 'wildlife-dashboard' && (
              <WildlifeStrikePopulationDashboard
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                monthlyDocuments={monthlyDocuments}
                regulations={regulations}
                staleVerificationMonths={regulationLibraryConfig.staleVerificationMonths}
                onOpenRegulationDetail={(regId) => openRegulationInLibrary(regId)}
                onNavigateToForm={(type) => {
                  setEditingItem(null);
                  setCurrentTab(type);
                }}
                onOpenUploadMonthly={isAdmin || isSupervisor ? () => setIsUploadMonthlyModalOpen(true) : undefined}
              />
            )}

            {currentTab === 'whmp-risk' && (
              <WhmpRiskDashboard
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                regulations={regulations}
                staleVerificationMonths={regulationLibraryConfig.staleVerificationMonths}
                onOpenRegulationDetail={(regId) => openRegulationInLibrary(regId)}
                onOpenReportForm={(type) => {
                  setEditingItem(null);
                  setCurrentTab(type);
                }}
              />
            )}

            {currentTab === 'analytics-map' && (
              <AnalyticsMapWorkspace
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                kkopSurfaces={kkopSurfaces}
                kkopConfig={kkopConfig}
                dataMode={dataMode}
                onPreviewReport={handlePreviewReport}
                onCreateReportWithLocation={handleCreateReportWithLocation}
                onOpenBroadcast={handleOpenBroadcast}
                onOpenKkopAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('kkop') : undefined}
              />
            )}

            {currentTab === 'regulations' && (
              <RegulationLibraryPage
                regulations={regulations}
                auditLogs={regulationAuditLogs}
                libraryConfig={regulationLibraryConfig}
                onOpenAskRegulation={(modFilter) => openAskRegulation(modFilter || 'ALL')}
                focusRequest={regulationFocusRequest}
              />
            )}

            {currentTab === 'settings' && hasPerm('Users.Manage') && (
              <SettingsWorkspacePage
                onOpenSecurityTab={(tab) => handleOpenAdminPanel(tab)}
              />
            )}

            {currentTab.startsWith('weather-') && (
              <WeatherIntelligenceHub
                activeSection={currentTab.replace('weather-', '') as WbwhiSection}
                onSelectSection={(sec) => setCurrentTab(`weather-${sec}` as WorkspaceTab)}
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                wildlifeCounts={{
                  patrols: patrolReports.length,
                  occurrences: occurrenceReports.length,
                  strikes: strikeReports.length
                }}
                onRecordBroadcastLog={handleAddNotificationLog}
              />
            )}
          </Suspense>
        </div>
      </main>

      {/* Slim Compact Footer */}
      <footer className="no-print bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-[11px] border-t border-slate-200 dark:border-slate-800 py-2.5 px-4 sm:px-6 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap text-center sm:text-left">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              {t('login.systemTitle')}
            </span>
            <span>•</span>
            <span>PT Angkasa Pura Indonesia ({BRAND_BADGE_TEXT})</span>
            <span>•</span>
            <span className="text-slate-400 dark:text-slate-500">Wildlife Hazard Management • ICAO Annex 14 &amp; Doc 9137</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500 font-mono">
            <span>ARFF · WHU VHF 118.1 MHz</span>
            {(isAdmin || isSupervisor) && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={handleExportAllExcelGuarded}
                  className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {t('app.downloadExcelShort')}
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {isUploadMonthlyModalOpen && (isAdmin || isSupervisor) && (
          <UploadMonthlyReportModal
            isOpen={isUploadMonthlyModalOpen}
            onClose={() => setIsUploadMonthlyModalOpen(false)}
            onSaveDocument={handleSaveMonthlyDocument}
          />
        )}

        {isNotifModalOpen && (
          <NotificationModal
            isOpen={isNotifModalOpen}
            onClose={() => setIsNotifModalOpen(false)}
            currentReportForBroadcast={broadcastReport}
            onRecordBroadcastLog={handleAddNotificationLog}
            recipients={recipients}
            notificationLogs={notificationLogs}
            masterConfig={dailyMasterConfig}
            canManageRecipients={isAdmin}
            onUpdateRecipients={handleUpdateRecipients}
            onDeleteRecipient={async (id) => {
              setRecipients((prev) => prev.filter((r) => r.id !== id));
              await deleteRecipientFromFirestore(id);
            }}
          />
        )}

        {previewData.isOpen && (
          <ReportPreviewModal
            isOpen={previewData.isOpen}
            onClose={() => setPreviewData(prev => ({ ...prev, isOpen: false }))}
            reportType={previewData.type}
            reportData={previewData.data}
            sequentialDocNumber={previewData.sequentialDocNumber}
            masterConfig={dailyMasterConfig}
            onOpenBroadcast={handleOpenBroadcast}
            onEditReport={handleEditReport}
            onSaveReportSignature={handleSaveReportSignature}
          />
        )}

        {isDutyRosterOpen && (
          <DutyRosterModal
            isOpen={isDutyRosterOpen}
            onClose={() => setIsDutyRosterOpen(false)}
            initialTab={dutyRosterInitialTab}
          />
        )}

        {isGeminiModalOpen && (
          <GeminiWildlifeAnalyticsModal
            isOpen={isGeminiModalOpen}
            onClose={() => setIsGeminiModalOpen(false)}
            patrols={patrolReports}
            occurrences={occurrenceReports}
            strikes={strikeReports}
            currentAnalysis={geminiAnalysis}
            onAnalysisUpdated={(newAnalysis) => {
              setGeminiAnalysis(newAnalysis);
              showToast(t('app.geminiUpdated'));
            }}
          />
        )}

        {isMonthlyDraftModalOpen && (isAdmin || isSupervisor) && (
          <MonthlyReportDraftModal
            isOpen={isMonthlyDraftModalOpen}
            onClose={() => setIsMonthlyDraftModalOpen(false)}
            patrols={patrolReports}
            occurrences={occurrenceReports}
            strikes={strikeReports}
            onSavedToArchive={async (newDoc) => {
              setMonthlyDocuments(prev => [newDoc, ...prev.filter(d => d.id !== newDoc.id)]);
              showToast(t('app.monthlyDraftArchived', { title: newDoc.title }));
              playNotificationSound();
              try {
                await saveMonthlyDocumentToFirestore(newDoc);
              } catch (err) {
                console.error('Error syncing draft document to Firestore:', err);
              }
            }}
          />
        )}

        {isSecurityAdminModalOpen && hasPerm('Users.Manage') && (
          <SecurityAdminModal
            isOpen={isSecurityAdminModalOpen}
            onClose={() => setIsSecurityAdminModalOpen(false)}
            initialTab={securityAdminTab}
          />
        )}

        {isAskRegulationOpen && (
          <AskRegulationModal
            isOpen={isAskRegulationOpen}
            onClose={() => setIsAskRegulationOpen(false)}
            regulations={regulations}
            initialModuleFilter={askRegulationFilter}
            onOpenRegulationPage={(regId, highlightPage) => openRegulationInLibrary(regId, highlightPage)}
          />
        )}
      </Suspense>

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        patrols={patrolReports}
        occurrences={occurrenceReports}
        strikes={strikeReports}
        vehicles={vehicleReports}
        dailyReports={dailyReports}
        dataMode={dataMode}
        onSelectPreview={handlePreviewReport}
        onOpenDailyReportTab={() => setCurrentTab('daily-report')}
      />

      {/* Mobile Bottom Navigation (< lg) */}
      <MobileBottomNav
        activeTab={currentTab}
        onSelectTab={handleTabSelect}
        onOpenAskRegulation={() => openAskRegulation('ALL')}
        onOpenGeminiAnalytics={() => setIsGeminiModalOpen(true)}
        onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
        onExportAllExcel={isAdmin || isSupervisor ? handleExportAllExcelGuarded : undefined}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
      />

      {/* PWA In-App Mobile Banner & Offline Indicator */}
      <PWAInstallButton variant="banner" />
      <OfflineIndicator />
      </div>
    </div>
  );
}
