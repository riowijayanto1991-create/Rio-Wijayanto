import assert from 'node:assert/strict';
import {
  classifyEventWeatherRegime,
  computeWbwhiAnalyticsSummary
} from '../src/utils/wbwhiAnalyticsEngine';
import {
  WeatherObservationRecord,
  WildlifeEventRecord
} from '../src/types/wbwhi';

function makeObs(overrides: Partial<WeatherObservationRecord>): WeatherObservationRecord {
  const ts = overrides.observationTimestampUtc || '2026-12-01T06:00:00.000Z';
  return {
    id: `OBS_${ts}_${overrides.source || 'METAR_WIII'}`,
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: 'METAR_WIII',
    sourceName: 'AviationWeather.gov / ICAO Official METAR (WIII)',
    dataType: 'ACTUAL_OBSERVATION',
    observationTimestampUtc: ts,
    observationTimestampWib: '01 Des 2026 13:00 WIB',
    retrievedAtUtc: ts,
    createdAt: ts,
    updatedAt: ts,
    temperatureC: 30,
    relativeHumidityPct: 75,
    windSpeedKt: 8,
    windDirectionDeg: 70,
    windDirectionCardinal: 'ENE',
    windGustKt: null,
    rainfallMm: 0,
    visibilityM: 9000,
    cloudCoverageOktas: 4,
    cloudCoveragePct: 50,
    cloudCeilingFt: 2500,
    atmosphericPressureHpa: 1011,
    dewPointC: 24,
    weatherPhenomena: 'SCT025',
    weatherDescription: 'Berawan Sebagian',
    thunderstorm: false,
    rawReport: 'METAR WIII ...',
    flightCategory: 'VFR',
    dataQualityStatus: 'VALID',
    ...overrides
  };
}

function makeEvent(overrides: Partial<WildlifeEventRecord>): WildlifeEventRecord {
  const ts = overrides.eventTimestampUtc || '2026-12-01T06:15:00.000Z';
  return {
    id: `EV_${Math.random().toString(36).slice(2, 8)}`,
    sourceReportType: 'WOR',
    reportId: 'RPT-1',
    reportNumber: 'WOR/2026/12/001',
    eventTimestampUtc: ts,
    eventTimestampWib: '2026-12-01 13:15 WIB',
    dateKeyWib: '2026-12-01',
    hourWib: 13,
    timeBucket: 'SIANG',
    speciesRaw: 'Burung Kuntul',
    speciesCanonical: 'Burung Kuntul',
    speciesLatin: 'Egretta sp.',
    speciesCategory: 'WATERBIRD',
    whmpRiskTier: 'TINGGI',
    count: 5,
    zoneId: 1,
    zoneName: 'Zona 1 (Runway Selatan 07R/25L)',
    subAreaName: 'Airside Strip',
    runwayOrGrid: 'RWY 07R/25L',
    latitude: -6.135,
    longitude: 106.655,
    behaviorOrPhase: 'Foraging',
    condition: 'Terpantau',
    hasDamage: false,
    flightNumber: null,
    airline: null,
    aircraftType: null,
    reportedWeatherText: 'Berawan',
    reportedTempC: 30,
    isDraft: false,
    weatherMatchStatus: 'MATCHED_ACTUAL',
    matchedWeather: {
      observationId: 'OBS_1',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T06:00:00.000Z',
      observationTimestampWib: '01 Des 2026 13:00 WIB',
      deltaMinutes: 15,
      temperatureC: 30,
      relativeHumidityPct: 75,
      windSpeedKt: 8,
      windDirectionDeg: 70,
      windDirectionCardinal: 'ENE',
      windGustKt: null,
      rainfallMm: 0,
      visibilityM: 9000,
      cloudCoverageOktas: 4,
      cloudCeilingFt: 2500,
      atmosphericPressureHpa: 1011,
      thunderstorm: false,
      weatherDescription: 'Berawan Sebagian'
    },
    ...overrides
  };
}

