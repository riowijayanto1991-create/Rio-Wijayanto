/**
 * Type definitions for Weather-Based Wildlife Hazard Intelligence (WBWHI)
 * Soekarno-Hatta International Airport (CGK / WIII)
 */

export type WeatherSourceId =
  | 'METAR_WIII'
  | 'TAF_WIII'
  | 'BMKG_FORECAST'
  | 'OPEN_METEO';

export type WeatherDataType =
  | 'ACTUAL_OBSERVATION'
  | 'MODEL_OBSERVATION';

export type WeatherForecastHorizon =
  | 'TAF_PERIOD'
  | 'BMKG_3H'
  | 'HOURLY'
  | 'DAILY_7D';

export type WeatherDataQualityStatus =
  | 'VALID'
  | 'PARTIAL'
  | 'STALE'
  | 'ERROR';

export type ApiConnectionStatus =
  | 'CONNECTED'
  | 'DEGRADED'
  | 'DISCONNECTED';

export interface WeatherObservationRecord {
  id: string;
  airportIcao: 'WIII';
  airportIata: 'CGK';
  source: WeatherSourceId;
  sourceName: string;
  dataType: WeatherDataType;
  observationTimestampUtc: string;
  observationTimestampWib: string;
  retrievedAtUtc: string;
  createdAt: string;
  updatedAt: string;

  // Part 4 Required Parameters
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKt: number | null;
  windDirectionDeg: number | null;
  windDirectionCardinal: string; // e.g., 'ENE', 'VRB', or '--'
  windGustKt: number | null;
  rainfallMm: number | null;
  visibilityM: number | null;
  cloudCoverageOktas: number | null; // 0..8 oktas
  cloudCoveragePct: number | null;   // 0..100 %
  cloudCeilingFt: number | null;     // feet AGL
  atmosphericPressureHpa: number | null;
  dewPointC: number | null;
  weatherPhenomena: string | null;   // METAR wxString or BMKG/WMO code
  weatherDescription: string;
  thunderstorm: boolean;

  // Aviation specifics & Metadata
  rawReport?: string | null;
  flightCategory?: string | null;
  dataQualityStatus: WeatherDataQualityStatus;
  validationNotes?: string[];
}

export interface WeatherForecastRecord {
  id: string;
  airportIcao: 'WIII';
  airportIata: 'CGK';
  source: WeatherSourceId;
  sourceName: string;
  attribution: string;
  forecastHorizon: WeatherForecastHorizon;
  issuedAtUtc: string;
  validFromUtc: string;
  validToUtc: string;
  validFromWib: string;
  retrievedAtUtc: string;
  createdAt: string;
  updatedAt: string;

  temperatureC: number | null;
  tempMinC?: number | null;
  tempMaxC?: number | null;
  relativeHumidityPct: number | null;
  windSpeedKt: number | null;
  windDirectionDeg: number | null;
  windDirectionCardinal: string;
  windGustKt: number | null;
  rainfallMm: number | null;
  precipitationProbabilityPct: number | null;
  visibilityM: number | null;
  cloudCoverageOktas: number | null;
  cloudCoveragePct: number | null;
  cloudCeilingFt: number | null;
  atmosphericPressureHpa: number | null;
  weatherPhenomena: string | null;
  weatherDescription: string;
  thunderstorm: boolean;
  changeIndicator?: string | null; // FM, BECMG, TEMPO, PROB30, etc.
  rawTaf?: string | null;
  dataQualityStatus: WeatherDataQualityStatus;
}

export interface WeatherDataSourceStatus {
  id: WeatherSourceId;
  name: string;
  category: 'AVIATION_ACTUAL' | 'AVIATION_FORECAST' | 'BMKG_PUBLIC' | 'MODEL_SUPPLEMENTARY';
  attributionRequired: boolean;
  attributionText: string;
  connectionStatus: ApiConnectionStatus;
  lastAttemptUtc: string | null;
  lastSuccessUtc: string | null;
  lastSourceTimestampUtc: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  recordsStored: number;
  refreshIntervalMinutes: number;
  note: string;
}

export interface WeatherIngestionLog {
  id: string;
  timestampUtc: string;
  timestampWib: string;
  source: WeatherSourceId | 'ALL';
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL';
  status: 'SUCCESS' | 'PARTIAL' | 'ERROR';
  insertedCount: number;
  dedupedCount: number;
  attempts: number;
  durationMs: number;
  message: string;
}

