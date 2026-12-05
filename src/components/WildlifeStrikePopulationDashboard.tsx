import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bird,
  Calendar,
  CheckCircle2,
  Download,
  DownloadCloud,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Info,
  Layers,
  Plane,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  Table,
  Trash2,
  TrendingUp,
  Upload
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
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  MonthlyReportDocument,
  ManualMonthlyWSREntry
} from '../types';
import {
  compileMultiYearWildlifeMetrics,
  exportWildlifeAnalyticsToExcel,
  MultiYearAnalyticsResult
} from '../utils/wildlifeAnalyticsCalculator';
import { getNormalizedMonthIndex } from '../utils/dateUtils';
import { toNumber } from '../utils/monthlyExcelParser';
import { exportWildlifeOperationalCorporatePDF } from '../utils/corporatePdfReport';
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
  clearManualMonthlyWSRFromFirestore
} from '../services/firestoreService';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX
} from '../data/wildlifePopulationAnalyticsData';
import { useAuth } from '../context/AuthContext';

interface WildlifeStrikePopulationDashboardProps {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  onNavigateToForm?: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle') => void;
  onOpenUploadMonthly?: () => void;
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
  monthlyDocuments = [],
  onOpenUploadMonthly
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const canModifyManualCloud = isAdmin || isSupervisor;
  const [activeTab, setActiveTab] = useState<'manual' | 'species' | 'summary'>('manual');
  const [selectedYear, setSelectedYear] = useState<'2025' | '2026' | '2027'>('2026');
  const [selectedSpeciesRisk, setSelectedSpeciesRisk] = useState<string>('all');

  const [savedManualEntries, setSavedManualEntries] = useState<Record<number, ManualMonthlyWSREntry>>({});
  const [formData, setFormData] = useState<Record<number, ManualMonthlyWSREntry>>(() =>
    createEmptyManualMap(2026)
  );
  const [officerName, setOfficerName] = useState<string>(user?.fullName || 'Petugas Unit WHU');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [showManualBarChart, setShowManualBarChart] = useState<boolean>(true);
  const [manualBarMetric, setManualBarMetric] = useState<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi'>('strikes');
  const [summaryBarMetric, setSummaryBarMetric] = useState<'strikes' | 'occurrences' | 'birds'>('strikes');