// Test 1: Empty dataset produces zero fabricated metrics
const emptyAnalytics = computeWbwhiAnalyticsSummary({
  observations: [],
  events: [],
  nowMs: Date.parse('2026-12-02T06:00:00.000Z')
});

assert.equal(emptyAnalytics.kpis.totalEvents, 0);
assert.equal(emptyAnalytics.kpis.avgTempC, null);
assert.equal(emptyAnalytics.kpis.avgWindKt, null);
assert.equal(emptyAnalytics.kpis.minVisibilityM, null);
assert.equal(emptyAnalytics.kpis.cumulativeRainfallMm, 0);
assert.equal(emptyAnalytics.dataQuality.mappedGeoCount, 0);
assert.equal(emptyAnalytics.dataQuality.unmappedGeoCount, 0);
assert.equal(emptyAnalytics.runwayExposure.length, 3);
assert.equal(emptyAnalytics.runwayExposure[0].currentCrosswindKt, null);

// Test 2: Deduplicated hourly rainfall across overlapping METAR & Open-Meteo records
const obsList: WeatherObservationRecord[] = [
  makeObs({
    id: 'M1',
    source: 'METAR_WIII',
    observationTimestampUtc: '2026-12-01T06:00:00.000Z',
    rainfallMm: 3.5,
    temperatureC: 29,
    windDirectionDeg: 140,
    windSpeedKt: 12
  }),
  makeObs({
    id: 'M2',
    source: 'METAR_WIII',
    observationTimestampUtc: '2026-12-01T06:30:00.000Z',
    rainfallMm: 3.5, // Same UTC hour 06 -> must NOT double-count!
    temperatureC: 28,
    windDirectionDeg: 140,
    windSpeedKt: 14
  }),
  makeObs({
    id: 'OM1',
    source: 'OPEN_METEO',
    dataType: 'MODEL_OBSERVATION',
    observationTimestampUtc: '2026-12-01T06:15:00.000Z',
    rainfallMm: 4.0, // Same UTC hour; METAR 3.5 takes precedence!
    temperatureC: 28.5
  }),
  makeObs({
    id: 'M3',
    source: 'METAR_WIII',
    observationTimestampUtc: '2026-12-01T07:00:00.000Z',
    rainfallMm: 1.5, // Different UTC hour -> adds 1.5 mm
    temperatureC: 27,
    thunderstorm: true,
    visibilityM: 3200
  })
];

// Test 3: Mixed GPS & missing GPS events, regime classification, and runway/zone breakdown
const eventsList: WildlifeEventRecord[] = [
  makeEvent({
    id: 'E1',
    sourceReportType: 'WSR',
    reportNumber: 'WSR/2026/12/001',
    zoneId: 1,
    runwayOrGrid: '07R/25L',
    count: 2,
    latitude: -6.135,
    longitude: 106.655,
    hasDamage: true,
    matchedWeather: {
      observationId: 'M3',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T07:00:00.000Z',
      observationTimestampWib: '01 Des 2026 14:00 WIB',
      deltaMinutes: 10,
      temperatureC: 27,
      relativeHumidityPct: 90,
      windSpeedKt: 15,
      windDirectionDeg: 140,
      windDirectionCardinal: 'SE',
      windGustKt: 22,
      rainfallMm: 1.5,
      visibilityM: 3200,
      cloudCoverageOktas: 7,
      cloudCeilingFt: 1200,
      atmosphericPressureHpa: 1009,
      thunderstorm: true,
      weatherDescription: 'Hujan Badai Petir'
    }
  }),
  makeEvent({
    id: 'E2',
    sourceReportType: 'WOR',
    reportNumber: 'WOR/2026/12/002',
    zoneId: 2,
    zoneName: 'Zona 2 (Runway Tengah 07L/25R)',
    runwayOrGrid: '07L/25R',
    count: 14,
    latitude: null, // Missing GPS -> must NOT be plotted, must increment unmappedGeoCount!
    longitude: null,
    matchedWeather: {
      observationId: 'M1',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T06:00:00.000Z',
      observationTimestampWib: '01 Des 2026 13:00 WIB',
      deltaMinutes: 5,
      temperatureC: 29,
      relativeHumidityPct: 82,
      windSpeedKt: 8,
      windDirectionDeg: 70,
      windDirectionCardinal: 'ENE',
      windGustKt: null,
      rainfallMm: 2.0,
      visibilityM: 7000,
      cloudCoverageOktas: 5,
      cloudCeilingFt: 2200,
      atmosphericPressureHpa: 1010,
      thunderstorm: false,
      weatherDescription: 'Hujan Ringan'
    }
  }),
  makeEvent({
    id: 'E3',
    sourceReportType: 'WHR',
    reportNumber: 'WHR/2026/12/003',
    zoneId: 3,
    zoneName: 'Zona 3 (Runway Utara 06/24)',
    runwayOrGrid: '06/24',
    count: 6,
    latitude: -6.109,
    longitude: 106.662,
    timeBucket: 'SUBUH',
    hourWib: 5,
    weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
    matchedWeather: null
  }),
  makeEvent({
    id: 'E_DRAFT',
    isDraft: true, // Drafts must be excluded!
    count: 99,
    latitude: -6.12,
    longitude: 106.65
  })
];

