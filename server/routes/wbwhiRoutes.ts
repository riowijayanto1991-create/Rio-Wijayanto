import { Router, Response } from 'express';
import {
  AuthenticatedRequest,
  rateLimit,
  requireAirportScope,
  requireAuth
} from '../security/authMiddleware';
import { securityDb } from '../security/securityDb';
import {
  WeatherForecastHorizon,
  WeatherSourceId,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket
} from '../../src/types/wbwhi';
import {
  getWbwhiWeatherSummary,
  rescheduleWbwhiWeatherScheduler,
  triggerWeatherRefresh
} from '../services/wbwhi/weatherIngestionService';
import { wbwhiWeatherStore } from '../services/wbwhi/weatherStore';
import { wbwhiWildlifeStore } from '../services/wbwhi/wildlifeStore';
import { computeWbwhiCorrelationAnalysis } from '../../src/utils/wbwhiCorrelationEngine';
import { computeWbwhiAnalyticsSummary } from '../../src/utils/wbwhiAnalyticsEngine';
import { computeWbwhiOperationalBriefing } from '../../src/utils/wbwhiOperationalBriefingEngine';

export const wbwhiRouter = Router();

const VALID_SOURCES: WeatherSourceId[] = ['METAR_WIII', 'TAF_WIII', 'BMKG_FORECAST', 'OPEN_METEO'];
const VALID_HORIZONS: WeatherForecastHorizon[] = ['TAF_PERIOD', 'BMKG_3H', 'HOURLY', 'DAILY_7D'];
const VALID_WILDLIFE_TYPES: WildlifeSourceReportType[] = ['WOR', 'WHR', 'WSR'];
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

/**
 * GET /api/wbwhi/weather/summary
 * Returns latest actual METAR WIII, supplementary Open-Meteo model, TAF, BMKG forecast, and source health
 */
wbwhiRouter.get(
  '/weather/summary',
  requireAuth,
  requireAirportScope(),
  (_req: AuthenticatedRequest, res: Response) => {
    try {
      const summary = getWbwhiWeatherSummary();
      res.json(summary);
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/weather/summary:', err);
      res.status(500).json({ errorCode: 'WBWHI_ERROR', error: 'Gagal memuat ringkasan meteorologi WBWHI' });
    }
  }
);

/**
 * GET /api/wbwhi/weather/observations
 * Query historical weather observations (never forecasts)
 */
wbwhiRouter.get(
  '/weather/observations',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSource = typeof req.query.source === 'string' ? req.query.source.trim().toUpperCase() : '';
      const source = VALID_SOURCES.includes(rawSource as WeatherSourceId)
        ? (rawSource as WeatherSourceId)
        : undefined;

      const hours = typeof req.query.hours === 'string' ? parseFloat(req.query.hours) : undefined;
      const days = typeof req.query.days === 'string' ? parseFloat(req.query.days) : undefined;
      const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 500;
      const startUtc = typeof req.query.startUtc === 'string' ? req.query.startUtc : undefined;
      const endUtc = typeof req.query.endUtc === 'string' ? req.query.endUtc : undefined;

      const records = wbwhiWeatherStore.queryObservations({
        source,
        hours: Number.isFinite(hours) ? hours : undefined,
        days: Number.isFinite(days) ? days : undefined,
        startUtc,
        endUtc,
        limit: Number.isFinite(limit) ? limit : 500
      });

      res.json({
        airportIcao: 'WIII',
        total: records.length,
        observations: records
      });
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/weather/observations:', err);
      res.status(500).json({ errorCode: 'WBWHI_ERROR', error: 'Gagal memuat riwayat observasi cuaca' });
    }
  }
);

/**
 * GET /api/wbwhi/weather/forecasts
 * Query weather forecasts (strictly separated from actual observations)
 */
