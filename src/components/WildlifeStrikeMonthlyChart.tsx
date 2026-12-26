import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  CloudRain,
  Download,
  DownloadCloud,
  Edit3,
  FileSpreadsheet,
  Info,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Bird,
  Eye,
  EyeOff,
  Printer
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LabelList
} from 'recharts';
import {
  WildlifeStrikeReport,
  MonthlyReportDocument,
  ManualMonthlyWSREntry,
  ExecutiveReportConfig
} from '../types';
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
  CANADA_BENCHMARK_DISCLAIMER_EN,
  CANADA_BENCHMARK_DISCLAIMER_ID,
  evaluateStrikeRateCategory,
  filterFinalStrikeReportsForPeriod,
  isCategoryConsideredDamaging,
  PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
  PROPOSED_TARGET_STATUS_DEFAULT,
  reconcileActiveSourceWithFinalReports,
  resolvePeriodMovementFallback,
  resolveStrikeDamageCategory,
  STRIKE_RATE_CAVEAT_EN,
  STRIKE_RATE_CAVEAT_ID
} from '../utils/strikeRateEngine';
import { fmtDec, fmtInt } from '../utils/numberFormat';
import { printChartSection } from '../utils/printChart';
import { PrintStaticBarChart } from './PrintStaticBarChart';
import {
  subscribeToManualMonthlyWSR,
  saveManualMonthlyWSRToFirestore,
  clearManualMonthlyWSRFromFirestore,
  subscribeToExecutiveReportConfig
} from '../services/firestoreService';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX
} from '../data/wildlifePopulationAnalyticsData';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { translateStatic } from '../i18n/translator';
import { AppLanguage } from '../i18n/types';
import { formatSpeciesDisplay } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleNumber, formatMonthName } from '../utils/i18nFormat';

interface WildlifeStrikeMonthlyChartProps {
  strikes: WildlifeStrikeReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  onOpenUploadMonthly?: () => void;
  onOpenFullPopulationDashboard?: () => void;
}

const MONTH_NAMES = [
  { key: '01', full: 'Januari', season: 'migrasi' as const },
  { key: '02', full: 'Februari', season: 'migrasi' as const },
  { key: '03', full: 'Maret', season: 'pancaroba' as const },
  { key: '04', full: 'April', season: 'pancaroba' as const },
  { key: '05', full: 'Mei', season: 'pancaroba' as const },
  { key: '06', full: 'Juni', season: 'kemarau' as const },
  { key: '07', full: 'Juli', season: 'kemarau' as const },
  { key: '08', full: 'Agustus', season: 'kemarau' as const },
  { key: '09', full: 'September', season: 'pancaroba' as const },
  { key: '10', full: 'Oktober', season: 'pancaroba' as const },
  { key: '11', full: 'November', season: 'migrasi' as const },
  { key: '12', full: 'Desember', season: 'migrasi' as const }
];

