import React, { useState } from 'react';
import {
  Home,
  FileText,
  Truck,
  BarChart3,
  MoreHorizontal,
  BookOpen,
  Settings,
  Scale,
  Sparkles,
  Calendar,
  FileSpreadsheet,
  Sun,
  Moon,
  LogOut,
  X
} from 'lucide-react';
import { AppTab, resolvePrimaryNavKey } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenAskRegulation: () => void;
  onOpenGeminiAnalytics: () => void;
  onOpenDutyRoster: () => void;
  onExportAllExcel?: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenAskRegulation,
  onOpenGeminiAnalytics,
  onOpenDutyRoster,
  onExportAllExcel,
  isDarkMode,
  onToggleDarkMode
}) => {
  const { user, isAdmin, isSupervisor, logout } = useAuth();
  const { lang, setLanguage } = useI18n();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const activeKey = resolvePrimaryNavKey(activeTab);

  const primaryTabs = [
    { key: 'dashboard' as const, label: 'Beranda', tab: 'dashboard' as AppTab, icon: Home },
    { key: 'reports' as const, label: 'Laporan', tab: 'history' as AppTab, icon: FileText },
    { key: 'vehicle' as const, label: 'Kendaraan', tab: 'vehicle' as AppTab, icon: Truck },
    { key: 'analytics' as const, label: 'Analitik', tab: 'wildlife-dashboard' as AppTab, icon: BarChart3 }
  ];

  const isMoreActive = activeKey === 'regulations' || activeKey === 'settings';

  return (
    <>
      <nav
        className="lg:hidden no-print fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-color)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
        aria-label="Navigasi Bawah"
      >
        <div className="grid grid-cols-5 h-16 max-w-md mx-auto">
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const isActive = activeKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                data-compact-btn="true"
                onClick={() => {
                  setIsMoreOpen(false);
                  onSelectTab(item.tab);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition cursor-pointer ${
                  isActive
                    ? 'text-[var(--accent-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            data-compact-btn="true"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition cursor-pointer ${
              isMoreActive || isMoreOpen
                ? 'text-[var(--accent-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            aria-expanded={isMoreOpen}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[11px] leading-none whitespace-nowrap">Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Bottom Sheet for "Lainnya" */}
      {isMoreOpen && (
        <div
          className="lg:hidden no-print fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-color)] p-4 pb-6 space-y-3 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto" />
            <div className="flex items-center justify-between px-1">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  {user?.fullName || 'Menu Lainnya'}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {user?.role} · {user?.pleton || 'WHU CGK'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoreOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                aria-label="Tutup menu lainnya"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  onSelectTab('regulations');
                }}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                <BookOpen className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Pustaka Regulasi</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreOpen(false);
                    onSelectTab('settings');
                  }}
                  className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
                >
                  <Settings className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <span>Pengaturan</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  onOpenAskRegulation();
                }}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                <Scale className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Tanya Regulasi</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  onOpenGeminiAnalytics();
                }}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Analisis AI</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  onOpenDutyRoster();
                }}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                <Calendar className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Jadwal Dinas</span>
              </button>

              {(isAdmin || isSupervisor) && onExportAllExcel && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreOpen(false);
                    onExportAllExcel();
                  }}
                  className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <span>Export Excel</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleDarkMode()}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                {isDarkMode ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                )}
                <span>{isDarkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>

              <button
                type="button"
                onClick={() => setLanguage(lang === 'id' ? 'en' : 'id')}
                className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-2.5 text-left"
              >
                <span className="text-xs font-mono font-bold text-[var(--accent-primary)]">
                  {lang.toUpperCase()}
                </span>
                <span>Bahasa ({lang === 'id' ? 'Indonesia' : 'English'})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsMoreOpen(false);
                logout();
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--status-red-bg)] border border-[var(--status-red-border)] text-[var(--status-red-text)] text-sm font-semibold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar Sesi</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
