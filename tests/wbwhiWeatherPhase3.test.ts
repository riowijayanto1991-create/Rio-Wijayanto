/**
 * Unit tests for Phase 3 — Weather Monitoring Dashboard Utilities
 * Tests:
 * 1. 16-sector compass mapping & Wind Rose binning (including VRB & Calm)
 * 2. CGK runway headwind / tailwind & crosswind decomposition
 * 3. Historical time range filtering (24h, 7d, 30d, custom) & summary statistics
 */

import { WeatherObservationRecord } from '../src/types/wbwhi';
import {
  computeHistorySummaryStats,
  computeRunwayWindComponents,
  computeWindRoseData,
  degreesToSector16,
  filterObservationsByRange
} from '../src/utils/wbwhiChartUtils';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

function makeObs(overrides: Partial<WeatherObservationRecord>): WeatherObservationRecord {
  return {
    id: overrides.id || `OBS_${Math.random()}`,
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: overrides.source || 'METAR_WIII',
    sourceName: 'METAR WIII',
    dataType: 'ACTUAL_OBSERVATION',
    observationTimestampUtc: overrides.observationTimestampUtc || '2026-12-02T10:00:00.000Z',
    observationTimestampWib: '02 Des 2026 17:00 WIB',
    retrievedAtUtc: '2026-12-02T10:05:00.000Z',
    createdAt: '2026-12-02T10:05:00.000Z',
    updatedAt: '2026-12-02T10:05:00.000Z',
    temperatureC: 30,
    relativeHumidityPct: 75,
    windSpeedKt: 8,
    windDirectionDeg: 70,
    windDirectionCardinal: 'ENE',
    windGustKt: null,
    rainfallMm: 0,
    visibilityM: 9000,
    cloudCoverageOktas: 3,
    cloudCoveragePct: 38,
    cloudCeilingFt: null,
    atmosphericPressureHpa: 1010,
    dewPointC: 24,
    weatherPhenomena: null,
    weatherDescription: 'Cerah Berawan',
    thunderstorm: false,
    dataQualityStatus: 'VALID',
    ...overrides
  };
}

console.log('\n--- 1. Testing 16-Sector Wind Rose Aggregation ---');
assert(degreesToSector16(0) === 'N', '0° maps to N');
assert(degreesToSector16(359) === 'N', '359° maps to N');
assert(degreesToSector16(68) === 'ENE', '68° maps to ENE');

const windObs: WeatherObservationRecord[] = [
  makeObs({ id: 'w1', windDirectionDeg: 70, windDirectionCardinal: 'ENE', windSpeedKt: 4 }),   // b0_5
  makeObs({ id: 'w2', windDirectionDeg: 68, windDirectionCardinal: 'ENE', windSpeedKt: 9 }),   // b6_10
  makeObs({ id: 'w3', windDirectionDeg: 72, windDirectionCardinal: 'ENE', windSpeedKt: 13 }),  // b11_15
  makeObs({ id: 'w4', windDirectionDeg: 250, windDirectionCardinal: 'WSW', windSpeedKt: 18 }), // bOver15
  makeObs({ id: 'w5', windDirectionDeg: null, windDirectionCardinal: 'VRB', windSpeedKt: 2 }), // VRB
  makeObs({ id: 'w6', windDirectionDeg: 0, windDirectionCardinal: 'N', windSpeedKt: 0 })       // Calm
];

const rose = computeWindRoseData(windObs);
assert(rose.totalRecords === 6, 'Wind rose counts all 6 records');
assert(rose.totalDirectionalSamples === 4, 'Wind rose counts 4 directional non-calm samples');
assert(rose.vrbCount === 1, 'Wind rose tracks 1 VRB observation');
assert(rose.calmCount === 1, 'Wind rose tracks 1 Calm observation');
assert(rose.dominantSector === 'ENE', 'ENE is dominant sector (3 of 4 directional)');
assert(rose.dominantPct === 75, 'Dominant percentage equals 75%');

const eneBin = rose.sectors.find((s) => s.sector === 'ENE')!;
assert(
  eneBin.b0_5 === 1 && eneBin.b6_10 === 1 && eneBin.b11_15 === 1 && eneBin.bOver15 === 0,
  'ENE speed bins match exact counts'
);

console.log('\n--- 2. Testing CGK Runway Crosswind & Headwind Components ---');
const headwindRwy07 = computeRunwayWindComponents(68.3, 10);
const r07r = headwindRwy07.find((r) => r.runwayId === '07R')!;
const r25l = headwindRwy07.find((r) => r.runwayId === '25L')!;
assert(r07r.headwindKt === 10 && r07r.crosswindKt === 0, 'Direct 068.3° wind gives pure +10 kt headwind on RWY 07R');
assert(r25l.headwindKt === -10 && r25l.crosswindKt === 0, 'Direct 068.3° wind gives -10 kt tailwind on RWY 25L');

const crosswind90 = computeRunwayWindComponents(158.3, 12);
const r07lCross = crosswind90.find((r) => r.runwayId === '07L')!;
assert(Math.abs(r07lCross.crosswindKt - 12) <= 0.1 && r07lCross.crosswindFrom === 'Kanan', '90° right wind produces 12 kt crosswind from right');

console.log('\n--- 3. Testing History Range Filter & Summary Stats ---');
const refNow = new Date('2026-12-02T12:00:00.000Z').getTime();
const timedObs: WeatherObservationRecord[] = [
  makeObs({ id: 't1', observationTimestampUtc: '2026-12-02T10:00:00.000Z', temperatureC: 31, rainfallMm: 2.5, visibilityM: 8000 }),
  makeObs({ id: 't2', observationTimestampUtc: '2026-11-30T10:00:00.000Z', temperatureC: 27, rainfallMm: 5.0, visibilityM: 3500, thunderstorm: true }),
  makeObs({ id: 't3', observationTimestampUtc: '2026-11-10T10:00:00.000Z', temperatureC: 25, rainfallMm: 1.0, visibilityM: 6000 }),
  makeObs({ id: 't4', observationTimestampUtc: '2026-10-01T10:00:00.000Z', temperatureC: 24, rainfallMm: 0.0, visibilityM: 9000 })
];

assert(filterObservationsByRange(timedObs, '24h', undefined, undefined, refNow).length === 1, '24h filter returns 1 sample');
assert(filterObservationsByRange(timedObs, '7d', undefined, undefined, refNow).length === 2, '7d filter returns 2 samples');
assert(filterObservationsByRange(timedObs, '30d', undefined, undefined, refNow).length === 3, '30d filter returns 3 samples');

const stats = computeHistorySummaryStats(timedObs.slice(0, 3));
assert(stats.tempMin === 25 && stats.tempMax === 31, 'Summary computes exact min/max temperature');
assert(stats.rainfallTotalMm === 8.5, 'Summary accumulates rainfall accurately');
assert(stats.visibilityMinM === 3500, 'Summary finds minimum visibility');
assert(stats.thunderstormCount === 1, 'Summary counts thunderstorm occurrences');

console.log('\n✅ Phase 3 Weather Dashboard utility tests passed!\n');