export interface WbwhiWeatherConfig {
  airportIcao: 'WIII';
  airportIata: 'CGK';
  airportName: string;
  latitude: number;
  longitude: number;
  timezone: 'Asia/Jakarta';
  refreshIntervalMinutes: number; // Recommended 10-15 min
  bmkgAdm4Code: string;           // Default '36.71.04.1003' (Kel. Benda, Kec. Benda, Tangerang)
  bmkgLocationLabel: string;
  staleThresholdMinutes: number;  // Default 45 min for aviation METAR cycles
  updatedAt: string;
  updatedBy: string;
}

export interface WbwhiWeatherSummaryResponse {
  config: WbwhiWeatherConfig;
  latestActualMetar: WeatherObservationRecord | null;
  latestModelObservation: WeatherObservationRecord | null;
  latestTaf: WeatherForecastRecord[];
  latestBmkgForecasts: WeatherForecastRecord[];
  sources: WeatherDataSourceStatus[];
  totalObservationsStored: number;
  totalForecastsStored: number;
  lastRefreshUtc: string | null;
  lastRefreshWib: string | null;
  isStale: boolean;
  staleReason: string | null;
}

// ============================================================================
// PHASE 4 — WILDLIFE DATABASE INTEGRATION TYPES
// ============================================================================

export type WildlifeSourceReportType = 'WOR' | 'WHR' | 'WSR';

export type WildlifeTimeOfDayBucket = 'SUBUH' | 'PAGI' | 'SIANG' | 'SORE' | 'MALAM';

export type WildlifeSpeciesCategory =
  | 'WATERBIRD'
  | 'RAPTOR'
  | 'FLOCKING_SONGBIRD'
  | 'SHOREBIRD'
  | 'MAMMAL'
  | 'REPTILE'
  | 'OTHER';

export type WeatherMatchStatus =
  | 'MATCHED_ACTUAL'
  | 'MATCHED_MODEL'
  | 'NO_MATCH_IN_WINDOW';

export interface MatchedWeatherSnapshot {
  observationId: string;
  source: WeatherSourceId;
  dataType: WeatherDataType;
  observationTimestampUtc: string;
  observationTimestampWib: string;
  deltaMinutes: number;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKt: number | null;
  windDirectionDeg: number | null;
  windDirectionCardinal: string;
  windGustKt: number | null;
  rainfallMm: number | null;
  visibilityM: number | null;
  cloudCoverageOktas: number | null;
  cloudCeilingFt: number | null;
  atmosphericPressureHpa: number | null;
  thunderstorm: boolean;
  weatherDescription: string;
  supplementalModelSource?: 'OPEN_METEO' | null;
  supplementalNotes?: string | null;
}

export interface WildlifeEventRecord {
  id: string;
  sourceReportType: WildlifeSourceReportType;
  reportId: string;
  reportNumber: string;
  eventTimestampUtc: string;
  eventTimestampWib: string;
  dateKeyWib: string;
  hourWib: number;
  timeBucket: WildlifeTimeOfDayBucket;
  speciesRaw: string;
  speciesCanonical: string;
  speciesLatin: string | null;
  speciesCategory: WildlifeSpeciesCategory;
  whmpRiskTier: string | null;
  count: number;
  zoneId: number | null;
  zoneName: string;
  subAreaName: string | null;
  runwayOrGrid: string | null;
  latitude: number | null;
  longitude: number | null;
  behaviorOrPhase: string | null;
  condition: string | null;
  hasDamage: boolean | null;
  flightNumber: string | null;
  airline: string | null;
  aircraftType: string | null;
  reportedWeatherText: string | null;
  reportedTempC: number | null;
  isDraft: boolean;
  weatherMatchStatus: WeatherMatchStatus;
  matchedWeather: MatchedWeatherSnapshot | null;
}

export interface WildlifeIntegrationSummary {
  totalEvents: number;
  totalIndividuals: number;
  uniqueSpeciesCount: number;
  byReportType: Record<WildlifeSourceReportType, { events: number; individuals: number }>;
  byZone: Array<{ zoneId: number | null; zoneLabel: string; events: number; individuals: number }>;
  byTimeBucket: Array<{ bucket: WildlifeTimeOfDayBucket; label: string; events: number; individuals: number }>;
  bySpecies: Array<{
    speciesCanonical: string;
    speciesCategory: WildlifeSpeciesCategory;
    whmpRiskTier: string | null;
    events: number;
    individuals: number;
  }>;
  matchedActualCount: number;
  matchedModelCount: number;
  unmatchedCount: number;
  lastSyncedAtUtc: string | null;
  lastSyncedAtWib: string | null;
  syncedBy: string | null;
}

// ============================================================================
// PHASE 5 — CORRELATION ENGINE & STRIKE ANALYSIS TYPES
// ============================================================================

