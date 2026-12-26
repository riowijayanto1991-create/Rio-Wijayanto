import {
  DamageConfirmationSource,
  ExecutiveReportConfig,
  MonthlyAircraftMovementRecord,
  PeriodMovementTotalRecord,
  StrikeCostBreakdown,
  StrikeDamageCategory,
  StrikeRateConfigSettings,
  WildlifeStrikeReport
} from '../types';
import type { AppLanguage } from '../i18n/types';
import { getNormalizedMonthIndex } from './dateUtils';
import { fmtDec, fmtInt } from './numberFormat';

export const VALID_DAMAGE_CATEGORIES: readonly StrikeDamageCategory[] = [
  'No Damage',
  'Minor Damage',
  'Substantial Damage',
  'Severe Damage',
  'Damage Unknown'
] as const;

export const DEFAULT_DAMAGING_CATEGORIES: StrikeDamageCategory[] = [
  'Minor Damage',
  'Substantial Damage',
  'Severe Damage'
];

export const DEFAULT_MOVEMENT_SOURCE = 'Data Management–AOCC, Key Facts';
export const PERIOD_NO_MONTHLY_BREAKDOWN_LABEL = 'tanpa rincian bulan';

export const STRIKE_RATE_CAVEAT_ID =
  'Strike Rate adalah rasio agregat periode, bukan probabilitas bahwa penerbangan tertentu mengalami strike.';
export const STRIKE_RATE_CAVEAT_EN =
  'Strike Rate is a period aggregate ratio, not the probability that a specific flight will experience a strike.';

export const CANADA_BENCHMARK_DISCLAIMER_ID =
  'Benchmark kontekstual (Kanada), bukan batas ICAO; sumber belum terverifikasi';
export const CANADA_BENCHMARK_DISCLAIMER_EN =
  'Contextual benchmark (Canada), not an ICAO limit; source unverified';

export const PROPOSED_TARGET_STATUS_DEFAULT = 'Usulan, belum disahkan manajemen';

export interface DamageCategoryMeta {
  value: StrikeDamageCategory;
  labelId: string;
  labelEn: string;
  descriptionId: string;
  descriptionEn: string;
  requiresConfirmation: boolean;
}

export const STRIKE_DAMAGE_CATEGORY_META: Record<StrikeDamageCategory, DamageCategoryMeta> = {
  'No Damage': {
    value: 'No Damage',
    labelId: 'No Damage',
    labelEn: 'No Damage',
    descriptionId:
      'Terkonfirmasi tidak ada kerusakan pada pesawat setelah pemeriksaan resmi operator atau organisasi perawatan.',
    descriptionEn:
      'Confirmed no aircraft damage after formal inspection by the aircraft operator or maintenance organization.',
    requiresConfirmation: true
  },
  'Minor Damage': {
    value: 'Minor Damage',
    labelId: 'Minor Damage',
    labelEn: 'Minor Damage',
    descriptionId:
      'Kerusakan ringan (penyok kecil, goresan permukaan, atau residu ringan) yang tidak memengaruhi struktur utama maupun kelaikan terbang.',
    descriptionEn:
      'Minor damage (small dents, surface scratches, or light residue) not affecting primary structure or airworthiness.',
    requiresConfirmation: true
  },
  'Substantial Damage': {
    value: 'Substantial Damage',
    labelId: 'Substantial Damage',
    labelEn: 'Substantial Damage',
    descriptionId:
      'Kerusakan bermakna yang memengaruhi integritas struktural, kinerja, atau karakteristik terbang dan memerlukan perbaikan besar.',
    descriptionEn:
      'Significant damage adversely affecting structural strength, performance, or flight characteristics requiring major repair.',
    requiresConfirmation: true
  },
  'Severe Damage': {
    value: 'Severe Damage',
    labelId: 'Severe Damage',
    labelEn: 'Severe Damage',
    descriptionId:
      'Kerusakan berat atau kritis pada sistem utama pesawat (mesin, kaca kokpit, kendali terbang) atau pesawat tidak layak operasi.',
    descriptionEn:
      'Severe or critical damage to primary aircraft systems (engine, windshield, flight controls) rendering aircraft unserviceable.',
    requiresConfirmation: true
  },
  'Damage Unknown': {
    value: 'Damage Unknown',
    labelId: 'Damage Unknown',
    labelEn: 'Damage Unknown',
    descriptionId:
      'Status kerusakan belum terverifikasi atau masih menunggu konfirmasi tertulis dari Operator Pesawat / Organisasi Perawatan.',
    descriptionEn:
      'Damage status is unverified or awaiting written confirmation from the Aircraft Operator / Maintenance Organization.',
    requiresConfirmation: false
  }
};

