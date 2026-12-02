/**
 * Persistent Historical Weather Store for WBWHI (CGK / WIII)
 *
 * Design Guarantees (Part 11 & Part 12):
 * - Historical weather observations are NEVER overwritten when new observations arrive.
 * - Duplicate records are prevented deterministically via (source, observationTimestampUtc).
 * - Forecast data is stored strictly separately from actual/model observations.
 * - Timestamps are stored in UTC ISO-8601; WIB display formatting is computed cleanly.
 */

import fs from 'fs';
import path from 'path';
import {
  ApiConnectionStatus,
  WbwhiWeatherConfig,
  WeatherDataSourceStatus,
  WeatherForecastHorizon,
  WeatherForecastRecord,
  WeatherIngestionLog,
  WeatherObservationRecord,
  WeatherSourceId
} from '../../../src/types/wbwhi';

const BASE_DATA_DIR = path.resolve(process.cwd(), 'data', 'wbwhi');
const OBSERVATIONS_PATH = path.resolve(BASE_DATA_DIR, 'observations.json');
const FORECASTS_PATH = path.resolve(BASE_DATA_DIR, 'forecasts.json');
const SOURCES_PATH = path.resolve(BASE_DATA_DIR, 'sources.json');
const LOGS_PATH = path.resolve(BASE_DATA_DIR, 'logs.json');
const CONFIG_PATH = path.resolve(BASE_DATA_DIR, 'config.json');

const MAX_OBSERVATIONS_RETAINED = 20000;
const MAX_FORECASTS_RETAINED = 3000;
const MAX_LOGS_RETAINED = 400;

function ensureDir() {
  if (!fs.existsSync(BASE_DATA_DIR)) {
    fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
  }
}