wbwhiRouter.get(
  '/weather/forecasts',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawSource = typeof req.query.source === 'string' ? req.query.source.trim().toUpperCase() : '';
      const source = VALID_SOURCES.includes(rawSource as WeatherSourceId)
        ? (rawSource as WeatherSourceId)
        : undefined;

      const rawHorizon = typeof req.query.horizon === 'string' ? req.query.horizon.trim().toUpperCase() : '';
      const horizon = VALID_HORIZONS.includes(rawHorizon as WeatherForecastHorizon)
        ? (rawHorizon as WeatherForecastHorizon)
        : undefined;

      const activeOnly = req.query.activeOnly !== 'false';

      const forecasts = wbwhiWeatherStore.queryForecasts({
        source,
        horizon,
        activeOnly
      });

      res.json({
        airportIcao: 'WIII',
        total: forecasts.length,
        forecasts
      });
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/weather/forecasts:', err);
      res.status(500).json({ errorCode: 'WBWHI_ERROR', error: 'Gagal memuat data prakiraan cuaca' });
    }
  }
);

/**
 * GET /api/wbwhi/weather/sources
 * Returns API connection status for each adapter + recent ingestion & error logs
 */
wbwhiRouter.get(
  '/weather/sources',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 40;
      res.json({
        config: wbwhiWeatherStore.getConfig(),
        sources: wbwhiWeatherStore.getSourceStatuses(),
        logs: wbwhiWeatherStore.getIngestionLogs(Number.isFinite(limit) ? limit : 40)
      });
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/weather/sources:', err);
      res.status(500).json({ errorCode: 'WBWHI_ERROR', error: 'Gagal memuat status sumber data cuaca' });
    }
  }
);

/**
 * POST /api/wbwhi/weather/refresh
 * Manual refresh trigger (authenticated + rate-limited)
 */
wbwhiRouter.post(
  '/weather/refresh',
  requireAuth,
  requireAirportScope(),
  rateLimit(10, 60 * 1000),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = await triggerWeatherRefresh('MANUAL');
      if (result.insertedCount > 0) {
        wbwhiWildlifeStore.relinkStoredEventsWithLatestWeather();
      }

      if (req.user) {
        securityDb.appendAuditLog({
          actorUserId: req.user.id,
          actorEmail: req.user.email,
          actorIp: req.ip || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
          action: 'WBWHI_MANUAL_WEATHER_REFRESH',
          entityType: 'WeatherIngestion',
          entityId: 'WIII',
          airportId: 'WIII',
          afterValues: {
            status: result.status,
            insertedCount: result.insertedCount,
            dedupedCount: result.dedupedCount
          },
          result: result.status === 'ERROR' ? 'FAILED' : 'SUCCESS'
        });
      }

      res.json(result);
    } catch (err: any) {
      console.error('Error in POST /api/wbwhi/weather/refresh:', err);
      res.status(500).json({ error: 'Gagal melakukan refresh data cuaca manual' });
    }
  }
);

/**
 * PUT /api/wbwhi/weather/config
 * Update refresh interval (10-15 min recommended) and BMKG ADM4 code (Admin / RiskRules.Edit only)
 */