assert.equal(classifyEventWeatherRegime(eventsList[0]), 'THUNDERSTORM');
assert.equal(classifyEventWeatherRegime(eventsList[1]), 'RAIN');
assert.equal(classifyEventWeatherRegime(eventsList[2]), 'UNMATCHED');

const summary = computeWbwhiAnalyticsSummary({
  observations: obsList,
  events: eventsList,
  days: 30,
  nowMs: Date.parse('2026-12-02T06:00:00.000Z')
});

// Cumulative rainfall: hour 06 METAR (3.5) + hour 07 METAR (1.5) = 5.0 mm
assert.equal(summary.kpis.cumulativeRainfallMm, 5.0);
assert.equal(summary.kpis.totalEvents, 3);
assert.equal(summary.kpis.totalIndividuals, 22);
assert.equal(summary.kpis.totalStrikes, 1);
assert.equal(summary.kpis.thunderstormObsCount, 1);
assert.equal(summary.kpis.minVisibilityM, 3200);

// Geo mapping transparency
assert.equal(summary.dataQuality.mappedGeoCount, 2);
assert.equal(summary.dataQuality.unmappedGeoCount, 1);
assert.equal(summary.geoPoints.length, 2);
assert.equal(summary.dataQuality.actualMetarCount, 3);
assert.equal(summary.dataQuality.modelOpenMeteoCount, 1);

// Runway wind vector & exposure check
assert.ok(summary.activeWindVector.windSpeedKt !== null);
const rwySouth = summary.runwayExposure.find((r) => r.runwayId === '07R/25L')!;
assert.equal(rwySouth.strikesOnRunway, 1);
assert.equal(rwySouth.wildlifeEventsNearRunway, 1);
assert.equal(rwySouth.historicalHighWindEvents, 1);
assert.ok(rwySouth.currentCrosswindKt !== null && rwySouth.currentCrosswindKt > 0);

// Zone filter test
const zone2Only = computeWbwhiAnalyticsSummary({
  observations: obsList,
  events: eventsList,
  zoneId: 2,
  nowMs: Date.parse('2026-12-02T06:00:00.000Z')
});
assert.equal(zone2Only.kpis.totalEvents, 1);
assert.equal(zone2Only.kpis.totalIndividuals, 14);
assert.equal(zone2Only.dataQuality.mappedGeoCount, 0);
assert.equal(zone2Only.dataQuality.unmappedGeoCount, 1);

// Source type filter test
const strikeOnly = computeWbwhiAnalyticsSummary({
  observations: obsList,
  events: eventsList,
  sourceType: 'WSR',
  nowMs: Date.parse('2026-12-02T06:00:00.000Z')
});
assert.equal(strikeOnly.kpis.totalEvents, 1);
assert.equal(strikeOnly.kpis.totalStrikes, 1);
assert.equal(strikeOnly.geoPoints[0].weatherRegime, 'THUNDERSTORM');

console.log('✓ wbwhiAnalyticsPhase7 tests passed');
