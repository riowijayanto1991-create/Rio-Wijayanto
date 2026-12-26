import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bird,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  DownloadCloud,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileWarning,
  Info,
  Layers,
  Lock,
  Plane,
  Printer,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Table,
  Trash2,
  TrendingUp,
  Unlock,
  Upload,
  XCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LabelList
} from 'recharts';
import {
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  VehicleCheckReport,
  MonthlyReportDocument,
  ManualMonthlyWSREntry,
  ExecutiveReportConfig,
  StrikeDamageCategory,
  StrikeRateProposal,
  MonthlyAircraftMovementRecord
} from '../types';
import type { DailyActivityReport } from '../types/dailyReport';
import {
  compileMultiYearWildlifeMetrics,
  exportWildlifeAnalyticsToExcel,
  MultiYearAnalyticsResult
} from '../utils/wildlifeAnalyticsCalculator';
import { getNormalizedMonthIndex } from '../utils/dateUtils';
import { toNumber } from '../utils/monthlyExcelParser';
import {
  ExecutivePdfIntegrityError,
  exportWildlifeOperationalCorporatePDF
} from '../utils/corporatePdfReport';
import {
  buildExecutiveReportDataset,
  buildPeriodSummary,
  createDefaultExecutiveReportConfig,
  ExecutivePeriodSummary,
  ExecutiveReportDataset,
  normalizeExecutiveReportConfig
} from '../utils/executiveReportEngine';
import {
  buildStrikeRateThresholdAlert,
  CANADA_BENCHMARK_DISCLAIMER_EN,
  CANADA_BENCHMARK_DISCLAIMER_ID,
  computeStrikeRateMetrics,
  computeUnbackedStrikeMonths,
  createDefaultStrikeRateSettings,
  DEFAULT_DAMAGING_CATEGORIES,
  DEFAULT_MOVEMENT_SOURCE,
  evaluateStrikeRateCategory,
  filterFinalStrikeReportsForPeriod,
  hasMonthlyMovementsBreakdown,
  isCategoryConsideredDamaging,
  normalizeStrikeRateSettings,
  PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
  PROPOSED_TARGET_STATUS_DEFAULT,
  reconcileActiveSourceWithFinalReports,
  resolvePeriodMovementFallback,
  resolveStrikeDamageCategory,
  STRIKE_DAMAGE_CATEGORY_META,
  STRIKE_RATE_CAVEAT_EN,
  STRIKE_RATE_CAVEAT_ID,
  VALID_DAMAGE_CATEGORIES
} from '../utils/strikeRateEngine';
import { fmtDec, fmtInt, fmtPct, fmtYear } from '../utils/numberFormat';
import { printChartSection } from '../utils/printChart';
import { classifyMonthRowData, formatMonthlyCellForReport } from '../utils/monthlyReportStatus';
import {
  PrintStaticBarChart,
  PrintStaticComparisonChart,
  PrintStaticSpeciesChart
} from './PrintStaticBarChart';
import {
  subscribeToManualMonthlyWSR,
  saveManualMonthlyWSRToFirestore,
  clearManualMonthlyWSRFromFirestore,
  subscribeToExecutiveReportConfig,
  saveExecutiveReportConfigToFirestore,
  subscribeToStrikeRateProposals,
  submitStrikeRateProposalToFirestore,
  reviewStrikeRateProposalInFirestore,
  updateAircraftMovementsWithAudit
} from '../services/firestoreService';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX
} from '../data/wildlifePopulationAnalyticsData';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { translateStatic } from '../i18n/translator';
import { AppLanguage } from '../i18n/types';
import { formatSpeciesDisplay, resolveCanonicalCode } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleNumber, formatMonthName } from '../utils/i18nFormat';
import {
  DEFAULT_ACUAN_REGULASI,
  DEFAULT_KOP_NAMA_DIVISI,
  formatOfficialFooter,
  normalizeAcuanRegulasi,
  normalizeKopNamaDivisi,
  scanReportFreeTextForRestrictedTerms,
  setRuntimeAcuanRegulasi,
  setRuntimeKopNamaDivisi
} from '../utils/corporateTextRules';
import type { RegulationDoc } from '../types/regulations';
import { RegulationRefSelector } from './regulations/RegulationRefSelector';

interface WildlifeStrikePopulationDashboardProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicleReports?: VehicleCheckReport[];
  dailyReports?: DailyActivityReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  onNavigateToForm?: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle') => void;
  onCreateStrikeForPeriod?: (prefill: {
    year: number;
    monthIndex: number;
    monthName: string;
    suggestedHariTanggal: string;
  }) => void;
  onOpenUploadMonthly?: () => void;
  regulations?: RegulationDoc[];
  staleVerificationMonths?: number;
  onOpenRegulationDetail?: (regId: string) => void;
}

const MONTHS_INFO = [
  { index: 0, name: 'Januari', short: 'Jan', season: 'Musim Migrasi EAAF' },
  { index: 1, name: 'Februari', short: 'Feb', season: 'Puncak Migrasi & Hujan' },
  { index: 2, name: 'Maret', short: 'Mar', season: 'Pancaroba Awal' },
  { index: 3, name: 'April', short: 'Apr', season: 'Pancaroba Serangga' },
  { index: 4, name: 'Mei', short: 'Mei', season: 'Pancaroba Akhir' },
  { index: 5, name: 'Juni', short: 'Jun', season: 'Kemarau Awal' },
  { index: 6, name: 'Juli', short: 'Jul', season: 'Kemarau & Thermal' },
  { index: 7, name: 'Agustus', short: 'Ags', season: 'Puncak Kemarau' },
  { index: 8, name: 'September', short: 'Sep', season: 'Pancaroba Awal' },
  { index: 9, name: 'Oktober', short: 'Okt', season: 'Awal Migrasi Selatan' },
  { index: 10, name: 'November', short: 'Nov', season: 'Musim Migrasi Penuh' },
  { index: 11, name: 'Desember', short: 'Des', season: 'Puncak Monsun & Migrasi' }
];

const createEmptyManualMap = (yearNum: number): Record<number, ManualMonthlyWSREntry> => {
  const map: Record<number, ManualMonthlyWSREntry> = {};
  MONTHS_INFO.forEach((m) => {
    map[m.index] = {
      monthIndex: m.index,
      monthName: m.name,
      year: yearNum,
      totalStrike: 0,
      strikeWithDamage: 0,
      confirmedNoDamage: 0,
      damageUnknown: 0,
      strikeNoDamage: 0,
      totalOccurrence: 0,
      totalPatroli: 0,
      totalSatwa: 0,
      notes: ''
    };
  });
  return map;
};

