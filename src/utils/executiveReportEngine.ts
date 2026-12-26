import {
  ExecutiveMonthLockEntry,
  ExecutiveReportConfig,
  ExecutiveTarget2027Config,
  ManualMonthlyWSREntry,
  MonthlyReportDocument,
  OccurrenceReport,
  PatrolReport,
  WildlifeStrikeReport
} from '../types';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX,
  BIRD_SPECIES_MASTER,
  BirdSpeciesStats,
  MONTH_NAMES_INFO
} from '../data/wildlifePopulationAnalyticsData';
import type { AppLanguage } from '../i18n/types';
import { getNormalizedMonthIndex } from './dateUtils';
import { toNumber } from './monthlyExcelParser';
import { fmtDec, fmtInt, fmtYear } from './numberFormat';
import {
  DEFAULT_ACUAN_REGULASI,
  DEFAULT_KOP_NAMA_DIVISI,
  normalizeAcuanRegulasi,
  normalizeKopNamaDivisi
} from './corporateTextRules';
import {
  computeStrikeRateMetrics,
  computeUnbackedStrikeMonths,
  createDefaultStrikeRateSettings,
  DEFAULT_MOVEMENT_SOURCE,
  filterFinalStrikeReportsForPeriod,
  getStrikeCostTotal,
  hasMonthlyMovementsBreakdown,
  isCategoryConsideredDamaging,
  normalizeStrikeRateSettings,
  PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
  reconcileActiveSourceWithFinalReports,
  resolveMonthlyMovementDetail,
  resolvePeriodMovementFallback,
  resolveStrikeDamageCategory,
  StrikeReconciliationResult
} from './strikeRateEngine';

export const STATIC_SEED_DOC_IDS = new Set<string>([
  'monthly-2026-02-001',
  'monthly-2026-01-002',
  'monthly-2025-12-001',
  'monthly-2025-11-002',
  'monthly-2025-10-003'
]);

export type MonthPeriodStatus = 'FINAL' | 'BERJALAN' | 'BELUM_DIMULAI';

export interface ExecutiveMonthlyRow {
  year: number;
  monthIndex: number; // 0..11
  periodKey: string; // YYYY-MM
  monthName: string;
  monthShort: string;
  monthNameEn: string;
  monthShortEn: string;
  status: MonthPeriodStatus;
  isLocked: boolean;
  isCurrentPartial: boolean;
  hasOperationalData: boolean;
  hasMovementsData: boolean;
  totalStrike: number;
  strikeWithDamage: number;
  strikeConfirmedNoDamage: number;
  strikeDamageUnknown: number;
  confirmedStrikesCount: number;
  /** @deprecated Use strikeConfirmedNoDamage and strikeDamageUnknown; equals strikeConfirmedNoDamage */
  strikeNoDamage: number;
  totalOccurrence: number;
  totalPatroli: number;
  totalSatwa: number;
  aircraftArrivals: number;
  aircraftDepartures: number;
  aircraftMovements: number;
  aircraftMovementsSource: string;
  strikeRateRaw: number | null;
  strikeRatePer10kMovements: number | null;
  strikeRateDisplay: string;
  strikeDamageRateRaw: number | null;
  strikeDamageRatePer10kMovements: number | null;
  strikeDamageRateDisplay: string;
  strikeDamageRateShortDisplay: string;
  damagePercentageRaw: number | null;
  damagePercentageDisplay: string;
  confirmationCoverageText: string;
  strikeCostIdr: number;
  hasCostData: boolean;
  notes: string;
  statusBadgeLabel: string;
  season: 'migrasi' | 'pancaroba' | 'kemarau';
  seasonLabel: string;
  recommendedMitigation: string;
  dataSource: 'manual' | 'live' | 'baseline_2025' | 'empty';
}

export interface ExecutivePeriodSummary {
  strikes: number;
  damage: number;
  confirmedNoDamage: number;
  damageUnknown: number;
  confirmedStrikesCount: number;
  /** Equals confirmedNoDamage (never includes Damage Unknown) */
  noDamage: number;
  occurrences: number;
  patrols: number;
  birds: number;
  arrivals: number;
  departures: number;
  movements: number;
  withoutMonthlyBreakdown: boolean;
  movementSource: string;
  movementPeriodLabel?: string;
  strikeRateRaw: number | null;
  strikeRatePer10kMovements: number | null;
  strikeRateDisplay: string;
  strikeDamageRateRaw: number | null;
  strikeDamageRatePer10kMovements: number | null;
  strikeDamageRateDisplay: string;
  strikeDamageRateShortDisplay: string;
  damagePercentageRaw: number | null;
  damagePercentageDisplay: string;
  damagePercentageShortDisplay: string;
  confirmationCoverageText: string;
  totalCostIdr: number;
  hasCostData: boolean;
  costDisplay: string;
  hasCompleteMovements: boolean;
}

export interface ExecutiveMultiYearComparisonRow {
  monthIndex: number;
  monthName: string;
  monthShort: string;
  isPreBaseline2025: boolean;
  isDec2026Partial: boolean;
  hasOperationalData2026: boolean;
  status2026: MonthPeriodStatus;
  strikes2025: number | null;
  strikes2026: number;
  strikes2027Target: number;
  damage2025: number | null;
  damage2026: number;
  occurrences2025: number | null;
  occurrences2026: number;
  birds2025: number | null;
  birds2026: number;
  deltaStrikes26vs25: number | null;
  pctStrikes26vs25: number | null;
  deltaBirds26vs25: number | null;
  pctBirds26vs25: number | null;
  seasonLabel: string;
}

export interface ExecutiveSpeciesRow {
  id: string;
  namaIndonesia: string;
  namaLatin: string;
  kategoriRisiko: 'KRITIS' | 'TINGGI' | 'SEDANG' | 'RENDAH';
  bobotRataRataGram: number;
  perilakuFlocking: string;
  habitatUtama: string;
  populasi2025: number;
  populasi2026: number;
  strikes2025: number;
  strikes2026: number;
  sharePopulasi2026Pct: number;
  deskripsiMitigasi: string;
  isUnidentifiedBucket: boolean;
}

export interface ExecutiveIntegrityIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  details?: string;
}

export interface ExecutiveIntegrityResult {
  passed: boolean;
  errors: ExecutiveIntegrityIssue[];
  warnings: ExecutiveIntegrityIssue[];
  checksRun: number;
}

export interface ExecutiveReportDataset {
  yearNum: number;
  yearStr: string;
  asOfDate: Date;
  asOfIsoDate: string;
  asOfDisplay: string;
  asOfShortCutoff: string;
  isYearFinal: boolean;
  activePartialMonthIndex: number | null; // 11 when Dec is BERJALAN
  periodBadgeText: string;
  periodBannerTitle: string;
  ytdFormulaSubtext: {
    strikes: string;
    damage: string;
    noDamage: string;
    damageUnknown: string;
    occurrences: string;
    patrols: string;
    birds: string;
  };
  populationFootnote: string;
  showIndicativeProjection: boolean;
  spiDefinitionLabel: string;
  config: ExecutiveReportConfig;
  withoutMonthlyBreakdown: boolean;
  isDecWaitingMovements: boolean;
  strikeRateScopeNote?: string;
  reconciliation: StrikeReconciliationResult;

  // Section 1: Summary KPI Cards (YTD or Final)
  summaryCards: {
    totalStrike: number;
    strikeWithDamage: number;
    strikeConfirmedNoDamage: number;
    strikeDamageUnknown: number;
    confirmedStrikesCount: number;
    strikeNoDamage: number;
    totalOccurrence: number;
    totalPatroli: number;
    totalPopulasi: number;
    totalMovements: number;
    strikeRateStrikesNumerator: number;
    strikeRateMovementsDenominator: number;
    strikeRateRaw: number | null;
    strikeRatePer10kMovements: number | null;
    strikeRateDisplay: string;
    strikeDamageRateRaw: number | null;
    strikeDamageRatePer10kMovements: number | null;
    strikeDamageRateDisplay: string;
    damagePercentageRaw: number | null;
    damagePercentageDisplay: string;
    confirmationCoverageText: string;
    totalCostIdr: number;
    hasCostData: boolean;
    costDisplay: string;
    peakStrikeMonth: { monthName: string; value: number };
    peakBirdMonth: { monthName: string; value: number };
  };

  // Section 3: 12 Monthly Rows + Subtotals
  monthlyRows: ExecutiveMonthlyRow[];
  subtotalJanNov: ExecutivePeriodSummary;
  decemberRow: ExecutiveMonthlyRow;
  totalYtd: ExecutivePeriodSummary;
  indicativeDecProjection: {
    enabled: boolean;
    projectedDecStrikes: number | null;
    projectedDecOccurrences: number | null;
    projectedDecBirds: number | null;
    note: string;
  };

  // Section 4: Multi-Year Comparison (2025 Jul-Des vs 2026 vs 2027 Target SPI)
  rows2025: ExecutiveMonthlyRow[];
  comparisonRows: ExecutiveMultiYearComparisonRow[];
  sec4Subtotals: {
    julNov2025: ExecutivePeriodSummary;
    julNov2026: ExecutivePeriodSummary;
    dec2025: ExecutivePeriodSummary;
    dec2026: ExecutivePeriodSummary;
    total2025JulDec: ExecutivePeriodSummary;
    total2026Ytd: ExecutivePeriodSummary;
    deltaJulNovStrikes: number;
    pctJulNovStrikes: number | null;
    deltaJulNovBirds: number;
    pctJulNovBirds: number | null;
    targets2027: ExecutiveTarget2027Config;
  };

  // Section 5: Species Breakdown + Unidentified + Total
  speciesRows: ExecutiveSpeciesRow[];
  speciesTotals: {
    populasi2025: number;
    populasi2026: number;
    strikes2025: number;
    strikes2026: number;
  };

  // Integrity verification result
  integrity: ExecutiveIntegrityResult;
}

export const DEFAULT_TARGETS_2027: ExecutiveTarget2027Config = {
  strikesTarget: 24,
  damageTarget: 0,
  occurrencesTarget: 60,
  populationTarget: 4500,
  movementsTarget: 420000,
  strikeRateTarget: 0.57,
  documentSource: 'Rencana Kerja & SPI Unit WHU CGK 2027 (Dapat Diedit Admin)'
};

export const DEFAULT_SPI_DEFINITION =
  'SPI (Safety Performance Indicator): Indikator kuantitatif kinerja keselamatan operasional pengendalian bahaya satwa (ICAO Doc 9137 Part 3), meliputi batas kejadian strike per 10.000 pergerakan pesawat dan target pengendalian populasi tahunan.';