function safeReadJson<T>(filePath: string, fallback: T): T {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(BASE_DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  try {
    if (fs.existsSync(resolved)) {
      const raw = fs.readFileSync(resolved, 'utf-8');
      return JSON.parse(raw) as T;
    }
  } catch (err) {
    console.error(`Failed reading WBWHI store (${path.basename(resolved)}):`, err);
  }
  return fallback;
}

function safeWriteJson(filePath: string, payload: unknown): void {
  ensureDir();
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(BASE_DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  try {
    fs.writeFileSync(resolved, JSON.stringify(payload, null, 2), 'utf-8');
  } catch (err) {
    console.error(`Failed writing WBWHI store (${path.basename(resolved)}):`, err);
  }
}

function defaultConfig(): WbwhiWeatherConfig {
  return {
    airportIcao: 'WIII',
    airportIata: 'CGK',
    airportName: 'Soekarno-Hatta International Airport',
    latitude: -6.1256,
    longitude: 106.6559,
    timezone: 'Asia/Jakarta',
    refreshIntervalMinutes: 10,
    bmkgAdm4Code: '36.71.04.1003',
    bmkgLocationLabel: 'Kel. Benda, Kec. Benda, Kota Tangerang (Perimeter CGK)',
    staleThresholdMinutes: 45,
    updatedAt: new Date().toISOString(),
    updatedBy: 'SYSTEM_DEFAULT'
  };
}

function defaultSources(refreshIntervalMinutes: number): WeatherDataSourceStatus[] {
  return [
    {
      id: 'METAR_WIII',
      name: 'METAR WIII (AviationWeather.gov / NOAA ICAO Feed)',
      category: 'AVIATION_ACTUAL',
      attributionRequired: true,
      attributionText: 'NOAA Aviation Weather Center / ICAO WIII Official METAR',
      connectionStatus: 'DISCONNECTED',
      lastAttemptUtc: null,
      lastSuccessUtc: null,
      lastSourceTimestampUtc: null,
      lastError: null,
      consecutiveFailures: 0,
      recordsStored: 0,
      refreshIntervalMinutes,
      note: 'Observasi meteorologi penerbangan resmi Bandara Soekarno-Hatta (WIII).'
    },
    {
      id: 'TAF_WIII',
      name: 'TAF WIII (AviationWeather.gov / NOAA ICAO Feed)',
      category: 'AVIATION_FORECAST',
      attributionRequired: true,
      attributionText: 'NOAA Aviation Weather Center / ICAO WIII Official TAF',
      connectionStatus: 'DISCONNECTED',
      lastAttemptUtc: null,
      lastSuccessUtc: null,
      lastSourceTimestampUtc: null,
      lastError: null,
      consecutiveFailures: 0,
      recordsStored: 0,
      refreshIntervalMinutes,
      note: 'Prakiraan aerodrome resmi WIII (periode valid, BECMG/TEMPO, angin, visibilitas, awan).'
    },
    {
      id: 'BMKG_FORECAST',
      name: 'BMKG Prakiraan Cuaca Terbuka (ADM4 Kec. Benda / CGK)',
      category: 'BMKG_PUBLIC',
      attributionRequired: true,
      attributionText: 'Sumber Data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)',
      connectionStatus: 'DISCONNECTED',
      lastAttemptUtc: null,
      lastSuccessUtc: null,
      lastSourceTimestampUtc: null,
      lastError: null,
      consecutiveFailures: 0,
      recordsStored: 0,
      refreshIntervalMinutes,
      note: 'API Publik BMKG menyediakan prakiraan 3-jaman untuk 3 hari (bukan sensor AWOS real-time).'
    },
    {
      id: 'OPEN_METEO',
      name: 'Open-Meteo NWP Model (Koordinat ARP WIII -6.1256, 106.6559)',
      category: 'MODEL_SUPPLEMENTARY',
      attributionRequired: true,
      attributionText: 'Open-Meteo Numerical Weather Prediction (NWP) Model',
      connectionStatus: 'DISCONNECTED',
      lastAttemptUtc: null,
      lastSuccessUtc: null,
      lastSourceTimestampUtc: null,
      lastError: null,
      consecutiveFailures: 0,
      recordsStored: 0,
      refreshIntervalMinutes,
      note: 'Data model numerik pelengkap (curah hujan mm, kelembapan, prospek 24 jam & 7 hari); bukan pembacaan sensor bandara.'
    }
  ];
}

class WbwhiWeatherStore {
  private observations: WeatherObservationRecord[] = [];
  private observationKeys = new Set<string>();
  private forecasts: WeatherForecastRecord[] = [];
  private sources: WeatherDataSourceStatus[] = [];
  private logs: WeatherIngestionLog[] = [];
  private config: WbwhiWeatherConfig = defaultConfig();
  private loaded = false;

  private ensureLoaded() {
    if (this.loaded) return;
    ensureDir();

    this.config = safeReadJson<WbwhiWeatherConfig>(CONFIG_PATH, defaultConfig());
    this.observations = safeReadJson<WeatherObservationRecord[]>(OBSERVATIONS_PATH, []);
    this.forecasts = safeReadJson<WeatherForecastRecord[]>(FORECASTS_PATH, []);
    this.logs = safeReadJson<WeatherIngestionLog[]>(LOGS_PATH, []);

    const storedSources = safeReadJson<WeatherDataSourceStatus[]>(
      SOURCES_PATH,
      defaultSources(this.config.refreshIntervalMinutes)
    );
    const defaults = defaultSources(this.config.refreshIntervalMinutes);
    this.sources = defaults.map((def) => {
      const match = storedSources.find((s) => s.id === def.id);
      return match ? { ...def, ...match, refreshIntervalMinutes: this.config.refreshIntervalMinutes } : def;
    });

    this.observationKeys.clear();
    for (const obs of this.observations) {
      this.observationKeys.add(this.makeObservationKey(obs.source, obs.observationTimestampUtc));
    }

    this.loaded = true;
  }

  private makeObservationKey(source: WeatherSourceId, observationTimestampUtc: string): string {
    return `${source}::${observationTimestampUtc}`;
  }

  public getConfig(): WbwhiWeatherConfig {
    this.ensureLoaded();
    return { ...this.config };
  }

  public updateConfig(updates: {
    refreshIntervalMinutes?: number;
    bmkgAdm4Code?: string;
    bmkgLocationLabel?: string;
    staleThresholdMinutes?: number;
    updatedBy: string;
  }): WbwhiWeatherConfig {
    this.ensureLoaded();

    if (updates.refreshIntervalMinutes !== undefined) {
      const clamped = Math.max(5, Math.min(60, Math.round(updates.refreshIntervalMinutes)));
      this.config.refreshIntervalMinutes = clamped;
    }
    if (updates.bmkgAdm4Code !== undefined) {
      const clean = updates.bmkgAdm4Code.trim();
      if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(clean)) {
        throw new Error('Format kode wilayah BMKG ADM4 harus XX.XX.XX.XXXX (contoh: 36.71.04.1003)');
      }
      this.config.bmkgAdm4Code = clean;
    }
    if (updates.bmkgLocationLabel !== undefined && updates.bmkgLocationLabel.trim()) {
      this.config.bmkgLocationLabel = updates.bmkgLocationLabel.trim().slice(0, 120);
    }
    if (updates.staleThresholdMinutes !== undefined) {
      this.config.staleThresholdMinutes = Math.max(15, Math.min(180, Math.round(updates.staleThresholdMinutes)));
    }

    this.config.updatedAt = new Date().toISOString();
    this.config.updatedBy = updates.updatedBy;

    this.sources = this.sources.map((s) => ({
      ...s,
      refreshIntervalMinutes: this.config.refreshIntervalMinutes
    }));

    safeWriteJson(CONFIG_PATH, this.config);
    safeWriteJson(SOURCES_PATH, this.sources);
    return { ...this.config };
  }

  /**
   * Append-only insert for historical weather observations.
   * Deduplicates strictly by (source, observationTimestampUtc) and NEVER overwrites existing history.
   */
  public appendObservations(records: WeatherObservationRecord[]): { inserted: number; deduped: number } {
    this.ensureLoaded();
    let inserted = 0;
    let deduped = 0;

    for (const rec of records) {
      const key = this.makeObservationKey(rec.source, rec.observationTimestampUtc);
      if (this.observationKeys.has(key)) {
        deduped++;
        continue;
      }
      this.observationKeys.add(key);
      this.observations.push(rec);
      inserted++;
    }

    if (inserted > 0) {
      this.observations.sort(
        (a, b) => new Date(b.observationTimestampUtc).getTime() - new Date(a.observationTimestampUtc).getTime()
      );
      if (this.observations.length > MAX_OBSERVATIONS_RETAINED) {
        this.observations = this.observations.slice(0, MAX_OBSERVATIONS_RETAINED);
        this.observationKeys.clear();
        for (const obs of this.observations) {
          this.observationKeys.add(this.makeObservationKey(obs.source, obs.observationTimestampUtc));
        }
      }
      safeWriteJson(OBSERVATIONS_PATH, this.observations);
    }

    return { inserted, deduped };
  }

  /**
   * Store forecasts separately from actual observations.
   * Upserts by deterministic forecast slot id without touching weather_observations.
   */
  public upsertForecasts(source: WeatherSourceId, horizon: WeatherForecastHorizon, records: WeatherForecastRecord[]): {
    stored: number;
  } {
    this.ensureLoaded();
    if (records.length === 0) {
      return { stored: 0 };
    }

    // Keep historical issued forecasts up to 7 days back, replace exact matching id slots
    const incomingMap = new Map<string, WeatherForecastRecord>();
    for (const r of records) {
      incomingMap.set(r.id, r);
    }

    const cutoffMs = Date.now() - 7 * 24 * 3600 * 1000;
    const retained = this.forecasts.filter((existing) => {
      if (incomingMap.has(existing.id)) return false;
      // For the same source+horizon, keep older historical issued forecasts within 7d if different issuedAt,
      // but replace same validFromUtc if superseded by newer issuance from the same source
      if (existing.source === source && existing.forecastHorizon === horizon) {
        const sameSlot = records.some(
          (inc) => inc.validFromUtc === existing.validFromUtc && inc.changeIndicator === existing.changeIndicator
        );
        if (sameSlot) return false;
      }
      return new Date(existing.validToUtc).getTime() >= cutoffMs;
    });

    this.forecasts = [...records, ...retained]
      .sort((a, b) => new Date(a.validFromUtc).getTime() - new Date(b.validFromUtc).getTime())
      .slice(0, MAX_FORECASTS_RETAINED);

    safeWriteJson(FORECASTS_PATH, this.forecasts);
    return { stored: records.length };
  }

  public recordSourceResult(
    sourceId: WeatherSourceId,
    outcome: {
      success: boolean;
      sourceTimestampUtc?: string | null;
      error?: string | null;
      recordsCountDelta?: number;
    }
  ): WeatherDataSourceStatus {
    this.ensureLoaded();
    const nowUtc = new Date().toISOString();
    const idx = this.sources.findIndex((s) => s.id === sourceId);
    if (idx === -1) {
      throw new Error(`Unknown weather source: ${sourceId}`);
    }

    const current = this.sources[idx];
    let connectionStatus: ApiConnectionStatus = current.connectionStatus;
    let consecutiveFailures = current.consecutiveFailures;

    if (outcome.success) {
      connectionStatus = 'CONNECTED';
      consecutiveFailures = 0;
    } else {
      consecutiveFailures += 1;
      connectionStatus = consecutiveFailures >= 3 ? 'DISCONNECTED' : 'DEGRADED';
    }

    const updated: WeatherDataSourceStatus = {
      ...current,
      connectionStatus,
      lastAttemptUtc: nowUtc,
      lastSuccessUtc: outcome.success ? nowUtc : current.lastSuccessUtc,
      lastSourceTimestampUtc: outcome.sourceTimestampUtc || current.lastSourceTimestampUtc,
      lastError: outcome.success ? null : (outcome.error || 'Gagal mengambil data'),
      consecutiveFailures,
      recordsStored:
        sourceId === 'METAR_WIII' || sourceId === 'OPEN_METEO'
          ? this.observations.filter((o) => o.source === sourceId).length
          : this.forecasts.filter((f) => f.source === sourceId).length
    };

    this.sources[idx] = updated;
    safeWriteJson(SOURCES_PATH, this.sources);
    return updated;
  }

  public appendIngestionLog(log: WeatherIngestionLog): void {
    this.ensureLoaded();
    this.logs.unshift(log);
    if (this.logs.length > MAX_LOGS_RETAINED) {
      this.logs = this.logs.slice(0, MAX_LOGS_RETAINED);
    }
    safeWriteJson(LOGS_PATH, this.logs);
  }

  public getLatestObservation(source?: WeatherSourceId): WeatherObservationRecord | null {
    this.ensureLoaded();
    if (source) {
      return this.observations.find((o) => o.source === source) || null;
    }
    return this.observations[0] || null;
  }

  public queryObservations(params: {
    source?: WeatherSourceId;
    startUtc?: string;
    endUtc?: string;
    hours?: number;
    days?: number;
    limit?: number;
  }): WeatherObservationRecord[] {
    this.ensureLoaded();
    let list = this.observations;

    if (params.source) {
      list = list.filter((o) => o.source === params.source);
    }

    let startMs: number | null = null;
    let endMs: number | null = null;

    if (params.startUtc) {
      const parsed = new Date(params.startUtc).getTime();
      if (!isNaN(parsed)) startMs = parsed;
    } else if (params.hours && params.hours > 0) {
      startMs = Date.now() - params.hours * 3600 * 1000;
    } else if (params.days && params.days > 0) {
      startMs = Date.now() - params.days * 24 * 3600 * 1000;
    }

    if (params.endUtc) {
      const parsed = new Date(params.endUtc).getTime();
      if (!isNaN(parsed)) endMs = parsed;
    }

    if (startMs !== null || endMs !== null) {
      list = list.filter((o) => {
        const t = new Date(o.observationTimestampUtc).getTime();
        if (startMs !== null && t < startMs) return false;
        if (endMs !== null && t > endMs) return false;
        return true;
      });
    }

    const maxLimit = Math.min(2000, Math.max(1, params.limit || 500));
    return list.slice(0, maxLimit);
  }

  public queryForecasts(params: {
    source?: WeatherSourceId;
    horizon?: WeatherForecastHorizon;
    activeOnly?: boolean;
  }): WeatherForecastRecord[] {
    this.ensureLoaded();
    const nowMs = Date.now() - 3600 * 1000;
    let list = this.forecasts;

    if (params.source) {
      list = list.filter((f) => f.source === params.source);
    }
    if (params.horizon) {
      list = list.filter((f) => f.forecastHorizon === params.horizon);
    }
    if (params.activeOnly !== false) {
      list = list.filter((f) => new Date(f.validToUtc).getTime() >= nowMs);
    }

    return list.slice().sort((a, b) => new Date(a.validFromUtc).getTime() - new Date(b.validFromUtc).getTime());
  }

  public getSourceStatuses(): WeatherDataSourceStatus[] {
    this.ensureLoaded();
    return this.sources.map((s) => ({ ...s }));
  }

  public getIngestionLogs(limit: number = 50): WeatherIngestionLog[] {
    this.ensureLoaded();
    return this.logs.slice(0, Math.min(200, Math.max(1, limit)));
  }

  public getCounts(): { totalObservations: number; totalForecasts: number } {
    this.ensureLoaded();
    return {
      totalObservations: this.observations.length,
      totalForecasts: this.forecasts.length
    };
  }
}

export const wbwhiWeatherStore = new WbwhiWeatherStore();
