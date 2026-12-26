import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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
import type { KkopConfigDocument, KkopRunwayCode, KkopSurface, ReportKkopMatch } from '../types/kkop';
import type { AppLanguage } from '../i18n/types';
import { getDomainLabel, getShiftDisplay, resolveCanonicalCode } from '../i18n/domainCodes';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import { sanitizePdfFilename, toAsciiPdfSafe } from './corporatePdfReport';
import { formatOfficialFooter, getRuntimeKopNamaDivisi, normalizeAcuanRegulasi } from './corporateTextRules';
import { getActiveDutyInfo, RosterPersonnel } from './dutyRosterService';
import { buildExecutiveReportDataset, ExecutiveReportDataset } from './executiveReportEngine';
import { formatLocaleDate, formatLocaleDateTime, formatMonthName } from './i18nFormat';
import { matchReportWithKkop } from './kkopGeoUtils';
import { fmtDec, fmtInt } from './numberFormat';
import { readOfflineSyncQueue } from './offlineSyncQueue';
import {
  evaluateStrikeRateCategory,
  isCategoryConsideredDamaging,
  normalizeStrikeRateSettings,
  resolveStrikeDamageCategory
} from './strikeRateEngine';

export type OperationalSummaryScope = 'dashboard' | 'today' | 'ytd' | 'all';

export interface OperationalSummaryInput {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles: VehicleCheckReport[];
  dailyReports: DailyActivityReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  manualEntries?: Record<number, ManualMonthlyWSREntry>;
  execConfig?: ExecutiveReportConfig;
  kkopSurfaces?: KkopSurface[];
  kkopConfig?: KkopConfigDocument;
  activePersonnel?: Record<'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA', RosterPersonnel[]>;
  scope: OperationalSummaryScope;
  selectedMonth: number;
  selectedYear: number;
  isDashboardAllTime?: boolean;
  selectedKkopFilter?: string;
  includeDrafts?: boolean;
  includeTestData?: boolean;
  syncStatus?: 'connecting' | 'synced' | 'error';
  lastSyncTime?: string;
  userUid?: string | null;
  generatedBy?: string;
  lang?: AppLanguage;
}

export interface OperationalSummaryActivityRow {
  docType: 'WOR' | 'WHR' | 'WSR' | 'VEH' | 'LKH';
  reportNumber: string;
  dateTimeLabel: string;
  sortKeyIso: string;
  pletonShift: string;
  summary: string;
  statusLabel: string;
  syncBadge: 'Synced' | 'Pending Offline' | 'Error';
}

export interface OperationalSummarySnapshot {
  lang: AppLanguage;
  scope: OperationalSummaryScope;
  periodLabel: string;
  kkopLabel: string;
  includeDrafts: boolean;
  includeTestData: boolean;
  generatedAtIso: string;
  generatedAtDisplay: string;
  generatedBy: string;
  syncStatus: 'connecting' | 'synced' | 'error';
  lastSyncTime: string;
  pendingOfflineCount: number;
  activeShiftLabel: string;
  onDutyOfficers: string[];
  counts: {
    officialTotal: number;
    draftTotal: number;
    worTotal: number;
    worValidated: number;
    whrTotal: number;
    whrCompleted: number;
    whrActiveHazard: number;
    whrHighExtreme: number;
    wsrTotal: number;
    wsrConfirmed: number;
    wsrDamaging: number;
    wsrNoDamage: number;
    wsrDamageUnknown: number;
    vehTotal: number;
    vehServiceable: number;
    vehLimitation: number;
    vehUnserviceable: number;
    lkhTotal: number;
    wildlifeObserved: number;
    selectiveLethalTotal: number;
  };
  execDataset: ExecutiveReportDataset;
  strikeRateDisplay: string;
  strikeRateRaw: number | null;
  strikeRateEvalLabel: string;
  strikeDamageRateDisplay: string;
  movementsDisplay: string;
  kkopInsideCount: number;
  kkopTaggedCount: number;
  kkopSurfaceRows: Array<{ nama: string; wor: number; whr: number; wsr: number; total: number }>;
  kkopRunwayRows: Array<{ runway: KkopRunwayCode; wor: number; whr: number; wsr: number; total: number }>;
  topSpecies: Array<{ species: string; count: number }>;
  recentActivities: OperationalSummaryActivityRow[];
  totalActivitiesMatched: number;
}

const ID_MONTHS = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember'
];

