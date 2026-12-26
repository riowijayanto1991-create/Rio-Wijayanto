import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Filter,
  Languages,
  Radio,
  RefreshCw,
  X
} from 'lucide-react';
import {
  ExecutiveReportConfig,
  ManualMonthlyWSREntry,
  MonthlyReportDocument,
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../types';
import type { DailyActivityReport } from '../types/dailyReport';
import type { KkopConfigDocument, KkopSurface } from '../types/kkop';
import { getActiveRosterPersonnel, type RosterPersonnel } from '../utils/dutyRosterService';
import type { AppLanguage } from '../i18n/types';
import { useI18n } from '../i18n/I18nContext';
import { formatLocaleNumber } from '../utils/i18nFormat';
import {
  buildOperationalSummarySnapshot,
  exportOperationalSummaryPdf,
  OperationalSummaryScope
} from '../utils/operationalSummaryPdf';

interface OperationalSummaryPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles: VehicleCheckReport[];
  dailyReports: DailyActivityReport[];
  monthlyDocuments: MonthlyReportDocument[];
  manualEntries: Record<number, ManualMonthlyWSREntry>;
  execConfig: ExecutiveReportConfig;
  kkopSurfaces: KkopSurface[];
  kkopConfig: KkopConfigDocument;
  activePersonnel?: Record<'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA', RosterPersonnel[]>;
  selectedMonth: number;
  selectedYear: number;
  isDashboardAllTime: boolean;
  selectedKkopFilter: string;
  showTestData: boolean;
  syncStatus: 'connecting' | 'synced' | 'error';
  lastSyncTime: string;
  userUid?: string | null;
  generatedBy: string;
}