export function createDefaultStrikeRateSettings(): StrikeRateConfigSettings {
  return {
    damagingCategories: [...DEFAULT_DAMAGING_CATEGORIES],
    showCanadaBenchmark: true,
    canadaBenchmarkAvg2010_2014: 2.6,
    canadaBenchmarkRef: 3,
    showInternalTarget: false,
    proposedInternalTarget: 1.0,
    proposedInternalTargetStatus: PROPOSED_TARGET_STATUS_DEFAULT,
    proposedInternalTargetRatified: false,
    evaluationCategories: {
      terkendaliMax: 2.6,
      warningMax: 3.0,
      criticalReviewMin: 3.0,
      status: 'Usulan',
      documentNumber: '',
      effectiveDate: '',
      statusLabel: 'Usulan'
    }
  };
}

export function normalizeStrikeRateSettings(
  raw?: Partial<StrikeRateConfigSettings> | null
): StrikeRateConfigSettings {
  const base = createDefaultStrikeRateSettings();
  if (!raw) return base;

  const validDamaging = Array.isArray(raw.damagingCategories)
    ? raw.damagingCategories.filter(
        (c): c is StrikeDamageCategory =>
          c === 'Minor Damage' || c === 'Substantial Damage' || c === 'Severe Damage' || c === 'No Damage'
      )
    : base.damagingCategories;

  const evalCat = raw.evaluationCategories;
  const parseNullableNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  // Migrate pre-Tahap-2 unconfigured placeholders (all null + legacy 'Belum disahkan manajemen' with no status field)
  const isLegacyUnconfiguredPlaceholder =
    evalCat &&
    evalCat.status === undefined &&
    evalCat.terkendaliMax === null &&
    evalCat.warningMax === null &&
    evalCat.criticalReviewMin === null &&
    (evalCat.statusLabel === 'Belum disahkan manajemen' || !evalCat.statusLabel);

  const terkendaliMax = isLegacyUnconfiguredPlaceholder
    ? base.evaluationCategories.terkendaliMax
    : evalCat && 'terkendaliMax' in evalCat
    ? parseNullableNum(evalCat.terkendaliMax)
    : base.evaluationCategories.terkendaliMax;

  const warningMax = isLegacyUnconfiguredPlaceholder
    ? base.evaluationCategories.warningMax
    : evalCat && 'warningMax' in evalCat
    ? parseNullableNum(evalCat.warningMax)
    : base.evaluationCategories.warningMax;

  const criticalReviewMin = isLegacyUnconfiguredPlaceholder
    ? base.evaluationCategories.criticalReviewMin
    : evalCat && 'criticalReviewMin' in evalCat
    ? parseNullableNum(evalCat.criticalReviewMin)
    : base.evaluationCategories.criticalReviewMin;

  const evalStatus: 'Usulan' | 'Disahkan' =
    evalCat?.status === 'Disahkan' ||
    (evalCat?.status === undefined && evalCat?.statusLabel === 'Disahkan')
      ? 'Disahkan'
      : 'Usulan';

  return {
    damagingCategories: validDamaging.length > 0 ? validDamaging : base.damagingCategories,
    showCanadaBenchmark: raw.showCanadaBenchmark !== undefined ? Boolean(raw.showCanadaBenchmark) : base.showCanadaBenchmark,
    canadaBenchmarkAvg2010_2014:
      raw.canadaBenchmarkAvg2010_2014 !== undefined && Number.isFinite(Number(raw.canadaBenchmarkAvg2010_2014))
        ? Math.max(0, Number(raw.canadaBenchmarkAvg2010_2014))
        : base.canadaBenchmarkAvg2010_2014,
    canadaBenchmarkRef:
      raw.canadaBenchmarkRef !== undefined && Number.isFinite(Number(raw.canadaBenchmarkRef))
        ? Math.max(0, Number(raw.canadaBenchmarkRef))
        : base.canadaBenchmarkRef,
    showInternalTarget:
      raw.showInternalTarget !== undefined ? Boolean(raw.showInternalTarget) : base.showInternalTarget,
    proposedInternalTarget:
      raw.proposedInternalTarget !== undefined && Number.isFinite(Number(raw.proposedInternalTarget))
        ? Math.max(0, Number(raw.proposedInternalTarget))
        : base.proposedInternalTarget,
    proposedInternalTargetStatus: String(
      raw.proposedInternalTargetStatus || PROPOSED_TARGET_STATUS_DEFAULT
    ).trim(),
    proposedInternalTargetRatified: Boolean(raw.proposedInternalTargetRatified),
    evaluationCategories: {
      terkendaliMax,
      warningMax,
      criticalReviewMin,
      status: evalStatus,
      documentNumber: String(evalCat?.documentNumber || '').trim(),
      effectiveDate: String(evalCat?.effectiveDate || '').trim(),
      statusLabel: String(
        evalCat?.statusLabel && !isLegacyUnconfiguredPlaceholder
          ? evalCat.statusLabel
          : evalStatus
      ).trim()
    },
    ...(Array.isArray(raw.dasarRujukan) ? { dasarRujukan: raw.dasarRujukan } : {}),
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy
  };
}

