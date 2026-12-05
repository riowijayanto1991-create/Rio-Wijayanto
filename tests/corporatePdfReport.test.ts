import assert from 'node:assert/strict';
import {
  buildCorporatePdfFilename,
  computeNiceChartAxisMax,
  formatBaselineCell,
  formatIdNumber,
  sanitizePdfFilename,
  toAsciiPdfSafe
} from '../src/utils/corporatePdfReport';
import { BASELINE_2025_DATA, BASELINE_2025_START_MONTH_INDEX } from '../src/data/wildlifePopulationAnalyticsData';

console.log('Running Corporate PDF Report unit tests...');

// 1. ASCII / WinAnsi font safety
assert.equal(toAsciiPdfSafe('A → B • ≥ 10 kt — Status “Safe”'), 'A -> B * >= 10 kt - Status "Safe"');
assert.equal(toAsciiPdfSafe('Uji 🦅 Burung ± 5°C…'), 'Uji Burung +/- 5 deg C...');
assert.equal(toAsciiPdfSafe(null), '-');

// 2. Filename builder
assert.equal(sanitizePdfFilename('Laporan Bulanan WHMS / 2026!'), 'Laporan_Bulanan_WHMS_2026');
const generatedName = buildCorporatePdfFilename('Laporan Eksekutif WHU', 'Agustus 2026');
assert.match(generatedName, /^Laporan_Eksekutif_WHU_Agustus_2026_\d{4}-\d{2}-\d{2}\.pdf$/);

// 3. Vector chart axis scaling
const zeroScale = computeNiceChartAxisMax([0, 0, 0]);
assert.equal(zeroScale.max, 10);
assert.equal(zeroScale.ticks[0], 0);
assert.equal(zeroScale.ticks[zeroScale.ticks.length - 1], 10);

const strikeScale = computeNiceChartAxisMax([2, 8, 17]);
assert.ok(strikeScale.max >= 17);
assert.equal(strikeScale.ticks.length, 5);

const popScale = computeNiceChartAxisMax([1020, 2450]);
assert.ok(popScale.max >= 2450);

// 4. Indonesian number & 2025 Jul-Des baseline cell formatting
assert.equal(formatIdNumber(9990), '9.990');
assert.equal(formatBaselineCell(0, 2025, 0), '-'); // Jan 2025 pre-baseline
assert.equal(formatBaselineCell(0, 2025, 5), '-'); // Jun 2025 pre-baseline
assert.equal(formatBaselineCell(1020, 2025, BASELINE_2025_START_MONTH_INDEX), '1.020'); // Jul 2025 baseline active
assert.equal(formatBaselineCell(0, 2026, 0), '0'); // Jan 2026 normal zero

// Verify baseline alignment with Jul-Des 2025 data
BASELINE_2025_DATA.forEach((row) => {
  const formatted = formatBaselineCell(row.strikes, 2025, row.monthIdx);
  if (row.monthIdx < BASELINE_2025_START_MONTH_INDEX) {
    assert.equal(formatted, '-');
  } else {
    assert.notEqual(formatted, '-');
  }
});

console.log('All Corporate PDF Report unit tests passed!');
