/**
 * Unit tests for Phase 5 — Correlation Engine & Strike Analysis
 * Tests:
 * 1. Exact Pearson r & Spearman rho correlation math (positive, negative, ties, zero-variance & n < 5 guards)
 * 2. Full Correlation Analysis over weather-matched wildlife events (regime breakdowns, species sensitivity, Zone 1-6 patterns)
 * 3. WSR Wildlife Strike meteorological forensics & flight phase breakdown
 */

import { WeatherObservationRecord, WildlifeEventRecord } from '../src/types/wbwhi';
import {
  computePearsonCorrelation,
  computeSpearmanCorrelation,
  computeWbwhiCorrelationAnalysis
} from '../src/utils/wbwhiCorrelationEngine';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

console.log('\n--- 1. Testing Pearson r & Spearman rho Statistical Engine ---');
const posPearson = computePearsonCorrelation([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]);
assert(posPearson.r === 1 && posPearson.n === 5, 'Perfect linear positive series produces r = 1.000 (n=5)');

const negPearson = computePearsonCorrelation([1, 2, 3, 4, 5], [50, 40, 30, 20, 10]);
assert(negPearson.r === -1 && negPearson.n === 5, 'Perfect linear negative series produces r = -1.000 (n=5)');

const smallSample = computePearsonCorrelation([1, 2, 3, 4], [10, 20, 30, 40]);
assert(smallSample.r === null && smallSample.n === 4, 'Sample size n < 5 honestly returns r = null (never fabricated)');

const zeroVar = computePearsonCorrelation([28, 28, 28, 28, 28], [5, 10, 15, 20, 25]);
assert(zeroVar.r === null, 'Zero variance series safely returns r = null without NaN');

const spearmanTies = computeSpearmanCorrelation([10, 20, 20, 40, 50], [1, 3, 2, 4, 5]);
assert(
  spearmanTies.rho !== null && spearmanTies.rho > 0.9 && spearmanTies.n === 5,
  'Spearman rank correlation handles ties cleanly and returns expected positive monotonic rho'
);

console.log('\n--- 2. Testing Integrated Correlation, Regime & Strike Analysis ---');
function makeEvent(overrides: Partial<WildlifeEventRecord>): WildlifeEventRecord {
  const ts = overrides.eventTimestampUtc || '2026-12-01T01:00:00.000Z';
  return {
    id: overrides.id || `ev-${Math.random()}`,
    sourceReportType: overrides.sourceReportType || 'WOR',
    reportId: 'r-1',
    reportNumber: overrides.reportNumber || 'WOR-001',
    eventTimestampUtc: ts,
    eventTimestampWib: '2026-12-01 08:00 WIB',
    dateKeyWib: '2026-12-01',
    hourWib: 8,
    timeBucket: 'PAGI',
    speciesRaw: 'Kuntul Kerbau',
    speciesCanonical: overrides.speciesCanonical || 'Kuntul Kerbau',
    speciesLatin: 'Bubulcus coromandus',
    speciesCategory: overrides.speciesCategory || 'WATERBIRD',
    whmpRiskTier: 'Moderate to High',
    count: overrides.count ?? 10,
    zoneId: overrides.zoneId !== undefined ? overrides.zoneId : 1,
    zoneName: 'Zona 1',
    subAreaName: 'RWY 07R',
    runwayOrGrid: '07R/25L',
    latitude: null,
    longitude: null,
    behaviorOrPhase: overrides.behaviorOrPhase || 'mencari makan',
    condition: 'Hidup',
    hasDamage: overrides.hasDamage !== undefined ? overrides.hasDamage : null,
    flightNumber: overrides.flightNumber || null,
    airline: overrides.airline || null,
    aircraftType: overrides.aircraftType || null,
    reportedWeatherText: null,
    reportedTempC: null,
    isDraft: false,
    weatherMatchStatus: overrides.weatherMatchStatus || 'MATCHED_ACTUAL',
    matchedWeather:
      overrides.matchedWeather !== undefined
        ? overrides.matchedWeather
        : {
            observationId: 'OBS-1',
            source: 'METAR_WIII',
            dataType: 'ACTUAL_OBSERVATION',
            observationTimestampUtc: ts,
            observationTimestampWib: '2026-12-01 08:00 WIB',
            deltaMinutes: 0,
            temperatureC: 29,
            relativeHumidityPct: 80,
            windSpeedKt: 8,
            windDirectionDeg: 70,
            windDirectionCardinal: 'ENE',
            windGustKt: null,
            rainfallMm: 0,
            visibilityM: 9000,
            cloudCoverageOktas: 3,
            cloudCeilingFt: null,
            atmosphericPressureHpa: 1010,
            thunderstorm: false,
            weatherDescription: 'Berawan'
          },
    ...overrides
  };
}