export type CorrelationParameterKey =
  | 'temperatureC'
  | 'relativeHumidityPct'
  | 'windSpeedKt'
  | 'rainfallMm'
  | 'visibilityM'
  | 'cloudCoveragePct'
  | 'atmosphericPressureHpa';

export type CorrelationSufficiencyStatus = 'SUFFICIENT' | 'LOW_SAMPLE' | 'INSUFFICIENT';

export type CorrelationDirection = 'POSITIF' | 'NEGATIF' | 'NETRAL' | 'TIDAK_TERSEDIA';

export type CorrelationStrength = 'KUAT' | 'SEDANG' | 'LEMAH' | 'TIDAK_SIGNIFIKAN' | 'TIDAK_TERSEDIA';

export interface WeatherCorrelationMetric {
  parameter: CorrelationParameterKey;
  label: string;
  unit: string;
  sampleSize: number;
  hourlySlotSampleSize: number;
  eventPearsonR: number | null;
  eventSpearmanRho: number | null;
  hourlyPearsonR: number | null;
  hourlySpearmanRho: number | null;
  sufficiency: CorrelationSufficiencyStatus;
  direction: CorrelationDirection;
  strength: CorrelationStrength;
  meanAtEvents: number | null;
  minAtEvents: number | null;
  maxAtEvents: number | null;
  interpretation: string;
}

export interface WeatherRegimeBinStat {
  regimeGroup: 'RAINFALL' | 'WIND' | 'VISIBILITY' | 'HUMIDITY' | 'TEMPERATURE' | 'THUNDERSTORM';
  regimeLabel: string;
  binId: string;
  binLabel: string;
  eventsCount: number;
  individualsCount: number;
  strikeCount: number;
  avgIndividualsPerEvent: number | null;
  shareOfMatchedEventsPct: number;
}

export interface SpeciesWeatherSensitivityRow {
  speciesCategory: WildlifeSpeciesCategory;
  categoryLabel: string;
  eventsCount: number;
  matchedEventsCount: number;
  totalIndividuals: number;
  avgTempC: number | null;
  avgHumidityPct: number | null;
  avgWindSpeedKt: number | null;
  rainyEventsCount: number;
  rainyEventPct: number | null;
  peakTimeBucket: WildlifeTimeOfDayBucket | null;
  dominantZoneId: number | null;
}

export interface ZoneWeatherPatternRow {
  zoneId: number | null;
  zoneLabel: string;
  eventsCount: number;
  matchedEventsCount: number;
  totalIndividuals: number;
  strikeCount: number;
  avgTempC: number | null;
  avgWindSpeedKt: number | null;
  avgVisibilityM: number | null;
  rainyEventsCount: number;
  rainyEventPct: number | null;
  dominantSpecies: string | null;
}

export interface StrikeWeatherConditionSummary {
  totalStrikes: number;
  matchedStrikes: number;
  unmatchedStrikes: number;
  damageStrikes: number;
  strikesInRain: number;
  strikesLowVisibility: number;
  strikesThunderstorm: number;
  strikesWindOver10Kt: number;
  avgTempAtStrikeC: number | null;
  avgHumidityAtStrikePct: number | null;
  avgWindAtStrikeKt: number | null;
  avgVisibilityAtStrikeM: number | null;
  byFlightPhase: Array<{
    phase: string;
    strikes: number;
    damageCount: number;
    inRainCount: number;
    avgWindKt: number | null;
  }>;
  strikeEvents: WildlifeEventRecord[];
}

export interface WbwhiCorrelationAnalysisResponse {
  airportIcao: 'WIII';
  generatedAtUtc: string;
  generatedAtWib: string;
  filtersApplied: {
    sourceType: WildlifeSourceReportType | 'ALL';
    zoneId: number | null;
    speciesCategory: WildlifeSpeciesCategory | 'ALL';
    days: number | null;
  };
  datasetStats: {
    totalEventsEvaluated: number;
    weatherMatchedEvents: number;
    matchedActualCount: number;
    matchedModelCount: number;
    unmatchedEventsCount: number;
    totalIndividualsEvaluated: number;
    hourlyWeatherSlotsEvaluated: number;
  };
  parameterCorrelations: WeatherCorrelationMetric[];
  regimeBreakdowns: WeatherRegimeBinStat[];
  speciesSensitivity: SpeciesWeatherSensitivityRow[];
  zonePatterns: ZoneWeatherPatternRow[];
  strikeAnalysis: StrikeWeatherConditionSummary;
  keyFindings: string[];
}


