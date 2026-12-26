import React from 'react';
import {
  Home,
  FileText,
  Truck,
  BarChart3,
  BookOpen,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export type AppTab =
  | 'dashboard'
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
  | 'patrol'
  | 'occurrence'
  | 'strike'
  | 'vehicle'
  | 'daily-report'
  | 'history'
  | 'regulations'
  | 'settings'
  | 'notifications';

export type PrimaryNavKey =
  | 'dashboard'
  | 'reports'
  | 'vehicle'
  | 'analytics'
  | 'regulations'
  | 'settings';

export function resolvePrimaryNavKey(activeTab: AppTab): PrimaryNavKey {
  if (activeTab === 'dashboard') return 'dashboard';
  if (
    activeTab === 'history' ||
    activeTab === 'patrol' ||
    activeTab === 'occurrence' ||
    activeTab === 'strike' ||
    activeTab === 'daily-report'
  ) {
    return 'reports';
  }
  if (activeTab === 'vehicle') return 'vehicle';
  if (
    activeTab === 'wildlife-dashboard' ||
    activeTab === 'analytics-map' ||
    activeTab === 'whmp-risk' ||
    activeTab.startsWith('weather-')
  ) {
    return 'analytics';
  }
  if (activeTab === 'regulations') return 'regulations';
  if (activeTab === 'settings') return 'settings';
  return 'dashboard';
}

interface SidebarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isOpenMobile,
  onCloseMobile,
  isCollapsed = false,
  onToggleCollapse
}) => {
  const { user, isAdmin, logout } = useAuth();
  const activeKey = resolvePrimaryNavKey(activeTab);

  // Max 6 items: Beranda · Laporan · Kendaraan · Analitik · Pustaka Regulasi · Pengaturan (Admin only)
  const navItems: Array<{
    key: PrimaryNavKey;
    label: string;
    targetTab: AppTab;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    {
      key: 'dashboard',
      label: 'Beranda',
      targetTab: 'dashboard',
      icon: Home
    },
    {
      key: 'reports',
      label: 'Laporan',
      targetTab: 'history',
      icon: FileText
    },
    {
      key: 'vehicle',
      label: 'Kendaraan',
      targetTab: 'vehicle',
      icon: Truck
    },
    {
      key: 'analytics',
      label: 'Analitik',
      targetTab: 'wildlife-dashboard',
      icon: BarChart3
    },
    {
      key: 'regulations',
      label: 'Pustaka Regulasi',
      targetTab: 'regulations',
      icon: BookOpen
    },
    {
      key: 'settings',
      label: 'Pengaturan',
      targetTab: 'settings',
      icon: Settings,
      adminOnly: true
    }
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  const handleSelect = (tab: AppTab) => {
    setActiveTab(tab);
    onCloseMobile();
  };

  const renderSidebarBody = (collapsedMode: boolean) => (
    <div className="flex flex-col h-full bg-[var(--bg-card)] text-[var(--text-primary)] border-r border-[var(--border-color)] select-none">
      {/* Sidebar Top Row: Compact brand label + collapse toggle */}
      <div
        className={`h-14 px-3 border-b border-[var(--border-color)] flex items-center ${
          collapsedMode ? 'justify-center' : 'justify-between'
        }`}
      >
        {!collapsedMode && (
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-[var(--accent-text)] tracking-wide block truncate">
              Menu Utama
            </span>
            <span className="text-xs font-bold text-[var(--text-primary)] block truncate">
              CGK / Soekarno-Hatta
            </span>
          </div>
        )}

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)] transition cursor-pointer"
            title={collapsedMode ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            aria-label={collapsedMode ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {collapsedMode ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary 6 Nav Items (No coded badges / no pills) */}
      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1" aria-label="Navigasi Utama">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelect(item.targetTab)}
              title={item.label}
              className={`w-full flex items-center ${
                collapsedMode ? 'justify-center px-2' : 'justify-start px-3 gap-3'
              } min-h-[44px] rounded-xl text-sm transition cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-muted)] font-medium'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                }`}
              />
              {!collapsedMode && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile & Logout */}
      {user && (
        <div className="p-3 border-t border-[var(--border-color)] space-y-2 shrink-0">
          {!collapsedMode && (
            <div className="px-1">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {user.fullName}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {user.pleton || user.role}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              logout();
            }}
            title="Keluar Sesi"
            className={`w-full min-h-[40px] flex items-center ${
              collapsedMode ? 'justify-center px-2' : 'justify-center gap-2 px-3'
            } rounded-xl text-xs font-semibold text-[var(--status-red-text)] bg-[var(--status-red-bg)] border border-[var(--status-red-border)] hover:opacity-90 transition cursor-pointer`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsedMode && <span>Keluar</span>}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block no-print shrink-0 h-screen sticky top-0 z-30 transition-all duration-200 ${
          isCollapsed ? 'w-[68px]' : 'w-[228px]'
        }`}
      >
        {renderSidebarBody(isCollapsed)}
      </aside>

      {isOpenMobile && (
        <div className="lg:hidden no-print fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative w-64 max-w-[82vw] h-full shadow-2xl z-10">
            {renderSidebarBody(false)}
          </div>
        </div>
      )}
    </>
  );
};
