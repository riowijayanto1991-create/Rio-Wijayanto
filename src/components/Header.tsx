import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  Sun,
  Moon,
  Sparkles,
  Scale,
  Calendar,
  FileSpreadsheet,
  FileCode,
  ShieldCheck,
  LogOut,
  Wifi,
  WifiOff,
  FlaskConical,
  Radio,
  Upload,
  Menu
} from 'lucide-react';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import { PWAInstallButton } from './PWAInstallButton';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { getDomainLabel } from '../i18n/domainCodes';
import type { DashboardDataMode } from '../utils/dashboardMetrics';
import type { AppTab } from './Sidebar';

interface HeaderProps {
  activeTab: AppTab;
  setActiveTab?: (tab: AppTab) => void;
  unreadCount: number;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onExportAllExcel: () => void;
  isAdmin?: boolean;
  onOpenDutyRoster?: () => void;
  onOpenUploadRoster?: () => void;
  onOpenGeminiAnalytics?: () => void;
  onOpenAskRegulation?: () => void;
  onOpenMonthlyDraft?: () => void;
  onOpenSecurityAdmin?: () => void;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  onToggleMobileSidebar?: () => void;
  syncStatus?: 'connecting' | 'synced' | 'error';
  lastSyncTime?: string;
  isOnline?: boolean;
  dataMode: DashboardDataMode;
  onToggleDataMode: (mode: DashboardDataMode) => void;
  simulationCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  unreadCount,
  onOpenSearch,
  onOpenNotifications,
  onExportAllExcel,
  onOpenDutyRoster,
  onOpenUploadRoster,
  onOpenGeminiAnalytics,
  onOpenAskRegulation,
  onOpenMonthlyDraft,
  onOpenSecurityAdmin,
  isDarkMode = false,
  onToggleDarkMode,
  onToggleMobileSidebar,
  syncStatus = 'synced',
  lastSyncTime = '-',
  isOnline = true,
  dataMode,
  onToggleDataMode,
  simulationCount = 0
}) => {
  const { user, logout, isAdmin, isSupervisor } = useAuth();
  const { lang, setLanguage, t } = useI18n();
  const [activeDuty, setActiveDuty] = useState(() => getActiveDutyInfo());
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isDataMenuOpen, setIsDataMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refreshDuty = () => setActiveDuty(getActiveDutyInfo());
    refreshDuty();
    const interval = setInterval(refreshDuty, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (dataRef.current && !dataRef.current.contains(e.target as Node)) {
        setIsDataMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const roleLabel = user?.role ? t(`roles.${user.role}`) : t('roles.Viewer');
  const userPleton = user?.pleton || getDomainLabel('platoon', activeDuty.pletonCode, lang);
  const initials = (user?.fullName || 'WH')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');

  return (
    <header className="no-print h-14 bg-[var(--bg-header)] text-white border-b border-white/10 sticky top-0 z-30 select-none">
      <div className="w-full h-full px-3 sm:px-5 flex items-center justify-between gap-2">
        {/* Left: Unit Vector Logo + System Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          {onToggleMobileSidebar && (
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              className="hidden sm:flex lg:hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 transition cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          {/* Custom Vector Unit Logo (Runway + Bird Silhouette, no external assets) */}
          <div
            className="h-9 w-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none">
              <path
                d="M5 27L13 11H23L31 27H5Z"
                stroke="#2DD4BF"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d="M18 13V25"
                stroke="#E2E8F0"
                strokeWidth="1.5"
                strokeDasharray="2.5 2.5"
                strokeLinecap="round"
              />
              <path
                d="M9 12C12 9.5 15 10 17 12.5C19.5 9.8 23 9.2 26.5 11.5C23.5 11.5 21 12.6 18 15C15.5 12.8 12.5 12 9 12Z"
                fill="#5EEAD4"
              />
            </svg>
          </div>

          <div className="min-w-0">
            <h1 className="text-[13px] sm:text-sm font-bold tracking-tight text-white truncate">
              WHU Operational · Wildlife Hazard Management
            </h1>
          </div>
        </div>

        {/* Right: Data Mode Marker, Search, Notifications, Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Penanda Mode Data: LIVE vs SIMULASI + Online/Sync indicator */}
          <div className="relative" ref={dataRef}>
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => setIsDataMenuOpen((prev) => !prev)}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                dataMode === 'simulation'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/40 hover:bg-amber-500/30'
                  : !isOnline || syncStatus === 'error'
                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/40 hover:bg-rose-500/30'
                  : 'bg-teal-500/20 text-teal-200 border-teal-400/35 hover:bg-teal-500/30'
              }`}
              title={`Mode data: ${dataMode === 'simulation' ? 'SIMULASI / DEMO' : 'LIVE'} · Terakhir sinkron ${lastSyncTime}`}
              aria-expanded={isDataMenuOpen}
            >
              {dataMode === 'simulation' ? (
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              ) : !isOnline || syncStatus === 'error' ? (
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Radio className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden xs:inline">
                {dataMode === 'simulation'
                  ? 'SIMULASI'
                  : !isOnline
                  ? 'OFFLINE'
                  : 'LIVE'}
              </span>
              <ChevronDown className="w-3 h-3 opacity-80 hidden sm:inline" />
            </button>

            {isDataMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xl p-3 z-50 space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                  <span className="font-bold text-[var(--text-primary)]">Status & Mode Data</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                    {isOnline && syncStatus === 'synced' ? (
                      <>
                        <Wifi className="w-3.5 h-3.5 text-[var(--status-green-text)]" />
                        <span>Online</span>
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-[var(--status-yellow-text)]" />
                        <span>{isOnline ? 'Cache Lokal' : 'Offline'}</span>
                      </>
                    )}
                  </span>
                </div>

                <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Terakhir sinkron: <strong className="text-[var(--text-primary)]">{lastSyncTime}</strong>
                </p>

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-muted)]">
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={() => {
                      onToggleDataMode('live');
                      setIsDataMenuOpen(false);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      dataMode === 'live'
                        ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Data LIVE
                  </button>
                  <button
                    type="button"
                    data-compact-btn="true"
                    onClick={() => {
                      onToggleDataMode('simulation');
                      setIsDataMenuOpen(false);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      dataMode === 'simulation'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Simulasi ({simulationCount})
                  </button>
                </div>

                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  Dataset LIVE dan Simulasi/Demo dipisahkan agar data uji tidak pernah tercampur ke statistik operasional.
                </p>
              </div>
            )}
          </div>

          {/* Search Icon */}
          <button
            type="button"
            data-compact-btn="true"
            onClick={onOpenSearch}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Cari nomor laporan, spesies, atau tanggal"
            aria-label="Cari laporan"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Notifications Bell */}
          <button
            type="button"
            data-compact-btn="true"
            onClick={onOpenNotifications}
            className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Notifikasi & Broadcast"
            aria-label="Notifikasi"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Profile Trigger & Dropdown (Nama, Peran, Pleton) */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              data-compact-btn="true"
              onClick={() => setIsProfileMenuOpen((prev) => !prev)}
              className="min-h-[38px] pl-1.5 pr-2 py-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center gap-2 transition cursor-pointer"
              aria-expanded={isProfileMenuOpen}
              aria-label="Profil Pengguna"
            >
              <div className="w-7 h-7 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="hidden md:block text-left leading-tight max-w-[170px]">
                <p className="text-xs font-semibold text-white truncate">
                  {user?.fullName || 'Petugas WHU'}
                </p>
                <p className="text-[10px] text-slate-300 truncate">
                  {roleLabel} · {userPleton}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-300 hidden sm:inline shrink-0" />
            </button>

            {isProfileMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xl py-2 z-50 text-xs">
                <div className="px-3.5 py-2.5 border-b border-[var(--border-color)]">
                  <p className="font-bold text-sm text-[var(--text-primary)] truncate">
                    {user?.fullName || '-'}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    {roleLabel} · {userPleton}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                    {user?.email || '-'}
                  </p>
                </div>

                <div className="py-1">
                  {onOpenAskRegulation && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenAskRegulation();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <Scale className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Tanya Regulasi (AI Sitasi)</span>
                    </button>
                  )}

                  {onOpenGeminiAnalytics && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenGeminiAnalytics();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Analisis Tren AI Gemini</span>
                    </button>
                  )}

                  {onOpenDutyRoster && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenDutyRoster();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <Calendar className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Jadwal Dinas & Roster</span>
                    </button>
                  )}

                  {(isAdmin || isSupervisor) && onOpenUploadRoster && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenUploadRoster();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Unggah Jadwal Dinas</span>
                    </button>
                  )}

                  {(isAdmin || isSupervisor) && onOpenMonthlyDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenMonthlyDraft();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <FileCode className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Draft Laporan Bulanan</span>
                    </button>
                  )}

                  {(isAdmin || isSupervisor) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onExportAllExcel();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Export Semua Excel</span>
                    </button>
                  )}

                  {isAdmin && onOpenSecurityAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenSecurityAdmin();
                      }}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                      <span className="font-medium">Keamanan & RBAC (Admin)</span>
                    </button>
                  )}

                  {onToggleDarkMode && (
                    <button
                      type="button"
                      onClick={() => onToggleDarkMode()}
                      className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--bg-muted)] transition cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        {isDarkMode ? (
                          <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <Moon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                        )}
                        <span>{isDarkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {isDarkMode ? 'Gelap' : 'Terang'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setLanguage(lang === 'id' ? 'en' : 'id')}
                    className="w-full min-h-[40px] px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--bg-muted)] transition cursor-pointer"
                  >
                    <span className="font-medium">Bahasa Antarmuka</span>
                    <span className="font-mono font-bold text-[var(--accent-text)]">
                      {lang === 'id' ? 'ID' : 'EN'}
                    </span>
                  </button>

                  <PWAInstallButton
                    variant="menu-item"
                    onItemClick={() => setIsProfileMenuOpen(false)}
                  />
                </div>

                <div className="pt-1 mt-1 border-t border-[var(--border-color)] px-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      logout();
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl text-left flex items-center gap-2.5 text-[var(--status-red-text)] hover:bg-[var(--status-red-bg)] font-semibold transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Keluar Sesi</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
