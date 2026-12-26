import React, { useEffect, useState } from 'react';
import { 
  FileText, 
  Search, 
  Download, 
  FileSpreadsheet, 
  Eye, 
  Share2,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Plane,
  Bird,
  Trash2,
  Shield,
  ShieldAlert,
  Lock,
  Unlock,
  AlertOctagon,
  Loader2,
  X,
  Info,
  Edit3,
  Truck,
  FolderArchive,
  Upload,
  FileCode,
  Bookmark,
  Clock,
  Printer,
  Languages
} from 'lucide-react';
import { PatrolReport, OccurrenceReport, WildlifeStrikeReport, VehicleCheckReport, MonthlyReportDocument } from '../types';
import { exportPatrolPDF, exportOccurrencePDF, exportStrikePDF, exportVehiclePDF } from '../utils/pdfExport';
import { exportDailySummaryPDF } from '../utils/dailySummaryPdf';
import {
  exportSinglePatrolToExcel,
  exportSingleOccurrenceToExcel,
  exportSingleStrikeToExcel,
  exportAllToExcel
} from '../utils/excelExport';
import {
  exportPatrolDocx,
  exportOccurrenceDocx,
  exportStrikeDocx
} from '../utils/docxExport';
import { MonthlyReportArchive } from './MonthlyReportArchive';
import { TimeRangeFilter } from './TimeRangeFilter';
import { getChronologicalDocNumber } from '../utils/reportNumberGenerator';
import { parseIndonesianDateToYYYYMMDD } from '../utils/dateUtils';
import { matchesDateRange, normalizeDateBounds, TimeRangeBounds } from '../utils/timeRangeFilter';
import { isLegacyPatrolReport } from '../utils/patrolZoneCalculator';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { AppLanguage } from '../i18n/types';
import { getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleDateTime, formatLocaleNumber, formatLocaleShortDate, formatLocaleTime, formatMonthName } from '../utils/i18nFormat';
import { getPendingQueuedReportIds } from '../utils/offlineSyncQueue';
import { formatFuelDisplay, formatVehicleTimeSingleWib } from '../utils/vehicleCheckEngine';
import { sortUnifiedArchiveItems } from '../utils/archiveSortUtils';

interface ReportHistoryProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles?: VehicleCheckReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  onPreviewReport: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', id: string) => void;
  onEditReport: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', report: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport) => void;
  onOpenBroadcast: (type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE', report: any) => void;
  onDeleteReport: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', id: string, reportNumber: string) => Promise<void> | void;
  onOpenUploadMonthlyModal?: () => void;
  onDeleteMonthlyDocument?: (id: string, title: string) => Promise<void> | void;
  onOpenMonthlyDraft?: () => void;
  onOpenDutyRoster?: () => void;
  onOpenUploadRoster?: () => void;
}

