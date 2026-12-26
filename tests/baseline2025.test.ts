import assert from 'node:assert/strict';
import {
  BASELINE_2025_DATA,
  BASELINE_2025_START_MONTH_INDEX,
  BIRD_SPECIES_MASTER
} from '../src/data/wildlifePopulationAnalyticsData';
import { INITIAL_MONTHLY_DOCUMENTS } from '../src/data/mockData';
import { compileMultiYearWildlifeMetrics } from '../src/utils/wildlifeAnalyticsCalculator';
import { MonthlyReportDocument } from '../src/types';

// 1. Validate 2025 baseline dataset starts in July (index 6)
assert.equal(BASELINE_2025_START_MONTH_INDEX, 6, 'Baseline 2025 must start at July (index 6)');
assert.equal(BASELINE_2025_DATA.length, 12, 'BASELINE_2025_DATA should contain all 12 months');

for (let i = 0; i < BASELINE_2025_START_MONTH_INDEX; i++) {
  const row = BASELINE_2025_DATA[i];
  assert.equal(row.strikes, 0, `Jan-Jun 2025 monthIdx=${i} strikes must be 0`);
  assert.equal(row.damage, 0, `Jan-Jun 2025 monthIdx=${i} damage must be 0`);
  assert.equal(row.occurrences, 0, `Jan-Jun 2025 monthIdx=${i} occurrences must be 0`);
  assert.equal(row.birds, 0, `Jan-Jun 2025 monthIdx=${i} birds must be 0`);
  assert.equal(row.movements, 0, `Jan-Jun 2025 monthIdx=${i} movements must be 0`);
}

for (let i = BASELINE_2025_START_MONTH_INDEX; i < 12; i++) {
  const row = BASELINE_2025_DATA[i];
  assert.ok(row.strikes > 0, `Jul-Dec 2025 monthIdx=${i} strikes must be > 0`);
  assert.ok(row.occurrences > 0, `Jul-Dec 2025 monthIdx=${i} occurrences must be > 0`);
  assert.ok(row.birds > 0, `Jul-Dec 2025 monthIdx=${i} birds must be > 0`);
  assert.ok(row.movements > 0, `Jul-Dec 2025 monthIdx=${i} movements must be > 0`);
}

// 2. Species strikes2025 matches July-December 2025 total strikes (29)
const speciesStrikes2025Sum = BIRD_SPECIES_MASTER.reduce((sum, sp) => sum + sp.strikes2025, 0);
assert.equal(speciesStrikes2025Sum, 29, 'BIRD_SPECIES_MASTER strikes2025 sum should equal 29 (Jul-Dec 2025)');

// 3. INITIAL_MONTHLY_DOCUMENTS is empty (zero seed data) and compileMultiYearWildlifeMetrics still produces accurate 2025 baseline
assert.equal(INITIAL_MONTHLY_DOCUMENTS.length, 0, 'INITIAL_MONTHLY_DOCUMENTS seed array must be empty');
const analytics = compileMultiYearWildlifeMetrics([], [], [], INITIAL_MONTHLY_DOCUMENTS);
assert.equal(analytics.data2025.length, 12);

for (let i = 0; i < BASELINE_2025_START_MONTH_INDEX; i++) {
  const m = analytics.data2025[i];
  assert.equal(m.strikes, 0, `Compiled 2025 month ${m.monthName} strikes must be 0`);
  assert.equal(m.occurrences, 0, `Compiled 2025 month ${m.monthName} occurrences must be 0`);
  assert.equal(m.totalBirdPopulation, 0, `Compiled 2025 month ${m.monthName} birds must be 0`);
  assert.equal(m.patrolCount, 0, `Compiled 2025 month ${m.monthName} patrols must be 0`);
  assert.equal(m.aircraftMovements, 0, `Compiled 2025 month ${m.monthName} movements must be 0`);
  assert.equal(m.strikeRatePer10kMovements, 0, `Compiled 2025 month ${m.monthName} strikeRate must be 0 (not NaN)`);
}

assert.equal(analytics.yearlyTotals.year2025.strikes, 29);
assert.equal(analytics.yearlyTotals.year2025.damage, 3);
assert.equal(analytics.yearlyTotals.year2025.occurrences, 70);
assert.equal(analytics.yearlyTotals.year2025.birds, 9990);
assert.equal(analytics.yearlyTotals.year2025.movements, 189800);
assert.equal(analytics.yearlyTotals.year2025.strikeRate, 1.53);

// 4. Stale Firestore 2025 seed stub cannot override official Jul-Dec 2025 baseline
const staleSeedDoc: MonthlyReportDocument = {
  id: 'monthly-2025-12-001',
  title: 'Stale Seed Stub Desember 2025',
  periodeBulan: 'Desember',
  periodeTahun: 2025,
  kategoriLaporan: 'Laporan Bulanan Lengkap (Comprehensive WHMS)',
  fileName: 'Seed_Des_2025.pdf',
  fileType: 'pdf',
  fileMime: 'application/pdf',
  fileSize: 1024,
  uploadedAt: '2026-01-02T00:00:00.000Z',
  uploadedBy: 'Seed',
  catatanRingkasan: 'Legacy seed stub',
  statusVerifikasi: 'Arsip Resmi',
  totalStrikeBulanIni: 2,
  totalOccurrenceBulanIni: 9,
  totalSatwaBulanIni: 1680
};
const withStaleStub = compileMultiYearWildlifeMetrics([], [], [], [staleSeedDoc]);
assert.equal(withStaleStub.data2025[11].strikes, 8, 'Stale Dec 2025 seed stub should not overwrite baseline');
assert.equal(withStaleStub.yearlyTotals.year2025.strikes, 29);

// 5. Real user-uploaded monthlyBreakdown for 2025 integrates normally
const uploaded2025Doc: MonthlyReportDocument = {
  id: 'uploaded-2025-custom',
  title: 'Custom Excel 2025',
  periodeBulan: 'Desember',
  periodeTahun: 2025,
  kategoriLaporan: 'Laporan Bulanan Lengkap (Comprehensive WHMS)',
  fileName: 'Custom_2025.xlsx',
  fileType: 'excel',
  fileMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  fileSize: 1024,
  uploadedAt: '2026-01-10T00:00:00.000Z',
  uploadedBy: 'Admin',
  catatanRingkasan: 'Test upload',
  statusVerifikasi: 'Terverifikasi',
  monthlyBreakdown: [
    {
      bulan: 'Juli',
      bulanIndex: 6,
      tahun: 2025,
      periodKey: '2025-07',
      totalStrike: 4,
      strikeWithDamage: 1,
      totalOccurrence: 9,
      totalSatwa: 1200,
      sourceSheets: ['Sheet1']
    }
  ]
};
const withUploaded = compileMultiYearWildlifeMetrics([], [], [], [uploaded2025Doc]);
assert.equal(withUploaded.data2025[6].strikes, 4);
assert.equal(withUploaded.data2025[6].totalBirdPopulation, 1200);

console.log('✅ baseline2025.test.ts passed!');