wbwhiRouter.put(
  '/weather/config',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const canConfigure =
        user.role === 'SuperAdmin' ||
        user.role === 'AirportAdmin' ||
        (user as any).permissions?.includes('RiskRules.Edit');

      if (!canConfigure) {
        return res.status(403).json({
          errorCode: 'AUTH_FORBIDDEN',
          error: 'Akses Ditolak (403 Forbidden)',
          message: 'Hanya SuperAdmin atau AirportAdmin yang dapat mengubah konfigurasi sumber data WBWHI.'
        });
      }

      const { refreshIntervalMinutes, bmkgAdm4Code, bmkgLocationLabel, staleThresholdMinutes } = req.body || {};

      const beforeConfig = wbwhiWeatherStore.getConfig();
      const updated = wbwhiWeatherStore.updateConfig({
        refreshIntervalMinutes: refreshIntervalMinutes !== undefined ? Number(refreshIntervalMinutes) : undefined,
        bmkgAdm4Code: typeof bmkgAdm4Code === 'string' ? bmkgAdm4Code : undefined,
        bmkgLocationLabel: typeof bmkgLocationLabel === 'string' ? bmkgLocationLabel : undefined,
        staleThresholdMinutes: staleThresholdMinutes !== undefined ? Number(staleThresholdMinutes) : undefined,
        updatedBy: `${user.fullName} (${user.role})`
      });

      if (updated.refreshIntervalMinutes !== beforeConfig.refreshIntervalMinutes) {
        rescheduleWbwhiWeatherScheduler();
      }

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: 'WBWHI_WEATHER_CONFIG_UPDATED',
        entityType: 'WbwhiWeatherConfig',
        entityId: 'WIII',
        airportId: 'WIII',
        beforeValues: beforeConfig,
        afterValues: updated,
        result: 'SUCCESS'
      });

      res.json({
        message: 'Konfigurasi integrasi cuaca WBWHI berhasil diperbarui.',
        config: updated
      });
    } catch (err: any) {
      console.error('Error in PUT /api/wbwhi/weather/config:', err);
      res.status(400).json({ error: err?.message || 'Gagal memperbarui konfigurasi WBWHI' });
    }
  }
);

// ============================================================================
// PHASE 4 — WILDLIFE DATABASE INTEGRATION ENDPOINTS
// ============================================================================

/**
 * POST /api/wbwhi/wildlife/sync
 * Receives normalized wildlife event records derived from existing WOR/WHR/WSR reports,
 * sanitizes inputs strictly, and links each event with nearest stored weather observation (±90 min).
 */
wbwhiRouter.post(
  '/wildlife/sync',
  requireAuth,
  requireAirportScope(),
  rateLimit(25, 60 * 1000),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body;
      const incoming = body && Array.isArray(body.events) ? body.events : null;
      if (!incoming) {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Format payload tidak valid. Properti events (array) wajib disertakan.'
        });
      }
      if (incoming.length > 5000) {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Jumlah event per sinkronisasi maksimal 5.000 baris.'
        });
      }

      const actorLabel = req.user ? `${req.user.fullName} (${req.user.role})` : 'Authenticated Operator';
      const result = wbwhiWildlifeStore.syncAndLinkEvents(incoming, actorLabel);

      if (req.user) {
        securityDb.appendAuditLog({
          actorUserId: req.user.id,
          actorEmail: req.user.email,
          actorIp: req.ip || '127.0.0.1',
          userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
          action: 'WBWHI_WILDLIFE_DATASET_SYNC',
          entityType: 'WildlifeEventDataset',
          entityId: 'WIII',
          airportId: 'WIII',
          afterValues: {
            accepted: result.accepted,
            rejected: result.rejected,
            matchedActual: result.summary.matchedActualCount,
            matchedModel: result.summary.matchedModelCount,
            unmatched: result.summary.unmatchedCount
          },
          result: 'SUCCESS'
        });
      }

      res.json({
        accepted: result.accepted,
        rejected: result.rejected,
        summary: result.summary,
        events: result.events.slice(0, 500)
      });
    } catch (err: any) {
      console.error('Error in POST /api/wbwhi/wildlife/sync:', err);
      res.status(500).json({ error: 'Gagal menyinkronkan dataset satwa dengan observasi cuaca' });
    }
  }
);

/**
 * GET /api/wbwhi/wildlife/events
 * Query normalized wildlife events linked to meteorological observations
 */
