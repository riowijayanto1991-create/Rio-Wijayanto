import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  ShieldAlert,
  Plane,
  ClipboardList,
  FolderArchive,
  BarChart3,
  MapPin,
  CloudSun,
  ShieldCheck,
  Users,
  Layers,
  Activity,
  FileCode,
  Upload,
  Search
} from 'lucide-react';
import type { AppTab } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { PatrolReport, OccurrenceReport, WildlifeStrikeReport } from '../types';
import { WildlifeHotspotMap } from './WildlifeHotspotMap';
import { AirsideRunwayMap } from './AirsideRunwayMap';
import {
  computeDashboardMetrics,
  ZoneLiveRow,
  DashboardDataMode,
  filterDatasetByDataMode,
  toJakartaYmd
} from '../utils/dashboardMetrics';
import { subscribeToZoneConfig } from '../services/firestoreService';
import { DEFAULT_ZONES_SEED } from '../config/defaultZoneConfig';
import { ZoneConfigItem } from '../types/zoneConfig';
import { createDefaultExecutiveReportConfig } from '../utils/executiveReportEngine';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import { KkopSurface, KkopConfigDocument } from '../types/kkop';

interface LaporanHubBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenSearch: () => void;
  onOpenMonthlyDraft?: () => void;
  onOpenUploadMonthly?: () => void;
}

