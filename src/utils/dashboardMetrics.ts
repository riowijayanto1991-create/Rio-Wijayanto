import {
  ExecutiveReportConfig,
  ManualMonthlyWSREntry,
  MonthlyReportDocument,
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../types';
import { DailyActivityReport } from '../types/dailyReport';
import { ZoneConfigItem, ZoneStatus } from '../types/zoneConfig';
import { AppLanguage } from '../i18n/types';
import { resolveCanonicalCode } from '../i18n/domainCodes';
import { getSortedActiveZones, deriveZoneStatus } from './patrolZoneCalculator';
import { parseFlexibleDate } from './i18nFormat';
import {
  buildExecutiveReportDataset,
  buildPeriodSummary
} from './executiveReportEngine';
import { resolvePeriodMovementFallback } from './strikeRateEngine';

export type DashboardDataMode = 'live' | 'simulation';

export interface CurrentShiftKey {
  dateYmd: string; // YYYY-MM-DD (Asia/Jakarta)
  shiftType: 'PAGI' | 'MALAM';
  shiftCode: 'APME' | 'APMG';
  pletonCode: 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA';
}

export interface ZoneLiveRow {
  zoneId: number;
  zoneName: string;
  shortName: string;
  subAreaTotal: number;
  subAreaFilled: number;
  totalEkor: number;
  status: ZoneStatus;
  alasan?: string;
  hasUnvalidatedReport: boolean;
  sourceReportId?: string;
  sourceReportNumber?: string;
}

export interface TrendDayBucket {
  dateYmd: string;
  label: string;
  worCount: number;
  whrCount: number;
  wsrCount: number;
  populasi: number;
}

export interface TopSpeciesRow {
  name: string;
  count: number;
  percentage: number;
}

export interface DashboardComputedMetrics {
  // Zone KPIs (Current Shift / Dinas Ini)
  observedZoneCount: number;
  totalZoneCount: number;
  zonesHaveUnvalidatedSource: boolean;
  zonesHaveValidatedSource: boolean;
  zoneRows: ZoneLiveRow[];
  currentShiftPatrolsCount: number;

  // Population KPI (Current Shift / Dinas Ini)
  currentShiftPopulation: number;
  populationHasUnvalidatedSource: boolean;

  // WHR Terbuka (Non-draft active occurrence reports)
  openWhrCount: number;
  openWhrUnvalidatedCount: number;
  openWhrHighExtremeCount: number;

  // WSR Bulan Ini + Strike Rate YTD (Synced 1:1 with executiveReportEngine / Analitik)
  wsrMonthCount: number;
  wsrMonthUnvalidatedCount: number;
  ytdStrikesCount: number;
  ytdMovementsCount: number;
  ytdStrikeRateDisplay: string;
  ytdStrikeDamageRateDisplay: string;
  ytdStrikeDamageUnknownCount: number;

  // Pending Approvals & Drafts
  pendingValidationCount: number;
  draftCounts: {
    wor: number;
    whr: number;
    wsr: number;
    veh: number;
    daily: number;
    total: number;
  };

  // 30-Day Trend & Top 5 Species (Non-draft last 30 days)
  trend30Days: TrendDayBucket[];
  trend30Totals: {
    wor: number;
    whr: number;
    wsr: number;
    populasi: number;
  };
  topSpecies30Days: TopSpeciesRow[];
}

export function toJakartaYmd(input: string | Date | null | undefined): string | null {
  const parsed = parseFlexibleDate(input);
  if (!parsed) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(parsed);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  if (!y || !m || !d) return null;
  return `${y}-${m}-${d}`;
}

export function resolveReportShiftType(
  dinas?: string,
  dinasCode?: string
): 'PAGI' | 'MALAM' | null {
  const code = String(dinasCode || '').toUpperCase().trim();
  if (code === 'APME' || code === 'PAGI') return 'PAGI';
  if (code === 'APMG' || code === 'MALAM') return 'MALAM';
  const raw = String(dinas || '').toLowerCase();
  if (!raw) return null;
  if (raw.includes('pagi') || raw.includes('apme') || raw.includes('08:00 - 20:00')) return 'PAGI';
  if (raw.includes('malam') || raw.includes('apmg') || raw.includes('20:00 - 08:00')) return 'MALAM';
  return null;
}

export function resolveReportPletonCode(
  pleton?: string,
  pletonCode?: string
): 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA' | null {
  const raw = `${pletonCode || ''} ${pleton || ''}`.toUpperCase();
  if (raw.includes('ALPHA')) return 'ALPHA';
  if (raw.includes('BRAVO')) return 'BRAVO';
  if (raw.includes('CHARLIE')) return 'CHARLIE';
  if (raw.includes('DELTA')) return 'DELTA';
  return null;
}

