import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  DEFAULT_ZONES_SEED,
  DEFAULT_ZONE_CONFIG,
  cloneDefaultZoneConfig,
  upsertOfficialZones1To3
} from '../src/config/defaultZoneConfig';
import { getLocalZoneConfig, saveLocalZoneConfig } from '../src/services/firestoreService';
import {
  computeDistinctSpeciesCount,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  computeZoneSummaries,
  initializeZoneEntries,
  normalizeEntriesWithFindings,
  resolveZonesForReport,
  syncLegacyTemuanSatwaFromZones,
  upsertZoneFinding,
  validatePatrolZonesForFinalization
} from '../src/utils/patrolZoneCalculator';
import { generateDetailedPatrolWhatsApp } from '../src/utils/notificationService';
import { buildPatrolPDFDocument } from '../src/utils/pdfExport';
import { buildSinglePatrolWorkbook } from '../src/utils/excelExport';
import { PatrolReport } from '../src/types';
import { PatrolZoneEntry, ZoneConfigDocument } from '../src/types/zoneConfig';

// Minimal in-memory localStorage mock for Node test execution
function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    }
  };
  (globalThis as Record<string, unknown>).localStorage = mockStorage;
  return mockStorage;
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0
  });
  const pdf = await loadingTask.promise;
  const chunks: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    chunks.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ')
    );
  }
  await loadingTask.destroy();
  return chunks.join('\n');
}