export const LaporanHubBar: React.FC<LaporanHubBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
  onOpenMonthlyDraft,
  onOpenUploadMonthly
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const isViewer = user?.role === 'Viewer';

  const tabs: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    hideForViewer?: boolean;
  }> = [
    { id: 'history', label: 'Riwayat & Arsip', icon: FolderArchive },
    { id: 'patrol', label: 'WOR (Observasi)', icon: FileText, hideForViewer: true },
    { id: 'occurrence', label: 'WHR (Hazard)', icon: ShieldAlert, hideForViewer: true },
    { id: 'strike', label: 'WSR (Strike)', icon: Plane, hideForViewer: true },
    { id: 'daily-report', label: 'Laporan Harian Unit', icon: ClipboardList, hideForViewer: true }
  ];

  return (
    <div className="no-print mb-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2 shadow-[var(--card-shadow)]">
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5 lg:pb-0">
        {tabs
          .filter((t) => !(isViewer && t.hideForViewer))
          .map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-compact-btn="true"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          data-compact-btn="true"
          onClick={onOpenSearch}
          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Cari Laporan</span>
        </button>

        {(isAdmin || isSupervisor) && onOpenMonthlyDraft && (
          <button
            type="button"
            data-compact-btn="true"
            onClick={onOpenMonthlyDraft}
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer"
          >
            <FileCode className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Draft Bulanan</span>
          </button>
        )}

        {(isAdmin || isSupervisor) && onOpenUploadMonthly && (
          <button
            type="button"
            data-compact-btn="true"
            onClick={onOpenUploadMonthly}
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span>Unggah Bulanan</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface AnalitikHubBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

export const AnalitikHubBar: React.FC<AnalitikHubBarProps> = ({ activeTab, onSelectTab }) => {
  const isWeather = activeTab.startsWith('weather-');

  const tabs: Array<{
    id: AppTab;
    label: string;
    active: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'wildlife-dashboard',
      label: 'Dashboard Performa',
      active: activeTab === 'wildlife-dashboard',
      icon: BarChart3
    },
    {
      id: 'analytics-map',
      label: 'Peta & Zona 1–6',
      active: activeTab === 'analytics-map',
      icon: MapPin
    },
    {
      id: 'whmp-risk',
      label: 'WHMP Risk',
      active: activeTab === 'whmp-risk',
      icon: ShieldAlert
    },
    {
      id: 'weather-current',
      label: 'Intelijen Cuaca (WBWHI)',
      active: isWeather,
      icon: CloudSun
    }
  ];

  return (
    <div className="no-print mb-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-2 flex items-center gap-1 overflow-x-auto shadow-[var(--card-shadow)]">
      {tabs.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            data-compact-btn="true"
            onClick={() => onSelectTab(item.id)}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
              item.active
                ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};

interface AnalyticsMapWorkspaceProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  zoneRows?: ZoneLiveRow[];
  kkopSurfaces: KkopSurface[];
  kkopConfig: KkopConfigDocument;
  dataMode: DashboardDataMode;
  onPreviewReport: (type: 'patrol' | 'occurrence' | 'strike', id: string) => void;
  onCreateReportWithLocation?: (
    type: 'occurrence' | 'strike',
    loc: {
      latitude: number;
      longitude: number;
      gridLocation: string;
      runwayTaxiway: string;
      lokasi: string;
      distanceFromArpKm: number;
    }
  ) => void;
  onOpenBroadcast: (type: 'PATROL' | 'OCCURRENCE' | 'STRIKE', report: any) => void;
  onOpenKkopAdmin?: () => void;
}

export const AnalyticsMapWorkspace: React.FC<AnalyticsMapWorkspaceProps> = ({
  patrols,
  occurrences,
  strikes,
  zoneRows: externalZoneRows,
  kkopSurfaces,
  kkopConfig,
  dataMode,
  onPreviewReport,
  onCreateReportWithLocation,
  onOpenBroadcast,
  onOpenKkopAdmin
}) => {
  const { user } = useAuth();
  const { lang } = useI18n();
  const isViewer = user?.role === 'Viewer';
  const [mapMode, setMapMode] = useState<'hotspot' | 'grid'>('hotspot');
  const [selectedGridCell, setSelectedGridCell] = useState<string | null>(null);
  const [zones, setZones] = useState<ZoneConfigItem[]>(DEFAULT_ZONES_SEED);

  useEffect(() => {
    if (externalZoneRows) return;
    const unsub = subscribeToZoneConfig((cfg) => {
      if (cfg?.zones?.length) setZones(cfg.zones);
    });
    return () => unsub();
  }, [externalZoneRows]);

  const zoneRows = useMemo(() => {
    if (externalZoneRows) return externalZoneRows;
    const duty = getActiveDutyInfo();
    const dateYmd = toJakartaYmd(new Date()) || new Date().toISOString().slice(0, 10);
    return computeDashboardMetrics({
      patrols,
      occurrences,
      strikes,
      vehicles: [],
      dailyReports: [],
      monthlyDocuments: [],
      manualEntries: {},
      execConfig: createDefaultExecutiveReportConfig(),
      zones,
      currentShift: {
        dateYmd,
        shiftType: duty.shiftCode === 'APMG' ? 'MALAM' : 'PAGI',
        shiftCode: duty.shiftCode === 'APMG' ? 'APMG' : 'APME',
        pletonCode: duty.pletonCode
      },
      dataMode,
      lang
    }).zoneRows;
  }, [externalZoneRows, patrols, occurrences, strikes, zones, dataMode, lang]);

  const visiblePatrols = filterDatasetByDataMode(patrols, dataMode).filter((p) => !p.isDraft);
  const visibleOccurrences = filterDatasetByDataMode(occurrences, dataMode).filter((o) => !o.isDraft);
  const visibleStrikes = filterDatasetByDataMode(strikes, dataMode).filter((s) => !s.isDraft);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Peta Sebaran Sisi Udara & Zona 1–6
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Data non-draft · Mode {dataMode === 'simulation' ? 'Simulasi' : 'Live'} · KKOP v{kkopConfig.activeVersion || 0} ({kkopSurfaces.length} surface)
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-muted)]">
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setMapMode('hotspot')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mapMode === 'hotspot'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Peta GPS & Hotspot
          </button>
          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setMapMode('grid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mapMode === 'grid'
                ? 'bg-[var(--accent-primary)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Grid Airside 14×7
          </button>
        </div>
      </div>

      {/* Ringkasan Zona 1-6 */}
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-4 shadow-[var(--card-shadow)]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Ringkasan Zona 1–6 (Dinas Berjalan)
          </h3>
          {onOpenKkopAdmin && (
            <button
              type="button"
              data-compact-btn="true"
              onClick={onOpenKkopAdmin}
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              Kelola GeoJSON KKOP
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {zoneRows.map((z) => (
            <div
              key={z.zoneId}
              className="p-3 rounded-xl bg-[var(--bg-muted)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                  Zona {z.zoneId} · {z.shortName}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Sub-area {z.subAreaFilled}/{z.subAreaTotal} · {z.totalEkor} ekor
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[var(--text-primary)] shrink-0">
                {z.status === 'nihil'
                  ? 'Nihil'
                  : z.status === 'ada_temuan'
                  ? 'Ada Temuan'
                  : z.status === 'tidak_diamati'
                  ? 'Tidak Diamati'
                  : 'Belum'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {mapMode === 'hotspot' ? (
        <WildlifeHotspotMap
          patrols={visiblePatrols}
          occurrences={visibleOccurrences}
          strikes={visibleStrikes}
          allPatrols={visiblePatrols}
          allOccurrences={visibleOccurrences}
          allStrikes={visibleStrikes}
          onPreviewReport={(type, id) => onPreviewReport(type, id)}
          onCreateReportWithLocation={isViewer ? undefined : onCreateReportWithLocation}
          onOpenBroadcast={(type, rep) => onOpenBroadcast(type, rep)}
          onOpenKkopAdmin={onOpenKkopAdmin}
        />
      ) : (
        <AirsideRunwayMap
          patrols={visiblePatrols}
          occurrences={visibleOccurrences}
          strikes={visibleStrikes}
          selectedGridCell={selectedGridCell}
          onSelectGrid={(grid) => setSelectedGridCell(grid)}
          onSelectReport={(type, id) => onPreviewReport(type, id)}
          onOpenBroadcast={(type, rep) => onOpenBroadcast(type, rep)}
        />
      )}
    </div>
  );
};

interface SettingsWorkspacePageProps {
  onOpenSecurityTab: (tab: 'users' | 'audit' | 'system' | 'zones' | 'kkop') => void;
}

export const SettingsWorkspacePage: React.FC<SettingsWorkspacePageProps> = ({
  onOpenSecurityTab
}) => {
  const sections: Array<{
    tab: 'users' | 'audit' | 'zones' | 'kkop' | 'system';
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      tab: 'users',
      title: 'Pengguna & Hak Akses (RBAC)',
      desc: 'Kelola daftar akun terotorisasi, peran petugas/supervisor/admin, dan akun uji/simulasi.',
      icon: Users
    },
    {
      tab: 'zones',
      title: 'Konfigurasi Zona 1–6 WOR',
      desc: 'Atur daftar sub-area, batas operasional runway/taxiway/apron, dan aturan observasi.',
      icon: Layers
    },
    {
      tab: 'kkop',
      title: 'Layer GeoJSON KKOP',
      desc: 'Unggah dan aktifkan versi batas kawasan keselamatan operasi penerbangan.',
      icon: MapPin
    },
    {
      tab: 'audit',
      title: 'Jejak Audit Keamanan',
      desc: 'Tinjau riwayat perubahan laporan, login, ekspor data, dan integritas log.',
      icon: Activity
    },
    {
      tab: 'system',
      title: 'Sistem & Kuota Layanan',
      desc: 'Pantau status layanan AI, pemeriksaan konfigurasi operasional, dan kesiapan sistem.',
      icon: ShieldCheck
    }
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-5 shadow-[var(--card-shadow)]">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">
          Pengaturan Sistem (Administrator)
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Pilih modul konfigurasi untuk membuka panel pengelolaan resmi. Perubahan peran, zona, dan KKOP tercatat dalam audit log.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <button
              key={sec.tab}
              type="button"
              onClick={() => onOpenSecurityTab(sec.tab)}
              className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] p-5 text-left hover:border-[var(--accent-primary)] transition shadow-[var(--card-shadow)] flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">{sec.title}</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{sec.desc}</p>
              </div>
              <span className="text-xs font-semibold text-[var(--accent-text)]">
                Buka pengaturan →
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
