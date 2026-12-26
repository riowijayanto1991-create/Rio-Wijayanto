/**
 * WBWHI Phase 7 — Pure Executive & GIS Analytics Engine (CGK / WIII)
 *
 * Aggregates stored WIII meteorological observations (METAR_WIII & OPEN_METEO),
 * synchronized wildlife events (WOR / WHR / WSR), correlation metrics, runway
 * crosswind exposure, and Zona 1-6 patterns.
 *
 * Zero fabrication: missing meteorological or GPS fields remain null / unmapped
 * and are explicitly surfaced via dataQuality counters.
 */

import {
  AnalyticsDailyTrendPoint,
  AnalyticsGeoIncidentPoint,
  AnalyticsRunwayExposureRow,
  AnalyticsTimeBucketWeatherRow,
  AnalyticsWeatherRegimeId,
  AnalyticsZoneWeatherMatrixRow,
  WbwhiAnalyticsSummaryResponse,
  WeatherObservationRecord,
  WildlifeEventRecord,
  WildlifeSourceReportType,
  WildlifeTimeOfDayBucket
} from '../types/wbwhi';
import { computeRunwayWindComponents } from './wbwhiChartUtils';
import { computeWbwhiCorrelationAnalysis } from './wbwhiCorrelationEngine';

export interface ComputeWbwhiAnalyticsInput {
  observations: WeatherObservationRecord[];
  events: WildlifeEventRecord[];
  days?: number | null;
  sourceType?: WildlifeSourceReportType | 'ALL';
  zoneId?: number | null;
  isStale?: boolean;
  staleReason?: string | null;
  nowMs?: number;
}

const ZONE_LABELS: Record<number, string> = {
  1: 'Zona 1 (Runway Selatan 07R/25L)',
  2: 'Zona 2 (Runway Tengah 07L/25R)',
  3: 'Zona 3 (Runway Utara 06/24)',
  4: 'Zona 4 (Taxiway West/East & Apron)',
  5: 'Zona 5 (Area Penunjang & Drainase Operasional)',
  6: 'Zona 6 (Terminal, Kargo & Buffer)'
};

