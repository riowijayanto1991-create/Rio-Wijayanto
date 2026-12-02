/**
 * Persistent Wildlife Event & Weather-Linked Dataset Store for WBWHI (CGK / WIII)
 *
 * Design Guarantees:
 * - Preserves existing operational Firestore collections untouched (read-only normalization input).
 * - Links each wildlife event strictly to real stored meteorological observations within ±90 minutes.
 * - Prioritizes official METAR_WIII ('MATCHED_ACTUAL'); supplements missing rainfall/RH only from
 *   nearest OPEN_METEO within ±90 minutes with explicit attribution.
 * - Never fabricates weather values when no stored observation exists in the window ('NO_MATCH_IN_WINDOW').
 */

import fs from 'fs';
import path from 'path';
import {
  MatchedWeatherSnapshot,
  WeatherObservationRecord,
  WildlifeEventRecord,
  WildlifeIntegrationSummary,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket
} from '../../../src/types/wbwhi';
import { wbwhiWeatherStore } from './weatherStore';

const BASE_DATA_DIR = path.resolve(process.cwd(), 'data', 'wbwhi');
const WILDLIFE_STORE_PATH = path.resolve(BASE_DATA_DIR, 'wildlife_events.json');
const MAX_WILDLIFE_EVENTS = 10000;
const WEATHER_LINK_WINDOW_MS = 90 * 60 * 1000; // ±90 minutes

const VALID_REPORT_TYPES: WildlifeSourceReportType[] = ['WOR', 'WHR', 'WSR'];
const VALID_TIME_BUCKETS: WildlifeTimeOfDayBucket[] = ['SUBUH', 'PAGI', 'SIANG', 'SORE', 'MALAM'];
const VALID_SPECIES_CATEGORIES: WildlifeSpeciesCategory[] = [
  'WATERBIRD',
  'RAPTOR',
  'FLOCKING_SONGBIRD',
  'SHOREBIRD',
  'MAMMAL',
  'REPTILE',
  'OTHER'
];

const TIME_BUCKET_DISPLAY: Record<WildlifeTimeOfDayBucket, string> = {
  SUBUH: 'Subuh (04:00–05:59 WIB)',
  PAGI: 'Pagi (06:00–10:59 WIB)',
  SIANG: 'Siang (11:00–14:59 WIB)',
  SORE: 'Sore (15:00–18:29 WIB)',
  MALAM: 'Malam (18:30–03:59 WIB)'
};

interface PersistedWildlifePayload {
  events: WildlifeEventRecord[];
  lastSyncedAtUtc: string | null;
  lastSyncedAtWib: string | null;
  syncedBy: string | null;
}

function ensureDir() {
  if (!fs.existsSync(BASE_DATA_DIR)) {
    fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
  }
}