export function isValidDamageCategory(value: unknown): value is StrikeDamageCategory {
  return (
    value === 'No Damage' ||
    value === 'Minor Damage' ||
    value === 'Substantial Damage' ||
    value === 'Severe Damage' ||
    value === 'Damage Unknown'
  );
}

/**
 * Legacy reports without explicit `damageStatus` ALWAYS resolve to `Damage Unknown`
 * without mutating stored Firestore records. Never counts unverified records as No Damage.
 */
export function resolveStrikeDamageCategory(
  report: Partial<WildlifeStrikeReport>
): StrikeDamageCategory {
  if (isValidDamageCategory(report.damageStatus)) {
    return report.damageStatus;
  }
  return 'Damage Unknown';
}

export function hasRequiredDamageConfirmation(report: {
  damageStatus?: StrikeDamageCategory;
  damageConfirmationSource?: DamageConfirmationSource | '';
  damageConfirmationDate?: string;
  damageConfirmationNote?: string;
}): boolean {
  const status = report.damageStatus || 'Damage Unknown';
  if (status === 'Damage Unknown') return true;
  const hasSource =
    report.damageConfirmationSource === 'Operator Pesawat' ||
    report.damageConfirmationSource === 'Organisasi Perawatan';
  const hasDate = Boolean(report.damageConfirmationDate && report.damageConfirmationDate.trim().length >= 8);
  const hasNote = Boolean(report.damageConfirmationNote && report.damageConfirmationNote.trim().length > 0);
  return hasSource && hasDate && hasNote;
}

export function isCategoryConsideredDamaging(
  category: StrikeDamageCategory,
  damagingCategories: StrikeDamageCategory[] = DEFAULT_DAMAGING_CATEGORIES
): boolean {
  if (category === 'Damage Unknown') return false;
  return damagingCategories.includes(category);
}

export function getStrikeCostTotal(cost?: StrikeCostBreakdown | null): number {
  if (!cost) return 0;
  return (
    Math.max(0, Number(cost.perbaikan) || 0) +
    Math.max(0, Number(cost.inspeksi) || 0) +
    Math.max(0, Number(cost.downtime) || 0) +
    Math.max(0, Number(cost.dampakOperasional) || 0)
  );
}

export function mapDamageCategoryToLegacyIndication(
  category: StrikeDamageCategory,
  damagingCategories: StrikeDamageCategory[] = DEFAULT_DAMAGING_CATEGORIES
): 'Ada' | 'Tidak ada' | 'Belum diketahui' {
  if (category === 'Damage Unknown') return 'Belum diketahui';
  return isCategoryConsideredDamaging(category, damagingCategories) ? 'Ada' : 'Tidak ada';
}

export interface StrikeRateMetricsInput {
  totalStrikes: number;
  damagingStrikes: number;
  confirmedNoDamageStrikes: number;
  damageUnknownStrikes?: number;
  aircraftMovements: number;
  totalCostIdr?: number;
  hasAnyCostRecord?: boolean;
  lang?: AppLanguage;
}

export interface StrikeRateMetricsResult {
  totalStrikes: number;
  damagingStrikes: number;
  confirmedNoDamageStrikes: number;
  damageUnknownStrikes: number;
  confirmedStrikesCount: number;
  aircraftMovements: number;
  strikeRateRaw: number | null;
  strikeRateDisplay: string;
  strikeDamageRateRaw: number | null;
  strikeDamageRateDisplay: string;
  strikeDamageRateShortDisplay: string;
  damagePercentageRaw: number | null;
  damagePercentageDisplay: string;
  damagePercentageShortDisplay: string;
  confirmationCoverageText: string;
  isDamageUncalculable: boolean;
  isDamageIncomplete: boolean;
  totalCostIdr: number;
  hasCostData: boolean;
  costDisplay: string;
}

/**
 * Computes Strike Rate, Strike Damage Rate, Damage Percentage, and Strike Cost
 * with full floating-point precision and Indonesian 2-decimal comma formatting.
 * - Zero/missing movements -> "—" (never divides by zero)
 * - Damage Unknown is NEVER counted as No Damage
 * - X === 0 confirmed of N > 0 strikes -> "Belum dapat dihitung" (never "0,00")
 * - 0 < X < N confirmed -> lower bound "≥ [value]" + "belum lengkap"
 */