async function runTests() {
  console.log('Running Zona 1-3 Sub-Area & WOR Verification Suite...');
  const mockLs = installLocalStorageMock();

  // 1. Validate 6 active zones ordered 1..6 and exact sub-areas for Zona 1-3
  assert.equal(DEFAULT_ZONES_SEED.length, 6, 'Total zones must be exactly 6');
  assert.deepEqual(
    DEFAULT_ZONES_SEED.map((z) => z.id),
    [1, 2, 3, 4, 5, 6],
    'Zones must be ordered 1..6'
  );
  assert.ok(DEFAULT_ZONES_SEED.every((z) => z.aktif), 'All 6 zones must be active');

  const expectedSubAreas: Record<number, Array<{ id: string; nama: string }>> = {
    1: [
      { id: 'z1-01', nama: 'Runway 1 (07R/25L)' },
      { id: 'z1-02', nama: 'Ujung runway 07R' },
      { id: 'z1-03', nama: 'Ujung runway 25L' },
      { id: 'z1-04', nama: 'Sisi dan shoulder runway' },
      { id: 'z1-05', nama: 'Runway strip' },
      { id: 'z1-06', nama: 'Drainase dan area terbuka' }
    ],
    2: [
      { id: 'z2-01', nama: 'Runway 2 (07L/25R)' },
      { id: 'z2-02', nama: 'Ujung runway 07L' },
      { id: 'z2-03', nama: 'Ujung runway 25R' },
      { id: 'z2-04', nama: 'Sisi dan shoulder runway' },
      { id: 'z2-05', nama: 'Runway strip' },
      { id: 'z2-06', nama: 'Drainase dan area terbuka' }
    ],
    3: [
      { id: 'z3-01', nama: 'Runway 3 (06/24)' },
      { id: 'z3-02', nama: 'Ujung runway 06' },
      { id: 'z3-03', nama: 'Ujung runway 24' },
      { id: 'z3-04', nama: 'Sisi dan shoulder runway' },
      { id: 'z3-05', nama: 'Runway strip' },
      { id: 'z3-06', nama: 'Drainase dan area terbuka' }
    ]
  };

  for (const zid of [1, 2, 3]) {
    const zone = DEFAULT_ZONES_SEED.find((z) => z.id === zid)!;
    assert.equal(zone.subAreas.length, 6, `Zona ${zid} must have exactly 6 sub-areas`);
    assert.deepEqual(
      zone.subAreas.map((sa) => ({ id: sa.id, nama: sa.nama })),
      expectedSubAreas[zid],
      `Zona ${zid} sub-areas must match official list & order`
    );
    assert.ok(zone.subAreas.every((sa) => sa.aktif), `Zona ${zid} sub-areas must all be active`);
  }

  // 2. Verify Zona 4-6 remain completely intact
  const z4 = DEFAULT_ZONES_SEED.find((z) => z.id === 4)!;
  const z5 = DEFAULT_ZONES_SEED.find((z) => z.id === 5)!;
  const z6 = DEFAULT_ZONES_SEED.find((z) => z.id === 6)!;
  assert.deepEqual(z4.subAreas.map((s) => s.id), ['z4-west', 'z4-east']);
  assert.deepEqual(z5.subAreas.map((s) => s.id), [
    'z5-mfs',
    'z5-apron-j',
    'z5-gmf',
    'z5-gso',
    'z5-gudang-asset',
    'z5-tod-m1',
    'z5-kilang-pertamina'
  ]);
  assert.deepEqual(z6.subAreas.map((s) => s.id), [
    'z6-terminal',
    'z6-apron',
    'z6-kargo',
    'z6-lapangan-golf',
    'z6-gedung-vvip'
  ]);

  // 3. Idempotent upgrade from legacy v1 cache (empty subAreas on Z1-Z3, custom Z4 edit preserved)
  const legacyV1Config: ZoneConfigDocument = {
    id: 'active',
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Admin Lama',
    zones: [
      {
        id: 1,
        nama: 'Zona 1 — Runway Selatan (07R/25L)',
        deskripsi: 'Old desc 1',
        urutan: 1,
        subAreas: [],
        subAreaWajib: false,
        aktif: true,
        aturanBatasZona: 'Old rule 1'
      },
      {
        id: 2,
        nama: 'Zona 2 — Runway Tengah (07L/25R)',
        deskripsi: 'Old desc 2',
        urutan: 2,
        subAreas: [],
        subAreaWajib: false,
        aktif: true,
        aturanBatasZona: 'Old rule 2'
      },
      {
        id: 3,
        nama: 'Zona 3 — Runway Utara (06/24)',
        deskripsi: 'Old desc 3',
        urutan: 3,
        subAreas: [],
        subAreaWajib: false,
        aktif: true,
        aturanBatasZona: 'Old rule 3'
      },
      JSON.parse(JSON.stringify(z4)),
      JSON.parse(JSON.stringify(z5)),
      JSON.parse(JSON.stringify(z6))
    ]
  };

  saveLocalZoneConfig(legacyV1Config);
  const upgradedLocal = getLocalZoneConfig();
  assert.equal(upgradedLocal.version, DEFAULT_ZONE_CONFIG.version);
  assert.equal(upgradedLocal.zones[0].subAreas.length, 6);
  assert.equal(upgradedLocal.zones[1].subAreas.length, 6);
  assert.equal(upgradedLocal.zones[2].subAreas.length, 6);
  assert.deepEqual(upgradedLocal.zones[3], z4, 'Zona 4 must be byte-for-byte unchanged');
  assert.deepEqual(upgradedLocal.zones[4], z5, 'Zona 5 must be byte-for-byte unchanged');
  assert.deepEqual(upgradedLocal.zones[5], z6, 'Zona 6 must be byte-for-byte unchanged');

  // Second pass must be 100% idempotent (changed: false, no duplicates)
  const secondPass = upsertOfficialZones1To3(upgradedLocal);
  assert.equal(secondPass.changed, false, 'Second upsert pass must report changed=false');
  for (const zid of [1, 2, 3]) {
    const ids = secondPass.config.zones.find((z) => z.id === zid)!.subAreas.map((s) => s.id);
    assert.equal(new Set(ids).size, 6, `Zona ${zid} must have zero duplicate sub-area codes`);
  }

  // Legacy saved report with snapshot remains untouched by new seed
  const legacySavedReport: PatrolReport = {
    id: 'wor-saved-old',
    reportNumber: 'WHU/WOR/2026/05/0099',
    createdAt: '2026-05-10T08:00:00.000Z',
    hariTanggal: 'Minggu, 10 Mei 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: ['Petugas Lama'],
    waktuPatroli: '08:00 - 09:00',
    durasi: '1 jam',
    cuaca: 'Cerah',
    suhu: '30°C',
    situasiOperasional: 'Normal',
    rutePatroli: 'Zona 4',
    zoneConfigVersion: 1,
    zoneConfigSnapshot: legacyV1Config.zones,
    zoneEntries: [{ zoneId: 1, status: 'nihil', durasiMenit: 15, jumlahTitik: 2 }],
    zoneFindings: [],
    temuanSatwa: [],
    totalPopulasiTeramati: 0,
    kondisiVegetasi: 'Baik',
    kondisiDrainase: 'Lancar',
    potensiAttractant: 'Rendah',
    habitatManagement: '-',
    areaPerhatian: '-',
    nonLethal: { mobileDispersal: '-', auditoryDeterrent: '-', visualDeterrent: '-', monitoringFlyway: '-' },
    selectiveLethal: { items: [], totalLethal: 0 },
    kesimpulan: ['Nihil'],
    mitigasi: ['Monitoring']
  };
  const resolvedOldZones = resolveZonesForReport(legacySavedReport, upgradedLocal.zones);
  assert.equal(
    resolvedOldZones.find((z) => z.id === 1)?.nama,
    'Zona 1 — Runway Selatan (07R/25L)',
    'Saved report snapshot must remain unchanged'
  );

  // 4. Create test WOR report with findings across Zona 1, Zona 2, Zona 3 using new sub-areas
  const freshConfig = cloneDefaultZoneConfig();
  let testFindings = upsertZoneFinding([], {
    zoneId: 1,
    subAreaId: 'z1-02',
    subAreaNama: 'Ujung runway 07R',
    sisi: 'Sisi Selatan',
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 5,
    behavior: 'mencari makan',
    note: 'Di tepi threshold 07R'
  }).findings;

  testFindings = upsertZoneFinding(testFindings, {
    zoneId: 1,
    subAreaId: 'z1-05',
    subAreaNama: 'Runway strip',
    sisi: 'Sisi Utara',
    speciesId: 'whmp-sp-38',
    speciesNama: 'Bondol Jawa',
    count: 12,
    behavior: 'berkumpul'
  }).findings;

  testFindings = upsertZoneFinding(testFindings, {
    zoneId: 2,
    subAreaId: 'z2-01',
    subAreaNama: 'Runway 2 (07L/25R)',
    speciesId: 'whmp-sp-31',
    speciesNama: 'Tekukur Biasa',
    count: 4,
    behavior: 'terbang'
  }).findings;

  testFindings = upsertZoneFinding(testFindings, {
    zoneId: 2,
    subAreaId: 'z2-06',
    subAreaNama: 'Drainase dan area terbuka',
    speciesId: 'whmp-sp-02',
    speciesNama: 'Kuntul Kerbau',
    count: 7,
    behavior: 'mencari makan'
  }).findings;

  testFindings = upsertZoneFinding(testFindings, {
    zoneId: 3,
    subAreaId: 'z3-03',
    subAreaNama: 'Ujung runway 24',
    speciesId: 'whmp-sp-01',
    speciesNama: 'Blekok Sawah',
    count: 6,
    behavior: 'bertengger'
  }).findings;

  testFindings = upsertZoneFinding(testFindings, {
    zoneId: 3,
    subAreaId: 'z3-04',
    subAreaNama: 'Sisi dan shoulder runway',
    speciesId: 'whmp-sp-38',
    speciesNama: 'Bondol Jawa',
    count: 8,
    behavior: 'mencari makan'
  }).findings;

  let testEntries: PatrolZoneEntry[] = initializeZoneEntries(freshConfig.zones).map((entry): PatrolZoneEntry => {
    if (entry.zoneId === 1) return { ...entry, durasiMenit: 25, jumlahTitik: 4 };
    if (entry.zoneId === 2) return { ...entry, durasiMenit: 20, jumlahTitik: 3 };
    if (entry.zoneId === 3) return { ...entry, durasiMenit: 20, jumlahTitik: 3 };
    if (entry.zoneId === 4) return { ...entry, status: 'nihil' as const, durasiMenit: 15, jumlahTitik: 2 };
    if (entry.zoneId === 5) return { ...entry, status: 'nihil' as const, durasiMenit: 10, jumlahTitik: 2 };
    return { ...entry, status: 'tidak_diamati' as const, alasan: 'Di luar rute' };
  });
  testEntries = normalizeEntriesWithFindings(freshConfig.zones, testEntries, testFindings);

  const finalCheck = validatePatrolZonesForFinalization(freshConfig.zones, testEntries, testFindings);
  assert.equal(finalCheck.isValid, true, 'Test WOR report must pass finalization validation');

  const summaries = computeZoneSummaries(freshConfig.zones, testEntries, testFindings);
  const totalIndividuals = computeTotalPopulasiFromFindings(testFindings);
  const distinctSpecies = computeDistinctSpeciesCount(testFindings);
  const recap = computeSpeciesCrossZoneRecap(freshConfig.zones, testFindings);
  const legacySync = syncLegacyTemuanSatwaFromZones(freshConfig.zones, testFindings);

  assert.equal(summaries.find((s) => s.zoneId === 1)?.totalEkor, 17);
  assert.equal(summaries.find((s) => s.zoneId === 1)?.speciesCount, 2);
  assert.equal(summaries.find((s) => s.zoneId === 2)?.totalEkor, 11);
  assert.equal(summaries.find((s) => s.zoneId === 2)?.speciesCount, 2);
  assert.equal(summaries.find((s) => s.zoneId === 3)?.totalEkor, 14);
  assert.equal(summaries.find((s) => s.zoneId === 3)?.speciesCount, 2);
  assert.equal(totalIndividuals, 42, 'Total individuals across Zona 1-3 must be 17+11+14 = 42');
  assert.equal(distinctSpecies, 4, 'Distinct species across Zona 1-3 must be 4');
  assert.equal(recap[0].speciesName, 'Bondol Jawa');
  assert.equal(recap[0].totalEkor, 20);
  assert.equal(recap[0].zoneSpreadText, 'Z1 (12), Z3 (8)');
  assert.equal(recap[1].speciesName, 'Kuntul Kerbau');
  assert.equal(recap[1].totalEkor, 12);
  assert.equal(recap[1].zoneSpreadText, 'Z1 (5), Z2 (7)');

  const testWorReport: PatrolReport = {
    id: 'wor-z123-verification-temp',
    reportNumber: 'WHU/WOR/2026/12/9999',
    createdAt: '2026-12-16T08:00:00.000Z',
    hariTanggal: 'Rabu, 16 Desember 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    periodePatroli: 'Awal',
    kendaraanKode: 'BST 1',
    kendaraanPlat: 'B 9492 EBA',
    pod: ['Andi Wijaya (NIP. 20250011)'],
    waktuPatroli: '08:00 - 09:40 WIB',
    durasi: '1 jam 40 menit',
    cuaca: 'Berawan',
    suhu: '31°C',
    arahAngin: '250°',
    kecepatanAngin: '8 kt',
    visibilitas: '10 km',
    awan: 'FEW 2000 ft',
    fenomenaCuaca: 'Nihil',
    sumberCuaca: 'BMKG WIII',
    jamMetar: '01:00 UTC',
    situasiOperasional: 'Verifikasi sub-area Zona 1-3',
    rutePatroli: 'Runway 1 -> Runway 2 -> Runway 3',
    ruteZonaIds: [1, 2, 3, 4, 5],
    zoneConfigVersion: freshConfig.version,
    zoneConfigSnapshot: freshConfig.zones,
    zoneEntries: testEntries,
    zoneFindings: testFindings,
    temuanSatwa: legacySync.temuanSatwa,
    totalPopulasiTeramati: legacySync.totalPopulasiTeramati,
    kondisiVegetasi: 'Pendek terkelola',
    kondisiDrainase: 'Lancar',
    potensiAttractant: 'Rendah',
    habitatManagement: 'Monitoring rutin area runway strip',
    areaPerhatian: 'Ujung runway 07R & Drainase Zona 2',
    nonLethal: {
      mobileDispersal: 'Patroli mobile BST 1',
      auditoryDeterrent: 'Sirine & klakson',
      visualDeterrent: 'Nihil',
      monitoringFlyway: 'Arah barat-timur'
    },
    selectiveLethal: { items: [], totalLethal: 0 },
    kesimpulan: ['Total 42 individu dari 4 jenis teramati di Zona 1-3'],
    mitigasi: ['Lanjutkan pemantauan area runway strip dan drainase'],
    reportStatusCode: 'PENDING_VERIFICATION'
  };

  // Store test WOR in local repository temporarily, then verify exports, then delete it cleanly
  const PATROL_CACHE_KEY = 'whms_cache_patrol_reports';
  mockLs.setItem(PATROL_CACHE_KEY, JSON.stringify([testWorReport]));
  const storedBeforeDelete = JSON.parse(mockLs.getItem(PATROL_CACHE_KEY) || '[]') as PatrolReport[];
  assert.equal(storedBeforeDelete.length, 1);

  // 5A. Verify WhatsApp Export
  const waText = generateDetailedPatrolWhatsApp(testWorReport);
  for (const expectedText of [
    'Zona 1 — Runway 1 (07R/25L)',
    'Zona 2 — Runway 2 (07L/25R)',
    'Zona 3 — Runway 3 (06/24)',
    'Ujung runway 07R',
    'Runway strip',
    'Runway 2 (07L/25R)',
    'Drainase dan area terbuka',
    'Ujung runway 24',
    'Sisi dan shoulder runway',
    'Subtotal: 17 ekor (2 jenis)',
    'Subtotal: 11 ekor (2 jenis)',
    'Subtotal: 14 ekor (2 jenis)',
    'Total Individu: 42 ekor',
    'Jumlah Jenis: 4 jenis'
  ]) {
    assert.ok(waText.includes(expectedText), `WhatsApp text must include "${expectedText}"`);
  }

  // 5B. Verify PDF Export
  const { doc } = await buildPatrolPDFDocument(testWorReport, testWorReport.reportNumber, testWorReport.createdAt, 'id');
  const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
  const pdfText = await extractPdfText(pdfBytes);
  for (const expectedPdfToken of [
    'WHU/WOR/2026/12/9999',
    'Runway 1 (07R/25L)',
    'Runway 2 (07L/25R)',
    'Runway 3 (06/24)',
    'Ujung runway 07R',
    'Runway strip',
    'Drainase dan area terbuka',
    'Ujung runway 24',
    'Sisi dan shoulder runway',
    '17 ekor',
    '11 ekor',
    '14 ekor',
    '42 ekor'
  ]) {
    assert.ok(pdfText.includes(expectedPdfToken), `PDF text must include "${expectedPdfToken}"`);
  }

  // 5C. Verify Excel Export
  const wb = buildSinglePatrolWorkbook(testWorReport, 'id');
  const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const readWb = XLSX.read(xlsxBuffer, { type: 'buffer' });
  const rawSheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(readWb.Sheets[readWb.SheetNames[0]]);
  const sumSheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(readWb.Sheets[readWb.SheetNames[1]]);
  assert.equal(rawSheetRows.length, 6, 'Excel raw observation sheet must have all 6 Zona 1-3 finding rows');
  const rawJoined = JSON.stringify(rawSheetRows);
  const sumJoined = JSON.stringify(sumSheetRows);
  for (const expectedExcelToken of [
    'Zona 1 — Runway 1 (07R/25L)',
    'Zona 2 — Runway 2 (07L/25R)',
    'Zona 3 — Runway 3 (06/24)',
    'Ujung runway 07R',
    'Runway strip',
    'Runway 2 (07L/25R)',
    'Drainase dan area terbuka',
    'Ujung runway 24',
    'Sisi dan shoulder runway'
  ]) {
    assert.ok(rawJoined.includes(expectedExcelToken), `Excel raw sheet must include "${expectedExcelToken}"`);
  }
  assert.ok(sumJoined.includes('42 ekor'), 'Excel summary sheet must include total 42 ekor');
  assert.ok(sumJoined.includes('17 ekor'), 'Excel summary sheet must include Zona 1 subtotal 17 ekor');
  assert.ok(sumJoined.includes('11 ekor'), 'Excel summary sheet must include Zona 2 subtotal 11 ekor');
  assert.ok(sumJoined.includes('14 ekor'), 'Excel summary sheet must include Zona 3 subtotal 14 ekor');

  // 6. Clean deletion of the temporary test WOR report
  const remainingAfterDelete = storedBeforeDelete.filter((r) => r.id !== testWorReport.id);
  mockLs.setItem(PATROL_CACHE_KEY, JSON.stringify(remainingAfterDelete));
  const storedAfterDelete = JSON.parse(mockLs.getItem(PATROL_CACHE_KEY) || '[]') as PatrolReport[];
  assert.equal(storedAfterDelete.length, 0, 'Test WOR report must be cleanly deleted with zero leftovers');

  console.log('ALL Zona 1-3 sub-area, idempotency, WOR calculation, WA/PDF/Excel export & cleanup tests passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