const TIME_BUCKETS: Array<{ id: WildlifeTimeOfDayBucket; label: string }> = [
  { id: 'SUBUH', label: 'Subuh (04:00–05:59)' },
  { id: 'PAGI', label: 'Pagi (06:00–10:59)' },
  { id: 'SIANG', label: 'Siang (11:00–14:59)' },
  { id: 'SORE', label: 'Sore (15:00–18:29)' },
  { id: 'MALAM', label: 'Malam (18:30–03:59)' }
];

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatWibDateTimeText(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 3600 * 1000);
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const m = MONTHS_SHORT_ID[wib.getUTCMonth()];
  const y = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${d} ${m} ${y} ${hh}:${mm} WIB`;
}

function getWibDateKey(isoUtc: string): string | null {
  const dt = new Date(isoUtc);
  if (isNaN(dt.getTime())) return null;
  const wib = new Date(dt.getTime() + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateKeyLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (monthIdx < 0 || monthIdx > 11 || isNaN(day)) return dateKey;
  return `${String(day).padStart(2, '0')} ${MONTHS_SHORT_ID[monthIdx]}`;
}

function getUtcHourBucket(isoUtc: string): string | null {
  const dt = new Date(isoUtc);
  if (isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 13); // YYYY-MM-DDTHH
}

function avgOrNull(values: number[], decimals: number = 1): number | null {
  if (values.length === 0) return null;
  const factor = Math.pow(10, decimals);
  const sum = values.reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * factor) / factor;
}

function roundTo(val: number, decimals: number = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function isValidCoordinatePair(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function classifyEventWeatherRegime(ev: WildlifeEventRecord): AnalyticsWeatherRegimeId {
  const mw = ev.matchedWeather;
  if (!mw) return 'UNMATCHED';
  if (mw.thunderstorm) return 'THUNDERSTORM';
  if (mw.rainfallMm !== null && mw.rainfallMm >= 0.5) return 'RAIN';
  if (mw.visibilityM !== null && mw.visibilityM < 5000) return 'LOW_VIS';
  if ((mw.windSpeedKt !== null && mw.windSpeedKt >= 12) || (mw.windGustKt !== null && mw.windGustKt >= 16)) {
    return 'HIGH_WIND';
  }
  return 'CLEAR_CALM';
}

function formatEventWeatherSummary(ev: WildlifeEventRecord): string {
  const mw = ev.matchedWeather;
  if (!mw) {
    return 'Belum ada observasi cuaca WIII dalam jendela waktu pencocokan';
  }
  const segs: string[] = [];
  if (mw.weatherDescription) segs.push(mw.weatherDescription);
  if (mw.temperatureC !== null) segs.push(`${mw.temperatureC}°C`);
  if (mw.windSpeedKt !== null) {
    segs.push(`Angin ${mw.windDirectionCardinal} ${mw.windSpeedKt} kt`);
  }
  if (mw.rainfallMm !== null && mw.rainfallMm > 0) segs.push(`Hujan ${mw.rainfallMm} mm`);
  if (mw.visibilityM !== null) segs.push(`Vis ${mw.visibilityM} m`);
  return segs.join(' · ') || 'Snapshot meteorologi tersedia';
}

function doesEventMatchRunway(ev: WildlifeEventRecord, runwayId: '07R/25L' | '07L/25R' | '06/24'): boolean {
  if (ev.zoneId === 1) return runwayId === '07R/25L';
  if (ev.zoneId === 2) return runwayId === '07L/25R';
  if (ev.zoneId === 3) return runwayId === '06/24';

  const text = `${ev.runwayOrGrid || ''} ${ev.subAreaName || ''} ${ev.zoneName || ''}`.toLowerCase();
  if (runwayId === '07R/25L') {
    return (
      text.includes('07r') ||
      text.includes('25l') ||
      text.includes('rwy 1') ||
      text.includes('runway 1') ||
      text.includes('selatan')
    );
  }
  if (runwayId === '07L/25R') {
    return (
      text.includes('07l') ||
      text.includes('25r') ||
      text.includes('rwy 2') ||
      text.includes('runway 2') ||
      text.includes('tengah')
    );
  }
  return (
    text.includes('06') ||
    text.includes('24') ||
    text.includes('rwy 3') ||
    text.includes('runway 3') ||
    text.includes('utara')
  );
}

export function computeWbwhiAnalyticsSummary(
  input: ComputeWbwhiAnalyticsInput
): WbwhiAnalyticsSummaryResponse {
  const nowMs = input.nowMs ?? Date.now();
  const nowDate = new Date(nowMs);
  const days = typeof input.days === 'number' && Number.isFinite(input.days) && input.days > 0 ? input.days : null;
  const sourceType = input.sourceType ?? 'ALL';
  const zoneId = typeof input.zoneId === 'number' && input.zoneId >= 1 && input.zoneId <= 6 ? input.zoneId : null;
  const cutoffMs = days !== null ? nowMs - days * 24 * 3600 * 1000 : null;

  // 1. Filter observations by time window
  const filteredObs = input.observations
    .filter((obs) => {
      if (cutoffMs === null) return true;
      const t = new Date(obs.observationTimestampUtc).getTime();
      return Number.isFinite(t) && t >= cutoffMs && t <= nowMs + 3600 * 1000;
    })
    .sort((a, b) => new Date(a.observationTimestampUtc).getTime() - new Date(b.observationTimestampUtc).getTime());

  // 2. Filter events by time window, report source type, and zone
  const filteredEvents = input.events
    .filter((ev) => !ev.isDraft)
    .filter((ev) => {
      if (cutoffMs !== null) {
        const t = new Date(ev.eventTimestampUtc).getTime();
        if (!Number.isFinite(t) || t < cutoffMs) return false;
      }
      if (sourceType !== 'ALL' && ev.sourceReportType !== sourceType) return false;
      if (zoneId !== null && ev.zoneId !== zoneId) return false;
      return true;
    })
    .sort((a, b) => new Date(b.eventTimestampUtc).getTime() - new Date(a.eventTimestampUtc).getTime());

  // 3. Observation & Event quality metrics
  const actualMetarObs = filteredObs.filter((o) => o.source === 'METAR_WIII');
  const modelObs = filteredObs.filter((o) => o.source === 'OPEN_METEO');

  const matchedActualCount = filteredEvents.filter((e) => e.weatherMatchStatus === 'MATCHED_ACTUAL').length;
  const matchedModelCount = filteredEvents.filter((e) => e.weatherMatchStatus === 'MATCHED_MODEL').length;
  const matchedWeatherEvents = matchedActualCount + matchedModelCount;
  const unmatchedEventsCount = filteredEvents.length - matchedWeatherEvents;

  // 4. Deduplicated hourly rainfall accumulator (so 10-min METAR repeats in same hour are not double-summed)
  const hourlyRainfallMap = new Map<string, { dateKeyWib: string; metarRain: number | null; modelRain: number | null }>();
  for (const obs of filteredObs) {
    const hourKey = getUtcHourBucket(obs.observationTimestampUtc);
    const dateKeyWib = getWibDateKey(obs.observationTimestampUtc);
    if (!hourKey || !dateKeyWib) continue;
    if (obs.rainfallMm === null || !Number.isFinite(obs.rainfallMm)) continue;

    const existing = hourlyRainfallMap.get(hourKey) || { dateKeyWib, metarRain: null, modelRain: null };
    if (obs.source === 'METAR_WIII') {
      existing.metarRain = existing.metarRain === null ? obs.rainfallMm : Math.max(existing.metarRain, obs.rainfallMm);
    } else {
      existing.modelRain = existing.modelRain === null ? obs.rainfallMm : Math.max(existing.modelRain, obs.rainfallMm);
    }
    hourlyRainfallMap.set(hourKey, existing);
  }

  const dailyRainfallTotals = new Map<string, number>();
  let cumulativeRainfallMm = 0;
  for (const entry of hourlyRainfallMap.values()) {
    const rainVal = entry.metarRain !== null ? entry.metarRain : (entry.modelRain ?? 0);
    cumulativeRainfallMm += rainVal;
    dailyRainfallTotals.set(entry.dateKeyWib, (dailyRainfallTotals.get(entry.dateKeyWib) ?? 0) + rainVal);
  }
  cumulativeRainfallMm = roundTo(cumulativeRainfallMm, 1);

  // 5. Daily Trends Aggregation (Weather + Wildlife Events by WIB date)
  interface DailyBucket {
    temps: number[];
    rhs: number[];
    winds: number[];
    maxWind: number | null;
    minVis: number | null;
    weatherSamples: number;
    wildlifeEvents: number;
    wildlifeIndividuals: number;
    strikeCount: number;
    rainyEvents: number;
  }

  const dailyMap = new Map<string, DailyBucket>();
  const ensureDay = (dateKey: string): DailyBucket => {
    let b = dailyMap.get(dateKey);
    if (!b) {
      b = {
        temps: [],
        rhs: [],
        winds: [],
        maxWind: null,
        minVis: null,
        weatherSamples: 0,
        wildlifeEvents: 0,
        wildlifeIndividuals: 0,
        strikeCount: 0,
        rainyEvents: 0
      };
      dailyMap.set(dateKey, b);
    }
    return b;
  };

  for (const obs of filteredObs) {
    const key = getWibDateKey(obs.observationTimestampUtc);
    if (!key) continue;
    const b = ensureDay(key);
    b.weatherSamples++;
    if (obs.temperatureC !== null && Number.isFinite(obs.temperatureC)) b.temps.push(obs.temperatureC);
    if (obs.relativeHumidityPct !== null && Number.isFinite(obs.relativeHumidityPct)) b.rhs.push(obs.relativeHumidityPct);
    if (obs.windSpeedKt !== null && Number.isFinite(obs.windSpeedKt)) {
      b.winds.push(obs.windSpeedKt);
      b.maxWind = b.maxWind === null ? obs.windSpeedKt : Math.max(b.maxWind, obs.windSpeedKt);
    }
    if (obs.windGustKt !== null && Number.isFinite(obs.windGustKt)) {
      b.maxWind = b.maxWind === null ? obs.windGustKt : Math.max(b.maxWind, obs.windGustKt);
    }
    if (obs.visibilityM !== null && Number.isFinite(obs.visibilityM)) {
      b.minVis = b.minVis === null ? obs.visibilityM : Math.min(b.minVis, obs.visibilityM);
    }
  }

  for (const ev of filteredEvents) {
    const key = ev.dateKeyWib || getWibDateKey(ev.eventTimestampUtc);
    if (!key) continue;
    const b = ensureDay(key);
    b.wildlifeEvents++;
    b.wildlifeIndividuals += ev.count;
    if (ev.sourceReportType === 'WSR') b.strikeCount++;
    if (ev.matchedWeather && ((ev.matchedWeather.rainfallMm ?? 0) >= 0.5 || ev.matchedWeather.thunderstorm)) {
      b.rainyEvents++;
    }
  }

  const dailyTrends: AnalyticsDailyTrendPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKeyWib, b]) => ({
      dateKeyWib,
      label: formatDateKeyLabel(dateKeyWib),
      weatherSamples: b.weatherSamples,
      avgTempC: avgOrNull(b.temps, 1),
      avgHumidityPct: avgOrNull(b.rhs, 0),
      avgWindKt: avgOrNull(b.winds, 1),
      maxWindKt: b.maxWind !== null ? roundTo(b.maxWind, 1) : null,
      rainfallTotalMm: dailyRainfallTotals.has(dateKeyWib) ? roundTo(dailyRainfallTotals.get(dateKeyWib)!, 1) : (b.weatherSamples > 0 ? 0 : null),
      minVisibilityM: b.minVis !== null ? Math.round(b.minVis) : null,
      wildlifeEvents: b.wildlifeEvents,
      wildlifeIndividuals: b.wildlifeIndividuals,
      strikeCount: b.strikeCount,
      rainyEvents: b.rainyEvents
    }));

  // 6. Time-of-Day Bucket Stats
  const timeBucketStats: AnalyticsTimeBucketWeatherRow[] = TIME_BUCKETS.map((tb) => {
    const matching = filteredEvents.filter((e) => e.timeBucket === tb.id);
    const temps = matching
      .map((e) => e.matchedWeather?.temperatureC)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const rhs = matching
      .map((e) => e.matchedWeather?.relativeHumidityPct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const winds = matching
      .map((e) => e.matchedWeather?.windSpeedKt)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const rainyEventsCount = matching.filter(
      (e) => e.matchedWeather && ((e.matchedWeather.rainfallMm ?? 0) >= 0.5 || e.matchedWeather.thunderstorm)
    ).length;

    return {
      bucket: tb.id,
      label: tb.label,
      eventsCount: matching.length,
      individualsCount: matching.reduce((acc, e) => acc + e.count, 0),
      strikeCount: matching.filter((e) => e.sourceReportType === 'WSR').length,
      avgTempC: avgOrNull(temps, 1),
      avgHumidityPct: avgOrNull(rhs, 0),
      avgWindKt: avgOrNull(winds, 1),
      rainyEventsCount
    };
  });

  // 7. Zone 1-6 x Weather Matrix
  const zoneIds: Array<number | null> = [1, 2, 3, 4, 5, 6];
  const hasUnzoned = filteredEvents.some((e) => e.zoneId === null || e.zoneId < 1 || e.zoneId > 6);
  if (hasUnzoned) zoneIds.push(null);

  const zoneMatrix: AnalyticsZoneWeatherMatrixRow[] = zoneIds.map((zid) => {
    const matching = filteredEvents.filter((e) =>
      zid === null ? e.zoneId === null || e.zoneId < 1 || e.zoneId > 6 : e.zoneId === zid
    );
    const temps = matching
      .map((e) => e.matchedWeather?.temperatureC)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const winds = matching
      .map((e) => e.matchedWeather?.windSpeedKt)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    const speciesTotals = new Map<string, number>();
    for (const ev of matching) {
      speciesTotals.set(ev.speciesCanonical, (speciesTotals.get(ev.speciesCanonical) ?? 0) + ev.count);
    }
    const topSpeciesEntry = Array.from(speciesTotals.entries()).sort((a, b) => b[1] - a[1])[0];

    return {
      zoneId: zid,
      zoneLabel: zid !== null ? ZONE_LABELS[zid] : 'Area Lainnya / Di Luar Zona 1–6',
      eventsCount: matching.length,
      individualsCount: matching.reduce((acc, e) => acc + e.count, 0),
      strikeCount: matching.filter((e) => e.sourceReportType === 'WSR').length,
      matchedEventsCount: matching.filter((e) => e.matchedWeather !== null).length,
      rainyEventsCount: matching.filter(
        (e) => e.matchedWeather && ((e.matchedWeather.rainfallMm ?? 0) >= 0.5 || e.matchedWeather.thunderstorm)
      ).length,
      lowVisEventsCount: matching.filter(
        (e) => e.matchedWeather?.visibilityM !== null && e.matchedWeather?.visibilityM !== undefined && e.matchedWeather.visibilityM < 5000
      ).length,
      thunderstormEventsCount: matching.filter((e) => Boolean(e.matchedWeather?.thunderstorm)).length,
      avgTempC: avgOrNull(temps, 1),
      avgWindKt: avgOrNull(winds, 1),
      topSpecies: topSpeciesEntry ? topSpeciesEntry[0] : null
    };
  });

  // 8. Active Wind Vector & Runway Exposure
  const latestMetar = [...actualMetarObs].sort(
    (a, b) => new Date(b.observationTimestampUtc).getTime() - new Date(a.observationTimestampUtc).getTime()
  )[0] || null;
  const latestModel = [...modelObs].sort(
    (a, b) => new Date(b.observationTimestampUtc).getTime() - new Date(a.observationTimestampUtc).getTime()
  )[0] || null;

  const windSourceObs =
    latestMetar && latestMetar.windDirectionDeg !== null && latestMetar.windSpeedKt !== null
      ? latestMetar
      : latestModel && latestModel.windDirectionDeg !== null && latestModel.windSpeedKt !== null
      ? latestModel
      : latestMetar || latestModel || null;

  const activeWindVector = {
    windDirectionDeg: windSourceObs?.windDirectionDeg ?? null,
    windDirectionCardinal: windSourceObs?.windDirectionCardinal ?? '--',
    windSpeedKt: windSourceObs?.windSpeedKt ?? null,
    windGustKt: windSourceObs?.windGustKt ?? null,
    sourceLabel: windSourceObs ? windSourceObs.sourceName : null,
    timestampWib: windSourceObs ? windSourceObs.observationTimestampWib : null
  };

  const runwayComponents = computeRunwayWindComponents(
    activeWindVector.windDirectionDeg,
    activeWindVector.windSpeedKt
  );

  const RUNWAY_META: Array<{
    runwayId: '07R/25L' | '07L/25R' | '06/24';
    runwayLabel: string;
    primaryEndId: string;
  }> = [
    { runwayId: '07R/25L', runwayLabel: 'Runway 07R / 25L (Selatan - RWY 1)', primaryEndId: '07R' },
    { runwayId: '07L/25R', runwayLabel: 'Runway 07L / 25R (Tengah - RWY 2)', primaryEndId: '07L' },
    { runwayId: '06/24', runwayLabel: 'Runway 06 / 24 (Utara - RWY 3)', primaryEndId: '06' }
  ];

  const runwayExposure: AnalyticsRunwayExposureRow[] = RUNWAY_META.map((rw) => {
    const comp = runwayComponents.find((c) => c.runwayId === rw.primaryEndId) || null;
    const nearEvents = filteredEvents.filter((e) => doesEventMatchRunway(e, rw.runwayId));

    return {
      runwayId: rw.runwayId,
      runwayLabel: rw.runwayLabel,
      trueBearings: '068° / 248° True',
      primaryEndId: rw.primaryEndId,
      currentHeadwindKt: comp ? comp.headwindKt : null,
      currentCrosswindKt: comp ? comp.crosswindKt : null,
      crosswindFrom: comp ? comp.crosswindFrom : null,
      windStatus: comp ? comp.windStatus : 'Data Tidak Tersedia',
      historicalHighWindEvents: nearEvents.filter((e) => (e.matchedWeather?.windSpeedKt ?? 0) >= 10).length,
      wildlifeEventsNearRunway: nearEvents.length,
      strikesOnRunway: nearEvents.filter((e) => e.sourceReportType === 'WSR').length
    };
  });

  // 9. Geo-tagged Incident Points (strictly real coordinates; never invented)
  const geoPoints: AnalyticsGeoIncidentPoint[] = [];
  let unmappedGeoCount = 0;

  for (const ev of filteredEvents) {
    if (!isValidCoordinatePair(ev.latitude, ev.longitude)) {
      unmappedGeoCount++;
      continue;
    }
    geoPoints.push({
      id: ev.id,
      reportNumber: ev.reportNumber,
      sourceReportType: ev.sourceReportType,
      speciesCanonical: ev.speciesCanonical,
      speciesCategory: ev.speciesCategory,
      count: ev.count,
      zoneId: ev.zoneId,
      zoneName: ev.zoneName,
      runwayOrGrid: ev.runwayOrGrid,
      latitude: ev.latitude!,
      longitude: ev.longitude!,
      eventTimestampUtc: ev.eventTimestampUtc,
      eventTimestampWib: ev.eventTimestampWib,
      weatherRegime: classifyEventWeatherRegime(ev),
      weatherSummaryText: formatEventWeatherSummary(ev),
      hasDamage: ev.hasDamage,
      weatherSource: ev.matchedWeather?.source ?? null
    });
  }

  // 10. Correlation Summary (reusing Phase 5 engine cleanly)
  const correlationSummary = computeWbwhiCorrelationAnalysis({
    events: input.events,
    observations: input.observations,
    filters: {
      sourceType,
      zoneId,
      speciesCategory: 'ALL',
      days
    },
    nowMs
  });

  const topCorrelations = [...correlationSummary.parameterCorrelations]
    .sort((a, b) => {
      const aScore = a.eventPearsonR !== null ? Math.abs(a.eventPearsonR) : -1;
      const bScore = b.eventPearsonR !== null ? Math.abs(b.eventPearsonR) : -1;
      return bScore - aScore;
    })
    .slice(0, 5);

  // 11. Overall KPIs from real filtered observations & events
  const allTemps = filteredObs
    .map((o) => o.temperatureC)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const allRhs = filteredObs
    .map((o) => o.relativeHumidityPct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const allWinds = filteredObs
    .map((o) => o.windSpeedKt)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const allVis = filteredObs
    .map((o) => o.visibilityM)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const kpis = {
    totalEvents: filteredEvents.length,
    totalIndividuals: filteredEvents.reduce((acc, e) => acc + e.count, 0),
    totalStrikes: filteredEvents.filter((e) => e.sourceReportType === 'WSR').length,
    avgTempC: avgOrNull(allTemps, 1),
    avgHumidityPct: avgOrNull(allRhs, 0),
    avgWindKt: avgOrNull(allWinds, 1),
    cumulativeRainfallMm,
    minVisibilityM: allVis.length > 0 ? Math.round(Math.min(...allVis)) : null,
    thunderstormObsCount: filteredObs.filter((o) => o.thunderstorm).length
  };

  // 12. Factual Executive Narratives (non-causal)
  const executiveNarratives: string[] = [];
  executiveNarratives.push(
    `Cakupan meteorologi WIII memuat ${filteredObs.length} rekaman (${actualMetarObs.length} observasi aktual METAR_WIII dan ${modelObs.length} suplemen model OPEN_METEO) dengan curah hujan terakumulasi ${cumulativeRainfallMm} mm.`
  );
  executiveNarratives.push(
    `Sebanyak ${kpis.totalEvents} kejadian satwa (${kpis.totalIndividuals.toLocaleString('id-ID')} ekor, termasuk ${kpis.totalStrikes} insiden strike WSR) dievaluasi; ${matchedWeatherEvents} kejadian tertaut dengan kondisi cuaca (${matchedActualCount} aktual METAR, ${matchedModelCount} model) dan ${geoPoints.length} titik memiliki koordinat GPS valid.`
  );

  const busiestZone = [...zoneMatrix].sort((a, b) => b.eventsCount - a.eventsCount)[0];
  if (busiestZone && busiestZone.eventsCount > 0) {
    executiveNarratives.push(
      `Konsentrasi laporan tertinggi tercatat di ${busiestZone.zoneLabel} (${busiestZone.eventsCount} kejadian, ${busiestZone.individualsCount.toLocaleString('id-ID')} ekor${busiestZone.topSpecies ? `, spesies terbanyak: ${busiestZone.topSpecies}` : ''}).`
    );
  }

  const topBucket = [...timeBucketStats].sort((a, b) => b.eventsCount - a.eventsCount)[0];
  if (topBucket && topBucket.eventsCount > 0) {
    executiveNarratives.push(
      `Puncak laporan berdasarkan waktu WIB terjadi pada rentang ${topBucket.label} (${topBucket.eventsCount} kejadian).`
    );
  }

  const strongMetric = topCorrelations.find((c) => c.sufficiency !== 'INSUFFICIENT' && c.eventPearsonR !== null);
  if (strongMetric) {
    executiveNarratives.push(
      `Korelasi statistik tertinggi pada sampel tersedia teramati pada ${strongMetric.label} (Pearson r = ${strongMetric.eventPearsonR}, n = ${strongMetric.sampleSize}). Nilai korelasi menunjukkan keterkaitan asosiatif dan bukan bukti hubungan sebab-akibat langsung.`
    );
  } else {
    executiveNarratives.push(
      'Ukuran sampel pasangan kejadian-cuaca masih terbatas (< 5 sampel per parameter) untuk menarik koefisien korelasi Pearson/Spearman yang reliabel.'
    );
  }

  return {
    airportIcao: 'WIII',
    airportIata: 'CGK',
    generatedAtUtc: nowDate.toISOString(),
    generatedAtWib: formatWibDateTimeText(nowDate),
    filtersApplied: {
      days,
      sourceType,
      zoneId
    },
    dataQuality: {
      totalObservations: filteredObs.length,
      actualMetarCount: actualMetarObs.length,
      modelOpenMeteoCount: modelObs.length,
      totalEventsEvaluated: filteredEvents.length,
      matchedWeatherEvents,
      matchedActualCount,
      matchedModelCount,
      unmatchedEventsCount,
      mappedGeoCount: geoPoints.length,
      unmappedGeoCount,
      isStale: Boolean(input.isStale),
      staleReason: input.staleReason ?? null
    },
    kpis,
    activeWindVector,
    dailyTrends,
    timeBucketStats,
    zoneMatrix,
    runwayExposure,
    geoPoints,
    topCorrelations,
    executiveNarratives
  };
}
