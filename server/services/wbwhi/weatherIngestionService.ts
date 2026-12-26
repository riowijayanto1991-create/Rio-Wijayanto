/**
 * WBWHI Weather Ingestion Orchestrator & Refresh Scheduler
 * - Automated polling every 10-15 minutes (configurable)
 * - In-flight lock to prevent overlapping fetches
 * - Fault-tolerant Promise.allSettled across METAR WIII, TAF WIII, BMKG ADM4, and Open-Meteo NWP
 * - Explicit staleness & connection status tracking
 */

import crypto from 'crypto';
import {
  WbwhiWeatherSummaryResponse,
  WeatherIngestionLog
} from '../../../src/types/wbwhi';
import { formatAirportTime } from '../../../src/utils/weatherCalculations';
import {
  fetchBmkgForecastAdapter,
  fetchMetarWiiiAdapter,
  fetchOpenMeteoWiiiAdapter,
  fetchTafWiiiAdapter
} from './weatherAdapters';
import { wbwhiWeatherStore } from './weatherStore';
import { recordOpenMeteoFreshSync } from '../openMeteoCooldown';

let activeRefreshPromise: Promise<{
  status: 'SUCCESS' | 'PARTIAL' | 'ERROR';
  insertedCount: number;
  dedupedCount: number;
  summary: WbwhiWeatherSummaryResponse;
}> | null = null;

let schedulerTimer: NodeJS.Timeout | null = null;