wbwhiRouter.get(
  '/wildlife/events',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawType = typeof req.query.sourceType === 'string' ? req.query.sourceType.trim().toUpperCase() : '';
      const sourceType = VALID_WILDLIFE_TYPES.includes(rawType as WildlifeSourceReportType)
        ? (rawType as WildlifeSourceReportType)
        : undefined;

      const rawZone = typeof req.query.zoneId === 'string' ? parseInt(req.query.zoneId, 10) : NaN;
      const zoneId = Number.isInteger(rawZone) && rawZone >= 1 && rawZone <= 6 ? rawZone : undefined;

      const rawBucket = typeof req.query.timeBucket === 'string' ? req.query.timeBucket.trim().toUpperCase() : '';
      const timeBucket = VALID_TIME_BUCKETS.includes(rawBucket as WildlifeTimeOfDayBucket)
        ? (rawBucket as WildlifeTimeOfDayBucket)
        : undefined;

      const rawMatch = typeof req.query.matchStatus === 'string' ? req.query.matchStatus.trim().toUpperCase() : '';
      const matchStatus = ['MATCHED_ACTUAL', 'MATCHED_MODEL', 'NO_MATCH_IN_WINDOW', 'MATCHED_ANY'].includes(rawMatch)
        ? (rawMatch as 'MATCHED_ACTUAL' | 'MATCHED_MODEL' | 'NO_MATCH_IN_WINDOW' | 'MATCHED_ANY')
        : undefined;

      const species = typeof req.query.species === 'string' ? req.query.species.slice(0, 80) : undefined;
      const days = typeof req.query.days === 'string' ? parseFloat(req.query.days) : undefined;
      const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 500;
      const startUtc = typeof req.query.startUtc === 'string' ? req.query.startUtc : undefined;
      const endUtc = typeof req.query.endUtc === 'string' ? req.query.endUtc : undefined;

      const events = wbwhiWildlifeStore.queryEvents({
        sourceType,
        zoneId,
        species,
        timeBucket,
        matchStatus,
        days: Number.isFinite(days) ? days : undefined,
        startUtc,
        endUtc,
        limit: Number.isFinite(limit) ? limit : 500
      });

      res.json({
        airportIcao: 'WIII',
        total: events.length,
        events
      });
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/wildlife/events:', err);
      res.status(500).json({ error: 'Gagal memuat dataset integrasi satwa WBWHI' });
    }
  }
);

/**
 * GET /api/wbwhi/wildlife/summary
 * Returns integrated wildlife event & weather-linking summary
 */
wbwhiRouter.get(
  '/wildlife/summary',
  requireAuth,
  requireAirportScope(),
  (_req: AuthenticatedRequest, res: Response) => {
    try {
      const summary = wbwhiWildlifeStore.getSummary();
      res.json({
        airportIcao: 'WIII',
        summary
      });
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/wildlife/summary:', err);
      res.status(500).json({ error: 'Gagal memuat ringkasan integrasi satwa WBWHI' });
    }
  }
);

// ============================================================================
// PHASE 5 — CORRELATION ENGINE & STRIKE ANALYSIS ENDPOINT
// ============================================================================

/**
 * GET /api/wbwhi/correlation/analyze
 * Computes statistical Pearson/Spearman weather-wildlife correlations, regime breakdowns,
 * species sensitivity, Zone 1-6 patterns, and WSR strike meteorological analysis.
 */
wbwhiRouter.get(
  '/correlation/analyze',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawType = typeof req.query.sourceType === 'string' ? req.query.sourceType.trim().toUpperCase() : 'ALL';
      const sourceType: WildlifeSourceReportType | 'ALL' = VALID_WILDLIFE_TYPES.includes(
        rawType as WildlifeSourceReportType
      )
        ? (rawType as WildlifeSourceReportType)
        : 'ALL';

      const rawZone = typeof req.query.zoneId === 'string' ? parseInt(req.query.zoneId, 10) : NaN;
      const zoneId = Number.isInteger(rawZone) && rawZone >= 1 && rawZone <= 6 ? rawZone : null;

      const rawCat = typeof req.query.speciesCategory === 'string' ? req.query.speciesCategory.trim().toUpperCase() : 'ALL';
      const speciesCategory: WildlifeSpeciesCategory | 'ALL' = VALID_SPECIES_CATEGORIES.includes(
        rawCat as WildlifeSpeciesCategory
      )
        ? (rawCat as WildlifeSpeciesCategory)
        : 'ALL';

      const rawDays = typeof req.query.days === 'string' ? parseInt(req.query.days, 10) : NaN;
      const days = Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 3650 ? rawDays : null;

      const events = wbwhiWildlifeStore.queryEvents({ limit: 2000 });
      const observations = wbwhiWeatherStore.queryObservations({ limit: 2000 });

      const analysis = computeWbwhiCorrelationAnalysis({
        events,
        observations,
        filters: {
          sourceType,
          zoneId,
          speciesCategory,
          days
        }
      });

      res.json(analysis);
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/correlation/analyze:', err);
      res.status(500).json({ error: 'Gagal menghitung analisis korelasi cuaca-satwa WBWHI' });
    }
  }
);

