import assert from 'node:assert/strict';
import { DEFAULT_ZONES_SEED } from '../src/config/defaultZoneConfig';
import {
  initializeZoneEntries,
  upsertZoneFinding,
  deriveZoneStatus,
  normalizeEntriesWithFindings,
  computeZoneSummaries,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  validatePatrolZonesForFinalization,
  syncLegacyTemuanSatwaFromZones,
  isLegacyPatrolReport,
  getHighCountWarnings
} from '../src/utils/patrolZoneCalculator';
import { PatrolZoneEntry, PatrolZoneFinding } from '../src/types/zoneConfig';
import { PatrolReport } from '../src/types';

function runTests() {
  console.log('Running patrolZoneCalculator unit tests...');

  // 1. Default seed check (6 zones, sorted 1..6)
  const initialEntries = initializeZoneEntries(DEFAULT_ZONES_SEED);
  assert.equal(initialEntries.length, 6, 'Should initialize 6 zone entries');
  assert.ok(initialEntries.every((e) => e.status === 'belum'), 'All initial zones default to belum');

  // 2. Deduplication rule: 1 species = max 1 row per (zoneId + subAreaId)
  let findings: PatrolZoneFinding[] = [];
  const res1 = upsertZoneFinding(findings, {
    zoneId: 4,
    subAreaId: 'z4-west',
    subAreaNama: 'West',
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 5,
    behavior: 'mencari makan',
    note: 'Di tepi drainase'
  });
  assert.equal(res1.merged, false);
  assert.equal(res1.findings.length, 1);

  // Selecting same species in SAME zone + sub-area merges count
  const res2 = upsertZoneFinding(res1.findings, {
    zoneId: 4,
    subAreaId: 'z4-west',
    subAreaNama: 'West',
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 3,
    behavior: 'terbang'
  });
  assert.equal(res2.merged, true, 'Duplicate (zoneId, subAreaId, speciesId) must merge');
  assert.equal(res2.findings.length, 1, 'Must keep single row for same zone + sub-area');
  assert.equal(res2.findings[0].count, 8, 'Counts should add together (5 + 3 = 8)');

  // Selecting same species in DIFFERENT sub-area creates a distinct row
  const res3 = upsertZoneFinding(res2.findings, {
    zoneId: 4,
    subAreaId: 'z4-east',
    subAreaNama: 'East',
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 4,
    behavior: 'bertengger'
  });
  assert.equal(res3.merged, false, 'Different sub-area must produce separate row');
  assert.equal(res3.findings.length, 2);

  // Same species in Zone 1 (no sub-area) creates separate row
  const res4 = upsertZoneFinding(res3.findings, {
    zoneId: 1,
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 10
  });
  assert.equal(res4.findings.length, 3);
  findings = res4.findings;

  // 3. Automatic status derivation & cross-zone totals
  let entries: PatrolZoneEntry[] = initialEntries.map((e) => {
    if (e.zoneId === 1) return { ...e, durasiMenit: 25, jumlahTitik: 4 };
    if (e.zoneId === 4) return { ...e, durasiMenit: 15, jumlahTitik: 2 };
    if (e.zoneId === 2) return { ...e, status: 'nihil', durasiMenit: 20, jumlahTitik: 3 };
    if (e.zoneId === 3) return { ...e, status: 'tidak_diamati', alasan: 'Cuaca' };
    if (e.zoneId === 5) return { ...e, status: 'nihil', durasiMenit: 10, jumlahTitik: 2 };
    return e; // Zone 6 remains 'belum'
  });
  entries = normalizeEntriesWithFindings(DEFAULT_ZONES_SEED, entries, findings);
  assert.equal(deriveZoneStatus(entries.find((e) => e.zoneId === 1), findings.filter((f) => f.zoneId === 1)), 'ada_temuan');
  assert.equal(deriveZoneStatus(entries.find((e) => e.zoneId === 4), findings.filter((f) => f.zoneId === 4)), 'ada_temuan');
  assert.equal(deriveZoneStatus(entries.find((e) => e.zoneId === 2), []), 'nihil');
  assert.equal(deriveZoneStatus(entries.find((e) => e.zoneId === 3), []), 'tidak_diamati');

  // 4. Summaries & Cross-Zone Species Recap
  const summaries = computeZoneSummaries(DEFAULT_ZONES_SEED, entries, findings);
  assert.equal(summaries.find((s) => s.zoneId === 1)?.totalEkor, 10);
  assert.equal(summaries.find((s) => s.zoneId === 4)?.totalEkor, 12);
  assert.equal(summaries.find((s) => s.zoneId === 4)?.speciesCount, 1);

  const recap = computeSpeciesCrossZoneRecap(DEFAULT_ZONES_SEED, findings);
  assert.equal(recap.length, 1);
  assert.equal(recap[0].totalEkor, 22);
  assert.equal(recap[0].zoneSpreadText, 'Z1 (10), Z4 (12)');
  assert.equal(computeTotalPopulasiFromFindings(findings), 22);

  // Sync legacy temuanSatwa matches total
  const legacySync = syncLegacyTemuanSatwaFromZones(DEFAULT_ZONES_SEED, findings);
  assert.equal(legacySync.totalPopulasiTeramati, 22);
  assert.equal(legacySync.temuanSatwa[0].jumlah, 22);

  // 5. Finalization validation blocks incomplete 'belum' zone
  const invalidCheck = validatePatrolZonesForFinalization(DEFAULT_ZONES_SEED, entries, findings);
  assert.equal(invalidCheck.isValid, false, 'Zone 6 is belum -> must block finalization');
  assert.ok(invalidCheck.errors.some((err) => err.zoneId === 6));

  // Complete Zone 6 as 'tidak_diamati' without reason -> must block
  entries = entries.map((e) => (e.zoneId === 6 ? { ...e, status: 'tidak_diamati', alasan: '' } : e));
  const missingReasonCheck = validatePatrolZonesForFinalization(DEFAULT_ZONES_SEED, entries, findings);
  assert.equal(missingReasonCheck.isValid, false, 'tidak_diamati without reason must fail');

  // Add reason on Zone 6 -> should pass!
  entries = entries.map((e) => (e.zoneId === 6 ? { ...e, status: 'tidak_diamati', alasan: 'Di luar rute' } : e));
  const validCheck = validatePatrolZonesForFinalization(DEFAULT_ZONES_SEED, entries, findings);
  assert.equal(validCheck.isValid, true, 'All active zones valid -> should pass finalization');

  // 6. subAreaWajib enforcement
  const strictZones = DEFAULT_ZONES_SEED.map((z) => (z.id === 4 ? { ...z, subAreaWajib: true } : z));
  const findingMissingSub = upsertZoneFinding(findings, {
    zoneId: 4,
    speciesId: 'whmp-sp-31',
    speciesNama: 'Tekukur Biasa',
    count: 2
  }).findings;
  const subAreaRequiredCheck = validatePatrolZonesForFinalization(strictZones, entries, findingMissingSub);
  assert.equal(subAreaRequiredCheck.isValid, false, 'subAreaWajib=true without subAreaId must block');

  // 7. Warning (> 500) is non-blocking
  const highFindings = upsertZoneFinding(findings, {
    zoneId: 1,
    speciesId: 'whmp-sp-38',
    speciesNama: 'Bondol Jawa',
    count: 650
  }).findings;
  const highCheck = validatePatrolZonesForFinalization(DEFAULT_ZONES_SEED, entries, highFindings);
  assert.equal(highCheck.isValid, true, 'Count > 500 must NOT block finalization');
  assert.equal(highCheck.warnings.length, 1);
  assert.equal(getHighCountWarnings(highFindings).length, 1);

  // 8. Legacy report detection
  const legacyReport = {
    id: 'old-1',
    reportNumber: 'WHU/PATROL/2025/01/0001',
    createdAt: '2025-01-01T00:00:00.000Z',
    hariTanggal: 'Rabu, 1 Januari 2025',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: ['Petugas Lama'],
    waktuPatroli: '08:00 - 10:00',
    durasi: '2 jam',
    cuaca: 'Cerah',
    suhu: '30°C',
    situasiOperasional: 'Normal',
    rutePatroli: 'RWY 1',
    temuanSatwa: [{ id: '1', spesies: 'Kuntul Kerbau', jumlah: 12 }],
    totalPopulasiTeramati: 12,
    kondisiVegetasi: '-',
    kondisiDrainase: '-',
    potensiAttractant: '-',
    habitatManagement: '-',
    areaPerhatian: '-',
    nonLethal: { mobileDispersal: '-', auditoryDeterrent: '-', visualDeterrent: '-', monitoringFlyway: '-' },
    selectiveLethal: { items: [], totalLethal: 0 },
    kesimpulan: [],
    mitigasi: []
  } as PatrolReport;
  assert.equal(isLegacyPatrolReport(legacyReport), true, 'Report without zoneEntries is legacy');

  console.log('ALL patrolZoneCalculator unit tests passed!');
}

runTests();