export async function triggerWeatherRefresh(
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL' = 'MANUAL'
): Promise<{
  status: 'SUCCESS' | 'PARTIAL' | 'ERROR';
  insertedCount: number;
  dedupedCount: number;
  summary: WbwhiWeatherSummaryResponse;
}> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    const startMs = Date.now();
    const config = wbwhiWeatherStore.getConfig();
    let totalInserted = 0;
    let totalDeduped = 0;
    let maxAttempts = 1;
    let successCount = 0;
    const errors: string[] = [];

    const latestOpenMeteo = wbwhiWeatherStore.getLatestObservation('OPEN_METEO');
    const storedHourlyCount = wbwhiWeatherStore.queryForecasts({
      source: 'OPEN_METEO',
      horizon: 'HOURLY',
      activeOnly: true
    }).length;
    const openMeteoAgeMs = latestOpenMeteo?.retrievedAtUtc
      ? Date.now() - new Date(latestOpenMeteo.retrievedAtUtc).getTime()
      : Infinity;
    const skipStartupOpenMeteo =
      trigger === 'STARTUP' &&
      storedHourlyCount > 0 &&
      Number.isFinite(openMeteoAgeMs) &&
      openMeteoAgeMs >= 0 &&
      openMeteoAgeMs < 10 * 60 * 1000;

    const [metarRes, tafRes, bmkgRes, openMeteoRes] = await Promise.allSettled([
      fetchMetarWiiiAdapter(24),
      fetchTafWiiiAdapter(),
      fetchBmkgForecastAdapter(config.bmkgAdm4Code),
      skipStartupOpenMeteo
        ? Promise.resolve({
            currentModelObservation: latestOpenMeteo,
            hourlyForecasts: [],
            dailyForecasts: [],
            attempts: 0,
            sourceTimestampUtc: latestOpenMeteo?.observationTimestampUtc || null,
            reusedCachedArchive: true
          })
        : fetchOpenMeteoWiiiAdapter()
    ]);

    // 1. METAR WIII (Primary Actual Airport Observation)
    if (metarRes.status === 'fulfilled') {
      maxAttempts = Math.max(maxAttempts, metarRes.value.attempts);
      const { inserted, deduped } = wbwhiWeatherStore.appendObservations(metarRes.value.records);
      totalInserted += inserted;
      totalDeduped += deduped;
      wbwhiWeatherStore.recordSourceResult('METAR_WIII', {
        success: true,
        sourceTimestampUtc: metarRes.value.sourceTimestampUtc
      });
      successCount++;
    } else {
      const msg = metarRes.reason instanceof Error ? metarRes.reason.message : String(metarRes.reason);
      errors.push(`METAR_WIII: ${msg}`);
      wbwhiWeatherStore.recordSourceResult('METAR_WIII', { success: false, error: msg });
    }

    // 2. TAF WIII (Official Aerodrome Forecast)
    if (tafRes.status === 'fulfilled') {
      maxAttempts = Math.max(maxAttempts, tafRes.value.attempts);
      wbwhiWeatherStore.upsertForecasts('TAF_WIII', 'TAF_PERIOD', tafRes.value.records);
      wbwhiWeatherStore.recordSourceResult('TAF_WIII', {
        success: true,
        sourceTimestampUtc: tafRes.value.sourceTimestampUtc
      });
      successCount++;
    } else {
      const msg = tafRes.reason instanceof Error ? tafRes.reason.message : String(tafRes.reason);
      errors.push(`TAF_WIII: ${msg}`);
      wbwhiWeatherStore.recordSourceResult('TAF_WIII', { success: false, error: msg });
    }

    // 3. BMKG Open Data Forecast (3-hourly, 3-day outlook for Kec. Benda / CGK)
    if (bmkgRes.status === 'fulfilled') {
      maxAttempts = Math.max(maxAttempts, bmkgRes.value.attempts);
      wbwhiWeatherStore.upsertForecasts('BMKG_FORECAST', 'BMKG_3H', bmkgRes.value.records);
      wbwhiWeatherStore.recordSourceResult('BMKG_FORECAST', {
        success: true,
        sourceTimestampUtc: bmkgRes.value.sourceTimestampUtc
      });
      successCount++;
    } else {
      const msg = bmkgRes.reason instanceof Error ? bmkgRes.reason.message : String(bmkgRes.reason);
      errors.push(`BMKG_FORECAST: ${msg}`);
      wbwhiWeatherStore.recordSourceResult('BMKG_FORECAST', { success: false, error: msg });
    }

    // 4. Open-Meteo NWP Model (Supplementary current model + 48h hourly & 7d outlook)
    if (openMeteoRes.status === 'fulfilled') {
      const reused = Boolean((openMeteoRes.value as any).reusedCachedArchive);
      maxAttempts = Math.max(maxAttempts, openMeteoRes.value.attempts || 1);
      if (reused) {
        const retrievedMs = openMeteoRes.value.currentModelObservation?.retrievedAtUtc
          ? new Date(openMeteoRes.value.currentModelObservation.retrievedAtUtc).getTime()
          : Date.now();
        recordOpenMeteoFreshSync(Number.isFinite(retrievedMs) ? retrievedMs : Date.now());
      } else {
        if (openMeteoRes.value.currentModelObservation) {
          const { inserted, deduped } = wbwhiWeatherStore.appendObservations([
            openMeteoRes.value.currentModelObservation
          ]);
          totalInserted += inserted;
          totalDeduped += deduped;
        }
        wbwhiWeatherStore.upsertForecasts('OPEN_METEO', 'HOURLY', openMeteoRes.value.hourlyForecasts);
        wbwhiWeatherStore.upsertForecasts('OPEN_METEO', 'DAILY_7D', openMeteoRes.value.dailyForecasts);
      }
      wbwhiWeatherStore.recordSourceResult('OPEN_METEO', {
        success: true,
        sourceTimestampUtc: openMeteoRes.value.sourceTimestampUtc
      });
      successCount++;
    } else {
      const msg = openMeteoRes.reason instanceof Error ? openMeteoRes.reason.message : String(openMeteoRes.reason);
      errors.push(`OPEN_METEO: ${msg}`);
      wbwhiWeatherStore.recordSourceResult('OPEN_METEO', { success: false, error: msg });
    }

    const nowUtc = new Date().toISOString();
    const overallStatus: 'SUCCESS' | 'PARTIAL' | 'ERROR' =
      successCount === 4 ? 'SUCCESS' : successCount > 0 ? 'PARTIAL' : 'ERROR';

    const logEntry: WeatherIngestionLog = {
      id: `ing-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestampUtc: nowUtc,
      timestampWib: formatAirportTime(nowUtc, 'Asia/Jakarta', { showDate: true, showSeconds: true }),
      source: 'ALL',
      trigger,
      status: overallStatus,
      insertedCount: totalInserted,
      dedupedCount: totalDeduped,
      attempts: maxAttempts,
      durationMs: Date.now() - startMs,
      message:
        errors.length === 0
          ? `Sinkronisasi berhasil: ${totalInserted} observasi baru disimpan, ${totalDeduped} duplikat dilewati.`
          : `Sinkronisasi ${overallStatus} (${successCount}/4 sumber aktif). Catatan: ${errors.join(' | ')}`
    };
    wbwhiWeatherStore.appendIngestionLog(logEntry);

    return {
      status: overallStatus,
      insertedCount: totalInserted,
      dedupedCount: totalDeduped,
      summary: getWbwhiWeatherSummary()
    };
  })();

  try {
    return await activeRefreshPromise;
  } finally {
    activeRefreshPromise = null;
  }
}

export function getWbwhiWeatherSummary(): WbwhiWeatherSummaryResponse {
  const config = wbwhiWeatherStore.getConfig();
  const latestActualMetar = wbwhiWeatherStore.getLatestObservation('METAR_WIII');
  const latestModelObservation = wbwhiWeatherStore.getLatestObservation('OPEN_METEO');
  const latestTaf = wbwhiWeatherStore.queryForecasts({ source: 'TAF_WIII', horizon: 'TAF_PERIOD', activeOnly: false }).slice(0, 12);
  const latestBmkgForecasts = wbwhiWeatherStore.queryForecasts({ source: 'BMKG_FORECAST', horizon: 'BMKG_3H', activeOnly: true }).slice(0, 16);
  const sources = wbwhiWeatherStore.getSourceStatuses();
  const counts = wbwhiWeatherStore.getCounts();

  const successTimes = sources
    .map((s) => (s.lastSuccessUtc ? new Date(s.lastSuccessUtc).getTime() : 0))
    .filter((t) => t > 0);
  const lastRefreshMs = successTimes.length > 0 ? Math.max(...successTimes) : null;
  const lastRefreshUtc = lastRefreshMs ? new Date(lastRefreshMs).toISOString() : null;
  const lastRefreshWib = lastRefreshUtc
    ? formatAirportTime(lastRefreshUtc, 'Asia/Jakarta', { showDate: true, showSeconds: true })
    : null;

  let isStale = false;
  let staleReason: string | null = null;

  if (!latestActualMetar && !latestModelObservation) {
    isStale = true;
    staleReason = 'Belum ada observasi cuaca tersimpan. Lakukan refresh manual atau tunggu sinkronisasi awal.';
  } else if (latestActualMetar) {
    const ageMin = Math.floor((Date.now() - new Date(latestActualMetar.observationTimestampUtc).getTime()) / 60000);
    if (ageMin > config.staleThresholdMinutes) {
      isStale = true;
      staleReason = `METAR WIII terakhir berumur ${ageMin} menit (melebihi ambang ${config.staleThresholdMinutes} menit).`;
    }
  } else {
    isStale = true;
    staleReason = 'Observasi METAR resmi WIII belum tersedia; hanya data model numerik pelengkap yang aktif.';
  }

  return {
    config,
    latestActualMetar,
    latestModelObservation,
    latestTaf,
    latestBmkgForecasts,
    sources,
    totalObservationsStored: counts.totalObservations,
    totalForecastsStored: counts.totalForecasts,
    lastRefreshUtc,
    lastRefreshWib,
    isStale,
    staleReason
  };
}

export function startWbwhiWeatherScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }

  const config = wbwhiWeatherStore.getConfig();
  const intervalMs = Math.max(5, config.refreshIntervalMinutes) * 60 * 1000;

  // Initial non-blocking startup ingestion after 2 seconds
  setTimeout(() => {
    triggerWeatherRefresh('STARTUP').catch((err) => {
      console.warn('WBWHI startup weather refresh notice:', err);
    });
  }, 2000);

  schedulerTimer = setInterval(() => {
    triggerWeatherRefresh('SCHEDULED').catch((err) => {
      console.warn('WBWHI scheduled weather refresh notice:', err);
    });
  }, intervalMs);
}

export function rescheduleWbwhiWeatherScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  const config = wbwhiWeatherStore.getConfig();
  const intervalMs = Math.max(5, config.refreshIntervalMinutes) * 60 * 1000;
  schedulerTimer = setInterval(() => {
    triggerWeatherRefresh('SCHEDULED').catch((err) => {
      console.warn('WBWHI scheduled weather refresh notice:', err);
    });
  }, intervalMs);
}
