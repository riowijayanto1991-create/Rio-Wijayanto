import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { 
  Header 
} from './components/Header';
import type { WbwhiSection } from './components/wbwhi/WeatherIntelligenceHub';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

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
  saveMonthlyDocumentToFirestore,
  deletePatrolReportFromFirestore,
  deleteOccurrenceReportFromFirestore,
  deleteStrikeReportFromFirestore,
  deleteVehicleReportFromFirestore,
  deleteMonthlyDocumentFromFirestore,
  subscribeToActiveRosterPersonnel,
  subscribeToAllowlistUsers
} from './services/firestoreService';
import { setActiveRosterPersonnel } from './utils/dutyRosterService';
import { recordAuditEvent } from './services/auditService';
import { authFetch } from './utils/apiClient';
import {
  enqueueOfflineReport,
  flushOfflineSyncQueue,
  isLikelyOfflineOrNetworkError
} from './utils/offlineSyncQueue';
import {
  getCachedKkopConfig,
  getCachedKkopSurfaces,
  subscribeToKkopLayer
} from './services/kkopService';
import { matchReportWithKkop } from './utils/kkopGeoUtils';
import { KkopConfigDocument, KkopSurface } from './types/kkop';
import { cloneDefaultKkopConfig } from './config/defaultKkopConfig';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './components/LoginPage';
import { useAuth, saveLocalLoginAliases } from './context/AuthContext';

const UploadMonthlyReportModal = lazy(() => import('./components/UploadMonthlyReportModal').then(m => ({ default: m.UploadMonthlyReportModal })));
const SecurityAdminModal = lazy(() => import('./components/SecurityAdminModal').then(m => ({ default: m.SecurityAdminModal })));
import { 
  CheckCircle2, 
  Radio, 
  Cloud,
  CloudCheck,
  RefreshCw
} from 'lucide-react';

type WorkspaceTab =
  | 'dashboard'
  | 'patrol'
  | 'occurrence'
  | 'strike'
  | 'vehicle'
  | 'history'
  | 'wildlife-dashboard'
  | 'whmp-risk'
  | 'weather-current'
  | 'weather-metar-taf'
  | 'weather-forecast'
  | 'weather-wind'
  | 'weather-history'
  | 'weather-correlation'
  | 'weather-analytics';

const PATH_TO_TAB: Record<string, WorkspaceTab> = {
  '/dashboard': 'dashboard',
  '/reports': 'history',
  '/wor': 'patrol',
  '/whr': 'occurrence',
  '/wsr': 'strike',
  '/vehicle': 'vehicle',
  '/analytics': 'wildlife-dashboard',
  '/whmp-risk': 'whmp-risk',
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
  history: '/reports',
  'wildlife-dashboard': '/analytics',
  'whmp-risk': '/whmp-risk',
  'weather-current': '/weather/current',
  'weather-metar-taf': '/weather/metar-taf',
  'weather-forecast': '/weather/forecast',
  'weather-wind': '/weather/wind',
  'weather-history': '/weather/history',
  'weather-correlation': '/weather/correlation',
  'weather-analytics': '/weather/analytics'
};

const ROUTE_TITLES: Record<string, string> = {
  '/login': 'Login | WHU Operational System – PT Angkasa Pura Indonesia',
  '/dashboard': 'Dashboard | WHU Operational System – PT Angkasa Pura Indonesia',
  '/reports': 'Laporan Operasional | WHU Operational System – PT Angkasa Pura Indonesia',
  '/admin': 'Administrasi Pengguna & RBAC | WHU Operational System – PT Angkasa Pura Indonesia',
  '/wor': 'WOR – Wildlife Observation Report | WHU Operational System',
  '/whr': 'WHR – Wildlife Hazard Report | WHU Operational System',
  '/wsr': 'WSR – Wildlife Strike Report | WHU Operational System',
  '/vehicle': 'Cek Kendaraan Dinas | WHU Operational System',
  '/analytics': 'Statistik & Input Manual | WHU Operational System',
  '/whmp-risk': 'Model Risiko WHMP | WHU Operational System',
  '/weather/current': 'Current Weather WIII | Weather Intelligence – WHU',
  '/weather/metar-taf': 'METAR / TAF Monitoring WIII | Weather Intelligence – WHU',
  '/weather/forecast': 'Weather Forecast WIII | Weather Intelligence – WHU',
  '/weather/wind': 'Wind Monitoring & Wind Rose WIII | Weather Intelligence – WHU',
  '/weather/history': 'Weather History WIII | Weather Intelligence – WHU',
  '/weather/correlation': 'Weather & Wildlife Correlation | Weather Intelligence – WHU',
  '/weather/analytics': 'Weather Analytics WIII | Weather Intelligence – WHU'
};

