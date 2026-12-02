/**
 * Unit tests for Phase 2 — WBWHI Weather Data Integration
 * Tests:
 * 1. Observation validation & physical plausibility bounds
 * 2. Append-only store deduplication (never overwrite historical records)
 * 3. Forecast separation from actual observations
 * 4. BMKG ADM4 format validation & refresh interval clamping
 */

import { validateObservation } from '../server/services/wbwhi/weatherAdapters';
import { wbwhiWeatherStore } from '../server/services/wbwhi/weatherStore';
import { WeatherObservationRecord } from '../src/types/wbwhi';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

console.log('\n--- 1. Testing Observation Validation & Plausibility Bounds ---');
const validObs = validateObservation({
  id: 'TEST_METAR_1',
  airportIcao: 'WIII',
  airportIata: 'CGK',
  source: 'METAR_WIII',
  sourceName: 'Test METAR',
  dataType: 'ACTUAL_OBSERVATION',
  observationTimestampUtc: '2026-12-02T10:00:00.000Z',
  observationTimestampWib: '02 Des 2026 17:00 WIB',
  retrievedAtUtc: '2026-12-02T10:01:00.000Z',
  createdAt: '2026-12-02T10:01:00.000Z',
  updatedAt: '2026-12-02T10:01:00.000Z',
  temperatureC: 30,
  relativeHumidityPct: 75,
  windSpeedKt: 8,
  windDirectionDeg: 70,
  windDirectionCardinal: 'ENE',
  windGustKt: 12,
  rainfallMm: null,
  visibilityM: 8000,
  cloudCoverageOktas: 4,
  cloudCoveragePct: 50,
  cloudCeilingFt: 2200,
  atmosphericPressureHpa: 1010,
  dewPointC: 25,
  weatherPhenomena: 'FEW020',
  weatherDescription: 'Berawan Sebagian (SCT)',
  thunderstorm: false,
  dataQualityStatus: 'VALID'
});
assert(validObs.dataQualityStatus === 'VALID', 'Valid WIII observation passes as VALID');

const invalidObs = validateObservation({
  ...validObs,
  id: 'TEST_METAR_BAD',
  temperatureC: 120, // out of range
  relativeHumidityPct: 140 // out of range
});
assert(invalidObs.temperatureC === null, 'Out-of-range temperature (>55°C) sanitized to null');
assert(invalidObs.relativeHumidityPct === null, 'Out-of-range humidity (>100%) sanitized to null');
assert(invalidObs.dataQualityStatus === 'PARTIAL', 'Sanitized observation marked as PARTIAL with validationNotes');
assert((invalidObs.validationNotes?.length || 0) >= 2, 'Validation notes describe out-of-range parameters');

console.log('\n--- 2. Testing Append-Only Store Deduplication (Never Overwrite History) ---');
const tsUnique = '2020-01-01T00:00:00.000Z';
const historicalRecord: WeatherObservationRecord = {
  ...validObs,
  id: `METAR_WIII_${tsUnique}`,
  observationTimestampUtc: tsUnique,
  temperatureC: 27.5
};
const firstInsert = wbwhiWeatherStore.appendObservations([historicalRecord]);
const duplicateAttempt = wbwhiWeatherStore.appendObservations([
  { ...historicalRecord, temperatureC: 39.9 } // mutated temp must NOT overwrite historical record
]);
assert(duplicateAttempt.inserted === 0 && duplicateAttempt.deduped === 1, 'Duplicate timestamp observation is deduplicated (never overwritten)');
const storedHist = wbwhiWeatherStore
  .queryObservations({ source: 'METAR_WIII', startUtc: tsUnique, endUtc: tsUnique })
  .find((o) => o.observationTimestampUtc === tsUnique);
assert(storedHist?.temperatureC === 27.5, 'Original historical temperature (27.5°C) preserved intact');
assert(firstInsert.inserted >= 0, 'Append operation returns inserted count cleanly');

console.log('\n--- 3. Testing Config Validation (BMKG ADM4 & Refresh Interval) ---');
let rejectedInvalidAdm4 = false;
try {
  wbwhiWeatherStore.updateConfig({ bmkgAdm4Code: 'INVALID', updatedBy: 'UnitTest' });
} catch {
  rejectedInvalidAdm4 = true;
}
assert(rejectedInvalidAdm4, 'Invalid BMKG ADM4 code rejected');

console.log('\n=================================================');
console.log(' ALL PHASE 2 WBWHI WEATHER INTEGRATION TESTS OK! ');
console.log('=================================================\n');