export function createDefaultExecutiveReportConfig(): ExecutiveReportConfig {
  return {
    id: 'executive_report_config',
    monthLocks: {},
    monthlyAircraftMovements: {},
    monthlyMovementDetails: {},
    periodMovementTotals: {},
    strikeRateSettings: createDefaultStrikeRateSettings(),
    movementAuditHistory: [],
    targets2027: { ...DEFAULT_TARGETS_2027 },
    spiDefinitionLabel: DEFAULT_SPI_DEFINITION,
    acuanRegulasi: DEFAULT_ACUAN_REGULASI,
    kopNamaDivisi: DEFAULT_KOP_NAMA_DIVISI,
    showIndicativeProjection: false,
    updatedAt: new Date().toISOString()
  };
}

export function normalizeExecutiveReportConfig(
  raw?: Partial<ExecutiveReportConfig> | null
): ExecutiveReportConfig {
  const base = createDefaultExecutiveReportConfig();
  if (!raw) return base;
  const targets = {
    ...base.targets2027,
    ...(raw.targets2027 || {})
  };
  const movements: Record<string, number[]> = {};
  if (raw.monthlyAircraftMovements) {
    Object.entries(raw.monthlyAircraftMovements).forEach(([y, arr]) => {
      if (Array.isArray(arr)) {
        movements[y] = Array.from({ length: 12 }, (_, idx) => Math.max(0, Math.round(Number(arr[idx]) || 0)));
      }
    });
  }
  const monthlyMovementDetails: ExecutiveReportConfig['monthlyMovementDetails'] = {};
  if (raw.monthlyMovementDetails) {
    Object.entries(raw.monthlyMovementDetails).forEach(([y, arr]) => {
      if (Array.isArray(arr)) {
        monthlyMovementDetails[y] = Array.from({ length: 12 }, (_, idx) => {
          const item = arr[idx];
          const arrivals = Math.max(0, Math.round(Number(item?.arrivals) || 0));
          const departures = Math.max(0, Math.round(Number(item?.departures) || 0));
          const fallbackTotal = movements[y]?.[idx] || 0;
          const total = arrivals + departures > 0 ? arrivals + departures : Math.max(0, Math.round(Number(item?.total) || 0), fallbackTotal);
          return {
            arrivals,
            departures,
            total,
            source: String(item?.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
            notes: item?.notes,
            updatedAt: item?.updatedAt,
            updatedBy: item?.updatedBy
          };
        });
        // Keep numeric array in sync with arrival+departure details
        movements[y] = monthlyMovementDetails[y].map((d) => d.total);
      }
    });
  }
  const periodMovementTotals: ExecutiveReportConfig['periodMovementTotals'] = {};
  if (raw.periodMovementTotals) {
    Object.entries(raw.periodMovementTotals).forEach(([y, rec]) => {
      if (rec) {
        const arrivals = rec.arrivals !== undefined ? Math.max(0, Math.round(Number(rec.arrivals) || 0)) : undefined;
        const departures = rec.departures !== undefined ? Math.max(0, Math.round(Number(rec.departures) || 0)) : undefined;
        const sumAd = (arrivals || 0) + (departures || 0);
        const totalMovements = sumAd > 0 ? sumAd : Math.max(0, Math.round(Number(rec.totalMovements) || 0));
        periodMovementTotals[y] = {
          year: y,
          totalMovements,
          arrivals,
          departures,
          source: String(rec.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
          label: String(rec.label || PERIOD_NO_MONTHLY_BREAKDOWN_LABEL).trim() || PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
          notes: rec.notes,
          updatedAt: rec.updatedAt,
          updatedBy: rec.updatedBy
        };
      }
    });
  }
  return {
    id: 'executive_report_config',
    monthLocks: raw.monthLocks || {},
    monthlyAircraftMovements: movements,
    monthlyMovementDetails,
    periodMovementTotals,
    strikeRateSettings: normalizeStrikeRateSettings(raw.strikeRateSettings),
    movementAuditHistory: Array.isArray(raw.movementAuditHistory) ? raw.movementAuditHistory : [],
    targets2027: {
      strikesTarget: Math.max(0, Math.round(Number(targets.strikesTarget) || 0)),
      damageTarget: Math.max(0, Math.round(Number(targets.damageTarget) || 0)),
      occurrencesTarget: Math.max(0, Math.round(Number(targets.occurrencesTarget) || 0)),
      populationTarget: Math.max(0, Math.round(Number(targets.populationTarget) || 0)),
      movementsTarget: Math.max(0, Math.round(Number(targets.movementsTarget) || 0)),
      strikeRateTarget: Math.max(0, Number(targets.strikeRateTarget) || 0),
      documentSource: String(targets.documentSource || DEFAULT_TARGETS_2027.documentSource).trim(),
      updatedAt: targets.updatedAt,
      updatedBy: targets.updatedBy
    },
    spiDefinitionLabel: String(raw.spiDefinitionLabel || DEFAULT_SPI_DEFINITION)
      .replace(/\(\s*ICAO Doc 9137\s*&\s*KP\s*326\s*\)/gi, `(${normalizeAcuanRegulasi(raw.acuanRegulasi)})`)
      .replace(/\s*[\/&,]?\s*KP\s*326/gi, '')
      .trim(),
    acuanRegulasi: normalizeAcuanRegulasi(raw.acuanRegulasi),
    kopNamaDivisi: normalizeKopNamaDivisi(raw.kopNamaDivisi),
    showIndicativeProjection: Boolean(raw.showIndicativeProjection),
    updatedAt: raw.updatedAt || base.updatedAt,
    updatedBy: raw.updatedBy
  };
}

const MONTH_NAMES_EN = [
  { short: 'Jan', full: 'January' },
  { short: 'Feb', full: 'February' },
  { short: 'Mar', full: 'March' },
  { short: 'Apr', full: 'April' },
  { short: 'May', full: 'May' },
  { short: 'Jun', full: 'June' },
  { short: 'Jul', full: 'July' },
  { short: 'Aug', full: 'August' },
  { short: 'Sep', full: 'September' },
  { short: 'Oct', full: 'October' },
  { short: 'Nov', full: 'November' },
  { short: 'Dec', full: 'December' }
];

function parseDateParts(dateStr?: string, createdAt?: string): { year: number; month: number; day: number; timestamp: number } | null {
  if (dateStr) {
    const isoMatch = dateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1], 10);
      const m = parseInt(isoMatch[2], 10) - 1;
      const d = parseInt(isoMatch[3], 10);
      const dt = new Date(y, m, d, 12, 0, 0);
      if (!isNaN(dt.getTime())) return { year: y, month: m, day: d, timestamp: dt.getTime() };
    }
    const dmyMatch = dateStr.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmyMatch) {
      const d = parseInt(dmyMatch[1], 10);
      const m = parseInt(dmyMatch[2], 10) - 1;
      const y = parseInt(dmyMatch[3], 10);
      const dt = new Date(y, m, d, 12, 0, 0);
      if (!isNaN(dt.getTime())) return { year: y, month: m, day: d, timestamp: dt.getTime() };
    }
    const yMatch = dateStr.match(/\b(20\d{2})\b/);
    const mIdx = getNormalizedMonthIndex(dateStr);
    if (yMatch && mIdx >= 0 && mIdx < 12) {
      const y = parseInt(yMatch[1], 10);
      const dayMatch = dateStr.match(/\b(\d{1,2})\b/);
      const d = dayMatch ? Math.min(31, Math.max(1, parseInt(dayMatch[1], 10))) : 15;
      const dt = new Date(y, mIdx, d, 12, 0, 0);
      return { year: y, month: mIdx, day: d, timestamp: dt.getTime() };
    }
  }
  if (createdAt) {
    const d = new Date(createdAt);
    if (!isNaN(d.getTime())) {
      return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), timestamp: d.getTime() };
    }
  }
  return null;
}

function normalizeSpeciesKey(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'UNIDENTIFIED';
  const lower = trimmed.toLowerCase();
  if (
    lower === '-' ||
    lower === 'n/a' ||
    lower === 'unknown' ||
    lower === 'tidak diketahui' ||
    lower === 'tidak teridentifikasi' ||
    lower === 'tidak teridentifikasi / lainnya' ||
    lower === 'lainnya'
  ) {
    return 'UNIDENTIFIED';
  }
  // Exact/partial match against master species catalog
  for (const sp of BIRD_SPECIES_MASTER) {
    const spLower = sp.namaIndonesia.toLowerCase();
    const latinLower = sp.namaLatin.toLowerCase();
    if (
      lower === spLower ||
      lower === latinLower ||
      lower.includes(spLower) ||
      spLower.includes(lower)
    ) {
      return sp.namaIndonesia;
    }
  }
  // Common aliases
  if (lower.includes('kuntul kerbau')) return 'Kuntul Kerbau';
  if (lower.includes('kuntul kecil') || lower === 'kuntul') return 'Kuntul Kecil';
  if (lower.includes('blekok')) return 'Blekok Sawah';
  if (lower.includes('bangau bluwok')) return 'Bangau Bluwok (Milky Stork)';
  if (lower.includes('bangau tongtong')) return 'Bangau Tongtong';
  if (lower.includes('elang bondol')) return 'Elang Bondol';
  if (lower.includes('alap-alap') || lower.includes('kestrel')) return 'Alap-alap Sapi';
  if (lower.includes('layang-layang')) return 'Layang-layang Api';
  if (lower.includes('walet')) return 'Walet Sapi';
  if (lower.includes('tekukur')) return 'Tekukur Biasa';
  if (lower.includes('dara laut')) return 'Dara Laut Kecil';
  if (lower.includes('trinil')) return 'Trinil Pantai';
  if (lower.includes('bondol') || lower.includes('pipit')) return 'Pipit / Bondol Peking';
  if (lower.includes('kareo') || lower.includes('ruak')) return 'Kareo Padi';
  if (lower.includes('cangak')) return 'Cangak Abu';
  if (lower.includes('pecuk')) return 'Pecuk Padi Hitam';
  return trimmed;
}