const dataset: WildlifeEventRecord[] = [
  makeEvent({
    id: 'e1',
    eventTimestampUtc: '2026-12-01T00:00:00.000Z',
    count: 5,
    zoneId: 1,
    matchedWeather: {
      observationId: 'o1',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T00:00:00.000Z',
      observationTimestampWib: '2026-12-01 07:00 WIB',
      deltaMinutes: 0,
      temperatureC: 26,
      relativeHumidityPct: 88,
      windSpeedKt: 4,
      windDirectionDeg: 70,
      windDirectionCardinal: 'ENE',
      windGustKt: null,
      rainfallMm: 0,
      visibilityM: 9000,
      cloudCoverageOktas: 2,
      cloudCeilingFt: null,
      atmosphericPressureHpa: 1011,
      thunderstorm: false,
      weatherDescription: 'Cerah'
    }
  }),
  makeEvent({
    id: 'e2',
    eventTimestampUtc: '2026-12-01T02:00:00.000Z',
    count: 15,
    zoneId: 1,
    matchedWeather: {
      observationId: 'o2',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T02:00:00.000Z',
      observationTimestampWib: '2026-12-01 09:00 WIB',
      deltaMinutes: 0,
      temperatureC: 28,
      relativeHumidityPct: 82,
      windSpeedKt: 7,
      windDirectionDeg: 70,
      windDirectionCardinal: 'ENE',
      windGustKt: null,
      rainfallMm: 1.5,
      visibilityM: 6500,
      cloudCoverageOktas: 4,
      cloudCeilingFt: null,
      atmosphericPressureHpa: 1010,
      thunderstorm: false,
      weatherDescription: 'Hujan Ringan'
    }
  }),
  makeEvent({
    id: 'e3',
    eventTimestampUtc: '2026-12-01T04:00:00.000Z',
    count: 30,
    zoneId: 2,
    speciesCategory: 'FLOCKING_SONGBIRD',
    speciesCanonical: 'Layang-layang Batu',
    matchedWeather: {
      observationId: 'o3',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T04:00:00.000Z',
      observationTimestampWib: '2026-12-01 11:00 WIB',
      deltaMinutes: 0,
      temperatureC: 30,
      relativeHumidityPct: 76,
      windSpeedKt: 10,
      windDirectionDeg: 80,
      windDirectionCardinal: 'E',
      windGustKt: null,
      rainfallMm: 3.5,
      visibilityM: 4500,
      cloudCoverageOktas: 6,
      cloudCeilingFt: 1800,
      atmosphericPressureHpa: 1009,
      thunderstorm: false,
      weatherDescription: 'Hujan Sedang'
    }
  }),
  makeEvent({
    id: 'e4',
    eventTimestampUtc: '2026-12-01T06:00:00.000Z',
    count: 45,
    zoneId: 3,
    matchedWeather: {
      observationId: 'o4',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T06:00:00.000Z',
      observationTimestampWib: '2026-12-01 13:00 WIB',
      deltaMinutes: 0,
      temperatureC: 32,
      relativeHumidityPct: 70,
      windSpeedKt: 14,
      windDirectionDeg: 250,
      windDirectionCardinal: 'WSW',
      windGustKt: 20,
      rainfallMm: 5.0,
      visibilityM: 3200,
      cloudCoverageOktas: 7,
      cloudCeilingFt: 1200,
      atmosphericPressureHpa: 1007,
      thunderstorm: true,
      weatherDescription: 'Badai Petir'
    }
  }),
  makeEvent({
    id: 'e5-wsr',
    sourceReportType: 'WSR',
    reportNumber: 'WSR-2026-001',
    eventTimestampUtc: '2026-12-01T08:00:00.000Z',
    count: 60,
    zoneId: 3,
    speciesCategory: 'RAPTOR',
    speciesCanonical: 'Elang Bondol',
    behaviorOrPhase: 'Take-off roll',
    hasDamage: true,
    airline: 'Garuda Indonesia',
    flightNumber: 'GA102',
    aircraftType: 'B737-800',
    matchedWeather: {
      observationId: 'o5',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: '2026-12-01T08:00:00.000Z',
      observationTimestampWib: '2026-12-01 15:00 WIB',
      deltaMinutes: 0,
      temperatureC: 34,
      relativeHumidityPct: 65,
      windSpeedKt: 16,
      windDirectionDeg: 240,
      windDirectionCardinal: 'WSW',
      windGustKt: 22,
      rainfallMm: 7.0,
      visibilityM: 2500,
      cloudCoverageOktas: 8,
      cloudCeilingFt: 900,
      atmosphericPressureHpa: 1006,
      thunderstorm: true,
      weatherDescription: 'TSRA'
    }
  })
];

