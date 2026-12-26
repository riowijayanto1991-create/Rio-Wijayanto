import {
  WbwhiWeatherConfig,
  WbwhiWeatherSummaryResponse,
  WeatherDataSourceStatus,
  WeatherForecastHorizon,
  WeatherForecastRecord,
  WeatherIngestionLog,
  WeatherObservationRecord,
  WeatherSourceId,
  WildlifeEventRecord,
  WildlifeIntegrationSummary,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket,
  WbwhiCorrelationAnalysisResponse,
  WbwhiAnalyticsSummaryResponse,
  WbwhiOperationalBriefingResponse
} from '../types/wbwhi';
import { authFetch, isJsonApiResponse } from '../utils/apiClient';

async function parseApiJson<T>(res: Response): Promise<T> {
  if (!isJsonApiResponse(res)) {
    throw new Error(
      res.ok || res.status === 404 || res.status === 405
        ? 'Modul WBWHI lanjutan memerlukan server Node.js (saat ini berjalan di mode hosting statis gratis).'
        : `Server mengembalikan respons tidak valid (HTTP ${res.status}).`
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as any)?.error || (data as any)?.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function fetchWbwhiWeatherSummary(): Promise<WbwhiWeatherSummaryResponse> {
  const res = await authFetch('/api/wbwhi/weather/summary');
  return parseApiJson<WbwhiWeatherSummaryResponse>(res);
}

export async function fetchWbwhiObservationHistory(params?: {
  source?: WeatherSourceId;
  hours?: number;
  days?: number;
  startUtc?: string;
  endUtc?: string;
  limit?: number;
}): Promise<{ airportIcao: string; total: number; observations: WeatherObservationRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.source) qs.set('source', params.source);
  if (params?.hours !== undefined) qs.set('hours', String(params.hours));
  if (params?.days !== undefined) qs.set('days', String(params.days));
  if (params?.startUtc) qs.set('startUtc', params.startUtc);
  if (params?.endUtc) qs.set('endUtc', params.endUtc);
  if (params?.limit !== undefined) qs.set('limit', String(params.limit));

  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/weather/observations${query ? `?${query}` : ''}`);
  return parseApiJson(res);
}

export async function fetchWbwhiForecasts(params?: {
  source?: WeatherSourceId;
  horizon?: WeatherForecastHorizon;
  activeOnly?: boolean;
}): Promise<{ airportIcao: string; total: number; forecasts: WeatherForecastRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.source) qs.set('source', params.source);
  if (params?.horizon) qs.set('horizon', params.horizon);
  if (params?.activeOnly === false) qs.set('activeOnly', 'false');

  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/weather/forecasts${query ? `?${query}` : ''}`);
  return parseApiJson(res);
}

export async function fetchWbwhiSourcesAndLogs(limit: number = 40): Promise<{
  config: WbwhiWeatherConfig;
  sources: WeatherDataSourceStatus[];
  logs: WeatherIngestionLog[];
}> {
  const res = await authFetch(`/api/wbwhi/weather/sources?limit=${limit}`);
  return parseApiJson(res);
}