function getMitigationTextForMonth(monthIdx: number, isPreBaseline2025: boolean, lang: AppLanguage): string {
  if (isPreBaseline2025) {
    return lang === 'en'
      ? 'Pre-recording period (2025 baseline began July 2025).'
      : 'Periode pra-pencatatan (baseline 2025 dimulai Juli 2025).';
  }
  if (monthIdx <= 1 || monthIdx >= 10) {
    return lang === 'en'
      ? 'Intensify dawn/dusk dispersal patrols & pyrotechnics at holding pond (EAAF migration).'
      : 'Tingkatkan patroli dispersal subuh/senja & pyrotechnics di holding pond (Musim Migrasi EAAF).';
  }
  if (monthIdx >= 2 && monthIdx <= 4) {
    return lang === 'en'
      ? 'Patrol area grass mowing 15-20 cm & insect attractant mitigation (Transition season).'
      : 'Pemotongan rumput 15-20 cm & mitigasi serangga area patroli WHU (Musim Pancaroba).';
  }
  if (monthIdx >= 5 && monthIdx <= 7) {
    return lang === 'en'
      ? 'Retention pond netting inspection & water cannon deterrent (Dry season).'
      : 'Inspeksi jaring kolam retensi & water cannon deterrent (Musim Kemarau).';
  }
  return lang === 'en'
    ? 'Drainage ditch sediment clearing & approach corridor sweep (Late transition).'
    : 'Pembersihan sedimentasi parit drainase & pengawasan approach (Pancaroba Akhir).';
}

export interface BuildPeriodSummaryOptions {
  periodMovementTotalFallback?: number;
  periodMovementSource?: string;
  periodMovementArrivals?: number;
  periodMovementDepartures?: number;
  lang?: AppLanguage;
}

export function buildPeriodSummary(
  rows: ExecutiveMonthlyRow[],
  options: BuildPeriodSummaryOptions = {}
): ExecutivePeriodSummary {
  const lang: AppLanguage = options.lang || 'id';
  const strikes = rows.reduce((s, r) => s + r.totalStrike, 0);
  const damage = rows.reduce((s, r) => s + r.strikeWithDamage, 0);
  const confirmedNoDamage = rows.reduce((s, r) => s + r.strikeConfirmedNoDamage, 0);
  const damageUnknown = rows.reduce((s, r) => s + r.strikeDamageUnknown, 0);
  const confirmedStrikesCount = Math.min(strikes, damage + confirmedNoDamage);
  const occurrences = rows.reduce((s, r) => s + r.totalOccurrence, 0);
  const patrols = rows.reduce((s, r) => s + r.totalPatroli, 0);
  const birds = rows.reduce((s, r) => s + r.totalSatwa, 0);
  const rowMovements = rows.reduce((s, r) => s + r.aircraftMovements, 0);
  const rowArrivals = rows.reduce((s, r) => s + r.aircraftArrivals, 0);
  const rowDepartures = rows.reduce((s, r) => s + r.aircraftDepartures, 0);
  const totalCostIdr = rows.reduce((s, r) => s + r.strikeCostIdr, 0);
  const hasAnyCostRecord = rows.some((r) => r.hasCostData) || totalCostIdr > 0;

  const fallbackTotal = Math.max(0, Math.round(Number(options.periodMovementTotalFallback) || 0));
  const withoutMonthlyBreakdown = rowMovements <= 0 && fallbackTotal > 0;
  const movements = rowMovements > 0 ? rowMovements : fallbackTotal;
  const arrivals = rowMovements > 0 ? rowArrivals : Math.max(0, Math.round(Number(options.periodMovementArrivals) || 0));
  const departures = rowMovements > 0 ? rowDepartures : Math.max(0, Math.round(Number(options.periodMovementDepartures) || 0));

  const activeRows = rows.filter((r) => r.status !== 'BELUM_DIMULAI' && (r.hasOperationalData || r.totalStrike > 0));
  const hasCompleteMovements =
    withoutMonthlyBreakdown || (activeRows.length > 0 && activeRows.every((r) => r.aircraftMovements > 0));

  const computed = computeStrikeRateMetrics({
    totalStrikes: strikes,
    damagingStrikes: damage,
    confirmedNoDamageStrikes: confirmedNoDamage,
    damageUnknownStrikes: damageUnknown,
    aircraftMovements: movements,
    totalCostIdr,
    hasAnyCostRecord,
    lang
  });

  return {
    strikes,
    damage,
    confirmedNoDamage,
    damageUnknown,
    confirmedStrikesCount,
    noDamage: confirmedNoDamage,
    occurrences,
    patrols,
    birds,
    arrivals,
    departures,
    movements,
    withoutMonthlyBreakdown,
    movementSource:
      options.periodMovementSource ||
      rows.find((r) => r.aircraftMovements > 0)?.aircraftMovementsSource ||
      DEFAULT_MOVEMENT_SOURCE,
    movementPeriodLabel: withoutMonthlyBreakdown ? PERIOD_NO_MONTHLY_BREAKDOWN_LABEL : undefined,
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
    hasCompleteMovements
  };
}

export interface BuildExecutiveReportInput {
  yearNum?: number;
  asOfDate?: Date;
  patrols?: PatrolReport[];
  occurrences?: OccurrenceReport[];
  strikes?: WildlifeStrikeReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  manualEntries?: Record<number, ManualMonthlyWSREntry>;
  manualEntries2025?: Record<number, ManualMonthlyWSREntry>;
  config?: Partial<ExecutiveReportConfig> | null;
  lang?: AppLanguage;
}

export function validateExecutiveReportDataset(
  dataset: Omit<ExecutiveReportDataset, 'integrity'>
): ExecutiveIntegrityResult {
  const errors: ExecutiveIntegrityIssue[] = [];
  const warnings: ExecutiveIntegrityIssue[] = [];
  let checksRun = 0;

  const { summaryCards, monthlyRows, totalYtd, comparisonRows, sec4Subtotals, speciesRows, speciesTotals, yearStr } =
    dataset;

  // 1. Monthly sum === YTD Total
  checksRun++;
  const monthSumStrike = monthlyRows.reduce((s, r) => s + r.totalStrike, 0);
  const monthSumDamage = monthlyRows.reduce((s, r) => s + r.strikeWithDamage, 0);
  const monthSumConfirmedNoDmg = monthlyRows.reduce((s, r) => s + r.strikeConfirmedNoDamage, 0);
  const monthSumUnknownDmg = monthlyRows.reduce((s, r) => s + r.strikeDamageUnknown, 0);
  const monthSumOcc = monthlyRows.reduce((s, r) => s + r.totalOccurrence, 0);
  const monthSumPatrol = monthlyRows.reduce((s, r) => s + r.totalPatroli, 0);
  const monthSumBirds = monthlyRows.reduce((s, r) => s + r.totalSatwa, 0);

  if (
    monthSumStrike !== totalYtd.strikes ||
    monthSumDamage !== totalYtd.damage ||
    monthSumConfirmedNoDmg !== totalYtd.confirmedNoDamage ||
    monthSumUnknownDmg !== totalYtd.damageUnknown ||
    monthSumOcc !== totalYtd.occurrences ||
    monthSumPatrol !== totalYtd.patrols ||
    monthSumBirds !== totalYtd.birds
  ) {
    errors.push({
      code: 'CHK_MONTH_SUM_EQ_YTD',
      severity: 'error',
      message: `Penjumlahan 12 bulan Bagian 3 tidak sama dengan baris TOTAL YTD ${yearStr}.`,
      details: `Strike ${monthSumStrike} vs ${totalYtd.strikes}, WHR ${monthSumOcc} vs ${totalYtd.occurrences}, Pop ${monthSumBirds} vs ${totalYtd.birds}`
    });
  }

  // 2. KPI Summary Cards === Sec 3 Total YTD
  checksRun++;
  if (
    summaryCards.totalStrike !== totalYtd.strikes ||
    summaryCards.strikeWithDamage !== totalYtd.damage ||
    summaryCards.strikeConfirmedNoDamage !== totalYtd.confirmedNoDamage ||
    summaryCards.strikeDamageUnknown !== totalYtd.damageUnknown ||
    summaryCards.totalOccurrence !== totalYtd.occurrences ||
    summaryCards.totalPatroli !== totalYtd.patrols ||
    summaryCards.totalPopulasi !== totalYtd.birds
  ) {
    errors.push({
      code: 'CHK_CARDS_EQ_SEC3',
      severity: 'error',
      message: 'Kartu ringkasan (Bagian 1) tidak konsisten dengan total Bagian 3.',
      details: `Kartu: Strike=${summaryCards.totalStrike}, WHR=${summaryCards.totalOccurrence}, Patroli=${summaryCards.totalPatroli}, Pop=${summaryCards.totalPopulasi}`
    });
  }

  // 3. Sec 4 Total 2026 === Sec 3 Total YTD (and Sec 4 monthly sums === Sec 4 total)
  checksRun++;
  const sec4SumStrike2026 = comparisonRows.reduce((s, r) => s + r.strikes2026, 0);
  const sec4SumOcc2026 = comparisonRows.reduce((s, r) => s + r.occurrences2026, 0);
  const sec4SumBirds2026 = comparisonRows.reduce((s, r) => s + r.birds2026, 0);
  if (
    sec4Subtotals.total2026Ytd.strikes !== totalYtd.strikes ||
    sec4Subtotals.total2026Ytd.occurrences !== totalYtd.occurrences ||
    sec4Subtotals.total2026Ytd.birds !== totalYtd.birds ||
    sec4Subtotals.total2026Ytd.damage !== totalYtd.damage ||
    sec4SumStrike2026 !== totalYtd.strikes ||
    sec4SumOcc2026 !== totalYtd.occurrences ||
    sec4SumBirds2026 !== totalYtd.birds
  ) {
    errors.push({
      code: 'CHK_SEC4_EQ_SEC3',
      severity: 'error',
      message: `Total ${yearStr} pada Bagian 4 tidak sama dengan total Bagian 3 pada periode yang sama.`,
      details: `Bagian 4 Strike=${sec4Subtotals.total2026Ytd.strikes} (baris=${sec4SumStrike2026}) vs Bagian 3=${totalYtd.strikes}`
    });
  }

  // 4. Ada Damage + Terkonfirmasi No Damage + Damage Unknown === Total Strike on every row & total
  checksRun++;
  const badSplitRow = monthlyRows.find(
    (r) =>
      r.strikeWithDamage < 0 ||
      r.strikeConfirmedNoDamage < 0 ||
      r.strikeDamageUnknown < 0 ||
      r.strikeWithDamage + r.strikeConfirmedNoDamage + r.strikeDamageUnknown !== r.totalStrike
  );
  if (
    badSplitRow ||
    totalYtd.damage + totalYtd.confirmedNoDamage + totalYtd.damageUnknown !== totalYtd.strikes
  ) {
    errors.push({
      code: 'CHK_DAMAGE_SPLIT',
      severity: 'error',
      message: 'Penjumlahan Strike Ada Kerusakan + No Damage + Damage Unknown tidak sama dengan Total Strike.',
      details: badSplitRow
        ? `${badSplitRow.monthName}: ${badSplitRow.strikeWithDamage} + ${badSplitRow.strikeConfirmedNoDamage} + ${badSplitRow.strikeDamageUnknown} != ${badSplitRow.totalStrike}`
        : `${totalYtd.damage} + ${totalYtd.confirmedNoDamage} + ${totalYtd.damageUnknown} != ${totalYtd.strikes}`
    });
  }

  // 5. Species Population & Strikes === Period Totals (via explicit unidentified bucket)
  checksRun++;
  const spSumPop2026 = speciesRows.reduce((s, sp) => s + sp.populasi2026, 0);
  const spSumStrikes2026 = speciesRows.reduce((s, sp) => s + sp.strikes2026, 0);
  const spSumPop2025 = speciesRows.reduce((s, sp) => s + sp.populasi2025, 0);
  const spSumStrikes2025 = speciesRows.reduce((s, sp) => s + sp.strikes2025, 0);

  if (
    spSumPop2026 !== totalYtd.birds ||
    speciesTotals.populasi2026 !== totalYtd.birds ||
    spSumPop2025 !== sec4Subtotals.total2025JulDec.birds ||
    speciesTotals.populasi2025 !== sec4Subtotals.total2025JulDec.birds
  ) {
    errors.push({
      code: 'CHK_SPECIES_RECONCILE_POP',
      severity: 'error',
      message: `Jumlah populasi per spesies Bagian 5 tidak sama dengan total periode Bagian 3.`,
      details: `${yearStr}: Spesies=${spSumPop2026} vs Total=${totalYtd.birds}; 2025: Spesies=${spSumPop2025} vs Total=${sec4Subtotals.total2025JulDec.birds}`
    });
  }

  checksRun++;
  if (
    spSumStrikes2026 !== totalYtd.strikes ||
    speciesTotals.strikes2026 !== totalYtd.strikes ||
    spSumStrikes2025 !== sec4Subtotals.total2025JulDec.strikes ||
    speciesTotals.strikes2025 !== sec4Subtotals.total2025JulDec.strikes
  ) {
    errors.push({
      code: 'CHK_SPECIES_RECONCILE_STRIKE',
      severity: 'error',
      message: `Jumlah strike per spesies Bagian 5 tidak sama dengan total strike periode Bagian 3.`,
      details: `${yearStr}: Spesies=${spSumStrikes2026} vs Total=${totalYtd.strikes}; 2025: Spesies=${spSumStrikes2025} vs Total=${sec4Subtotals.total2025JulDec.strikes}`
    });
  }

  // Warnings (Admin notices — do NOT fail data consistency)
  const targetPop2027 = sec4Subtotals.targets2027.populationTarget;
  if (totalYtd.birds > 0 && targetPop2027 > totalYtd.birds) {
    warnings.push({
      code: 'WARN_2027_POP_TARGET_HIGHER',
      severity: 'warning',
      message: `Target populasi 2027 (${fmtInt(targetPop2027)} ekor) lebih tinggi dari populasi aktual periode berjalan ${yearStr} (${fmtInt(totalYtd.birds)} ekor). Tinjau target SPI 2027 atau cantumkan justifikasi pada referensi dokumen.`
    });
  }

  const monthsMissingMovements = monthlyRows.filter(
    (r) =>
      r.status !== 'BELUM_DIMULAI' &&
      (r.hasOperationalData || r.isCurrentPartial) &&
      r.aircraftMovements <= 0
  );
  if (monthsMissingMovements.length > 0 && !dataset.withoutMonthlyBreakdown) {
    warnings.push({
      code: 'WARN_MOVEMENTS_MISSING',
      severity: 'warning',
      message: `Data pergerakan pesawat belum terisi untuk: ${monthsMissingMovements.map((m) => m.monthShort).join(', ')}. Strike Rate bulan terkait ditampilkan "—".`
    });
  }

  if (dataset.reconciliation && !dataset.reconciliation.matches && dataset.reconciliation.warningMessage) {
    warnings.push({
      code: 'WARN_RECONCILIATION_MISMATCH',
      severity: 'warning',
      message: dataset.reconciliation.warningMessage
    });
  }

  const unidentifiedRow = speciesRows.find((r) => r.isUnidentifiedBucket);
  if (unidentifiedRow && totalYtd.birds > 0 && unidentifiedRow.populasi2026 > 0) {
    warnings.push({
      code: 'INFO_UNIDENTIFIED_SPECIES',
      severity: 'warning',
      message: `${fmtInt(unidentifiedRow.populasi2026)} ekor & ${fmtInt(unidentifiedRow.strikes2026)} strike pada ${yearStr} berasal dari rekap bulanan tanpa rincian spesies dan dimasukkan ke baris "Tidak teridentifikasi / lainnya".`
    });
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    checksRun
  };
}