const obsList: WeatherObservationRecord[] = dataset.map((d) => ({
  id: d.matchedWeather!.observationId,
  airportIcao: 'WIII',
  airportIata: 'CGK',
  source: 'METAR_WIII',
  sourceName: 'METAR WIII',
  dataType: 'ACTUAL_OBSERVATION',
  observationTimestampUtc: d.eventTimestampUtc,
  observationTimestampWib: d.matchedWeather!.observationTimestampWib,
  retrievedAtUtc: d.eventTimestampUtc,
  createdAt: d.eventTimestampUtc,
  updatedAt: d.eventTimestampUtc,
  temperatureC: d.matchedWeather!.temperatureC,
  relativeHumidityPct: d.matchedWeather!.relativeHumidityPct,
  windSpeedKt: d.matchedWeather!.windSpeedKt,
  windDirectionDeg: d.matchedWeather!.windDirectionDeg,
  windDirectionCardinal: d.matchedWeather!.windDirectionCardinal,
  windGustKt: d.matchedWeather!.windGustKt,
  rainfallMm: d.matchedWeather!.rainfallMm,
  visibilityM: d.matchedWeather!.visibilityM,
  cloudCoverageOktas: d.matchedWeather!.cloudCoverageOktas,
  cloudCoveragePct: d.matchedWeather!.cloudCoverageOktas ? (d.matchedWeather!.cloudCoverageOktas / 8) * 100 : null,
  cloudCeilingFt: d.matchedWeather!.cloudCeilingFt,
  atmosphericPressureHpa: d.matchedWeather!.atmosphericPressureHpa,
  dewPointC: 24,
  weatherPhenomena: null,
  weatherDescription: d.matchedWeather!.weatherDescription,
  thunderstorm: d.matchedWeather!.thunderstorm,
  dataQualityStatus: 'VALID'
}));

const analysis = computeWbwhiCorrelationAnalysis({
  events: dataset,
  observations: obsList
});

assert(analysis.datasetStats.totalEventsEvaluated === 5, 'Evaluates all 5 events');
assert(analysis.datasetStats.weatherMatchedEvents === 5, 'All 5 events matched weather');

const tempCorr = analysis.parameterCorrelations.find((c) => c.parameter === 'temperatureC')!;
assert(
  tempCorr.eventPearsonR !== null && tempCorr.eventPearsonR > 0.95 && tempCorr.direction === 'POSITIF',
  `Strong positive temperature correlation computed cleanly (r=${tempCorr.eventPearsonR})`
);

const visCorr = analysis.parameterCorrelations.find((c) => c.parameter === 'visibilityM')!;
assert(
  visCorr.eventPearsonR !== null && visCorr.eventPearsonR < -0.9 && visCorr.direction === 'NEGATIF',
  `Strong negative visibility correlation computed cleanly (r=${visCorr.eventPearsonR})`
);

const heavyRainBin = analysis.regimeBreakdowns.find((b) => b.binId === 'RAIN_HEAVY')!;
assert(heavyRainBin.eventsCount === 3 && heavyRainBin.strikeCount === 1, 'Heavy rain regime bin counts 3 events including 1 strike');

assert(analysis.speciesSensitivity.length === 3, 'Species sensitivity groups 3 taxonomic categories present');

const sa = analysis.strikeAnalysis;
assert(
  sa.totalStrikes === 1 &&
    sa.matchedStrikes === 1 &&
    sa.damageStrikes === 1 &&
    sa.strikesInRain === 1 &&
    sa.strikesLowVisibility === 1 &&
    sa.strikesThunderstorm === 1 &&
    sa.strikesWindOver10Kt === 1,
  'WSR strike meteorology breakdown accurately captures rain, low visibility, thunderstorm, wind > 10kt, and damage'
);
assert(sa.byFlightPhase[0].phase === 'Take-off roll' && sa.byFlightPhase[0].strikes === 1, 'Strike flight phase table tracks Take-off roll');

console.log('\n✅ Phase 5 Correlation Engine & Strike Analysis tests passed!\n');