export const ReportHistory: React.FC<ReportHistoryProps> = ({
  patrols,
  occurrences,
  strikes,
  vehicles = [],
  monthlyDocuments = [],
  onPreviewReport,
  onEditReport,
  onOpenBroadcast,
  onDeleteReport,
  onOpenUploadMonthlyModal,
  onDeleteMonthlyDocument,
  onOpenMonthlyDraft,
  onOpenUploadRoster
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const { lang, t, tFor } = useI18n();
  const isViewer = user?.role === 'Viewer';
  const canBulkManage = (isAdmin || isSupervisor) && !isViewer;
  const pendingOfflineIds = new Set(getPendingQueuedReportIds(user?.id));
  const [showTestData, setShowTestData] = useState<boolean>(() => Boolean(user?.isTestAccount));
  const [historySection, setHistorySection] = useState<'daily' | 'monthly'>('daily');
  const [filterType, setFilterType] = useState<'all' | 'draft' | 'patrol' | 'occurrence' | 'strike' | 'vehicle'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'official' | 'draft'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPleton, setSelectedPleton] = useState<string>('all');
  const [selectedVehicleUnit, setSelectedVehicleUnit] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [docLang, setDocLang] = useState<AppLanguage>(lang);

  useEffect(() => {
    setDocLang(lang);
  }, [lang]);

  // Month options for filter
  const MONTH_OPTIONS = [
    { label: formatMonthName('01', lang), indoLabel: 'Januari', val: '01' },
    { label: formatMonthName('02', lang), indoLabel: 'Februari', val: '02' },
    { label: formatMonthName('03', lang), indoLabel: 'Maret', val: '03' },
    { label: formatMonthName('04', lang), indoLabel: 'April', val: '04' },
    { label: formatMonthName('05', lang), indoLabel: 'Mei', val: '05' },
    { label: formatMonthName('06', lang), indoLabel: 'Juni', val: '06' },
    { label: formatMonthName('07', lang), indoLabel: 'Juli', val: '07' },
    { label: formatMonthName('08', lang), indoLabel: 'Agustus', val: '08' },
    { label: formatMonthName('09', lang), indoLabel: 'September', val: '09' },
    { label: formatMonthName('10', lang), indoLabel: 'Oktober', val: '10' },
    { label: formatMonthName('11', lang), indoLabel: 'November', val: '11' },
    { label: formatMonthName('12', lang), indoLabel: 'Desember', val: '12' }
  ];

  // Helper to extract clean YYYY-MM-DD from any report object or date string
  const extractItemIsoDate = (raw: any, displayDate?: string): string => {
    const candidates = [
      raw?.hariTanggal,
      raw?.tanggalKegiatan,
      raw?.tanggalPemeriksaan,
      raw?.tanggalKejadian,
      raw?.createdAt,
      displayDate
    ];
    for (const cand of candidates) {
      if (!cand || typeof cand !== 'string') continue;
      const str = cand.trim();
      // 1. Direct YYYY-MM-DD
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return str;
      }
      // 2. ISO timestamp YYYY-MM-DDTHH:mm
      if (str.includes('T')) {
        const part = str.split('T')[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return part;
      }
      // 3. Indonesian verbal date: "Senin, 25 Oktober 2026"
      const parsedIndo = parseIndonesianDateToYYYYMMDD(str);
      if (parsedIndo) return parsedIndo;

      // 4. DD/MM/YYYY or DD-MM-YYYY
      const ddmmyyyy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (ddmmyyyy) {
        const d = ddmmyyyy[1].padStart(2, '0');
        const m = ddmmyyyy[2].padStart(2, '0');
        const y = ddmmyyyy[3];
        return `${y}-${m}-${d}`;
      }

      // 5. Try JS Date parse
      const timestamp = Date.parse(str);
      if (!isNaN(timestamp)) {
        const d = new Date(timestamp);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
    }
    return '';
  };

  // Admin deletion modal states
  const [itemToDelete, setItemToDelete] = useState<UnifiedItem | null>(null);
  const [deleteReason, setDeleteReason] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Unified items
  type UnifiedItem = {
    type: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
    id: string;
    number: string;
    date: string;
    dateIso: string;
    pleton: string;
    dinas: string;
    pod: string;
    grid?: string;
    summary: string;
    highlight: string;
    updatedAt?: string;
    raw: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport;
  };

  const unifiedList: UnifiedItem[] = sortUnifiedArchiveItems([
    ...strikes.map(s => {
      const docNumber = getChronologicalDocNumber(s, strikes, 'WSR');
      const isoDate = extractItemIsoDate(s, s.hariTanggal);
      const formattedDate = isoDate ? formatLocaleShortDate(isoDate, lang) : s.hariTanggal;
      const dateDisplay = `${formattedDate}, ${formatLocaleTime(s.waktuKejadian, lang, false)}`;
      const damageText = getDomainLabel('damageIndication', s.indikasiKerusakanCode || s.indikasiKerusakan, lang);
      const phaseText = getDomainLabel('flightPhase', s.fasePenerbanganCode || s.fasePenerbangan, lang);
      return {
        type: 'strike' as const,
        id: s.id,
        number: docNumber,
        date: dateDisplay,
        dateIso: isoDate,
        pleton: s.pletonCode || s.pleton,
        dinas: s.dinasCode || s.dinas,
        pod: s.pod,
        grid: s.gridLocation,
        summary: `${s.operatorAirline} (${s.flightNumber}) - ${s.jenisWildlife} — ${s.lokasi}`,
        highlight: t('history.damagePhaseHighlight', { damage: damageText, phase: phaseText }),
        updatedAt: s.updatedAt,
        raw: s
      };
    }),
    ...occurrences.map(o => {
      const docNumber = getChronologicalDocNumber(o, occurrences, 'WHR');
      const isoDate = extractItemIsoDate(o, o.hariTanggal);
      const formattedDate = isoDate ? formatLocaleShortDate(isoDate, lang) : o.hariTanggal;
      const dateDisplay = `${formattedDate}, ${formatLocaleTime(o.waktuKejadian, lang, false)}`;
      const occStatus = getDomainLabel('occurrenceStatus', o.statusCode || o.status, lang);
      return {
        type: 'occurrence' as const,
        id: o.id,
        number: docNumber,
        date: dateDisplay,
        dateIso: isoDate,
        pleton: o.pletonCode || o.pleton,
        dinas: o.dinasCode || o.dinas,
        pod: o.pod,
        grid: o.gridLocation,
        summary: `${o.jenisOccurrence} - ${o.jenisSatwa} (${t('common.countIndividuals', { count: o.jumlahSatwa })})`,
        highlight: t('history.statusLocationHighlight', { status: occStatus, location: o.lokasi }),
        updatedAt: o.updatedAt,
        raw: o
      };
    }),
    ...patrols.map(p => {
      const docNumber = getChronologicalDocNumber(p, patrols, 'WOR');
      const isoDate = extractItemIsoDate(p, p.hariTanggal);
      const formattedDate = isoDate ? formatLocaleShortDate(isoDate, lang) : p.hariTanggal;
      const dateDisplay = `${formattedDate || '-'} (${p.waktuPatroli || '-'})`;
      const isLegacy = isLegacyPatrolReport(p);
      const cleanRoute = p.rutePatroli || '-';
      return {
        type: 'patrol' as const,
        id: p.id,
        number: docNumber,
        date: dateDisplay,
        dateIso: isoDate,
        pleton: p.pletonCode || p.pleton || '-',
        dinas: p.dinasCode || p.dinas || '-',
        pod: (p.pod || []).filter(Boolean).join(', ') || '-',
        grid: p.gridLocation,
        summary: t('history.routeInspectionPrefix', {
          route: `${cleanRoute.slice(0, 75)}${cleanRoute.length > 75 ? '...' : ''}`
        }),
        highlight: `${isLegacy ? t('history.legacyNoZone') : t('history.zoneVersionTag', { version: p.zoneConfigVersion || 1 })} | ${t('history.observedInline', {
          count: t('common.countIndividuals', { count: p.totalPopulasiTeramati || 0 })
        })} | ${t('history.selectiveLethalInline', {
          count: t('common.countIndividuals', { count: p.selectiveLethal?.totalLethal || 0 })
        })}`,
        updatedAt: p.updatedAt,
        raw: p
      };
    }),
    ...vehicles.map(v => {
      const docNumber = getChronologicalDocNumber(v, vehicles, 'VEH');
      const timeStr = formatVehicleTimeSingleWib(v.waktuPengecekan || (v as any).jamPemeriksaan || '');
      const driverStr = v.petugasMenerima || (v as any).pengemudiPemeriksa || t('history.unitDefaultOfficer');
      const prevDriverStr = v.petugasMenyerahkan || (v as any).petugasShiftSebelumnya || '-';
      const lambungStr = v.nomorLambung || (v as any).namaKendaraan || t('history.airsideFleetDefault');
      const platStr = v.platNomor || (v as any).nomorPolisi || '';
      const odoVal = typeof v.odometerKM === 'number' ? v.odometerKM : Number((v as any).odometerAkhir || (v as any).odometerAwal || 0);
      const odoStr = `${formatLocaleNumber(odoVal, lang)} KM`;
      const bbmStr = formatFuelDisplay(v);
      const statusText = getDomainLabel('vehicleServiceability', v.statusKelayakanCode || v.statusKelayakan, lang);
      const isoDate = extractItemIsoDate(v, v.hariTanggal || v.tanggal);
      const formattedDate = isoDate ? formatLocaleShortDate(isoDate, lang) : v.hariTanggal;
      const dateDisplay = `${formattedDate} (${timeStr})`;
      const revSuffix = v.revisionNumber && v.revisionNumber > 0 ? ` · Rev-${v.revisionNumber}` : '';
      return {
        type: 'vehicle' as const,
        id: v.id,
        number: docNumber,
        date: dateDisplay,
        dateIso: isoDate,
        pleton: v.pletonCode || v.pleton,
        dinas: v.dinasCode || v.dinas,
        pod: `${driverStr} (${t('history.handoverLabel', { name: prevDriverStr })})`,
        grid: lambungStr,
        summary: `${v.merkModel?.trim() ? `${v.merkModel} ` : ''}[${lambungStr}${platStr ? ` / ${platStr}` : ''}] | ${t('history.odoLabel', { odo: odoStr })}${revSuffix}`,
        highlight: t('history.vehicleHighlight', {
          status: statusText,
          fuel: bbmStr,
          ammo: formatLocaleNumber(v.amunisiFlareButir ?? 0, lang)
        }),
        updatedAt: v.updatedAt,
        raw: v
      };
    })
  ]);

  // Count total drafts across visible categories
  const totalDrafts = unifiedList.filter(item => (showTestData || !item.raw.isTestData) && item.raw.isDraft).length;
  const hiddenTestItemsCount = unifiedList.filter(item => item.raw.isTestData).length;

  // Filtering
  const filtered = unifiedList.filter(item => {
    if (!showTestData && item.raw.isTestData) return false;

    if (filterType === 'draft') {
      if (!item.raw.isDraft) return false;
    } else if (filterType !== 'all') {
      if (item.type !== filterType) return false;
    }

    if (statusFilter === 'draft' && !item.raw.isDraft) return false;
    if (statusFilter === 'official' && item.raw.isDraft) return false;

    if (selectedPleton !== 'all') {
      const pLower = `${item.pleton} ${(item.raw as any).pleton || ''}`.toLowerCase();
      if (!pLower.includes(selectedPleton.toLowerCase())) return false;
    }

    if (selectedVehicleUnit !== 'all') {
      if (item.type !== 'vehicle') return false;
      const unitCode = String((item.raw as VehicleCheckReport).nomorLambung || '').trim().toLowerCase();
      if (unitCode !== selectedVehicleUnit.toLowerCase()) return false;
    }

    // Filter by Date Range
    if (!matchesDateRange(item.dateIso, item.date, startDate, endDate)) {
      return false;
    }

    // Filter by Month & Year if specified
    if (selectedMonth !== 'all' || selectedYear !== 'all') {
      const itemDateLower = item.date.toLowerCase();
      if (selectedYear !== 'all') {
        const matchesYear = item.dateIso ? item.dateIso.startsWith(selectedYear) : itemDateLower.includes(selectedYear);
        if (!matchesYear) return false;
      }
      if (selectedMonth !== 'all') {
        const targetMonthObj = MONTH_OPTIONS.find(m => m.val === selectedMonth);
        const matchesMonth = item.dateIso 
          ? item.dateIso.slice(5, 7) === selectedMonth 
          : (targetMonthObj && (itemDateLower.includes(targetMonthObj.label.toLowerCase()) || itemDateLower.includes(targetMonthObj.indoLabel.toLowerCase())));
        if (!matchesMonth) return false;
      }
    }

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        item.number.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.pod.toLowerCase().includes(q) ||
        item.highlight.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleTimeRangeChange = (bounds: TimeRangeBounds) => {
    setStartDate(bounds.startDate);
    setEndDate(bounds.endDate);
    if (bounds.startDate || bounds.endDate) {
      setSelectedMonth('all');
      setSelectedYear('all');
    }
  };

  const handleDownloadPDF = (item: UnifiedItem) => {
    if (item.type === 'strike') exportStrikePDF(item.raw as WildlifeStrikeReport, item.number, item.raw.createdAt, docLang);
    else if (item.type === 'occurrence') exportOccurrencePDF(item.raw as OccurrenceReport, item.number, item.raw.createdAt, docLang);
    else if (item.type === 'vehicle') exportVehiclePDF(item.raw as VehicleCheckReport, item.number, item.raw.createdAt, docLang);
    else exportPatrolPDF(item.raw as PatrolReport, item.number, item.raw.createdAt, docLang);
  };

  const handleDownloadExcel = (item: UnifiedItem) => {
    if (item.type === 'patrol') {
      exportSinglePatrolToExcel(item.raw as PatrolReport, docLang);
    } else if (canBulkManage) {
      exportAllToExcel(patrols, occurrences, strikes, vehicles, docLang);
    }
  };

  const handleExportFilteredExcel = () => {
    if (!canBulkManage) return;
    const filteredPatrols = filtered.filter(f => f.type === 'patrol').map(f => f.raw as PatrolReport);
    const filteredOccurrences = filtered.filter(f => f.type === 'occurrence').map(f => f.raw as OccurrenceReport);
    const filteredStrikes = filtered.filter(f => f.type === 'strike').map(f => f.raw as WildlifeStrikeReport);
    const filteredVehicles = filtered.filter(f => f.type === 'vehicle').map(f => f.raw as VehicleCheckReport);
    exportAllToExcel(filteredPatrols, filteredOccurrences, filteredStrikes, filteredVehicles, docLang);
  };

  const handlePrintDailySummary = () => {
    if (filtered.length === 0) return;

    let periodLabel = tFor(docLang, 'history.allPeriodLabel');
    if (startDate || endDate) {
      const normalized = normalizeDateBounds(startDate, endDate);
      if (normalized.startDate && normalized.endDate && normalized.startDate === normalized.endDate) {
        periodLabel = formatLocaleDate(normalized.startDate, docLang, { day: '2-digit', month: 'short', year: 'numeric' });
      } else {
        const startText = normalized.startDate
          ? formatLocaleDate(normalized.startDate, docLang, { day: '2-digit', month: 'short', year: 'numeric' })
          : tFor(docLang, 'history.dateStartBound');
        const endText = normalized.endDate
          ? formatLocaleDate(normalized.endDate, docLang, { day: '2-digit', month: 'short', year: 'numeric' })
          : tFor(docLang, 'history.dateEndBound');
        periodLabel = `${startText} — ${endText}`;
      }
    } else if (selectedMonth !== 'all' || selectedYear !== 'all') {
      const monthName = selectedMonth !== 'all' ? formatMonthName(selectedMonth, docLang) : tFor(docLang, 'history.allMonths');
      const yearLabel = selectedYear !== 'all' ? selectedYear : tFor(docLang, 'history.allYears');
      periodLabel = `${monthName} ${yearLabel}`;
    }

    const activeFilterParts: string[] = [];
    if (filterType !== 'all') activeFilterParts.push(tFor(docLang, 'history.filterTypeLabel', { value: filterType.toUpperCase() }));
    if (statusFilter !== 'all') {
      activeFilterParts.push(
        tFor(docLang, 'history.filterStatusLabel', {
          value: statusFilter === 'official' ? tFor(docLang, 'common.officialShort') : tFor(docLang, 'common.draftShort')
        })
      );
    }
    if (selectedPleton !== 'all') {
      activeFilterParts.push(
        tFor(docLang, 'history.filterPlatoonLabel', {
          value: getDomainLabel('platoon', selectedPleton, docLang)
        })
      );
    }
    if (searchQuery.trim()) activeFilterParts.push(tFor(docLang, 'history.filterKeywordLabel', { value: searchQuery.trim() }));

    exportDailySummaryPDF({
      items: filtered,
      periodLabel,
      filterLabel: activeFilterParts.join(' · '),
      generatedBy: user?.fullName || user?.email || tFor(docLang, 'history.unitDefaultOfficer'),
      lang: docLang
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Export Master Excel Button */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-sky-600" />
            {t('history.title')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {canBulkManage ? t('history.subtitleAdmin') : t('history.subtitleOfficer')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Independent Document Language Selector for PDF/Excel exports */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs"
            title={t('common.docLanguageHint')}
          >
            <Languages className="w-3.5 h-3.5 text-sky-700 shrink-0" />
            <span className="font-semibold text-slate-700 hidden md:inline">{t('common.docLanguage')}:</span>
            <select
              value={docLang}
              onChange={(e) => setDocLang(e.target.value === 'en' ? 'en' : 'id')}
              aria-label={t('common.docLanguage')}
              className="bg-transparent font-bold text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value="id">{t('common.languageIndonesian')}</option>
              <option value="en">{t('common.languageEnglish')}</option>
            </select>
          </div>

          {(hiddenTestItemsCount > 0 || user?.isTestAccount) && (
            <button
              type="button"
              onClick={() => setShowTestData((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                showTestData
                  ? 'bg-amber-500 text-slate-950 border-amber-600'
                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
              }`}
            >
              {showTestData
                ? t('history.showTestData')
                : t('history.hideTestData', { count: formatLocaleNumber(hiddenTestItemsCount, lang) })}
            </button>
          )}
          {canBulkManage && (
            <button
              type="button"
              onClick={() => exportAllToExcel(patrols, occurrences, strikes, vehicles, docLang)}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-2 shadow transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{t('history.exportExcelAll')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Switcher between Daily Reports vs. Monthly Reports Archive */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
        <div className="flex items-center gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => setHistorySection('daily')}
            className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
              historySection === 'daily'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            <FileText className="w-4 h-4 text-sky-600" />
            <span>{t('history.tabDaily')}</span>
            <span className="ml-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {formatLocaleNumber(filtered.length, lang)}
            </span>
          </button>

          {canBulkManage && (
            <button
              type="button"
              onClick={() => setHistorySection('monthly')}
              className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                historySection === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <FolderArchive className="w-4 h-4 text-indigo-600" />
              <span>{t('history.tabMonthly')}</span>
              <span className="ml-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                {formatLocaleNumber(monthlyDocuments.length, lang)}
              </span>
            </button>
          )}
        </div>

        {canBulkManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenMonthlyDraft && (
              <button
                type="button"
                onClick={onOpenMonthlyDraft}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                title={t('history.monthlyDraftTooltip')}
              >
                <FileCode className="w-3.5 h-3.5 text-amber-200" />
                <span>{t('history.monthlyDraftBtn')}</span>
              </button>
            )}

            {onOpenUploadRoster && (
              <button
                type="button"
                onClick={onOpenUploadRoster}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
                title={t('history.uploadRosterTooltip')}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('history.uploadRosterBtn')}</span>
              </button>
            )}

            {onOpenUploadMonthlyModal && (
              <button
                type="button"
                onClick={onOpenUploadMonthlyModal}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('history.uploadMonthlyBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {historySection === 'monthly' && canBulkManage ? (
        <MonthlyReportArchive
          documents={monthlyDocuments}
          onOpenUploadModal={onOpenUploadMonthlyModal || (() => {})}
          onDeleteDocument={onDeleteMonthlyDocument || (() => {})}
          onOpenMonthlyDraft={onOpenMonthlyDraft}
        />
      ) : (
        <>
          {/* RBAC Security Policy Status Bar */}
          <div className={`p-4 rounded-xl border transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${
        isAdmin
          ? 'bg-amber-500/10 border-amber-500/30'
          : isSupervisor
          ? 'bg-sky-50 border-sky-200'
          : 'bg-slate-50 border-slate-200'
      }`}>
        <div className="flex items-start sm:items-center gap-3">
          <div className={`p-2 rounded-lg shrink-0 ${
            isAdmin ? 'bg-amber-500/20 text-amber-700' : isSupervisor ? 'bg-sky-100 text-sky-700' : 'bg-slate-200 text-slate-700'
          }`}>
            {isAdmin ? <Shield className="w-5 h-5 text-amber-600" /> : <Lock className="w-5 h-5 text-slate-600" />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-900 text-sm">
                {isAdmin
                  ? t('history.accessAdmin')
                  : isSupervisor
                  ? t('history.accessSupervisor')
                  : isViewer
                  ? 'Mode Baca-Saja (Viewer)'
                  : t('history.accessOfficer')}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                isAdmin
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : isSupervisor
                  ? 'bg-sky-100 text-sky-900 border-sky-300'
                  : 'bg-slate-200 text-slate-700 border-slate-300'
              }`}>
                {isAdmin
                  ? t('history.accessAdminBadge')
                  : isSupervisor
                  ? t('history.accessSupervisorBadge')
                  : isViewer
                  ? 'READ-ONLY VIEWER'
                  : t('history.accessOfficerBadge')}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {isAdmin
                ? t('history.accessAdminDesc')
                : isSupervisor
                ? t('history.accessSupervisorDesc')
                : isViewer
                ? 'Akun Viewer dapat melihat arsip, pratinjau dokumen, serta mengekspor PDF/DOCX tanpa mengubah atau menghapus data.'
                : t('history.accessOfficerDesc')}
            </p>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        {/* Type selector tabs */}
        <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-lg flex-wrap gap-y-1">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded transition font-medium cursor-pointer ${
              filterType === 'all' ? 'bg-white text-slate-900 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('history.allTypes')} ({formatLocaleNumber(unifiedList.length, lang)})
          </button>
          <button
            onClick={() => {
              setFilterType('draft');
              setStatusFilter('all');
            }}
            className={`px-3 py-1.5 rounded transition font-medium flex items-center gap-1.5 cursor-pointer ${
              filterType === 'draft' ? 'bg-amber-500 text-slate-950 shadow-xs font-extrabold' : 'text-amber-800 hover:text-amber-950'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 fill-current" />
            <span>{t('common.draftShort')} ({formatLocaleNumber(totalDrafts, lang)})</span>
          </button>
          <button
            onClick={() => setFilterType('patrol')}
            title={t('history.patrolTooltip')}
            className={`px-3 py-1.5 rounded transition font-medium cursor-pointer ${
              filterType === 'patrol' ? 'bg-sky-600 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('history.typePatrol')} ({formatLocaleNumber(patrols.length, lang)})
          </button>
          <button
            onClick={() => setFilterType('occurrence')}
            title={t('history.occurrenceTooltip')}
            className={`px-3 py-1.5 rounded transition font-medium cursor-pointer ${
              filterType === 'occurrence' ? 'bg-amber-600 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('history.typeOccurrence')} ({formatLocaleNumber(occurrences.length, lang)})
          </button>
          <button
            onClick={() => setFilterType('strike')}
            title={t('history.strikeTooltip')}
            className={`px-3 py-1.5 rounded transition font-medium cursor-pointer ${
              filterType === 'strike' ? 'bg-rose-700 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('history.typeStrike')} ({formatLocaleNumber(strikes.length, lang)})
          </button>
          <button
            onClick={() => setFilterType('vehicle')}
            title={t('history.vehicleTooltip')}
            className={`px-3 py-1.5 rounded transition font-medium cursor-pointer ${
              filterType === 'vehicle' ? 'bg-teal-700 text-white font-bold' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('history.typeVehicle')} ({formatLocaleNumber(vehicles.length, lang)})
          </button>
        </div>

        {/* Filter controls */}
        <div className="flex items-center space-x-2 flex-1 max-w-xl flex-wrap gap-y-1">
          <div className="relative flex-1 min-w-[140px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('history.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-sky-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 font-semibold"
            title={t('history.filterStatusTooltip')}
          >
            <option value="all">{t('history.allStatus')}</option>
            <option value="official">{t('history.statusOfficial')}</option>
            <option value="draft">{t('history.statusDraft')} ({formatLocaleNumber(totalDrafts, lang)})</option>
          </select>

          <select
            value={selectedPleton}
            onChange={e => setSelectedPleton(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700"
            title={t('history.filterPlatoonTooltip')}
          >
            <option value="all">{t('history.allPlatoons')}</option>
            <option value="Alpha">{getDomainLabel('platoon', 'ALPHA', lang)}</option>
            <option value="Bravo">{getDomainLabel('platoon', 'BRAVO', lang)}</option>
            <option value="Charlie">{getDomainLabel('platoon', 'CHARLIE', lang)}</option>
            <option value="Delta">{getDomainLabel('platoon', 'DELTA', lang)}</option>
          </select>

          {vehicles.length > 0 && (
            <select
              value={selectedVehicleUnit}
              onChange={e => {
                setSelectedVehicleUnit(e.target.value);
                if (e.target.value !== 'all') setFilterType('vehicle');
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 font-semibold"
              title="Filter per kendaraan operasional"
            >
              <option value="all">Semua Kendaraan</option>
              {Array.from(new Set(vehicles.map(v => v.nomorLambung).filter(Boolean))).map(unit => (
                <option key={unit} value={unit}>{unit}</option>
              ))}
            </select>
          )}

          <select
            value={selectedMonth}
            onChange={e => {
              const val = e.target.value;
              setSelectedMonth(val);
              if (val !== 'all') {
                setStartDate('');
                setEndDate('');
              }
            }}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 font-semibold"
            title={t('history.filterMonthTooltip')}
          >
            <option value="all">{t('history.allMonths')}</option>
            {MONTH_OPTIONS.map(m => (
              <option key={m.val} value={m.val}>{m.label}</option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={e => {
              const val = e.target.value;
              setSelectedYear(val);
              if (val !== 'all') {
                setStartDate('');
                setEndDate('');
              }
            }}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 font-semibold"
            title={t('history.filterYearTooltip')}
          >
            <option value="all">{t('history.allYears')}</option>
            <option value="2026">2026</option>
            <option value="2025">2025</option>
            <option value="2024">2024</option>
          </select>
        </div>
      </div>

      {/* Modular Time-Range Filter Component */}
      <TimeRangeFilter
        startDate={startDate}
        endDate={endDate}
        onChange={handleTimeRangeChange}
        totalCount={unifiedList.filter(item => showTestData || !item.raw.isTestData).length}
        filteredCount={filtered.length}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintDailySummary}
              disabled={filtered.length === 0}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-700 hover:bg-sky-600 text-white flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title={
                filtered.length === 0
                  ? t('history.summaryButtonDisabledEmpty')
                  : t('history.printDailySummaryTitle')
              }
              aria-label={t('history.printDailySummary')}
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('history.printDailySummary')}</span>
            </button>

            {canBulkManage &&
              filtered.length > 0 &&
              (startDate ||
                endDate ||
                searchQuery ||
                filterType !== 'all' ||
                statusFilter !== 'all' ||
                selectedPleton !== 'all' ||
                selectedMonth !== 'all' ||
                selectedYear !== 'all') && (
                <button
                  type="button"
                  onClick={handleExportFilteredExcel}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                  title={t('history.exportFilteredTooltip')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('history.exportFilteredExcel', { count: formatLocaleNumber(filtered.length, lang) })}</span>
                </button>
              )}
          </div>
        }
      />

      {/* Pending Draft Notification Banner */}
      {totalDrafts > 0 && filterType !== 'draft' && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-amber-500 text-white rounded-lg shrink-0">
              <Bookmark className="w-4 h-4 fill-current" />
            </div>
            <div>
              <p className="font-bold text-amber-900">
                {t('history.pendingDraftBannerTitle', { count: totalDrafts })}
              </p>
              <p className="text-[11px] text-amber-800">
                {t('history.pendingDraftBannerDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setFilterType('draft');
              setStatusFilter('all');
            }}
            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg font-bold text-xs shrink-0 cursor-pointer transition shadow-xs flex items-center gap-1.5"
          >
            <Bookmark className="w-3.5 h-3.5 fill-current" />
            <span>{t('history.viewAllDrafts', { count: formatLocaleNumber(totalDrafts, lang) })}</span>
          </button>
        </div>
      )}

      {/* Reports Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
              <tr>
                <th className="p-3">{t('history.colTypeDoc')}</th>
                <th className="p-3">{t('history.colTimePlatoon')}</th>
                <th className="p-3">{t('history.colSummary')}</th>
                <th className="p-3">{t('history.colPod')}</th>
                <th className="p-3 text-center">{t('history.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-xs text-slate-400 font-medium">
                    {t('history.emptyTitle')}
                  </td>
                </tr>
              ) : (
                filtered.map(item => (
                  <tr key={item.id} className={item.raw.isDraft ? 'bg-amber-50/50 hover:bg-amber-100/60 transition' : 'hover:bg-slate-50 transition'}>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <span 
                          title={
                            item.type === 'strike' 
                              ? t('history.strikeTooltip')
                              : item.type === 'occurrence' 
                              ? t('history.occurrenceTooltip')
                              : item.type === 'vehicle' 
                              ? t('history.vehicleTooltip')
                              : t('history.patrolTooltip')
                          }
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] uppercase cursor-help ${
                            item.type === 'strike' ? 'bg-rose-100 text-rose-800' :
                            item.type === 'occurrence' ? 'bg-amber-100 text-amber-800' : 
                            item.type === 'vehicle' ? 'bg-teal-100 text-teal-800' : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {item.type === 'strike'
                            ? t('history.typeStrike')
                            : item.type === 'occurrence'
                            ? t('history.typeOccurrence')
                            : item.type === 'vehicle'
                            ? t('history.typeVehicle')
                            : t('history.typePatrol')}
                        </span>
                        {item.raw.isDraft && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-extrabold text-[10px] bg-amber-500 text-slate-950 uppercase shadow-xs">
                            <Bookmark className="w-2.5 h-2.5 fill-current" />
                            {t('common.draftShort')}
                          </span>
                        )}
                        {!item.raw.isDraft && (item.type === 'patrol' || item.type === 'occurrence' || item.type === 'strike') && (() => {
                          const repRaw = item.raw as PatrolReport | OccurrenceReport | WildlifeStrikeReport;
                          const isVal =
                            repRaw.reportStatusCode === 'VALIDATED' ||
                            Boolean(repRaw.validatedAt) ||
                            Boolean(repRaw.signatures?.supervisor?.signedAt);
                          return (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                                isVal
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-sky-100 text-sky-900 border-sky-300'
                              }`}
                            >
                              {isVal ? t('pdfDoc.verifiedStatus') : t('pdfDoc.submittedStatus')}
                            </span>
                          );
                        })()}
                        {Boolean((item.raw as any).revisionNumber && (item.raw as any).revisionNumber > 0) && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-bold text-[10px] bg-amber-100 text-amber-900 border border-amber-300">
                            Rev-{(item.raw as any).revisionNumber}
                          </span>
                        )}
                        {item.type === 'occurrence' && (item.raw as OccurrenceReport).riskAssessment?.residualTier && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-bold text-[10px] bg-amber-50 text-amber-900 border border-amber-200">
                            Risk: {(item.raw as OccurrenceReport).riskAssessment?.residualTier}
                          </span>
                        )}
                        {item.type === 'strike' && (item.raw as WildlifeStrikeReport).incidentClassification && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-bold text-[10px] bg-rose-50 text-rose-900 border border-rose-200">
                            {(item.raw as WildlifeStrikeReport).incidentClassification}
                          </span>
                        )}
                        {item.raw.isTestData && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-extrabold text-[10px] bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                            {t('common.testDataBadge')}
                          </span>
                        )}
                        {(pendingOfflineIds.has(item.id) || (item.raw as any).syncStatus === 'pending_offline') && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded font-bold text-[10px] bg-sky-100 text-sky-900 border border-sky-300">
                            {t('history.pendingSyncBadge')}
                          </span>
                        )}
                        {item.grid && (
                          <span className="font-mono text-[10px] font-bold text-sky-800 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                            {item.grid}
                          </span>
                        )}
                        {item.updatedAt && !item.raw.isDraft && (
                          <span 
                            className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-300 flex items-center gap-0.5"
                            title={t('history.editedTooltip', { time: formatLocaleDateTime(item.updatedAt, lang) })}
                          >
                            <Edit3 className="w-2.5 h-2.5" />
                            {t('history.editedBadge')}
                          </span>
                        )}
                      </div>
                      <p className="font-mono font-bold text-slate-800">{item.number}</p>
                      {item.raw.isDraft && item.raw.draftSavedAt ? (
                        <p className="text-[10px] text-amber-700 font-semibold mt-0.5 flex items-center gap-1" title={t('history.draftSavedTooltip')}>
                          <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                          <span>
                            {t('history.draftSavedAtLabel')}{' '}
                            {formatLocaleDateTime(item.raw.draftSavedAt, lang)}
                          </span>
                        </p>
                      ) : item.raw.createdAt ? (
                        <p className="text-[10px] text-slate-400 font-sans mt-0.5" title={t('history.createdAtTooltip')}>
                          {t('history.createdAtInline', { time: formatLocaleDateTime(item.raw.createdAt, lang) })}
                        </p>
                      ) : null}
                    </td>

                    <td className="p-3">
                      <p className="font-medium text-slate-800">{item.date}</p>
                      <p className="text-[11px] text-slate-500">
                        {getDomainLabel('platoon', item.pleton, lang)} • {getShiftDisplay(item.dinas, lang)}
                      </p>
                    </td>

                    <td className="p-3 max-w-md">
                      <p className="font-semibold text-slate-800">{item.summary}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{item.highlight}</p>
                    </td>

                    <td className="p-3 text-slate-700 font-medium">
                      {item.pod}
                    </td>

                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        <button
                          onClick={() => onPreviewReport(item.type, item.id)}
                          className="px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition flex items-center gap-1 cursor-pointer"
                          title={t('history.previewTooltip')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('history.previewBtn')}</span>
                        </button>

                        {!isViewer && item.raw.isDraft ? (
                          <button
                            onClick={() => onEditReport(item.type, item.raw)}
                            className="px-2.5 py-1 text-xs font-bold text-amber-950 bg-amber-400 hover:bg-amber-300 border border-amber-500 rounded transition flex items-center gap-1 cursor-pointer shadow-xs"
                            title={t('history.continueDraftTooltip')}
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-900" />
                            <span>{t('history.continueDraftBtn')}</span>
                          </button>
                        ) : !isViewer && !isAdmin && !isSupervisor && (item.raw.reportStatusCode === 'VALIDATED' || Boolean((item.raw as any).validatedAt) || Boolean(item.raw.signatures?.supervisor?.signedAt)) ? (
                          <span
                            className="px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-1"
                            title="Laporan sudah disahkan Supervisor/Dept Head dan terkunci bagi Petugas"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Terkunci</span>
                          </span>
                        ) : !isViewer ? (
                          <button
                            onClick={() => onEditReport(item.type, item.raw)}
                            className="px-2 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded transition flex items-center gap-1 cursor-pointer"
                            title={t('history.editTooltip')}
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                            <span>{t('history.editBtn')}</span>
                          </button>
                        ) : null}

                        <button
                          onClick={() => handleDownloadPDF(item)}
                          className="p-1.5 text-slate-700 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded transition cursor-pointer"
                          title={t('history.downloadPdfTooltip')}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        {item.type !== 'vehicle' && (
                          <button
                            onClick={() => {
                              if (item.type === 'patrol') void exportPatrolDocx(item.raw as PatrolReport, docLang);
                              else if (item.type === 'occurrence') void exportOccurrenceDocx(item.raw as OccurrenceReport, docLang);
                              else void exportStrikeDocx(item.raw as WildlifeStrikeReport, docLang);
                            }}
                            className="p-1.5 text-slate-700 hover:text-sky-700 bg-slate-100 hover:bg-sky-50 rounded transition cursor-pointer"
                            title="Unduh Dokumen Word (.docx)"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {item.type !== 'vehicle' && (item.type === 'patrol' || canBulkManage) && (
                          <button
                            onClick={() => {
                              if (item.type === 'occurrence') exportSingleOccurrenceToExcel(item.raw as OccurrenceReport, docLang);
                              else if (item.type === 'strike') exportSingleStrikeToExcel(item.raw as WildlifeStrikeReport, docLang);
                              else handleDownloadExcel(item);
                            }}
                            className="p-1.5 text-slate-700 hover:text-emerald-600 bg-slate-100 hover:bg-emerald-50 rounded transition cursor-pointer"
                            title={t('history.downloadExcelTooltip')}
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {!isViewer && (
                          <button
                            onClick={() => onOpenBroadcast(item.type.toUpperCase() as any, item.raw)}
                            className="p-1.5 text-slate-700 hover:text-sky-600 bg-slate-100 hover:bg-sky-50 rounded transition cursor-pointer"
                            title={t('history.broadcastTooltip')}
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Admin Delete Report Button — Administrator only */}
                        {isAdmin && !isViewer && (
                          <button
                            onClick={() => setItemToDelete(item)}
                            className="p-1.5 rounded transition cursor-pointer flex items-center gap-1 text-rose-600 hover:text-white hover:bg-rose-600 bg-rose-50 border border-rose-200"
                            title={t('history.deleteTooltip')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95">
            {/* Modal Header */}
            <div className="bg-rose-900 text-white p-4.5 flex items-center justify-between border-b border-rose-950">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-rose-500/30 text-rose-100 rounded-lg border border-rose-400/40">
                  <AlertOctagon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">{t('history.deleteConfirmTitle')}</h3>
                  <p className="text-[11px] text-rose-200">{t('history.deleteConfirmSub')}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setItemToDelete(null);
                  setDeleteReason('');
                }}
                aria-label={t('history.closeModalAria')}
                className="text-rose-300 hover:text-white p-1 rounded-md transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs">
              <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-rose-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">{t('history.deleteWarningTitle')}</p>
                  <p className="text-[11px] text-rose-800 mt-0.5 leading-relaxed">
                    {t('history.deleteWarningBody')}
                  </p>
                </div>
              </div>

              {/* Document Overview */}
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2 font-mono text-[11px]">
                <div className="flex justify-between items-center pb-1.5 border-b border-slate-200">
                  <span className="text-slate-500 font-sans font-medium">{t('history.docNumberLabel')}</span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-300">
                    {itemToDelete.number}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-sans">{t('history.deleteDocCategory')}</span>
                  <span className="font-semibold uppercase text-slate-800">
                    {itemToDelete.type === 'strike' 
                      ? t('history.categoryStrikeLong')
                      : itemToDelete.type === 'occurrence' 
                      ? t('history.categoryOccurrenceLong')
                      : itemToDelete.type === 'vehicle'
                      ? t('history.categoryVehicleLong')
                      : t('history.categoryPatrolLong')}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-sans">{t('history.dateShiftLabel')}</span>
                  <span className="text-slate-800">{itemToDelete.date} • {getShiftDisplay(itemToDelete.dinas, lang)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-sans">{t('history.podLabel')}</span>
                  <span className="text-slate-800">{itemToDelete.pod} ({getDomainLabel('platoon', itemToDelete.pleton, lang)})</span>
                </div>
                <div className="pt-2 border-t border-slate-200 text-slate-700 text-xs font-sans">
                  <p className="text-[11px] text-slate-500 font-medium mb-0.5">{t('history.summaryLabel')}</p>
                  <p className="font-medium text-slate-800">{itemToDelete.summary}</p>
                </div>
              </div>

              {/* Audit Reason Input */}
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  {t('history.deleteReasonLabel')}
                </label>
                <input
                  type="text"
                  value={deleteReason}
                  onChange={e => setDeleteReason(e.target.value)}
                  placeholder={t('history.deleteReasonPlaceholder')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    setItemToDelete(null);
                    setDeleteReason('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={async () => {
                    setIsDeleting(true);
                    try {
                      await onDeleteReport(itemToDelete.type, itemToDelete.id, itemToDelete.number);
                      setItemToDelete(null);
                      setDeleteReason('');
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('history.deletingBtn')}</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('history.confirmDeleteBtn')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