export function computeStrikeRateMetrics(input: StrikeRateMetricsInput): StrikeRateMetricsResult {
  const lang: AppLanguage = input.lang || 'id';
  const totalStrikes = Math.max(0, Math.round(Number(input.totalStrikes) || 0));
  const damagingStrikes = Math.max(0, Math.round(Number(input.damagingStrikes) || 0));
  const confirmedNoDamageStrikes = Math.max(0, Math.round(Number(input.confirmedNoDamageStrikes) || 0));
  const derivedUnknown =
    input.damageUnknownStrikes !== undefined
      ? Math.max(0, Math.round(Number(input.damageUnknownStrikes) || 0))
      : Math.max(0, totalStrikes - damagingStrikes - confirmedNoDamageStrikes);

  const confirmedStrikesCount = Math.min(totalStrikes, damagingStrikes + confirmedNoDamageStrikes);
  const aircraftMovements = Math.max(0, Math.round(Number(input.aircraftMovements) || 0));

  const strikeRateRaw = aircraftMovements > 0 ? (totalStrikes / aircraftMovements) * 10000 : null;
  const strikeRateDisplay = strikeRateRaw !== null ? fmtDec(strikeRateRaw, 2, lang) : '—';

  const isDamageUncalculable = totalStrikes > 0 && confirmedStrikesCount === 0;
  const isDamageIncomplete = totalStrikes > 0 && derivedUnknown > 0 && confirmedStrikesCount > 0;

  let strikeDamageRateRaw: number | null = null;
  let strikeDamageRateDisplay = '—';
  let strikeDamageRateShortDisplay = '—';

  if (aircraftMovements <= 0) {
    strikeDamageRateDisplay = '—';
    strikeDamageRateShortDisplay = '—';
  } else if (isDamageUncalculable) {
    strikeDamageRateDisplay = lang === 'en' ? 'Cannot be calculated yet' : 'Belum dapat dihitung';
    strikeDamageRateShortDisplay = lang === 'en' ? 'Pending verification' : 'Belum dapat dihitung';
  } else {
    strikeDamageRateRaw = (damagingStrikes / aircraftMovements) * 10000;
    const formatted = fmtDec(strikeDamageRateRaw, 2, lang);
    if (isDamageIncomplete) {
      strikeDamageRateShortDisplay = `≥ ${formatted}`;
      strikeDamageRateDisplay =
        lang === 'en' ? `≥ ${formatted} (incomplete)` : `≥ ${formatted} (belum lengkap)`;
    } else {
      strikeDamageRateShortDisplay = formatted;
      strikeDamageRateDisplay = formatted;
    }
  }

  let damagePercentageRaw: number | null = null;
  let damagePercentageDisplay = '—';
  let damagePercentageShortDisplay = '—';

  if (totalStrikes === 0) {
    damagePercentageDisplay = '—';
    damagePercentageShortDisplay = '—';
  } else if (isDamageUncalculable) {
    damagePercentageDisplay = lang === 'en' ? 'Cannot be calculated yet' : 'Belum dapat dihitung';
    damagePercentageShortDisplay = lang === 'en' ? 'Pending verification' : 'Belum dapat dihitung';
  } else {
    damagePercentageRaw = (damagingStrikes / totalStrikes) * 100;
    const formattedPct = `${fmtDec(damagePercentageRaw, 2, lang)}%`;
    if (isDamageIncomplete) {
      damagePercentageShortDisplay = `≥ ${formattedPct}`;
      damagePercentageDisplay =
        lang === 'en' ? `≥ ${formattedPct} (incomplete)` : `≥ ${formattedPct} (belum lengkap)`;
    } else {
      damagePercentageShortDisplay = formattedPct;
      damagePercentageDisplay = formattedPct;
    }
  }

  const confirmationCoverageText =
    lang === 'en'
      ? `confirmed ${fmtInt(confirmedStrikesCount, lang)} of ${fmtInt(totalStrikes, lang)} strikes`
      : `terkonfirmasi ${fmtInt(confirmedStrikesCount, lang)} dari ${fmtInt(totalStrikes, lang)} strike`;

  const totalCostIdr = Math.max(0, Math.round(Number(input.totalCostIdr) || 0));
  const hasCostData = Boolean(input.hasAnyCostRecord || totalCostIdr > 0);
  const costDisplay = hasCostData
    ? `Rp ${fmtInt(totalCostIdr, lang)}`
    : lang === 'en'
    ? 'No data yet'
    : 'Belum ada data';

  return {
    totalStrikes,
    damagingStrikes,
    confirmedNoDamageStrikes,
    damageUnknownStrikes: derivedUnknown,
    confirmedStrikesCount,
    aircraftMovements,
    strikeRateRaw,
    strikeRateDisplay,
    strikeDamageRateRaw,
    strikeDamageRateDisplay,
    strikeDamageRateShortDisplay,
    damagePercentageRaw,
    damagePercentageDisplay,
    damagePercentageShortDisplay,
    confirmationCoverageText,
    isDamageUncalculable,
    isDamageIncomplete,
    totalCostIdr,
    hasCostData,
    costDisplay
  };
}