export const OperationalSummaryPdfModal: React.FC<OperationalSummaryPdfModalProps> = ({
  isOpen,
  onClose,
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
  activePersonnel = getActiveRosterPersonnel(),
  selectedMonth,
  selectedYear,
  isDashboardAllTime,
  selectedKkopFilter,
  showTestData,
  syncStatus,
  lastSyncTime,
  userUid,
  generatedBy
}) => {
  const { lang, t } = useI18n();
  const [scope, setScope] = useState<OperationalSummaryScope>('dashboard');
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);
  const [docLang, setDocLang] = useState<AppLanguage>(lang);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);

  const snapshot = useMemo(() => {
    if (!isOpen) return null;
    return buildOperationalSummarySnapshot({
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
      activePersonnel,
      scope,
      selectedMonth,
      selectedYear,
      isDashboardAllTime,
      selectedKkopFilter,
      includeDrafts,
      includeTestData: showTestData,
      syncStatus,
      lastSyncTime,
      userUid,
      generatedBy,
      lang: docLang
    });
  }, [
    isOpen,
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
    activePersonnel,
    scope,
    selectedMonth,
    selectedYear,
    isDashboardAllTime,
    selectedKkopFilter,
    includeDrafts,
    showTestData,
    syncStatus,
    lastSyncTime,
    userUid,
    generatedBy,
    docLang
  ]);

  if (!isOpen || !snapshot) return null;

  const handleDownloadPdf = () => {
    setIsExporting(true);
    try {
      const result = exportOperationalSummaryPdf({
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
        activePersonnel,
        scope,
        selectedMonth,
        selectedYear,
        isDashboardAllTime,
        selectedKkopFilter,
        includeDrafts,
        includeTestData: showTestData,
        syncStatus,
        lastSyncTime,
        userUid,
        generatedBy,
        lang: docLang
      });
      setDownloadedNotice(
        t('opSummaryPdf.downloadedSuccess', {
          count: formatLocaleNumber(result.totalActivitiesMatched, lang),
          time: result.generatedAtDisplay
        })
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-sky-600 text-white shadow-xs shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  {t('opSummaryPdf.modalTitle')}
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    syncStatus === 'synced'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : syncStatus === 'error'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800'
                  }`}
                >
                  <Radio className={`w-3 h-3 ${syncStatus === 'synced' ? 'animate-pulse' : ''}`} />
                  <span>
                    {syncStatus === 'synced'
                      ? t('opSummaryPdf.liveSyncedBadge')
                      : syncStatus === 'error'
                      ? t('opSummaryPdf.offlineCacheBadge')
                      : t('opSummaryPdf.connectingBadge')}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {t('opSummaryPdf.modalSubtitle', { time: lastSyncTime })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label={t('common.cancel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {/* Scope & Options Controls */}
          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-sky-600" />
                <span>{t('opSummaryPdf.scopeLabel')}</span>
              </span>
              <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: 'dashboard', label: t('opSummaryPdf.scopeDashboard') },
                    { id: 'today', label: t('opSummaryPdf.scopeToday') },
                    { id: 'ytd', label: t('opSummaryPdf.scopeYtd', { year: selectedYear }) },
                    { id: 'all', label: t('opSummaryPdf.scopeAll') }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setScope(item.id)}
                    className={`px-2.5 py-1.5 rounded-md font-semibold text-[11px] transition cursor-pointer ${
                      scope === item.id
                        ? 'bg-sky-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-200 font-medium">
                <input
                  type="checkbox"
                  checked={includeDrafts}
                  onChange={(e) => setIncludeDrafts(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                />
                <span>
                  {t('opSummaryPdf.includeDraftsLabel', {
                    count: formatLocaleNumber(snapshot.counts.draftTotal, lang)
                  })}
                </span>
              </label>

              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1">
                <Languages className="w-3.5 h-3.5 text-sky-600" />
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {t('common.docLanguage')}:
                </span>
                <select
                  value={docLang}
                  onChange={(e) => setDocLang(e.target.value === 'en' ? 'en' : 'id')}
                  aria-label={t('common.docLanguage')}
                  className="bg-transparent font-bold text-slate-900 dark:text-white outline-hidden cursor-pointer text-[11px]"
                >
                  <option value="id">{t('common.languageIndonesian')}</option>
                  <option value="en">{t('common.languageEnglish')}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live Synced Snapshot Preview */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider text-[11px]">
                {t('opSummaryPdf.previewHeading')} — {snapshot.periodLabel}
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                KKOP: {snapshot.kkopLabel} · {snapshot.activeShiftLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <div className="p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
                <div className="text-[10px] font-semibold text-sky-800 dark:text-sky-300 uppercase">WOR</div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {formatLocaleNumber(snapshot.counts.worTotal, lang)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {formatLocaleNumber(snapshot.counts.wildlifeObserved, lang)} {t('dashboard.cardEkorUnit')}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                <div className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 uppercase">WHR</div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {formatLocaleNumber(snapshot.counts.whrTotal, lang)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {t('opSummaryPdf.whrDoneShort', { count: formatLocaleNumber(snapshot.counts.whrCompleted, lang) })}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                <div className="text-[10px] font-semibold text-rose-800 dark:text-rose-300 uppercase">WSR</div>
                <div className="text-lg font-bold font-mono text-rose-700 dark:text-rose-300">
                  {formatLocaleNumber(snapshot.counts.wsrTotal, lang)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Dmg: {formatLocaleNumber(snapshot.counts.wsrDamaging, lang)}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
                <div className="text-[10px] font-semibold text-teal-800 dark:text-teal-300 uppercase">VEH</div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {formatLocaleNumber(snapshot.counts.vehTotal, lang)}
                </div>
                <div className="text-[10px] text-slate-500">
                  S:{snapshot.counts.vehServiceable} · U:{snapshot.counts.vehUnserviceable}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                <div className="text-[10px] font-semibold text-indigo-800 dark:text-indigo-300 uppercase">LKH</div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {formatLocaleNumber(snapshot.counts.lkhTotal, lang)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {t('opSummaryPdf.dailyLogsUnit')}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 uppercase">Strike Rate</div>
                <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                  {snapshot.strikeRateDisplay}
                </div>
                <div className="text-[10px] text-slate-500 truncate" title={snapshot.strikeRateEvalLabel}>
                  /10rb mov
                </div>
              </div>
            </div>

            {/* Recent Matched Records Preview */}
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <span className="font-bold text-[11px] text-slate-700 dark:text-slate-200">
                  {t('opSummaryPdf.logPreviewTitle', {
                    shown: formatLocaleNumber(Math.min(5, snapshot.recentActivities.length), lang),
                    total: formatLocaleNumber(snapshot.totalActivitiesMatched, lang)
                  })}
                </span>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  {t('opSummaryPdf.officialVsDraft', {
                    official: formatLocaleNumber(snapshot.counts.officialTotal, lang),
                    draft: formatLocaleNumber(snapshot.counts.draftTotal, lang)
                  })}
                </span>
              </div>
              {snapshot.recentActivities.length === 0 ? (
                <div className="p-4 text-center text-slate-400 dark:text-slate-500 text-[11px]">
                  {t('opSummaryPdf.noRecordsFound')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto">
                  {snapshot.recentActivities.slice(0, 5).map((row, idx) => (
                    <div key={`${row.docType}-${row.reportNumber}-${idx}`} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.2 rounded font-mono font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                            {row.docType}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white truncate">{row.reportNumber}</span>
                          <span className="text-slate-400 truncate hidden sm:inline">• {row.dateTimeLabel}</span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">{row.summary}</p>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          row.syncBadge === 'Pending Offline'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        }`}
                      >
                        {row.statusLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {downloadedNotice && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{downloadedNotice}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{t('opSummaryPdf.autoSyncFootnote')}</span>
          </span>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadPdf}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {isExporting ? t('opSummaryPdf.generatingBtn') : t('opSummaryPdf.downloadBtn')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