export const WildlifeStrikePopulationDashboard: React.FC<WildlifeStrikePopulationDashboardProps> = ({
  patrols,
  occurrences,
  strikes,
  vehicleReports = [],
  dailyReports = [],
  monthlyDocuments = [],
  onNavigateToForm,
  onCreateStrikeForPeriod,
  onOpenUploadMonthly,
  regulations = [],
  staleVerificationMonths = 12,
  onOpenRegulationDetail
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const { lang, t, speciesOverrides } = useI18n();
  const [docLang, setDocLang] = useState<AppLanguage>(lang);
  useEffect(() => {
    setDocLang(lang);
  }, [lang]);

  const td = (key: string, params?: Record<string, string | number>) =>
    translateStatic(docLang, key, params);

  const canModifyManualCloud = isAdmin || isSupervisor;
  const isDeptHeadOrAdmin =
    isAdmin ||
    isSupervisor ||
    /head|kepala|supervisor|duty/i.test(user?.jabatan || '');

  const [activeTab, setActiveTab] = useState<'manual' | 'movements' | 'species' | 'summary'>('manual');
  const [selectedYear, setSelectedYear] = useState<'2025' | '2026' | '2027'>('2026');
  const [selectedSpeciesRisk, setSelectedSpeciesRisk] = useState<string>('all');
  const [showExecSettingsDrawer, setShowExecSettingsDrawer] = useState<boolean>(false);

  // Strike Rate Period Selector state (Kumulatif YTD default, Bulan tertentu, atau Rentang bebas)
  const [ratePeriodMode, setRatePeriodMode] = useState<'ytd' | 'month' | 'range'>('ytd');
  const [rateSelectedMonth, setRateSelectedMonth] = useState<number>(() => new Date().getMonth());
  const [rateStartDate, setRateStartDate] = useState<string>('2026-01-01');
  const [rateEndDate, setRateEndDate] = useState<string>('2026-12-31');

  useEffect(() => {
    setRateStartDate(`${selectedYear}-01-01`);
    setRateEndDate(`${selectedYear}-12-31`);
  }, [selectedYear]);

  const [savedManualEntries, setSavedManualEntries] = useState<Record<number, ManualMonthlyWSREntry>>({});
  const [formData, setFormData] = useState<Record<number, ManualMonthlyWSREntry>>(() =>
    createEmptyManualMap(2026)
  );
  const [execConfig, setExecConfig] = useState<ExecutiveReportConfig>(() =>
    createDefaultExecutiveReportConfig()
  );
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);

  // Aircraft Movements Input & Officer Proposal Queue
  const [movementDrafts, setMovementDrafts] = useState<MonthlyAircraftMovementRecord[]>(() =>
    Array.from({ length: 12 }, () => ({
      arrivals: 0,
      departures: 0,
      total: 0,
      source: DEFAULT_MOVEMENT_SOURCE
    }))
  );
  const [movementReason, setMovementReason] = useState<string>('');
  const [periodMovDraft, setPeriodMovDraft] = useState<{
    arrivals: number;
    departures: number;
    totalMovements: number;
    source: string;
    notes: string;
  }>({
    arrivals: 0,
    departures: 0,
    totalMovements: 0,
    source: DEFAULT_MOVEMENT_SOURCE,
    notes: ''
  });
  const [periodMovReason, setPeriodMovReason] = useState<string>('');
  const [isSavingMovement, setIsSavingMovement] = useState<boolean>(false);
  const [isSubmittingProposal, setIsSubmittingProposal] = useState<boolean>(false);
  const [proposals, setProposals] = useState<StrikeRateProposal[]>([]);
  const [proposalReviewNotes, setProposalReviewNotes] = useState<Record<string, string>>({});
  const [proposalMonthIdx, setProposalMonthIdx] = useState<number>(() => new Date().getMonth());

  const [officerName, setOfficerName] = useState<string>(user?.fullName || t('population.defaultOfficer'));
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [showManualBarChart, setShowManualBarChart] = useState<boolean>(true);
  const [manualBarMetric, setManualBarMetric] = useState<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi'>('strikes');
  const [summaryBarMetric, setSummaryBarMetric] = useState<'strikes' | 'occurrences' | 'birds'>('strikes');

  const [showFreeTextScanner, setShowFreeTextScanner] = useState<boolean>(false);

  const freeTextScanResult = useMemo(
    () =>
      isAdmin
        ? scanReportFreeTextForRestrictedTerms({
            patrols,
            occurrences,
            strikes,
            vehicleReports,
            dailyReports
          })
        : { items: [], scannedReportsCount: 0 },
    [isAdmin, patrols, occurrences, strikes, vehicleReports, dailyReports]
  );

  useEffect(() => {
    const unsubConfig = subscribeToExecutiveReportConfig((cfg) => {
      const normalized = normalizeExecutiveReportConfig(cfg);
      setExecConfig(normalized);
      setRuntimeAcuanRegulasi(normalized.acuanRegulasi);
      setRuntimeKopNamaDivisi(normalized.kopNamaDivisi);
    });
    return () => unsubConfig();
  }, []);

  useEffect(() => {
    setRuntimeAcuanRegulasi(execConfig.acuanRegulasi);
    setRuntimeKopNamaDivisi(execConfig.kopNamaDivisi);
  }, [execConfig.acuanRegulasi, execConfig.kopNamaDivisi]);

  useEffect(() => {
    const unsubProposals = subscribeToStrikeRateProposals(
      (items) => setProposals(items),
      undefined,
      canModifyManualCloud ? undefined : user?.id
    );
    return () => unsubProposals();
  }, [canModifyManualCloud, user?.id]);

  // Keep movement drafts synchronized with active selectedYear & execConfig
  useEffect(() => {
    const details = execConfig.monthlyMovementDetails?.[selectedYear];
    const totalsArr = execConfig.monthlyAircraftMovements?.[selectedYear] || [];
    setMovementDrafts(
      Array.from({ length: 12 }, (_, idx) => {
        const d = details?.[idx];
        const fallbackTot = Math.max(0, Math.round(Number(totalsArr[idx]) || 0));
        const arrivals = Math.max(0, Math.round(Number(d?.arrivals) || 0));
        const departures = Math.max(0, Math.round(Number(d?.departures) || 0));
        const total = arrivals + departures > 0 ? arrivals + departures : Math.max(0, Math.round(Number(d?.total) || 0), fallbackTot);
        return {
          arrivals,
          departures,
          total,
          source: String(d?.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
          notes: d?.notes,
          updatedAt: d?.updatedAt,
          updatedBy: d?.updatedBy
        };
      })
    );
    const periodFallback = resolvePeriodMovementFallback(execConfig, selectedYear);
    setPeriodMovDraft({
      arrivals: periodFallback?.arrivals || 0,
      departures: periodFallback?.departures || 0,
      totalMovements: periodFallback?.totalMovements || 0,
      source: periodFallback?.source || DEFAULT_MOVEMENT_SOURCE,
      notes: periodFallback?.notes || ''
    });
  }, [execConfig, selectedYear]);

  const hasFormEntriesForCurrentYear = useMemo(() => {
    return Object.keys(savedManualEntries).length > 0 || hasUnsavedChanges;
  }, [savedManualEntries, hasUnsavedChanges]);

  const execDataset: ExecutiveReportDataset = useMemo(() => {
    const yNum = Number(selectedYear) || 2026;
    return buildExecutiveReportDataset({
      yearNum: yNum,
      patrols,
      occurrences,
      strikes,
      monthlyDocuments,
      manualEntries:
        yNum === 2025
          ? undefined
          : hasFormEntriesForCurrentYear
          ? formData
          : undefined,
      manualEntries2025: yNum === 2025 && hasFormEntriesForCurrentYear ? formData : undefined,
      config: execConfig,
      lang: docLang
    });
  }, [
    selectedYear,
    patrols,
    occurrences,
    strikes,
    monthlyDocuments,
    formData,
    hasFormEntriesForCurrentYear,
    execConfig,
    docLang
  ]);

  const analytics: MultiYearAnalyticsResult = useMemo(() => {
    const yNum = Number(selectedYear) || 2026;
    return compileMultiYearWildlifeMetrics(strikes, occurrences, patrols, monthlyDocuments, {
      yearNum: yNum,
      manualEntries:
        yNum !== 2025 && hasFormEntriesForCurrentYear ? formData : undefined,
      manualEntries2025:
        yNum === 2025 && hasFormEntriesForCurrentYear ? formData : undefined,
      config: execConfig
    });
  }, [
    strikes,
    occurrences,
    patrols,
    monthlyDocuments,
    selectedYear,
    hasFormEntriesForCurrentYear,
    formData,
    execConfig
  ]);

  // Subscribe to Firestore manual entries
  useEffect(() => {
    const yNum = Number(selectedYear) || 2026;
    setSavedManualEntries({});
    setFormData(createEmptyManualMap(yNum));
    setHasUnsavedChanges(false);
    setConfirmDelete(false);

    const unsubscribe = subscribeToManualMonthlyWSR(selectedYear, (entries) => {
      const normalized = createEmptyManualMap(yNum);
      if (entries) {
        Object.keys(entries).forEach((k) => {
          const idx = Number(k);
          const item = entries[idx];
          if (idx >= 0 && idx < 12 && item) {
            const tot = toNumber(item.totalStrike);
            const dam = Math.min(tot, toNumber(item.strikeWithDamage));
            const confNo =
              item.confirmedNoDamage !== undefined
                ? Math.min(Math.max(0, tot - dam), toNumber(item.confirmedNoDamage))
                : 0;
            const unk =
              item.damageUnknown !== undefined
                ? Math.min(Math.max(0, tot - dam - confNo), toNumber(item.damageUnknown))
                : Math.max(0, tot - dam - confNo);
            normalized[idx] = {
              monthIndex: idx,
              monthName: MONTHS_INFO[idx].name,
              year: yNum,
              totalStrike: tot,
              strikeWithDamage: dam,
              confirmedNoDamage: confNo,
              damageUnknown: unk,
              strikeNoDamage: confNo,
              totalOccurrence: toNumber(item.totalOccurrence),
              totalPatroli: toNumber(item.totalPatroli),
              totalSatwa: toNumber(item.totalSatwa),
              notes: item.notes || '',
              updatedAt: item.updatedAt,
              updatedBy: item.updatedBy
            };
          }
        });
        setSavedManualEntries(entries);
      }
      setFormData(normalized);
      setHasUnsavedChanges(false);
    });

    return () => unsubscribe();
  }, [selectedYear]);

  const filteredSpecies = useMemo(() => {
    if (selectedSpeciesRisk === 'all') return execDataset.speciesRows;
    return execDataset.speciesRows.filter((sp) => sp.kategoriRisiko === selectedSpeciesRisk);
  }, [execDataset.speciesRows, selectedSpeciesRisk]);

  const handleSaveExecutiveConfig = async (nextConfig: ExecutiveReportConfig, successText: string) => {
    setIsSavingConfig(true);
    try {
      const normalized = normalizeExecutiveReportConfig({
        ...nextConfig,
        updatedAt: new Date().toISOString(),
        updatedBy: user?.fullName || officerName
      });
      await saveExecutiveReportConfigToFirestore(normalized, user?.fullName || officerName);
      setExecConfig(normalized);
      setFeedbackMsg({ type: 'success', text: successText });
      setTimeout(() => setFeedbackMsg(null), 4000);
    } catch (err) {
      console.error('Failed saving executive report config:', err);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menyimpan konfigurasi laporan eksekutif. Pastikan izin Admin/Dept Head aktif.'
      });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleToggleMonthLock = async (monthIdx: number) => {
    if (!isDeptHeadOrAdmin) return;
    const periodKey = `${selectedYear}-${String(monthIdx + 1).padStart(2, '0')}`;
    const currentlyLocked = Boolean(execConfig.monthLocks?.[periodKey]?.locked);
    const nextLocks = {
      ...(execConfig.monthLocks || {}),
      [periodKey]: {
        locked: !currentlyLocked,
        lockedAt: new Date().toISOString(),
        lockedBy: user?.fullName || officerName,
        note: !currentlyLocked ? 'Dikunci final oleh Dept Head / Admin' : 'Dibuka kembali ke status berjalan'
      }
    };
    await handleSaveExecutiveConfig(
      { ...execConfig, monthLocks: nextLocks },
      !currentlyLocked
        ? `Periode ${formatMonthName(monthIdx, lang, false)} ${selectedYear} berhasil dikunci (FINAL).`
        : `Periode ${formatMonthName(monthIdx, lang, false)} ${selectedYear} dibuka kembali (BERJALAN).`
    );
  };

  const handleMovementInputChange = (monthIdx: number, rawVal: string) => {
    const val = Math.max(0, parseInt(rawVal, 10) || 0);
    setExecConfig((prev) => {
      const prevArr = prev.monthlyAircraftMovements?.[selectedYear] || new Array(12).fill(0);
      const nextArr = Array.from({ length: 12 }, (_, idx) => (idx === monthIdx ? val : prevArr[idx] || 0));
      return {
        ...prev,
        monthlyAircraftMovements: {
          ...(prev.monthlyAircraftMovements || {}),
          [selectedYear]: nextArr
        }
      };
    });
  };

  const handleDownloadExecutivePdf = (allowDraftWatermark = false) => {
    try {
      const yNum = Number(selectedYear) || 2026;
      const fileName = exportWildlifeOperationalCorporatePDF({
        selectedYear,
        officerName,
        officerNip: user?.nip,
        metricFocus: manualBarMetric,
        dataset: execDataset,
        patrols,
        occurrences,
        strikes,
        monthlyDocuments,
        manualEntries: yNum !== 2025 && hasFormEntriesForCurrentYear ? formData : undefined,
        config: execConfig,
        includeMultiYearAndSpecies: true,
        allowDraftWatermark,
        lang: docLang
      });
      setFeedbackMsg({
        type: 'success',
        text: allowDraftWatermark
          ? `PDF Draft (dengan watermark) berhasil diunduh: ${fileName}`
          : t('population.pdfGeneratedMsg', { fileName })
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      if (err instanceof ExecutivePdfIntegrityError) {
        setFeedbackMsg({
          type: 'error',
          text: `Ekspor PDF Final diblokir karena validasi integritas gagal: ${err.integrity.errors.map((e) => e.message).join(' | ')}`
        });
      } else {
        setFeedbackMsg({
          type: 'error',
          text: 'Terjadi kesalahan saat menyusun PDF Eksekutif.'
        });
      }
    }
  };

  const handleFieldChange = (
    monthIdx: number,
    field: keyof ManualMonthlyWSREntry,
    rawVal: string
  ) => {
    const yNum = Number(selectedYear) || 2026;
    setFormData((prev) => {
      const curr = prev[monthIdx] || createEmptyManualMap(yNum)[monthIdx];
      const next: ManualMonthlyWSREntry = { ...curr };

      if (field === 'notes') {
        next.notes = rawVal;
      } else {
        const numVal = Math.max(0, parseInt(rawVal, 10) || 0);
        if (field === 'totalStrike') {
          next.totalStrike = numVal;
          if (next.strikeWithDamage > numVal) {
            next.strikeWithDamage = numVal;
          }
          const maxNoDmg = Math.max(0, next.totalStrike - next.strikeWithDamage);
          const curConf = Math.min(maxNoDmg, Math.max(0, toNumber(next.confirmedNoDamage)));
          next.confirmedNoDamage = curConf;
          next.strikeNoDamage = curConf;
          next.damageUnknown = Math.max(0, next.totalStrike - next.strikeWithDamage - curConf);
        } else if (field === 'strikeWithDamage') {
          next.strikeWithDamage = numVal;
          if (numVal > next.totalStrike) {
            next.totalStrike = numVal;
          }
          const maxNoDmg = Math.max(0, next.totalStrike - next.strikeWithDamage);
          const curConf = Math.min(maxNoDmg, Math.max(0, toNumber(next.confirmedNoDamage)));
          next.confirmedNoDamage = curConf;
          next.strikeNoDamage = curConf;
          next.damageUnknown = Math.max(0, next.totalStrike - next.strikeWithDamage - curConf);
        } else if (field === 'confirmedNoDamage') {
          const maxNoDmg = Math.max(0, next.totalStrike - next.strikeWithDamage);
          const curConf = Math.min(maxNoDmg, numVal);
          next.confirmedNoDamage = curConf;
          next.strikeNoDamage = curConf;
          next.damageUnknown = Math.max(0, next.totalStrike - next.strikeWithDamage - curConf);
        } else if (field === 'totalOccurrence') {
          next.totalOccurrence = numVal;
        } else if (field === 'totalPatroli') {
          next.totalPatroli = numVal;
        } else if (field === 'totalSatwa') {
          next.totalSatwa = numVal;
        }
      }

      return { ...prev, [monthIdx]: next };
    });
    setHasUnsavedChanges(true);
  };

  const handleAutofillFromReports = () => {
    const targetYearNum = Number(selectedYear) || 2026;
    const damagingCats = normalizeStrikeRateSettings(execConfig.strikeRateSettings).damagingCategories;
    const strikeArr = new Array(12).fill(0);
    const damageArr = new Array(12).fill(0);
    const confNoDamageArr = new Array(12).fill(0);
    const unknownArr = new Array(12).fill(0);
    const occArr = new Array(12).fill(0);
    const patrolArr = new Array(12).fill(0);
    const satwaArr = new Array(12).fill(0);

    const parseMonthYear = (hariTanggal?: string, createdAt?: string) => {
      if (createdAt) {
        const d = new Date(createdAt);
        if (!isNaN(d.getTime())) return { month: d.getMonth(), year: d.getFullYear() };
      }
      if (hariTanggal) {
        const ym = hariTanggal.match(/\b(20\d{2})\b/);
        const yr = ym ? parseInt(ym[1], 10) : 2026;
        const mi = getNormalizedMonthIndex(hariTanggal);
        if (mi !== -1) return { month: mi, year: yr };
      }
      return null;
    };

    strikes.forEach((s) => {
      if (s.isDraft || s.isTestData) return;
      const p = parseMonthYear(s.hariTanggal, s.createdAt);
      if (p && p.year === targetYearNum && p.month >= 0 && p.month < 12) {
        strikeArr[p.month]++;
        const cat = resolveStrikeDamageCategory(s);
        if (isCategoryConsideredDamaging(cat, damagingCats)) {
          damageArr[p.month]++;
        } else if (cat === 'Damage Unknown') {
          unknownArr[p.month]++;
        } else {
          confNoDamageArr[p.month]++;
        }
      }
    });

    occurrences.forEach((o) => {
      if (o.isDraft || o.isTestData) return;
      const p = parseMonthYear(o.hariTanggal, o.createdAt);
      if (p && p.year === targetYearNum && p.month >= 0 && p.month < 12) {
        occArr[p.month]++;
      }
    });

    patrols.forEach((pItem) => {
      if (pItem.isDraft || pItem.isTestData) return;
      const p = parseMonthYear(pItem.hariTanggal, pItem.createdAt);
      if (p && p.year === targetYearNum && p.month >= 0 && p.month < 12) {
        patrolArr[p.month]++;
        satwaArr[p.month] += pItem.totalPopulasiTeramati || 0;
      }
    });

    monthlyDocuments.forEach((doc) => {
      if (Number(doc.periodeTahun) === targetYearNum) {
        const mIdx = getNormalizedMonthIndex(doc.periodeBulan);
        if (mIdx >= 0 && mIdx < 12) {
          strikeArr[mIdx] = Math.max(strikeArr[mIdx], toNumber(doc.totalStrikeBulanIni));
          damageArr[mIdx] = Math.max(damageArr[mIdx], toNumber(doc.strikeWithDamageBulanIni));
          occArr[mIdx] = Math.max(occArr[mIdx], toNumber(doc.totalOccurrenceBulanIni));
          patrolArr[mIdx] = Math.max(patrolArr[mIdx], toNumber(doc.totalPatroliBulanIni));
          satwaArr[mIdx] = Math.max(satwaArr[mIdx], toNumber(doc.totalSatwaBulanIni));
        }
      }
    });

    setFormData((prev) => {
      const next: Record<number, ManualMonthlyWSREntry> = { ...prev };
      MONTHS_INFO.forEach((m) => {
        const totS = strikeArr[m.index];
        const totD = Math.min(totS, damageArr[m.index]);
        const confNo = Math.min(Math.max(0, totS - totD), confNoDamageArr[m.index]);
        const unk = Math.max(0, totS - totD - confNo);
        next[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: targetYearNum,
          totalStrike: totS,
          strikeWithDamage: totD,
          confirmedNoDamage: confNo,
          damageUnknown: unk,
          strikeNoDamage: confNo,
          totalOccurrence: occArr[m.index],
          totalPatroli: patrolArr[m.index],
          totalSatwa: satwaArr[m.index],
          notes: prev[m.index]?.notes || (totS > 0 || patrolArr[m.index] > 0 ? t('population.syncNoteLive') : '')
        };
      });
      return next;
    });

    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: t('population.msgCopiedLive', { year: selectedYear })
    });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const handleReset = () => {
    setFormData(createEmptyManualMap(Number(selectedYear) || 2026));
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: t('population.msgResetDone', { year: selectedYear })
    });
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleAutofillBaseline2025 = () => {
    setFormData(() => {
      const next: Record<number, ManualMonthlyWSREntry> = {};
      MONTHS_INFO.forEach((m) => {
        const base = BASELINE_2025_DATA[m.index];
        const isPreBaseline = m.index < BASELINE_2025_START_MONTH_INDEX;
        const totS = isPreBaseline ? 0 : base?.strikes || 0;
        const totD = isPreBaseline ? 0 : base?.damage || 0;
        const unk = Math.max(0, totS - totD);
        next[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: 2025,
          totalStrike: totS,
          strikeWithDamage: totD,
          confirmedNoDamage: 0,
          damageUnknown: unk,
          strikeNoDamage: 0,
          totalOccurrence: isPreBaseline ? 0 : base?.occurrences || 0,
          totalPatroli: 0,
          totalSatwa: isPreBaseline ? 0 : base?.birds || 0,
          notes: isPreBaseline
            ? t('population.notePreBaseline')
            : t('population.noteBaseline2025')
        };
      });
      return next;
    });
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: t('population.msgBaseline2025')
    });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedbackMsg(null);
    try {
      const yNum = Number(selectedYear) || 2026;
      const nowIso = new Date().toISOString();
      const cleaned: Record<number, ManualMonthlyWSREntry> = {};

      MONTHS_INFO.forEach((m) => {
        const item = formData[m.index];
        const tot = toNumber(item?.totalStrike);
        const dam = Math.min(tot, toNumber(item?.strikeWithDamage));
        const confNo = Math.min(Math.max(0, tot - dam), toNumber(item?.confirmedNoDamage));
        const unk = Math.max(0, tot - dam - confNo);
        cleaned[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: yNum,
          totalStrike: tot,
          strikeWithDamage: dam,
          confirmedNoDamage: confNo,
          damageUnknown: unk,
          strikeNoDamage: confNo,
          totalOccurrence: toNumber(item?.totalOccurrence),
          totalPatroli: toNumber(item?.totalPatroli),
          totalSatwa: toNumber(item?.totalSatwa),
          notes: (item?.notes || '').trim(),
          updatedAt: nowIso,
          updatedBy: officerName.trim() || t('population.defaultOfficer')
        };
      });

      await saveManualMonthlyWSRToFirestore(
        selectedYear,
        cleaned,
        officerName.trim() || t('population.defaultOfficer')
      );
      setSavedManualEntries(cleaned);
      setHasUnsavedChanges(false);
      setFeedbackMsg({
        type: 'success',
        text: t('population.msgSavedCloud', { year: selectedYear })
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (error) {
      console.error('Error saving manual data:', error);
      setFeedbackMsg({
        type: 'error',
        text: t('population.msgSaveError')
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveMovementsDirect = async () => {
    if (!canModifyManualCloud) return;
    const cleanReason = movementReason.trim();
    if (!cleanReason) {
      setFeedbackMsg({
        type: 'error',
        text: 'Alasan perubahan pergerakan pesawat wajib diisi untuk jejak audit.'
      });
      return;
    }
    setIsSavingMovement(true);
    try {
      const nowIso = new Date().toISOString();
      const actorName = user?.fullName || officerName;
      const actorRole = isAdmin ? 'ADMIN' : isSupervisor ? 'SUPERVISOR' : 'OFFICER';

      const prevTotalsArr = execConfig.monthlyAircraftMovements?.[selectedYear] || new Array(12).fill(0);
      const prevYearSum = prevTotalsArr.reduce((s, n) => s + (Number(n) || 0), 0);

      const finalizedDetails = movementDrafts.map((d) => {
        const arrivals = Math.max(0, Math.round(Number(d.arrivals) || 0));
        const departures = Math.max(0, Math.round(Number(d.departures) || 0));
        const total = arrivals + departures > 0 ? arrivals + departures : Math.max(0, Math.round(Number(d.total) || 0));
        return {
          arrivals,
          departures,
          total,
          source: String(d.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
          updatedAt: nowIso,
          updatedBy: actorName
        };
      });
      const nextTotalsArr = finalizedDetails.map((d) => d.total);
      const nextYearSum = nextTotalsArr.reduce((s, n) => s + n, 0);

      const updatedCfg = await updateAircraftMovementsWithAudit({
        nextConfig: {
          ...execConfig,
          monthlyAircraftMovements: {
            ...(execConfig.monthlyAircraftMovements || {}),
            [selectedYear]: nextTotalsArr
          },
          monthlyMovementDetails: {
            ...(execConfig.monthlyMovementDetails || {}),
            [selectedYear]: finalizedDetails
          }
        },
        auditEntry: {
          changedByUid: user?.id,
          changedByName: actorName,
          changedByRole: actorRole,
          field: `Pergerakan Pesawat Bulanan ${selectedYear}`,
          oldValue: `${fmtInt(prevYearSum, lang)} pergerakan`,
          newValue: `${fmtInt(nextYearSum, lang)} pergerakan`,
          reason: cleanReason
        }
      });
      setExecConfig(updatedCfg);
      setMovementReason('');
      setFeedbackMsg({
        type: 'success',
        text: `Data pergerakan pesawat bulanan ${selectedYear} berhasil disimpan (${fmtInt(nextYearSum, lang)} pergerakan) & tercatat di riwayat audit.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error('Failed saving aircraft movements:', err);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menyimpan data pergerakan pesawat. Pastikan izin Admin atau Supervisor aktif.'
      });
    } finally {
      setIsSavingMovement(false);
    }
  };

  const handleSavePeriodMovementDirect = async () => {
    if (!canModifyManualCloud) return;
    const cleanReason = periodMovReason.trim();
    if (!cleanReason) {
      setFeedbackMsg({
        type: 'error',
        text: 'Alasan perubahan total pergerakan periode wajib diisi.'
      });
      return;
    }
    setIsSavingMovement(true);
    try {
      const nowIso = new Date().toISOString();
      const actorName = user?.fullName || officerName;
      const actorRole = isAdmin ? 'ADMIN' : isSupervisor ? 'SUPERVISOR' : 'OFFICER';
      const prevRec = resolvePeriodMovementFallback(execConfig, selectedYear);
      const arrivals = Math.max(0, Math.round(Number(periodMovDraft.arrivals) || 0));
      const departures = Math.max(0, Math.round(Number(periodMovDraft.departures) || 0));
      const computedTotal =
        arrivals + departures > 0
          ? arrivals + departures
          : Math.max(0, Math.round(Number(periodMovDraft.totalMovements) || 0));

      const nextPeriodMap = { ...(execConfig.periodMovementTotals || {}) };
      if (computedTotal > 0) {
        nextPeriodMap[selectedYear] = {
          year: selectedYear,
          totalMovements: computedTotal,
          arrivals: arrivals > 0 ? arrivals : undefined,
          departures: departures > 0 ? departures : undefined,
          source: String(periodMovDraft.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
          label: PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
          notes: periodMovDraft.notes?.trim() || undefined,
          updatedAt: nowIso,
          updatedBy: actorName
        };
      } else {
        delete nextPeriodMap[selectedYear];
      }

      const updatedCfg = await updateAircraftMovementsWithAudit({
        nextConfig: {
          ...execConfig,
          periodMovementTotals: nextPeriodMap
        },
        auditEntry: {
          changedByUid: user?.id,
          changedByName: actorName,
          changedByRole: actorRole,
          field: `Total Pergerakan Periode ${selectedYear} (${PERIOD_NO_MONTHLY_BREAKDOWN_LABEL})`,
          oldValue: prevRec ? `${fmtInt(prevRec.totalMovements, lang)} (${prevRec.source})` : '0',
          newValue: computedTotal > 0 ? `${fmtInt(computedTotal, lang)} (${periodMovDraft.source})` : 'Dihapus (0)',
          reason: cleanReason
        }
      });
      setExecConfig(updatedCfg);
      setPeriodMovReason('');
      setFeedbackMsg({
        type: 'success',
        text: `Total pergerakan periode ${selectedYear} (${PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}) berhasil diperbarui.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error('Failed saving period movement total:', err);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menyimpan total pergerakan periode.'
      });
    } finally {
      setIsSavingMovement(false);
    }
  };

  const handleProposeMonthlyMovement = async () => {
    if (!user?.id) return;
    const cleanReason = movementReason.trim();
    if (!cleanReason) {
      setFeedbackMsg({ type: 'error', text: 'Alasan usulan perubahan pergerakan wajib diisi.' });
      return;
    }
    const row = movementDrafts[proposalMonthIdx];
    const arrivals = Math.max(0, Math.round(Number(row?.arrivals) || 0));
    const departures = Math.max(0, Math.round(Number(row?.departures) || 0));
    const totalMovements = arrivals + departures;
    const prevDetail = execDataset.monthlyRows[proposalMonthIdx]?.aircraftMovements || 0;
    const monthLabel = formatMonthName(proposalMonthIdx, lang, false);

    setIsSubmittingProposal(true);
    try {
      await submitStrikeRateProposalToFirestore({
        type: 'AIRCRAFT_MOVEMENT_MONTHLY',
        targetYear: selectedYear,
        monthIndex: proposalMonthIdx,
        proposedPayload: {
          arrivals,
          departures,
          totalMovements,
          source: String(row?.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE
        },
        previousSummary: `${monthLabel} ${selectedYear}: ${fmtInt(prevDetail, lang)} pergerakan`,
        proposedSummary: `${monthLabel} ${selectedYear}: Kedatangan ${fmtInt(arrivals, lang)} + Keberangkatan ${fmtInt(departures, lang)} = ${fmtInt(totalMovements, lang)}`,
        reason: cleanReason,
        submittedByUid: user.id,
        submittedByName: user.fullName || officerName,
        submittedByRole: user.role || 'OFFICER'
      });
      setMovementReason('');
      setFeedbackMsg({
        type: 'success',
        text: `Usulan pergerakan ${monthLabel} ${selectedYear} berhasil dikirim ke Admin / Supervisor untuk ditinjau.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error('Failed submitting movement proposal:', err);
      setFeedbackMsg({ type: 'error', text: 'Gagal mengirim usulan perubahan pergerakan.' });
    } finally {
      setIsSubmittingProposal(false);
    }
  };

  const handleProposePeriodMovement = async () => {
    if (!user?.id) return;
    const cleanReason = periodMovReason.trim();
    if (!cleanReason) {
      setFeedbackMsg({ type: 'error', text: 'Alasan usulan total pergerakan periode wajib diisi.' });
      return;
    }
    const arrivals = Math.max(0, Math.round(Number(periodMovDraft.arrivals) || 0));
    const departures = Math.max(0, Math.round(Number(periodMovDraft.departures) || 0));
    const totalMovements =
      arrivals + departures > 0
        ? arrivals + departures
        : Math.max(0, Math.round(Number(periodMovDraft.totalMovements) || 0));
    const prevRec = resolvePeriodMovementFallback(execConfig, selectedYear);

    setIsSubmittingProposal(true);
    try {
      await submitStrikeRateProposalToFirestore({
        type: 'AIRCRAFT_MOVEMENT_PERIOD',
        targetYear: selectedYear,
        proposedPayload: {
          arrivals: arrivals > 0 ? arrivals : undefined,
          departures: departures > 0 ? departures : undefined,
          totalMovements,
          source: String(periodMovDraft.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE
        },
        previousSummary: prevRec ? `${fmtInt(prevRec.totalMovements, lang)} (${PERIOD_NO_MONTHLY_BREAKDOWN_LABEL})` : 'Belum ada data',
        proposedSummary: `${fmtInt(totalMovements, lang)} (${PERIOD_NO_MONTHLY_BREAKDOWN_LABEL})`,
        reason: cleanReason,
        submittedByUid: user.id,
        submittedByName: user.fullName || officerName,
        submittedByRole: user.role || 'OFFICER'
      });
      setPeriodMovReason('');
      setFeedbackMsg({
        type: 'success',
        text: `Usulan total pergerakan periode ${selectedYear} (${PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}) dikirim ke Admin / Supervisor.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error('Failed submitting period movement proposal:', err);
      setFeedbackMsg({ type: 'error', text: 'Gagal mengirim usulan total pergerakan periode.' });
    } finally {
      setIsSubmittingProposal(false);
    }
  };

  const handleReviewProposal = async (proposal: StrikeRateProposal, decision: 'APPROVED' | 'REJECTED') => {
    if (!canModifyManualCloud || !user?.id) return;
    setIsSavingMovement(true);
    try {
      await reviewStrikeRateProposalInFirestore({
        proposal,
        decision,
        reviewer: {
          uid: user.id,
          name: user.fullName || officerName,
          role: isAdmin ? 'ADMIN' : 'SUPERVISOR'
        },
        reviewNote: proposalReviewNotes[proposal.id] || '',
        currentExecConfig: execConfig,
        currentStrikeReports: strikes
      });
      setFeedbackMsg({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `Usulan "${proposal.proposedSummary}" disetujui dan diterapkan.`
            : `Usulan "${proposal.proposedSummary}" ditolak.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      console.error('Failed reviewing proposal:', err);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal memproses review usulan perubahan.'
      });
    } finally {
      setIsSavingMovement(false);
    }
  };

  const handleDeleteCloud = async () => {
    setIsSaving(true);
    try {
      await clearManualMonthlyWSRFromFirestore(selectedYear);
      setSavedManualEntries({});
      setFormData(createEmptyManualMap(Number(selectedYear) || 2026));
      setHasUnsavedChanges(false);
      setConfirmDelete(false);
      setFeedbackMsg({
        type: 'success',
        text: t('population.msgDeletedCloud', { year: selectedYear })
      });
      setTimeout(() => setFeedbackMsg(null), 4000);
    } catch (error) {
      console.error('Error clearing manual data:', error);
      setFeedbackMsg({
        type: 'error',
        text: t('population.msgDeleteError')
      });
    } finally {
      setIsSaving(false);
    }
  };

  const manualTotals = useMemo(() => {
    return {
      strikesSum: execDataset.summaryCards.totalStrike,
      damageSum: execDataset.summaryCards.strikeWithDamage,
      confirmedNoDamageSum: execDataset.summaryCards.strikeConfirmedNoDamage,
      unknownDamageSum: execDataset.summaryCards.strikeDamageUnknown,
      occSum: execDataset.summaryCards.totalOccurrence,
      patrolSum: execDataset.summaryCards.totalPatroli,
      satwaSum: execDataset.summaryCards.totalPopulasi
    };
  }, [execDataset.summaryCards]);

  // Period-filtered Strike Rate Analytics (Kumulatif YTD, Bulan Tertentu, atau Rentang Tanggal)
  const periodRateAnalytics = useMemo(() => {
    const rateSettings = normalizeStrikeRateSettings(execConfig.strikeRateSettings);
    const periodFallback = resolvePeriodMovementFallback(execConfig, selectedYear);
    const hasMonthlyBreakdown = hasMonthlyMovementsBreakdown(execConfig, selectedYear);

    if (ratePeriodMode === 'month') {
      const row = execDataset.monthlyRows[rateSelectedMonth];
      const periodLabel = `${formatMonthName(rateSelectedMonth, lang, false)} ${fmtYear(selectedYear)}${
        row?.isCurrentPartial ? ' (bulan berjalan)' : ''
      }`;
      const summary = buildPeriodSummary(row ? [row] : [], { lang });
      const finalReports = filterFinalStrikeReportsForPeriod(strikes, {
        yearNum: Number(selectedYear) || 2026,
        monthIndex: rateSelectedMonth
      });
      const unbackedMonths = computeUnbackedStrikeMonths({
        monthlyRows: row ? [row] : [],
        strikes,
        yearNum: Number(selectedYear) || 2026
      });
      const reconciliation = reconcileActiveSourceWithFinalReports({
        activeSourceCount: summary.strikes,
        activeSourceType: row?.dataSource || 'empty',
        finalWsrCount: finalReports.length,
        periodLabel,
        unbackedMonths,
        lang
      });
      const evaluation = evaluateStrikeRateCategory(summary.strikeRateRaw, rateSettings, lang);
      const thresholdAlert = buildStrikeRateThresholdAlert({
        evaluation,
        strikeRateDisplay: summary.strikeRateDisplay,
        periodLabel,
        settings: rateSettings,
        lang
      });
      return {
        mode: ratePeriodMode,
        periodLabel,
        isIncompleteMonth: Boolean(row?.isCurrentPartial),
        withoutMonthlyBreakdown: false,
        hasMonthlyBreakdown,
        summary,
        evaluation,
        thresholdAlert,
        reconciliation,
        settings: rateSettings
      };
    }

    if (ratePeriodMode === 'range') {
      const finalReports = filterFinalStrikeReportsForPeriod(strikes, {
        startDate: rateStartDate,
        endDate: rateEndDate
      });
      const startMonth = Number(rateStartDate.slice(5, 7)) - 1;
      const endMonth = Number(rateEndDate.slice(5, 7)) - 1;
      const startYear = Number(rateStartDate.slice(0, 4));
      const endYear = Number(rateEndDate.slice(0, 4));
      const matchingRows =
        startYear === Number(selectedYear) &&
        endYear === Number(selectedYear) &&
        !isNaN(startMonth) &&
        !isNaN(endMonth)
          ? execDataset.monthlyRows.filter((r) => r.monthIndex >= startMonth && r.monthIndex <= endMonth)
          : [];
      const rowMovements = matchingRows.reduce((s, r) => s + r.aircraftMovements, 0);

      let dam = 0;
      let confNo = 0;
      let unk = 0;
      finalReports.forEach((rep) => {
        const cat = resolveStrikeDamageCategory(rep);
        if (isCategoryConsideredDamaging(cat, rateSettings.damagingCategories)) {
          dam++;
        } else if (cat === 'Damage Unknown') {
          unk++;
        } else {
          confNo++;
        }
      });

      const computed = computeStrikeRateMetrics({
        totalStrikes: finalReports.length,
        damagingStrikes: dam,
        confirmedNoDamageStrikes: confNo,
        damageUnknownStrikes: unk,
        aircraftMovements: rowMovements,
        lang
      });
      const periodLabel = `${rateStartDate} s.d. ${rateEndDate}`;
      const summary: ExecutivePeriodSummary = {
        strikes: computed.totalStrikes,
        damage: computed.damagingStrikes,
        confirmedNoDamage: computed.confirmedNoDamageStrikes,
        damageUnknown: computed.damageUnknownStrikes,
        confirmedStrikesCount: computed.confirmedStrikesCount,
        noDamage: computed.confirmedNoDamageStrikes,
        occurrences: 0,
        patrols: 0,
        birds: 0,
        arrivals: matchingRows.reduce((s, r) => s + r.aircraftArrivals, 0),
        departures: matchingRows.reduce((s, r) => s + r.aircraftDepartures, 0),
        movements: computed.aircraftMovements,
        withoutMonthlyBreakdown: false,
        movementSource:
          matchingRows.find((r) => r.aircraftMovements > 0)?.aircraftMovementsSource || DEFAULT_MOVEMENT_SOURCE,
        strikeRateRaw: computed.strikeRateRaw,
        strikeRatePer10kMovements:
          computed.strikeRateRaw !== null ? Number(computed.strikeRateRaw.toFixed(2)) : null,
        strikeRateDisplay: computed.strikeRateDisplay,
        strikeDamageRateRaw: computed.strikeDamageRateRaw,
        strikeDamageRatePer10kMovements:
          computed.strikeDamageRateRaw !== null ? Number(computed.strikeDamageRateRaw.toFixed(2)) : null,
        strikeDamageRateDisplay: computed.strikeDamageRateDisplay,
        strikeDamageRateShortDisplay: computed.strikeDamageRateShortDisplay,
        damagePercentageRaw: computed.damagePercentageRaw,
        damagePercentageDisplay: computed.damagePercentageDisplay,
        damagePercentageShortDisplay: computed.damagePercentageShortDisplay,
        confirmationCoverageText: computed.confirmationCoverageText,
        totalCostIdr: computed.totalCostIdr,
        hasCostData: computed.hasCostData,
        costDisplay: computed.costDisplay,
        hasCompleteMovements: matchingRows.length > 0 && matchingRows.every((r) => r.aircraftMovements > 0)
      };
      const chartMatchedStrikes = matchingRows.reduce((s, r) => s + r.totalStrike, 0);
      const unbackedMonths = computeUnbackedStrikeMonths({
        monthlyRows: matchingRows,
        strikes,
        yearNum: Number(selectedYear) || 2026
      });
      const reconciliation = reconcileActiveSourceWithFinalReports({
        activeSourceCount: matchingRows.length > 0 ? chartMatchedStrikes : finalReports.length,
        activeSourceType: 'live',
        finalWsrCount: finalReports.length,
        periodLabel,
        unbackedMonths,
        lang
      });
      const evaluation = evaluateStrikeRateCategory(summary.strikeRateRaw, rateSettings, lang);
      const thresholdAlert = buildStrikeRateThresholdAlert({
        evaluation,
        strikeRateDisplay: summary.strikeRateDisplay,
        periodLabel,
        settings: rateSettings,
        lang
      });
      return {
        mode: ratePeriodMode,
        periodLabel,
        isIncompleteMonth: matchingRows.some((r) => r.isCurrentPartial),
        withoutMonthlyBreakdown: false,
        hasMonthlyBreakdown,
        summary,
        evaluation,
        thresholdAlert,
        reconciliation,
        settings: rateSettings
      };
    }

    // Default: Kumulatif tahun berjalan (YTD)
    const evaluation = evaluateStrikeRateCategory(execDataset.totalYtd.strikeRateRaw, rateSettings, lang);
    const hasPartial = execDataset.activePartialMonthIndex !== null && !execDataset.isYearFinal;
    const periodLabel = `${execDataset.periodBadgeText}${hasPartial ? ' — mencakup bulan berjalan' : ''}`;
    const thresholdAlert = buildStrikeRateThresholdAlert({
      evaluation,
      strikeRateDisplay: execDataset.totalYtd.strikeRateDisplay,
      periodLabel,
      settings: rateSettings,
      lang
    });
    return {
      mode: ratePeriodMode,
      periodLabel,
      isIncompleteMonth: hasPartial,
      withoutMonthlyBreakdown: execDataset.withoutMonthlyBreakdown,
      hasMonthlyBreakdown,
      summary: execDataset.totalYtd,
      evaluation,
      thresholdAlert,
      reconciliation: execDataset.reconciliation,
      settings: rateSettings,
      periodFallbackSource: periodFallback?.source
    };
  }, [
    ratePeriodMode,
    rateSelectedMonth,
    rateStartDate,
    rateEndDate,
    selectedYear,
    execConfig,
    execDataset,
    strikes,
    lang
  ]);

  const manualChartData = useMemo(() => {
    return execDataset.monthlyRows.map((r) => ({
      monthIndex: r.monthIndex,
      shortMonth: r.isCurrentPartial ? `${formatMonthName(r.monthIndex, lang, true)}*` : formatMonthName(r.monthIndex, lang, true),
      monthName: formatMonthName(r.monthIndex, lang, false),
      season: t(`population.season${r.monthIndex}`),
      totalStrike: r.totalStrike,
      strikeWithDamage: r.strikeWithDamage,
      strikeConfirmedNoDamage: r.strikeConfirmedNoDamage,
      strikeDamageUnknown: r.strikeDamageUnknown,
      strikeNoDamage: r.strikeConfirmedNoDamage,
      totalOccurrence: r.totalOccurrence,
      totalPatroli: r.totalPatroli,
      totalSatwa: r.totalSatwa,
      aircraftMovements: r.aircraftMovements,
      strikeRatePer10kMovements: r.strikeRatePer10kMovements,
      strikeRateDisplay: r.strikeRateDisplay,
      strikeDamageRatePer10kMovements: r.strikeDamageRatePer10kMovements,
      strikeDamageRateDisplay: r.strikeDamageRateDisplay,
      statusBadgeLabel: r.statusBadgeLabel,
      isCurrentPartial: r.isCurrentPartial,
      notes: r.notes
    }));
  }, [execDataset.monthlyRows, lang, t]);

  const manualChartDataForPrint = useMemo(() => {
    return execDataset.monthlyRows.map((r) => ({
      monthIndex: r.monthIndex,
      shortMonth: r.isCurrentPartial ? `${formatMonthName(r.monthIndex, docLang, true)}*` : formatMonthName(r.monthIndex, docLang, true),
      monthName: formatMonthName(r.monthIndex, docLang, false),
      totalStrike: r.totalStrike,
      strikeWithDamage: r.strikeWithDamage,
      confirmedNoDamage: r.strikeConfirmedNoDamage,
      damageUnknown: r.strikeDamageUnknown,
      strikeNoDamage: r.strikeConfirmedNoDamage,
      totalOccurrence: r.totalOccurrence,
      totalPatroli: r.totalPatroli,
      totalSatwa: r.totalSatwa,
      notes: r.notes
    }));
  }, [execDataset.monthlyRows, docLang]);

  const comparisonChartData = useMemo(() => {
    return execDataset.comparisonRows.map((m) => ({
      monthIndex: m.monthIndex,
      monthShort: m.isDec2026Partial ? `${formatMonthName(m.monthIndex, lang, true)}*` : formatMonthName(m.monthIndex, lang, true),
      monthName: formatMonthName(m.monthIndex, lang, false),
      strikes2025: m.strikes2025 ?? 0,
      strikes2026: m.strikes2026,
      strikes2027: m.strikes2027Target,
      occurrences2025: m.occurrences2025 ?? 0,
      occurrences2026: m.occurrences2026,
      occurrences2027: analytics.comparisonByMonth[m.monthIndex]?.occurrences2027 || 0,
      birds2025: m.birds2025 ?? 0,
      birds2026: m.birds2026,
      birds2027: analytics.comparisonByMonth[m.monthIndex]?.birds2027 || 0,
      manualStrike: m.strikes2026,
      manualOccurrence: m.occurrences2026,
      manualSatwa: m.birds2026
    }));
  }, [execDataset.comparisonRows, analytics.comparisonByMonth, lang]);

  const comparisonChartDataForPrint = useMemo(() => {
    return execDataset.comparisonRows.map((m) => ({
      monthIndex: m.monthIndex,
      monthShort: m.isDec2026Partial ? `${formatMonthName(m.monthIndex, docLang, true)}*` : formatMonthName(m.monthIndex, docLang, true),
      monthName: formatMonthName(m.monthIndex, docLang, false),
      strikes2025: m.strikes2025 ?? 0,
      strikes2026: m.strikes2026,
      strikes2027: m.strikes2027Target,
      occurrences2025: m.occurrences2025 ?? 0,
      occurrences2026: m.occurrences2026,
      occurrences2027: analytics.comparisonByMonth[m.monthIndex]?.occurrences2027 || 0,
      birds2025: m.birds2025 ?? 0,
      birds2026: m.birds2026,
      birds2027: analytics.comparisonByMonth[m.monthIndex]?.birds2027 || 0,
      manualStrike: m.strikes2026,
      manualOccurrence: m.occurrences2026,
      manualSatwa: m.birds2026
    }));
  }, [execDataset.comparisonRows, analytics.comparisonByMonth, docLang]);

  const topSpeciesChartData = useMemo(() => {
    return filteredSpecies
      .filter((sp) => !sp.isUnidentifiedBucket)
      .slice(0, 12)
      .map((sp) => {
        const displayName = formatSpeciesDisplay(
          { id: sp.id, common_name_id: sp.namaIndonesia, latin_name: sp.namaLatin },
          lang,
          speciesOverrides
        );
        return {
          name: displayName.length > 26 ? `${displayName.slice(0, 24)}…` : displayName,
          fullName: displayName,
          populasi2025: sp.populasi2025,
          populasi2026: sp.populasi2026,
          populasi2027: 0,
          kategoriRisiko: sp.kategoriRisiko
        };
      });
  }, [filteredSpecies, lang, speciesOverrides]);

  const topSpeciesChartDataForPrint = useMemo(() => {
    return filteredSpecies
      .filter((sp) => !sp.isUnidentifiedBucket)
      .slice(0, 10)
      .map((sp) => {
        const displayName = formatSpeciesDisplay(
          { id: sp.id, common_name_id: sp.namaIndonesia, latin_name: sp.namaLatin },
          docLang,
          speciesOverrides
        );
        return {
          name: displayName,
          populasi2025: sp.populasi2025,
          populasi2026: sp.populasi2026,
          populasi2027: 0
        };
      });
  }, [filteredSpecies, docLang, speciesOverrides]);

  const tot25 = analytics.yearlyTotals.year2025;
  const tot26 = analytics.yearlyTotals.year2026;
  const tot27 = analytics.yearlyTotals.year2027;
  const hasSavedCloudData = Object.keys(savedManualEntries).length > 0;
  const isTargetPopGreaterThanActual =
    execDataset.config.targets2027.populationTarget > execDataset.totalYtd.birds;

  const tabTitleMap: Record<'manual' | 'movements' | 'species' | 'summary', string> = {
    manual: td('population.printTitleManual', { year: selectedYear }),
    movements: `Rekap Pergerakan Pesawat & Strike Rate ${selectedYear}`,
    summary: td('population.printTitleSummary'),
    species: td('population.printTitleSpecies')
  };

  const printTimestamp = formatLocaleDate(new Date(), docLang);

  return (
    <div className="space-y-6 print:space-y-3" id="wildlife-manual-input-workspace">
      {/* Official Aviation Print Letterhead (Visible only on Print / Save PDF) */}
      <div className="print-only pb-3 border-b-2 border-sky-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-sky-800 uppercase">
              {td('population.printCorpHeader')}
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5 tracking-tight uppercase">
              {tabTitleMap[activeTab]}
            </h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {td('population.printUnitPeriod')} <strong className="text-slate-900">{selectedYear}</strong>
            </p>
          </div>
          <div className="text-right text-[10px] text-slate-600 font-mono shrink-0 border-l-2 border-amber-500 pl-3">
            <p className="font-bold text-slate-900">{td('population.printDocCode', { year: selectedYear })}</p>
            <p>{td('population.printRef')}</p>
            <p>{td('population.printPrintedAt', { date: printTimestamp })}</p>
            <p>{td('population.printOfficer', { name: officerName || td('population.defaultOfficer') })}</p>
          </div>
        </div>
      </div>

      {/* Header Banner (Screen Only) */}
      <div className="no-print bg-gradient-to-r from-slate-900 via-sky-950 to-indigo-950 text-white rounded-2xl p-5 border border-slate-800 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
              {t('population.badgeManual')}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
              <Edit3 className="w-3.5 h-3.5" />
              {selectedYear === '2025'
                ? t('population.badgePeriod2025')
                : t('population.badgePeriodYear', { year: selectedYear })}
            </span>
            <span className="text-xs text-slate-400">
              {normalizeAcuanRegulasi(execConfig?.acuanRegulasi)}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1.5">
            {t('population.bannerTitle', { year: selectedYear })}
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-3xl leading-relaxed">
            {t('population.bannerDesc')}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5 shrink-0 w-full lg:w-auto">
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs"
            title={t('common.docLanguageHint')}
          >
            <span className="text-slate-300 font-medium whitespace-nowrap">{t('population.docLangLabel')}:</span>
            <select
              value={docLang}
              onChange={(e) => setDocLang(e.target.value as AppLanguage)}
              aria-label={t('population.docLangLabel')}
              className="bg-transparent text-amber-300 font-bold focus:outline-hidden cursor-pointer"
            >
              <option value="id" className="bg-slate-900 text-white">ID</option>
              <option value="en" className="bg-slate-900 text-white">EN (US)</option>
            </select>
          </div>

          {canModifyManualCloud && onOpenUploadMonthly && (
            <button
              type="button"
              onClick={onOpenUploadMonthly}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{t('population.uploadDocBtn')}</span>
            </button>
          )}

          {canModifyManualCloud && (
            <button
              type="button"
              onClick={() => exportWildlifeAnalyticsToExcel(analytics)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{t('population.exportExcelBtn')}</span>
            </button>
          )}

          {isDeptHeadOrAdmin && (
            <button
              type="button"
              onClick={() => setShowExecSettingsDrawer((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer border ${
                showExecSettingsDrawer
                  ? 'bg-indigo-600 text-white border-indigo-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-slate-600'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Pengaturan Eksekutif</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void printChartSection('wildlife-manual-input-workspace');
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer"
            title={t('population.printChartTitle')}
          >
            <Printer className="w-4 h-4" />
            <span>{t('population.printChartBtn')}</span>
          </button>

          <button
            type="button"
            disabled={!execDataset.integrity.passed}
            onClick={() => handleDownloadExecutivePdf(false)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md ${
              execDataset.integrity.passed
                ? 'bg-rose-700 hover:bg-rose-600 text-white cursor-pointer'
                : 'bg-slate-700 text-slate-400 cursor-not-allowed opacity-70'
            }`}
            title={
              execDataset.integrity.passed
                ? t('population.downloadPdfTitle')
                : 'Diblokir: Cek integritas data belum lulus'
            }
          >
            <Download className="w-4 h-4" />
            <span>{t('population.downloadPdfBtn')}</span>
          </button>

          {!execDataset.integrity.passed && isAdmin && (
            <button
              type="button"
              onClick={() => handleDownloadExecutivePdf(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-600 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer"
              title="Ekspor PDF dengan watermark DRAFT - DATA BELUM KONSISTEN"
            >
              <FileWarning className="w-4 h-4" />
              <span>Ekspor Draft (Watermark)</span>
            </button>
          )}
        </div>
      </div>

      {/* Status Periode & Integritas Eksekutif */}
      <div className="no-print space-y-2.5">
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            execDataset.isYearFinal
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {execDataset.isYearFinal ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <div>
              <span className="font-bold">Periode Laporan: {execDataset.periodBadgeText}</span>
              <span className="mx-2 text-slate-400">|</span>
              <span className="text-[11px] font-medium">
                {execDataset.isYearFinal
                  ? `Seluruh periode ${fmtYear(execDataset.yearNum)} berstatus Final / Terkunci.`
                  : `Bulan berjalan (1-${execDataset.asOfShortCutoff} ${fmtYear(execDataset.yearNum)}), belum final.`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDeptHeadOrAdmin && execDataset.activePartialMonthIndex !== null && (
              <button
                type="button"
                disabled={isSavingConfig}
                onClick={() => void handleToggleMonthLock(execDataset.activePartialMonthIndex!)}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Kunci Final {formatMonthName(execDataset.activePartialMonthIndex, lang, false)}</span>
              </button>
            )}
          </div>
        </div>

        {!execDataset.integrity.passed && (
          <div className="px-4 py-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-2">
              <FileWarning className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Ekspor PDF Final Diblokir — Validasi Integritas Data Gagal</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
              {execDataset.integrity.errors.map((err, i) => (
                <li key={`${err.code}-${i}`}>{err.message}</li>
              ))}
            </ul>
            {isAdmin && (
              <p className="text-[11px] text-rose-700 font-medium">
                Admin dapat menggunakan tombol &quot;Ekspor Draft (Watermark)&quot; untuk meninjau draf yang diberi watermark peringatan.
              </p>
            )}
          </div>
        )}

        {execDataset.integrity.warnings.length > 0 && isAdmin && (
          <div className="px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-[11px] space-y-1">
            {execDataset.integrity.warnings.map((w, idx) => (
              <div key={`${w.code}-${idx}`} className="flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Drawer Pengaturan Laporan Eksekutif (Admin & Dept Head) */}
      {showExecSettingsDrawer && isDeptHeadOrAdmin && (
        <div className="no-print bg-white rounded-2xl border border-indigo-200 shadow-sm p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-600" />
                <span>Konfigurasi Resmi Laporan Eksekutif ({fmtYear(selectedYear)})</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur penguncian bulan (FINAL vs BERJALAN), input pergerakan pesawat bulanan, dan target SPI 2027 beserta sumber dokumennya.
              </p>
            </div>
            <button
              type="button"
              disabled={isSavingConfig}
              onClick={() =>
                void handleSaveExecutiveConfig(execConfig, 'Konfigurasi Laporan Eksekutif berhasil disimpan ke Firestore.')
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Pergerakan Pesawat & Kunci Bulan */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Pergerakan Pesawat &amp; Kunci Status Bulan ({fmtYear(selectedYear)})
                </h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {execDataset.monthlyRows.map((m) => {
                  const locked = m.isLocked;
                  return (
                    <div
                      key={m.periodKey}
                      className={`p-2 rounded-xl border text-xs space-y-1.5 ${
                        m.status === 'BERJALAN'
                          ? 'bg-amber-50 border-amber-200'
                          : locked
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-800">{m.monthShort}</span>
                        <button
                          type="button"
                          onClick={() => void handleToggleMonthLock(m.monthIndex)}
                          disabled={isSavingConfig}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                            locked
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                          }`}
                          title={locked ? 'Klik untuk buka kunci bulan' : 'Klik untuk kunci bulan FINAL'}
                        >
                          {locked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                          <span>{locked ? 'Final' : m.status === 'BERJALAN' ? 'Berjalan' : 'Auto'}</span>
                        </button>
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Pergerakan</label>
                        <input
                          type="number"
                          min={0}
                          disabled={!isAdmin}
                          value={m.aircraftMovements === 0 ? '' : m.aircraftMovements}
                          placeholder="0"
                          onChange={(e) => handleMovementInputChange(m.monthIndex, e.target.value)}
                          className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {isAdmin && (
                <label className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(execConfig.showIndicativeProjection)}
                    onChange={(e) =>
                      setExecConfig((prev) => ({ ...prev, showIndicativeProjection: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Tampilkan proyeksi indikatif bulan berjalan (default OFF — garis putus-putus pada grafik)</span>
                </label>
              )}
            </div>

            {/* Target SPI 2027 (Editable Admin) */}
            {isAdmin && (
              <div className="space-y-3 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Target SPI 2027 &amp; Referensi Dokumen Resmi
                </h4>

                {isTargetPopGreaterThanActual && (
                  <div className="p-2.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      Peringatan Target: Target populasi 2027 ({fmtInt(execConfig.targets2027.populationTarget, lang)}) lebih besar daripada realisasi YTD saat ini ({fmtInt(execDataset.totalYtd.birds, lang)}). Verifikasi kembali baseline target.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Target Strike 2027</label>
                    <input
                      type="number"
                      min={0}
                      value={execConfig.targets2027.strikesTarget}
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setExecConfig((prev) => {
                          const mov = prev.targets2027.movementsTarget || 1;
                          return {
                            ...prev,
                            targets2027: {
                              ...prev.targets2027,
                              strikesTarget: val,
                              strikeRateTarget: Number(((val / mov) * 10000).toFixed(2))
                            }
                          };
                        });
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Target Damage</label>
                    <input
                      type="number"
                      min={0}
                      value={execConfig.targets2027.damageTarget}
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: { ...prev.targets2027, damageTarget: val }
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Target WHR (Occ)</label>
                    <input
                      type="number"
                      min={0}
                      value={execConfig.targets2027.occurrencesTarget}
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: { ...prev.targets2027, occurrencesTarget: val }
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Target Populasi (Ekor)</label>
                    <input
                      type="number"
                      min={0}
                      value={execConfig.targets2027.populationTarget}
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: { ...prev.targets2027, populationTarget: val }
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Asumsi Pergerakan 2027</label>
                    <input
                      type="number"
                      min={1}
                      value={execConfig.targets2027.movementsTarget}
                      onChange={(e) => {
                        const mov = Math.max(1, parseInt(e.target.value, 10) || 1);
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: {
                            ...prev.targets2027,
                            movementsTarget: mov,
                            strikeRateTarget: Number(((prev.targets2027.strikesTarget / mov) * 10000).toFixed(2))
                          }
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Target Strike Rate /10rb</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={execConfig.targets2027.strikeRateTarget}
                      onChange={(e) => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: { ...prev.targets2027, strikeRateTarget: val }
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Sumber / Referensi Dokumen Target SPI 2027
                    </label>
                    <input
                      type="text"
                      value={execConfig.targets2027.documentSource}
                      onChange={(e) =>
                        setExecConfig((prev) => ({
                          ...prev,
                          targets2027: { ...prev.targets2027, documentSource: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  {/* Pengaturan Strike Rate, Benchmark, Kategori Kerusakan & Ambang Evaluasi */}
                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Parameter Strike Rate, Benchmark &amp; Kategori Damaging
                    </h5>

                    <div>
                      <span className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                        Kategori Kerusakan yang Dihitung sebagai Damaging Strike:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(['No Damage', 'Minor Damage', 'Substantial Damage', 'Severe Damage'] as StrikeDamageCategory[]).map((cat) => {
                          const srSettings = normalizeStrikeRateSettings(execConfig.strikeRateSettings);
                          const checked = srSettings.damagingCategories.includes(cat);
                          return (
                            <label
                              key={cat}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                                checked
                                  ? 'bg-rose-50 border-rose-300 text-rose-900 font-bold'
                                  : 'bg-white border-slate-300 text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const nextCats = e.target.checked
                                    ? Array.from(new Set([...srSettings.damagingCategories, cat]))
                                    : srSettings.damagingCategories.filter((c) => c !== cat);
                                  setExecConfig((prev) => ({
                                    ...prev,
                                    strikeRateSettings: {
                                      ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                      damagingCategories: nextCats.length > 0 ? nextCats : [...DEFAULT_DAMAGING_CATEGORIES]
                                    }
                                  }));
                                }}
                                className="rounded border-slate-300 text-rose-600"
                              />
                              <span>{cat}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="sm:col-span-3 flex items-center gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={normalizeStrikeRateSettings(execConfig.strikeRateSettings).showCanadaBenchmark}
                            onChange={(e) =>
                              setExecConfig((prev) => ({
                                ...prev,
                                strikeRateSettings: {
                                  ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                  showCanadaBenchmark: e.target.checked
                                }
                              }))
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Tampilkan Benchmark Kontekstual Kanada</span>
                        </label>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Benchmark Kanada 2010–2014
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).canadaBenchmarkAvg2010_2014}
                          onChange={(e) =>
                            setExecConfig((prev) => ({
                              ...prev,
                              strikeRateSettings: {
                                ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                canadaBenchmarkAvg2010_2014: Math.max(0, parseFloat(e.target.value) || 0)
                              }
                            }))
                          }
                          className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Benchmark Acuan Kanada (/10rb)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).canadaBenchmarkRef}
                          onChange={(e) =>
                            setExecConfig((prev) => ({
                              ...prev,
                              strikeRateSettings: {
                                ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                canadaBenchmarkRef: Math.max(0, parseFloat(e.target.value) || 0)
                              }
                            }))
                          }
                          className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(normalizeStrikeRateSettings(execConfig.strikeRateSettings).showInternalTarget)}
                          onChange={(e) =>
                            setExecConfig((prev) => ({
                              ...prev,
                              strikeRateSettings: {
                                ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                showInternalTarget: e.target.checked
                              }
                            }))
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Tampilkan Target Internal (≤ 1,00 / 10.000 pergerakan — default nonaktif)</span>
                      </label>

                      {normalizeStrikeRateSettings(execConfig.strikeRateSettings).showInternalTarget && (
                        <>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                              Target Internal Usulan (/10rb)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).proposedInternalTarget}
                              onChange={(e) =>
                                setExecConfig((prev) => ({
                                  ...prev,
                                  strikeRateSettings: {
                                    ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                    proposedInternalTarget: Math.max(0, parseFloat(e.target.value) || 0)
                                  }
                                }))
                              }
                              className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                              Label Status Target Internal
                            </label>
                            <input
                              type="text"
                              value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).proposedInternalTargetStatus}
                              onChange={(e) =>
                                setExecConfig((prev) => ({
                                  ...prev,
                                  strikeRateSettings: {
                                    ...normalizeStrikeRateSettings(prev.strikeRateSettings),
                                    proposedInternalTargetStatus: e.target.value
                                  }
                                }))
                              }
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-200 space-y-2.5">
                      <h6 className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                        Ambang Evaluasi Strike Rate (per 10.000 pergerakan)
                      </h6>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] font-semibold text-emerald-700 block mb-1">
                            Dalam ambang max (≤)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.terkendaliMax ?? ''}
                            onChange={(e) => {
                              const val = e.target.value.trim() === '' ? null : Math.max(0, parseFloat(e.target.value));
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      terkendaliMax: Number.isFinite(val as number) ? (val as number) : null
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-amber-700 block mb-1">
                            Waspada max (≤)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.warningMax ?? ''}
                            onChange={(e) => {
                              const val = e.target.value.trim() === '' ? null : Math.max(0, parseFloat(e.target.value));
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      warningMax: Number.isFinite(val as number) ? (val as number) : null,
                                      criticalReviewMin: Number.isFinite(val as number) ? (val as number) : sr.evaluationCategories.criticalReviewMin
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-rose-700 block mb-1">
                            Melampaui batas (&gt;)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.criticalReviewMin ?? ''}
                            onChange={(e) => {
                              const val = e.target.value.trim() === '' ? null : Math.max(0, parseFloat(e.target.value));
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      criticalReviewMin: Number.isFinite(val as number) ? (val as number) : null
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                            Status Penetapan
                          </label>
                          <select
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.status || 'Usulan'}
                            onChange={(e) => {
                              const nextStatus = e.target.value === 'Disahkan' ? 'Disahkan' : 'Usulan';
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      status: nextStatus,
                                      statusLabel: nextStatus
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-semibold"
                          >
                            <option value="Usulan">Usulan (belum disahkan manajemen)</option>
                            <option value="Disahkan">Disahkan manajemen</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                            Nomor Dokumen Penetapan
                          </label>
                          <input
                            type="text"
                            placeholder="Contoh: SK-WHU/CGK/2026-02"
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.documentNumber || ''}
                            onChange={(e) => {
                              const docNo = e.target.value;
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      documentNumber: docNo
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                            Tanggal Berlaku
                          </label>
                          <input
                            type="date"
                            value={normalizeStrikeRateSettings(execConfig.strikeRateSettings).evaluationCategories.effectiveDate || ''}
                            onChange={(e) => {
                              const effDate = e.target.value;
                              setExecConfig((prev) => {
                                const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                                return {
                                  ...prev,
                                  strikeRateSettings: {
                                    ...sr,
                                    evaluationCategories: {
                                      ...sr.evaluationCategories,
                                      effectiveDate: effDate
                                    }
                                  }
                                };
                              });
                            }}
                            className="w-full px-2 py-1 font-mono bg-white border border-slate-300 rounded-lg text-[11px]"
                          />
                        </div>
                      </div>

                      <div className="pt-2">
                        <RegulationRefSelector
                          regulations={regulations}
                          selectedRefs={normalizeStrikeRateSettings(execConfig.strikeRateSettings).dasarRujukan || []}
                          onChange={(nextRefs) => {
                            setExecConfig((prev) => {
                              const sr = normalizeStrikeRateSettings(prev.strikeRateSettings);
                              return {
                                ...prev,
                                strikeRateSettings: {
                                  ...sr,
                                  dasarRujukan: nextRefs
                                }
                              };
                            });
                          }}
                          defaultModuleTag="Strike Rate"
                          staleVerificationMonths={staleVerificationMonths}
                          title="Dasar Rujukan Regulasi Ambang & Definisi Strike Rate"
                          helperText="Tautkan definisi Strike Rate, Damage Percentage, dan ambang evaluasi ke dokumen di Pustaka Regulasi."
                          onOpenRegulationDetail={onOpenRegulationDetail}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pengaturan Global Kop Surat & Acuan Regulasi + Tinjauan Teks Bebas Petugas */}
                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Kop Surat, Divisi &amp; Acuan Regulasi Global
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Acuan Regulasi (acuan_regulasi)
                        </label>
                        <input
                          type="text"
                          value={execConfig.acuanRegulasi ?? DEFAULT_ACUAN_REGULASI}
                          onChange={(e) =>
                            setExecConfig((prev) => ({
                              ...prev,
                              acuanRegulasi: e.target.value,
                              standardRef: e.target.value
                            }))
                          }
                          placeholder={DEFAULT_ACUAN_REGULASI}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Nama Divisi Kop Surat (kop_nama_divisi)
                        </label>
                        <input
                          type="text"
                          value={execConfig.kopNamaDivisi ?? DEFAULT_KOP_NAMA_DIVISI}
                          onChange={(e) =>
                            setExecConfig((prev) => ({
                              ...prev,
                              kopNamaDivisi: e.target.value
                            }))
                          }
                          placeholder={DEFAULT_KOP_NAMA_DIVISI}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-700 space-y-0.5">
                      <div>
                        <span className="font-semibold">Pratinjau Kop Divisi:</span>{' '}
                        {normalizeKopNamaDivisi(execConfig.kopNamaDivisi)}
                      </div>
                      <div>
                        <span className="font-semibold">Pratinjau Footer PDF:</span>{' '}
                        {formatOfficialFooter('id', execConfig.acuanRegulasi)}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => setShowFreeTextScanner((prev) => !prev)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Eye className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            Tinjauan Teks Bebas Petugas ({freeTextScanResult.items.length} temuan dari{' '}
                            {fmtInt(freeTextScanResult.scannedReportsCount, lang)} laporan)
                          </span>
                        </span>
                        <span className="text-[11px] text-indigo-600 font-bold">
                          {showFreeTextScanner ? 'Sembunyikan' : 'Lihat'}
                        </span>
                      </button>

                      {showFreeTextScanner && (
                        <div className="mt-2 p-3 rounded-lg bg-white border border-slate-200 space-y-2 text-[11px]">
                          <p className="text-slate-600">
                            Teks bebas laporan petugas tidak diubah otomatis; panel ini hanya alat tinjauan bagi Administrator untuk memeriksa pemakaian istilah lama (&quot;airside&quot;, &quot;sisi udara&quot;, &quot;KP 326&quot;).
                          </p>
                          {freeTextScanResult.items.length === 0 ? (
                            <div className="text-emerald-700 font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Tidak ditemukan istilah lama pada teks bebas seluruh laporan tersimpan.</span>
                            </div>
                          ) : (
                            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-md">
                              {freeTextScanResult.items.map((item) => (
                                <div key={item.id} className="p-2 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-800">
                                      [{item.reportType}] {item.reportNumber}
                                    </span>
                                    <span className="text-[10px] text-slate-500 font-mono">
                                      {item.hariTanggal} · {item.fieldLabel}
                                    </span>
                                  </div>
                                  <div className="text-slate-700">
                                    Istilah:{' '}
                                    <span className="font-semibold text-rose-700">{item.matchedTerm}</span> —{' '}
                                    <span className="italic">&quot;{item.excerpt}&quot;</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      {/* KPI Summary Cards */}
      <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Wildlife Strike ({execDataset.periodBadgeText})
            </span>
            <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {fmtInt(manualTotals.strikesSum, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('population.kpiStrikeUnit')}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">
            {manualTotals.strikesSum === 0
              ? '0 strike tercatat'
              : manualTotals.damageSum === 0 && manualTotals.unknownDamageSum > 0
              ? `${fmtInt(manualTotals.confirmedNoDamageSum, lang)} tanpa damage, ${fmtInt(manualTotals.unknownDamageSum, lang)} belum terkonfirmasi`
              : `Damaging: ${fmtInt(manualTotals.damageSum, lang)} | ${fmtInt(manualTotals.confirmedNoDamageSum, lang)} tanpa damage | ${fmtInt(manualTotals.unknownDamageSum, lang)} blm terkonfirmasi`}
            <span className="block text-[10px] text-slate-400 mt-0.5">{execDataset.ytdFormulaSubtext.strikes}</span>
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Occurrence WHR ({execDataset.periodBadgeText})
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {fmtInt(manualTotals.occSum, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('population.kpiOccUnit')}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            {t('population.kpiOccSub')}
            <span className="block text-[10px] text-slate-400 mt-0.5">{execDataset.ytdFormulaSubtext.occurrences}</span>
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {t('population.kpiPatrolTitle')} &amp; Strike Rate
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <Plane className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
              {fmtInt(manualTotals.patrolSum, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('population.kpiPatrolUnit')}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            Strike Rate:{' '}
            <strong className="text-indigo-700">
              {execDataset.summaryCards.strikeRateRaw !== null
                ? `${execDataset.summaryCards.strikeRateDisplay} / 10.000 pergerakan`
                : '— (pergerakan belum diisi)'}
            </strong>
            <span className="block text-[10px] text-slate-400 mt-0.5">{execDataset.ytdFormulaSubtext.patrols}</span>
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {t('population.kpiBirdTitle')}
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <Bird className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {fmtInt(manualTotals.satwaSum, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('population.kpiBirdUnit')}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            Puncak: <strong>{execDataset.summaryCards.peakBirdMonth.monthName}</strong> ({fmtInt(execDataset.summaryCards.peakBirdMonth.value, lang)})
            <span className="block text-[10px] text-slate-400 mt-0.5">{execDataset.ytdFormulaSubtext.birds}</span>
          </p>
        </div>
      </div>

      {/* Strike Rate & Strike Damage Rate Analytics Deck (Period Selector + 4 KPI Cards + Trend LineChart) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck className="w-4 h-4 text-sky-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Analitik Strike Rate &amp; Strike Damage Rate ({periodRateAnalytics.periodLabel})
              </h3>
              {periodRateAnalytics.isIncompleteMonth && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                  bulan berjalan
                </span>
              )}
              {periodRateAnalytics.withoutMonthlyBreakdown && (
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-bold">
                  {PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Rasio per 10.000 pergerakan pesawat ({fmtInt(periodRateAnalytics.summary.movements, lang)} pergerakan • Sumber: {periodRateAnalytics.summary.movementSource})
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl">
              {(
                [
                  { id: 'ytd', label: 'Kumulatif' },
                  { id: 'month', label: 'Bulan Tertentu' },
                  { id: 'range', label: 'Rentang Tanggal' }
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRatePeriodMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    ratePeriodMode === m.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {ratePeriodMode === 'month' && (
              <select
                value={rateSelectedMonth}
                onChange={(e) => setRateSelectedMonth(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-800"
              >
                {MONTHS_INFO.map((m) => (
                  <option key={m.index} value={m.index}>
                    {formatMonthName(m.index, lang, false)} {selectedYear}
                  </option>
                ))}
              </select>
            )}

            {ratePeriodMode === 'range' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={rateStartDate}
                  onChange={(e) => setRateStartDate(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="date"
                  value={rateEndDate}
                  onChange={(e) => setRateEndDate(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {/* Reconciliation warning when active source differs from Final WSR reports */}
        {!periodRateAnalytics.reconciliation.matches && periodRateAnalytics.reconciliation.warningMessage && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <p className="font-semibold">{periodRateAnalytics.reconciliation.warningMessage}</p>
                <p className="text-[11px] text-amber-900">
                  Strike ber-WSR Final: <strong>{fmtInt(periodRateAnalytics.reconciliation.finalWsrCount, lang)}</strong> |{' '}
                  Strike input manual (belum ber-WSR):{' '}
                  <strong>{fmtInt(periodRateAnalytics.reconciliation.unbackedCount, lang)}</strong>
                </p>
              </div>
            </div>
            {periodRateAnalytics.reconciliation.unbackedMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pl-6">
                <span className="text-[11px] font-bold text-amber-900 mr-1">Strike belum ber-WSR:</span>
                {periodRateAnalytics.reconciliation.unbackedMonths.map((um) => (
                  <span
                    key={`${um.year}-${um.monthIndex}`}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white border border-amber-300 text-[11px] text-amber-950"
                  >
                    <span>
                      {um.monthName}: <strong>{fmtInt(um.unbackedCount, lang)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onCreateStrikeForPeriod
                          ? onCreateStrikeForPeriod({
                              year: um.year,
                              monthIndex: um.monthIndex,
                              monthName: um.monthName,
                              suggestedHariTanggal: um.suggestedHariTanggal
                            })
                          : onNavigateToForm?.('strike')
                      }
                      className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                    >
                      Buat WSR
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Threshold Breach Alert for Head / Head+Admin */}
        {periodRateAnalytics.thresholdAlert && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              periodRateAnalytics.thresholdAlert.tone === 'critical'
                ? 'bg-rose-50 border-rose-300 text-rose-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <ShieldAlert
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                periodRateAnalytics.thresholdAlert.tone === 'critical' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
            <div>
              <p className="font-bold">{periodRateAnalytics.thresholdAlert.title}</p>
              <p className="text-[11px] mt-0.5">{periodRateAnalytics.thresholdAlert.message}</p>
            </div>
          </div>
        )}

        {/* 3 Strike Rate Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Card 1: Strike Rate */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-600 uppercase">Strike Rate</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  periodRateAnalytics.evaluation.tone === 'terkendali'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : periodRateAnalytics.evaluation.tone === 'warning'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : periodRateAnalytics.evaluation.tone === 'critical'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-slate-100 text-slate-700 border-slate-300'
                }`}
              >
                {periodRateAnalytics.evaluation.label}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-black font-mono tabular-nums text-slate-900">
                {periodRateAnalytics.summary.strikeRateDisplay}
              </span>
              <span className="text-[11px] text-slate-500">per 10.000 pergerakan</span>
            </div>
            <p className="text-[11px] text-slate-600">
              {fmtInt(periodRateAnalytics.summary.strikes, lang)} strike / {fmtInt(periodRateAnalytics.summary.movements, lang)} pergerakan
            </p>
            <div className="pt-1 border-t border-slate-200 text-[10px] text-slate-600 space-y-0.5">
              <div>
                Ambang: ≤ {fmtDec(periodRateAnalytics.settings.evaluationCategories.terkendaliMax ?? 2.6, 2, lang)} Dalam ambang · ≤{' '}
                {fmtDec(periodRateAnalytics.settings.evaluationCategories.warningMax ?? 3.0, 2, lang)} Waspada
                {periodRateAnalytics.evaluation.documentNumber ? ` (${periodRateAnalytics.evaluation.documentNumber})` : ''}
              </div>
              {periodRateAnalytics.settings.showInternalTarget && (
                <div
                  className={
                    periodRateAnalytics.settings.proposedInternalTargetRatified
                      ? 'font-semibold text-indigo-800'
                      : 'font-semibold text-slate-700'
                  }
                >
                  Target internal: ≤ {fmtDec(periodRateAnalytics.settings.proposedInternalTarget, 2, lang)} / 10.000 (
                  {periodRateAnalytics.settings.proposedInternalTargetRatified
                    ? 'Disahkan manajemen'
                    : periodRateAnalytics.settings.proposedInternalTargetStatus || PROPOSED_TARGET_STATUS_DEFAULT}
                  )
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Strike Damage Rate */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 uppercase block">Strike Damage Rate</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black font-mono tabular-nums text-rose-700">
                {periodRateAnalytics.summary.strikeDamageRateDisplay}
              </span>
              {periodRateAnalytics.summary.strikeDamageRateRaw !== null && (
                <span className="text-[11px] text-slate-500">per 10.000 pergerakan</span>
              )}
            </div>
            <p className="text-[11px] text-slate-700 font-medium">
              {fmtInt(periodRateAnalytics.summary.damage, lang)} damaging strike • {periodRateAnalytics.summary.confirmationCoverageText}
            </p>
            <p className="text-[10px] text-slate-500">
              {fmtInt(periodRateAnalytics.summary.confirmedNoDamage, lang)} tanpa damage, {fmtInt(periodRateAnalytics.summary.damageUnknown, lang)} belum terkonfirmasi
            </p>
          </div>

          {/* Card 3: Damage Percentage */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 uppercase block">Damage Percentage</span>
            <div className="text-xl font-black font-mono tabular-nums text-amber-800">
              {periodRateAnalytics.summary.damagePercentageDisplay}
            </div>
            <p className="text-[11px] text-slate-700 font-medium">
              {periodRateAnalytics.summary.confirmationCoverageText}
            </p>
            <p className="text-[10px] text-slate-500">
              Damaging: {fmtInt(periodRateAnalytics.summary.damage, lang)} | Tanpa damage: {fmtInt(periodRateAnalytics.summary.confirmedNoDamage, lang)} | Blm terkonfirmasi: {fmtInt(periodRateAnalytics.summary.damageUnknown, lang)}
            </p>
          </div>
        </div>

        {/* Benchmark & Regulatory Caveat Banner */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-[11px]">
          {periodRateAnalytics.settings.showCanadaBenchmark && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
              <span className="font-bold text-slate-900">
                Benchmark Kontekstual: {fmtDec(periodRateAnalytics.settings.canadaBenchmarkAvg2010_2014, 1, lang)} (rata-rata 2010–2014) &amp;{' '}
                {fmtDec(periodRateAnalytics.settings.canadaBenchmarkRef, 0, lang)} / 10.000 pergerakan
              </span>
              <span className="block text-[10px] text-slate-500 mt-0.5">
                {docLang === 'en' ? CANADA_BENCHMARK_DISCLAIMER_EN : CANADA_BENCHMARK_DISCLAIMER_ID}
              </span>
            </div>
          )}

          {/* TAB 4: Pergerakan Pesawat (Kedatangan + Keberangkatan), Total Periode Fallback, Usulan Officer & Audit */}
          {activeTab === 'movements' && (
            <div className="space-y-6">
              {feedbackMsg && (
                <div
                  className={`no-print p-3 rounded-xl border text-xs flex items-center justify-between ${
                    feedbackMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="font-medium">{feedbackMsg.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeedbackMsg(null)}
                    className="underline font-semibold cursor-pointer"
                  >
                    {t('common.close')}
                  </button>
                </div>
              )}

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                    <Plane className="w-4 h-4 text-sky-600" />
                    <span>Input Pergerakan Pesawat Bulanan ({selectedYear})</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Masukkan jumlah <strong>Kedatangan</strong> dan <strong>Keberangkatan</strong> (Total otomatis). Sumber default:{' '}
                    <em>{DEFAULT_MOVEMENT_SOURCE}</em>.
                  </p>
                </div>
                <div className="text-xs bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 font-mono text-sky-900">
                  Total Rincian Bulanan: <strong>{fmtInt(movementDrafts.reduce((s, d) => s + d.total, 0), lang)}</strong> pergerakan
                </div>
              </div>

              {/* Monthly Movements Table / Cards */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">Bulan</th>
                      <th className="py-2.5 px-3 text-right">Kedatangan</th>
                      <th className="py-2.5 px-3 text-right">Keberangkatan</th>
                      <th className="py-2.5 px-3 text-right">Total (Otomatis)</th>
                      <th className="py-2.5 px-3">Sumber Data</th>
                      <th className="py-2.5 px-3 text-right">Strike Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {MONTHS_INFO.map((m) => {
                      const draft = movementDrafts[m.index] || {
                        arrivals: 0,
                        departures: 0,
                        total: 0,
                        source: DEFAULT_MOVEMENT_SOURCE
                      };
                      const execRow = execDataset.monthlyRows[m.index];
                      const canEditRow = canModifyManualCloud || proposalMonthIdx === m.index;
                      const previewRate =
                        draft.total > 0 && execRow
                          ? fmtDec((execRow.totalStrike / draft.total) * 10000, 2, lang)
                          : '—';
                      return (
                        <tr key={m.index} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            {formatMonthName(m.index, lang, false)}
                            {execRow?.isCurrentPartial && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px]">
                                bulan berjalan
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              disabled={!canEditRow}
                              value={draft.arrivals === 0 ? '' : draft.arrivals}
                              placeholder="0"
                              onChange={(e) => {
                                const arrivals = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setMovementDrafts((prev) =>
                                  prev.map((row, idx) =>
                                    idx === m.index
                                      ? { ...row, arrivals, total: arrivals + row.departures }
                                      : row
                                  )
                                );
                              }}
                              className="w-28 px-2 py-1 text-right font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              disabled={!canEditRow}
                              value={draft.departures === 0 ? '' : draft.departures}
                              placeholder="0"
                              onChange={(e) => {
                                const departures = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setMovementDrafts((prev) =>
                                  prev.map((row, idx) =>
                                    idx === m.index
                                      ? { ...row, departures, total: row.arrivals + departures }
                                      : row
                                  )
                                );
                              }}
                              className="w-28 px-2 py-1 text-right font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                            {fmtInt(draft.total, lang)}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              disabled={!canEditRow}
                              value={draft.source}
                              onChange={(e) => {
                                const source = e.target.value;
                                setMovementDrafts((prev) =>
                                  prev.map((row, idx) => (idx === m.index ? { ...row, source } : row))
                                );
                              }}
                              className="w-full min-w-[180px] px-2 py-1 bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-sky-800">
                            {previewRate}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Reason & Save / Officer Propose bar */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 text-xs">
                {!canModifyManualCloud && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">Mode Officer — Pilih Bulan yang Diusulkan:</span>
                    <select
                      value={proposalMonthIdx}
                      onChange={(e) => setProposalMonthIdx(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      {MONTHS_INFO.map((m) => (
                        <option key={m.index} value={m.index}>
                          {formatMonthName(m.index, lang, false)} {selectedYear}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-slate-500">
                      Ubah angka Kedatangan/Keberangkatan di baris bulan terpilih, lalu kirim usulan ke Supervisor/Admin.
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                  <div className="flex-1">
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      Alasan Perubahan / Sumber Dokumen Resmi (Wajib untuk Audit)
                    </label>
                    <input
                      type="text"
                      value={movementReason}
                      onChange={(e) => setMovementReason(e.target.value)}
                      placeholder="Contoh: Pemutakhiran data AOCC Key Facts bulan Desember 2026"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  {canModifyManualCloud ? (
                    <button
                      type="button"
                      disabled={isSavingMovement}
                      onClick={() => void handleSaveMovementsDirect()}
                      className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>{isSavingMovement ? 'Menyimpan...' : 'Simpan Pergerakan Bulanan'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isSubmittingProposal}
                      onClick={() => void handleProposeMonthlyMovement()}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      <span>{isSubmittingProposal ? 'Mengirim...' : 'Ajukan Usulan ke Admin/Supervisor'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Total Periode Fallback Card ("tanpa rincian bulan") */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Alternatif Total Pergerakan Periode ({PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}) — {selectedYear}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Gunakan bagian ini hanya jika rincian per bulan belum tersedia. Grafik tren Strike Rate bulanan akan otomatis disembunyikan sampai rincian bulan diisi.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Kedatangan Periode</label>
                    <input
                      type="number"
                      min={0}
                      value={periodMovDraft.arrivals === 0 ? '' : periodMovDraft.arrivals}
                      placeholder="0"
                      onChange={(e) => {
                        const arrivals = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setPeriodMovDraft((prev) => ({
                          ...prev,
                          arrivals,
                          totalMovements: arrivals + prev.departures > 0 ? arrivals + prev.departures : prev.totalMovements
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Keberangkatan Periode</label>
                    <input
                      type="number"
                      min={0}
                      value={periodMovDraft.departures === 0 ? '' : periodMovDraft.departures}
                      placeholder="0"
                      onChange={(e) => {
                        const departures = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setPeriodMovDraft((prev) => ({
                          ...prev,
                          departures,
                          totalMovements: prev.arrivals + departures > 0 ? prev.arrivals + departures : prev.totalMovements
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Total Pergerakan Periode</label>
                    <input
                      type="number"
                      min={0}
                      value={periodMovDraft.totalMovements === 0 ? '' : periodMovDraft.totalMovements}
                      placeholder="0"
                      onChange={(e) => {
                        const totalMovements = Math.max(0, parseInt(e.target.value, 10) || 0);
                        setPeriodMovDraft((prev) => ({ ...prev, totalMovements }));
                      }}
                      className="w-full px-2.5 py-1.5 font-mono font-bold bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">Sumber Data</label>
                    <input
                      type="text"
                      value={periodMovDraft.source}
                      onChange={(e) => setPeriodMovDraft((prev) => ({ ...prev, source: e.target.value }))}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 text-xs">
                  <div className="flex-1">
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Alasan / Catatan Total Periode (Wajib)
                    </label>
                    <input
                      type="text"
                      value={periodMovReason}
                      onChange={(e) => setPeriodMovReason(e.target.value)}
                      placeholder="Contoh: Total sementara AOCC YTD sebelum rincian bulanan dirilis"
                      className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  {canModifyManualCloud ? (
                    <button
                      type="button"
                      disabled={isSavingMovement}
                      onClick={() => void handleSavePeriodMovementDirect()}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>Simpan Total Periode</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isSubmittingProposal}
                      onClick={() => void handleProposePeriodMovement()}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      <span>Ajukan Total Periode</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Antrean Usulan Perubahan (Officer proposals & Admin/Supervisor review) */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>Antrean Usulan Perubahan Pergerakan &amp; Status Kerusakan</span>
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Menunggu: <strong>{proposals.filter((p) => p.status === 'PENDING').length}</strong>
                  </span>
                </div>

                {proposals.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Belum ada usulan perubahan yang tercatat.</p>
                ) : (
                  <div className="space-y-2.5">
                    {proposals.slice(0, 20).map((prop) => (
                      <div
                        key={prop.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          prop.status === 'PENDING'
                            ? 'bg-amber-50/70 border-amber-200'
                            : prop.status === 'APPROVED'
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                prop.status === 'PENDING'
                                  ? 'bg-amber-200 text-amber-900'
                                  : prop.status === 'APPROVED'
                                  ? 'bg-emerald-200 text-emerald-900'
                                  : 'bg-rose-200 text-rose-900'
                              }`}
                            >
                              {prop.status}
                            </span>
                            <span className="font-bold text-slate-900">{prop.type}</span>
                            <span className="text-slate-500">
                              oleh {prop.submittedByName} ({prop.submittedByRole})
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {formatLocaleDate(prop.submittedAt, lang)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          <div className="p-2 rounded bg-white border border-slate-200">
                            <span className="text-slate-400 block">Sebelumnya:</span>
                            <span className="font-medium text-slate-700">{prop.previousSummary}</span>
                          </div>
                          <div className="p-2 rounded bg-white border border-slate-200">
                            <span className="text-slate-400 block">Diusulkan:</span>
                            <span className="font-bold text-slate-900">{prop.proposedSummary}</span>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-700">
                          <strong>Alasan:</strong> {prop.reason}
                        </p>
                        {prop.reviewedByName && (
                          <p className="text-[10px] text-slate-500">
                            Ditinjau oleh <strong>{prop.reviewedByName}</strong>
                            {prop.reviewNote ? ` — Catatan: ${prop.reviewNote}` : ''}
                          </p>
                        )}
                        {canModifyManualCloud && prop.status === 'PENDING' && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={proposalReviewNotes[prop.id] || ''}
                              onChange={(e) =>
                                setProposalReviewNotes((prev) => ({ ...prev, [prop.id]: e.target.value }))
                              }
                              placeholder="Catatan peninjau (opsional)..."
                              className="flex-1 px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isSavingMovement}
                                onClick={() => void handleReviewProposal(prop, 'APPROVED')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Setujui</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSavingMovement}
                                onClick={() => void handleReviewProposal(prop, 'REJECTED')}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Tolak</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Riwayat Audit Pergerakan Pesawat */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Riwayat Audit Pergerakan Pesawat
                </h4>
                {!execConfig.movementAuditHistory || execConfig.movementAuditHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">Belum ada riwayat audit perubahan pergerakan pesawat.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {execConfig.movementAuditHistory.map((aud) => (
                      <div key={aud.id} className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">{aud.field}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatLocaleDate(aud.changedAt, lang)}
                          </span>
                        </div>
                        <p className="text-slate-700">
                          {aud.oldValue} → <strong>{aud.newValue}</strong>
                        </p>
                        <p className="text-slate-500">
                          Oleh {aud.changedByName} ({aud.changedByRole}) • Alasan: {aud.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            <span>{docLang === 'en' ? STRIKE_RATE_CAVEAT_EN : STRIKE_RATE_CAVEAT_ID}</span>
          </div>
        </div>

        {/* Tautan Pustaka Regulasi untuk Definisi & Ambang Strike Rate */}
        <div className="no-print p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 text-[11px] text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-indigo-900">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Sumber Regulasi Definisi &amp; Ambang Strike Rate (Pustaka Regulasi):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(periodRateAnalytics.settings.dasarRujukan && periodRateAnalytics.settings.dasarRujukan.length > 0
              ? periodRateAnalytics.settings.dasarRujukan.map((ref) => ({
                  id: ref.regId,
                  label: `${ref.nomor || ref.judulResmi} (${ref.edisiAmandemen || ref.tahun || '-'})`
                }))
              : [
                  { id: 'reg-icao-doc-9137-p3-ed5', label: 'ICAO Doc 9137 Part 3 (5th Ed.)' },
                  { id: 'reg-icao-doc-9332-ibis', label: 'ICAO Doc 9332 (IBIS Manual)' },
                  { id: 'reg-internal-sk-ambang-strike-rate', label: 'SK Ambang Strike Rate CGK' }
                ]
            ).map((src) => {
              const doc = regulations.find((r) => r.id === src.id);
              const textReady = doc?.textStatus === 'Tersedia';
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onOpenRegulationDetail?.(src.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-indigo-200 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 transition cursor-pointer"
                  title={
                    doc
                      ? `${doc.judulResmi} — Status: ${doc.status} • Teks: ${doc.textStatus}`
                      : 'Buka di Pustaka Regulasi'
                  }
                >
                  <span>{src.label}</span>
                  {doc && (
                    <span
                      className={`px-1 rounded text-[9px] font-bold ${
                        textReady ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {doc.status}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Monthly Strike Rate Line Chart (Auto-hidden if period-only without monthly breakdown) */}
        {periodRateAnalytics.withoutMonthlyBreakdown ? (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-600 flex items-center gap-2">
            <Info className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Grafik tren Strike Rate per bulan disembunyikan karena pergerakan pesawat tahun {selectedYear} berstatus{' '}
              <strong>{PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}</strong>. Isi rincian pergerakan bulanan pada tab{' '}
              <strong>Pergerakan Pesawat</strong> untuk menampilkan grafik laju bulanan.
            </span>
          </div>
        ) : (
          <div className="no-print pt-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800">
                Tren Bulanan Strike Rate &amp; Strike Damage Rate ({selectedYear}) per 10.000 Pergerakan
              </span>
              {periodRateAnalytics.settings.showInternalTarget ? (
                <span className="text-[10px] text-slate-500">
                  Target internal: {fmtDec(periodRateAnalytics.settings.proposedInternalTarget, 2, lang)} (neutral line)
                </span>
              ) : (
                <span className="text-[10px] text-slate-500">
                  Ambang Dalam ambang ≤ {fmtDec(periodRateAnalytics.settings.evaluationCategories.terkendaliMax ?? 2.6, 2, lang)} · Waspada ≤{' '}
                  {fmtDec(periodRateAnalytics.settings.evaluationCategories.warningMax ?? 3.0, 2, lang)}
                </span>
              )}
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={300}>
                <LineChart data={manualChartData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="shortMonth" tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }} />
                  <YAxis tick={{ fill: '#334155', fontSize: 11 }} tickFormatter={(v) => fmtDec(Number(v), 2, lang)} />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      val !== null && val !== undefined ? `${fmtDec(Number(val), 2, lang)} / 10.000` : '—',
                      String(name)
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 600 }} />
                  {periodRateAnalytics.settings.evaluationCategories.terkendaliMax !== null && (
                    <ReferenceLine
                      y={periodRateAnalytics.settings.evaluationCategories.terkendaliMax}
                      stroke="#16a34a"
                      strokeDasharray="4 4"
                      label={{
                        value: `Dalam ambang ≤ ${fmtDec(periodRateAnalytics.settings.evaluationCategories.terkendaliMax, 2, lang)}`,
                        position: 'right',
                        fill: '#15803d',
                        fontSize: 10
                      }}
                    />
                  )}
                  {periodRateAnalytics.settings.evaluationCategories.warningMax !== null && (
                    <ReferenceLine
                      y={periodRateAnalytics.settings.evaluationCategories.warningMax}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: `Waspada ≤ ${fmtDec(periodRateAnalytics.settings.evaluationCategories.warningMax, 2, lang)}`,
                        position: 'right',
                        fill: '#b45309',
                        fontSize: 10
                      }}
                    />
                  )}
                  {periodRateAnalytics.settings.showInternalTarget && (
                    <ReferenceLine
                      y={periodRateAnalytics.settings.proposedInternalTarget}
                      stroke="#64748b"
                      strokeDasharray="5 5"
                      label={{
                        value: `Target internal ≤ ${fmtDec(periodRateAnalytics.settings.proposedInternalTarget, 2, lang)}`,
                        position: 'right',
                        fill: '#64748b',
                        fontSize: 10
                      }}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="strikeRatePer10kMovements"
                    name="Strike Rate"
                    stroke="#0284c7"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="strikeDamageRatePer10kMovements"
                    name="Strike Damage Rate"
                    stroke="#e11d48"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Main Content Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden print:overflow-visible print:border-0 print:shadow-none print:rounded-none">
        {/* Tabs & Year Selector (Screen Only) */}
        <div className="no-print p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 bg-slate-200/80 p-1 rounded-xl text-xs flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5 text-sky-600" />
              <span>{t('population.tabManual')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('movements')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'movements'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plane className="w-3.5 h-3.5 text-sky-700" />
              <span>Pergerakan Pesawat</span>
              {proposals.filter((p) => p.status === 'PENDING').length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                  {proposals.filter((p) => p.status === 'PENDING').length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'summary'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
              <span>{t('population.tabSummary')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('species')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'species'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bird className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('population.tabSpecies')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-500 font-medium">{t('population.yearInputLabel')}</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value as '2025' | '2026' | '2027')}
                className="bg-transparent text-slate-800 font-bold focus:outline-hidden cursor-pointer"
              >
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="2027">2027</option>
              </select>
            </div>

            {activeTab === 'species' && (
              <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
                <Layers className="w-3.5 h-3.5 text-amber-500" />
                <select
                  value={selectedSpeciesRisk}
                  onChange={(e) => setSelectedSpeciesRisk(e.target.value)}
                  className="bg-transparent text-slate-800 font-bold focus:outline-hidden cursor-pointer"
                >
                  <option value="all">{t('population.allSpeciesRisk')}</option>
                  <option value="KRITIS">{t('population.riskCritical')}</option>
                  <option value="TINGGI">{t('population.riskHigh')}</option>
                  <option value="SEDANG">{t('population.riskModerate')}</option>
                  <option value="RENDAH">{t('population.riskLow')}</option>
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="p-5 print:p-0">
          {/* TAB 1: Manual 12-Month Input */}
          {activeTab === 'manual' && (
            <div className="space-y-4">
              {feedbackMsg && (
                <div
                  className={`no-print p-3 rounded-xl border text-xs flex items-center justify-between ${
                    feedbackMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="font-medium">{feedbackMsg.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeedbackMsg(null)}
                    className="underline font-semibold cursor-pointer"
                  >
                    {t('common.close')}
                  </button>
                </div>
              )}

              {/* Quick Actions Toolbar (Screen Only) */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {canModifyManualCloud && (
                    <>
                      <button
                        type="button"
                        onClick={handleAutofillFromReports}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5"
                      >
                        <DownloadCloud className="w-3.5 h-3.5 text-sky-600" />
                        <span>{t('population.copyLiveBtn')}</span>
                      </button>

                      {selectedYear === '2025' && (
                        <button
                          type="button"
                          onClick={handleAutofillBaseline2025}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg font-semibold transition cursor-pointer flex items-center gap-1.5"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{t('population.loadBaseline2025Btn')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('population.resetZeroBtn')}</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowManualBarChart((prev) => !prev)}
                    className={`px-3 py-1.5 border rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5 ${
                      showManualBarChart
                        ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {showManualBarChart ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showManualBarChart ? t('population.hideChartBtn') : t('population.showChartBtn')}</span>
                  </button>

                  {hasUnsavedChanges && canModifyManualCloud && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                      {t('population.unsavedBadge')}
                    </span>
                  )}
                </div>

                {canModifyManualCloud ? (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{t('population.officerLabel')}</span>
                    <input
                      type="text"
                      value={officerName}
                      onChange={(e) => setOfficerName(e.target.value)}
                      className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium w-44 focus:outline-hidden focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isSaving}
                      className="px-4 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? t('population.savingBtn') : t('population.saveManualBtn')}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-600">
                    {t('population.readOnlyNotice')}
                  </span>
                )}
              </div>

              {/* Grafik Batang Live dari Input Manual (Screen Interactive) */}
              {showManualBarChart && (
                <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-sky-600" />
                        <span>
                          {t('population.chartLiveTitle', {
                            year: selectedYear,
                            metric:
                              manualBarMetric === 'strikes'
                                ? t('population.metricStrikes')
                                : manualBarMetric === 'occurrences'
                                ? t('population.metricOccurrences')
                                : manualBarMetric === 'patrols'
                                ? t('population.metricPatrols')
                                : manualBarMetric === 'satwa'
                                ? t('population.seriesSatwa')
                                : t('population.metricMultiFull')
                          })}
                        </span>
                      </h4>
                      <p className="no-print text-[11px] text-slate-500">
                        {t('population.chartLiveSubtitle')}
                      </p>
                    </div>

                    <div className="no-print flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                      {(
                        [
                          { id: 'strikes', label: t('population.metricStrikes') },
                          { id: 'occurrences', label: t('population.metricOccurrences') },
                          { id: 'patrols', label: t('population.metricPatrols') },
                          { id: 'satwa', label: t('population.metricSatwa') },
                          { id: 'multi', label: t('population.metricMulti') }
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setManualBarMetric(m.id)}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                            manualBarMetric === m.id
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="h-80 w-full pb-2 print-chart-screen-only">
                    <ResponsiveContainer width="100%" height="100%" minWidth={300}>
                      <BarChart data={manualChartData} margin={{ top: 24, right: 14, left: -10, bottom: 18 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                        <XAxis
                          dataKey="shortMonth"
                          tick={{ fill: '#1e293b', fontSize: 11, fontWeight: 700 }}
                          axisLine={{ stroke: '#64748b' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                          axisLine={{ stroke: '#cbd5e1' }}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: '#f1f5f9' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const d = payload[0].payload;
                            return (
                              <div className="bg-slate-900 text-white p-3 rounded-xl shadow-lg border border-slate-700 text-xs space-y-1">
                                <p className="font-bold text-amber-300">
                                  {d.monthName} {selectedYear}
                                </p>
                                <p className="text-[10px] text-slate-400">{d.season}</p>
                                <div className="pt-1 border-t border-slate-700 space-y-0.5 font-mono">
                                  <div className="flex justify-between gap-4">
                                    <span>{t('population.tooltipTotalStrike')}</span>
                                    <span className="font-bold text-rose-300">{formatLocaleNumber(d.totalStrike, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>{t('population.tooltipWithDamage')}</span>
                                    <span className="font-bold text-rose-400">{formatLocaleNumber(d.strikeWithDamage, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>No Damage (Terkonfirmasi):</span>
                                    <span className="font-bold text-emerald-300">{formatLocaleNumber(d.strikeConfirmedNoDamage, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>Damage Unknown:</span>
                                    <span className="font-bold text-amber-300">{formatLocaleNumber(d.strikeDamageUnknown, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>Strike Rate / 10rb:</span>
                                    <span className="font-bold text-sky-200">{d.strikeRateDisplay}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>{t('population.tooltipOcc')}</span>
                                    <span className="font-bold text-sky-300">{formatLocaleNumber(d.totalOccurrence, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>{t('population.tooltipPatrol')}</span>
                                    <span className="font-bold text-indigo-300">{formatLocaleNumber(d.totalPatroli, lang)}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>{t('population.tooltipPop')}</span>
                                    <span className="font-bold text-emerald-300">
                                      {t('common.countIndividuals', { count: d.totalSatwa })}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px', bottom: 0, fontWeight: 600 }} />

                        {manualBarMetric === 'strikes' && (
                          <>
                            <Bar
                              dataKey="strikeWithDamage"
                              name={t('population.seriesStrikeDamage')}
                              stackId="wsr"
                              fill="#e11d48"
                              maxBarSize={36}
                              isAnimationActive={false}
                            >
                              <LabelList
                                dataKey="strikeWithDamage"
                                position="inside"
                                fill="#ffffff"
                                fontSize={10}
                                fontWeight={700}
                                formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                              />
                            </Bar>
                            <Bar
                              dataKey="strikeConfirmedNoDamage"
                              name="No Damage (Terkonfirmasi)"
                              stackId="wsr"
                              fill="#10b981"
                              maxBarSize={36}
                              isAnimationActive={false}
                            />
                            <Bar
                              dataKey="strikeDamageUnknown"
                              name="Damage Unknown"
                              stackId="wsr"
                              fill="#94a3b8"
                              radius={[5, 5, 0, 0]}
                              maxBarSize={36}
                              isAnimationActive={false}
                            >
                              <LabelList
                                dataKey="totalStrike"
                                position="top"
                                fill="#0f172a"
                                fontSize={10}
                                fontWeight={700}
                                formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                              />
                            </Bar>
                          </>
                        )}
                        {manualBarMetric === 'occurrences' && (
                          <Bar
                            dataKey="totalOccurrence"
                            name={t('population.seriesOcc')}
                            fill="#0284c7"
                            radius={[5, 5, 0, 0]}
                            maxBarSize={36}
                            isAnimationActive={false}
                          >
                            <LabelList
                              dataKey="totalOccurrence"
                              position="top"
                              fill="#0f172a"
                              fontSize={10}
                              fontWeight={700}
                              formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'patrols' && (
                          <Bar
                            dataKey="totalPatroli"
                            name={t('population.seriesPatrol')}
                            fill="#4f46e5"
                            radius={[5, 5, 0, 0]}
                            maxBarSize={36}
                            isAnimationActive={false}
                          >
                            <LabelList
                              dataKey="totalPatroli"
                              position="top"
                              fill="#0f172a"
                              fontSize={10}
                              fontWeight={700}
                              formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'satwa' && (
                          <Bar
                            dataKey="totalSatwa"
                            name={t('population.seriesSatwa')}
                            fill="#059669"
                            radius={[5, 5, 0, 0]}
                            maxBarSize={36}
                            isAnimationActive={false}
                          >
                            <LabelList
                              dataKey="totalSatwa"
                              position="top"
                              fill="#0f172a"
                              fontSize={10}
                              fontWeight={700}
                              formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'multi' && (
                          <>
                            <Bar dataKey="totalStrike" name={t('population.seriesTotalStrike')} fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalStrike" position="top" fill="#9f1239" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                            </Bar>
                            <Bar dataKey="totalOccurrence" name={t('population.metricOccurrences')} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalOccurrence" position="top" fill="#92400e" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                            </Bar>
                            <Bar dataKey="totalPatroli" name={t('population.metricPatrols')} fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalPatroli" position="top" fill="#075985" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                            </Bar>
                          </>
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Grafik Batang SVG Statis Khusus Cetak (Selalu dirender untuk Ctrl+P / Chrome Skia/PDF) */}
              <div className="print-chart-static-only print-avoid-break">
                <PrintStaticBarChart
                  title={td('population.chartLiveTitle', {
                    year: selectedYear,
                    metric:
                      manualBarMetric === 'strikes'
                        ? td('population.summaryMetricStrike')
                        : manualBarMetric === 'occurrences'
                        ? td('population.summaryMetricOcc')
                        : manualBarMetric === 'patrols'
                        ? td('population.metricPatrols')
                        : manualBarMetric === 'satwa'
                        ? td('population.seriesSatwa')
                        : td('population.metricMultiFull')
                  })}
                  yearLabel={selectedYear}
                  metric={manualBarMetric}
                  lang={docLang}
                  rows={manualChartDataForPrint}
                />
              </div>

              {/* Print-Only Executive 12-Month Summary Matrix Table */}
              <div className="print-only print-table-wrapper pt-2 space-y-2">
                <table className="w-full text-left text-[9.5px] border-collapse border border-slate-400">
                  <thead>
                    <tr className="bg-slate-200 text-slate-900 font-bold border-b border-slate-400">
                      <th className="py-1 px-2 border border-slate-300">{td('population.colMonthYear', { year: selectedYear })}</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Status</th>
                      <th className="py-1 px-2 text-right border border-slate-300">{td('population.colTotalStrike')}</th>
                      <th className="py-1 px-2 text-right border border-slate-300">{td('population.colWithDamage')}</th>
                      <th className="py-1 px-2 text-right border border-slate-300">No Damage</th>
                      <th className="py-1 px-2 text-right border border-slate-300">Unknown</th>
                      <th className="py-1 px-2 text-right border border-slate-300">{td('population.colOcc')}</th>
                      <th className="py-1 px-2 text-right border border-slate-300">{td('population.colPatrol')}</th>
                      <th className="py-1 px-2 text-right border border-slate-300">{td('population.colSatwa')}</th>
                      <th className="py-1 px-2 text-right border border-slate-300">Rate /10rb</th>
                      <th className="py-1 px-2 border border-slate-300">{td('population.colNotes')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execDataset.monthlyRows.map((r) => {
                      const showDash = r.status === 'BELUM_DIMULAI' || (r.isCurrentPartial && !r.hasOperationalData);
                      const cellFmt = (v: number) => (showDash ? '-' : fmtInt(v, docLang));
                      return (
                        <tr
                          key={`print-${r.monthIndex}`}
                          className={`border-b border-slate-300 ${r.isCurrentPartial ? 'bg-amber-50 font-semibold' : ''}`}
                        >
                          <td className="py-1 px-2 font-bold border border-slate-300 whitespace-nowrap">
                            {formatMonthName(r.monthIndex, docLang, false)}
                          </td>
                          <td className="py-1 px-2 text-center border border-slate-300 text-[8.5px]">
                            {r.statusBadgeLabel}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums font-bold">
                            {cellFmt(r.totalStrike)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums text-rose-700 font-bold">
                            {cellFmt(r.strikeWithDamage)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums text-emerald-800">
                            {cellFmt(r.strikeConfirmedNoDamage)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums text-slate-600">
                            {cellFmt(r.strikeDamageUnknown)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums">
                            {cellFmt(r.totalOccurrence)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums">
                            {cellFmt(r.totalPatroli)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums">
                            {cellFmt(r.totalSatwa)}
                          </td>
                          <td className="py-1 px-2 text-right border border-slate-300 font-mono tabular-nums text-[8.5px]">
                            {r.strikeRateDisplay}
                          </td>
                          <td className="py-1 px-2 border border-slate-300 text-slate-700">
                            {r.notes}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-200 text-slate-900 font-bold">
                      <td className="py-1 px-2 border border-slate-400">SUBTOTAL JAN-NOV</td>
                      <td className="py-1 px-2 text-center border border-slate-400 text-[8.5px]">Final</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.strikes, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.damage, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.confirmedNoDamage, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.damageUnknown, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.occurrences, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.patrols, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.birds, docLang)}</td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums border border-slate-400 text-[8.5px]">
                        {execDataset.subtotalJanNov.strikeRateDisplay}
                      </td>
                      <td className="py-1 px-2 border border-slate-400">Akumulasi Januari-November</td>
                    </tr>
                    <tr className="bg-slate-800 text-white font-bold">
                      <td className="py-1.5 px-2 border border-slate-400">{execDataset.periodBadgeText}</td>
                      <td className="py-1.5 px-2 text-center border border-slate-400 text-[8.5px]">{execDataset.isYearFinal ? 'Final' : 'YTD'}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.strikes, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.damage, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.confirmedNoDamage, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.damageUnknown, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.occurrences, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.patrols, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.birds, docLang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums border border-slate-400 text-[8.5px]">
                        {execDataset.totalYtd.strikeRateDisplay}
                      </td>
                      <td className="py-1.5 px-2 border border-slate-400">{td('population.verifiedWhu')}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="text-[8.5px] italic text-slate-600">{execDataset.populationFootnote}</p>
              </div>

              {/* 12-Month Grid Cards (Interactive Screen Form) */}
              <div className="no-print grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {MONTHS_INFO.map((m) => {
                  const row = formData[m.index] || createEmptyManualMap(Number(selectedYear) || 2026)[m.index];
                  const execRow = execDataset.monthlyRows[m.index];
                  const totStrike = toNumber(row.totalStrike);
                  const damStrike = Math.min(totStrike, toNumber(row.strikeWithDamage));
                  const confNoDamage = Math.min(Math.max(0, totStrike - damStrike), toNumber(row.confirmedNoDamage));
                  const unknownDamage = Math.max(0, totStrike - damStrike - confNoDamage);
                  const isPreBaseline2025 = selectedYear === '2025' && m.index < BASELINE_2025_START_MONTH_INDEX;
                  const isPartialMonth = execRow?.isCurrentPartial;

                  return (
                    <div
                      key={m.index}
                      className={`rounded-2xl border transition p-4 space-y-3 ${
                        isPartialMonth
                          ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-50'
                          : isPreBaseline2025
                          ? 'border-slate-200/80 bg-slate-100/60 hover:bg-white'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-sky-300'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                        <div>
                          <h4 className="font-bold text-slate-900 text-sm">
                            {formatMonthName(m.index, lang, false)} {selectedYear}
                          </h4>
                          <p className="text-[10px] text-slate-500">
                            {isPartialMonth
                              ? `Data 1-${execDataset.asOfShortCutoff} ${selectedYear}, bulan berjalan`
                              : isPreBaseline2025
                              ? t('population.preBaselineCardNote')
                              : t(`population.season${m.index}`)}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                            isPartialMonth
                              ? 'bg-amber-200 text-amber-900'
                              : execRow?.status === 'FINAL'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200/70 text-slate-700'
                          }`}
                        >
                          {isPreBaseline2025
                            ? t('population.preJulTag')
                            : execRow?.statusBadgeLabel || t('population.monthIndexTag', { index: m.index + 1 })}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            {t('population.cardTotalStrike')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!canModifyManualCloud}
                            value={row.totalStrike === 0 ? '' : row.totalStrike}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalStrike', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-bold font-mono bg-white border border-slate-300 rounded-lg focus:border-amber-500 focus:outline-hidden text-slate-900 disabled:bg-slate-100"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-rose-700 block mb-1">
                            {t('population.cardWithDamage')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!canModifyManualCloud}
                            max={row.totalStrike || 999}
                            value={row.strikeWithDamage === 0 ? '' : row.strikeWithDamage}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'strikeWithDamage', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-bold font-mono bg-white border border-rose-200 rounded-lg focus:border-rose-500 focus:outline-hidden text-rose-700 disabled:bg-slate-100"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-emerald-800 block mb-1">
                            No Damage (Terkonfirmasi)
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!canModifyManualCloud}
                            max={Math.max(0, totStrike - damStrike)}
                            value={confNoDamage === 0 ? '' : confNoDamage}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'confirmedNoDamage', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-bold font-mono bg-white border border-emerald-200 rounded-lg focus:border-emerald-500 focus:outline-hidden text-emerald-800 disabled:bg-slate-100"
                          />
                        </div>

                        <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 flex flex-col justify-center">
                          <span className="text-[10px] font-semibold text-slate-500">Damage Unknown</span>
                          <span className="font-mono font-bold text-sm text-slate-800">
                            {formatLocaleNumber(unknownDamage, lang)}
                          </span>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-sky-800 block mb-1">
                            {t('population.cardOcc')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!canModifyManualCloud}
                            value={(row.totalOccurrence || 0) === 0 ? '' : row.totalOccurrence}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalOccurrence', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden disabled:bg-slate-100"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-indigo-800 block mb-1">
                            {t('population.cardPatrol')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={!canModifyManualCloud}
                            value={(row.totalPatroli || 0) === 0 ? '' : row.totalPatroli}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalPatroli', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-indigo-500 focus:outline-hidden disabled:bg-slate-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-emerald-800 block mb-1">
                          {t('population.cardSatwa')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={!canModifyManualCloud}
                          value={(row.totalSatwa || 0) === 0 ? '' : row.totalSatwa}
                          placeholder="0"
                          onChange={(e) => handleFieldChange(m.index, 'totalSatwa', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-emerald-500 focus:outline-hidden disabled:bg-slate-100"
                        />
                      </div>

                      <div className="px-2.5 py-1.5 rounded-lg bg-sky-50/70 border border-sky-200 text-[11px] flex items-center justify-between">
                        <span className="text-sky-900 font-medium">
                          Pergerakan: <strong className="font-mono">{fmtInt(execRow?.aircraftMovements || 0, lang)}</strong>
                        </span>
                        <span className="font-mono font-bold text-sky-900">
                          Strike Rate: {execRow?.strikeRateDisplay || '—'}
                        </span>
                      </div>

                      <div>
                        <input
                          type="text"
                          disabled={!canModifyManualCloud}
                          value={row.notes || ''}
                          placeholder={t('population.cardNotesPlaceholder')}
                          onChange={(e) => handleFieldChange(m.index, 'notes', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden text-slate-800 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="no-print flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Info className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{t('population.firestoreInfoNote')}</span>
                  {isAdmin && hasSavedCloudData && !confirmDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-rose-600 hover:text-rose-800 font-semibold underline ml-2 cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t('population.deleteCloudBtn')}</span>
                    </button>
                  )}
                  {isAdmin && confirmDelete && (
                    <span className="inline-flex items-center gap-1.5 ml-2 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200">
                      <span className="text-rose-800 font-semibold">{t('population.confirmDeletePrompt')}</span>
                      <button
                        type="button"
                        onClick={handleDeleteCloud}
                        className="px-2 py-0.5 bg-rose-600 text-white rounded font-bold cursor-pointer"
                      >
                        {t('population.yesBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-0.5 bg-white text-slate-700 border border-slate-300 rounded cursor-pointer"
                      >
                        {t('common.cancel')}
                      </button>
                    </span>
                  )}
                </div>

                {canModifyManualCloud && (
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold shadow-md transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSaving ? t('population.savingBtn') : t('population.saveYearManualBtn', { year: selectedYear })}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Yearly Summary Cards, Bar Chart & Numeric Comparison Table */}
          {activeTab === 'summary' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-600" />
                    <span>{t('population.summaryTitle')}</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('population.summaryDesc', { year: selectedYear })}
                  </p>
                </div>

                <div className="no-print flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs self-start md:self-auto">
                  {(
                    [
                      { id: 'strikes', label: t('population.summaryMetricStrike') },
                      { id: 'occurrences', label: t('population.summaryMetricOcc') },
                      { id: 'birds', label: t('population.summaryMetricBirds') }
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSummaryBarMetric(item.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        summaryBarMetric === item.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="print-avoid-break rounded-2xl border border-slate-200 print:border-0 bg-white p-4 print:p-0 shadow-2xs print:shadow-none">
                <div className="h-80 w-full pb-2 print-chart-screen-only">
                  <ResponsiveContainer width="100%" height="100%" minWidth={300}>
                    <BarChart data={comparisonChartData} margin={{ top: 20, right: 14, left: -10, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                      <XAxis
                        dataKey="monthShort"
                        tick={{ fill: '#1e293b', fontSize: 11, fontWeight: 700 }}
                        axisLine={{ stroke: '#64748b' }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <Tooltip cursor={{ fill: '#f1f5f9' }} />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px', bottom: 0, fontWeight: 600 }} />

                      {summaryBarMetric === 'strikes' && (
                        <>
                          <Bar dataKey="strikes2025" name={t('population.seriesStrike2025')} fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2025" position="top" fill="#475569" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="strikes2026" name={t('population.seriesStrike2026')} fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2026" position="top" fill="#0369a1" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="manualStrike" name={t('population.seriesManualYear', { year: selectedYear })} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="manualStrike" position="top" fill="#b45309" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="strikes2027" name={t('population.seriesTarget2027')} fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2027" position="top" fill="#6d28d9" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                        </>
                      )}

                      {summaryBarMetric === 'occurrences' && (
                        <>
                          <Bar dataKey="occurrences2025" name={t('population.seriesOcc2025')} fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2025" position="top" fill="#475569" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="occurrences2026" name={t('population.seriesOcc2026')} fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2026" position="top" fill="#0369a1" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="manualOccurrence" name={t('population.seriesManualYear', { year: selectedYear })} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="manualOccurrence" position="top" fill="#b45309" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                          <Bar dataKey="occurrences2027" name={t('population.seriesTarget2027')} fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2027" position="top" fill="#6d28d9" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                          </Bar>
                        </>
                      )}

                      {summaryBarMetric === 'birds' && (
                        <>
                          <Bar dataKey="birds2025" name={t('population.seriesBirds2025')} fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="birds2026" name={t('population.seriesBirds2026')} fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="manualSatwa" name={t('population.seriesManualYear', { year: selectedYear })} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="birds2027" name={t('population.seriesTarget2027')} fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                        </>
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="print-chart-static-only">
                  <PrintStaticComparisonChart
                    title={td('population.printCompareTitle', { year: selectedYear })}
                    selectedYear={selectedYear}
                    metric={summaryBarMetric}
                    lang={docLang}
                    rows={comparisonChartDataForPrint}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500 uppercase">{t('population.card2025Header')}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-800">{t('population.card2025Badge')}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('population.card2025Sub')}
                  </p>
                  <div className="mt-2.5 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">{t('population.rowTotalStrike')}</span>
                      <span className="font-bold text-rose-700">{t('population.incidentsCountUnit', { count: formatLocaleNumber(tot25.strikes, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">{t('population.rowDamage')}</span>
                      <span className="font-bold text-rose-700">{t('population.casesCountUnit', { count: formatLocaleNumber(tot25.damage, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">{t('population.rowTotalOcc')}</span>
                      <span className="font-bold text-amber-700">{t('population.incidentsCountUnit', { count: formatLocaleNumber(tot25.occurrences, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">{t('population.rowBirds')}</span>
                      <span className="font-bold text-emerald-700">{t('population.birdsCountUnit', { count: formatLocaleNumber(tot25.birds, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">{t('population.rowStrikeRate')}</span>
                      <span className="font-bold text-slate-900">
                        {execDataset.sec4Subtotals.total2025JulDec.strikeRateDisplay}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border-2 border-sky-400 bg-sky-50/40 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-900 uppercase">{t('population.card2026Header')}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-600 text-white">{t('population.card2026Badge')}</span>
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">{t('population.rowTotalStrikeSys')}</span>
                      <span className="font-bold text-sky-900">{t('population.incidentsCountUnit', { count: formatLocaleNumber(tot26.strikes, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">{t('population.rowDamage')}</span>
                      <span className="font-bold text-sky-900">{t('population.casesCountUnit', { count: formatLocaleNumber(tot26.damage, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">{t('population.rowTotalOcc')}</span>
                      <span className="font-bold text-amber-800">{t('population.incidentsCountUnit', { count: formatLocaleNumber(tot26.occurrences, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">{t('population.rowBirds')}</span>
                      <span className="font-bold text-emerald-700">{t('population.birdsCountUnit', { count: formatLocaleNumber(tot26.birds, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-sky-950">{t('population.rowStrikeRate')}</span>
                      <span className="font-bold text-emerald-700">
                        {execDataset.totalYtd.strikeRateDisplay}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-900 uppercase">{t('population.card2027Header')}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-200 text-purple-900">{t('population.card2027Badge')}</span>
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">{t('population.rowTargetStrike')}</span>
                      <span className="font-bold text-purple-800">&le; {t('population.incidentsCountUnit', { count: formatLocaleNumber(tot27.strikes, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">{t('population.rowTargetDamage')}</span>
                      <span className="font-bold text-emerald-700">{t('population.maxOneCase')}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">{t('population.rowTargetOcc')}</span>
                      <span className="font-bold text-purple-800">&le; {t('population.incidentsCountUnit', { count: formatLocaleNumber(tot27.occurrences, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">{t('population.rowTargetBirds')}</span>
                      <span className="font-bold text-emerald-700">&le; {t('population.birdsCountUnit', { count: formatLocaleNumber(tot27.birds, lang) })}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-purple-900">{t('population.rowTargetStrikeRate')}</span>
                      <span className="font-bold text-purple-800">&le; {fmtDec(tot27.strikeRate, 2, lang)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">
                  Cakupan Baseline &amp; Definisi SPI
                </p>
                <p className="text-[11px] leading-relaxed">
                  Data baseline 2025 hanya mencakup <strong>Juli–Desember 2025</strong> (Januari–Juni merupakan pra-pencatatan). Komparasi setara membandingkan <strong>Jul–Nov 2025</strong> vs <strong>Jul–Nov {fmtYear(selectedYear)}</strong>, sedangkan Desember ditampilkan terpisah saat berstatus berjalan. {execDataset.spiDefinitionLabel}
                </p>
              </div>

              {/* Clean Monthly Tabular Matrix */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">{t('population.tblMonth')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblStrike2025')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblOcc2025')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblPop2025')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblStrike2026')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblOcc2026')}</th>
                      <th className="py-2.5 px-3 text-right">{t('population.tblPop2026')}</th>
                      <th className="py-2.5 px-3 text-right">Delta Populasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {execDataset.comparisonRows.map((m) => {
                      const showDash26 =
                        m.status2026 === 'BELUM_DIMULAI' || (m.isDec2026Partial && !m.hasOperationalData2026);
                      return (
                        <tr
                          key={m.monthIndex}
                          className={`hover:bg-slate-50/80 transition ${m.isDec2026Partial ? 'bg-amber-50/70' : ''}`}
                        >
                          <td className="py-2 px-3 font-semibold text-slate-900">
                            {formatMonthName(m.monthIndex, lang, false)}
                            {m.isDec2026Partial && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
                                Berjalan s.d. {execDataset.asOfShortCutoff}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {m.isPreBaseline2025 ? <span className="text-slate-400">-</span> : fmtInt(m.strikes2025 ?? 0, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {m.isPreBaseline2025 ? <span className="text-slate-400">-</span> : fmtInt(m.occurrences2025 ?? 0, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {m.isPreBaseline2025 ? <span className="text-slate-400">-</span> : fmtInt(m.birds2025 ?? 0, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-sky-700">
                            {showDash26 ? '-' : fmtInt(m.strikes2026, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                            {showDash26 ? '-' : fmtInt(m.occurrences2026, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700">
                            {showDash26 ? '-' : fmtInt(m.birds2026, lang)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-800">
                            {m.pctBirds26vs25 !== null ? fmtPct(m.pctBirds26vs25, 1, true, lang) : '-'}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                      <td className="py-2 px-3">SUBTOTAL JUL-NOV (Komparasi Setara)</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.julNov2025.strikes, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.julNov2025.occurrences, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.julNov2025.birds, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-800">{fmtInt(execDataset.sec4Subtotals.julNov2026.strikes, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-800">{fmtInt(execDataset.sec4Subtotals.julNov2026.occurrences, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-800">{fmtInt(execDataset.sec4Subtotals.julNov2026.birds, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {execDataset.sec4Subtotals.pctJulNovBirds !== null
                          ? fmtPct(execDataset.sec4Subtotals.pctJulNovBirds, 1, true, lang)
                          : '-'}
                      </td>
                    </tr>
                    <tr className="bg-sky-50 font-bold text-sky-950 border-t border-sky-200">
                      <td className="py-2 px-3">TOTAL ({execDataset.periodBadgeText} vs Baseline 2025)</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2025JulDec.strikes, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2025JulDec.occurrences, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2025JulDec.birds, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2026Ytd.strikes, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2026Ytd.occurrences, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{fmtInt(execDataset.sec4Subtotals.total2026Ytd.birds, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">-</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500 italic">
                Sumber Target SPI 2027: {execDataset.config.targets2027.documentSource}. {execDataset.populationFootnote}
              </p>
            </div>
          )}

          {/* TAB 3: Species Bar Chart & Data Table */}
          {activeTab === 'species' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-600" />
                  <span>{t('population.speciesTabTitle')}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('population.speciesTabDesc')}
                </p>
              </div>

              {topSpeciesChartData.length > 0 && (
                <div className="print-avoid-break rounded-2xl border border-slate-200 print:border-0 bg-white p-4 print:p-0 shadow-2xs print:shadow-none">
                  <div className="h-80 w-full pb-2 print-chart-screen-only">
                    <ResponsiveContainer width="100%" height="100%" minWidth={300}>
                      <BarChart
                        data={topSpeciesChartData}
                        layout="vertical"
                        margin={{ top: 6, right: 38, left: 24, bottom: 16 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" horizontal={false} />
                        <XAxis type="number" tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={150}
                          tick={{ fill: '#0f172a', fontSize: 11, fontWeight: 700 }}
                        />
                        <Tooltip cursor={{ fill: '#f1f5f9' }} />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px', bottom: 0, fontWeight: 600 }} />
                        <Bar dataKey="populasi2025" name={t('population.seriesBirds2025')} fill="#94a3b8" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false} />
                        <Bar dataKey="populasi2026" name={t('population.seriesBirds2026')} fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false}>
                          <LabelList dataKey="populasi2026" position="right" fill="#065f46" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')} />
                        </Bar>
                        <Bar dataKey="populasi2027" name={t('population.seriesTarget2027')} fill="#0284c7" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="print-chart-static-only">
                    <PrintStaticSpeciesChart
                      title={td('population.speciesChartTitle')}
                      lang={docLang}
                      species={topSpeciesChartDataForPrint}
                    />
                  </div>
                </div>
              )}

              <div className="overflow-x-auto print:overflow-visible rounded-xl border border-slate-200 print:border-slate-400">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">{t('population.speciesColName')}</th>
                      <th className="py-2.5 px-3 text-center">{t('population.speciesColRisk')}</th>
                      <th className="py-2.5 px-3 text-center">{t('population.speciesColPop25')}</th>
                      <th className="py-2.5 px-3 text-center">{t('population.speciesColPop26')}</th>
                      <th className="py-2.5 px-3 text-center">{t('population.speciesColStrikes')}</th>
                      <th className="py-2.5 px-3">{t('population.speciesColMitigation')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredSpecies.map((sp) => (
                      <tr key={sp.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2 px-3">
                          <span className="font-bold text-slate-900 block">
                            {sp.isUnidentifiedBucket
                              ? sp.namaIndonesia
                              : formatSpeciesDisplay(
                                  { id: sp.id, common_name_id: sp.namaIndonesia, latin_name: sp.namaLatin },
                                  lang,
                                  speciesOverrides
                                )}
                          </span>
                          <span className="text-[10px] text-slate-500 italic">{sp.namaLatin}</span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              sp.kategoriRisiko === 'KRITIS'
                                ? 'bg-purple-100 text-purple-800'
                                : sp.kategoriRisiko === 'TINGGI'
                                ? 'bg-rose-100 text-rose-800'
                                : sp.kategoriRisiko === 'SEDANG'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {sp.kategoriRisiko === 'KRITIS'
                              ? t('population.riskCritical')
                              : sp.kategoriRisiko === 'TINGGI'
                              ? t('population.riskHigh')
                              : sp.kategoriRisiko === 'SEDANG'
                              ? t('population.riskModerate')
                              : t('population.riskLow')}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {fmtInt(sp.populasi2025, lang)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {fmtInt(sp.populasi2026, lang)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-rose-600">
                          {fmtInt(sp.strikes2025 + sp.strikes2026, lang)}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600 max-w-md">
                          {sp.deskripsiMitigasi}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-sky-50 text-slate-900 font-bold border-t-2 border-sky-200">
                      <td className="py-2.5 px-3">TOTAL KESELURUHAN</td>
                      <td className="py-2.5 px-3 text-center">-</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {fmtInt(execDataset.speciesTotals.populasi2025, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                        {fmtInt(execDataset.speciesTotals.populasi2026, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                        {fmtInt(execDataset.speciesTotals.strikes2025 + execDataset.speciesTotals.strikes2026, lang)}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-medium text-slate-600">
                        Rekonsiliasi 100% dengan {execDataset.periodBadgeText}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500 italic">{execDataset.populationFootnote}</p>
            </div>
          )}
        </div>
      </div>

      {/* Official Print Footer */}
      <div className="print-only pt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600">
        <span>{td('population.printFooterLeft')}</span>
        <span>{td('population.printFooterRight', { date: printTimestamp })}</span>
      </div>
    </div>
  );
};