function safeReadStore(): PersistedWildlifePayload {
  const resolved = path.resolve(WILDLIFE_STORE_PATH);
  if (!resolved.startsWith(BASE_DATA_DIR + path.sep)) {
    throw new Error('Invalid wildlife storage path');
  }
  try {
    if (fs.existsSync(resolved)) {
      const raw = fs.readFileSync(resolved, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedWildlifePayload;
      if (parsed && Array.isArray(parsed.events)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed reading WBWHI wildlife_events store:', err);
  }
  return {
    events: [],
    lastSyncedAtUtc: null,
    lastSyncedAtWib: null,
    syncedBy: null
  };
}

function safeWriteStore(payload: PersistedWildlifePayload): void {
  ensureDir();
  const resolved = path.resolve(WILDLIFE_STORE_PATH);
  if (!resolved.startsWith(BASE_DATA_DIR + path.sep)) {
    throw new Error('Invalid wildlife storage path');
  }
  try {
    fs.writeFileSync(resolved, JSON.stringify(payload, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed writing WBWHI wildlife_events store:', err);
  }
}

function formatWibString(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mi} WIB`;
}

function clampString(val: unknown, maxLen: number = 160): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function finiteOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function sanitizeIncomingWildlifeEvent(raw: unknown): WildlifeEventRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const id = clampString(obj.id, 120);
  const reportId = clampString(obj.reportId, 100);
  const reportNumber = clampString(obj.reportNumber, 100) || reportId;
  const sourceType = typeof obj.sourceReportType === 'string' &&
    VALID_REPORT_TYPES.includes(obj.sourceReportType as WildlifeSourceReportType)
    ? (obj.sourceReportType as WildlifeSourceReportType)
    : null;

  if (!id || !reportId || !reportNumber || !sourceType) return null;

  const tsRaw = clampString(obj.eventTimestampUtc, 48);
  const tsDate = tsRaw ? new Date(tsRaw) : null;
  if (!tsDate || isNaN(tsDate.getTime())) return null;

  const hourNum = Number(obj.hourWib);
  const hourWib = Number.isInteger(hourNum) && hourNum >= 0 && hourNum <= 23 ? hourNum : 8;

  const timeBucket =
    typeof obj.timeBucket === 'string' && VALID_TIME_BUCKETS.includes(obj.timeBucket as WildlifeTimeOfDayBucket)
      ? (obj.timeBucket as WildlifeTimeOfDayBucket)
      : 'PAGI';

  const speciesCategory =
    typeof obj.speciesCategory === 'string' &&
    VALID_SPECIES_CATEGORIES.includes(obj.speciesCategory as WildlifeSpeciesCategory)
      ? (obj.speciesCategory as WildlifeSpeciesCategory)
      : 'OTHER';

  const rawCount = Number(obj.count);
  const count = Number.isFinite(rawCount) ? Math.max(0, Math.min(100000, Math.floor(rawCount))) : 1;

  const rawZoneId = obj.zoneId !== null && obj.zoneId !== undefined ? Number(obj.zoneId) : null;
  const zoneId =
    rawZoneId !== null && Number.isInteger(rawZoneId) && rawZoneId >= 1 && rawZoneId <= 6
      ? rawZoneId
      : null;

  const lat = finiteOrNull(obj.latitude);
  const lon = finiteOrNull(obj.longitude);

  return {
    id,
    sourceReportType: sourceType,
    reportId,
    reportNumber,
    eventTimestampUtc: tsDate.toISOString(),
    eventTimestampWib: clampString(obj.eventTimestampWib, 48) || formatWibString(tsDate),
    dateKeyWib: clampString(obj.dateKeyWib, 16) || tsDate.toISOString().slice(0, 10),
    hourWib,
    timeBucket,
    speciesRaw: clampString(obj.speciesRaw, 120) || 'Tidak Teridentifikasi',
    speciesCanonical: clampString(obj.speciesCanonical, 120) || 'Tidak Teridentifikasi',
    speciesLatin: clampString(obj.speciesLatin, 120),
    speciesCategory,
    whmpRiskTier: clampString(obj.whmpRiskTier, 40),
    count,
    zoneId,
    zoneName: clampString(obj.zoneName, 140) || (zoneId ? `Zona ${zoneId}` : 'Zona Belum Terpetakan'),
    subAreaName: clampString(obj.subAreaName, 140),
    runwayOrGrid: clampString(obj.runwayOrGrid, 140),
    latitude: lat !== null && lat >= -90 && lat <= 90 ? lat : null,
    longitude: lon !== null && lon >= -180 && lon <= 180 ? lon : null,
    behaviorOrPhase: clampString(obj.behaviorOrPhase, 140),
    condition: clampString(obj.condition, 80),
    hasDamage: typeof obj.hasDamage === 'boolean' ? obj.hasDamage : null,
    flightNumber: clampString(obj.flightNumber, 40),
    airline: clampString(obj.airline, 80),
    aircraftType: clampString(obj.aircraftType, 60),
    reportedWeatherText: clampString(obj.reportedWeatherText, 80),
    reportedTempC: finiteOrNull(obj.reportedTempC),
    isDraft: Boolean(obj.isDraft),
    weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
    matchedWeather: null
  };
}

function findClosestObservationInWindow(
  eventMs: number,
  candidates: Array<{ obs: WeatherObservationRecord; ms: number }>,
  windowMs: number
): { obs: WeatherObservationRecord; deltaMinutes: number } | null {
  let best: { obs: WeatherObservationRecord; absDiff: number; signedMinutes: number } | null = null;
  for (const item of candidates) {
    const absDiff = Math.abs(item.ms - eventMs);
    if (absDiff <= windowMs) {
      if (!best || absDiff < best.absDiff) {
        best = {
          obs: item.obs,
          absDiff,
          signedMinutes: Math.round((item.ms - eventMs) / 60000)
        };
      }
    }
  }
  return best ? { obs: best.obs, deltaMinutes: best.signedMinutes } : null;
}

/**
 * Pure linking helper: matches each wildlife event against stored weather observations
 * within ±90 minutes. Never fabricates weather data outside the window.
 */
export function linkEventsWithObservations(
  events: WildlifeEventRecord[],
  observations: WeatherObservationRecord[],
  windowMs: number = WEATHER_LINK_WINDOW_MS
): WildlifeEventRecord[] {
  const metarCandidates: Array<{ obs: WeatherObservationRecord; ms: number }> = [];
  const modelCandidates: Array<{ obs: WeatherObservationRecord; ms: number }> = [];

  for (const obs of observations) {
    const ms = new Date(obs.observationTimestampUtc).getTime();
    if (!Number.isFinite(ms)) continue;
    if (obs.source === 'METAR_WIII' || obs.dataType === 'ACTUAL_OBSERVATION') {
      metarCandidates.push({ obs, ms });
    } else if (obs.source === 'OPEN_METEO' || obs.dataType === 'MODEL_OBSERVATION') {
      modelCandidates.push({ obs, ms });
    }
  }

  return events.map((ev) => {
    const eventMs = new Date(ev.eventTimestampUtc).getTime();
    if (!Number.isFinite(eventMs)) {
      return {
        ...ev,
        weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
        matchedWeather: null
      };
    }

    const metarMatch = findClosestObservationInWindow(eventMs, metarCandidates, windowMs);
    const modelMatch = findClosestObservationInWindow(eventMs, modelCandidates, windowMs);

    if (metarMatch) {
      const m = metarMatch.obs;
      const missingRh = m.relativeHumidityPct === null;
      const missingRain = m.rainfallMm === null;
      const canSupplementFromModel = Boolean(modelMatch && (missingRh || missingRain));
      const supplementedFields: string[] = [];

      let rh = m.relativeHumidityPct;
      let rain = m.rainfallMm;
      if (canSupplementFromModel && modelMatch) {
        if (missingRh && modelMatch.obs.relativeHumidityPct !== null) {
          rh = modelMatch.obs.relativeHumidityPct;
          supplementedFields.push('Kelembapan');
        }
        if (missingRain && modelMatch.obs.rainfallMm !== null) {
          rain = modelMatch.obs.rainfallMm;
          supplementedFields.push('Curah Hujan');
        }
      }

      const snapshot: MatchedWeatherSnapshot = {
        observationId: m.id,
        source: m.source,
        dataType: m.dataType,
        observationTimestampUtc: m.observationTimestampUtc,
        observationTimestampWib: m.observationTimestampWib,
        deltaMinutes: metarMatch.deltaMinutes,
        temperatureC: m.temperatureC,
        relativeHumidityPct: rh,
        windSpeedKt: m.windSpeedKt,
        windDirectionDeg: m.windDirectionDeg,
        windDirectionCardinal: m.windDirectionCardinal,
        windGustKt: m.windGustKt,
        rainfallMm: rain,
        visibilityM: m.visibilityM,
        cloudCoverageOktas: m.cloudCoverageOktas,
        cloudCeilingFt: m.cloudCeilingFt,
        atmosphericPressureHpa: m.atmosphericPressureHpa,
        thunderstorm: m.thunderstorm,
        weatherDescription: m.weatherDescription,
        supplementalModelSource: supplementedFields.length > 0 ? 'OPEN_METEO' : null,
        supplementalNotes:
          supplementedFields.length > 0
            ? `${supplementedFields.join(' & ')} dilengkapi dari model Open-Meteo terdekat (±90 menit)`
            : null
      };

      return {
        ...ev,
        weatherMatchStatus: 'MATCHED_ACTUAL',
        matchedWeather: snapshot
      };
    }

    if (modelMatch) {
      const o = modelMatch.obs;
      const snapshot: MatchedWeatherSnapshot = {
        observationId: o.id,
        source: o.source,
        dataType: o.dataType,
        observationTimestampUtc: o.observationTimestampUtc,
        observationTimestampWib: o.observationTimestampWib,
        deltaMinutes: modelMatch.deltaMinutes,
        temperatureC: o.temperatureC,
        relativeHumidityPct: o.relativeHumidityPct,
        windSpeedKt: o.windSpeedKt,
        windDirectionDeg: o.windDirectionDeg,
        windDirectionCardinal: o.windDirectionCardinal,
        windGustKt: o.windGustKt,
        rainfallMm: o.rainfallMm,
        visibilityM: o.visibilityM,
        cloudCoverageOktas: o.cloudCoverageOktas,
        cloudCeilingFt: o.cloudCeilingFt,
        atmosphericPressureHpa: o.atmosphericPressureHpa,
        thunderstorm: o.thunderstorm,
        weatherDescription: o.weatherDescription,
        supplementalModelSource: null,
        supplementalNotes: null
      };

      return {
        ...ev,
        weatherMatchStatus: 'MATCHED_MODEL',
        matchedWeather: snapshot
      };
    }

    return {
      ...ev,
      weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
      matchedWeather: null
    };
  });
}

export function computeWildlifeIntegrationSummary(
  events: WildlifeEventRecord[],
  meta: {
    lastSyncedAtUtc: string | null;
    lastSyncedAtWib: string | null;
    syncedBy: string | null;
  }
): WildlifeIntegrationSummary {
  const byReportType: WildlifeIntegrationSummary['byReportType'] = {
    WOR: { events: 0, individuals: 0 },
    WHR: { events: 0, individuals: 0 },
    WSR: { events: 0, individuals: 0 }
  };

  const zoneMap = new Map<string, { zoneId: number | null; zoneLabel: string; events: number; individuals: number }>();
  for (let z = 1; z <= 6; z++) {
    zoneMap.set(String(z), {
      zoneId: z,
      zoneLabel: `Zona ${z}`,
      events: 0,
      individuals: 0
    });
  }

  const timeMap = new Map<WildlifeTimeOfDayBucket, { bucket: WildlifeTimeOfDayBucket; label: string; events: number; individuals: number }>();
  for (const bucket of VALID_TIME_BUCKETS) {
    timeMap.set(bucket, {
      bucket,
      label: TIME_BUCKET_DISPLAY[bucket],
      events: 0,
      individuals: 0
    });
  }

  const speciesMap = new Map<
    string,
    {
      speciesCanonical: string;
      speciesCategory: WildlifeSpeciesCategory;
      whmpRiskTier: string | null;
      events: number;
      individuals: number;
    }
  >();

  let totalIndividuals = 0;
  let matchedActualCount = 0;
  let matchedModelCount = 0;
  let unmatchedCount = 0;

  for (const ev of events) {
    const cnt = ev.count || 0;
    totalIndividuals += cnt;

    byReportType[ev.sourceReportType].events += 1;
    byReportType[ev.sourceReportType].individuals += cnt;

    const zoneKey = ev.zoneId ? String(ev.zoneId) : 'UNMAPPED';
    const existingZone = zoneMap.get(zoneKey) || {
      zoneId: null,
      zoneLabel: 'Belum Terpetakan',
      events: 0,
      individuals: 0
    };
    existingZone.events += 1;
    existingZone.individuals += cnt;
    zoneMap.set(zoneKey, existingZone);

    const tb = timeMap.get(ev.timeBucket);
    if (tb) {
      tb.events += 1;
      tb.individuals += cnt;
    }

    const spKey = ev.speciesCanonical.trim().toLowerCase();
    const spItem = speciesMap.get(spKey) || {
      speciesCanonical: ev.speciesCanonical,
      speciesCategory: ev.speciesCategory,
      whmpRiskTier: ev.whmpRiskTier,
      events: 0,
      individuals: 0
    };
    spItem.events += 1;
    spItem.individuals += cnt;
    speciesMap.set(spKey, spItem);

    if (ev.weatherMatchStatus === 'MATCHED_ACTUAL') matchedActualCount += 1;
    else if (ev.weatherMatchStatus === 'MATCHED_MODEL') matchedModelCount += 1;
    else unmatchedCount += 1;
  }

  const byZone = Array.from(zoneMap.values()).sort((a, b) => {
    if (a.zoneId === null && b.zoneId === null) return 0;
    if (a.zoneId === null) return 1;
    if (b.zoneId === null) return -1;
    return a.zoneId - b.zoneId;
  });

  const bySpecies = Array.from(speciesMap.values()).sort(
    (a, b) => b.individuals - a.individuals || b.events - a.events || a.speciesCanonical.localeCompare(b.speciesCanonical, 'id-ID')
  );

  return {
    totalEvents: events.length,
    totalIndividuals,
    uniqueSpeciesCount: speciesMap.size,
    byReportType,
    byZone,
    byTimeBucket: Array.from(timeMap.values()),
    bySpecies,
    matchedActualCount,
    matchedModelCount,
    unmatchedCount,
    lastSyncedAtUtc: meta.lastSyncedAtUtc,
    lastSyncedAtWib: meta.lastSyncedAtWib,
    syncedBy: meta.syncedBy
  };
}

class WbwhiWildlifeStore {
  private events: WildlifeEventRecord[] = [];
  private lastSyncedAtUtc: string | null = null;
  private lastSyncedAtWib: string | null = null;
  private syncedBy: string | null = null;
  private loaded = false;

  private ensureLoaded() {
    if (this.loaded) return;
    ensureDir();
    const persisted = safeReadStore();
    this.events = persisted.events;
    this.lastSyncedAtUtc = persisted.lastSyncedAtUtc;
    this.lastSyncedAtWib = persisted.lastSyncedAtWib;
    this.syncedBy = persisted.syncedBy;
    this.loaded = true;
  }

  public syncAndLinkEvents(
    rawEvents: unknown[],
    syncedBy: string
  ): {
    accepted: number;
    rejected: number;
    events: WildlifeEventRecord[];
    summary: WildlifeIntegrationSummary;
  } {
    this.ensureLoaded();

    const sanitized: WildlifeEventRecord[] = [];
    const seenIds = new Set<string>();
    let rejected = 0;

    for (const raw of rawEvents.slice(0, MAX_WILDLIFE_EVENTS)) {
      const clean = sanitizeIncomingWildlifeEvent(raw);
      if (!clean) {
        rejected++;
        continue;
      }
      if (seenIds.has(clean.id)) continue;
      seenIds.add(clean.id);
      sanitized.push(clean);
    }

    // Fetch all currently stored meteorological observations (both METAR and Open-Meteo)
    const allObservations = wbwhiWeatherStore.queryObservations({ limit: 5000 });
    const linked = linkEventsWithObservations(sanitized, allObservations).sort(
      (a, b) => new Date(b.eventTimestampUtc).getTime() - new Date(a.eventTimestampUtc).getTime()
    );

    const now = new Date();
    this.events = linked;
    this.lastSyncedAtUtc = now.toISOString();
    this.lastSyncedAtWib = formatWibString(now);
    this.syncedBy = syncedBy;

    safeWriteStore({
      events: this.events,
      lastSyncedAtUtc: this.lastSyncedAtUtc,
      lastSyncedAtWib: this.lastSyncedAtWib,
      syncedBy: this.syncedBy
    });

    const summary = this.getSummary();
    return {
      accepted: linked.length,
      rejected,
      events: linked,
      summary
    };
  }

  public relinkStoredEventsWithLatestWeather(): void {
    this.ensureLoaded();
    if (this.events.length === 0) return;
    const allObservations = wbwhiWeatherStore.queryObservations({ limit: 5000 });
    this.events = linkEventsWithObservations(this.events, allObservations);
    safeWriteStore({
      events: this.events,
      lastSyncedAtUtc: this.lastSyncedAtUtc,
      lastSyncedAtWib: this.lastSyncedAtWib,
      syncedBy: this.syncedBy
    });
  }

  public queryEvents(params?: {
    sourceType?: WildlifeSourceReportType;
    zoneId?: number;
    species?: string;
    timeBucket?: WildlifeTimeOfDayBucket;
    matchStatus?: 'MATCHED_ACTUAL' | 'MATCHED_MODEL' | 'NO_MATCH_IN_WINDOW' | 'MATCHED_ANY';
    days?: number;
    startUtc?: string;
    endUtc?: string;
    limit?: number;
  }): WildlifeEventRecord[] {
    this.ensureLoaded();
    let list = this.events;

    if (params?.sourceType) {
      list = list.filter((e) => e.sourceReportType === params.sourceType);
    }
    if (params?.zoneId !== undefined && Number.isInteger(params.zoneId)) {
      list = list.filter((e) => e.zoneId === params.zoneId);
    }
    if (params?.timeBucket) {
      list = list.filter((e) => e.timeBucket === params.timeBucket);
    }
    if (params?.matchStatus) {
      if (params.matchStatus === 'MATCHED_ANY') {
        list = list.filter(
          (e) => e.weatherMatchStatus === 'MATCHED_ACTUAL' || e.weatherMatchStatus === 'MATCHED_MODEL'
        );
      } else {
        list = list.filter((e) => e.weatherMatchStatus === params.matchStatus);
      }
    }
    if (params?.species) {
      const q = params.species.trim().toLowerCase();
      if (q) {
        list = list.filter(
          (e) =>
            e.speciesCanonical.toLowerCase().includes(q) ||
            e.speciesRaw.toLowerCase().includes(q) ||
            (e.speciesLatin || '').toLowerCase().includes(q) ||
            e.reportNumber.toLowerCase().includes(q)
        );
      }
    }

    let startMs: number | null = null;
    let endMs: number | null = null;
    if (params?.startUtc) {
      const p = new Date(params.startUtc).getTime();
      if (!isNaN(p)) startMs = p;
    } else if (params?.days && params.days > 0) {
      startMs = Date.now() - params.days * 24 * 3600 * 1000;
    }
    if (params?.endUtc) {
      const p = new Date(params.endUtc).getTime();
      if (!isNaN(p)) endMs = p;
    }

    if (startMs !== null || endMs !== null) {
      list = list.filter((e) => {
        const ms = new Date(e.eventTimestampUtc).getTime();
        if (startMs !== null && ms < startMs) return false;
        if (endMs !== null && ms > endMs) return false;
        return true;
      });
    }

    const limit = Math.min(2000, Math.max(1, params?.limit || 500));
    return list.slice(0, limit);
  }

  public getSummary(): WildlifeIntegrationSummary {
    this.ensureLoaded();
    return computeWildlifeIntegrationSummary(this.events, {
      lastSyncedAtUtc: this.lastSyncedAtUtc,
      lastSyncedAtWib: this.lastSyncedAtWib,
      syncedBy: this.syncedBy
    });
  }
}

export const wbwhiWildlifeStore = new WbwhiWildlifeStore();