export async function triggerManualWbwhiRefresh(): Promise<{
  status: 'SUCCESS' | 'PARTIAL' | 'ERROR';
  insertedCount: number;
  dedupedCount: number;
  summary: WbwhiWeatherSummaryResponse;
}> {
  const res = await authFetch('/api/wbwhi/weather/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  return parseApiJson(res);
}

export async function updateWbwhiWeatherConfig(payload: {
  refreshIntervalMinutes?: number;
  bmkgAdm4Code?: string;
  bmkgLocationLabel?: string;
  staleThresholdMinutes?: number;
}): Promise<{ message: string; config: WbwhiWeatherConfig }> {
  const res = await authFetch('/api/wbwhi/weather/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return parseApiJson(res);
}

// Phase 4 — Wildlife Database Integration API Client

export async function syncWbwhiWildlifeEvents(events: WildlifeEventRecord[]): Promise<{
  accepted: number;
  rejected: number;
  summary: WildlifeIntegrationSummary;
  events: WildlifeEventRecord[];
}> {
  const res = await authFetch('/api/wbwhi/wildlife/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events })
  });
  return parseApiJson(res);
}

export async function fetchWbwhiWildlifeEvents(params?: {
  sourceType?: WildlifeSourceReportType;
  zoneId?: number;
  species?: string;
  timeBucket?: WildlifeTimeOfDayBucket;
  matchStatus?: 'MATCHED_ACTUAL' | 'MATCHED_MODEL' | 'NO_MATCH_IN_WINDOW' | 'MATCHED_ANY';
  days?: number;
  startUtc?: string;
  endUtc?: string;
  limit?: number;
}): Promise<{ airportIcao: string; total: number; events: WildlifeEventRecord[] }> {
  const qs = new URLSearchParams();
  if (params?.sourceType) qs.set('sourceType', params.sourceType);
  if (params?.zoneId !== undefined) qs.set('zoneId', String(params.zoneId));
  if (params?.species) qs.set('species', params.species);
  if (params?.timeBucket) qs.set('timeBucket', params.timeBucket);
  if (params?.matchStatus) qs.set('matchStatus', params.matchStatus);
  if (params?.days !== undefined) qs.set('days', String(params.days));
  if (params?.startUtc) qs.set('startUtc', params.startUtc);
  if (params?.endUtc) qs.set('endUtc', params.endUtc);
  if (params?.limit !== undefined) qs.set('limit', String(params.limit));

  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/wildlife/events${query ? `?${query}` : ''}`);
  return parseApiJson(res);
}

export async function fetchWbwhiWildlifeSummary(): Promise<{
  airportIcao: string;
  summary: WildlifeIntegrationSummary;
}> {
  const res = await authFetch('/api/wbwhi/wildlife/summary');
  return parseApiJson(res);
}

// Phase 5 — Correlation Engine & Strike Analysis API Client

export async function fetchWbwhiCorrelationAnalysis(params?: {
  sourceType?: WildlifeSourceReportType | 'ALL';
  zoneId?: number | null;
  speciesCategory?: WildlifeSpeciesCategory | 'ALL';
  days?: number | null;
}): Promise<WbwhiCorrelationAnalysisResponse> {
  const qs = new URLSearchParams();
  if (params?.sourceType && params.sourceType !== 'ALL') qs.set('sourceType', params.sourceType);
  if (params?.zoneId !== null && params?.zoneId !== undefined) qs.set('zoneId', String(params.zoneId));
  if (params?.speciesCategory && params.speciesCategory !== 'ALL') {
    qs.set('speciesCategory', params.speciesCategory);
  }
  if (params?.days !== null && params?.days !== undefined) qs.set('days', String(params.days));

  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/correlation/analyze${query ? `?${query}` : ''}`);
  return parseApiJson<WbwhiCorrelationAnalysisResponse>(res);
}

// Phase 7 — GIS & Executive Analytical Reporting API Client

export async function fetchWbwhiAnalyticsSummary(params?: {
  days?: number | null;
  sourceType?: WildlifeSourceReportType | 'ALL';
  zoneId?: number | null;
}): Promise<WbwhiAnalyticsSummaryResponse> {
  const qs = new URLSearchParams();
  if (params?.days !== null && params?.days !== undefined) qs.set('days', String(params.days));
  if (params?.sourceType && params.sourceType !== 'ALL') qs.set('sourceType', params.sourceType);
  if (params?.zoneId !== null && params?.zoneId !== undefined) qs.set('zoneId', String(params.zoneId));

  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/analytics/summary${query ? `?${query}` : ''}`);
  return parseApiJson<WbwhiAnalyticsSummaryResponse>(res);
}

// Phase 8 — Operational Shift Decision Briefing API Client

export async function fetchWbwhiShiftBriefing(dutyLabel?: string): Promise<WbwhiOperationalBriefingResponse> {
  const qs = new URLSearchParams();
  if (dutyLabel) qs.set('dutyLabel', dutyLabel);
  const query = qs.toString();
  const res = await authFetch(`/api/wbwhi/briefing/shift${query ? `?${query}` : ''}`);
  return parseApiJson<WbwhiOperationalBriefingResponse>(res);
}