export function getPatrolObservedCount(patrol: PatrolReport): number {
  if (Array.isArray(patrol.zoneFindings) && patrol.zoneFindings.length > 0) {
    const sum = patrol.zoneFindings.reduce(
      (acc, f) => acc + Math.max(0, Math.floor(Number(f.count) || 0)),
      0
    );
    if (sum > 0 || Number(patrol.totalPopulasiTeramati || 0) === 0) {
      return sum;
    }
  }
  if (Number(patrol.totalPopulasiTeramati) > 0) {
    return Math.round(Number(patrol.totalPopulasiTeramati));
  }
  if (Array.isArray(patrol.temuanSatwa) && patrol.temuanSatwa.length > 0) {
    return patrol.temuanSatwa.reduce(
      (acc, s) => acc + Math.max(0, Math.floor(Number(s.jumlah) || 0)),
      0
    );
  }
  return 0;
}

export function filterDatasetByDataMode<T extends { isTestData?: boolean }>(
  items: T[],
  mode: DashboardDataMode
): T[] {
  if (mode === 'simulation') {
    return items.filter((item) => Boolean(item.isTestData));
  }
  return items.filter((item) => !item.isTestData);
}

export function computeDashboardMetrics(params: {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles: VehicleCheckReport[];
  dailyReports: DailyActivityReport[];
  monthlyDocuments: MonthlyReportDocument[];
  manualEntries: Record<number, ManualMonthlyWSREntry>;
  execConfig: ExecutiveReportConfig;
  zones: ZoneConfigItem[];
  currentShift: CurrentShiftKey;
  dataMode: DashboardDataMode;
  pletonFilter?: 'ALL' | 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA';
  lang: AppLanguage;
}): DashboardComputedMetrics {
  const {
    patrols,
    occurrences,
    strikes,
    vehicles,
    dailyReports,
    monthlyDocuments,
    manualEntries,
    execConfig,
    zones,
    currentShift,
    dataMode,
    pletonFilter = 'ALL',
    lang
  } = params;

  const modePatrols = filterDatasetByDataMode(patrols, dataMode);
  const modeOccurrences = filterDatasetByDataMode(occurrences, dataMode);
  const modeStrikes = filterDatasetByDataMode(strikes, dataMode);
  const modeVehicles = filterDatasetByDataMode(vehicles, dataMode);
  const modeDaily = filterDatasetByDataMode(dailyReports, dataMode);

  // Draft counts (including LKH dailyReports)
  const draftCounts = {
    wor: modePatrols.filter((p) => Boolean(p.isDraft)).length,
    whr: modeOccurrences.filter((o) => Boolean(o.isDraft)).length,
    wsr: modeStrikes.filter((s) => Boolean(s.isDraft)).length,
    veh: modeVehicles.filter((v) => Boolean(v.isDraft)).length,
    daily: modeDaily.filter((d) => Boolean(d.isDraft)).length,
    total: 0
  };
  draftCounts.total =
    draftCounts.wor + draftCounts.whr + draftCounts.wsr + draftCounts.veh + draftCounts.daily;

  const nonDraftPatrols = modePatrols.filter((p) => !p.isDraft);
  const nonDraftOccurrences = modeOccurrences.filter((o) => !o.isDraft);
  const nonDraftStrikes = modeStrikes.filter((s) => !s.isDraft);

  // Apply optional platoon filter for shift-level view/feed if selected
  const matchesPleton = (p?: string, pc?: string) => {
    if (pletonFilter === 'ALL') return true;
    return resolveReportPletonCode(p, pc) === pletonFilter;
  };

  // Current Shift WORs (Dinas Berjalan on current WIB date)
  const currentShiftPatrols = nonDraftPatrols.filter((p) => {
    const ymd = toJakartaYmd(p.hariTanggal || p.createdAt);
    if (ymd !== currentShift.dateYmd) return false;
    const shift = resolveReportShiftType(p.dinas, p.dinasCode);
    if (shift && shift !== currentShift.shiftType) return false;
    return matchesPleton(p.pleton, p.pletonCode);
  });

  // Sort chronological newest-first so latest zone observation wins
  const sortedShiftPatrols = [...currentShiftPatrols].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const activeZones = getSortedActiveZones(zones);
  const zoneRows: ZoneLiveRow[] = activeZones.map((zone) => {
    const subAreaTotal = (zone.subAreas || []).filter((sa) => sa.aktif !== false).length;
    let resolvedStatus: ZoneStatus = 'belum';
    let resolvedAlasan: string | undefined;
    let totalEkor = 0;
    const filledSubAreaKeys = new Set<string>();
    let hasUnvalidatedReport = false;
    let sourceReportId: string | undefined;
    let sourceReportNumber: string | undefined;

    for (const p of sortedShiftPatrols) {
      const entries = p.zoneEntries || [];
      const findings = (p.zoneFindings || []).filter((f) => f.zoneId === zone.id);
      const entry = entries.find((e) => e.zoneId === zone.id);

      if (entry || findings.length > 0) {
        const st = deriveZoneStatus(entry, findings);
        if (!sourceReportId) {
          sourceReportId = p.id;
          sourceReportNumber = p.reportNumber;
        }
        if (p.reportStatusCode !== 'VALIDATED') {
          hasUnvalidatedReport = true;
        }
        // Prefer any observed/finding status over 'belum' across multiple patrols in same shift
        if (st === 'ada_temuan') {
          resolvedStatus = 'ada_temuan';
        } else if (st === 'nihil' && resolvedStatus !== 'ada_temuan') {
          resolvedStatus = 'nihil';
        } else if (st === 'tidak_diamati' && resolvedStatus === 'belum') {
          resolvedStatus = 'tidak_diamati';
          resolvedAlasan = entry?.alasan;
        }

        findings.forEach((f) => {
          const cnt = Math.max(0, Math.floor(Number(f.count) || 0));
          totalEkor += cnt;
          if (cnt > 0 && (f.subAreaId || f.subAreaNama)) {
            filledSubAreaKeys.add((f.subAreaId || f.subAreaNama || '').toLowerCase());
          }
        });
      } else if (Array.isArray(p.ruteZonaIds) && p.ruteZonaIds.includes(zone.id)) {
        // Legacy fallback when patrol covered zone without zoneEntries array
        if (!sourceReportId) {
          sourceReportId = p.id;
          sourceReportNumber = p.reportNumber;
        }
        if (p.reportStatusCode !== 'VALIDATED') {
          hasUnvalidatedReport = true;
        }
        if (resolvedStatus === 'belum') {
          resolvedStatus = p.totalPopulasiTeramati > 0 ? 'ada_temuan' : 'nihil';
        }
      }
    }

    // If status is Nihil (observed & clear) with 0 findings, consider sub-areas inspected if zone entry existed
    const subAreaFilled =
      filledSubAreaKeys.size > 0
        ? Math.min(subAreaTotal || filledSubAreaKeys.size, filledSubAreaKeys.size)
        : resolvedStatus === 'nihil' && subAreaTotal > 0
        ? subAreaTotal
        : 0;

    const shortName = zone.nama.replace(/^Zona\s+\d+\s*[—-]\s*/i, '').trim() || zone.nama;

    return {
      zoneId: zone.id,
      zoneName: zone.nama,
      shortName,
      subAreaTotal,
      subAreaFilled,
      totalEkor,
      status: resolvedStatus,
      alasan: resolvedAlasan,
      hasUnvalidatedReport,
      sourceReportId,
      sourceReportNumber
    };
  });

  // Zona Diamati: ONLY counts 'nihil' or 'ada_temuan' (NOT 'tidak_diamati' or 'belum')
  const observedZoneCount = zoneRows.filter(
    (z) => z.status === 'nihil' || z.status === 'ada_temuan'
  ).length;
  const zonesHaveUnvalidatedSource = currentShiftPatrols.some(
    (p) => p.reportStatusCode !== 'VALIDATED'
  );
  const zonesHaveValidatedSource = currentShiftPatrols.some(
    (p) => p.reportStatusCode === 'VALIDATED'
  );

  const currentShiftPopulation = currentShiftPatrols.reduce(
    (sum, p) => sum + getPatrolObservedCount(p),
    0
  );

  // WHR Terbuka: all non-draft WHRs whose status != COMPLETED
  const openWhRs = nonDraftOccurrences.filter(
    (o) =>
      resolveCanonicalCode('occurrenceStatus', o.statusCode || o.status).code !== 'COMPLETED' &&
      matchesPleton(o.pleton, o.pletonCode)
  );
  const openWhrCount = openWhRs.length;
  const openWhrUnvalidatedCount = openWhRs.filter(
    (o) => o.reportStatusCode !== 'VALIDATED'
  ).length;
  const openWhrHighExtremeCount = openWhRs.filter(
    (o) =>
      o.riskAssessment?.residualTier === 'High' || o.riskAssessment?.residualTier === 'Extreme'
  ).length;

  // WSR Bulan Ini + Strike Rate YTD — Single Source of Truth matching Analitik (`wildlife-dashboard`)
  const nowJakartaYmd = currentShift.dateYmd;
  const currentYear = Number(nowJakartaYmd.slice(0, 4)) || new Date().getFullYear();
  const currentMonthIdx = Math.max(0, Math.min(11, (Number(nowJakartaYmd.slice(5, 7)) || 1) - 1));

  // Important: when in live mode, feed non-test data to executiveReportEngine; in simulation, feed test strikes directly
  const execDataset =
    dataMode === 'live'
      ? buildExecutiveReportDataset({
          yearNum: currentYear,
          patrols: nonDraftPatrols,
          occurrences: nonDraftOccurrences,
          strikes: nonDraftStrikes,
          monthlyDocuments,
          manualEntries: currentYear !== 2025 ? manualEntries : undefined,
          manualEntries2025: currentYear === 2025 ? manualEntries : undefined,
          config: execConfig,
          lang
        })
      : buildExecutiveReportDataset({
          yearNum: currentYear,
          patrols: nonDraftPatrols,
          occurrences: nonDraftOccurrences,
          strikes: nonDraftStrikes,
          monthlyDocuments: [],
          config: execConfig,
          lang
        });

  const currentMonthRow = execDataset.monthlyRows.find((r) => r.monthIndex === currentMonthIdx);
  const wsrMonthCount = currentMonthRow ? currentMonthRow.totalStrike : 0;

  const currentMonthLiveStrikes = nonDraftStrikes.filter((s) => {
    const ymd = toJakartaYmd(s.hariTanggal || s.createdAt);
    if (!ymd) return false;
    return Number(ymd.slice(0, 4)) === currentYear && Number(ymd.slice(5, 7)) - 1 === currentMonthIdx;
  });
  const wsrMonthUnvalidatedCount = currentMonthLiveStrikes.filter(
    (s) => s.reportStatusCode !== 'VALIDATED'
  ).length;

  const fallbackMovements =
    dataMode === 'live' ? resolvePeriodMovementFallback(execConfig, String(currentYear)) : null;
  const ytdSummary = buildPeriodSummary(execDataset.monthlyRows, {
    periodMovementTotalFallback: fallbackMovements?.totalMovements,
    periodMovementSource: fallbackMovements?.source,
    periodMovementArrivals: fallbackMovements?.arrivals,
    periodMovementDepartures: fallbackMovements?.departures,
    lang
  });

  // Pending validations across all non-draft reports (for Supervisor/Admin)
  const pendingValidationCount =
    nonDraftPatrols.filter((p) => p.reportStatusCode !== 'VALIDATED').length +
    nonDraftOccurrences.filter((o) => o.reportStatusCode !== 'VALIDATED').length +
    nonDraftStrikes.filter((s) => s.reportStatusCode !== 'VALIDATED').length;

  // 30-day sliding window in Asia/Jakarta
  const todayNoon = new Date(`${nowJakartaYmd}T12:00:00+07:00`);
  const dayBuckets: TrendDayBucket[] = [];
  const bucketMap = new Map<string, TrendDayBucket>();

  for (let i = 29; i >= 0; i--) {
    const d = new Date(todayNoon.getTime() - i * 86400000);
    const ymd = toJakartaYmd(d) || nowJakartaYmd;
    const label = `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
    const bucket: TrendDayBucket = {
      dateYmd: ymd,
      label,
      worCount: 0,
      whrCount: 0,
      wsrCount: 0,
      populasi: 0
    };
    dayBuckets.push(bucket);
    bucketMap.set(ymd, bucket);
  }

  const speciesCounts = new Map<string, number>();

  nonDraftPatrols.forEach((p) => {
    if (!matchesPleton(p.pleton, p.pletonCode)) return;
    const ymd = toJakartaYmd(p.hariTanggal || p.createdAt);
    if (!ymd) return;
    const bucket = bucketMap.get(ymd);
    if (!bucket) return;
    const pop = getPatrolObservedCount(p);
    bucket.worCount += 1;
    bucket.populasi += pop;

    if (Array.isArray(p.zoneFindings) && p.zoneFindings.length > 0) {
      p.zoneFindings.forEach((f) => {
        const cnt = Math.max(0, Math.floor(Number(f.count) || 0));
        if (cnt > 0 && f.speciesNama) {
          speciesCounts.set(f.speciesNama, (speciesCounts.get(f.speciesNama) || 0) + cnt);
        }
      });
    } else if (Array.isArray(p.temuanSatwa)) {
      p.temuanSatwa.forEach((s) => {
        const cnt = Math.max(0, Math.floor(Number(s.jumlah) || 0));
        if (cnt > 0 && s.spesies) {
          speciesCounts.set(s.spesies, (speciesCounts.get(s.spesies) || 0) + cnt);
        }
      });
    }
  });

  nonDraftOccurrences.forEach((o) => {
    if (!matchesPleton(o.pleton, o.pletonCode)) return;
    const ymd = toJakartaYmd(o.hariTanggal || o.createdAt);
    if (!ymd) return;
    const bucket = bucketMap.get(ymd);
    if (bucket) bucket.whrCount += 1;
  });

  nonDraftStrikes.forEach((s) => {
    const ymd = toJakartaYmd(s.hariTanggal || s.createdAt);
    if (!ymd) return;
    const bucket = bucketMap.get(ymd);
    if (bucket) bucket.wsrCount += 1;
  });

  const trend30Totals = dayBuckets.reduce(
    (acc, b) => ({
      wor: acc.wor + b.worCount,
      whr: acc.whr + b.whrCount,
      wsr: acc.wsr + b.wsrCount,
      populasi: acc.populasi + b.populasi
    }),
    { wor: 0, whr: 0, wsr: 0, populasi: 0 }
  );

  const totalSpeciesEkor = Array.from(speciesCounts.values()).reduce((a, b) => a + b, 0);
  const topSpecies30Days: TopSpeciesRow[] = Array.from(speciesCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({
      name,
      count,
      percentage: totalSpeciesEkor > 0 ? Math.round((count / totalSpeciesEkor) * 100) : 0
    }));

  return {
    observedZoneCount,
    totalZoneCount: zoneRows.length || 6,
    zonesHaveUnvalidatedSource,
    zonesHaveValidatedSource,
    zoneRows,
    currentShiftPatrolsCount: currentShiftPatrols.length,
    currentShiftPopulation,
    populationHasUnvalidatedSource: zonesHaveUnvalidatedSource,
    openWhrCount,
    openWhrUnvalidatedCount,
    openWhrHighExtremeCount,
    wsrMonthCount,
    wsrMonthUnvalidatedCount,
    ytdStrikesCount: ytdSummary.strikes,
    ytdMovementsCount: ytdSummary.movements,
    ytdStrikeRateDisplay: ytdSummary.strikeRateDisplay,
    ytdStrikeDamageRateDisplay: ytdSummary.strikeDamageRateDisplay,
    ytdStrikeDamageUnknownCount: ytdSummary.damageUnknown,
    pendingValidationCount,
    draftCounts,
    trend30Days: dayBuckets,
    trend30Totals,
    topSpecies30Days
  };
}