  const analytics: MultiYearAnalyticsResult = useMemo(() => {
    return compileMultiYearWildlifeMetrics(strikes, occurrences, patrols, monthlyDocuments);
  }, [strikes, occurrences, patrols, monthlyDocuments]);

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
            normalized[idx] = {
              monthIndex: idx,
              monthName: MONTHS_INFO[idx].name,
              year: yNum,
              totalStrike: tot,
              strikeWithDamage: dam,
              strikeNoDamage: Math.max(0, tot - dam),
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
    if (selectedSpeciesRisk === 'all') return analytics.speciesStats;
    return analytics.speciesStats.filter((sp) => sp.kategoriRisiko === selectedSpeciesRisk);
  }, [analytics.speciesStats, selectedSpeciesRisk]);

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
          next.strikeNoDamage = Math.max(0, next.totalStrike - next.strikeWithDamage);
        } else if (field === 'strikeWithDamage') {
          next.strikeWithDamage = numVal;
          if (numVal > next.totalStrike) {
            next.totalStrike = numVal;
          }
          next.strikeNoDamage = Math.max(0, next.totalStrike - next.strikeWithDamage);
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
    const strikeArr = new Array(12).fill(0);
    const damageArr = new Array(12).fill(0);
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
      const p = parseMonthYear(s.hariTanggal, s.createdAt);
      if (p && p.year === targetYearNum && p.month >= 0 && p.month < 12) {
        strikeArr[p.month]++;
        if (s.indikasiKerusakan === 'Ada') damageArr[p.month]++;
      }
    });

    occurrences.forEach((o) => {
      const p = parseMonthYear(o.hariTanggal, o.createdAt);
      if (p && p.year === targetYearNum && p.month >= 0 && p.month < 12) {
        occArr[p.month]++;
      }
    });

    patrols.forEach((pItem) => {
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
        next[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: targetYearNum,
          totalStrike: totS,
          strikeWithDamage: totD,
          strikeNoDamage: Math.max(0, totS - totD),
          totalOccurrence: occArr[m.index],
          totalPatroli: patrolArr[m.index],
          totalSatwa: satwaArr[m.index],
          notes: prev[m.index]?.notes || (totS > 0 || patrolArr[m.index] > 0 ? 'Sinkron dari laporan operasional' : '')
        };
      });
      return next;
    });

    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: `Data operasional tahun ${selectedYear} berhasil disalin ke tabel input manual. Tekan "Simpan Data Manual" untuk menyimpan.`
    });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const handleReset = () => {
    setFormData(createEmptyManualMap(Number(selectedYear) || 2026));
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: `Kolom input tahun ${selectedYear} telah dikosongkan ke 0.`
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
        next[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: 2025,
          totalStrike: totS,
          strikeWithDamage: totD,
          strikeNoDamage: Math.max(0, totS - totD),
          totalOccurrence: isPreBaseline ? 0 : base?.occurrences || 0,
          totalPatroli: isPreBaseline ? 0 : 88 + (m.index % 4) * 2,
          totalSatwa: isPreBaseline ? 0 : base?.birds || 0,
          notes: isPreBaseline
            ? 'Pra-baseline (pencatatan dimulai Juli 2025)'
            : 'Baseline historis 2025 (Jul–Des 2025)'
        };
      });
      return next;
    });
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: 'Baseline tahun 2025 (Populasi, Strike & Occurrence mulai Juli 2025) berhasil dimuat. Tekan "Simpan Data Manual" untuk menyimpan.'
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
        cleaned[m.index] = {
          monthIndex: m.index,
          monthName: m.name,
          year: yNum,
          totalStrike: tot,
          strikeWithDamage: dam,
          strikeNoDamage: Math.max(0, tot - dam),
          totalOccurrence: toNumber(item?.totalOccurrence),
          totalPatroli: toNumber(item?.totalPatroli),
          totalSatwa: toNumber(item?.totalSatwa),
          notes: (item?.notes || '').trim(),
          updatedAt: nowIso,
          updatedBy: officerName.trim() || 'Petugas Unit WHU'
        };
      });

      await saveManualMonthlyWSRToFirestore(
        selectedYear,
        cleaned,
        officerName.trim() || 'Petugas Unit WHU'
      );
      setSavedManualEntries(cleaned);
      setHasUnsavedChanges(false);
      setFeedbackMsg({
        type: 'success',
        text: `Data input manual tahun ${selectedYear} berhasil disimpan ke cloud database.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (error) {
      console.error('Error saving manual data:', error);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menyimpan data ke database cloud.'
      });
    } finally {
      setIsSaving(false);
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
        text: `Data manual tahun ${selectedYear} berhasil dihapus dari cloud.`
      });
      setTimeout(() => setFeedbackMsg(null), 4000);
    } catch (error) {
      console.error('Error clearing manual data:', error);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menghapus data manual dari cloud.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const manualTotals = useMemo(() => {
    let strikesSum = 0;
    let damageSum = 0;
    let occSum = 0;
    let patrolSum = 0;
    let satwaSum = 0;
    MONTHS_INFO.forEach((m) => {
      const r = formData[m.index];
      if (!r) return;
      strikesSum += toNumber(r.totalStrike);
      damageSum += toNumber(r.strikeWithDamage);
      occSum += toNumber(r.totalOccurrence);
      patrolSum += toNumber(r.totalPatroli);
      satwaSum += toNumber(r.totalSatwa);
    });
    return { strikesSum, damageSum, occSum, patrolSum, satwaSum };
  }, [formData]);

  const manualChartData = useMemo(() => {
    return MONTHS_INFO.map((m) => {
      const r = formData[m.index];
      const totalStrike = toNumber(r?.totalStrike);
      const strikeWithDamage = Math.min(totalStrike, toNumber(r?.strikeWithDamage));
      const strikeNoDamage = Math.max(0, totalStrike - strikeWithDamage);
      const totalOccurrence = toNumber(r?.totalOccurrence);
      const totalPatroli = toNumber(r?.totalPatroli);
      const totalSatwa = toNumber(r?.totalSatwa);
      return {
        shortMonth: m.short,
        monthName: m.name,
        season: m.season,
        totalStrike,
        strikeWithDamage,
        strikeNoDamage,
        totalOccurrence,
        totalPatroli,
        totalSatwa,
        notes: r?.notes || ''
      };
    });
  }, [formData]);

  const comparisonChartData = useMemo(() => {
    return analytics.comparisonByMonth.map((m) => {
      const manualRow = formData[m.monthIndex];
      return {
        ...m,
        manualStrike: toNumber(manualRow?.totalStrike),
        manualOccurrence: toNumber(manualRow?.totalOccurrence),
        manualSatwa: toNumber(manualRow?.totalSatwa)
      };
    });
  }, [analytics.comparisonByMonth, formData]);

  const topSpeciesChartData = useMemo(() => {
    return filteredSpecies.slice(0, 12).map((sp) => ({
      name: sp.namaIndonesia.length > 22 ? `${sp.namaIndonesia.slice(0, 20)}…` : sp.namaIndonesia,
      fullName: sp.namaIndonesia,
      populasi2025: sp.populasi2025,
      populasi2026: sp.populasi2026,
      populasi2027: sp.populasi2027,
      kategoriRisiko: sp.kategoriRisiko
    }));
  }, [filteredSpecies]);

  const tot25 = analytics.yearlyTotals.year2025;
  const tot26 = analytics.yearlyTotals.year2026;
  const tot27 = analytics.yearlyTotals.year2027;
  const hasSavedCloudData = Object.keys(savedManualEntries).length > 0;

  const tabTitleMap: Record<'manual' | 'species' | 'summary', string> = {
    manual: `Grafik Batang & Rekapitulasi Data Bulanan Tahun ${selectedYear}`,
    summary: 'Rekapitulasi & Grafik Batang Perbandingan Tahunan (2025 vs 2026 vs 2027)',
    species: 'Grafik Batang & Matriks Populasi Spesies Burung Airside'
  };

  const printTimestamp = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  return (
    <div className="space-y-6 print:space-y-3" id="wildlife-manual-input-workspace">
      {/* Official Aviation Print Letterhead (Visible only on Print / Save PDF) */}
      <div className="print-only pb-3 border-b-2 border-sky-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-sky-800 uppercase">
              PT ANGKASA PURA INDONESIA (PERSERO) · BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (WIII)
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5 tracking-tight uppercase">
              {tabTitleMap[activeTab]}
            </h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Unit Wildlife Hazard Management (WHU) · Periode Tahun: <strong className="text-slate-900">{selectedYear}</strong>
            </p>
          </div>
          <div className="text-right text-[10px] text-slate-600 font-mono shrink-0 border-l-2 border-amber-500 pl-3">
            <p className="font-bold text-slate-900">DOK. WHU-RPT-{selectedYear}</p>
            <p>Acuan: ICAO Doc 9137 Part 3 &amp; KP 326</p>
            <p>Dicetak: {printTimestamp}</p>
            <p>Petugas: {officerName || 'Petugas Unit WHU'}</p>
          </div>
        </div>
      </div>

      {/* Header Banner (Screen Only) */}
      <div className="no-print bg-gradient-to-r from-slate-900 via-sky-950 to-indigo-950 text-white rounded-2xl p-5 border border-slate-800 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
              INPUT MANUAL OPERASIONAL WHU
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
              <Edit3 className="w-3.5 h-3.5" />
              {selectedYear === '2025'
                ? 'Periode Tahun 2025 (Baseline Mulai Juli – Desember 2025)'
                : `Periode Tahun ${selectedYear} (Januari – Desember)`}
            </span>
            <span className="text-xs text-slate-400">ICAO Doc 9137 Part 3 &amp; KP 326</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1.5">
            Grafik Batang &amp; Input Manual Bulanan Tahun {selectedYear}
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-3xl leading-relaxed">
            Visualisasi grafik batang dan pengisian manual Wildlife Strike, Kerusakan Pesawat, Occurrence (WHR), Patroli (WOR), dan Populasi Burung per bulan yang tersinkronisasi langsung dengan Firestore.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5 shrink-0 w-full lg:w-auto">
          {canModifyManualCloud && onOpenUploadMonthly && (
            <button
              type="button"
              onClick={onOpenUploadMonthly}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Unggah Dokumen</span>
            </button>
          )}

          {canModifyManualCloud && (
            <button
              type="button"
              onClick={() => exportWildlifeAnalyticsToExcel(analytics)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void printChartSection('wildlife-manual-input-workspace');
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer"
            title="Cetak laporan & grafik batang SVG statis (Ctrl+P / Save as PDF Chrome)"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Grafik (Print PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const fileName = exportWildlifeOperationalCorporatePDF({
                selectedYear,
                officerName,
                metricFocus: manualBarMetric,
                rows: manualChartData.map((r, idx) => ({
                  monthIndex: idx,
                  monthName: r.monthName,
                  shortMonth: r.shortMonth,
                  totalStrike: r.totalStrike,
                  strikeWithDamage: r.strikeWithDamage,
                  strikeNoDamage: r.strikeNoDamage,
                  totalOccurrence: r.totalOccurrence,
                  totalPatroli: r.totalPatroli,
                  totalSatwa: r.totalSatwa,
                  notes: r.notes
                })),
                analytics,
                includeMultiYearAndSpecies: true
              });
              setFeedbackMsg({
                type: 'success',
                text: `Laporan korporat PDF (${fileName}) berhasil dibuat dan diunduh.`
              });
              setTimeout(() => setFeedbackMsg(null), 5000);
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md cursor-pointer"
            title="Unduh file PDF korporat PT Angkasa Pura Indonesia"
          >
            <Download className="w-4 h-4" />
            <span>Unduh PDF Resmi</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="print-avoid-break grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-2.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Wildlife Strike ({selectedYear})
            </span>
            <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{manualTotals.strikesSum}</span>
            <span className="text-xs text-slate-500">Kejadian (Input Manual)</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            Dengan kerusakan: <strong className="text-rose-600">{manualTotals.damageSum} kasus</strong>
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Occurrence / WHR
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <ShieldAlert className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{manualTotals.occSum}</span>
            <span className="text-xs text-slate-500">Kasus</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">Deteksi bahaya satwa di airside</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Patroli (WOR)
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <Plane className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-indigo-700 font-mono">
              {manualTotals.patrolSum.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">Inspeksi</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">Patroli rutin runway &amp; perimeter</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Populasi Burung / Satwa
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <Bird className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline space-x-2">
            <span className="text-2xl font-bold text-emerald-700 font-mono">
              {manualTotals.satwaSum.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">Ekor</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            {selectedYear === '2025' ? 'Total akumulasi Jul–Des 2025' : 'Total akumulasi 12 bulan'}
          </p>
        </div>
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
              <span>Input Manual 12 Bulan</span>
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
              <span>Rekapitulasi Tahunan (2025–2027)</span>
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
              <span>Data Spesies Burung</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-slate-500 font-medium">Tahun Input:</span>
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
                  <option value="all">Semua Risiko Spesies</option>
                  <option value="KRITIS">Kritis</option>
                  <option value="TINGGI">Tinggi</option>
                  <option value="SEDANG">Sedang</option>
                  <option value="RENDAH">Rendah</option>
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
                    Tutup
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
                        <span>Salin Data Live &amp; Arsip</span>
                      </button>

                      {selectedYear === '2025' && (
                        <button
                          type="button"
                          onClick={handleAutofillBaseline2025}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg font-semibold transition cursor-pointer flex items-center gap-1.5"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Muat Baseline 2025 (Jul–Des)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset ke 0</span>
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
                    <span>{showManualBarChart ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}</span>
                  </button>

                  {hasUnsavedChanges && canModifyManualCloud && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                      Ada perubahan belum disimpan
                    </span>
                  )}
                </div>

                {canModifyManualCloud ? (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Petugas:</span>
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
                      <span>{isSaving ? 'Menyimpan...' : 'Simpan Data Manual'}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-600">
                    Mode Baca Saja — Pengubahan rekap manual hanya oleh Supervisor / Administrator.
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
                          Grafik Batang Input Manual Tahun {selectedYear} —{' '}
                          {manualBarMetric === 'strikes'
                            ? 'Strike (WSR)'
                            : manualBarMetric === 'occurrences'
                            ? 'Occurrence (WHR)'
                            : manualBarMetric === 'patrols'
                            ? 'Patroli (WOR)'
                            : manualBarMetric === 'satwa'
                            ? 'Populasi Satwa (Ekor)'
                            : 'Perbandingan Multi-Indikator'}
                        </span>
                      </h4>
                      <p className="no-print text-[11px] text-slate-500">
                        Membaca data tersimpan &amp; pembaruan langsung saat Anda mengisi kartu bulan di bawah.
                      </p>
                    </div>

                    <div className="no-print flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
                      {(
                        [
                          { id: 'strikes', label: 'Strike (WSR)' },
                          { id: 'occurrences', label: 'WHR (Occ)' },
                          { id: 'patrols', label: 'Patroli (WOR)' },
                          { id: 'satwa', label: 'Satwa (Ekor)' },
                          { id: 'multi', label: 'Perbandingan' }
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
                                    <span>Total Strike:</span>
                                    <span className="font-bold text-rose-300">{d.totalStrike}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>Ada Kerusakan:</span>
                                    <span className="font-bold text-rose-400">{d.strikeWithDamage}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>WHR (Occ):</span>
                                    <span className="font-bold text-sky-300">{d.totalOccurrence}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>Patroli (WOR):</span>
                                    <span className="font-bold text-indigo-300">{d.totalPatroli}</span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span>Populasi Satwa:</span>
                                    <span className="font-bold text-emerald-300">
                                      {d.totalSatwa.toLocaleString('id-ID')} ekor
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
                              name="Strike (Ada Kerusakan)"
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
                                formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                              />
                            </Bar>
                            <Bar
                              dataKey="strikeNoDamage"
                              name="Strike (Tanpa Kerusakan)"
                              stackId="wsr"
                              fill="#f59e0b"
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
                                formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                              />
                            </Bar>
                          </>
                        )}
                        {manualBarMetric === 'occurrences' && (
                          <Bar
                            dataKey="totalOccurrence"
                            name="WHR (Occurrence)"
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
                              formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString('id-ID') : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'patrols' && (
                          <Bar
                            dataKey="totalPatroli"
                            name="Total Patroli (WOR)"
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
                              formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString('id-ID') : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'satwa' && (
                          <Bar
                            dataKey="totalSatwa"
                            name="Populasi Satwa (Ekor)"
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
                              formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString('id-ID') : '')}
                            />
                          </Bar>
                        )}
                        {manualBarMetric === 'multi' && (
                          <>
                            <Bar dataKey="totalStrike" name="Total Strike" fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalStrike" position="top" fill="#9f1239" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                            </Bar>
                            <Bar dataKey="totalOccurrence" name="WHR (Occ)" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalOccurrence" position="top" fill="#92400e" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                            </Bar>
                            <Bar dataKey="totalPatroli" name="Patroli (WOR)" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
                              <LabelList dataKey="totalPatroli" position="top" fill="#075985" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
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
                  title={`Grafik Batang Input Manual Tahun ${selectedYear} - ${
                    manualBarMetric === 'strikes'
                      ? 'Wildlife Strike (WSR)'
                      : manualBarMetric === 'occurrences'
                      ? 'Occurrence (WHR)'
                      : manualBarMetric === 'patrols'
                      ? 'Patroli (WOR)'
                      : manualBarMetric === 'satwa'
                      ? 'Populasi Satwa (Ekor)'
                      : 'Perbandingan Multi-Indikator'
                  }`}
                  yearLabel={selectedYear}
                  metric={manualBarMetric}
                  rows={manualChartData.map((r, idx) => ({ monthIndex: idx, ...r }))}
                />
              </div>

              {/* Print-Only Executive 12-Month Summary Matrix Table */}
              <div className="print-only print-table-wrapper pt-2">
                <table className="w-full text-left text-[9.5px] border-collapse border border-slate-400">
                  <thead>
                    <tr className="bg-slate-200 text-slate-900 font-bold border-b border-slate-400">
                      <th className="py-1 px-2 border border-slate-300">Bulan ({selectedYear})</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Total Strike</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Ada Kerusakan</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Tanpa Rusak</th>
                      <th className="py-1 px-2 text-center border border-slate-300">WHR (Occ)</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Patroli (WOR)</th>
                      <th className="py-1 px-2 text-center border border-slate-300">Satwa (Ekor)</th>
                      <th className="py-1 px-2 border border-slate-300">Catatan Operasional</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MONTHS_INFO.map((m) => {
                      const yearNum = Number(selectedYear) || 2026;
                      const row = formData[m.index] || createEmptyManualMap(yearNum)[m.index];
                      const noDmg = Math.max(0, toNumber(row.totalStrike) - toNumber(row.strikeWithDamage));
                      const meta = classifyMonthRowData(
                        {
                          monthIndex: m.index,
                          totalStrike: toNumber(row.totalStrike),
                          strikeWithDamage: toNumber(row.strikeWithDamage),
                          totalOccurrence: toNumber(row.totalOccurrence),
                          totalPatroli: toNumber(row.totalPatroli),
                          totalSatwa: toNumber(row.totalSatwa),
                          notes: row.notes
                        },
                        yearNum
                      );
                      const emptyTextClass = meta.isCurrentMonth
                        ? 'text-sky-700 italic font-sans font-semibold text-[8.5px]'
                        : 'text-slate-400 italic font-sans font-normal text-[8.5px]';

                      return (
                        <tr key={`print-${m.index}`} className="border-b border-slate-300">
                          <td className="py-1 px-2 font-bold border border-slate-300 whitespace-nowrap">
                            {m.name}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono font-bold' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(toNumber(row.totalStrike), meta)}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono text-rose-700 font-bold' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(toNumber(row.strikeWithDamage), meta)}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(noDmg, meta)}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(toNumber(row.totalOccurrence), meta)}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(toNumber(row.totalPatroli), meta)}
                          </td>
                          <td className={`py-1 px-2 text-center border border-slate-300 ${meta.hasData ? 'font-mono' : emptyTextClass}`}>
                            {formatMonthlyCellForReport(toNumber(row.totalSatwa), meta)}
                          </td>
                          <td className="py-1 px-2 border border-slate-300 text-slate-700">
                            {row.notes && row.notes.trim().length > 0 ? row.notes : meta.noteFallback}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-800 text-white font-bold">
                      <td className="py-1.5 px-2 border border-slate-400">TOTAL {selectedYear}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{manualTotals.strikesSum}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{manualTotals.damageSum}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{Math.max(0, manualTotals.strikesSum - manualTotals.damageSum)}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{manualTotals.occSum}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{manualTotals.patrolSum}</td>
                      <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{manualTotals.satwaSum.toLocaleString('id-ID')}</td>
                      <td className="py-1.5 px-2 border border-slate-400">Data Terverifikasi WHU</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 12-Month Grid Cards (Interactive Screen Form) */}
              <div className="no-print grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {MONTHS_INFO.map((m) => {
                  const row = formData[m.index] || createEmptyManualMap(Number(selectedYear) || 2026)[m.index];
                  const noDamage = Math.max(0, toNumber(row.totalStrike) - toNumber(row.strikeWithDamage));
                  const isPreBaseline2025 = selectedYear === '2025' && m.index < BASELINE_2025_START_MONTH_INDEX;

                  return (
                    <div
                      key={m.index}
                      className={`rounded-2xl border transition p-4 space-y-3 ${
                        isPreBaseline2025
                          ? 'border-slate-200/80 bg-slate-100/60 hover:bg-white'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-sky-300'
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                        <div>
                          <h4 className="font-bold text-slate-900 text-sm">
                            {m.name} {selectedYear}
                          </h4>
                          <p className="text-[10px] text-slate-500">
                            {isPreBaseline2025 ? 'Pra-pencatatan (Baseline mulai Jul 2025)' : m.season}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                            isPreBaseline2025
                              ? 'bg-slate-200 text-slate-600'
                              : 'bg-slate-200/70 text-slate-700'
                          }`}
                        >
                          {isPreBaseline2025 ? 'Pra-Jul' : `Bulan ${m.index + 1}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            Total Strike (WSR)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={row.totalStrike === 0 ? '' : row.totalStrike}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalStrike', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-bold font-mono bg-white border border-slate-300 rounded-lg focus:border-amber-500 focus:outline-hidden text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-bold text-rose-700 block mb-1">
                            Ada Kerusakan
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={row.totalStrike || 999}
                            value={row.strikeWithDamage === 0 ? '' : row.strikeWithDamage}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'strikeWithDamage', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-bold font-mono bg-white border border-rose-200 rounded-lg focus:border-rose-500 focus:outline-hidden text-rose-700"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-sky-800 block mb-1">
                            WHR (Occurrence)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={(row.totalOccurrence || 0) === 0 ? '' : row.totalOccurrence}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalOccurrence', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-indigo-800 block mb-1">
                            Total Patroli (WOR)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={(row.totalPatroli || 0) === 0 ? '' : row.totalPatroli}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalPatroli', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-indigo-500 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 items-end">
                        <div>
                          <label className="text-[11px] font-semibold text-emerald-800 block mb-1">
                            Populasi Satwa (Ekor)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={(row.totalSatwa || 0) === 0 ? '' : row.totalSatwa}
                            placeholder="0"
                            onChange={(e) => handleFieldChange(m.index, 'totalSatwa', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-emerald-500 focus:outline-hidden"
                          />
                        </div>

                        <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-[11px] flex items-center justify-between">
                          <span className="text-slate-500">Tanpa Rusak:</span>
                          <span className="font-mono font-bold text-slate-900">{noDamage}</span>
                        </div>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={row.notes || ''}
                          placeholder="Catatan operasional bulan ini..."
                          onChange={(e) => handleFieldChange(m.index, 'notes', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden text-slate-800"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="no-print flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Info className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Semua angka input manual disimpan per tahun ke Firestore.</span>
                  {isAdmin && hasSavedCloudData && !confirmDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-rose-600 hover:text-rose-800 font-semibold underline ml-2 cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Data Cloud</span>
                    </button>
                  )}
                  {isAdmin && confirmDelete && (
                    <span className="inline-flex items-center gap-1.5 ml-2 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200">
                      <span className="text-rose-800 font-semibold">Konfirmasi hapus?</span>
                      <button
                        type="button"
                        onClick={handleDeleteCloud}
                        className="px-2 py-0.5 bg-rose-600 text-white rounded font-bold cursor-pointer"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-0.5 bg-white text-slate-700 border border-slate-300 rounded cursor-pointer"
                      >
                        Batal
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
                    <span>{isSaving ? 'Menyimpan...' : `Simpan Input Manual Tahun ${selectedYear}`}</span>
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
                    <span>Rekapitulasi &amp; Grafik Batang Tahunan: 2025 vs 2026 vs 2027</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perbandingan baseline historis 2025 (mulai Juli 2025), sistem aktif 2026, target SPI 2027, dan data input manual ({selectedYear}).
                  </p>
                </div>

                <div className="no-print flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs self-start md:self-auto">
                  {(
                    [
                      { id: 'strikes', label: 'Wildlife Strike' },
                      { id: 'occurrences', label: 'Occurrence (WHR)' },
                      { id: 'birds', label: 'Populasi Burung' }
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
                          <Bar dataKey="strikes2025" name="Strike 2025 (Jul–Des)" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2025" position="top" fill="#475569" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="strikes2026" name="Strike 2026 (Sistem)" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2026" position="top" fill="#0369a1" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="manualStrike" name={`Input Manual (${selectedYear})`} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="manualStrike" position="top" fill="#b45309" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="strikes2027" name="Target 2027" fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="strikes2027" position="top" fill="#6d28d9" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                        </>
                      )}

                      {summaryBarMetric === 'occurrences' && (
                        <>
                          <Bar dataKey="occurrences2025" name="WHR 2025 (Jul–Des)" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2025" position="top" fill="#475569" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="occurrences2026" name="WHR 2026 (Sistem)" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2026" position="top" fill="#0369a1" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="manualOccurrence" name={`Input Manual (${selectedYear})`} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="manualOccurrence" position="top" fill="#b45309" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                          <Bar dataKey="occurrences2027" name="Target 2027" fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false}>
                            <LabelList dataKey="occurrences2027" position="top" fill="#6d28d9" fontSize={8} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
                          </Bar>
                        </>
                      )}

                      {summaryBarMetric === 'birds' && (
                        <>
                          <Bar dataKey="birds2025" name="Populasi 2025 (Jul–Des)" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="birds2026" name="Populasi 2026 (Sistem)" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="manualSatwa" name={`Input Manual (${selectedYear})`} fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                          <Bar dataKey="birds2027" name="Target 2027" fill="#7c3aed" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                        </>
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="print-chart-static-only">
                  <PrintStaticComparisonChart
                    title={`Perbandingan Tahunan 2025 vs 2026 vs 2027 (Manual ${selectedYear})`}
                    selectedYear={selectedYear}
                    metric={summaryBarMetric}
                    rows={comparisonChartData}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500 uppercase">Tahun 2025 (Historis)</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-800">Baseline Jul–Des</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Pencatatan Populasi, Strike &amp; Occurrence dimulai Juli 2025.
                  </p>
                  <div className="mt-2.5 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Total Strike:</span>
                      <span className="font-bold text-rose-700">{tot25.strikes} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Kerusakan Pesawat:</span>
                      <span className="font-bold text-rose-700">{tot25.damage} Kasus</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Total Occurrence:</span>
                      <span className="font-bold text-amber-700">{tot25.occurrences} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Populasi Burung:</span>
                      <span className="font-bold text-emerald-700">{tot25.birds.toLocaleString('id-ID')} Ekor</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">Strike Rate / 10k:</span>
                      <span className="font-bold text-slate-900">{tot25.strikeRate}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border-2 border-sky-400 bg-sky-50/40 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-900 uppercase">Tahun 2026 (Aktif)</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-600 text-white">Berjalan</span>
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">Total Strike (Sistem):</span>
                      <span className="font-bold text-sky-900">{tot26.strikes} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">Kerusakan Pesawat:</span>
                      <span className="font-bold text-sky-900">{tot26.damage} Kasus</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">Total Occurrence:</span>
                      <span className="font-bold text-amber-800">{tot26.occurrences} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-sky-200">
                      <span className="text-sky-950">Populasi Burung:</span>
                      <span className="font-bold text-emerald-700">{tot26.birds.toLocaleString('id-ID')} Ekor</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-sky-950">Strike Rate / 10k:</span>
                      <span className="font-bold text-emerald-600">{tot26.strikeRate}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-900 uppercase">Tahun 2027 (Target SPI)</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-200 text-purple-900">Proyeksi</span>
                  </div>
                  <div className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">Target Strike:</span>
                      <span className="font-bold text-purple-800">&le; {tot27.strikes} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">Target Kerusakan:</span>
                      <span className="font-bold text-emerald-700">&le; 1 Kasus</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">Target Occurrence:</span>
                      <span className="font-bold text-purple-800">&le; {tot27.occurrences} Kejadian</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-purple-200">
                      <span className="text-purple-900">Target Populasi Burung:</span>
                      <span className="font-bold text-emerald-700">&le; {tot27.birds.toLocaleString('id-ID')} Ekor</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-purple-900">Target Strike Rate / 10k:</span>
                      <span className="font-bold text-purple-800">&le; {tot27.strikeRate}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean Monthly Tabular Matrix */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">Bulan</th>
                      <th className="py-2.5 px-3 text-center">Strike 2025</th>
                      <th className="py-2.5 px-3 text-center">Occ 2025</th>
                      <th className="py-2.5 px-3 text-center">Populasi 2025</th>
                      <th className="py-2.5 px-3 text-center">Strike 2026</th>
                      <th className="py-2.5 px-3 text-center">Occurrence 2026</th>
                      <th className="py-2.5 px-3 text-center">Populasi Burung 2026</th>
                      <th className="py-2.5 px-3 text-center">Input Manual ({selectedYear})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {analytics.comparisonByMonth.map((m) => {
                      const isPreBaseline2025 =
                        m.monthIndex < BASELINE_2025_START_MONTH_INDEX &&
                        m.strikes2025 === 0 &&
                        m.occurrences2025 === 0 &&
                        m.birds2025 === 0;
                      return (
                        <tr key={m.monthIndex} className="hover:bg-slate-50/80 transition">
                          <td className="py-2 px-3 font-semibold text-slate-900">{m.monthName}</td>
                          <td className="py-2 px-3 text-center font-mono text-slate-600">
                            {isPreBaseline2025 ? <span className="text-slate-400">—</span> : m.strikes2025}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-slate-600">
                            {isPreBaseline2025 ? <span className="text-slate-400">—</span> : m.occurrences2025}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-slate-600">
                            {isPreBaseline2025 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              `${m.birds2025.toLocaleString('id-ID')} ekor`
                            )}
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-sky-700">{m.strikes2026}</td>
                          <td className="py-2 px-3 text-center font-mono text-amber-700">{m.occurrences2026}</td>
                          <td className="py-2 px-3 text-center font-mono text-emerald-700">
                            {m.birds2026.toLocaleString('id-ID')} ekor
                          </td>
                          <td className="py-2 px-3 text-center font-mono font-bold text-slate-900">
                            {toNumber(formData[m.monthIndex]?.totalStrike)} strike
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Species Bar Chart & Data Table */}
          {activeTab === 'species' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-600" />
                  <span>Grafik Batang &amp; Matriks Populasi per Spesies Burung Tahun 2026</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbandingan populasi per spesies burung (Baseline 2025 mulai Juli 2025, 2026, dan target 2027) beserta rincian bobot dan tindakan mitigasi.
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
                        <Bar dataKey="populasi2025" name="Populasi 2025" fill="#94a3b8" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false} />
                        <Bar dataKey="populasi2026" name="Populasi 2026" fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false}>
                          <LabelList dataKey="populasi2026" position="right" fill="#065f46" fontSize={9} fontWeight={700} formatter={(v: unknown) => (Number(v) > 0 ? Number(v).toLocaleString('id-ID') : '')} />
                        </Bar>
                        <Bar dataKey="populasi2027" name="Target 2027" fill="#0284c7" radius={[0, 4, 4, 0]} maxBarSize={12} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="print-chart-static-only">
                    <PrintStaticSpeciesChart
                      title="Populasi Top 10 Spesies Burung Airside (2025 Baseline vs 2026 Sistem)"
                      species={topSpeciesChartData}
                    />
                  </div>
                </div>
              )}

              <div className="overflow-x-auto print:overflow-visible rounded-xl border border-slate-200 print:border-slate-400">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">Nama Spesies</th>
                      <th className="py-2.5 px-3 text-center">Risiko</th>
                      <th className="py-2.5 px-3 text-center">Populasi 2025 (Jul–Des)</th>
                      <th className="py-2.5 px-3 text-center">Populasi 2026</th>
                      <th className="py-2.5 px-3 text-center">Riwayat Strike</th>
                      <th className="py-2.5 px-3">Tindakan Mitigasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredSpecies.map((sp) => (
                      <tr key={sp.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2 px-3">
                          <span className="font-bold text-slate-900 block">{sp.namaIndonesia}</span>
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
                            {sp.kategoriRisiko}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-mono">
                          {sp.populasi2025.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-emerald-700">
                          {sp.populasi2026.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-center font-mono font-bold text-rose-600">
                          {sp.strikes2025 + sp.strikes2026}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600 max-w-md">
                          {sp.deskripsiMitigasi}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Official Print Footer */}
      <div className="print-only pt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600">
        <span>WHU Operational System — PT Angkasa Pura Indonesia (Bandar Udara Internasional Soekarno-Hatta)</span>
        <span>Dicetak: {printTimestamp} · Dokumen Statistik Operasional Unit Wildlife Hazard</span>
      </div>
    </div>
  );
};
