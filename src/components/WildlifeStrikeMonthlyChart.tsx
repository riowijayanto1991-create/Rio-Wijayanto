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
import { WildlifeStrikeReport, MonthlyReportDocument, ManualMonthlyWSREntry } from '../types';
import { getNormalizedMonthIndex } from '../utils/dateUtils';
import { toNumber } from '../utils/monthlyExcelParser';
import { exportWildlifeOperationalCorporatePDF } from '../utils/corporatePdfReport';
import { printChartSection } from '../utils/printChart';
import { classifyMonthRowData, formatMonthlyCellForReport } from '../utils/monthlyReportStatus';
import { PrintStaticBarChart } from './PrintStaticBarChart';
import {
  subscribeToManualMonthlyWSR,
  saveManualMonthlyWSRToFirestore,
  clearManualMonthlyWSRFromFirestore
} from '../services/firestoreService';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX
} from '../data/wildlifePopulationAnalyticsData';

interface WildlifeStrikeMonthlyChartProps {
  strikes: WildlifeStrikeReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  onOpenUploadMonthly?: () => void;
  onOpenFullPopulationDashboard?: () => void;
}

const MONTH_NAMES = [
  {
    key: '01',
    short: 'Jan',
    full: 'Januari',
    season: 'migrasi' as const,
    seasonLabel: 'Musim Migrasi Burung Air (EAAF) & Curah Hujan Tinggi',
    mitigation: 'Tingkatkan patroli mobile dispersal subuh/senja, aktifkan pyrotechnics flare di holding pond.'
  },
  {
    key: '02',
    short: 'Feb',
    full: 'Februari',
    season: 'migrasi' as const,
    seasonLabel: 'Puncak Musim Migrasi Burung Air Lintas Benua',
    mitigation: 'Pompa genangan airside taxiway, sweeping satwa di runway 07L/25R dan 07R/25L secara periodik.'
  },
  {
    key: '03',
    short: 'Mar',
    full: 'Maret',
    season: 'pancaroba' as const,
    seasonLabel: 'Pancaroba Awal (Transisi Hujan-Kemarau)',
    mitigation: 'Pengendalian kawanan burung pemakan serangga (layang-layang/pipit) pasca hujan reda.'
  },
  {
    key: '04',
    short: 'Apr',
    full: 'April',
    season: 'pancaroba' as const,
    seasonLabel: 'Pancaroba (Pergerakan Serangga Rumput & Pipit)',
    mitigation: 'Pemotongan rumput berkala 15–20 cm untuk menekan habitat belalang & serangga airside.'
  },
  {
    key: '05',
    short: 'Mei',
    full: 'Mei',
    season: 'pancaroba' as const,
    seasonLabel: 'Pancaroba Akhir Menuju Kemarau',
    mitigation: 'Pengawasan area shoulder runway terhadap aktivitas biawak & burung raptor berburu.'
  },
  {
    key: '06',
    short: 'Jun',
    full: 'Juni',
    season: 'kemarau' as const,
    seasonLabel: 'Musim Kemarau (Konsentrasi Satwa di Kolam Retensi)',
    mitigation: 'Inspeksi jaring penghalau satwa di kolam retensi, cegah satwa mendekati zona pendaratan.'
  },
  {
    key: '07',
    short: 'Jul',
    full: 'Juli',
    season: 'kemarau' as const,
    seasonLabel: 'Musim Kemarau (Thermal Soaring Burung Pemangsa)',
    mitigation: 'Pemantauan thermal soaring elang bondol di approach zone runway dengan teropong binokular.'
  },
  {
    key: '08',
    short: 'Ags',
    full: 'Agustus',
    season: 'kemarau' as const,
    seasonLabel: 'Puncak Musim Kemarau',
    mitigation: 'Water cannon deterrent di area hijau, pembersihan bangkai serangga di lampu runway.'
  },
  {
    key: '09',
    short: 'Sep',
    full: 'September',
    season: 'pancaroba' as const,
    seasonLabel: 'Pancaroba Awal Menuju Hujan',
    mitigation: 'Pembersihan saluran drainase airside dari tumpukan ranting & satwa pengerat.'
  },
  {
    key: '10',
    short: 'Okt',
    full: 'Oktober',
    season: 'pancaroba' as const,
    seasonLabel: 'Pancaroba & Mulai Arus Masuk Migrasi Burung',
    mitigation: 'Peningkatan frekuensi patroli runway inspection sebelum jam sibuk keberangkatan & kedatangan.'
  },
  {
    key: '11',
    short: 'Nov',
    full: 'November',
    season: 'migrasi' as const,
    seasonLabel: 'Awal Musim Migrasi Penuh (East Asian-Australasian Flyway)',
    mitigation: 'Operasikan sound cannon bio-akustik dan laser repellent pada pagi dan malam hari.'
  },
  {
    key: '12',
    short: 'Des',
    full: 'Desember',
    season: 'migrasi' as const,
    seasonLabel: 'Puncak Musim Migrasi & Monsun Hujan Akhir Tahun',
    mitigation: 'Siaga 24 jam unit WHU bersama tim ARFF & ATC untuk respons darurat strike di runway.'
  }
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
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [savedManualEntries, setSavedManualEntries] = useState<Record<number, ManualMonthlyWSREntry>>({});
  const [formData, setFormData] = useState<Record<number, ManualMonthlyWSREntry>>(() =>
    createEmptyMonthEntries(2026)
  );
  const [officerName, setOfficerName] = useState<string>('Petugas Unit WHU');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmClearCloud, setConfirmClearCloud] = useState<boolean>(false);
  const [showBirdPopulationTable, setShowBirdPopulationTable] = useState<boolean>(false);
  const [showBarChart, setShowBarChart] = useState<boolean>(true);
  const [barMetric, setBarMetric] = useState<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi'>('strikes');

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
            normalized[idx] = {
              monthIndex: idx,
              monthName: MONTH_NAMES[idx].full,
              year: yNum,
              totalStrike: toNumber(item.totalStrike),
              strikeWithDamage: toNumber(item.strikeWithDamage),
              strikeNoDamage: Math.max(
                0,
                toNumber(item.totalStrike) - toNumber(item.strikeWithDamage)
              ),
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
          updated.strikeNoDamage = Math.max(0, updated.totalStrike - updated.strikeWithDamage);
        } else if (field === 'strikeWithDamage') {
          updated.strikeWithDamage = numVal;
          if (numVal > updated.totalStrike) {
            updated.totalStrike = numVal;
          }
          updated.strikeNoDamage = Math.max(0, updated.totalStrike - updated.strikeWithDamage);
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
    const liveStrikes = new Array(12).fill(0);
    const liveDamage = new Array(12).fill(0);

    strikes.forEach((s) => {
      const parsed = parseStrikeMonth(s);
      if (parsed && parsed.year === targetYearNum && parsed.month >= 0 && parsed.month < 12) {
        liveStrikes[parsed.month]++;
        if (s.indikasiKerusakan === 'Ada') {
          liveDamage[parsed.month]++;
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
        next[idx] = {
          monthIndex: idx,
          monthName: m.full,
          year: targetYearNum,
          totalStrike: totStrike,
          strikeWithDamage: totDam,
          strikeNoDamage: Math.max(0, totStrike - totDam),
          totalOccurrence: docOcc[idx],
          totalPatroli: docPatrol[idx],
          totalSatwa: docSatwa[idx],
          notes: prev[idx]?.notes || (totStrike > 0 ? 'Disalin dari data laporan & arsip' : '')
        };
      });
      return next;
    });

    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: `Data laporan live & arsip tahun ${selectedYear} berhasil disalin ke tabel. Klik "Simpan Data Manual" untuk menyimpan ke database.`
    });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const handleResetInputs = () => {
    const yNum = Number(selectedYear) || 2026;
    setFormData(createEmptyMonthEntries(yNum));
    setHasUnsavedChanges(true);
    setFeedbackMsg({
      type: 'success',
      text: `Seluruh kolom input tahun ${selectedYear} dikosongkan ke 0. Klik "Simpan Data Manual" jika ingin menyimpan hasil reset.`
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
          strikeNoDamage: Math.max(0, totS - totD),
          totalOccurrence: isPreBaseline ? 0 : base?.occurrences || 0,
          totalPatroli: isPreBaseline ? 0 : 88 + (idx % 4) * 2,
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
      text: 'Baseline tahun 2025 (Populasi, Strike & Occurrence mulai Juli 2025) berhasil dimuat. Klik "Simpan Data Manual" untuk menyimpan.'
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

      MONTH_NAMES.forEach((m, idx) => {
        const item = formData[idx];
        const tot = toNumber(item?.totalStrike);
        const dam = Math.min(tot, toNumber(item?.strikeWithDamage));
        cleaned[idx] = {
          monthIndex: idx,
          monthName: m.full,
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
        text: `Data input manual tahun ${selectedYear} berhasil disimpan dan disinkronkan ke cloud database.`
      });
      setTimeout(() => setFeedbackMsg(null), 5000);
    } catch (error) {
      console.error('Gagal menyimpan input manual bulanan:', error);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menyimpan data manual ke database. Periksa koneksi dan coba kembali.'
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
        text: `Data manual tahun ${selectedYear} berhasil dihapus dari database cloud.`
      });
      setTimeout(() => setFeedbackMsg(null), 4000);
    } catch (error) {
      console.error('Gagal menghapus data manual:', error);
      setFeedbackMsg({
        type: 'error',
        text: 'Gagal menghapus data manual dari database cloud.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const totals = useMemo(() => {
    let totalStrike = 0;
    let totalDamage = 0;
    let totalNoDamage = 0;
    let totalOccurrence = 0;
    let totalPatroli = 0;
    let totalSatwa = 0;
    let filledMonths = 0;
    let peakMonthName = '-';
    let peakCount = 0;

    MONTH_NAMES.forEach((m, idx) => {
      const row = formData[idx];
      if (!row) return;
      const s = toNumber(row.totalStrike);
      const d = toNumber(row.strikeWithDamage);
      const nd = Math.max(0, s - d);
      const occ = toNumber(row.totalOccurrence);
      const pat = toNumber(row.totalPatroli);
      const sat = toNumber(row.totalSatwa);

      totalStrike += s;
      totalDamage += d;
      totalNoDamage += nd;
      totalOccurrence += occ;
      totalPatroli += pat;
      totalSatwa += sat;

      if (s > 0 || d > 0 || occ > 0 || pat > 0 || sat > 0 || (row.notes && row.notes.trim().length > 0)) {
        filledMonths++;
      }
      if (s > peakCount) {
        peakCount = s;
        peakMonthName = m.full;
      }
    });

    const damageRate = totalStrike > 0 ? Math.round((totalDamage / totalStrike) * 100) : 0;

    return {
      totalStrike,
      totalDamage,
      totalNoDamage,
      totalOccurrence,
      totalPatroli,
      totalSatwa,
      filledMonths,
      peakMonthName,
      peakCount,
      damageRate
    };
  }, [formData]);

  const chartData = useMemo(() => {
    return MONTH_NAMES.map((m, idx) => {
      const row = formData[idx];
      const totalStrike = toNumber(row?.totalStrike);
      const strikeWithDamage = Math.min(totalStrike, toNumber(row?.strikeWithDamage));
      const strikeNoDamage = Math.max(0, totalStrike - strikeWithDamage);
      const totalOccurrence = toNumber(row?.totalOccurrence);
      const totalPatroli = toNumber(row?.totalPatroli);
      const totalSatwa = toNumber(row?.totalSatwa);

      return {
        shortMonth: m.short,
        monthName: m.full,
        season: m.season,
        seasonLabel: m.seasonLabel,
        totalStrike,
        strikeWithDamage,
        strikeNoDamage,
        totalOccurrence,
        totalPatroli,
        totalSatwa,
        notes: row?.notes || ''
      };
    });
  }, [formData]);

  const hasSavedManualData = Object.keys(savedManualEntries).length > 0;

  const metricLabelMap: Record<'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi', string> = {
    strikes: 'Wildlife Strike (WSR — Ada Kerusakan & Tanpa Kerusakan)',
    occurrences: 'Wildlife Hazard Occurrence (WHR)',
    patrols: 'Patroli & Inspeksi Harian (WOR)',
    satwa: 'Populasi Satwa Teramati (Ekor)',
    multi: 'Perbandingan Multi-Indikator (WSR, WHR & WOR)'
  };

  const handleExportCorporatePdf = () => {
    const fileName = exportWildlifeOperationalCorporatePDF({
      selectedYear,
      officerName,
      metricFocus: barMetric,
      rows: chartData.map((r, idx) => ({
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
      includeMultiYearAndSpecies: false
    });
    setFeedbackMsg({
      type: 'success',
      text: `Laporan PDF korporat (${fileName}) berhasil diunduh.`
    });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const printTimestamp = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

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
              PT ANGKASA PURA INDONESIA (PERSERO) · BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (WIII)
            </p>
            <h1 className="text-lg font-extrabold text-slate-900 mt-0.5 tracking-tight">
              LAPORAN GRAFIK BATANG &amp; REKAPITULASI DATA WILDLIFE HAZARD MANAGEMENT (WHU)
            </h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Indikator Grafik: <strong className="text-slate-900">{metricLabelMap[barMetric]}</strong> · Periode:{' '}
              <strong className="text-slate-900">
                {selectedYear === '2025' ? 'Juli – Desember 2025 (Baseline 2025)' : `Januari – Desember ${selectedYear}`}
              </strong>
            </p>
          </div>
          <div className="text-right text-[10px] text-slate-600 font-mono shrink-0 border-l-2 border-amber-500 pl-3">
            <p className="font-bold text-slate-900">DOK. WHU-STAT-{selectedYear}</p>
            <p>Acuan: ICAO Doc 9137 Part 3 &amp; KP 326</p>
            <p>Dicetak: {printTimestamp}</p>
            <p>Petugas: {officerName || 'Petugas Unit WHU'}</p>
          </div>
        </div>
      </div>

      {/* Header & Toolbar (Screen Only) */}
      <div className="no-print p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 flex items-center gap-1">
              <Sliders className="w-3 h-3 text-sky-600" />
              INPUT MANUAL DATA BULANAN WHU
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              {totals.filledMonths} / 12 Bulan Terisi
            </span>
            {hasUnsavedChanges && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                Perubahan belum disimpan
              </span>
            )}
          </div>

          <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1.5 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-sky-600 shrink-0" />
            <span>Grafik Batang &amp; Input Manual Bulanan (WSR, WHR, Patroli &amp; Satwa)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Grafik batang otomatis menampilkan data yang telah Anda input manual. Ubah angka di tabel bawah untuk melihat grafik diperbarui secara langsung.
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
                  Tahun {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleAutofillFromLiveAndDocs}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
            title="Salin hitungan dari laporan live & arsip bulanan ke form input manual"
          >
            <DownloadCloud className="w-3.5 h-3.5 text-sky-600" />
            <span>Salin Data Live</span>
          </button>

          {selectedYear === '2025' && (
            <button
              type="button"
              onClick={handleLoadBaseline2025}
              className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
              title="Muat standar baseline historis 2025 (mulai Juli – Desember 2025)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
              <span>Muat Baseline 2025</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetInputs}
            className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
            title="Kosongkan semua input bulan ke 0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset 0</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBarChart((prev) => !prev)}
            className={`px-2.5 py-1.5 border rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              showBarChart
                ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title={showBarChart ? 'Sembunyikan Grafik Batang' : 'Tampilkan Grafik Batang'}
          >
            {showBarChart ? <EyeOff className="w-3.5 h-3.5" /> : <BarChart3 className="w-3.5 h-3.5 text-sky-600" />}
            <span>{showBarChart ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}</span>
          </button>

          {onOpenFullPopulationDashboard && (
            <button
              type="button"
              onClick={onOpenFullPopulationDashboard}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1.5"
              title="Buka halaman penuh input manual & rekapitulasi spesies"
            >
              <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Tampilan Penuh</span>
            </button>
          )}

          {onOpenUploadMonthly && (
            <button
              type="button"
              onClick={onOpenUploadMonthly}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
              title="Unggah berkas laporan bulanan (PDF / Word / Excel)"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Laporan</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void printChartSection('manual-monthly-input-section');
            }}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
            title="Cetak Grafik & Rekapitulasi Tahun Ini (Ctrl+P / Save as PDF)"
          >
            <Printer className="w-3.5 h-3.5 text-amber-300" />
            <span>Cetak Grafik</span>
          </button>

          <button
            type="button"
            onClick={handleExportCorporatePdf}
            className="px-2.5 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer flex items-center gap-1.5"
            title="Unduh Laporan Korporat dalam format PDF Resmi"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleSaveManualData}
            disabled={isSaving}
            className="px-3.5 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Data Manual'}</span>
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
            Tutup
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="print-avoid-break grid grid-cols-2 lg:grid-cols-4 gap-3 p-5 print:p-0 print:py-2.5 bg-slate-50/60 print:bg-transparent border-b border-slate-100 print:border-slate-200">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total WSR / Strike ({selectedYear})
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-rose-600 font-mono">
              {totals.totalStrike}
            </span>
            <span className="text-xs text-slate-500">Kejadian</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {totals.totalNoDamage} tanpa kerusakan pesawat
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Ada Kerusakan Pesawat
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-amber-600 font-mono">
              {totals.totalDamage}
            </span>
            <span className="text-xs text-slate-500">Kasus ({totals.damageRate}%)</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            Bulan tertinggi: {totals.peakMonthName} ({totals.peakCount} strike)
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total WHR (Occurrence)
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-sky-700 font-mono">
              {totals.totalOccurrence}
            </span>
            <span className="text-xs text-slate-500">Kejadian</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            Total Patroli WOR: {totals.totalPatroli.toLocaleString('id-ID')} inspeksi
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Populasi Satwa Teramati
          </span>
          <div className="flex items-baseline space-x-1.5 mt-1.5">
            <span className="text-xl sm:text-2xl font-bold text-emerald-700 font-mono">
              {totals.totalSatwa.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">Ekor</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-600" />
            Tersinkronisasi per tahun {selectedYear}
          </span>
        </div>
      </div>

      {/* Grafik Batang Rekapitulasi Bulanan (Screen Interactive) */}
      {showBarChart && (
        <div className="no-print p-5 border-b border-slate-100 bg-white space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-600" />
                <span>Grafik Batang Operasional Tahun {selectedYear} — {metricLabelMap[barMetric]}</span>
                {hasSavedManualData && (
                  <span className="no-print text-[11px] font-medium text-emerald-700">
                    · Data Manual Tersimpan Aktif
                  </span>
                )}
              </h4>
              <p className="no-print text-[11px] text-slate-500 mt-0.5">
                {selectedYear === '2025'
                  ? 'Baseline historis 2025 dimulai bulan Juli – Desember 2025 (Januari – Juni pra-pencatatan).'
                  : `Menampilkan grafik batang real-time dari angka input manual bulan Januari – Desember ${selectedYear}.`}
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
                            <span className="text-slate-300">Total Strike (WSR):</span>
                            <span className="font-bold text-rose-300">{item.totalStrike}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Ada Kerusakan:</span>
                            <span className="font-bold text-rose-400">{item.strikeWithDamage}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Tanpa Kerusakan:</span>
                            <span className="font-bold text-amber-300">{item.strikeNoDamage}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">WHR (Occurrence):</span>
                            <span className="font-bold text-sky-300">{item.totalOccurrence}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Total Patroli (WOR):</span>
                            <span className="font-bold text-indigo-300">{item.totalPatroli}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-slate-300">Populasi Satwa:</span>
                            <span className="font-bold text-emerald-300">
                              {item.totalSatwa.toLocaleString('id-ID')} ekor
                            </span>
                          </div>
                        </div>
                        {item.notes && (
                          <p className="text-[10px] text-slate-300 pt-1 border-t border-slate-700 italic">
                            Catatan: {item.notes}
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
                      name="Strike (Ada Kerusakan)"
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
                        formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="strikeNoDamage"
                      name="Strike (Tanpa Kerusakan)"
                      stackId="strike"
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

                {barMetric === 'occurrences' && (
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

                {barMetric === 'patrols' && (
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

                {barMetric === 'satwa' && (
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

                {barMetric === 'multi' && (
                  <>
                    <Bar
                      dataKey="totalStrike"
                      name="Total Strike (WSR)"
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
                        formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="totalOccurrence"
                      name="WHR (Occurrence)"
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
                        formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="totalPatroli"
                      name="Total Patroli (WOR)"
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
                        formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')}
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
          title={`Grafik Batang Operasional Tahun ${selectedYear} - ${metricLabelMap[barMetric]}`}
          yearLabel={selectedYear}
          metric={barMetric}
          rows={chartData.map((r, idx) => ({ monthIndex: idx, ...r }))}
        />
      </div>

      {/* Print-Only Clean Summary Table (No Input Artifacts, Labelled Empty Months) */}
      <div className="print-only print-table-wrapper pt-2">
        <table className="w-full text-left text-[9.5px] border-collapse border border-slate-400">
          <thead>
            <tr className="bg-slate-200 text-slate-900 font-bold border-b border-slate-400">
              <th className="py-1 px-2 border border-slate-300">Bulan ({selectedYear})</th>
              <th className="py-1 px-2 text-center border border-slate-300">Total Strike (WSR)</th>
              <th className="py-1 px-2 text-center border border-slate-300">Ada Kerusakan</th>
              <th className="py-1 px-2 text-center border border-slate-300">Tanpa Rusak</th>
              <th className="py-1 px-2 text-center border border-slate-300">WHR (Occ)</th>
              <th className="py-1 px-2 text-center border border-slate-300">Total Patroli</th>
              <th className="py-1 px-2 text-center border border-slate-300">Satwa (Ekor)</th>
              <th className="py-1 px-2 border border-slate-300">Catatan Operasional</th>
            </tr>
          </thead>
          <tbody>
            {MONTH_NAMES.map((m, idx) => {
              const yearNum = Number(selectedYear) || 2026;
              const row = formData[idx] || createEmptyMonthEntries(yearNum)[idx];
              const noDmg = Math.max(0, toNumber(row.totalStrike) - toNumber(row.strikeWithDamage));
              const meta = classifyMonthRowData(
                {
                  monthIndex: idx,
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
                <tr key={`stat-print-${m.key}`} className="border-b border-slate-300">
                  <td className="py-1 px-2 font-bold border border-slate-300 whitespace-nowrap">{m.full}</td>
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
              <td className="py-1.5 px-2 border border-slate-400">TOTAL TAHUN {selectedYear}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalStrike}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalDamage}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalNoDamage}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalOccurrence}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalPatroli}</td>
              <td className="py-1.5 px-2 text-center font-mono border border-slate-400">{totals.totalSatwa.toLocaleString('id-ID')}</td>
              <td className="py-1.5 px-2 border border-slate-400">{totals.filledMonths} dari 12 bulan terisi</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Inline Manual Input Table (Screen Only) */}
      <div className="no-print p-5 space-y-4">
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              Ubah langsung angka di tiap baris bulan, lalu tekan <strong>Simpan Data Manual</strong>.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium">Petugas Input:</span>
            <input
              type="text"
              value={officerName}
              onChange={(e) => setOfficerName(e.target.value)}
              placeholder="Nama Petugas WHU"
              className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs bg-white text-slate-800 font-medium w-44 focus:border-sky-500 focus:outline-hidden"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs border-collapse min-w-[780px] print:min-w-0">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                <th className="py-2.5 px-3">Bulan ({selectedYear})</th>
                <th className="py-2.5 px-2.5 text-center w-28">Total Strike (WSR)</th>
                <th className="py-2.5 px-2.5 text-center w-28">Ada Kerusakan</th>
                <th className="py-2.5 px-2 text-center w-24">Tanpa Rusak</th>
                <th className="py-2.5 px-2.5 text-center w-28">WHR (Occ)</th>
                <th className="py-2.5 px-2.5 text-center w-28">Total Patroli</th>
                <th className="py-2.5 px-2.5 text-center w-32">Satwa (Ekor)</th>
                <th className="py-2.5 px-3">Catatan Operasional</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {MONTH_NAMES.map((m, idx) => {
                const row = formData[idx] || createEmptyMonthEntries(Number(selectedYear) || 2026)[idx];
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
                          title={m.seasonLabel}
                        />
                        <span className="font-bold text-slate-900">{m.full}</span>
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

                    <td className="py-1.5 px-2 text-center font-mono font-semibold text-slate-600 print:text-slate-900">
                      {Math.max(0, toNumber(row.totalStrike) - toNumber(row.strikeWithDamage))}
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
                        placeholder="Catatan ringkas..."
                        onChange={(e) => handleFieldChange(idx, 'notes', e.target.value)}
                        className="w-full px-2.5 py-1 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:border-sky-500 focus:outline-hidden print:border-0 print:bg-transparent print:p-0 print:placeholder:text-transparent"
                      />
                    </td>
                  </tr>
                );
              })}

              {/* Summary Footer Row */}
              <tr className="bg-slate-900 text-white font-bold">
                <td className="py-2.5 px-3">TOTAL TAHUN {selectedYear}</td>
                <td className="py-2.5 px-2 text-center font-mono text-rose-300">{totals.totalStrike}</td>
                <td className="py-2.5 px-2 text-center font-mono text-amber-300">{totals.totalDamage}</td>
                <td className="py-2.5 px-2 text-center font-mono text-slate-300">{totals.totalNoDamage}</td>
                <td className="py-2.5 px-2 text-center font-mono text-sky-300">{totals.totalOccurrence}</td>
                <td className="py-2.5 px-2 text-center font-mono text-indigo-300">{totals.totalPatroli}</td>
                <td className="py-2.5 px-2 text-center font-mono text-emerald-300">
                  {totals.totalSatwa.toLocaleString('id-ID')}
                </td>
                <td className="py-2.5 px-3 text-[11px] font-normal text-slate-300">
                  {totals.filledMonths} dari 12 bulan terisi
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
                <span>Hapus Data Cloud ({selectedYear})</span>
              </button>
            )}
            {confirmClearCloud && (
              <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                <span className="text-rose-800 font-semibold">Yakin hapus data cloud {selectedYear}?</span>
                <button
                  type="button"
                  onClick={handleClearFromCloud}
                  disabled={isSaving}
                  className="px-2.5 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md font-bold cursor-pointer"
                >
                  Ya, Hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearCloud(false)}
                  className="px-2 py-0.5 bg-white text-slate-700 border border-slate-300 rounded-md font-medium cursor-pointer"
                >
                  Batal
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
            <span>{isSaving ? 'Menyimpan ke Database...' : `Simpan Input Manual Tahun ${selectedYear}`}</span>
          </button>
        </div>

        {/* Official Print Footer Strip */}
        <div className="print-only pt-3 mt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600">
          <span>WHU Operational System — PT Angkasa Pura Indonesia (Soekarno-Hatta CGK)</span>
          <span>Dokumen Rekapitulasi Statistik Operasional Tahun {selectedYear} · Dicetak {printTimestamp}</span>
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
                    <span>Lampiran Sheet 1.7.2 HISTORY POPULASI BURUNG</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {activeBirdPopulation.data.species.length} Spesies Burung
                    </span>
                  </h4>
                  <p className="text-[11px] text-emerald-800">
                    Sumber: {activeBirdPopulation.doc.fileName}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowBirdPopulationTable((prev) => !prev)}
                className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 transition cursor-pointer shadow-2xs flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showBirdPopulationTable ? 'Sembunyikan Matriks Spesies' : 'Tampilkan Matriks Spesies Burung'}</span>
              </button>
            </div>

            {showBirdPopulationTable && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3 sticky left-0 bg-slate-100 z-10">Nama Spesies Burung</th>
                      {activeBirdPopulation.data.periods.map((p) => (
                        <th key={p.key} className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          {p.bulan} {p.tahun}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-center bg-slate-200/80 font-bold">Total Ekor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {activeBirdPopulation.data.species.map((sp) => (
                      <tr key={sp.namaSpesies} className="hover:bg-slate-50/80 transition">
                        <td className="py-2 px-3 font-semibold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap border-r border-slate-100">
                          {sp.namaSpesies}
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
                                {cnt > 0 ? cnt.toLocaleString('id-ID') : '0'}
                              </span>
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-center font-mono font-bold text-slate-900 bg-slate-50/80">
                          {sp.totalSemuaPeriode.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-emerald-50/60 font-bold border-t-2 border-emerald-200">
                      <td className="py-2.5 px-3 text-emerald-950 sticky left-0 bg-emerald-50/90 z-10">
                        TOTAL POPULASI BURUNG
                      </td>
                      {activeBirdPopulation.data.periods.map((p) => (
                        <td key={p.key} className="py-2.5 px-2.5 text-center font-mono text-emerald-900">
                          {(activeBirdPopulation.data.totalByPeriod[p.key] || 0).toLocaleString('id-ID')}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-center font-mono text-emerald-950 text-sm">
                        {activeBirdPopulation.data.grandTotal.toLocaleString('id-ID')}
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
                  Musim Migrasi (Nov – Feb)
                </span>
              </div>
              <p className="text-[11px] text-rose-800 mt-1 leading-relaxed">
                Puncak kedatangan burung air migran (EAAF). Tingkatkan patroli mobile dispersal subuh/senja.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span>
                <span className="text-xs font-bold text-amber-900">Musim Pancaroba (Mar–Mei &amp; Sep–Okt)</span>
              </div>
              <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                Kawanan burung pipit &amp; layang-layang. Potong rumput airside maksimal 15–20 cm.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                  <Bird className="w-3.5 h-3.5" />
                  Musim Kemarau (Jun – Ags)
                </span>
              </div>
              <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">
                Satwa terkonsentrasi di drainase &amp; holding pond. Inspeksi jaring kolam retensi &amp; pantau raptor.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