function normalizeRoutePath(pathname: string): string {
  const clean = (pathname || '/').replace(/\/+$/, '');
  return clean === '' ? '/' : clean.toLowerCase();
}

export default function App() {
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
  const [recipients, setRecipients] = useState<ManagementRecipient[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLog[]>([]);
  const [monthlyDocuments, setMonthlyDocuments] = useState<MonthlyReportDocument[]>([]);
  const [isUploadMonthlyModalOpen, setIsUploadMonthlyModalOpen] = useState<boolean>(false);

  // Gemini AI Wildlife Hazard Trend Analysis state
  const [geminiAnalysis, setGeminiAnalysis] = useState<GeminiTrendAnalysis | null>(() => getCachedAnalysis());
  const [isGeminiModalOpen, setIsGeminiModalOpen] = useState<boolean>(false);

  // Enterprise RBAC & Security Context
  const { user, isAuthLoading, isAdmin, isSupervisor, hasPerm } = useAuth();
  const [isSecurityAdminModalOpen, setIsSecurityAdminModalOpen] = useState<boolean>(false);
  const [securityAdminTab, setSecurityAdminTab] = useState<'users' | 'twoperson' | 'audit' | 'system' | 'zones' | 'kkop'>('users');
  const [kkopSurfaces, setKkopSurfaces] = useState<KkopSurface[]>(() => getCachedKkopSurfaces().surfaces);
  const [kkopConfig, setKkopConfig] = useState<KkopConfigDocument>(() => getCachedKkopConfig() || cloneDefaultKkopConfig());
  const skipNextPushRef = useRef<boolean>(false);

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

  // Cloud multi-device synchronization status
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'synced' | 'error'>('connecting');
  const [lastSyncTime, setLastSyncTime] = useState<string>('Menghubungkan...');

  // Subscribe to real-time changes across all devices via Firebase Firestore (authenticated only)
  useEffect(() => {
    if (!user) {
      setPatrolReports([]);
      setOccurrenceReports([]);
      setStrikeReports([]);
      setVehicleReports([]);
      setRecipients([]);
      setNotificationLogs([]);
      setMonthlyDocuments([]);
      setSyncStatus('connecting');
      setLastSyncTime('Menunggu login...');
      return;
    }

    let unsubPatrol = () => {};
    let unsubOcc = () => {};
    let unsubStrike = () => {};
    let unsubVehicle = () => {};
    let unsubRecipients = () => {};
    let unsubLogs = () => {};
    let unsubMonthly = () => {};
    let unsubRosterPersonnel = () => {};

    const scopeUid = user.role === 'WildlifeOfficer' ? user.id : undefined;

    const onSyncError = () => {
      setSyncStatus('error');
      setLastSyncTime(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'Mode Offline (Cache perangkat)'
          : 'Sinkronisasi tertunda (Mode cache lokal)'
      );
    };

    const startSync = async () => {
      try {
        const connected = await initializeFirestoreDatabase(isAdmin);
        if (!connected && typeof navigator !== 'undefined' && !navigator.onLine) {
          onSyncError();
        } else {
          setSyncStatus('synced');
          setLastSyncTime(new Date().toLocaleTimeString('id-ID'));
        }

        unsubPatrol = subscribeToPatrolReports((reports) => {
          setPatrolReports(reports);
          setSyncStatus('synced');
          setLastSyncTime(new Date().toLocaleTimeString('id-ID'));
        }, onSyncError, scopeUid);

        unsubOcc = subscribeToOccurrenceReports((reports) => {
          setOccurrenceReports(reports);
          setSyncStatus('synced');
          setLastSyncTime(new Date().toLocaleTimeString('id-ID'));
        }, onSyncError, scopeUid);

        unsubStrike = subscribeToStrikeReports((reports) => {
          setStrikeReports(reports);
          setSyncStatus('synced');
          setLastSyncTime(new Date().toLocaleTimeString('id-ID'));
        }, onSyncError, scopeUid);

        unsubVehicle = subscribeToVehicleReports((reports) => {
          setVehicleReports(reports);
          setSyncStatus('synced');
          setLastSyncTime(new Date().toLocaleTimeString('id-ID'));
        }, onSyncError, scopeUid);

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
    // Only enable dark mode if explicitly set by user in the new system
    const storedV2 = localStorage.getItem('whu_theme_mode_v2');
    if (storedV2 !== null) {
      return storedV2 === 'dark';
    }
    // Clean up legacy setting that was previously forcing dark mode
    try {
      localStorage.removeItem('whu_theme_mode');
    } catch {}
    return false; // Always default to Light Mode
  });

  // Desktop sidebar collapse state (230px vs 64px icon mode)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('whu_sidebar_collapsed') === 'true';
  });

  const toggleSidebarCollapsed = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('whu_sidebar_collapsed', String(next));
      return next;
    });
  };

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('whu_theme_mode_v2', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('whu_theme_mode_v2', 'light');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode(prev => {
      const next = !prev;
      showToast(next 
        ? 'Mode Gelap diaktifkan: Tampilan disesuaikan untuk kenyamanan visual dinas malam & pencahayaan minim.' 
        : 'Mode Terang diaktifkan.'
      );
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
          showToast(
            `${result.syncedCount} laporan yang tersimpan di perangkat berhasil terkirim & disinkronkan ke cloud.`
          );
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

  const enrichReportOwnership = <T extends Record<string, any>>(
    raw: T,
    existing?: T | null,
    isEdit = false
  ): T => {
    if (!user) return raw;
    return {
      ...raw,
      createdByUid: isEdit && existing?.createdByUid ? existing.createdByUid : user.id,
      createdByEmail: isEdit && existing?.createdByEmail ? existing.createdByEmail : user.email,
      createdByName: isEdit && existing?.createdByName ? existing.createdByName : user.fullName,
      createdByPleton: isEdit && existing?.createdByPleton ? existing.createdByPleton : user.pleton,
      isTestData:
        isEdit && typeof existing?.isTestData === 'boolean'
          ? existing.isTestData
          : Boolean(user.isTestAccount),
    };
  };

  // Handlers for saving reports with multi-device cloud persistence + offline sync fallback
  const handleSavePatrol = async (rawReport: PatrolReport) => {
    if (!user) {
      showToast('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
      return;
    }
    const existing = patrolReports.find((p) => p.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'patrol' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast('Akses ditolak: Anda hanya dapat mengubah laporan WOR milik Anda sendiri.');
      return;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const newReport = enrichReportOwnership(withKkop, existing, isEdit);
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'patrol', newReport);
      const localPending: PatrolReport = { ...newReport, syncStatus: 'pending_offline' };
      setPatrolReports((prev) => [localPending, ...prev.filter((p) => p.id !== newReport.id)]);
      setEditingItem(null);
      showToast(
        `Tidak ada sinyal: WOR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal) dan akan terkirim otomatis saat online.`
      );
      return;
    }

    setPatrolReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((p) => p.id !== newReport.id)]);
    playNotificationSound();
    setEditingItem(null);

    try {
      await savePatrolReportToFirestore(newReport);
      if (newReport.isDraft) {
        showToast(`Draft WOR ${newReport.reportNumber} berhasil disimpan ke cloud.`);
      } else {
        showToast(
          isEdit
            ? `Perubahan WOR ${newReport.reportNumber} berhasil diperbarui di cloud database!`
            : `Laporan WOR (Observasi Satwa) ${newReport.reportNumber} terkirim & disinkronkan.`
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_PATROL_REPORT' : newReport.isDraft ? 'SAVE_PATROL_DRAFT' : 'CREATE_PATROL_REPORT',
        entityType: 'PATROL_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error saving patrol to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'patrol', newReport);
        setPatrolReports((prev) =>
          prev.map((p) => (p.id === newReport.id ? { ...p, syncStatus: 'pending_offline' } : p))
        );
        showToast(
          `Koneksi terputus: WOR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal) & akan dikirim otomatis.`
        );
      } else {
        showToast('Gagal menyimpan laporan WOR ke server. Periksa izin akun atau coba lagi.');
      }
    }
  };

  const handleSaveOccurrence = async (rawReport: OccurrenceReport) => {
    if (!user) {
      showToast('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
      return;
    }
    const existing = occurrenceReports.find((o) => o.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'occurrence' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast('Akses ditolak: Anda hanya dapat mengubah laporan WHR milik Anda sendiri.');
      return;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const newReport = enrichReportOwnership(withKkop, existing, isEdit);
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'occurrence', newReport);
      setOccurrenceReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((o) => o.id !== newReport.id),
      ]);
      setEditingItem(null);
      setPrefilledLocation(null);
      showToast(
        `Tidak ada sinyal: WHR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal) dan akan terkirim otomatis saat online.`
      );
      return;
    }

    setOccurrenceReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((o) => o.id !== newReport.id)]);
    playNotificationSound();
    setEditingItem(null);
    setPrefilledLocation(null);

    try {
      await saveOccurrenceReportToFirestore(newReport);
      if (newReport.isDraft) {
        showToast(`Draft WHR ${newReport.reportNumber} berhasil disimpan.`);
      } else {
        showToast(
          isEdit
            ? `Perubahan WHR ${newReport.reportNumber} berhasil diperbarui di cloud database!`
            : `Laporan WHR (Hazard Report) ${newReport.reportNumber} terkirim & disinkronkan ke cloud!`
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_OCCURRENCE_REPORT' : newReport.isDraft ? 'SAVE_OCCURRENCE_DRAFT' : 'CREATE_OCCURRENCE_REPORT',
        entityType: 'OCCURRENCE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error saving occurrence to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'occurrence', newReport);
        setOccurrenceReports((prev) =>
          prev.map((o) => (o.id === newReport.id ? { ...o, syncStatus: 'pending_offline' } : o))
        );
        showToast(
          `Koneksi terputus: WHR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal).`
        );
      } else {
        showToast('Gagal menyimpan laporan WHR ke server. Periksa izin akun atau coba lagi.');
      }
    }
  };

  const handleSaveStrike = async (rawReport: WildlifeStrikeReport) => {
    if (!user) {
      showToast('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
      return;
    }
    const existing = strikeReports.find((s) => s.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'strike' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast('Akses ditolak: Anda hanya dapat mengubah laporan WSR milik Anda sendiri.');
      return;
    }

    const withKkop = attachKkopMetadata(rawReport);
    const newReport = enrichReportOwnership(withKkop, existing, isEdit);
    const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isOfflineNow) {
      enqueueOfflineReport(user.id, 'strike', newReport);
      setStrikeReports((prev) => [
        { ...newReport, syncStatus: 'pending_offline' },
        ...prev.filter((s) => s.id !== newReport.id),
      ]);
      setEditingItem(null);
      setPrefilledLocation(null);
      showToast(
        `Tidak ada sinyal: WSR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal) dan akan terkirim otomatis saat online.`
      );
      return;
    }

    setStrikeReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((s) => s.id !== newReport.id)]);
    playNotificationSound();
    setEditingItem(null);
    setPrefilledLocation(null);

    if (!isEdit && !newReport.isDraft) {
      setBroadcastReport({
        type: 'STRIKE',
        report: newReport
      });
      setIsNotifModalOpen(true);
    }

    try {
      await saveStrikeReportToFirestore(newReport);
      if (newReport.isDraft) {
        showToast(`Draft WSR ${newReport.reportNumber} berhasil disimpan.`);
      } else {
        showToast(
          isEdit
            ? `Perubahan WSR ${newReport.reportNumber} berhasil diperbarui di cloud database!`
            : `FLASH: Laporan WSR (Strike Report) ${newReport.reportNumber} terkirim ke cloud!`
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_STRIKE_REPORT' : newReport.isDraft ? 'SAVE_STRIKE_DRAFT' : 'CREATE_STRIKE_REPORT',
        entityType: 'STRIKE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error saving strike to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'strike', newReport);
        setStrikeReports((prev) =>
          prev.map((s) => (s.id === newReport.id ? { ...s, syncStatus: 'pending_offline' } : s))
        );
        showToast(
          `Koneksi terputus: WSR ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal).`
        );
      } else {
        showToast('Gagal menyimpan laporan WSR ke server. Periksa izin akun atau coba lagi.');
      }
    }
  };

  const handleSaveVehicle = async (rawReport: VehicleCheckReport) => {
    if (!user) {
      showToast('Sesi login tidak aktif. Silakan masuk terlebih dahulu.');
      return;
    }
    const existing = vehicleReports.find((v) => v.id === rawReport.id);
    const isEdit = !!editingItem && editingItem.type === 'vehicle' && editingItem.data.id === rawReport.id;
    if (isEdit && user.role === 'WildlifeOfficer' && existing?.createdByUid && existing.createdByUid !== user.id) {
      showToast('Akses ditolak: Anda hanya dapat mengubah checklist kendaraan milik Anda sendiri.');
      return;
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
      showToast(
        `Tidak ada sinyal: Checklist ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal).`
      );
      return;
    }

    setVehicleReports((prev) => [{ ...newReport, syncStatus: 'synced' }, ...prev.filter((v) => v.id !== newReport.id)]);
    playNotificationSound();
    setEditingItem(null);

    try {
      await saveVehicleReportToFirestore(newReport);
      if (newReport.isDraft) {
        showToast(`Draft Checklist Kendaraan ${newReport.reportNumber} berhasil disimpan.`);
      } else {
        showToast(
          isEdit
            ? `Perubahan Checklist Kendaraan ${newReport.reportNumber} berhasil diperbarui!`
            : `Checklist Kendaraan ${newReport.reportNumber} terkirim untuk serah terima tugas dinas.`
        );
      }
      void recordAuditEvent({
        action: isEdit ? 'UPDATE_VEHICLE_REPORT' : newReport.isDraft ? 'SAVE_VEHICLE_DRAFT' : 'CREATE_VEHICLE_REPORT',
        entityType: 'VEHICLE_REPORT',
        entityId: newReport.id,
        details: `${newReport.reportNumber}${newReport.isTestData ? ' [DATA UJI]' : ''}`,
        actorRole: user.role,
      });
    } catch (err) {
      console.error('Error saving vehicle report to Firestore:', err);
      if (isLikelyOfflineOrNetworkError(err)) {
        enqueueOfflineReport(user.id, 'vehicle', newReport);
        setVehicleReports((prev) =>
          prev.map((v) => (v.id === newReport.id ? { ...v, syncStatus: 'pending_offline' } : v))
        );
        showToast(
          `Koneksi terputus: Checklist ${newReport.reportNumber} tersimpan di perangkat (Menunggu Sinyal).`
        );
      } else {
        showToast('Gagal menyimpan checklist kendaraan ke server.');
      }
    }
  };

  // Handler for saving digital signature / Supervisor sign-off
  const handleSaveReportSignature = async (
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle',
    reportId: string,
    roleKey: 'officer' | 'receiver' | 'supervisor',
    signature: OfficerDigitalSignature
  ) => {
    if (!user) return;
    if (roleKey === 'supervisor' && !isAdmin && !isSupervisor) {
      showToast('Akses ditolak: Pengesahan Supervisor hanya untuk Supervisor / Pleton Commander atau Administrator.');
      return;
    }

    let updatedReport: any = null;

    if (type === 'patrol') {
      const target = patrolReports.find((p) => p.id === reportId);
      if (target) {
        updatedReport = { ...target, signatures: { ...target.signatures, [roleKey]: signature } };
        setPatrolReports((prev) => prev.map((p) => (p.id === reportId ? updatedReport : p)));
        savePatrolReportToFirestore(updatedReport).catch(console.error);
      }
    } else if (type === 'occurrence') {
      const target = occurrenceReports.find((o) => o.id === reportId);
      if (target) {
        updatedReport = { ...target, signatures: { ...target.signatures, [roleKey]: signature } };
        setOccurrenceReports((prev) => prev.map((o) => (o.id === reportId ? updatedReport : o)));
        saveOccurrenceReportToFirestore(updatedReport).catch(console.error);
      }
    } else if (type === 'strike') {
      const target = strikeReports.find((s) => s.id === reportId);
      if (target) {
        updatedReport = { ...target, signatures: { ...target.signatures, [roleKey]: signature } };
        setStrikeReports((prev) => prev.map((s) => (s.id === reportId ? updatedReport : s)));
        saveStrikeReportToFirestore(updatedReport).catch(console.error);
      }
    } else if (type === 'vehicle') {
      const target = vehicleReports.find((v) => v.id === reportId);
      if (target) {
        updatedReport = { ...target, signatures: { ...target.signatures, [roleKey]: signature } };
        setVehicleReports((prev) => prev.map((v) => (v.id === reportId ? updatedReport : v)));
        saveVehicleReportToFirestore(updatedReport).catch(console.error);
      }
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
              }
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

    showToast(`Pengesahan digital (${roleKey.toUpperCase()}) berhasil disimpan pada dokumen!`);
    playNotificationSound();
  };

  // Handlers for monthly report documents archive (PDF & Word) — Supervisor & Admin only
  const handleSaveMonthlyDocument = async (newDoc: MonthlyReportDocument) => {
    if (!user || (!isAdmin && !isSupervisor)) {
      showToast('Akses ditolak: Hanya Supervisor atau Administrator yang dapat mengarsipkan dokumen bulanan.');
      return;
    }
    const enrichedDoc: MonthlyReportDocument = {
      ...newDoc,
      createdByUid: user.id,
      isTestData: Boolean(user.isTestAccount),
    };
    setMonthlyDocuments((prev) => [enrichedDoc, ...prev.filter((d) => d.id !== enrichedDoc.id)]);
    showToast(`Dokumen "${enrichedDoc.title}" (${enrichedDoc.fileName}) berhasil diarsipkan ke database!`);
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
      showToast('Akses ditolak: Hanya Administrator yang dapat menghapus arsip dokumen bulanan.');
      return;
    }
    setMonthlyDocuments((prev) => prev.filter((d) => d.id !== id));
    showToast(`Dokumen "${title}" telah dihapus dari arsip.`);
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
    setEditingItem({ type, data: report });
    setCurrentTab(type);
    showToast(`Membuka mode edit untuk dokumen ${report.reportNumber}`);
  };

  const handleCancelEdit = () => {
    setEditingItem(null);
    setPrefilledLocation(null);
  };

  const handleCreateReportWithLocation = (type: 'occurrence' | 'strike', locationData: {
    latitude: number;
    longitude: number;
    gridLocation: string;
    runwayTaxiway: string;
    lokasi: string;
    distanceFromArpKm: number;
  }) => {
    setEditingItem(null);
    setPrefilledLocation(locationData);
    setCurrentTab(type);
    showToast(`Membuka form ${type === 'occurrence' ? 'WHR — Wildlife Hazard Report' : 'WSR — Wildlife Strike Report'} di ${locationData.runwayTaxiway}`);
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
      const seqDocNum = getChronologicalDocNumber(foundData, listForSeq, getReportPrefix(type));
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
      showToast('Akses ditolak: Hanya Administrator yang dapat menghapus laporan operasional.');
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

      showToast(`Laporan ${reportNumber} berhasil dihapus oleh Admin dari arsip dan cloud database.`);
      playNotificationSound();
    } catch (error) {
      console.error('Error deleting report:', error);
      showToast(`Gagal menghapus laporan ${reportNumber}: ${error instanceof Error ? error.message : 'Terjadi kesalahan'}`);
    }
  };

  const handleExportAllExcelGuarded = () => {
    if (!isAdmin && !isSupervisor) {
      showToast('Akses ditolak: Ekspor seluruh database Excel hanya tersedia untuk Supervisor dan Administrator.');
      return;
    }
    const cleanPatrols = patrolReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanOccurrences = occurrenceReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanStrikes = strikeReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    const cleanVehicles = vehicleReports.filter((r) => Boolean(r.isTestData) === Boolean(user?.isTestAccount));
    exportAllToExcel(cleanPatrols, cleanOccurrences, cleanStrikes, cleanVehicles);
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
      showToast('Akses ditolak: halaman Administrasi Pengguna (/admin) hanya untuk Administrator berwenang.');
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
      document.title = ROUTE_TITLES['/login'];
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
        document.title = ROUTE_TITLES['/admin'];
      } else {
        showToast('Akses ke /admin ditolak: akun Anda tidak memiliki izin Administrator.');
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(false);
        setCurrentTab('dashboard');
        window.history.replaceState({}, '', '/dashboard');
        document.title = ROUTE_TITLES['/dashboard'];
      }
      return;
    }

    if (PATH_TO_TAB[targetInitialPath]) {
      const mappedTab = PATH_TO_TAB[targetInitialPath];
      const canonicalPath = TAB_TO_PATH[mappedTab];
      skipNextPushRef.current = true;
      setIsSecurityAdminModalOpen(false);
      setCurrentTab(mappedTab);
      if (window.location.pathname !== canonicalPath) {
        window.history.replaceState({}, '', canonicalPath);
      }
      document.title = ROUTE_TITLES[canonicalPath] || ROUTE_TITLES['/dashboard'];
      return;
    }

    // Default authenticated landing route -> /dashboard
    skipNextPushRef.current = true;
    setCurrentTab('dashboard');
    window.history.replaceState({}, '', '/dashboard');
    document.title = ROUTE_TITLES['/dashboard'];
  }, [user?.id, user?.role, isAuthLoading]);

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
    document.title = ROUTE_TITLES[targetPath] || 'WHU Operational System – PT Angkasa Pura Indonesia';
  }, [currentTab, isSecurityAdminModalOpen, user?.id, isAuthLoading]);

  // Handle browser Back/Forward navigation cleanly
  useEffect(() => {
    const handlePopState = () => {
      const nextPath = normalizeRoutePath(window.location.pathname);

      if (!user) {
        if (nextPath !== '/login') {
          window.history.replaceState({}, '', '/login');
        }
        document.title = ROUTE_TITLES['/login'];
        return;
      }

      if (nextPath === '/admin') {
        if (hasPerm('Users.Manage')) {
          skipNextPushRef.current = true;
          setIsSecurityAdminModalOpen(true);
        } else {
          showToast('Akses ditolak: halaman /admin hanya untuk Administrator berwenang.');
          window.history.replaceState({}, '', '/dashboard');
          skipNextPushRef.current = true;
          setIsSecurityAdminModalOpen(false);
          setCurrentTab('dashboard');
        }
        return;
      }

      if (PATH_TO_TAB[nextPath]) {
        skipNextPushRef.current = true;
        setIsSecurityAdminModalOpen(false);
        setCurrentTab(PATH_TO_TAB[nextPath]);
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
  }, [user, hasPerm]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 font-sans">
        <div className="w-10 h-10 border-4 border-sky-500/30 border-t-sky-400 rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold tracking-wide text-white">WHU Operational System</p>
        <p className="text-xs text-sky-300/80 mt-1">PT Angkasa Pura Indonesia • Memverifikasi sesi aman...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex font-sans text-[#0F172A] dark:text-slate-100 transition-colors duration-200">
      {/* Toast alert */}
      {toastMessage && (
        <div className="fixed top-18 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-sky-500/30 flex items-center space-x-3 text-xs animate-in fade-in slide-in-from-top-3">
          <div className="p-1 rounded bg-sky-500 text-slate-900">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold">Notifikasi Sistem Operasional</p>
            <p className="text-slate-300 text-[11px]">{toastMessage}</p>
          </div>
        </div>
      )}

      {/* Left Sidebar Navigation (Desktop permanent + Mobile slide-over) */}
      <Sidebar
        activeTab={currentTab}
        setActiveTab={(tab) => {
          if (tab === 'notifications') {
            setBroadcastReport(null);
            setIsNotifModalOpen(true);
          } else {
            if (editingItem && tab !== editingItem.type) {
              setEditingItem(null);
            }
            setCurrentTab(tab);
          }
        }}
        unreadCount={notificationLogs.length}
        onOpenNotifications={() => {
          setBroadcastReport(null);
          setIsNotifModalOpen(true);
        }}
        onExportAllExcel={handleExportAllExcelGuarded}
        isAdmin={isAdmin}
        onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
        onOpenUploadRoster={isAdmin || isSupervisor ? () => handleOpenDutyRoster('upload') : undefined}
        onOpenGeminiAnalytics={() => setIsGeminiModalOpen(true)}
        onOpenMonthlyDraft={isAdmin || isSupervisor ? () => setIsMonthlyDraftModalOpen(true) : undefined}
        onOpenSecurityAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('users') : undefined}
        onOpenZoneConfig={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('zones') : undefined}
        onOpenKkopAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('kkop') : undefined}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        counts={{
          patrols: patrolReports.length,
          occurrences: occurrenceReports.length,
          strikes: strikeReports.length,
          vehicles: vehicleReports.length
        }}
      />

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Main Navigation Top Bar (Max 56px, 1 Row) */}
        <Header
          activeTab={currentTab}
          setActiveTab={(tab) => {
            if (tab === 'notifications') {
              setBroadcastReport(null);
              setIsNotifModalOpen(true);
            } else {
              if (editingItem && tab !== editingItem.type) {
                setEditingItem(null);
              }
              setCurrentTab(tab);
            }
          }}
          unreadCount={notificationLogs.length}
          onOpenNotifications={() => {
            setBroadcastReport(null);
            setIsNotifModalOpen(true);
          }}
          onExportAllExcel={handleExportAllExcelGuarded}
          isAdmin={isAdmin}
          onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
          onOpenUploadRoster={isAdmin || isSupervisor ? () => handleOpenDutyRoster('upload') : undefined}
          onOpenGeminiAnalytics={() => setIsGeminiModalOpen(true)}
          onOpenMonthlyDraft={isAdmin || isSupervisor ? () => setIsMonthlyDraftModalOpen(true) : undefined}
          onOpenSecurityAdmin={hasPerm('Users.Manage') ? () => handleOpenAdminPanel('users') : undefined}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(prev => !prev)}
          syncStatus={syncStatus}
          lastSyncTime={lastSyncTime}
        />

      {/* Main View Area with Tab Transitions */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-5 lg:p-6">
        <div
          key={currentTab}
          className="tab-transition-enter"
        >
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-slate-500 dark:text-slate-400 gap-3 text-sm">
                <div className="w-6 h-6 border-2 border-sky-500/30 border-t-sky-500 rounded-full animate-spin" />
                <span>Memuat modul operasional...</span>
              </div>
            }
          >
            {currentTab === 'dashboard' && (
              <Dashboard
                patrols={patrolReports}
                occurrences={occurrenceReports}
                strikes={strikeReports}
                vehicles={vehicleReports}
                monthlyDocuments={monthlyDocuments}
                onNavigateToForm={(type) => {
                  setEditingItem(null);
                  setCurrentTab(type);
                }}
                onPreviewReport={handlePreviewReport}
                onOpenBroadcast={handleOpenBroadcast}
                onOpenUploadMonthly={() => setIsUploadMonthlyModalOpen(true)}
                onCreateReportWithLocation={handleCreateReportWithLocation}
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
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'patrol' && (
              <PatrolForm
                initialData={editingItem?.type === 'patrol' ? (editingItem.data as PatrolReport) : null}
                isEditMode={editingItem?.type === 'patrol'}
                existingReports={patrolReports}
                isAdmin={isAdmin}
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
                    : null
                }
                isEditMode={editingItem?.type === 'strike'}
                existingReports={strikeReports}
                onCancelEdit={handleCancelEdit}
                onSaveReport={handleSaveStrike}
                onOpenBroadcast={(rep) => handleOpenBroadcast('STRIKE', rep)}
                onOpenDutyRoster={() => handleOpenDutyRoster('calendar')}
                onNavigateToHistory={() => {
                  setEditingItem(null);
                  setPrefilledLocation(null);
                  setCurrentTab('history');
                }}
              />
            )}

            {currentTab === 'vehicle' && (
              <VehicleCheckForm
                initialData={editingItem?.type === 'vehicle' ? (editingItem.data as VehicleCheckReport) : null}
                isEditMode={editingItem?.type === 'vehicle'}
                existingReports={vehicleReports}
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
                onOpenReportForm={(type) => {
                  setEditingItem(null);
                  setCurrentTab(type);
                }}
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
              WHU Operational System
            </span>
            <span>•</span>
            <span>PT Angkasa Pura Indonesia (CGK Airside)</span>
            <span>•</span>
            <span className="text-slate-400 dark:text-slate-500">Wildlife Hazard Management • ICAO Annex 14 &amp; Doc 9137</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-slate-400 dark:text-slate-500 font-mono">
            <span>Airside Safety VHF 118.1 MHz</span>
            {(isAdmin || isSupervisor) && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={handleExportAllExcelGuarded}
                  className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Unduh Excel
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
          />
        )}

        {previewData.isOpen && (
          <ReportPreviewModal
            isOpen={previewData.isOpen}
            onClose={() => setPreviewData(prev => ({ ...prev, isOpen: false }))}
            reportType={previewData.type}
            reportData={previewData.data}
            sequentialDocNumber={previewData.sequentialDocNumber}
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
              showToast('Analisis Tren Gemini AI & rekomendasi mitigasi berhasil diperbarui!');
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
              showToast(`Draft "${newDoc.title}" berhasil diarsipkan ke sistem Arsip Laporan Bulanan!`);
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
      </Suspense>

      {/* PWA In-App Mobile Banner & Offline Indicator */}
      <PWAInstallButton variant="banner" />
      <OfflineIndicator />
      </div>
    </div>
  );
}