export function resolveMonthlyMovementDetail(
  config: Partial<ExecutiveReportConfig> | null | undefined,
  yearStr: string,
  monthIdx: number,
  fallbackMovements = 0
): MonthlyAircraftMovementRecord {
  const detail = config?.monthlyMovementDetails?.[yearStr]?.[monthIdx];
  const numericArrVal = Math.max(
    0,
    Math.round(Number(config?.monthlyAircraftMovements?.[yearStr]?.[monthIdx]) || 0)
  );
  if (detail) {
    const arrivals = Math.max(0, Math.round(Number(detail.arrivals) || 0));
    const departures = Math.max(0, Math.round(Number(detail.departures) || 0));
    const computedSum = arrivals + departures;
    const total =
      computedSum > 0
        ? computedSum
        : Math.max(0, Math.round(Number(detail.total) || 0), numericArrVal, fallbackMovements);
    return {
      arrivals,
      departures,
      total,
      source: String(detail.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
      notes: detail.notes,
      updatedAt: detail.updatedAt,
      updatedBy: detail.updatedBy
    };
  }
  const total = Math.max(0, numericArrVal || fallbackMovements);
  return {
    arrivals: 0,
    departures: 0,
    total,
    source: DEFAULT_MOVEMENT_SOURCE
  };
}

export function hasMonthlyMovementsBreakdown(
  config: Partial<ExecutiveReportConfig> | null | undefined,
  yearStr: string
): boolean {
  const details = config?.monthlyMovementDetails?.[yearStr];
  if (Array.isArray(details) && details.some((d) => (d?.total || (d?.arrivals || 0) + (d?.departures || 0)) > 0)) {
    return true;
  }
  const arr = config?.monthlyAircraftMovements?.[yearStr];
  return Array.isArray(arr) && arr.some((v) => Number(v) > 0);
}

export function resolvePeriodMovementFallback(
  config: Partial<ExecutiveReportConfig> | null | undefined,
  yearStr: string
): PeriodMovementTotalRecord | null {
  const rec = config?.periodMovementTotals?.[yearStr];
  if (!rec) return null;
  const total =
    Math.max(0, Math.round(Number(rec.arrivals) || 0)) +
      Math.max(0, Math.round(Number(rec.departures) || 0)) ||
    Math.max(0, Math.round(Number(rec.totalMovements) || 0));
  if (total <= 0) return null;
  return {
    year: yearStr,
    totalMovements: total,
    arrivals: rec.arrivals ? Math.max(0, Math.round(Number(rec.arrivals))) : undefined,
    departures: rec.departures ? Math.max(0, Math.round(Number(rec.departures))) : undefined,
    source: String(rec.source || DEFAULT_MOVEMENT_SOURCE).trim() || DEFAULT_MOVEMENT_SOURCE,
    label: PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
    notes: rec.notes,
    updatedAt: rec.updatedAt,
    updatedBy: rec.updatedBy
  };
}

export interface UnbackedStrikeMonthDetail {
  year: number;
  monthIndex: number;
  monthName: string;
  activeCount: number;
  finalWsrCount: number;
  unbackedCount: number;
  suggestedDateIso: string;
  suggestedHariTanggal: string;
}

export interface StrikeReconciliationResult {
  matches: boolean;
  activeSourceCount: number;
  activeSourceType: 'manual' | 'live' | 'mixed' | 'baseline_2025' | 'empty';
  finalWsrCount: number;
  unbackedCount: number;
  excessWsrCount: number;
  difference: number; // activeSourceCount - finalWsrCount
  absDifference: number;
  unbackedMonths: UnbackedStrikeMonthDetail[];
  warningMessage: string | null;
}

const ID_WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function formatIndonesianDayDate(year: number, monthIndex: number, day: number = 15): string {
  const safeMonth = Math.max(0, Math.min(11, monthIndex));
  const safeDay = Math.max(1, Math.min(28, day));
  const dt = new Date(Date.UTC(year, safeMonth, safeDay));
  const weekday = ID_WEEKDAYS[dt.getUTCDay()];
  const monthName = ID_MONTHS[safeMonth];
  return `${weekday}, ${safeDay} ${monthName} ${year}`;
}

export function extractStrikeIsoDate(report: Pick<WildlifeStrikeReport, 'hariTanggal' | 'createdAt'>): string | null {
  const raw = report.hariTanggal || '';
  const isoMatch = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  const yMatch = raw.match(/\b(20\d{2})\b/);
  const mIdx = getNormalizedMonthIndex(raw);
  if (yMatch && mIdx >= 0 && mIdx < 12) {
    const dayMatch = raw.match(/\b(\d{1,2})\b/);
    const day = dayMatch ? Math.min(31, Math.max(1, parseInt(dayMatch[1], 10))) : 15;
    return `${yMatch[1]}-${String(mIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  if (report.createdAt) {
    const d = new Date(report.createdAt);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return null;
}

export function isFinalStatusStrikeReport(report: WildlifeStrikeReport): boolean {
  return !report.isDraft && !report.isTestData && report.statusLaporan === 'Final Report';
}

export function filterFinalStrikeReportsForPeriod(
  strikes: WildlifeStrikeReport[],
  options: {
    yearNum?: number;
    monthIndex?: number; // 0..11
    startDate?: string; // YYYY-MM-DD
    endDate?: string; // YYYY-MM-DD
    asOfIsoDate?: string;
  }
): WildlifeStrikeReport[] {
  return strikes.filter((s) => {
    if (!isFinalStatusStrikeReport(s)) return false;
    const iso = extractStrikeIsoDate(s);
    if (!iso) return false;
    if (options.asOfIsoDate && iso > options.asOfIsoDate) return false;
    if (options.startDate && iso < options.startDate) return false;
    if (options.endDate && iso > options.endDate) return false;
    if (options.yearNum !== undefined) {
      const y = Number(iso.slice(0, 4));
      if (y !== options.yearNum) return false;
    }
    if (options.monthIndex !== undefined) {
      const m = Number(iso.slice(5, 7)) - 1;
      if (m !== options.monthIndex) return false;
    }
    return true;
  });
}

export function computeUnbackedStrikeMonths(params: {
  monthlyRows: Array<{ monthIndex: number; monthName: string; totalStrike: number }>;
  strikes: WildlifeStrikeReport[];
  yearNum: number;
  asOfIsoDate?: string;
}): UnbackedStrikeMonthDetail[] {
  const results: UnbackedStrikeMonthDetail[] = [];
  params.monthlyRows.forEach((row) => {
    const activeCount = Math.max(0, Math.round(row.totalStrike));
    if (activeCount <= 0) return;
    const finalForMonth = filterFinalStrikeReportsForPeriod(params.strikes, {
      yearNum: params.yearNum,
      monthIndex: row.monthIndex,
      asOfIsoDate: params.asOfIsoDate
    }).length;
    const unbackedCount = Math.max(0, activeCount - finalForMonth);
    if (unbackedCount > 0) {
      const day =
        params.asOfIsoDate &&
        Number(params.asOfIsoDate.slice(0, 4)) === params.yearNum &&
        Number(params.asOfIsoDate.slice(5, 7)) - 1 === row.monthIndex
          ? Math.min(28, Math.max(1, Number(params.asOfIsoDate.slice(8, 10)) || 15))
          : 15;
      const suggestedDateIso = `${params.yearNum}-${String(row.monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      results.push({
        year: params.yearNum,
        monthIndex: row.monthIndex,
        monthName: row.monthName,
        activeCount,
        finalWsrCount: finalForMonth,
        unbackedCount,
        suggestedDateIso,
        suggestedHariTanggal: formatIndonesianDayDate(params.yearNum, row.monthIndex, day)
      });
    }
  });
  return results;
}

export function reconcileActiveSourceWithFinalReports(params: {
  activeSourceCount: number;
  activeSourceType: 'manual' | 'live' | 'mixed' | 'baseline_2025' | 'empty';
  finalWsrCount: number;
  periodLabel: string;
  unbackedMonths?: UnbackedStrikeMonthDetail[];
  lang?: AppLanguage;
}): StrikeReconciliationResult {
  const lang = params.lang || 'id';
  const activeSourceCount = Math.max(0, Math.round(params.activeSourceCount));
  const finalWsrCount = Math.max(0, Math.round(params.finalWsrCount));
  const difference = activeSourceCount - finalWsrCount;
  const absDifference = Math.abs(difference);
  const unbackedCount = Math.max(0, difference);
  const excessWsrCount = Math.max(0, -difference);
  const unbackedMonths = params.unbackedMonths || [];
  const matches = difference === 0 && unbackedMonths.length === 0;

  let warningMessage: string | null = null;
  if (!matches) {
    if (difference > 0) {
      warningMessage =
        lang === 'en'
          ? `Reconciliation (${params.periodLabel}): Active chart/manual source records ${fmtInt(activeSourceCount, lang)} strikes, Final WSR reports: ${fmtInt(finalWsrCount, lang)} (${fmtInt(unbackedCount, lang)} strikes without WSR, difference: ${fmtInt(absDifference, lang)}).`
          : `Rekonsiliasi (${params.periodLabel}): Sumber aktif "Grafik & Input Manual" mencatat ${fmtInt(activeSourceCount, lang)} strike, sedangkan catatan WSR berstatus Final berjumlah ${fmtInt(finalWsrCount, lang)} (${fmtInt(unbackedCount, lang)} Strike belum ber-WSR, selisih ${fmtInt(absDifference, lang)} kejadian).`;
    } else if (difference < 0) {
      warningMessage =
        lang === 'en'
          ? `Reconciliation (${params.periodLabel}): Final WSR reports (${fmtInt(finalWsrCount, lang)}) exceed active manual/chart source (${fmtInt(activeSourceCount, lang)}) by ${fmtInt(absDifference, lang)}.`
          : `Rekonsiliasi (${params.periodLabel}): Catatan WSR berstatus Final (${fmtInt(finalWsrCount, lang)}) melebihi sumber aktif "Grafik & Input Manual" (${fmtInt(activeSourceCount, lang)}) sebanyak selisih ${fmtInt(absDifference, lang)} kejadian.`;
    } else {
      const monthNames = unbackedMonths.map((m) => `${m.monthName} (${fmtInt(m.unbackedCount, lang)})`).join(', ');
      warningMessage =
        lang === 'en'
          ? `Monthly reconciliation (${params.periodLabel}): Strikes without WSR detected in ${monthNames}.`
          : `Rekonsiliasi bulanan (${params.periodLabel}): Ditemukan Strike belum ber-WSR pada bulan ${monthNames}.`;
    }
  }

  return {
    matches,
    activeSourceCount,
    activeSourceType: params.activeSourceType,
    finalWsrCount,
    unbackedCount,
    excessWsrCount,
    difference,
    absDifference,
    unbackedMonths,
    warningMessage
  };
}

export interface StrikeRateEvaluationStatus {
  isConfigured: boolean;
  isRatified: boolean;
  ratificationStatus: 'Usulan' | 'Disahkan';
  documentNumber?: string;
  effectiveDate?: string;
  roundedRate: number | null;
  categoryCode: 'PENDING_MOVEMENTS' | 'WITHIN_THRESHOLD' | 'CAUTION' | 'EXCEEDS_LIMIT' | 'UNCONFIGURED';
  baseLabel: string;
  label: string;
  tone: 'neutral' | 'terkendali' | 'warning' | 'critical';
  notifyTargets: ('HEAD' | 'ADMIN')[];
}

export function evaluateStrikeRateCategory(
  strikeRate: number | null,
  settings?: Partial<StrikeRateConfigSettings> | null,
  lang: AppLanguage = 'id'
): StrikeRateEvaluationStatus {
  const normalized = normalizeStrikeRateSettings(settings);
  const {
    terkendaliMax,
    warningMax,
    criticalReviewMin,
    status,
    documentNumber,
    effectiveDate,
    statusLabel
  } = normalized.evaluationCategories;
  const ratificationStatus: 'Usulan' | 'Disahkan' = status === 'Disahkan' ? 'Disahkan' : 'Usulan';
  const isRatified = ratificationStatus === 'Disahkan';
  const hasAnyThreshold =
    terkendaliMax !== null || warningMax !== null || criticalReviewMin !== null;

  if (!hasAnyThreshold) {
    const unconfLabel =
      statusLabel ||
      (lang === 'en' ? 'Threshold not configured' : 'Ambang belum dikonfigurasi');
    return {
      isConfigured: false,
      isRatified,
      ratificationStatus,
      documentNumber: documentNumber || undefined,
      effectiveDate: effectiveDate || undefined,
      roundedRate: strikeRate !== null && Number.isFinite(strikeRate) ? Math.round((strikeRate + 1e-9) * 100) / 100 : null,
      categoryCode: 'UNCONFIGURED',
      baseLabel: unconfLabel,
      label: unconfLabel,
      tone: 'neutral',
      notifyTargets: []
    };
  }

  if (strikeRate === null || !Number.isFinite(strikeRate)) {
    const pendingLabel =
      lang === 'en' ? 'Awaiting movement data' : 'Menunggu data pergerakan';
    return {
      isConfigured: true,
      isRatified,
      ratificationStatus,
      documentNumber: documentNumber || undefined,
      effectiveDate: effectiveDate || undefined,
      roundedRate: null,
      categoryCode: 'PENDING_MOVEMENTS',
      baseLabel: pendingLabel,
      label: pendingLabel,
      tone: 'neutral',
      notifyTargets: []
    };
  }

  // Round to 2 decimal places (half-up for positive rates) BEFORE comparing boundaries
  const roundedRate = Math.round((strikeRate + 1e-9) * 100) / 100;
  const greenLimit = terkendaliMax;
  const yellowUpperLimit = warningMax ?? criticalReviewMin;

  let tone: StrikeRateEvaluationStatus['tone'] = 'neutral';
  let categoryCode: StrikeRateEvaluationStatus['categoryCode'] = 'WITHIN_THRESHOLD';
  let baseLabel = lang === 'en' ? 'Within threshold' : 'Dalam ambang';
  let notifyTargets: ('HEAD' | 'ADMIN')[] = [];

  if (greenLimit !== null && roundedRate <= greenLimit) {
    tone = 'terkendali';
    categoryCode = 'WITHIN_THRESHOLD';
    baseLabel = lang === 'en' ? 'Within threshold' : 'Dalam ambang';
    notifyTargets = [];
  } else if (yellowUpperLimit !== null && roundedRate <= yellowUpperLimit) {
    tone = 'warning';
    categoryCode = 'CAUTION';
    baseLabel = lang === 'en' ? 'Caution' : 'Waspada';
    notifyTargets = ['HEAD'];
  } else if (
    (yellowUpperLimit !== null && roundedRate > yellowUpperLimit) ||
    (criticalReviewMin !== null && roundedRate >= criticalReviewMin)
  ) {
    tone = 'critical';
    categoryCode = 'EXCEEDS_LIMIT';
    baseLabel = lang === 'en' ? 'Exceeds limit' : 'Melampaui batas';
    notifyTargets = ['HEAD', 'ADMIN'];
  }

  const label = isRatified
    ? baseLabel
    : `${baseLabel} (status: ${ratificationStatus})`;

  return {
    isConfigured: true,
    isRatified,
    ratificationStatus,
    documentNumber: documentNumber || undefined,
    effectiveDate: effectiveDate || undefined,
    roundedRate,
    categoryCode,
    baseLabel,
    label,
    tone,
    notifyTargets
  };
}

export interface StrikeRateThresholdAlert {
  tone: 'warning' | 'critical';
  audience: ('HEAD' | 'ADMIN')[];
  recipientRoleLabel: string;
  title: string;
  message: string;
}

export function buildStrikeRateThresholdAlert(params: {
  evaluation: StrikeRateEvaluationStatus;
  strikeRateDisplay: string;
  periodLabel: string;
  settings?: Partial<StrikeRateConfigSettings> | null;
  lang?: AppLanguage;
}): StrikeRateThresholdAlert | null {
  const { evaluation, strikeRateDisplay, periodLabel } = params;
  const lang = params.lang || 'id';
  if (evaluation.tone !== 'warning' && evaluation.tone !== 'critical') {
    return null;
  }
  const normalized = normalizeStrikeRateSettings(params.settings);
  const greenStr = fmtDec(normalized.evaluationCategories.terkendaliMax ?? 2.6, 2, lang);
  const redStr = fmtDec(normalized.evaluationCategories.warningMax ?? 3.0, 2, lang);

  if (evaluation.tone === 'warning') {
    return {
      tone: 'warning',
      audience: ['HEAD'],
      recipientRoleLabel: 'Head of Wildlife / Supervisor',
      title:
        lang === 'en'
          ? `Strike Rate Caution Alert (${periodLabel})`
          : `Peringatan Dini Strike Rate — Waspada (${periodLabel})`,
      message:
        lang === 'en'
          ? `Strike Rate ${strikeRateDisplay} / 10,000 movements entered Caution band (> ${greenStr} to ${redStr}). Notification directed to Head of Wildlife.`
          : `Strike Rate periode ${periodLabel} sebesar ${strikeRateDisplay} per 10.000 pergerakan memasuki kategori ${evaluation.label} (> ${greenStr} s.d. ${redStr}). Pemberitahuan ditujukan kepada Head of Wildlife.`
    };
  }

  return {
    tone: 'critical',
    audience: ['HEAD', 'ADMIN'],
    recipientRoleLabel: 'Head of Wildlife & Administrator',
    title:
      lang === 'en'
        ? `CRITICAL: Strike Rate Limit Exceeded (${periodLabel})`
        : `PERINGATAN KRITIS: Strike Rate Melampaui Batas (${periodLabel})`,
    message:
      lang === 'en'
        ? `Strike Rate ${strikeRateDisplay} / 10,000 movements exceeded the limit (> ${redStr}). Immediate escalation directed to Head of Wildlife & Administrator.`
        : `Strike Rate periode ${periodLabel} sebesar ${strikeRateDisplay} per 10.000 pergerakan ${evaluation.label} (> ${redStr}). Eskalasi segera ditujukan kepada Head of Wildlife & Administrator.`
  };
}