/**
 * Single Source of Truth Engine for WHU CGK Executive Wildlife Hazard Control Report.
 * Drives Dashboard KPI cards, Charts, Monthly Table (Sec 3), Multi-Year Comparison (Sec 4),
 * Species Matrix (Sec 5), Excel Export, and Vector Corporate PDF Export.
 */
export function buildExecutiveReportDataset(input: BuildExecutiveReportInput = {}): ExecutiveReportDataset {
  const yearNum = Number(input.yearNum) || 2026;
  const yearStr = fmtYear(yearNum);
  const asOfDate = input.asOfDate ? new Date(input.asOfDate) : new Date();
  const lang: AppLanguage = input.lang || 'id';
  const config = normalizeExecutiveReportConfig(input.config);

  const strikes = input.strikes || [];
  const occurrences = input.occurrences || [];
  const patrols = input.patrols || [];
  const monthlyDocuments = input.monthlyDocuments || [];

  const asOfYear = asOfDate.getFullYear();
  const asOfMonth = asOfDate.getMonth();
  const asOfDay = asOfDate.getDate();
  const asOfEndOfDay = new Date(asOfYear, asOfMonth, asOfDay, 23, 59, 59, 999).getTime();
  const asOfIsoDate = `${asOfYear}-${String(asOfMonth + 1).padStart(2, '0')}-${String(asOfDay).padStart(2, '0')}`;
  const asOfShortMonth = MONTH_NAMES_INFO[asOfMonth]?.short || 'Des';
  const asOfShortCutoff = `${asOfDay} ${asOfShortMonth}`;
  const asOfDisplay = `${asOfDay} ${MONTH_NAMES_INFO[asOfMonth]?.full || 'Desember'} ${asOfYear}`;

  const strikeRateSettings = config.strikeRateSettings || createDefaultStrikeRateSettings();

  interface LiveBucket {
    strikes: number;
    damage: number;
    confirmedNoDamage: number;
    damageUnknown: number;
    strikeCostIdr: number;
    hasCostData: boolean;
    occurrences: number;
    patrols: number;
    birds: number;
    speciesPop: Record<string, number>;
    speciesStrikes: Record<string, number>;
  }

  const buckets = new Map<string, LiveBucket>();
  const getBucket = (y: number, mIdx: number): LiveBucket => {
    const key = `${y}-${String(mIdx + 1).padStart(2, '0')}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        strikes: 0,
        damage: 0,
        confirmedNoDamage: 0,
        damageUnknown: 0,
        strikeCostIdr: 0,
        hasCostData: false,
        occurrences: 0,
        patrols: 0,
        birds: 0,
        speciesPop: {},
        speciesStrikes: {}
      };
      buckets.set(key, b);
    }
    return b;
  };

  // Tally live Strike records (filtered <= asOfEndOfDay, excluding drafts & test data)
  strikes.forEach((s) => {
    if (s.isDraft || s.isTestData) return;
    const parsed = parseDateParts(s.hariTanggal, s.createdAt);
    if (!parsed || parsed.timestamp > asOfEndOfDay) return;
    const b = getBucket(parsed.year, parsed.month);
    b.strikes += 1;
    const cat = resolveStrikeDamageCategory(s);
    if (isCategoryConsideredDamaging(cat, strikeRateSettings.damagingCategories)) {
      b.damage += 1;
    } else if (cat === 'No Damage') {
      b.confirmedNoDamage += 1;
    } else {
      b.damageUnknown += 1;
    }
    const cost = getStrikeCostTotal(s.strikeCost);
    if (cost > 0 || s.strikeCost?.tervalidasi) {
      b.strikeCostIdr += cost;
      b.hasCostData = true;
    }
    const spKey = normalizeSpeciesKey(s.jenisWildlife);
    b.speciesStrikes[spKey] = (b.speciesStrikes[spKey] || 0) + 1;
  });

  // Tally live Occurrence records (filtered <= asOfEndOfDay)
  // Note: Population counts in Section 3/5 strictly come from Patrol observations (WOR)
  // per populationFootnote, so WHR jumlahSatwa must not inflate speciesPop beyond totalYtd.birds.
  occurrences.forEach((o) => {
    if (o.isDraft || o.isTestData) return;
    const parsed = parseDateParts(o.hariTanggal, o.createdAt);
    if (!parsed || parsed.timestamp > asOfEndOfDay) return;
    const b = getBucket(parsed.year, parsed.month);
    b.occurrences += 1;
  });

  // Tally live Patrol records (filtered <= asOfEndOfDay)
  patrols.forEach((p) => {
    if (p.isDraft || p.isTestData) return;
    const parsed = parseDateParts(p.hariTanggal, p.createdAt);
    if (!parsed || parsed.timestamp > asOfEndOfDay) return;
    const b = getBucket(parsed.year, parsed.month);
    b.patrols += 1;
    let sumFindings = 0;
    const legacyFindings = p.temuanSatwa || [];
    if (legacyFindings.length > 0) {
      legacyFindings.forEach((ts) => {
        const cnt = Math.max(0, Number(ts.jumlah) || 0);
        if (cnt > 0) {
          sumFindings += cnt;
          const spKey = normalizeSpeciesKey(ts.spesies);
          b.speciesPop[spKey] = (b.speciesPop[spKey] || 0) + cnt;
        }
      });
    } else {
      (p.zoneFindings || []).forEach((zf) => {
        const cnt = Math.max(0, Number(zf.count) || 0);
        if (cnt > 0) {
          sumFindings += cnt;
          const spKey = normalizeSpeciesKey(zf.speciesNama);
          b.speciesPop[spKey] = (b.speciesPop[spKey] || 0) + cnt;
        }
      });
    }
    const declaredPop = Math.max(0, Number(p.totalPopulasiTeramati) || 0);
    b.birds += Math.max(declaredPop, sumFindings);
    if (declaredPop > sumFindings) {
      b.speciesPop['UNIDENTIFIED'] = (b.speciesPop['UNIDENTIFIED'] || 0) + (declaredPop - sumFindings);
    }
  });

  // Integrate real uploaded MonthlyReportDocuments (skip static seed stubs!)
  monthlyDocuments.forEach((doc) => {
    if (STATIC_SEED_DOC_IDS.has(doc.id)) return;
    if (doc.monthlyBreakdown && doc.monthlyBreakdown.length > 0) {
      doc.monthlyBreakdown.forEach((mb) => {
        const mbYear = Number(mb.tahun) || yearNum;
        const mbMonthIdx =
          mb.bulanIndex !== undefined && mb.bulanIndex >= 0
            ? mb.bulanIndex
            : getNormalizedMonthIndex(mb.bulan);
        if (mbMonthIdx >= 0 && mbMonthIdx < 12) {
          const b = getBucket(mbYear, mbMonthIdx);
          if (mb.totalStrike !== undefined) b.strikes = Math.max(b.strikes, mb.totalStrike);
          if (mb.strikeWithDamage !== undefined) b.damage = Math.max(b.damage, mb.strikeWithDamage);
          // Rebalance unverified remainder so confirmedNoDamage + damage + damageUnknown === strikes
          const rem = Math.max(0, b.strikes - b.damage - b.confirmedNoDamage);
          b.damageUnknown = rem;
          if (mb.totalOccurrence !== undefined) b.occurrences = Math.max(b.occurrences, mb.totalOccurrence);
          if (mb.totalSatwa !== undefined) b.birds = Math.max(b.birds, mb.totalSatwa);
          if (mb.totalPatroli !== undefined) b.patrols = Math.max(b.patrols, mb.totalPatroli);
        }
      });
    }

    if (doc.birdPopulationData && doc.birdPopulationData.species?.length > 0) {
      doc.birdPopulationData.species.forEach((sp) => {
        const spKey = normalizeSpeciesKey(sp.namaSpesies);
        if (sp.countsByPeriod) {
          Object.entries(sp.countsByPeriod).forEach(([periodKey, count]) => {
            const [yStr, mStr] = periodKey.split('-');
            const y = parseInt(yStr, 10);
            const m = parseInt(mStr, 10) - 1;
            if (!isNaN(y) && !isNaN(m) && m >= 0 && m < 12 && count > 0) {
              const b = getBucket(y, m);
              b.speciesPop[spKey] = (b.speciesPop[spKey] || 0) + count;
            }
          });
        }
      });
    }

    const docYear = Number(doc.periodeTahun) || yearNum;
    const monthIdx = getNormalizedMonthIndex(doc.periodeBulan);
    if (monthIdx >= 0 && monthIdx < 12) {
      const b = getBucket(docYear, monthIdx);
      if (doc.totalStrikeBulanIni !== undefined) b.strikes = Math.max(b.strikes, doc.totalStrikeBulanIni);
      if (doc.strikeWithDamageBulanIni !== undefined) b.damage = Math.max(b.damage, doc.strikeWithDamageBulanIni);
      b.damageUnknown = Math.max(0, b.strikes - b.damage - b.confirmedNoDamage);
      if (doc.totalOccurrenceBulanIni !== undefined) b.occurrences = Math.max(b.occurrences, doc.totalOccurrenceBulanIni);
      if (doc.totalSatwaBulanIni !== undefined) b.birds = Math.max(b.birds, doc.totalSatwaBulanIni);
      if (doc.totalPatroliBulanIni !== undefined) b.patrols = Math.max(b.patrols, doc.totalPatroliBulanIni);
    }
  });

  // Resolve month status helper
  const resolveMonthStatus = (targetYear: number, mIdx: number): { status: MonthPeriodStatus; isLocked: boolean } => {
    const periodKey = `${targetYear}-${String(mIdx + 1).padStart(2, '0')}`;
    const lockEntry: ExecutiveMonthLockEntry | undefined = config.monthLocks[periodKey];
    const isLocked = Boolean(lockEntry?.locked);
    if (targetYear < asOfYear) {
      return { status: 'FINAL', isLocked: true };
    }
    if (targetYear > asOfYear) {
      return { status: 'BELUM_DIMULAI', isLocked: false };
    }
    if (mIdx < asOfMonth) {
      return { status: 'FINAL', isLocked: isLocked || true };
    }
    if (mIdx === asOfMonth) {
      return isLocked ? { status: 'FINAL', isLocked: true } : { status: 'BERJALAN', isLocked: false };
    }
    return { status: 'BELUM_DIMULAI', isLocked: false };
  };

  // Helper to resolve confirmed vs unknown damage split for a manual entry
  const resolveManualDamageSplit = (
    manual: ManualMonthlyWSREntry,
    totalStrike: number,
    strikeWithDamage: number
  ) => {
    const hasExplicitNoDamage = manual.confirmedNoDamage !== undefined;
    const confirmedNoDamage = hasExplicitNoDamage
      ? Math.min(Math.max(0, totalStrike - strikeWithDamage), toNumber(manual.confirmedNoDamage))
      : 0;
    const explicitUnknown =
      manual.damageUnknown !== undefined ? toNumber(manual.damageUnknown) : undefined;
    const damageUnknown =
      explicitUnknown !== undefined && hasExplicitNoDamage
        ? Math.min(Math.max(0, totalStrike - strikeWithDamage - confirmedNoDamage), explicitUnknown)
        : Math.max(0, totalStrike - strikeWithDamage - confirmedNoDamage);
    return { confirmedNoDamage, damageUnknown };
  };

  // Build 12 monthly rows for 2025 (Official Jul-Dec Baseline or real uploaded/manual 2025)
  const build2025Rows = (): ExecutiveMonthlyRow[] => {
    return MONTH_NAMES_INFO.map((mInfo, idx) => {
      const mEn = MONTH_NAMES_EN[idx];
      const periodKey = `2025-${String(idx + 1).padStart(2, '0')}`;
      const isPreBaseline = idx < BASELINE_2025_START_MONTH_INDEX;
      const base = BASELINE_2025_DATA[idx];
      const live = buckets.get(periodKey);
      const manual = input.manualEntries2025?.[idx];

      const manualHasVal = Boolean(
        manual &&
          (toNumber(manual.totalStrike) > 0 ||
            toNumber(manual.strikeWithDamage) > 0 ||
            toNumber(manual.confirmedNoDamage) > 0 ||
            toNumber(manual.totalOccurrence) > 0 ||
            toNumber(manual.totalPatroli) > 0 ||
            toNumber(manual.totalSatwa) > 0)
      );
      const liveHasVal = Boolean(
        live && (live.strikes > 0 || live.occurrences > 0 || live.birds > 0 || live.patrols > 0)
      );

      let totalStrike = 0;
      let strikeWithDamage = 0;
      let strikeConfirmedNoDamage = 0;
      let strikeDamageUnknown = 0;
      let strikeCostIdr = 0;
      let hasCostData = false;
      let totalOccurrence = 0;
      let totalPatroli = 0;
      let totalSatwa = 0;
      let dataSource: ExecutiveMonthlyRow['dataSource'] = 'empty';

      if (manualHasVal && manual) {
        totalStrike = toNumber(manual.totalStrike);
        strikeWithDamage = Math.min(totalStrike, toNumber(manual.strikeWithDamage));
        const split = resolveManualDamageSplit(manual, totalStrike, strikeWithDamage);
        strikeConfirmedNoDamage = split.confirmedNoDamage;
        strikeDamageUnknown = split.damageUnknown;
        strikeCostIdr = toNumber(manual.strikeCostIdr);
        hasCostData = strikeCostIdr > 0;
        totalOccurrence = toNumber(manual.totalOccurrence);
        totalPatroli = toNumber(manual.totalPatroli);
        totalSatwa = toNumber(manual.totalSatwa);
        dataSource = 'manual';
      } else if (liveHasVal && live) {
        totalStrike = live.strikes;
        strikeWithDamage = Math.min(totalStrike, live.damage);
        strikeConfirmedNoDamage = Math.min(
          Math.max(0, totalStrike - strikeWithDamage),
          live.confirmedNoDamage
        );
        strikeDamageUnknown = Math.max(0, totalStrike - strikeWithDamage - strikeConfirmedNoDamage);
        strikeCostIdr = live.strikeCostIdr;
        hasCostData = live.hasCostData;
        totalOccurrence = live.occurrences;
        totalPatroli = live.patrols;
        totalSatwa = live.birds;
        dataSource = 'live';
      } else if (!isPreBaseline) {
        totalStrike = base.strikes;
        strikeWithDamage = base.damage;
        strikeConfirmedNoDamage = 0;
        strikeDamageUnknown = Math.max(0, totalStrike - strikeWithDamage);
        totalOccurrence = base.occurrences;
        totalPatroli = 0;
        totalSatwa = base.birds;
        dataSource = 'baseline_2025';
      }

      const movDetail = resolveMonthlyMovementDetail(
        config,
        '2025',
        idx,
        isPreBaseline ? 0 : base.movements
      );
      const aircraftMovements = movDetail.total;

      const computed = computeStrikeRateMetrics({
        totalStrikes: totalStrike,
        damagingStrikes: strikeWithDamage,
        confirmedNoDamageStrikes: strikeConfirmedNoDamage,
        damageUnknownStrikes: strikeDamageUnknown,
        aircraftMovements,
        totalCostIdr: strikeCostIdr,
        hasAnyCostRecord: hasCostData,
        lang
      });

      return {
        year: 2025,
        monthIndex: idx,
        periodKey,
        monthName: mInfo.full,
        monthShort: mInfo.short,
        monthNameEn: mEn.full,
        monthShortEn: mEn.short,
        status: isPreBaseline ? 'BELUM_DIMULAI' : 'FINAL',
        isLocked: !isPreBaseline,
        isCurrentPartial: false,
        hasOperationalData: !isPreBaseline || totalStrike > 0 || totalOccurrence > 0 || totalSatwa > 0,
        hasMovementsData: aircraftMovements > 0,
        totalStrike,
        strikeWithDamage,
        strikeConfirmedNoDamage,
        strikeDamageUnknown,
        confirmedStrikesCount: computed.confirmedStrikesCount,
        strikeNoDamage: strikeConfirmedNoDamage,
        totalOccurrence,
        totalPatroli,
        totalSatwa,
        aircraftArrivals: movDetail.arrivals,
        aircraftDepartures: movDetail.departures,
        aircraftMovements,
        aircraftMovementsSource: movDetail.source,
        strikeRateRaw: computed.strikeRateRaw,
        strikeRatePer10kMovements:
          computed.strikeRateRaw !== null ? Number(computed.strikeRateRaw.toFixed(2)) : null,
        strikeRateDisplay: isPreBaseline ? '-' : computed.strikeRateDisplay,
        strikeDamageRateRaw: computed.strikeDamageRateRaw,
        strikeDamageRatePer10kMovements:
          computed.strikeDamageRateRaw !== null ? Number(computed.strikeDamageRateRaw.toFixed(2)) : null,
        strikeDamageRateDisplay: isPreBaseline ? '-' : computed.strikeDamageRateDisplay,
        strikeDamageRateShortDisplay: isPreBaseline ? '-' : computed.strikeDamageRateShortDisplay,
        damagePercentageRaw: computed.damagePercentageRaw,
        damagePercentageDisplay: isPreBaseline ? '-' : computed.damagePercentageDisplay,
        confirmationCoverageText: computed.confirmationCoverageText,
        strikeCostIdr,
        hasCostData,
        notes: isPreBaseline
          ? 'Pra-pencatatan (Baseline 2025 mulai Juli)'
          : manual?.notes?.trim() || 'Baseline resmi Jul-Des 2025',
        statusBadgeLabel: isPreBaseline ? 'Pra-baseline' : 'Final',
        season: mInfo.season,
        seasonLabel: mInfo.seasonLabel,
        recommendedMitigation: getMitigationTextForMonth(idx, isPreBaseline, lang),
        dataSource
      };
    });
  };

  // Build 12 monthly rows for target year (2026) — ZERO hardcoded 2026 fallback
  const buildTargetYearRows = (): ExecutiveMonthlyRow[] => {
    return MONTH_NAMES_INFO.map((mInfo, idx) => {
      const mEn = MONTH_NAMES_EN[idx];
      const periodKey = `${yearNum}-${String(idx + 1).padStart(2, '0')}`;
      const { status, isLocked } = resolveMonthStatus(yearNum, idx);
      const isCurrentPartial = status === 'BERJALAN';

      const manual = input.manualEntries?.[idx];
      const live = buckets.get(periodKey);

      const manualHasVal = Boolean(
        manual &&
          (toNumber(manual.totalStrike) > 0 ||
            toNumber(manual.strikeWithDamage) > 0 ||
            toNumber(manual.confirmedNoDamage) > 0 ||
            toNumber(manual.totalOccurrence) > 0 ||
            toNumber(manual.totalPatroli) > 0 ||
            toNumber(manual.totalSatwa) > 0)
      );
      const liveHasVal = Boolean(
        live && (live.strikes > 0 || live.damage > 0 || live.occurrences > 0 || live.patrols > 0 || live.birds > 0)
      );

      let totalStrike = 0;
      let strikeWithDamage = 0;
      let strikeConfirmedNoDamage = 0;
      let strikeDamageUnknown = 0;
      let strikeCostIdr = 0;
      let hasCostData = false;
      let totalOccurrence = 0;
      let totalPatroli = 0;
      let totalSatwa = 0;
      let dataSource: ExecutiveMonthlyRow['dataSource'] = 'empty';
      let notes = '';

      if (manualHasVal && manual) {
        totalStrike = toNumber(manual.totalStrike);
        strikeWithDamage = Math.min(totalStrike, toNumber(manual.strikeWithDamage));
        const split = resolveManualDamageSplit(manual, totalStrike, strikeWithDamage);
        strikeConfirmedNoDamage = split.confirmedNoDamage;
        strikeDamageUnknown = split.damageUnknown;
        strikeCostIdr = toNumber(manual.strikeCostIdr);
        hasCostData = strikeCostIdr > 0 || Boolean(live?.hasCostData);
        if (strikeCostIdr <= 0 && live?.strikeCostIdr) {
          strikeCostIdr = live.strikeCostIdr;
        }
        totalOccurrence = toNumber(manual.totalOccurrence);
        totalPatroli = toNumber(manual.totalPatroli);
        totalSatwa = toNumber(manual.totalSatwa);
        dataSource = 'manual';
        notes = (manual.notes || '').trim();
      } else if (liveHasVal && live) {
        totalStrike = live.strikes;
        strikeWithDamage = Math.min(totalStrike, live.damage);
        strikeConfirmedNoDamage = Math.min(
          Math.max(0, totalStrike - strikeWithDamage),
          live.confirmedNoDamage
        );
        strikeDamageUnknown = Math.max(0, totalStrike - strikeWithDamage - strikeConfirmedNoDamage);
        strikeCostIdr = live.strikeCostIdr;
        hasCostData = live.hasCostData;
        totalOccurrence = live.occurrences;
        totalPatroli = live.patrols;
        totalSatwa = live.birds;
        dataSource = 'live';
      } else if (manual?.notes?.trim()) {
        notes = manual.notes.trim();
      }

      const hasOperationalData =
        totalStrike > 0 ||
        strikeWithDamage > 0 ||
        totalOccurrence > 0 ||
        totalPatroli > 0 ||
        totalSatwa > 0;

      const movDetail = resolveMonthlyMovementDetail(config, yearStr, idx, 0);
      const aircraftMovements = movDetail.total;
      const hasMovementsData = aircraftMovements > 0;

      const computed = computeStrikeRateMetrics({
        totalStrikes: totalStrike,
        damagingStrikes: strikeWithDamage,
        confirmedNoDamageStrikes: strikeConfirmedNoDamage,
        damageUnknownStrikes: strikeDamageUnknown,
        aircraftMovements,
        totalCostIdr: strikeCostIdr,
        hasAnyCostRecord: hasCostData,
        lang
      });

      let statusBadgeLabel = 'Final';
      if (isCurrentPartial) {
        statusBadgeLabel = `Berjalan s.d. ${asOfShortCutoff}`;
        if (!notes) {
          notes = `Data 1-${asOfShortCutoff} ${yearStr}, bulan berjalan (belum final)`;
        }
      } else if (status === 'BELUM_DIMULAI') {
        statusBadgeLabel = 'Belum berjalan';
        if (!notes) notes = '-';
      } else {
        if (/^Data 1-\d{1,2}\s+.+belum final$/i.test(notes)) {
          notes = '';
        }
        if (!hasOperationalData) {
          notes = notes || 'Tidak ada kejadian / 0 tercatat';
        } else {
          notes = notes || (isLocked ? 'Terkunci & tervalidasi' : 'Tercatat');
        }
      }

      const strikeRateDisplay =
        status === 'BELUM_DIMULAI' ? '-' : computed.strikeRateDisplay;

      return {
        year: yearNum,
        monthIndex: idx,
        periodKey,
        monthName: mInfo.full,
        monthShort: mInfo.short,
        monthNameEn: mEn.full,
        monthShortEn: mEn.short,
        status,
        isLocked,
        isCurrentPartial,
        hasOperationalData,
        hasMovementsData,
        totalStrike,
        strikeWithDamage,
        strikeConfirmedNoDamage,
        strikeDamageUnknown,
        confirmedStrikesCount: computed.confirmedStrikesCount,
        strikeNoDamage: strikeConfirmedNoDamage,
        totalOccurrence,
        totalPatroli,
        totalSatwa,
        aircraftArrivals: movDetail.arrivals,
        aircraftDepartures: movDetail.departures,
        aircraftMovements,
        aircraftMovementsSource: movDetail.source,
        strikeRateRaw: computed.strikeRateRaw,
        strikeRatePer10kMovements:
          computed.strikeRateRaw !== null ? Number(computed.strikeRateRaw.toFixed(2)) : null,
        strikeRateDisplay,
        strikeDamageRateRaw: computed.strikeDamageRateRaw,
        strikeDamageRatePer10kMovements:
          computed.strikeDamageRateRaw !== null ? Number(computed.strikeDamageRateRaw.toFixed(2)) : null,
        strikeDamageRateDisplay:
          status === 'BELUM_DIMULAI' ? '-' : computed.strikeDamageRateDisplay,
        strikeDamageRateShortDisplay:
          status === 'BELUM_DIMULAI' ? '-' : computed.strikeDamageRateShortDisplay,
        damagePercentageRaw: computed.damagePercentageRaw,
        damagePercentageDisplay:
          status === 'BELUM_DIMULAI' ? '-' : computed.damagePercentageDisplay,
        confirmationCoverageText: computed.confirmationCoverageText,
        strikeCostIdr,
        hasCostData,
        notes,
        statusBadgeLabel,
        season: mInfo.season,
        seasonLabel: mInfo.seasonLabel,
        recommendedMitigation: getMitigationTextForMonth(idx, false, lang),
        dataSource
      };
    });
  };

  const rows2025 = build2025Rows();
  const monthlyRows = buildTargetYearRows();

  const partialRow = monthlyRows.find((r) => r.isCurrentPartial) || null;
  const activePartialMonthIndex = partialRow ? partialRow.monthIndex : null;
  const isYearFinal = activePartialMonthIndex === null && asOfYear >= yearNum;

  const hasMonthlyMovements = hasMonthlyMovementsBreakdown(config, yearStr);
  const periodMovementFallback = !hasMonthlyMovements
    ? resolvePeriodMovementFallback(config, yearStr)
    : null;
  const withoutMonthlyBreakdown = Boolean(!hasMonthlyMovements && periodMovementFallback);

  const subtotalJanNov = buildPeriodSummary(monthlyRows.slice(0, 11), { lang });
  const decemberRow = monthlyRows[11];
  const totalYtd = buildPeriodSummary(monthlyRows, {
    periodMovementTotalFallback: periodMovementFallback?.totalMovements,
    periodMovementSource: periodMovementFallback?.source,
    periodMovementArrivals: periodMovementFallback?.arrivals,
    periodMovementDepartures: periodMovementFallback?.departures,
    lang
  });

  // Active source reconciliation against Final WSR records
  const activeSourceTypes = new Set(
    monthlyRows.filter((r) => r.dataSource !== 'empty').map((r) => r.dataSource)
  );
  const activeSourceType: 'manual' | 'live' | 'mixed' | 'baseline_2025' | 'empty' =
    activeSourceTypes.size === 0
      ? 'empty'
      : activeSourceTypes.size === 1
      ? (Array.from(activeSourceTypes)[0] as 'manual' | 'live' | 'baseline_2025')
      : 'mixed';

  const finalWsrPeriod = filterFinalStrikeReportsForPeriod(strikes, {
    yearNum,
    asOfIsoDate
  });
  const unbackedMonths = computeUnbackedStrikeMonths({
    monthlyRows,
    strikes,
    yearNum,
    asOfIsoDate
  });
  const reconciliation = reconcileActiveSourceWithFinalReports({
    activeSourceCount: totalYtd.strikes,
    activeSourceType,
    finalWsrCount: finalWsrPeriod.length,
    periodLabel: `Tahun ${yearStr} s.d. ${asOfShortCutoff}`,
    unbackedMonths,
    lang
  });

  const isDecWaitingMovements =
    !isYearFinal &&
    activePartialMonthIndex === 11 &&
    !decemberRow.hasMovementsData &&
    !withoutMonthlyBreakdown &&
    subtotalJanNov.movements > 0;

  const effectiveRateSummary = isDecWaitingMovements ? subtotalJanNov : totalYtd;
  const strikeRateScopeNote = isDecWaitingMovements
    ? 'Jan-Nov saja (Des: menunggu data pergerakan)'
    : undefined;

  const periodBadgeText = isYearFinal
    ? `Tahun ${yearStr} (Final)`
    : `YTD 1 Jan - ${asOfShortCutoff} ${yearStr}`;

  const periodBannerTitle = isYearFinal
    ? `Laporan Tahunan Final Tahun ${yearStr}`
    : `Periode Berjalan: YTD 1 Jan - ${asOfShortCutoff} ${yearStr} (Desember bulan berjalan)`;

  const decSubLabel = partialRow
    ? `Des (s.d. ${asOfShortCutoff})`
    : `Des`;

  const ytdFormulaSubtext = isYearFinal
    ? {
        strikes: `Jan-Nov: ${fmtInt(subtotalJanNov.strikes)} + Des (Final): ${fmtInt(decemberRow.totalStrike)}`,
        damage: `Jan-Nov: ${fmtInt(subtotalJanNov.damage)} + Des: ${fmtInt(decemberRow.strikeWithDamage)}`,
        noDamage: `Jan-Nov: ${fmtInt(subtotalJanNov.confirmedNoDamage)} + Des: ${fmtInt(decemberRow.strikeConfirmedNoDamage)}`,
        damageUnknown: `Jan-Nov: ${fmtInt(subtotalJanNov.damageUnknown)} + Des: ${fmtInt(decemberRow.strikeDamageUnknown)}`,
        occurrences: `Jan-Nov: ${fmtInt(subtotalJanNov.occurrences)} + Des (Final): ${fmtInt(decemberRow.totalOccurrence)}`,
        patrols: `Jan-Nov: ${fmtInt(subtotalJanNov.patrols)} + Des (Final): ${fmtInt(decemberRow.totalPatroli)}`,
        birds: `Jan-Nov: ${fmtInt(subtotalJanNov.birds)} + Des (Final): ${fmtInt(decemberRow.totalSatwa)}`
      }
    : {
        strikes: `Jan-Nov: ${fmtInt(subtotalJanNov.strikes)} + ${decSubLabel}: ${fmtInt(decemberRow.totalStrike)}`,
        damage: `Jan-Nov: ${fmtInt(subtotalJanNov.damage)} + ${decSubLabel}: ${fmtInt(decemberRow.strikeWithDamage)}`,
        noDamage: `Jan-Nov: ${fmtInt(subtotalJanNov.confirmedNoDamage)} + ${decSubLabel}: ${fmtInt(decemberRow.strikeConfirmedNoDamage)}`,
        damageUnknown: `Jan-Nov: ${fmtInt(subtotalJanNov.damageUnknown)} + ${decSubLabel}: ${fmtInt(decemberRow.strikeDamageUnknown)}`,
        occurrences: `Jan-Nov: ${fmtInt(subtotalJanNov.occurrences)} + ${decSubLabel}: ${fmtInt(decemberRow.totalOccurrence)}`,
        patrols: `Jan-Nov: ${fmtInt(subtotalJanNov.patrols)} + ${decSubLabel}: ${fmtInt(decemberRow.totalPatroli)}`,
        birds: `Jan-Nov: ${fmtInt(subtotalJanNov.birds)} + ${decSubLabel}: ${fmtInt(decemberRow.totalSatwa)}`
      };

  // Peak identification from computed rows ONLY
  let peakStrikeMonth = { monthName: '-', value: 0 };
  let peakBirdMonth = { monthName: '-', value: 0 };
  monthlyRows.forEach((r) => {
    if (r.totalStrike > peakStrikeMonth.value) {
      peakStrikeMonth = { monthName: r.monthName, value: r.totalStrike };
    }
    if (r.totalSatwa > peakBirdMonth.value) {
      peakBirdMonth = { monthName: r.monthName, value: r.totalSatwa };
    }
  });

  // Indicative linear projection for Dec (ONLY surfaced when toggle is ON AND Dec is BERJALAN)
  const daysInDec = 31;
  const elapsedDaysDec = Math.max(1, Math.min(daysInDec, asOfDay));
  const projectionScale =
    !isYearFinal && activePartialMonthIndex === 11 && elapsedDaysDec < daysInDec
      ? daysInDec / elapsedDaysDec
      : 1;
  const indicativeDecProjection = {
    enabled: Boolean(config.showIndicativeProjection && !isYearFinal && activePartialMonthIndex === 11),
    projectedDecStrikes:
      decemberRow.totalStrike > 0 ? Math.round(decemberRow.totalStrike * projectionScale) : null,
    projectedDecOccurrences:
      decemberRow.totalOccurrence > 0 ? Math.round(decemberRow.totalOccurrence * projectionScale) : null,
    projectedDecBirds:
      decemberRow.totalSatwa > 0 ? Math.round(decemberRow.totalSatwa * projectionScale) : null,
    note: `Proyeksi indikatif linear (${elapsedDaysDec}/${daysInDec} hari) — bukan data aktual resmi.`
  };

  // Section 4: Multi-Year Comparison Matrix
  const monthlyTarget2027Strike = config.targets2027.strikesTarget / 12;
  const comparisonRows: ExecutiveMultiYearComparisonRow[] = MONTH_NAMES_INFO.map((mInfo, idx) => {
    const r25 = rows2025[idx];
    const r26 = monthlyRows[idx];
    const isPre25 = idx < BASELINE_2025_START_MONTH_INDEX;

    const isUnrecordedCurrent =
      r26.status === 'BELUM_DIMULAI' || r26.isCurrentPartial;

    const deltaStrikes = isPre25 || isUnrecordedCurrent ? null : r26.totalStrike - r25.totalStrike;
    const pctStrikes =
      !isPre25 && !isUnrecordedCurrent && r25.totalStrike > 0
        ? Number((((r26.totalStrike - r25.totalStrike) / r25.totalStrike) * 100).toFixed(1))
        : null;
    const deltaBirds = isPre25 || isUnrecordedCurrent ? null : r26.totalSatwa - r25.totalSatwa;
    const pctBirds =
      !isPre25 && !isUnrecordedCurrent && r25.totalSatwa > 0
        ? Number((((r26.totalSatwa - r25.totalSatwa) / r25.totalSatwa) * 100).toFixed(1))
        : null;

    return {
      monthIndex: idx,
      monthName: mInfo.full,
      monthShort: mInfo.short,
      isPreBaseline2025: isPre25,
      isDec2026Partial: r26.isCurrentPartial,
      hasOperationalData2026: r26.hasOperationalData,
      status2026: r26.status,
      strikes2025: isPre25 ? null : r25.totalStrike,
      strikes2026: r26.totalStrike,
      strikes2027Target: Number(monthlyTarget2027Strike.toFixed(1)),
      damage2025: isPre25 ? null : r25.strikeWithDamage,
      damage2026: r26.strikeWithDamage,
      occurrences2025: isPre25 ? null : r25.totalOccurrence,
      occurrences2026: r26.totalOccurrence,
      birds2025: isPre25 ? null : r25.totalSatwa,
      birds2026: r26.totalSatwa,
      deltaStrikes26vs25: deltaStrikes,
      pctStrikes26vs25: pctStrikes,
      deltaBirds26vs25: deltaBirds,
      pctBirds26vs25: pctBirds,
      seasonLabel: mInfo.seasonLabel
    };
  });

  const julNov2025 = buildPeriodSummary(rows2025.slice(6, 11), { lang });
  const julNov2026 = buildPeriodSummary(monthlyRows.slice(6, 11), { lang });
  const dec2025Summary = buildPeriodSummary([rows2025[11]], { lang });
  const dec2026Summary = buildPeriodSummary([monthlyRows[11]], { lang });
  const total2025JulDec = buildPeriodSummary(rows2025.slice(6, 12), { lang });

  const deltaJulNovStrikes = julNov2026.strikes - julNov2025.strikes;
  const pctJulNovStrikes =
    julNov2025.strikes > 0
      ? Number(((deltaJulNovStrikes / julNov2025.strikes) * 100).toFixed(1))
      : null;
  const deltaJulNovBirds = julNov2026.birds - julNov2025.birds;
  const pctJulNovBirds =
    julNov2025.birds > 0
      ? Number(((deltaJulNovBirds / julNov2025.birds) * 100).toFixed(1))
      : null;

  // Section 5: Real Species Matrix + Unidentified Remainder Reconciliation
  const speciesPop2026Map: Record<string, number> = {};
  const speciesStrikes2026Map: Record<string, number> = {};
  const speciesPop2025Map: Record<string, number> = {};
  const speciesStrikes2025Map: Record<string, number> = {};

  for (let m = 0; m < 12; m++) {
    const b26 = buckets.get(`${yearNum}-${String(m + 1).padStart(2, '0')}`);
    if (b26) {
      Object.entries(b26.speciesPop).forEach(([sp, val]) => {
        speciesPop2026Map[sp] = (speciesPop2026Map[sp] || 0) + val;
      });
      Object.entries(b26.speciesStrikes).forEach(([sp, val]) => {
        speciesStrikes2026Map[sp] = (speciesStrikes2026Map[sp] || 0) + val;
      });
    }
    const b25 = buckets.get(`2025-${String(m + 1).padStart(2, '0')}`);
    if (b25) {
      Object.entries(b25.speciesPop).forEach(([sp, val]) => {
        speciesPop2025Map[sp] = (speciesPop2025Map[sp] || 0) + val;
      });
      Object.entries(b25.speciesStrikes).forEach(([sp, val]) => {
        speciesStrikes2025Map[sp] = (speciesStrikes2025Map[sp] || 0) + val;
      });
    }
  }

  // For 2025: if no live/uploaded 2025 species records exist, seed 2025 official baseline breakdown ONLY
  const hasLive2025Pop = Object.values(speciesPop2025Map).some((v) => v > 0);
  const hasLive2025Strikes = Object.values(speciesStrikes2025Map).some((v) => v > 0);
  if (!hasLive2025Pop) {
    BIRD_SPECIES_MASTER.forEach((sp) => {
      if (sp.populasi2025 > 0) speciesPop2025Map[sp.namaIndonesia] = sp.populasi2025;
    });
  }
  if (!hasLive2025Strikes) {
    BIRD_SPECIES_MASTER.forEach((sp) => {
      if (sp.strikes2025 > 0) speciesStrikes2025Map[sp.namaIndonesia] = sp.strikes2025;
    });
  }

  // Collect all identified species keys (never inject static 2026 numbers!)
  const metaLookup = new Map<string, BirdSpeciesStats>();
  BIRD_SPECIES_MASTER.forEach((sp) => metaLookup.set(sp.namaIndonesia, sp));

  const allNamedKeys = new Set<string>();
  [speciesPop2026Map, speciesStrikes2026Map, speciesPop2025Map, speciesStrikes2025Map].forEach((mapObj) => {
    Object.keys(mapObj).forEach((k) => {
      if (k !== 'UNIDENTIFIED') allNamedKeys.add(k);
    });
  });

  const identifiedSpeciesRows: ExecutiveSpeciesRow[] = Array.from(allNamedKeys).map((name, i) => {
    const meta = metaLookup.get(name);
    const pop26 = Math.max(0, Math.round(speciesPop2026Map[name] || 0));
    const pop25 = Math.max(0, Math.round(speciesPop2025Map[name] || 0));
    const st26 = Math.max(0, Math.round(speciesStrikes2026Map[name] || 0));
    const st25 = Math.max(0, Math.round(speciesStrikes2025Map[name] || 0));

    return {
      id: meta?.id || `sp-dyn-${i}`,
      namaIndonesia: name,
      namaLatin: meta?.namaLatin || '-',
      kategoriRisiko: meta?.kategoriRisiko || (st26 > 0 ? 'TINGGI' : 'SEDANG'),
      bobotRataRataGram: meta?.bobotRataRataGram || 0,
      perilakuFlocking: meta?.perilakuFlocking || '-',
      habitatUtama: meta?.habitatUtama || 'Area Patroli WHU Bandara CGK',
      populasi2025: pop25,
      populasi2026: pop26,
      strikes2025: st25,
      strikes2026: st26,
      sharePopulasi2026Pct: 0,
      deskripsiMitigasi:
        meta?.deskripsiMitigasi ||
        'Monitoring visual area patroli, pengendalian habitat, dan penghalauan aktif sesuai ICAO Doc 9137.',
      isUnidentifiedBucket: false
    };
  });

  // Sort identified species by 2026 pop desc, then 2026 strikes desc, then 2025 pop desc
  identifiedSpeciesRows.sort(
    (a, b) =>
      b.populasi2026 - a.populasi2026 ||
      b.strikes2026 - a.strikes2026 ||
      b.populasi2025 - a.populasi2025
  );

  // Reconcile explicit unidentified/aggregate remainder against Section 3 YTD & Section 4 2025 totals
  const identifiedPop26 = identifiedSpeciesRows.reduce((s, r) => s + r.populasi2026, 0);
  const identifiedStrike26 = identifiedSpeciesRows.reduce((s, r) => s + r.strikes2026, 0);
  const identifiedPop25 = identifiedSpeciesRows.reduce((s, r) => s + r.populasi2025, 0);
  const identifiedStrike25 = identifiedSpeciesRows.reduce((s, r) => s + r.strikes2025, 0);

  const rawUnidPop26 = Math.round(speciesPop2026Map['UNIDENTIFIED'] || 0);
  const rawUnidStrike26 = Math.round(speciesStrikes2026Map['UNIDENTIFIED'] || 0);
  const rawUnidPop25 = Math.round(speciesPop2025Map['UNIDENTIFIED'] || 0);
  const rawUnidStrike25 = Math.round(speciesStrikes2025Map['UNIDENTIFIED'] || 0);

  // If named species <= period totals, explicit unidentified row absorbs the exact difference so totals reconcile 100%.
  // If named species > period totals (an over-count corruption!), keep rawUnid >= 0 so Integrity Check catches & blocks Final PDF!
  const unidPop26 =
    totalYtd.birds >= identifiedPop26 ? totalYtd.birds - identifiedPop26 : rawUnidPop26;
  const unidStrike26 =
    totalYtd.strikes >= identifiedStrike26 ? totalYtd.strikes - identifiedStrike26 : rawUnidStrike26;
  const unidPop25 =
    total2025JulDec.birds >= identifiedPop25 ? total2025JulDec.birds - identifiedPop25 : rawUnidPop25;
  const unidStrike25 =
    total2025JulDec.strikes >= identifiedStrike25
      ? total2025JulDec.strikes - identifiedStrike25
      : rawUnidStrike25;

  const speciesRows: ExecutiveSpeciesRow[] = [...identifiedSpeciesRows];
  speciesRows.push({
    id: 'sp-unidentified',
    namaIndonesia: 'Tidak teridentifikasi / lainnya',
    namaLatin: 'Spesies tidak dirinci / agregat',
    kategoriRisiko: unidStrike26 > 0 ? 'SEDANG' : 'RENDAH',
    bobotRataRataGram: 0,
    perilakuFlocking: 'Campuran / Tidak tercatat',
    habitatUtama: 'Seluruh Zona Patroli WHU CGK',
    populasi2025: unidPop25,
    populasi2026: unidPop26,
    strikes2025: unidStrike25,
    strikes2026: unidStrike26,
    sharePopulasi2026Pct: 0,
    deskripsiMitigasi:
      unidPop26 > 0 || unidStrike26 > 0
        ? 'Catatan agregat bulanan atau laporan tanpa identifikasi spesies; wajib dilengkapi taksonomi pada patroli/WSR berikutnya.'
        : 'Seluruh observasi & strike periode ini telah teridentifikasi ke tingkat spesies.',
    isUnidentifiedBucket: true
  });

  const finalSpeciesPop26 = speciesRows.reduce((s, r) => s + r.populasi2026, 0);
  const finalSpeciesStrike26 = speciesRows.reduce((s, r) => s + r.strikes2026, 0);
  const finalSpeciesPop25 = speciesRows.reduce((s, r) => s + r.populasi2025, 0);
  const finalSpeciesStrike25 = speciesRows.reduce((s, r) => s + r.strikes2025, 0);

  speciesRows.forEach((sp) => {
    sp.sharePopulasi2026Pct =
      totalYtd.birds > 0 ? Number(((sp.populasi2026 / totalYtd.birds) * 100).toFixed(1)) : 0;
  });

  const populationFootnote =
    'Populasi = jumlah individu teramati yang diakumulasikan dari seluruh patroli pada periode tersebut (bukan jumlah individu unik).';

  const baseDataset: Omit<ExecutiveReportDataset, 'integrity'> = {
    yearNum,
    yearStr,
    asOfDate,
    asOfIsoDate,
    asOfDisplay,
    asOfShortCutoff,
    isYearFinal,
    activePartialMonthIndex,
    periodBadgeText,
    periodBannerTitle,
    ytdFormulaSubtext,
    populationFootnote,
    showIndicativeProjection: config.showIndicativeProjection,
    spiDefinitionLabel: config.spiDefinitionLabel,
    config,
    withoutMonthlyBreakdown,
    isDecWaitingMovements,
    strikeRateScopeNote,
    reconciliation,
    summaryCards: {
      totalStrike: totalYtd.strikes,
      strikeWithDamage: totalYtd.damage,
      strikeConfirmedNoDamage: totalYtd.confirmedNoDamage,
      strikeDamageUnknown: totalYtd.damageUnknown,
      confirmedStrikesCount: totalYtd.confirmedStrikesCount,
      strikeNoDamage: totalYtd.confirmedNoDamage,
      totalOccurrence: totalYtd.occurrences,
      totalPatroli: totalYtd.patrols,
      totalPopulasi: totalYtd.birds,
      totalMovements: totalYtd.movements,
      strikeRateStrikesNumerator: effectiveRateSummary.strikes,
      strikeRateMovementsDenominator: effectiveRateSummary.movements,
      strikeRateRaw: effectiveRateSummary.strikeRateRaw,
      strikeRatePer10kMovements: effectiveRateSummary.strikeRatePer10kMovements,
      strikeRateDisplay: effectiveRateSummary.strikeRateDisplay,
      strikeDamageRateRaw: effectiveRateSummary.strikeDamageRateRaw,
      strikeDamageRatePer10kMovements: effectiveRateSummary.strikeDamageRatePer10kMovements,
      strikeDamageRateDisplay: effectiveRateSummary.strikeDamageRateDisplay,
      damagePercentageRaw: totalYtd.damagePercentageRaw,
      damagePercentageDisplay: totalYtd.damagePercentageDisplay,
      confirmationCoverageText: totalYtd.confirmationCoverageText,
      totalCostIdr: totalYtd.totalCostIdr,
      hasCostData: totalYtd.hasCostData,
      costDisplay: totalYtd.costDisplay,
      peakStrikeMonth,
      peakBirdMonth
    },
    monthlyRows,
    subtotalJanNov,
    decemberRow,
    totalYtd,
    indicativeDecProjection,
    rows2025,
    comparisonRows,
    sec4Subtotals: {
      julNov2025,
      julNov2026,
      dec2025: dec2025Summary,
      dec2026: dec2026Summary,
      total2025JulDec,
      total2026Ytd: totalYtd,
      deltaJulNovStrikes,
      pctJulNovStrikes,
      deltaJulNovBirds,
      pctJulNovBirds,
      targets2027: config.targets2027
    },
    speciesRows,
    speciesTotals: {
      populasi2025: finalSpeciesPop25,
      populasi2026: finalSpeciesPop26,
      strikes2025: finalSpeciesStrike25,
      strikes2026: finalSpeciesStrike26
    }
  };

  return {
    ...baseDataset,
    integrity: validateExecutiveReportDataset(baseDataset)
  };
}
