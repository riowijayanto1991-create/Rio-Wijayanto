import assert from 'node:assert/strict';
import {
  detectTimeRangePreset,
  formatIsoDateShort,
  getTimeRangeForPreset,
  matchesDateRange,
  normalizeDateBounds
} from '../src/utils/timeRangeFilter';

const refDate = new Date(2026, 11, 7, 10, 30, 0); // 2026-12-07

// 1. Preset calculations
const todayBounds = getTimeRangeForPreset('today', refDate);
assert.deepEqual(todayBounds, { startDate: '2026-12-07', endDate: '2026-12-07' });

const last7Bounds = getTimeRangeForPreset('last_7_days', refDate);
assert.deepEqual(last7Bounds, { startDate: '2026-12-01', endDate: '2026-12-07' });

const last30Bounds = getTimeRangeForPreset('last_30_days', refDate);
assert.deepEqual(last30Bounds, { startDate: '2026-11-08', endDate: '2026-12-07' });

const thisMonthBounds = getTimeRangeForPreset('this_month', refDate);
assert.deepEqual(thisMonthBounds, { startDate: '2026-12-01', endDate: '2026-12-31' });

const lastMonthBounds = getTimeRangeForPreset('last_month', refDate);
assert.deepEqual(lastMonthBounds, { startDate: '2026-11-01', endDate: '2026-11-30' });

// Year rollover for last_month when reference date is in January
const janRef = new Date(2026, 0, 15);
assert.deepEqual(getTimeRangeForPreset('last_month', janRef), {
  startDate: '2025-12-01',
  endDate: '2025-12-31'
});

// 2. Preset detection
assert.equal(detectTimeRangePreset('', '', refDate), 'all');
assert.equal(detectTimeRangePreset('2026-12-07', '2026-12-07', refDate), 'today');
assert.equal(detectTimeRangePreset('2026-12-01', '2026-12-07', refDate), 'last_7_days');
assert.equal(detectTimeRangePreset('2026-11-01', '2026-11-30', refDate), 'last_month');
assert.equal(detectTimeRangePreset('2026-10-05', '2026-10-12', refDate), 'custom');
assert.equal(detectTimeRangePreset('2026-12-05', '', refDate), 'custom');

// 3. Reversed date normalization
assert.deepEqual(normalizeDateBounds('2026-12-10', '2026-12-02'), {
  startDate: '2026-12-02',
  endDate: '2026-12-10'
});

// 4. Report date range matching
assert.equal(matchesDateRange('2026-12-07', '', todayBounds.startDate, todayBounds.endDate), true);
assert.equal(matchesDateRange('2026-12-06', '', todayBounds.startDate, todayBounds.endDate), false);

assert.equal(matchesDateRange('2026-12-01', '', last7Bounds.startDate, last7Bounds.endDate), true);
assert.equal(matchesDateRange('2026-11-30', '', last7Bounds.startDate, last7Bounds.endDate), false);

// Custom reversed bounds should still match inclusive dates
assert.equal(matchesDateRange('2026-12-05', '', '2026-12-10', '2026-12-01'), true);
assert.equal(matchesDateRange('2026-11-28', '', '2026-12-10', '2026-12-01'), false);

// Display helper
assert.equal(formatIsoDateShort('2026-12-07'), '07/12/2026');

console.log('✓ timeRangeFilter.test.ts passed');