const createEmptyMonthEntries = (yearNum: number): Record<number, ManualMonthlyWSREntry> => {
  const empty: Record<number, ManualMonthlyWSREntry> = {};
  MONTH_NAMES.forEach((m, idx) => {
    empty[idx] = {
      monthIndex: idx,
      monthName: m.full,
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
  return empty;
};

export const WildlifeStrikeMonthlyChart: React.FC<WildlifeStrikeMonthlyChartProps> = ({
  strikes,
  monthlyDocuments = [],
  onOpenUploadMonthly,
  onOpenFullPopulationDashboard
}) => {
  const { user, isAdmin } = useAuth();
  const { lang, t, speciesOverrides } = useI18n();
  const [docLang, setDocLang] = useState<AppLanguage>(lang);
  useEffect(() => {
    setDocLang(lang);
  }, [lang]);

  const td = (key: string, params?: Record<string, string | number>) =>
    translateStatic(docLang, key, params);

  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [savedManualEntries, setSavedManualEntries] = useState<Record<number, ManualMonthlyWSREntry>>({});
  const [formData, setFormData] = useState<Record<number, ManualMonthlyWSREntry>>(() =>
    createEmptyMonthEntries(2026)
  );
  const [execConfig, setExecConfig] = useState<ExecutiveReportConfig>(() =>
    createDefaultExecutiveReportConfig()
  );
  const [officerName, setOfficerName] = useState<string>(() => translateStatic(lang, 'population.defaultOfficer'));
  useEffect(() => {
    const idDef = translateStatic('id', 'population.defaultOfficer');
    const enDef = translateStatic('en', 'population.defaultOfficer');
    setOfficerName((prev) => (prev === idDef || prev === enDef ? translateStatic(lang, 'population.defaultOfficer') : prev));
  }, [lang]);

  useEffect(() => {
    const unsub = subscribeToExecutiveReportConfig((cfg) => {
      setExecConfig(normalizeExecutiveReportConfig(cfg));
    });
    return () => unsub();
  }, []);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmClearCloud, setConfirmClearCloud] = useState<boolean>(false);
  const [showBirdPopulationTable, setShowBirdPopulationTable] = useState<boolean>(false);
  const [showBarChart, setShowBarChart] = useState<boolean>(true);
  const [barMetric, setBarMetric] = useState<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi'>('strikes');
  const [periodMode, setPeriodMode] = useState<'ytd' | 'month' | 'range'>('ytd');
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(() => new Date().getMonth());
  const [rangeStartMonth, setRangeStartMonth] = useState<number>(0);
  const [rangeEndMonth, setRangeEndMonth] = useState<number>(11);

  const availableYears = useMemo(() => {
    const years = new Set<string>(['2025', '2026', '2027']);
    strikes.forEach((s) => {
      if (s.createdAt) {
        const y = new Date(s.createdAt).getFullYear();
        if (!isNaN(y)) years.add(String(y));
      }
      const match = s.hariTanggal?.match(/\b(20\d{2})\b/);
      if (match) years.add(match[1]);
    });
    monthlyDocuments.forEach((doc) => {
      if (doc.periodeTahun) years.add(String(doc.periodeTahun));
    });
    return Array.from(years).sort().reverse();
  }, [strikes, monthlyDocuments]);

  // Subscribe to Firestore manual entries for selected year
  useEffect(() => {
    const yNum = Number(selectedYear) || 2026;
    setSavedManualEntries({});
    setFormData(createEmptyMonthEntries(yNum));
    setHasUnsavedChanges(false);
    setConfirmClearCloud(false);

    const unsubscribe = subscribeToManualMonthlyWSR(selectedYear, (entries) => {
      const normalized = createEmptyMonthEntries(yNum);
      if (entries) {
        Object.keys(entries).forEach((k) => {
          const idx = Number(k);
          const item = entries[idx];
          if (idx >= 0 && idx < 12 && item) {
            const tot = toNumber(item.totalStrike);
            const dam = Math.min(tot, toNumber(item.strikeWithDamage));
            const confNoDmg =
              item.confirmedNoDamage !== undefined
                ? Math.min(Math.max(0, tot - dam), toNumber(item.confirmedNoDamage))
                : 0;
            const dmgUnknown = Math.max(0, tot - dam - confNoDmg);
            normalized[idx] = {
              monthIndex: idx,
              monthName: MONTH_NAMES[idx].full,
              year: yNum,
              totalStrike: tot,
              strikeWithDamage: dam,
              confirmedNoDamage: confNoDmg,
              damageUnknown: dmgUnknown,
              strikeNoDamage: confNoDmg,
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

  const activeBirdPopulation = useMemo(() => {
    for (const doc of monthlyDocuments) {
      if (doc.birdPopulationData && doc.birdPopulationData.species && doc.birdPopulationData.species.length > 0) {
        return { data: doc.birdPopulationData, doc };
      }
    }
    return null;
  }, [monthlyDocuments]);

  const parseStrikeMonth = (s: WildlifeStrikeReport): { month: number; year: number } | null => {
    if (s.createdAt) {
      const d = new Date(s.createdAt);
      if (!isNaN(d.getTime())) {
        return { month: d.getMonth(), year: d.getFullYear() };
      }
    }
    if (s.hariTanggal) {
      const yMatch = s.hariTanggal.match(/\b(20\d{2})\b/);
      const foundYear = yMatch ? parseInt(yMatch[1], 10) : 2026;
      const mIdx = getNormalizedMonthIndex(s.hariTanggal);
      if (mIdx !== -1) return { month: mIdx, year: foundYear };

      const isoMatch = s.hariTanggal.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (isoMatch) return { month: parseInt(isoMatch[2], 10) - 1, year: parseInt(isoMatch[1], 10) };

      const dmyMatch = s.hariTanggal.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (dmyMatch) return { month: parseInt(dmyMatch[2], 10) - 1, year: parseInt(dmyMatch[3], 10) };
    }
    return null;
  };

  const handleFieldChange = (
    monthIdx: number,
    field: keyof ManualMonthlyWSREntry,
    rawValue: string
  ) => {
    const yNum = Number(selectedYear) || 2026;
    setFormData((prev) => {
      const current = prev[monthIdx] || createEmptyMonthEntries(yNum)[monthIdx];
      const updated: ManualMonthlyWSREntry = { ...current };

      if (field === 'notes') {
        updated.notes = rawValue;
      } else {
        const numVal = Math.max(0, parseInt(rawValue, 10) || 0);
        if (field === 'totalStrike') {
          updated.totalStrike = numVal;
          if (updated.strikeWithDamage > numVal) {
            updated.strikeWithDamage = numVal;
          }
          const maxNoDmg = Math.max(0, updated.totalStrike - updated.strikeWithDamage);
          const conf = Math.min(maxNoDmg, toNumber(updated.confirmedNoDamage));
          updated.confirmedNoDamage = conf;
          updated.strikeNoDamage = conf;
          updated.damageUnknown = Math.max(0, updated.totalStrike - updated.strikeWithDamage - conf);
        } else if (field === 'strikeWithDamage') {
          updated.strikeWithDamage = numVal;
          if (numVal > updated.totalStrike) {
            updated.totalStrike = numVal;
          }
          const maxNoDmg = Math.max(0, updated.totalStrike - updated.strikeWithDamage);
          const conf = Math.min(maxNoDmg, toNumber(updated.confirmedNoDamage));
          updated.confirmedNoDamage = conf;
          updated.strikeNoDamage = conf;
          updated.damageUnknown = Math.max(0, updated.totalStrike - updated.strikeWithDamage - conf);
        } else if (field === 'confirmedNoDamage') {
          const maxNoDmg = Math.max(0, updated.totalStrike - updated.strikeWithDamage);
          const conf = Math.min(maxNoDmg, numVal);
          updated.confirmedNoDamage = conf;
          updated.strikeNoDamage = conf;
          updated.damageUnknown = Math.max(0, updated.totalStrike - updated.strikeWithDamage - conf);
        } else if (field === 'totalOccurrence') {
          updated.totalOccurrence = numVal;
        } else if (field === 'totalPatroli') {
          updated.totalPatroli = numVal;
        } else if (field === 'totalSatwa') {
          updated.totalSatwa = numVal;
        }
      }

      return {
        ...prev,
        [monthIdx]: updated
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleAutofillFromLiveAndDocs = () => {
    const targetYearNum = Number(selectedYear) || 2026;
    const damagingCats = execConfig.strikeRateSettings?.damagingCategories;
    const liveStrikes = new Array(12).fill(0);
    const liveDamage = new Array(12).fill(0);
    const liveConfirmedNoDamage = new Array(12).fill(0);

    strikes.forEach((s) => {
      if (s.isDraft || s.isTestData) return;
      const parsed = parseStrikeMonth(s);
      if (parsed && parsed.year === targetYearNum && parsed.month >= 0 && parsed.month < 12) {
        liveStrikes[parsed.month]++;
        const cat = resolveStrikeDamageCategory(s);
        if (isCategoryConsideredDamaging(cat, damagingCats)) {
          liveDamage[parsed.month]++;
        } else if (cat === 'No Damage') {
          liveConfirmedNoDamage[parsed.month]++;
        }
      }
    });

    const docStrikes = new Array(12).fill(0);
    const docDamage = new Array(12).fill(0);
    const docOcc = new Array(12).fill(0);
    const docPatrol = new Array(12).fill(0);
    const docSatwa = new Array(12).fill(0);

    monthlyDocuments.forEach((doc) => {
      if (doc.monthlyBreakdown && doc.monthlyBreakdown.length > 0) {
        doc.monthlyBreakdown.forEach((mb) => {
          if (mb.tahun === targetYearNum && mb.bulanIndex >= 0 && mb.bulanIndex < 12) {
            docStrikes[mb.bulanIndex] = Math.max(docStrikes[mb.bulanIndex], toNumber(mb.totalStrike));
            docDamage[mb.bulanIndex] = Math.max(docDamage[mb.bulanIndex], toNumber(mb.strikeWithDamage));
            docOcc[mb.bulanIndex] = Math.max(docOcc[mb.bulanIndex], toNumber(mb.totalOccurrence));
            docSatwa[mb.bulanIndex] = Math.max(docSatwa[mb.bulanIndex], toNumber(mb.totalSatwa));
          }
        });
      }
      if (Number(doc.periodeTahun) === targetYearNum) {
        const mIdx = getNormalizedMonthIndex(doc.periodeBulan);
        if (mIdx >= 0 && mIdx < 12) {
          docStrikes[mIdx] = Math.max(docStrikes[mIdx], toNumber(doc.totalStrikeBulanIni));
          docDamage[mIdx] = Math.max(docDamage[mIdx], toNumber(doc.strikeWithDamageBulanIni));
          docOcc[mIdx] = Math.max(docOcc[mIdx], toNumber(doc.totalOccurrenceBulanIni));
          docPatrol[mIdx] = Math.max(docPatrol[mIdx], toNumber(doc.totalPatroliBulanIni));
          docSatwa[mIdx] = Math.max(docSatwa[mIdx], toNumber(doc.totalSatwaBulanIni));
        }
      }
    });

    setFormData((prev) => {
      const next: Record<number, ManualMonthlyWSREntry> = { ...prev };
      MONTH_NAMES.forEach((m, idx) => {
        const totStrike = Math.max(liveStrikes[idx], docStrikes[idx]);
        const totDam = Math.min(totStrike, Math.max(liveDamage[idx], docDamage[idx]));
        const confNoDmg = Math.min(Math.max(0, totStrike - totDam), liveConfirmedNoDamage[idx]);
        const dmgUnknown = Math.max(0, totStrike - totDam - confNoDmg);
        next[idx] = {
          monthIndex: idx,
          monthName: m.full,
          year: targetYearNum,
          totalStrike: totStrike,
          strikeWithDamage: totDam,
          confirmedNoDamage: confNoDmg,
          damageUnknown: dmgUnknown,
          strikeNoDamage: confNoDmg,
          totalOccurrence: docOcc[idx],
          totalPatroli: docPatrol[idx],
          totalSatwa: docSatwa[idx],
          notes: prev[idx]?.notes || (totStrike > 0 ? t('population.syncNoteLive') : '')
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

  const handleResetInputs = () => {
    const yNum = Number(selectedYear) || 2026;
    setFormData(createEmptyMonthEntries(yNum));
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: t('population.msgResetDone', { year: selectedYear })
    });
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleLoadBaseline2025 = () => {
    setFormData(() => {
      const next: Record<number, ManualMonthlyWSREntry> = {};
      MONTH_NAMES.forEach((m, idx) => {
        const base = BASELINE_2025_DATA[idx];
        const isPreBaseline = idx < BASELINE_2025_START_MONTH_INDEX;
        const totS = isPreBaseline ? 0 : base?.strikes || 0;
        const totD = isPreBaseline ? 0 : base?.damage || 0;
        next[idx] = {
          monthIndex: idx,
          monthName: m.full,
          year: 2025,
          totalStrike: totS,
          strikeWithDamage: totD,
          confirmedNoDamage: 0,
          damageUnknown: Math.max(0, totS - totD),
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

  const handleSaveManualData = async () => {
    setIsSaving(true);
    setFeedbackMsg(null);
    try {
      const yNum = Number(selectedYear) || 2026;
      const nowIso = new Date().toISOString();
      const cleaned: Record<number, ManualMonthlyWSREntry> = {};
      const resolvedOfficer = officerName.trim() || t('population.defaultOfficer');

      MONTH_NAMES.forEach((m, idx) => {
        const item = formData[idx];
        const tot = toNumber(item?.totalStrike);
        const dam = Math.min(tot, toNumber(item?.strikeWithDamage));
        const confNoDmg = Math.min(Math.max(0, tot - dam), toNumber(item?.confirmedNoDamage));
        const dmgUnknown = Math.max(0, tot - dam - confNoDmg);
        cleaned[idx] = {
          monthIndex: idx,
          monthName: m.full,
          year: yNum,
          totalStrike: tot,
          strikeWithDamage: dam,
          confirmedNoDamage: confNoDmg,
          damageUnknown: dmgUnknown,
          strikeNoDamage: confNoDmg,
          totalOccurrence: toNumber(item?.totalOccurrence),
          totalPatroli: toNumber(item?.totalPatroli),
          totalSatwa: toNumber(item?.totalSatwa),
          notes: (item?.notes || '').trim(),
          updatedAt: nowIso,
          updatedBy: resolvedOfficer
        };
      });

      await saveManualMonthlyWSRToFirestore(
        selectedYear,
        cleaned,
        resolvedOfficer
      );
      setSavedManualEntries(cleaned);
      setHasUnsavedChanges(false);
      setFeedbackMsg({
        type: 'success',
        text: t('population.msgSavedCloud', { year: selectedYear })
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (error) {
      console.error('Failed saving monthly manual input:', error);
      setFeedbackMsg({
        type: 'error',
        text: t('population.msgSaveError')
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearFromCloud = async () => {
    setIsSaving(true);
    try {
      await clearManualMonthlyWSRFromFirestore(selectedYear);
      const yNum = Number(selectedYear) || 2026;
      setSavedManualEntries({});
      setFormData(createEmptyMonthEntries(yNum));
      setHasUnsavedChanges(false);
      setConfirmClearCloud(false);
      setFeedbackMsg({
        type: 'success',
        text: t('population.msgDeletedCloud', { year: selectedYear })
      });
      setTimeout(() => setFeedbackMsg(null), 4000);
    } catch (error) {
      console.error('Failed deleting monthly manual input:', error);
      setFeedbackMsg({
        type: 'error',
        text: t('population.msgDeleteError')
      });
    } finally {
      setIsSaving(false);
    }
  };

  const hasFormOverride = Object.keys(savedManualEntries).length > 0 || hasUnsavedChanges;

  const execDataset: ExecutiveReportDataset = useMemo(() => {
    const yNum = Number(selectedYear) || 2026;
    return buildExecutiveReportDataset({
      yearNum: yNum,
      strikes,
      monthlyDocuments,
      manualEntries: yNum !== 2025 && hasFormOverride ? formData : undefined,
      manualEntries2025: yNum === 2025 && hasFormOverride ? formData : undefined,
      config: execConfig,
      lang: docLang
    });
  }, [selectedYear, strikes, monthlyDocuments, formData, hasFormOverride, execConfig, docLang]);

  const totals = useMemo(() => {
    const totalStrike = execDataset.summaryCards.totalStrike;
    const totalDamage = execDataset.summaryCards.strikeWithDamage;
    const totalConfirmedNoDamage = execDataset.summaryCards.strikeConfirmedNoDamage;
    const totalDamageUnknown = execDataset.summaryCards.strikeDamageUnknown;
    const confirmedStrikesCount = execDataset.summaryCards.confirmedStrikesCount;
    const totalOccurrence = execDataset.summaryCards.totalOccurrence;
    const totalPatroli = execDataset.summaryCards.totalPatroli;
    const totalSatwa = execDataset.summaryCards.totalPopulasi;
    const filledMonths = execDataset.monthlyRows.filter((r) => r.hasOperationalData).length;
    const peakMonthName = execDataset.summaryCards.peakStrikeMonth.monthName || '-';
    const peakCount = execDataset.summaryCards.peakStrikeMonth.value || 0;
    const damageRate = totalStrike > 0 ? Math.round((totalDamage / totalStrike) * 100) : 0;

    return {
      totalStrike,
      totalDamage,
      totalConfirmedNoDamage,
      totalDamageUnknown,
      confirmedStrikesCount,
      totalNoDamage: totalConfirmedNoDamage,
      totalOccurrence,
      totalPatroli,
      totalSatwa,
      filledMonths,
      peakMonthName,
      peakCount,
      damageRate
    };
  }, [execDataset]);

  const periodAnalytics = useMemo(() => {
    const yNum = Number(selectedYear) || 2026;
    const fallback = resolvePeriodMovementFallback(execConfig, selectedYear);
    let targetRows = execDataset.monthlyRows;
    let periodLabel = execDataset.periodBadgeText;

    if (periodMode === 'month') {
      targetRows = execDataset.monthlyRows.filter((r) => r.monthIndex === selectedMonthIdx);
      periodLabel = `${formatMonthName(selectedMonthIdx, lang, false)} ${selectedYear}`;
    } else if (periodMode === 'range') {
      const startM = Math.min(rangeStartMonth, rangeEndMonth);
      const endM = Math.max(rangeStartMonth, rangeEndMonth);
      targetRows = execDataset.monthlyRows.filter((r) => r.monthIndex >= startM && r.monthIndex <= endM);
      periodLabel = `${formatMonthName(startM, lang, true)}–${formatMonthName(endM, lang, true)} ${selectedYear}`;
    }

    const useFallback = (periodMode === 'ytd' || (periodMode === 'range' && targetRows.length === 12)) ? fallback : null;
    const summary: ExecutivePeriodSummary = buildPeriodSummary(targetRows, {
      periodMovementTotalFallback: useFallback?.totalMovements,
      periodMovementSource: useFallback?.source,
      periodMovementArrivals: useFallback?.arrivals,
      periodMovementDepartures: useFallback?.departures,
      lang
    });

    const hasRunningMonth = targetRows.some((r) => r.isCurrentPartial);
    const evalStatus = evaluateStrikeRateCategory(
      summary.strikeRateRaw,
      execConfig.strikeRateSettings,
      lang
    );

    const startM = periodMode === 'month' ? selectedMonthIdx : periodMode === 'range' ? Math.min(rangeStartMonth, rangeEndMonth) : 0;
    const endM = periodMode === 'month' ? selectedMonthIdx : periodMode === 'range' ? Math.max(rangeStartMonth, rangeEndMonth) : 11;
    const finalReports = filterFinalStrikeReportsForPeriod(strikes, {
      yearNum: yNum,
      monthIndex: periodMode === 'month' ? selectedMonthIdx : undefined,
      startDate: periodMode === 'range' ? `${selectedYear}-${String(startM + 1).padStart(2, '0')}-01` : undefined,
      endDate: periodMode === 'range' ? `${selectedYear}-${String(endM + 1).padStart(2, '0')}-31` : undefined
    });
    const hasManualRows = targetRows.some((r) => r.dataSource === 'manual');
    const reconciliation = reconcileActiveSourceWithFinalReports({
      activeSourceCount: summary.strikes,
      activeSourceType: hasManualRows ? 'manual' : 'live',
      finalWsrCount: finalReports.length,
      periodLabel,
      lang
    });

    return {
      periodLabel,
      summary,
      hasRunningMonth,
      evalStatus,
      reconciliation
    };
  }, [execDataset, execConfig, selectedYear, periodMode, selectedMonthIdx, rangeStartMonth, rangeEndMonth, strikes, lang]);

  const chartData = useMemo(() => {
    return execDataset.monthlyRows.map((row) => ({
      shortMonth: row.isCurrentPartial ? `${formatMonthName(row.monthIndex, lang, true)}*` : formatMonthName(row.monthIndex, lang, true),
      monthName: formatMonthName(row.monthIndex, lang, false),
      season: row.season,
      seasonLabel: t(`population.season${row.monthIndex}`),
      totalStrike: row.totalStrike,
      strikeWithDamage: row.strikeWithDamage,
      strikeConfirmedNoDamage: row.strikeConfirmedNoDamage,
      strikeDamageUnknown: row.strikeDamageUnknown,
      strikeNoDamage: row.strikeConfirmedNoDamage,
      strikeRateDisplay: row.strikeRateDisplay,
      aircraftMovements: row.aircraftMovements,
      totalOccurrence: row.totalOccurrence,
      totalPatroli: row.totalPatroli,
      totalSatwa: row.totalSatwa,
      notes: row.notes
    }));
  }, [execDataset.monthlyRows, lang, t]);

  const chartDataForPrint = useMemo(() => {
    return execDataset.monthlyRows.map((row) => ({
      monthIndex: row.monthIndex,
      shortMonth: row.isCurrentPartial ? `${formatMonthName(row.monthIndex, docLang, true)}*` : formatMonthName(row.monthIndex, docLang, true),
      monthName: formatMonthName(row.monthIndex, docLang, false),
      totalStrike: row.totalStrike,
      strikeWithDamage: row.strikeWithDamage,
      confirmedNoDamage: row.strikeConfirmedNoDamage,
      damageUnknown: row.strikeDamageUnknown,
      strikeNoDamage: row.strikeConfirmedNoDamage,
      totalOccurrence: row.totalOccurrence,
      totalPatroli: row.totalPatroli,
      totalSatwa: row.totalSatwa,
      notes: row.notes
    }));
  }, [execDataset.monthlyRows, docLang]);

  const hasSavedManualData = Object.keys(savedManualEntries).length > 0;

  const metricLabelMap: Record<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi', string> = {
    strikes: t('charts.metricLabelStrikes'),
    occurrences: t('charts.metricLabelOccurrences'),
    patrols: t('charts.metricLabelPatrols'),
    satwa: t('charts.metricLabelSatwa'),
    multi: t('charts.metricLabelMulti')
  };

  const printMetricLabelMap: Record<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi', string> = {
    strikes: td('charts.metricLabelStrikes'),
    occurrences: td('charts.metricLabelOccurrences'),
    patrols: td('charts.metricLabelPatrols'),
    satwa: td('charts.metricLabelSatwa'),
    multi: td('charts.metricLabelMulti')
  };

  const handleExportCorporatePdf = (allowDraftWatermark = false) => {
    try {
      const yNum = Number(selectedYear) || 2026;
      const fileName = exportWildlifeOperationalCorporatePDF({
        selectedYear,
        officerName,
        officerNip: user?.nip,
        metricFocus: barMetric,
        dataset: execDataset,
        strikes,
        monthlyDocuments,
        manualEntries: yNum !== 2025 && hasFormOverride ? formData : undefined,
        config: execConfig,
        includeMultiYearAndSpecies: false,
        allowDraftWatermark,
        lang: docLang
      });
      setFeedbackMsg({
        type: 'success',
        text: allowDraftWatermark
          ? `PDF Draft (watermark) berhasil diunduh: ${fileName}`
          : t('population.pdfGeneratedMsg', { fileName })
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (err) {
      if (err instanceof ExecutivePdfIntegrityError) {
        setFeedbackMsg({
          type: 'error',
          text: `Ekspor PDF Final diblokir: ${err.integrity.errors.map((e) => e.message).join(' | ')}`
        });
      } else {
        setFeedbackMsg({
          type: 'error',
          text: 'Gagal membuat file PDF Eksekutif.'
        });
      }
    }
  };

  const printTimestamp = formatLocaleDate(new Date(), docLang);

  return (
    <div
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden print:overflow-visible print:border-0 print:shadow-none print:rounded-none"
      id="manual-monthly-input-section"
    >
      {/* Official Aviation Print Letterhead (Visible only on Print / Save PDF) */}
      <div className="print-only pb-3 mb-3 border-b-2 border-sky-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-sky-800 uppercase">
              {td('population.printCorpHeader')}
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5 tracking-tight">
              {td('charts.printDocTitle')}
            </h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {td('charts.indicatorLabel')} <strong className="text-slate-900">{printMetricLabelMap[barMetric]}</strong> · {td('charts.periodLabel')}{' '}
              <strong className="text-slate-900">
                {selectedYear === '2025' ? td('charts.period2025') : td('charts.periodFull', { year: selectedYear })}
              </strong>
            </p>
          </div>
          <div className="text-right text-[10px] text-slate-600 font-mono shrink-0 border-l-2 border-amber-500 pl-3">
            <p className="font-bold text-slate-900">{td('charts.statDocCode', { year: selectedYear })}</p>
            <p>{td('population.printRef')}</p>
            <p>{td('population.printPrintedAt', { date: printTimestamp })}</p>
            <p>{td('population.printOfficer', { name: officerName || td('population.defaultOfficer') })}</p>
          </div>
        </div>
      </div>

      {/* Header & Toolbar (Screen Only) */}
      <div className="no-print p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 flex items-center gap-1">
              <Sliders className="w-3 h-3 text-sky-600" />
              {t('charts.badgeTitle')}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              {t('charts.filledMonthsBadge', { count: formatLocaleNumber(totals.filledMonths, lang) })}
            </span>
            {hasUnsavedChanges && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                {t('charts.unsavedBadge')}
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1.5 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-600 shrink-0" />
            <span>{t('charts.heading')}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {t('charts.subheading')}
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="bg-transparent text-slate-800 font-semibold focus:outline-hidden cursor-pointer"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {t('charts.yearOption', { year: y })}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center space-x-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
            title={t('common.docLanguageHint')}
          >
            <span className="text-slate-500 font-medium whitespace-nowrap">{t('population.docLangLabel')}:</span>
            <select
              value={docLang}
              onChange={(e) => setDocLang(e.target.value as AppLanguage)}
              aria-label={t('population.docLangLabel')}
              className="bg-transparent text-slate-800 font-bold focus:outline-hidden cursor-pointer"
            >
              <option value="id">ID</option>
              <option value="en">EN (US)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleAutofillFromLiveAndDocs}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
            title={t('charts.copyLiveTitle')}
          >
            <DownloadCloud className="w-3.5 h-3.5 text-sky-600" />
            <span>{t('charts.copyLiveShort')}</span>
          </button>

          {selectedYear === '2025' && (
            <button
              type="button"
              onClick={handleLoadBaseline2025}
              className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
              title={t('charts.loadBaselineTitle')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
              <span>{t('charts.loadBaselineBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetInputs}
            className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
            title={t('charts.resetTitle')}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('charts.resetShort')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBarChart((prev) => !prev)}
            className={`px-2.5 py-1.5 border rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              showBarChart
                ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title={showBarChart ? t('population.hideChartBtn') : t('population.showChartBtn')}
          >
            {showBarChart ? <EyeOff className="w-3.5 h-3.5" /> : <BarChart3 className="w-3.5 h-3.5 text-sky-600" />}
            <span>{showBarChart ? t('population.hideChartBtn') : t('population.showChartBtn')}</span>
          </button>

          {onOpenFullPopulationDashboard && (
            <button
              type="button"
              onClick={onOpenFullPopulationDashboard}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
              title={t('charts.fullViewTitle')}
            >
              <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
              <span>{t('charts.fullViewBtn')}</span>
            </button>
          )}

          {onOpenUploadMonthly && (
            <button
              type="button"
              onClick={onOpenUploadMonthly}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
              title={t('charts.uploadReportTitle')}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('charts.uploadReportBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void printChartSection('manual-monthly-input-section');
            }}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
            title={t('charts.printChartTitle')}
          >
            <Printer className="w-3.5 h-3.5 text-amber-300" />
            <span>{t('charts.printChartBtn')}</span>
          </button>

          <button
            type="button"
            disabled={!execDataset.integrity.passed}
            onClick={() => handleExportCorporatePdf(false)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition flex items-center gap-1.5 ${
              execDataset.integrity.passed
                ? 'bg-rose-700 hover:bg-rose-800 text-white cursor-pointer'
                : 'bg-slate-300 text-slate-500 cursor-not-allowed'
            }`}
            title={execDataset.integrity.passed ? t('charts.downloadPdfTitle') : 'Diblokir: Cek integritas data belum lulus'}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('charts.downloadPdfBtn')}</span>
          </button>

          {!execDataset.integrity.passed && isAdmin && (
            <button
              type="button"
              onClick={() => handleExportCorporatePdf(true)}
              className="px-2.5 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Draft PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveManualData}
            disabled={isSaving}
            className="px-3.5 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? t('population.savingBtn') : t('population.saveManualBtn')}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMsg && (
        <div
          className={`no-print mx-5 mt-4 p-3 rounded-xl border text-xs flex items-center justify-between ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-medium">{feedbackMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="underline font-semibold ml-3 cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="print-avoid-break grid grid-cols-2 lg:grid-cols-4 gap-3 p-5 print:p-0 print:py-2.5 bg-slate-50/60 print:bg-transparent border-b border-slate-100 print:border-slate-200">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            {t('charts.kpiWsr', { year: selectedYear })}
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-rose-600 font-mono">
              {formatLocaleNumber(totals.totalStrike, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('dashboard.cardIncidentsUnit')}</span>
          </div>
          <span className="text-[10px] text-slate-600 mt-1 block">
            {fmtInt(totals.totalConfirmedNoDamage, lang)} No Damage · {fmtInt(totals.totalDamageUnknown, lang)} Damage Unknown
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            {t('charts.kpiDamage')}
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-amber-600 font-mono">
              {formatLocaleNumber(totals.totalDamage, lang)}
            </span>
            <span className="text-xs text-slate-500 font-semibold">
              ({execDataset.summaryCards.damagePercentageDisplay})
            </span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {execDataset.summaryCards.confirmationCoverageText} · Peak: {totals.peakMonthName} ({totals.peakCount})
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            {t('population.kpiOccTitle')}
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-sky-700 font-mono">
              {formatLocaleNumber(totals.totalOccurrence, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('dashboard.cardEventsUnit')}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {t('charts.kpiPatrolSub', { count: formatLocaleNumber(totals.totalPatroli, lang) })}
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            {t('population.kpiBirdTitle')}
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-emerald-700 font-mono">
              {formatLocaleNumber(totals.totalSatwa, lang)}
            </span>
            <span className="text-xs text-slate-500">{t('population.kpiBirdUnit')}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-600" />
            {t('charts.kpiSyncedYear', { year: selectedYear })}
          </span>
        </div>
      </div>

      {/* Strike Rate & Strike Damage Rate Analytics Panel */}
      <div className="no-print p-5 bg-white border-b border-slate-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900">
                {lang === 'en' ? 'Strike Rate & Damage Rate Indicator' : 'Indikator Strike Rate & Strike Damage Rate'}
              </h4>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                {periodAnalytics.periodLabel}
              </span>
              {periodAnalytics.hasRunningMonth && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  bulan berjalan
                </span>
              )}
              {periodAnalytics.summary.withoutMonthlyBreakdown && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                  {PERIOD_NO_MONTHLY_BREAKDOWN_LABEL}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {lang === 'en' ? STRIKE_RATE_CAVEAT_EN : STRIKE_RATE_CAVEAT_ID}
            </p>
          </div>

          {/* Period Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'ytd', label: lang === 'en' ? 'YTD' : 'Kumulatif Tahun' },
                  { id: 'month', label: lang === 'en' ? 'Month' : 'Bulan Tertentu' },
                  { id: 'range', label: lang === 'en' ? 'Range' : 'Rentang Bebas' }
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPeriodMode(m.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                    periodMode === m.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {periodMode === 'month' && (
              <select
                value={selectedMonthIdx}
                onChange={(e) => setSelectedMonthIdx(Number(e.target.value))}
                className="px-2 py-1 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-slate-800"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m.key} value={idx}>
                    {formatMonthName(idx, lang, false)}
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'range' && (
              <div className="flex items-center gap-1">
                <select
                  value={rangeStartMonth}
                  onChange={(e) => setRangeStartMonth(Number(e.target.value))}
                  className="px-2 py-1 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-slate-800"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m.key} value={idx}>
                      {formatMonthName(idx, lang, true)}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400">–</span>
                <select
                  value={rangeEndMonth}
                  onChange={(e) => setRangeEndMonth(Number(e.target.value))}
                  className="px-2 py-1 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-slate-800"
                >
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m.key} value={idx}>
                      {formatMonthName(idx, lang, true)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Reconciliation Notice */}
        {!periodAnalytics.reconciliation.matches && periodAnalytics.reconciliation.warningMessage && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{periodAnalytics.reconciliation.warningMessage}</span>
          </div>
        )}

        {/* 3 Strike Rate Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide">Strike Rate</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200/80 text-slate-700">
                {periodAnalytics.evalStatus.label}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-xl font-bold font-mono text-slate-900">
                {periodAnalytics.summary.strikeRateDisplay}
              </span>
              <span className="text-[10px] text-slate-500">/ 10.000 pergerakan</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              {fmtInt(periodAnalytics.summary.strikes, lang)} strike / {periodAnalytics.summary.movements > 0 ? fmtInt(periodAnalytics.summary.movements, lang) : '0'} pergerakan
            </p>
            <p className="text-[10px] text-slate-600 mt-1 border-t border-slate-200 pt-1">
              Target internal: ≤ {fmtDec(execConfig.strikeRateSettings?.proposedInternalTarget ?? 1, 2, lang)} ({execConfig.strikeRateSettings?.proposedInternalTargetStatus || PROPOSED_TARGET_STATUS_DEFAULT})
            </p>
            {execConfig.strikeRateSettings?.showCanadaBenchmark !== false && (
              <p className="text-[10px] text-slate-500 mt-0.5">
                Ref: {fmtDec(execConfig.strikeRateSettings?.canadaBenchmarkAvg2010_2014 ?? 2.6, 1, lang)} &amp; {fmtDec(execConfig.strikeRateSettings?.canadaBenchmarkRef ?? 3, 0, lang)} · {lang === 'en' ? CANADA_BENCHMARK_DISCLAIMER_EN : CANADA_BENCHMARK_DISCLAIMER_ID}
              </p>
            )}
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block">
              Strike Damage Rate
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-lg font-bold font-mono text-rose-700">
                {periodAnalytics.summary.strikeDamageRateDisplay}
              </span>
              <span className="text-[10px] text-slate-500">/ 10.000</span>
            </div>
            <p className="text-[10px] text-slate-600 mt-1">
              {fmtInt(periodAnalytics.summary.damage, lang)} damaging · {periodAnalytics.summary.confirmationCoverageText}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {fmtInt(periodAnalytics.summary.confirmedNoDamage, lang)} No Damage · {fmtInt(periodAnalytics.summary.damageUnknown, lang)} Unknown
            </p>
          </div>

          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70">
            <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide block">
              Damage Percentage
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-lg font-bold font-mono text-amber-700">
                {periodAnalytics.summary.damagePercentageDisplay}
              </span>
            </div>
            <p className="text-[10px] text-slate-600 mt-1">
              {periodAnalytics.summary.confirmationCoverageText}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Sumber pergerakan: {periodAnalytics.summary.movementSource}
            </p>
          </div>
        </div>
      </div>

      {/* Grafik Batang Rekapitulasi Bulanan (Screen Interactive) */}
      {showBarChart && (
        <div className="no-print p-5 border-b border-slate-100 bg-white space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-600" />
                <span>{t('charts.chartHeading', { year: selectedYear, metric: metricLabelMap[barMetric] })}</span>
                {hasSavedManualData && (
                  <span className="no-print text-[11px] font-medium text-emerald-700">
                    {t('charts.savedActiveTag')}
                  </span>
                )}
              </h4>
              <p className="no-print text-[11px] text-slate-500 mt-0.5">
                {selectedYear === '2025'
                  ? t('charts.chartDesc2025')
                  : t('charts.chartDescYear', { year: selectedYear })}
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
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBarMetric(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                    barMetric === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-80 w-full pb-2 print-chart-screen-only rounded-xl">
            <ResponsiveContainer width="100%" height="100%" minWidth={300}>
              <BarChart data={chartData} margin={{ top: 24, right: 16, left: -10, bottom: 18 }}>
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
                    const item = payload[0].payload;
                    return (
                      <div className="bg-slate-900 text-white p-3 rounded-xl shadow-lg border border-slate-700 text-xs space-y-1 max-w-xs">
                        <p className="font-bold text-amber-300">
                          {item.monthName} {selectedYear}
                        </p>
                        <p className="text-[10px] text-slate-300">{item.seasonLabel}</p>
                        <div className="pt-1 border-t border-slate-700 space-y-0.5 font-mono">
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">{t('population.tooltipTotalStrike')}</span>
                            <span className="font-bold text-rose-300">{formatLocaleNumber(item.totalStrike, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">{t('population.tooltipWithDamage')}</span>
                            <span className="font-bold text-rose-400">{formatLocaleNumber(item.strikeWithDamage, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">No Damage (Terkonfirmasi):</span>
                            <span className="font-bold text-emerald-300">{formatLocaleNumber(item.strikeConfirmedNoDamage, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Damage Unknown:</span>
                            <span className="font-bold text-slate-300">{formatLocaleNumber(item.strikeDamageUnknown, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Strike Rate (/10rb):</span>
                            <span className="font-bold text-amber-300">{item.strikeRateDisplay}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">{t('population.tooltipOcc')}</span>
                            <span className="font-bold text-sky-300">{formatLocaleNumber(item.totalOccurrence, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">{t('population.tooltipPatrol')}</span>
                            <span className="font-bold text-indigo-300">{formatLocaleNumber(item.totalPatroli, lang)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">{t('population.tooltipPop')}</span>
                            <span className="font-bold text-emerald-300">
                              {t('common.countIndividuals', { count: item.totalSatwa })}
                            </span>
                          </div>
                        </div>
                        {item.notes && (
                          <p className="text-[10px] text-slate-300 pt-1 border-t border-slate-700 italic">
                            {t('charts.notesPrefix', { notes: item.notes })}
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px', bottom: 0, fontWeight: 600 }} />

                {barMetric === 'strikes' && (
                  <>
                    <Bar
                      dataKey="strikeWithDamage"
                      name={t('population.seriesStrikeDamage')}
                      stackId="strike"
                      fill="#e11d48"
                      radius={[0, 0, 0, 0]}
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
                      stackId="strike"
                      fill="#10b981"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="strikeDamageUnknown"
                      name="Damage Unknown"
                      stackId="strike"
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

                {barMetric === 'occurrences' && (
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

                {barMetric === 'patrols' && (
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

                {barMetric === 'satwa' && (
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

                {barMetric === 'multi' && (
                  <>
                    <Bar
                      dataKey="totalStrike"
                      name={t('population.seriesTotalStrike')}
                      fill="#e11d48"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="totalStrike"
                        position="top"
                        fill="#9f1239"
                        fontSize={9}
                        fontWeight={700}
                        formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="totalOccurrence"
                      name={t('population.seriesOcc')}
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="totalOccurrence"
                        position="top"
                        fill="#92400e"
                        fontSize={9}
                        fontWeight={700}
                        formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="totalPatroli"
                      name={t('population.seriesPatrol')}
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="totalPatroli"
                        position="top"
                        fill="#075985"
                        fontSize={9}
                        fontWeight={700}
                        formatter={(v: unknown) => (Number(v) > 0 ? formatLocaleNumber(Number(v), lang) : '')}
                      />
                    </Bar>
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Grafik Batang SVG Statis Khusus Cetak (Chrome Desktop & Android) */}
      <div className="print-chart-static-only print-avoid-break py-2">
        <PrintStaticBarChart
          title={td('charts.chartHeading', { year: selectedYear, metric: printMetricLabelMap[barMetric] })}
          yearLabel={selectedYear}
          metric={barMetric}
          lang={docLang}
          rows={chartDataForPrint}
        />
      </div>

      {/* Print-Only Clean Summary Table (No Input Artifacts, Single Partial Note) */}
      <div className="print-only print-table-wrapper pt-2 space-y-1.5">
        <table className="w-full text-left text-[9px] border-collapse border border-slate-400">
          <thead>
            <tr className="bg-slate-200 text-slate-900 font-bold border-b border-slate-400">
              <th className="py-1 px-1.5 border border-slate-300">{td('population.colMonthYear', { year: selectedYear })}</th>
              <th className="py-1 px-1.5 text-center border border-slate-300">Status</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">{td('population.cardTotalStrike')}</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">Damaging</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">No Damage</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">Unknown</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">Pergerakan</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">Strike Rate</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">{td('population.colOcc')}</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">{td('population.colPatrol')}</th>
              <th className="py-1 px-1.5 text-right border border-slate-300">{td('population.colSatwa')}</th>
              <th className="py-1 px-1.5 border border-slate-300">{td('population.colNotes')}</th>
            </tr>
          </thead>
          <tbody>
            {execDataset.monthlyRows.map((r) => {
              const showDash = r.status === 'BELUM_DIMULAI' || (r.isCurrentPartial && !r.hasOperationalData);
              const cellFmt = (v: number) => (showDash ? '-' : fmtInt(v, docLang));
              return (
                <tr key={`stat-print-${r.monthIndex}`} className={`border-b border-slate-300 ${r.isCurrentPartial ? 'bg-amber-50 font-semibold' : ''}`}>
                  <td className="py-1 px-1.5 font-bold border border-slate-300 whitespace-nowrap">
                    {formatMonthName(r.monthIndex, docLang, false)}
                  </td>
                  <td className="py-1 px-1.5 text-center border border-slate-300 text-[8.5px]">
                    {r.statusBadgeLabel}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums font-bold">
                    {cellFmt(r.totalStrike)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums text-rose-700 font-bold">
                    {cellFmt(r.strikeWithDamage)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums text-emerald-700">
                    {cellFmt(r.strikeConfirmedNoDamage)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums text-slate-600">
                    {cellFmt(r.strikeDamageUnknown)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums">
                    {r.aircraftMovements > 0 ? fmtInt(r.aircraftMovements, docLang) : '—'}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums font-semibold">
                    {r.strikeRateDisplay}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums">
                    {cellFmt(r.totalOccurrence)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums">
                    {cellFmt(r.totalPatroli)}
                  </td>
                  <td className="py-1 px-1.5 text-right border border-slate-300 font-mono tabular-nums">
                    {cellFmt(r.totalSatwa)}
                  </td>
                  <td className="py-1 px-1.5 border border-slate-300 text-slate-700">
                    {r.notes}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-slate-200 text-slate-900 font-bold">
              <td className="py-1 px-1.5 border border-slate-400">SUBTOTAL JAN-NOV</td>
              <td className="py-1 px-1.5 text-center border border-slate-400 text-[8.5px]">Final</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.strikes, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.damage, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.confirmedNoDamage, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.damageUnknown, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{execDataset.subtotalJanNov.movements > 0 ? fmtInt(execDataset.subtotalJanNov.movements, docLang) : '—'}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{execDataset.subtotalJanNov.strikeRateDisplay}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.occurrences, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.patrols, docLang)}</td>
              <td className="py-1 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.subtotalJanNov.birds, docLang)}</td>
              <td className="py-1 px-1.5 border border-slate-400">
                {execDataset.subtotalJanNov.strikeDamageRateDisplay}
              </td>
            </tr>
            <tr className="bg-slate-800 text-white font-bold">
              <td className="py-1.5 px-1.5 border border-slate-400">{execDataset.periodBadgeText}</td>
              <td className="py-1.5 px-1.5 text-center border border-slate-400 text-[8.5px]">{execDataset.isYearFinal ? 'Final' : 'YTD'}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.strikes, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.damage, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.confirmedNoDamage, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.damageUnknown, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{execDataset.totalYtd.movements > 0 ? fmtInt(execDataset.totalYtd.movements, docLang) : '—'}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{execDataset.totalYtd.strikeRateDisplay}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.occurrences, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.patrols, docLang)}</td>
              <td className="py-1.5 px-1.5 text-right font-mono tabular-nums border border-slate-400">{fmtInt(execDataset.totalYtd.birds, docLang)}</td>
              <td className="py-1.5 px-1.5 border border-slate-400">
                {execDataset.totalYtd.confirmationCoverageText}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="text-[8.5px] italic text-slate-600">{execDataset.populationFootnote}</p>
        <p className="text-[8.5px] text-slate-500">{docLang === 'en' ? STRIKE_RATE_CAVEAT_EN : STRIKE_RATE_CAVEAT_ID}</p>
      </div>

      {/* Inline Manual Input Table (Screen Only) */}
      <div className="no-print p-5 space-y-4">
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              {t('charts.inlineInfo')} <strong>{t('population.saveManualBtn')}</strong>.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium">{t('charts.officerInputLabel')}</span>
            <input
              type="text"
              value={officerName}
              onChange={(e) => setOfficerName(e.target.value)}
              placeholder={t('charts.officerPlaceholder')}
              className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs bg-white text-slate-800 font-medium w-44 focus:border-sky-500 focus:outline-hidden"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs border-collapse min-w-[960px] print:min-w-0">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                <th className="py-2.5 px-3">{t('population.colMonthYear', { year: selectedYear })}</th>
                <th className="py-2.5 px-2 text-center w-24">{t('population.cardTotalStrike')}</th>
                <th className="py-2.5 px-2 text-center w-24">{t('population.colWithDamage')}</th>
                <th className="py-2.5 px-2 text-center w-24">No Damage</th>
                <th className="py-2.5 px-2 text-center w-20">Unknown</th>
                <th className="py-2.5 px-2 text-center w-24">Strike Rate</th>
                <th className="py-2.5 px-2 text-center w-24">{t('population.colOcc')}</th>
                <th className="py-2.5 px-2 text-center w-24">{t('population.colPatrol')}</th>
                <th className="py-2.5 px-2 text-center w-28">{t('population.colSatwa')}</th>
                <th className="py-2.5 px-3">{t('population.colNotes')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {MONTH_NAMES.map((m, idx) => {
                const row = formData[idx] || createEmptyMonthEntries(Number(selectedYear) || 2026)[idx];
                const execRow = execDataset.monthlyRows[idx];
                const dam = Math.min(toNumber(row.totalStrike), toNumber(row.strikeWithDamage));
                const maxNoDmg = Math.max(0, toNumber(row.totalStrike) - dam);
                const confNoDmg = Math.min(maxNoDmg, toNumber(row.confirmedNoDamage));
                const unknownDmg = Math.max(0, toNumber(row.totalStrike) - dam - confNoDmg);
                return (
                  <tr key={m.key} className="hover:bg-sky-50/30 transition">
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            m.season === 'migrasi'
                              ? 'bg-rose-500'
                              : m.season === 'pancaroba'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          title={t(`population.season${idx}`)}
                        />
                        <span className="font-bold text-slate-900">{formatMonthName(idx, lang, false)}</span>
                      </div>
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={row.totalStrike === 0 ? '' : row.totalStrike}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'totalStrike', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-amber-500 focus:ring-1 focus:ring-amber-300 focus:outline-hidden print:border-0 print:bg-transparent print:p-0"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={row.totalStrike || 999}
                        value={row.strikeWithDamage === 0 ? '' : row.strikeWithDamage}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'strikeWithDamage', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-bold text-rose-700 bg-white border border-rose-200 rounded-lg focus:border-rose-500 focus:ring-1 focus:ring-rose-200 focus:outline-hidden print:border-0 print:bg-transparent print:p-0"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={maxNoDmg}
                        value={(row.confirmedNoDamage || 0) === 0 ? '' : row.confirmedNoDamage}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'confirmedNoDamage', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-bold text-emerald-700 bg-white border border-emerald-200 rounded-lg focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 focus:outline-hidden"
                      />
                    </td>

                    <td className="py-1.5 px-2 text-center font-mono font-semibold text-slate-600">
                      {formatLocaleNumber(unknownDmg, lang)}
                    </td>

                    <td className="py-1.5 px-2 text-center font-mono font-semibold text-slate-800">
                      {execRow?.strikeRateDisplay || '—'}
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={(row.totalOccurrence || 0) === 0 ? '' : row.totalOccurrence}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'totalOccurrence', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-semibold text-sky-800 bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:ring-1 focus:ring-sky-200 focus:outline-hidden print:border-0 print:bg-transparent print:p-0"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={9999}
                        value={(row.totalPatroli || 0) === 0 ? '' : row.totalPatroli}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'totalPatroli', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-semibold text-indigo-800 bg-white border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-1 focus:ring-indigo-200 focus:outline-hidden print:border-0 print:bg-transparent print:p-0"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="number"
                        min={0}
                        max={999999}
                        value={(row.totalSatwa || 0) === 0 ? '' : row.totalSatwa}
                        placeholder="0"
                        onChange={(e) => handleFieldChange(idx, 'totalSatwa', e.target.value)}
                        className="w-full px-2 py-1 text-center font-mono font-semibold text-emerald-800 bg-white border border-slate-300 rounded-lg focus:border-emerald-500 focus:ring-1 focus:ring-emerald-200 focus:outline-hidden print:border-0 print:bg-transparent print:p-0"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.notes || ''}
                        placeholder={t('charts.notesShortPlaceholder')}
                        onChange={(e) => handleFieldChange(idx, 'notes', e.target.value)}
                        className="w-full px-2.5 py-1 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden print:border-0 print:bg-transparent print:p-0 print:placeholder:text-transparent"
                      />
                    </td>
                  </tr>
                );
              })}

              {/* Summary Footer Row */}
              <tr className="bg-slate-900 text-white font-bold">
                <td className="py-2.5 px-3">{t('charts.totalYearRow', { year: selectedYear })}</td>
                <td className="py-2.5 px-2 text-center font-mono text-rose-300">{formatLocaleNumber(totals.totalStrike, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-amber-300">{formatLocaleNumber(totals.totalDamage, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-emerald-300">{formatLocaleNumber(totals.totalConfirmedNoDamage, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-slate-300">{formatLocaleNumber(totals.totalDamageUnknown, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-amber-300">{execDataset.totalYtd.strikeRateDisplay}</td>
                <td className="py-2.5 px-2 text-center font-mono text-sky-300">{formatLocaleNumber(totals.totalOccurrence, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-indigo-300">{formatLocaleNumber(totals.totalPatroli, lang)}</td>
                <td className="py-2.5 px-2 text-center font-mono text-emerald-300">
                  {formatLocaleNumber(totals.totalSatwa, lang)}
                </td>
                <td className="py-2.5 px-3 text-[11px] font-normal text-slate-300">
                  {t('charts.filledMonthsSummary', { count: formatLocaleNumber(totals.filledMonths, lang) })}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footer Actions Bar */}
        <div className="no-print flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {hasSavedManualData && !confirmClearCloud && (
              <button
                type="button"
                onClick={() => setConfirmClearCloud(true)}
                className="px-3 py-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 border border-rose-200 rounded-xl font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('charts.deleteCloudYear', { year: selectedYear })}</span>
              </button>
            )}
            {confirmClearCloud && (
              <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                <span className="text-rose-800 font-semibold">{t('charts.confirmDeleteCloud', { year: selectedYear })}</span>
                <button
                  type="button"
                  onClick={handleClearFromCloud}
                  disabled={isSaving}
                  className="px-2.5 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md font-bold cursor-pointer"
                >
                  {t('charts.confirmDeleteBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearCloud(false)}
                  className="px-2 py-0.5 bg-white text-slate-700 border border-slate-300 rounded-md font-medium cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveManualData}
            disabled={isSaving}
            className="w-full sm:w-auto px-5 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold shadow-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? t('charts.savingCloudBtn') : t('population.saveYearManualBtn', { year: selectedYear })}</span>
          </button>
        </div>

        {/* Official Print Footer Strip */}
        <div className="print-only pt-3 mt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600">
          <span>{td('population.printFooterLeft')}</span>
          <span>{td('charts.printFooterDoc', { year: selectedYear, date: printTimestamp })}</span>
        </div>

        {/* Bird Population Matrix Table from Sheet 1.7.2 (Preserved without Bar Charts) */}
        {activeBirdPopulation && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-emerald-950 flex items-center gap-2">
                    <span>{t('charts.birdMatrixTitle')}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {t('charts.birdMatrixCount', { count: formatLocaleNumber(activeBirdPopulation.data.species.length, lang) })}
                    </span>
                  </h4>
                  <p className="text-[11px] text-emerald-800">
                    {t('charts.birdMatrixSource', { file: activeBirdPopulation.doc.fileName })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowBirdPopulationTable((prev) => !prev)}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 transition cursor-pointer shadow-2xs flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showBirdPopulationTable ? t('charts.hideBirdMatrix') : t('charts.showBirdMatrix')}</span>
              </button>
            </div>

            {showBirdPopulationTable && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3 sticky left-0 bg-slate-100 z-10">{t('charts.birdSpeciesName')}</th>
                      {activeBirdPopulation.data.periods.map((p) => (
                        <th key={p.key} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          {p.bulan} {p.tahun}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-center bg-slate-200/80 font-bold">{t('charts.birdTotalEkor')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {activeBirdPopulation.data.species.map((sp) => (
                      <tr key={sp.namaSpesies} className="hover:bg-slate-50/80 transition">
                        <td className="py-2 px-3 font-semibold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap border-r border-slate-100">
                          {formatSpeciesDisplay(
                            { common_name_id: sp.namaSpesies, latin_name: sp.namaLatin },
                            lang,
                            speciesOverrides
                          )}
                          {sp.namaLatin && (
                            <span className="text-[10px] text-slate-500 italic block font-normal">
                              {sp.namaLatin}
                            </span>
                          )}
                        </td>
                        {activeBirdPopulation.data.periods.map((p) => {
                          const cnt = sp.countsByPeriod[p.key] || 0;
                          return (
                            <td key={p.key} className="py-2 px-2.5 text-center font-mono">
                              <span className={cnt > 0 ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                                {cnt > 0 ? formatLocaleNumber(cnt, lang) : '0'}
                              </span>
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-center font-mono font-bold text-slate-900 bg-slate-50/80">
                          {formatLocaleNumber(sp.totalSemuaPeriode, lang)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-emerald-50/60 font-bold border-t-2 border-emerald-200">
                      <td className="py-2.5 px-3 text-emerald-950 sticky left-0 bg-emerald-50/90 z-10">
                        {t('charts.birdGrandTotal')}
                      </td>
                      {activeBirdPopulation.data.periods.map((p) => (
                        <td key={p.key} className="py-2.5 px-2.5 text-center font-mono text-emerald-900">
                          {formatLocaleNumber(activeBirdPopulation.data.totalByPeriod[p.key] || 0, lang)}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-center font-mono text-emerald-950 text-sm">
                        {formatLocaleNumber(activeBirdPopulation.data.grandTotal, lang)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Seasonal Guidance Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600"></span>
                <span className="text-xs font-bold text-rose-900 flex items-center gap-1">
                  <CloudRain className="w-3.5 h-3.5" />
                  {t('charts.seasonMigrasiTitle')}
                </span>
              </div>
              <p className="text-[11px] text-rose-800 mt-1 leading-relaxed">
                {t('charts.seasonMigrasiDesc')}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span>
                <span className="text-xs font-bold text-amber-900">{t('charts.seasonPancarobaTitle')}</span>
              </div>
              <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                {t('charts.seasonPancarobaDesc')}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                  <Bird className="w-3.5 h-3.5" />
                  {t('charts.seasonKemarauTitle')}
                </span>
              </div>
              <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">
                {t('charts.seasonKemarauDesc')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