function extractReportYearMonthDay(
  rawDateStr?: string,
  createdAt?: string
): { year?: number; month?: number; day?: number; isoDate?: string } {
  let y: number | undefined;
  let m: number | undefined;
  let d: number | undefined;

  if (rawDateStr) {
    const clean = rawDateStr.trim();
    const isoMatch = clean.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      y = parseInt(isoMatch[1], 10);
      m = parseInt(isoMatch[2], 10) - 1;
      d = parseInt(isoMatch[3], 10);
    } else {
      const lower = clean.toLowerCase();
      const yMatch = lower.match(/\b(20\d{2})\b/);
      if (yMatch) y = parseInt(yMatch[1], 10);
      for (let i = 0; i < ID_MONTHS.length; i++) {
        if (lower.includes(ID_MONTHS[i])) {
          m = i;
          break;
        }
      }
      const dayMatch = lower.match(/\b(\d{1,2})\b/);
      if (dayMatch) {
        const parsedDay = parseInt(dayMatch[1], 10);
        if (parsedDay >= 1 && parsedDay <= 31) d = parsedDay;
      }
    }
  }

  if ((y === undefined || m === undefined || d === undefined) && createdAt) {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      if (y === undefined) y = parsed.getFullYear();
      if (m === undefined) m = parsed.getMonth();
      if (d === undefined) d = parsed.getDate();
    }
  }

  const isoDate =
    y !== undefined && m !== undefined && d !== undefined
      ? `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      : undefined;

  return { year: y, month: m, day: d, isoDate };
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function buildOperationalSummarySnapshot(input: OperationalSummaryInput): OperationalSummarySnapshot {
  const lang: AppLanguage = input.lang === 'en' ? 'en' : 'id';
  const includeDrafts = Boolean(input.includeDrafts);
  const includeTestData = Boolean(input.includeTestData);
  const selectedKkopFilter = input.selectedKkopFilter || 'ALL';
  const kkopSurfaces = input.kkopSurfaces || [];
  const kkopVersion = input.kkopConfig?.activeVersion || 0;
  const now = new Date();
  const todayIso = getLocalTodayIso();

  const matchesScopeDate = (rawDateStr?: string, createdAt?: string): boolean => {
    if (input.scope === 'all') return true;
    if (input.scope === 'dashboard' && input.isDashboardAllTime) return true;
    const parsed = extractReportYearMonthDay(rawDateStr, createdAt);
    if (input.scope === 'today') {
      return parsed.isoDate === todayIso;
    }
    if (input.scope === 'ytd') {
      return parsed.year === input.selectedYear;
    }
    // scope === 'dashboard' (month + year)
    if (parsed.year !== undefined && parsed.month !== undefined) {
      return parsed.year === input.selectedYear && parsed.month === input.selectedMonth;
    }
    return false;
  };

  const resolveKkop = (report: {
    coordinates?: { latitude?: number; longitude?: number };
    kkopInfo?: ReportKkopMatch;
  }): ReportKkopMatch | undefined => {
    if (report.coordinates?.latitude && report.coordinates?.longitude && kkopSurfaces.length > 0) {
      return matchReportWithKkop(report.coordinates, kkopSurfaces, kkopVersion);
    }
    return report.kkopInfo;
  };

  const matchesKkop = (report: {
    coordinates?: { latitude?: number; longitude?: number };
    kkopInfo?: ReportKkopMatch;
  }): boolean => {
    if (selectedKkopFilter === 'ALL') return true;
    const match = resolveKkop(report);
    if (selectedKkopFilter === 'INSIDE_KKOP') {
      return Boolean(match && match.matchedSurfaceNames.length > 0);
    }
    if (selectedKkopFilter === 'OUTSIDE_KKOP') {
      return !match || match.matchedSurfaceNames.length === 0;
    }
    return Boolean(match && match.matchedSurfaceNames.includes(selectedKkopFilter));
  };

  const filterTest = <T extends { isTestData?: boolean }>(arr: T[]) =>
    arr.filter((item) => (includeTestData ? true : !item.isTestData));

  const basePatrols = filterTest(input.patrols).filter((p) => matchesScopeDate(p.hariTanggal, p.createdAt) && matchesKkop(p));
  const baseOccurrences = filterTest(input.occurrences).filter((o) => matchesScopeDate(o.hariTanggal, o.createdAt) && matchesKkop(o));
  const baseStrikes = filterTest(input.strikes).filter((s) => matchesScopeDate(s.hariTanggal, s.createdAt) && matchesKkop(s));
  const baseVehicles = filterTest(input.vehicles).filter((v) => matchesScopeDate(v.hariTanggal, v.createdAt));
  const baseDaily = filterTest(input.dailyReports).filter((d) => matchesScopeDate(d.tanggal, d.createdAt));

  const draftTotal =
    basePatrols.filter((r) => r.isDraft).length +
    baseOccurrences.filter((r) => r.isDraft).length +
    baseStrikes.filter((r) => r.isDraft).length +
    baseVehicles.filter((r) => r.isDraft).length +
    baseDaily.filter((r) => r.isDraft).length;

  const officialTotal =
    basePatrols.filter((r) => !r.isDraft).length +
    baseOccurrences.filter((r) => !r.isDraft).length +
    baseStrikes.filter((r) => !r.isDraft).length +
    baseVehicles.filter((r) => !r.isDraft).length +
    baseDaily.filter((r) => !r.isDraft).length;

  const patrols = includeDrafts ? basePatrols : basePatrols.filter((r) => !r.isDraft);
  const occurrences = includeDrafts ? baseOccurrences : baseOccurrences.filter((r) => !r.isDraft);
  const strikes = includeDrafts ? baseStrikes : baseStrikes.filter((r) => !r.isDraft);
  const vehicles = includeDrafts ? baseVehicles : baseVehicles.filter((r) => !r.isDraft);
  const daily = includeDrafts ? baseDaily : baseDaily.filter((r) => !r.isDraft);

  const execDataset = buildExecutiveReportDataset({
    yearNum: input.selectedYear,
    patrols: filterTest(input.patrols),
    occurrences: filterTest(input.occurrences),
    strikes: filterTest(input.strikes),
    monthlyDocuments: input.monthlyDocuments || [],
    manualEntries: input.selectedYear !== 2025 ? input.manualEntries || {} : undefined,
    manualEntries2025: input.selectedYear === 2025 ? input.manualEntries || {} : undefined,
    config: input.execConfig,
    lang
  });

  const normalizedRateSettings = normalizeStrikeRateSettings(input.execConfig?.strikeRateSettings);
  const damagingCategories = normalizedRateSettings.damagingCategories;

  let worValidated = 0;
  let wildlifeObserved = 0;
  let selectiveLethalTotal = 0;
  const speciesMap = new Map<string, number>();

  for (const p of patrols) {
    if (p.reportStatusCode === 'VALIDATED') worValidated += 1;
    wildlifeObserved += Math.max(0, Number(p.totalPopulasiTeramati) || 0);
    selectiveLethalTotal += Math.max(0, Number(p.selectiveLethal?.totalLethal) || 0);
    if (Array.isArray(p.temuanSatwa)) {
      for (const s of p.temuanSatwa) {
        const name = (s.spesies || '').trim();
        const cnt = Math.max(0, Number(s.jumlah) || 0);
        if (name && name !== '-' && cnt > 0) {
          speciesMap.set(name, (speciesMap.get(name) || 0) + cnt);
        }
      }
    }
  }

  let whrCompleted = 0;
  let whrHighExtreme = 0;
  for (const o of occurrences) {
    if (resolveCanonicalCode('occurrenceStatus', o.statusCode || o.status).code === 'COMPLETED') {
      whrCompleted += 1;
    }
    if (o.riskAssessment?.residualTier === 'High' || o.riskAssessment?.residualTier === 'Extreme') {
      whrHighExtreme += 1;
    }
  }

  let wsrConfirmed = 0;
  let wsrDamaging = 0;
  let wsrNoDamage = 0;
  let wsrDamageUnknown = 0;
  for (const s of strikes) {
    if (s.incidentClassification === 'Confirmed Wildlife Strike') wsrConfirmed += 1;
    const cat = resolveStrikeDamageCategory(s);
    if (isCategoryConsideredDamaging(cat, damagingCategories)) {
      wsrDamaging += 1;
    } else if (cat === 'No Damage') {
      wsrNoDamage += 1;
    } else {
      wsrDamageUnknown += 1;
    }
  }

  let vehServiceable = 0;
  let vehLimitation = 0;
  let vehUnserviceable = 0;
  for (const v of vehicles) {
    const code = resolveCanonicalCode('vehicleServiceability', v.statusKelayakanCode || v.statusKelayakan).code;
    if (code === 'UNSERVICEABLE') vehUnserviceable += 1;
    else if (code === 'SERVICEABLE_WITH_LIMITATION') vehLimitation += 1;
    else vehServiceable += 1;
  }

  // KKOP Recap for selected scope
  const surfaceCounts: Record<string, { wor: number; whr: number; wsr: number }> = {};
  (input.kkopConfig?.surfaceTypes || []).forEach((st) => {
    surfaceCounts[st.nama] = { wor: 0, whr: 0, wsr: 0 };
  });
  const runwayCounts: Record<KkopRunwayCode, { wor: number; whr: number; wsr: number }> = {
    '07R/25L': { wor: 0, whr: 0, wsr: 0 },
    '07L/25R': { wor: 0, whr: 0, wsr: 0 },
    '06/24': { wor: 0, whr: 0, wsr: 0 },
    UMUM: { wor: 0, whr: 0, wsr: 0 }
  };
  let kkopInsideCount = 0;
  let kkopTaggedCount = 0;

  const visitKkop = (
    report: { coordinates?: { latitude?: number; longitude?: number }; kkopInfo?: ReportKkopMatch },
    kind: 'wor' | 'whr' | 'wsr'
  ) => {
    if (report.coordinates?.latitude && report.coordinates?.longitude) {
      kkopTaggedCount += 1;
    }
    const match = resolveKkop(report);
    if (!match || match.matchedSurfaceNames.length === 0) return;
    kkopInsideCount += 1;
    match.matchedSurfaceNames.forEach((name) => {
      if (!surfaceCounts[name]) surfaceCounts[name] = { wor: 0, whr: 0, wsr: 0 };
      surfaceCounts[name][kind] += 1;
    });
    match.matchedRunways.forEach((rwy) => {
      if (runwayCounts[rwy]) runwayCounts[rwy][kind] += 1;
    });
  };
  patrols.forEach((p) => visitKkop(p, 'wor'));
  occurrences.forEach((o) => visitKkop(o, 'whr'));
  strikes.forEach((s) => visitKkop(s, 'wsr'));

  const kkopSurfaceRows = Object.entries(surfaceCounts)
    .map(([nama, c]) => ({ nama, ...c, total: c.wor + c.whr + c.wsr }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  const kkopRunwayRows = (['07R/25L', '07L/25R', '06/24', 'UMUM'] as KkopRunwayCode[]).map((rwy) => ({
    runway: rwy,
    ...runwayCounts[rwy],
    total: runwayCounts[rwy].wor + runwayCounts[rwy].whr + runwayCounts[rwy].wsr
  }));

  const topSpecies = Array.from(speciesMap.entries())
    .map(([species, count]) => ({ species, count }))
    .sort((a, b) => b.count - a.count || a.species.localeCompare(b.species))
    .slice(0, 8);

  const resolveSyncBadge = (s?: string): 'Synced' | 'Pending Offline' | 'Error' => {
    if (s === 'pending_offline') return 'Pending Offline';
    if (s === 'error') return 'Error';
    return 'Synced';
  };

  const activities: OperationalSummaryActivityRow[] = [];
  for (const p of patrols) {
    activities.push({
      docType: 'WOR',
      reportNumber: p.reportNumber || p.id,
      dateTimeLabel: `${p.hariTanggal || '-'} (${p.waktuPatroli || '-'})`,
      sortKeyIso: p.updatedAt || p.createdAt || '',
      pletonShift: `${getDomainLabel('platoon', p.pletonCode || p.pleton, lang)} / ${getShiftDisplay(p.dinasCode || p.dinas, lang)}`,
      summary: `${p.rutePatroli || '-'} | ${fmtInt(p.totalPopulasiTeramati, lang)} ekor`,
      statusLabel: p.isDraft ? (lang === 'en' ? 'Draft' : 'Draf') : p.reportStatusCode === 'VALIDATED' ? 'VALIDATED' : (lang === 'en' ? 'Official' : 'Resmi'),
      syncBadge: resolveSyncBadge(p.syncStatus)
    });
  }
  for (const o of occurrences) {
    activities.push({
      docType: 'WHR',
      reportNumber: o.reportNumber || o.id,
      dateTimeLabel: `${o.hariTanggal || '-'} (${o.waktuKejadian || '-'})`,
      sortKeyIso: o.updatedAt || o.createdAt || '',
      pletonShift: `${getDomainLabel('platoon', o.pletonCode || o.pleton, lang)} / ${getShiftDisplay(o.dinasCode || o.dinas, lang)}`,
      summary: `${o.lokasi || '-'} | ${o.jenisSatwa || '-'} (${fmtInt(o.jumlahSatwa, lang)})`,
      statusLabel: o.isDraft ? (lang === 'en' ? 'Draft' : 'Draf') : o.reportStatusCode === 'VALIDATED' ? 'VALIDATED' : getDomainLabel('occurrenceStatus', o.statusCode || o.status, lang),
      syncBadge: resolveSyncBadge(o.syncStatus)
    });
  }
  for (const s of strikes) {
    activities.push({
      docType: 'WSR',
      reportNumber: s.reportNumber || s.id,
      dateTimeLabel: `${s.hariTanggal || '-'} (${s.waktuKejadian || '-'})`,
      sortKeyIso: s.updatedAt || s.createdAt || '',
      pletonShift: `${getDomainLabel('platoon', s.pletonCode || s.pleton, lang)} / ${getShiftDisplay(s.dinasCode || s.dinas, lang)}`,
      summary: `${s.flightNumber || '-'} (${s.operatorAirline || '-'}) | ${s.jenisWildlife || '-'} | ${resolveStrikeDamageCategory(s)}`,
      statusLabel: s.isDraft ? (lang === 'en' ? 'Draft' : 'Draf') : s.reportStatusCode === 'VALIDATED' ? 'VALIDATED' : (s.incidentClassification || 'WSR'),
      syncBadge: resolveSyncBadge(s.syncStatus)
    });
  }
  for (const v of vehicles) {
    activities.push({
      docType: 'VEH',
      reportNumber: v.reportNumber || v.id,
      dateTimeLabel: `${v.hariTanggal || '-'} (${v.waktuPengecekan || '-'})`,
      sortKeyIso: v.updatedAt || v.createdAt || '',
      pletonShift: `${getDomainLabel('platoon', v.pletonCode || v.pleton, lang)} / ${getShiftDisplay(v.dinasCode || v.dinas, lang)}`,
      summary: `${v.nomorLambung || v.merkModel || '-'} (${v.platNomor || '-'}) | ${v.odometerKM ?? '-'} km`,
      statusLabel: v.isDraft ? (lang === 'en' ? 'Draft' : 'Draf') : (v.statusKelayakan || 'Serviceable'),
      syncBadge: resolveSyncBadge(v.syncStatus)
    });
  }
  for (const d of daily) {
    activities.push({
      docType: 'LKH',
      reportNumber: d.reportNumber || d.id,
      dateTimeLabel: d.tanggal || d.createdAt?.slice(0, 10) || '-',
      sortKeyIso: d.updatedAt || d.createdAt || '',
      pletonShift: `${d.peleton || '-'} / ${d.dinas || '-'}`,
      summary: d.ringkasan || `${d.patroli?.length || 0} sesi patroli`,
      statusLabel: d.isDraft ? (lang === 'en' ? 'Draft' : 'Draf') : (lang === 'en' ? 'Official' : 'Resmi'),
      syncBadge: resolveSyncBadge(d.syncStatus)
    });
  }

  activities.sort((a, b) => (b.sortKeyIso || '').localeCompare(a.sortKeyIso || ''));

  const monthStrikeRateRow =
    input.scope === 'dashboard' && !input.isDashboardAllTime
      ? execDataset.monthlyRows[input.selectedMonth]
      : null;

  const activeStrikeRateRaw = monthStrikeRateRow
    ? monthStrikeRateRow.strikeRateRaw
    : execDataset.summaryCards.strikeRateRaw;
  const activeStrikeRateDisplay = monthStrikeRateRow
    ? monthStrikeRateRow.strikeRateDisplay
    : execDataset.summaryCards.strikeRateDisplay;
  const activeDamageRateDisplay = monthStrikeRateRow
    ? monthStrikeRateRow.strikeDamageRateDisplay
    : execDataset.summaryCards.strikeDamageRateDisplay;
  const activeMovements = monthStrikeRateRow
    ? monthStrikeRateRow.aircraftMovements
    : execDataset.summaryCards.strikeRateMovementsDenominator;

  const evalRes = evaluateStrikeRateCategory(activeStrikeRateRaw, normalizedRateSettings, lang);

  let periodLabel = '';
  if (input.scope === 'today') {
    periodLabel = lang === 'en'
      ? `Today (${formatLocaleDate(now, lang, { day: '2-digit', month: 'long', year: 'numeric' })})`
      : `Hari Ini (${formatLocaleDate(now, lang, { day: '2-digit', month: 'long', year: 'numeric' })})`;
  } else if (input.scope === 'ytd') {
    periodLabel = lang === 'en' ? `Year-to-Date ${input.selectedYear}` : `Kumulatif Tahun ${input.selectedYear}`;
  } else if (input.scope === 'all' || (input.scope === 'dashboard' && input.isDashboardAllTime)) {
    periodLabel = lang === 'en' ? 'All Recorded Data' : 'Seluruh Data Tercatat';
  } else {
    periodLabel = `${formatMonthName(input.selectedMonth, lang)} ${input.selectedYear}`;
  }

  const kkopLabel =
    selectedKkopFilter === 'ALL'
      ? (lang === 'en' ? 'All Areas' : 'Semua Kawasan')
      : selectedKkopFilter === 'INSIDE_KKOP'
      ? (lang === 'en' ? 'Inside KKOP' : 'Di Dalam KKOP')
      : selectedKkopFilter === 'OUTSIDE_KKOP'
      ? (lang === 'en' ? 'Outside / Non-KKOP' : 'Di Luar / Tanpa Koordinat KKOP')
      : selectedKkopFilter;

  const activeDuty = getActiveDutyInfo();
  const pletonKey = activeDuty.pletonCode as 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA';
  const rosterMembers = input.activePersonnel?.[pletonKey] || [];
  const shiftCode = activeDuty.shiftType === 'PAGI' ? 'APME' : 'APMG';
  const activeShiftLabel = `${getDomainLabel('platoon', activeDuty.pletonCode, lang)} (${getShiftDisplay(shiftCode, lang)})`;

  const pendingOfflineCount = readOfflineSyncQueue(input.userUid).length;

  return {
    lang,
    scope: input.scope,
    periodLabel,
    kkopLabel,
    includeDrafts,
    includeTestData,
    generatedAtIso: now.toISOString(),
    generatedAtDisplay: formatLocaleDateTime(now, lang),
    generatedBy: input.generatedBy || 'Unit Wildlife Hazard CGK',
    syncStatus: input.syncStatus || 'synced',
    lastSyncTime: input.lastSyncTime || '-',
    pendingOfflineCount,
    activeShiftLabel,
    onDutyOfficers: rosterMembers.map((m) => `${m.nama} (${m.nik})`),
    counts: {
      officialTotal,
      draftTotal,
      worTotal: patrols.length,
      worValidated,
      whrTotal: occurrences.length,
      whrCompleted,
      whrActiveHazard: Math.max(0, occurrences.length - whrCompleted),
      whrHighExtreme,
      wsrTotal: strikes.length,
      wsrConfirmed,
      wsrDamaging,
      wsrNoDamage,
      wsrDamageUnknown,
      vehTotal: vehicles.length,
      vehServiceable,
      vehLimitation,
      vehUnserviceable,
      lkhTotal: daily.length,
      wildlifeObserved,
      selectiveLethalTotal
    },
    execDataset,
    strikeRateDisplay: activeStrikeRateDisplay,
    strikeRateRaw: activeStrikeRateRaw,
    strikeRateEvalLabel: evalRes.label,
    strikeDamageRateDisplay: activeDamageRateDisplay,
    movementsDisplay: activeMovements > 0 ? fmtInt(activeMovements, lang) : '0',
    kkopInsideCount,
    kkopTaggedCount,
    kkopSurfaceRows,
    kkopRunwayRows,
    topSpecies,
    recentActivities: activities.slice(0, 40),
    totalActivitiesMatched: activities.length
  };
}

export function buildOperationalSummaryPdfDocument(input: OperationalSummaryInput): {
  doc: jsPDF;
  snapshot: OperationalSummarySnapshot;
} {
  const snapshot = buildOperationalSummarySnapshot(input);
  const { lang } = snapshot;
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top Accent Bar
  doc.setFillColor(0, 43, 102);
  doc.rect(0, 0, pageWidth, 2.2, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 2.2, pageWidth, 0.8, 'F');

  let y = 8.5;

  // Corporate Logos
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) doc.addImage(logoUrl, 'PNG', 14, y, 42, 12);
  } catch {
    // ignore asset failure
  }
  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) doc.addImage(sealUrl, 'PNG', pageWidth - 28, y - 0.5, 14, 14);
  } catch {
    // ignore asset failure
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 43, 102);
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, y + 2.5, { align: 'center' });

  y += 5.2;
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(toAsciiPdfSafe(getRuntimeKopNamaDivisi().toUpperCase()), pageWidth / 2, y, { align: 'center' });

  y += 4.2;
  doc.setFontSize(7.5);
  doc.setTextColor(2, 132, 199);
  doc.text(
    toAsciiPdfSafe(
      lang === 'en'
        ? 'WILDLIFE HAZARD UNIT - SOEKARNO-HATTA INTERNATIONAL AIRPORT (CGK / WIII)'
        : 'UNIT WILDLIFE HAZARD - BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK / WIII)'
    ),
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  y += 5;
  const bannerW = 166;
  const bannerH = 7.5;
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.35);
  doc.roundedRect((pageWidth - bannerW) / 2, y, bannerW, bannerH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(3, 105, 161);
  doc.text(
    toAsciiPdfSafe(
      lang === 'en'
        ? 'REAL-TIME OPERATIONAL SUMMARY REPORT (LIVE SYNC)'
        : 'DOKUMEN RINGKASAN OPERASIONAL REAL-TIME (LIVE SYNC)'
    ),
    pageWidth / 2,
    y + 5.0,
    { align: 'center' }
  );

  y += bannerH + 3.5;

  // Real-Time Synchronization & Metadata Box
  const syncText =
    snapshot.syncStatus === 'synced'
      ? (lang === 'en' ? 'LIVE CLOUD SYNC ACTIVE' : 'SINKRONISASI CLOUD REAL-TIME AKTIF')
      : snapshot.syncStatus === 'error'
      ? (lang === 'en' ? 'OFFLINE / LOCAL CACHE MODE' : 'MODE CACHE / OFFLINE')
      : (lang === 'en' ? 'CONNECTING TO CLOUD' : 'MENGHUBUNGKAN KE CLOUD');

  const metaLines = [
    `${lang === 'en' ? 'Period' : 'Periode'}: ${snapshot.periodLabel}  |  ${lang === 'en' ? 'KKOP Filter' : 'Filter KKOP'}: ${snapshot.kkopLabel}  |  ${lang === 'en' ? 'Drafts' : 'Draf'}: ${snapshot.includeDrafts ? (lang === 'en' ? 'Included' : 'Disertakan') : (lang === 'en' ? 'Excluded (Official Only)' : 'Dikecualikan (Resmi Saja)')}`,
    `${lang === 'en' ? 'Sync Status' : 'Status Sync'}: ${syncText}  |  ${lang === 'en' ? 'Last Cloud Sync' : 'Sinkron Terakhir'}: ${snapshot.lastSyncTime}  |  ${lang === 'en' ? 'Offline Queue' : 'Antrean Offline'}: ${snapshot.pendingOfflineCount}`,
    `${lang === 'en' ? 'On-Duty Shift' : 'Dinas Aktif'}: ${snapshot.activeShiftLabel}  |  ${lang === 'en' ? 'Printed' : 'Dicetak'}: ${snapshot.generatedAtDisplay}  |  ${lang === 'en' ? 'Prepared By' : 'Oleh'}: ${snapshot.generatedBy}`
  ];

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, y, pageWidth - 28, 15.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(30, 41, 59);
  metaLines.forEach((line, idx) => {
    doc.text(toAsciiPdfSafe(line), 17, y + 4.3 + idx * 4.4);
  });

  y += 19;

  // Section I: Operational KPI Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 43, 102);
  doc.text(
    toAsciiPdfSafe(
      lang === 'en'
        ? 'I. REAL-TIME OPERATIONAL METRICS SUMMARY'
        : 'I. RINGKASAN KINERJA OPERASIONAL REAL-TIME'
    ),
    14,
    y
  );
  y += 2;

  const { counts } = snapshot;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: [
      [
        { content: toAsciiPdfSafe(lang === 'en' ? 'Document Verification Status' : 'Status Kelengkapan Dokumen'), styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`${lang === 'en' ? 'Official' : 'Resmi'}: ${fmtInt(counts.officialTotal, lang)}  |  ${lang === 'en' ? 'Active Drafts' : 'Draf Aktif'}: ${fmtInt(counts.draftTotal, lang)}`),
        { content: toAsciiPdfSafe(lang === 'en' ? 'Wildlife Observed (WOR)' : 'Satwa Teramati (WOR)'), styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`${fmtInt(counts.wildlifeObserved, lang)} ${lang === 'en' ? 'individuals' : 'ekor'}  (Selective Lethal: ${fmtInt(counts.selectiveLethalTotal, lang)})`)
      ],
      [
        { content: 'WOR (Observasi)', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`${fmtInt(counts.worTotal, lang)} ${lang === 'en' ? 'reports' : 'laporan'} (${lang === 'en' ? 'Validated' : 'Tervalidasi'}: ${fmtInt(counts.worValidated, lang)})`),
        { content: 'WHR (Hazard)', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`${fmtInt(counts.whrTotal, lang)} ${lang === 'en' ? 'events' : 'kejadian'} (${lang === 'en' ? 'Done' : 'Selesai'}: ${fmtInt(counts.whrCompleted, lang)} | ${lang === 'en' ? 'High/Ext' : 'Tinggi/Eks'}: ${fmtInt(counts.whrHighExtreme, lang)})`)
      ],
      [
        { content: 'WSR (Wildlife Strike)', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`${fmtInt(counts.wsrTotal, lang)} ${lang === 'en' ? 'incidents' : 'insiden'} (Dmg: ${fmtInt(counts.wsrDamaging, lang)} | NoDmg: ${fmtInt(counts.wsrNoDamage, lang)} | Unk: ${fmtInt(counts.wsrDamageUnknown, lang)})`),
        { content: toAsciiPdfSafe(lang === 'en' ? 'Fleet & Daily Log (VEH/LKH)' : 'Armada & Laporan Harian'), styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        toAsciiPdfSafe(`VEH: ${fmtInt(counts.vehTotal, lang)} (S:${counts.vehServiceable}/L:${counts.vehLimitation}/U:${counts.vehUnserviceable})  |  LKH: ${fmtInt(counts.lkhTotal, lang)}`)
      ]
    ],
    styles: {
      fontSize: 7.2,
      cellPadding: 2.1,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: 40 },
      1: { cellWidth: 51 },
      2: { cellWidth: 40 },
      3: { cellWidth: 51 }
    },
    margin: { left: 14, right: 14 }
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  y = doc.lastAutoTable.finalY + 5;

  // Section II: Strike Rate & Safety Analytics (Single-Source Engine)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 43, 102);
  doc.text(
    toAsciiPdfSafe(
      lang === 'en'
        ? 'II. STRIKE RATE & SAFETY PERFORMANCE (SINGLE-SOURCE ENGINE)'
        : 'II. KINERJA KESELAMATAN & STRIKE RATE (SINGLE-SOURCE ENGINE)'
    ),
    14,
    y
  );
  y += 2;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe('Strike Rate (/10.000 mov)'),
      toAsciiPdfSafe('Strike Damage Rate'),
      toAsciiPdfSafe(lang === 'en' ? 'Aircraft Movements' : 'Pergerakan Pesawat'),
      toAsciiPdfSafe(lang === 'en' ? 'Threshold Status' : 'Status Ambang')
    ]],
    body: [[
      toAsciiPdfSafe(snapshot.strikeRateDisplay),
      toAsciiPdfSafe(snapshot.strikeDamageRateDisplay),
      toAsciiPdfSafe(snapshot.movementsDisplay),
      toAsciiPdfSafe(snapshot.strikeRateEvalLabel)
    ]],
    headStyles: {
      fillColor: [0, 43, 102],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.3
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2
    },
    margin: { left: 14, right: 14 }
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  y = doc.lastAutoTable.finalY + 5;

  // Section III: KKOP Spatial & Top Species Recap
  if (snapshot.kkopSurfaceRows.length > 0 || snapshot.topSpecies.length > 0) {
    if (y > pageHeight - 55) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(0, 43, 102);
    doc.text(
      toAsciiPdfSafe(
        lang === 'en'
          ? 'III. SPATIAL KKOP RECAP & DOMINANT SPECIES'
          : 'III. REKAP SPASIAL KKOP & SPESIES DOMINAN'
      ),
      14,
      y
    );
    y += 2;

    if (snapshot.kkopSurfaceRows.length > 0) {
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        head: [[
          toAsciiPdfSafe(lang === 'en' ? 'KKOP Surface Area' : 'Kawasan KKOP'),
          'WOR',
          'WHR',
          'WSR',
          toAsciiPdfSafe('Total')
        ]],
        body: snapshot.kkopSurfaceRows.map((r) => [
          toAsciiPdfSafe(r.nama),
          String(r.wor),
          String(r.whr),
          String(r.wsr),
          String(r.total)
        ]),
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [30, 41, 59],
          fontStyle: 'bold',
          fontSize: 7.2
        },
        styles: { fontSize: 7.1, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
        columnStyles: {
          1: { halign: 'center', cellWidth: 18 },
          2: { halign: 'center', cellWidth: 18 },
          3: { halign: 'center', cellWidth: 18 },
          4: { halign: 'center', cellWidth: 18, fontStyle: 'bold' }
        },
        margin: { left: 14, right: 14 }
      });
      // @ts-expect-error autoTable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 3;
    }

    if (snapshot.topSpecies.length > 0) {
      const speciesLine = snapshot.topSpecies
        .map((sp) => `${sp.species} (${fmtInt(sp.count, lang)})`)
        .join('  *  ');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      const wrapped = doc.splitTextToSize(
        toAsciiPdfSafe(`${lang === 'en' ? 'Dominant Species' : 'Spesies Dominan'}: ${speciesLine}`),
        pageWidth - 28
      );
      doc.text(wrapped, 14, y + 2);
      y += wrapped.length * 3.5 + 3.5;
    }
  }

  // Section IV: Real-Time Operational Log Table
  if (y > pageHeight - 45) {
    doc.addPage();
    y = 18;
  }

  const nextSecNum = snapshot.kkopSurfaceRows.length > 0 || snapshot.topSpecies.length > 0 ? 'IV' : 'III';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 43, 102);
  doc.text(
    toAsciiPdfSafe(
      lang === 'en'
        ? `${nextSecNum}. LIVE OPERATIONAL DOCUMENTS LOG (${snapshot.recentActivities.length} of ${snapshot.totalActivitiesMatched} records)`
        : `${nextSecNum}. LOG DOKUMEN OPERASIONAL REAL-TIME (${snapshot.recentActivities.length} dari ${snapshot.totalActivitiesMatched} dokumen)`
    ),
    14,
    y
  );
  y += 2;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    head: [[
      'No',
      toAsciiPdfSafe(lang === 'en' ? 'Type / Doc No.' : 'Jenis / No. Dokumen'),
      toAsciiPdfSafe(lang === 'en' ? 'Time / Shift' : 'Waktu / Pleton'),
      toAsciiPdfSafe(lang === 'en' ? 'Operational Summary' : 'Ringkasan Operasional'),
      toAsciiPdfSafe(lang === 'en' ? 'Status / Sync' : 'Status / Sync')
    ]],
    body:
      snapshot.recentActivities.length > 0
        ? snapshot.recentActivities.map((row, idx) => [
            String(idx + 1),
            toAsciiPdfSafe(`${row.docType}\n${row.reportNumber}`),
            toAsciiPdfSafe(`${row.dateTimeLabel}\n${row.pletonShift}`),
            toAsciiPdfSafe(row.summary),
            toAsciiPdfSafe(`${row.statusLabel}\n[${row.syncBadge}]`)
          ])
        : [[
            '-',
            '-',
            '-',
            toAsciiPdfSafe(lang === 'en' ? 'No operational documents found for this filter.' : 'Tidak ada dokumen operasional pada filter periode ini.'),
            '-'
          ]],
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.1
    },
    styles: {
      fontSize: 6.8,
      cellPadding: 1.9,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'top'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 33, fontStyle: 'bold' },
      2: { cellWidth: 36 },
      3: { cellWidth: 79 },
      4: { cellWidth: 26, halign: 'center' }
    },
    margin: { top: 18, left: 14, right: 14, bottom: 17 }
  });

  // Running Header & Official Footer
  const acuan = normalizeAcuanRegulasi(input.execConfig?.acuanRegulasi);
  // @ts-expect-error jsPDF internal getNumberOfPages
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        toAsciiPdfSafe(
          lang === 'en' ? 'WHU Real-Time Operational Summary' : 'Ringkasan Operasional Real-Time WHU'
        ),
        14,
        10.5
      );
      doc.text(toAsciiPdfSafe(`${snapshot.periodLabel} (${i}/${totalPages})`), pageWidth - 14, 10.5, {
        align: 'right'
      });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(14, 12.5, pageWidth - 14, 12.5);
    }

    const footerY = pageHeight - 10;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, footerY - 2, pageWidth - 14, footerY - 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(toAsciiPdfSafe(formatOfficialFooter(lang, acuan)), 14, footerY + 2);

    doc.setFont('helvetica', 'bold');
    doc.text(
      toAsciiPdfSafe(lang === 'en' ? `Page ${i} of ${totalPages}` : `Halaman ${i} dari ${totalPages}`),
      pageWidth - 14,
      footerY + 2,
      { align: 'right' }
    );
  }

  return { doc, snapshot };
}

export function exportOperationalSummaryPdf(input: OperationalSummaryInput): OperationalSummarySnapshot {
  const { doc, snapshot } = buildOperationalSummaryPdfDocument(input);
  const slug = sanitizePdfFilename(snapshot.periodLabel).slice(0, 40) || 'Live';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  doc.save(`WHU_Ringkasan_Operasional_${slug}_${stamp}.pdf`);
  return snapshot;
}