// ============================================================================
// PHASE 7 — GIS & EXECUTIVE ANALYTICAL REPORTING ENDPOINT
// ============================================================================

/**
 * GET /api/wbwhi/analytics/summary
 * Aggregates WIII meteorological trends, runway crosswind exposure, Zona 1-6 matrices,
 * Early Warning posture, correlation highlights, and GPS-validated GIS incident points.
 */
wbwhiRouter.get(
  '/analytics/summary',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawType = typeof req.query.sourceType === 'string' ? req.query.sourceType.trim().toUpperCase() : 'ALL';
      const sourceType: WildlifeSourceReportType | 'ALL' = VALID_WILDLIFE_TYPES.includes(
        rawType as WildlifeSourceReportType
      )
        ? (rawType as WildlifeSourceReportType)
        : 'ALL';

      const rawZone = typeof req.query.zoneId === 'string' ? parseInt(req.query.zoneId, 10) : NaN;
      const zoneId = Number.isInteger(rawZone) && rawZone >= 1 && rawZone <= 6 ? rawZone : null;

      const rawDays = typeof req.query.days === 'string' ? parseInt(req.query.days, 10) : NaN;
      const days = Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 3650 ? rawDays : null;

      const observations = wbwhiWeatherStore.queryObservations({ limit: 3000 });
      const events = wbwhiWildlifeStore.queryEvents({ limit: 3000 });
      const weatherSummary = getWbwhiWeatherSummary();

      const analytics = computeWbwhiAnalyticsSummary({
        observations,
        events,
        days,
        sourceType,
        zoneId,
        isStale: weatherSummary.isStale,
        staleReason: weatherSummary.staleReason
      });

      res.json(analytics);
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/analytics/summary:', err);
      res.status(500).json({ error: 'Gagal menyusun analitik terpadu WBWHI' });
    }
  }
);

// ============================================================================
// PHASE 8 — OPERATIONAL SHIFT DECISION BRIEFING ENDPOINT
// ============================================================================

/**
 * GET /api/wbwhi/briefing/shift
 * Synthesizes actual METAR WIII, 12h TAF/BMKG forecast outlook, Phase 6 EWS triggers,
 * runway crosswinds, and evidence-based Zona 1-6 patrol priorities for shift briefing.
 */
wbwhiRouter.get(
  '/briefing/shift',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const dutyLabel = typeof req.query.dutyLabel === 'string' ? req.query.dutyLabel.trim().slice(0, 140) : undefined;
      const weatherSummary = getWbwhiWeatherSummary();
      const observations = wbwhiWeatherStore.queryObservations({ days: 7, limit: 1500 });
      const forecasts = wbwhiWeatherStore.queryForecasts({ activeOnly: false });
      const events = wbwhiWildlifeStore.queryEvents({ days: 7, limit: 1500 });

      const briefing = computeWbwhiOperationalBriefing({
        weatherSummary,
        observations,
        forecasts,
        events,
        dutyLabel
      });

      res.json(briefing);
    } catch (err: any) {
      console.error('Error in GET /api/wbwhi/briefing/shift:', err);
      res.status(500).json({ error: 'Gagal menyusun briefing operasional shift WBWHI' });
    }
  }
);




