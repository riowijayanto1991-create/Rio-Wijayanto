import assert from 'node:assert/strict';
import { DEFAULT_ZONES_SEED } from '../src/config/defaultZoneConfig';
import {
  generateSequentialReportNumber,
  getChronologicalDocNumber
} from '../src/utils/reportNumberGenerator';
import {
  checkPelumpuhanLethalMismatch,
  computeDistinctSpeciesCount,
  computeSpeciesCrossZoneRecap,
  computeZoneSummaries,
  generateWorConclusionAndMitigationDraft,
  upsertZoneFinding
} from '../src/utils/patrolZoneCalculator';
import { generateDetailedPatrolWhatsApp } from '../src/utils/notificationService';
import { findExactPersonnelNip, parseNameAndNip } from '../src/utils/personnelHelper';
import { PatrolReport } from '../src/types';

function runWorTests() {
  console.log('Running WOR (Wildlife Observation Report) comprehensive tests...');

  // 1. Sequential numbering WHU/WOR/YYYY/MM/NNNN & legacy normalization (never 'id')
  const existing = [
    { id: '1', reportNumber: 'WHU/WOR/2026/12/0001', createdAt: '2026-12-01T01:00:00.000Z' },
    { id: '2', reportNumber: 'WHU/PATROL/2026/12/0002', createdAt: '2026-12-02T01:00:00.000Z' }
  ];
  const nextDoc = generateSequentialReportNumber('WOR', existing, '2026-12-03T01:00:00.000Z');
  assert.equal(nextDoc, 'WHU/WOR/2026/12/0003', 'Next WOR number should increment to 0003 across WOR & legacy PATROL');
  assert.ok(!nextDoc.includes('/id/'), 'Doc number must never fall back to "id"');

  const normalizedLegacy = getChronologicalDocNumber(
    { id: '2', reportNumber: 'WHU/PATROL/2026/12/0002', createdAt: '2026-12-02T01:00:00.000Z' },
    existing,
    'WOR'
  );
  assert.equal(normalizedLegacy, 'WHU/WOR/2026/12/0002', 'Legacy PATROL number normalizes to WHU/WOR/');

  // 2. Sisi support & deduplication in upsertZoneFinding
  let findings = upsertZoneFinding([], {
    zoneId: 1,
    subAreaId: 'z1-rwy1',
    subAreaNama: 'Runway 07R/25L',
    sisi: 'Sisi Utara',
    speciesId: 'sp-kuntul',
    speciesNama: 'Kuntul Kerbau',
    count: 4,
    behavior: 'mencari makan'
  }).findings;

  findings = upsertZoneFinding(findings, {
    zoneId: 1,
    subAreaId: 'z1-rwy1',
    subAreaNama: 'Runway 07R/25L',
    sisi: 'Sisi Utara',
    speciesId: 'sp-kuntul',
    speciesNama: 'Kuntul Kerbau',
    count: 2
  }).findings;
  assert.equal(findings.length, 1, 'Same (zoneId, subAreaId, sisi, speciesId) merges count');
  assert.equal(findings[0].count, 6);

  findings = upsertZoneFinding(findings, {
    zoneId: 1,
    subAreaId: 'z1-rwy1',
    subAreaNama: 'Runway 07R/25L',
    sisi: 'Sisi Selatan',
    speciesId: 'sp-kuntul',
    speciesNama: 'Kuntul Kerbau',
    count: 3,
    behavior: 'terbang'
  }).findings;
  assert.equal(findings.length, 2, 'Different sisi keeps distinct finding rows');

  findings = upsertZoneFinding(findings, {
    zoneId: 2,
    speciesId: 'sp-bondol',
    speciesNama: 'Bondol Jawa',
    count: 15,
    behavior: 'pelumpuhan'
  }).findings;

  // 3. Descending species recap & distinct species count
  const recap = computeSpeciesCrossZoneRecap(DEFAULT_ZONES_SEED, findings);
  assert.equal(recap.length, 2);
  assert.equal(recap[0].speciesName, 'Bondol Jawa', 'Recap must sort descending by totalEkor');
  assert.equal(recap[0].totalEkor, 15);
  assert.equal(recap[1].speciesName, 'Kuntul Kerbau');
  assert.equal(recap[1].totalEkor, 9);
  assert.equal(computeDistinctSpeciesCount(findings), 2);

  // 4. Zone summary preserves tidak_diamati + alasan
  const entries = [
    { zoneId: 1, status: 'ada_temuan' as const, durasiMenit: 25, jumlahTitik: 4 },
    { zoneId: 2, status: 'ada_temuan' as const, durasiMenit: 20, jumlahTitik: 3 },
    { zoneId: 3, status: 'nihil' as const, durasiMenit: 15, jumlahTitik: 2 },
    { zoneId: 4, status: 'tidak_diamati' as const, alasan: 'Operasional Padat' },
    { zoneId: 5, status: 'nihil' as const, durasiMenit: 10, jumlahTitik: 2 },
    { zoneId: 6, status: 'nihil' as const, durasiMenit: 10, jumlahTitik: 1 }
  ];
  const summaries = computeZoneSummaries(DEFAULT_ZONES_SEED, entries, findings);
  const z4 = summaries.find((s) => s.zoneId === 4);
  assert.equal(z4?.status, 'tidak_diamati');
  assert.equal(z4?.alasan, 'Operasional Padat');

  // 5. Pelumpuhan behavior vs Selective Lethal mismatch check
  const mismatchActive = checkPelumpuhanLethalMismatch(findings, [], 0);
  assert.equal(mismatchActive.hasMismatch, true, 'Pelumpuhan without lethal item must flag mismatch');
  assert.deepEqual(mismatchActive.zonesAffected, [2]);

  const mismatchCleared = checkPelumpuhanLethalMismatch(
    findings,
    [{ id: 'sl-1', spesies: 'Bondol Jawa', jumlah: 2, zoneId: 2, metode: 'Air Rifle' }],
    2
  );
  assert.equal(mismatchCleared.hasMismatch, false, 'Providing selective lethal item clears mismatch');

  // 6. Auto-draft conclusion & mitigation built strictly from data
  const draft = generateWorConclusionAndMitigationDraft({
    zones: DEFAULT_ZONES_SEED,
    entries,
    findings,
    cuaca: 'Berawan',
    situasiOperasional: 'Runway 07R/25L aktif',
    habitat: { areaPerhatian: 'Rumput tinggi sisi utara' },
    nonLethal: { mobileDispersal: 'Penyisiran kendaraan BST 1' },
    lethalItems: []
  });
  assert.ok(draft.kesimpulan.some((line) => line.includes('tidak diamati')));
  assert.ok(draft.kesimpulan.some((line) => line.includes('24 individu dari 2 jenis')));
  assert.ok(draft.kesimpulan.some((line) => line.includes('pelumpuhan')));
  assert.ok(draft.mitigasi.some((line) => line.includes('Rumput tinggi sisi utara')));

  // 7. Personnel helper must never fabricate legacy officers
  assert.equal(parseNameAndNip('Budi Santoso (NIP. 19900101)').nip, '19900101');
  assert.equal(parseNameAndNip('Budi Santoso (19900101)').nip, '19900101');
  assert.equal(findExactPersonnelNip(''), undefined);
  assert.equal(findExactPersonnelNip('Petugas Tidak Terdaftar'), undefined);

  // 8. WhatsApp formatter checks (sections I-VII, 3.1-3.7, METAR, Tidak diamati, zero fake defaults)
  const report: PatrolReport = {
    id: 'wor-test-1',
    reportNumber: 'WHU/WOR/2026/12/0003',
    createdAt: '2026-12-03T08:30:00.000Z',
    hariTanggal: 'Kamis, 03 Desember 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    periodePatroli: 'Awal',
    kendaraanKode: 'BST 1',
    kendaraanPlat: 'B 9492 EBA',
    pod: ['Andi Wijaya (NIP. 20250011)'],
    waktuPatroli: '08:15 - 09:45 WIB',
    durasi: '1 jam 30 menit',
    cuaca: 'Berawan',
    suhu: '30°C',
    arahAngin: '240°',
    variasiArahAngin: '210°-270°',
    kecepatanAngin: '10 kt',
    visibilitas: '8 km',
    awan: 'FEW 1800 ft',
    fenomenaCuaca: 'Nihil',
    sumberCuaca: 'BMKG WIII',
    jamMetar: '08:00 UTC',
    situasiOperasional: 'Traffic padat RWY 07R',
    rutePatroli: 'Perimeter Utara -> RWY 07R/25L',
    ruteZonaIds: [1, 2, 3, 5, 6],
    gridLocation: 'D6',
    zoneConfigVersion: 1,
    zoneEntries: entries,
    zoneFindings: findings,
    temuanSatwa: [],
    totalPopulasiTeramati: 24,
    kondisiVegetasi: 'Terkendali',
    kondisiDrainase: 'Lancar',
    potensiAttractant: 'Rendah',
    habitatManagement: 'Koordinasi pemotongan rumput',
    areaPerhatian: 'Saluran terbuka Zona 2',
    nonLethal: {
      mobileDispersal: 'Patroli klakson BST 1',
      auditoryDeterrent: 'Megaphone sirine',
      visualDeterrent: 'Laser hijau',
      monitoringFlyway: 'Pantauan barat-timur'
    },
    selectiveLethal: {
      items: [{ id: 'sl-1', spesies: 'Bondol Jawa', jumlah: 2, zoneId: 2, zoneNama: 'Zona 2', metode: 'Air Rifle' }],
      totalLethal: 2
    },
    kesimpulan: draft.kesimpulan,
    mitigasi: draft.mitigasi,
    reportStatusCode: 'PENDING_VERIFICATION'
  };

  const waText = generateDetailedPatrolWhatsApp(report);
  assert.ok(waText.includes('WHU/WOR/2026/12/0003'));
  assert.ok(waText.includes('Status Laporan: Diajukan'));
  assert.ok(waText.includes('BST 1 (B 9492 EBA)'));
  assert.ok(waText.includes('BMKG WIII'));
  assert.ok(waText.includes('3.1'));
  assert.ok(waText.includes('3.7 Rekapitulasi Jenis Satwa'));
  assert.ok(waText.includes('Tidak diamati (Alasan: Operasional Padat)'));
  assert.ok(!waText.includes('Tidak diamati: 0 ekor'));
  assert.ok(waText.includes('Sisi: Sisi Utara'));
  assert.ok(waText.includes('Total Individu: 24 ekor'));
  assert.ok(waText.includes('Jumlah Jenis: 2 jenis'));
  assert.ok(waText.includes('*IV. TINDAKAN PENGENDALIAN*'));
  assert.ok(waText.includes('*V. PENGAWASAN HABITAT MANAGEMENT*'));
  assert.ok(waText.includes('metode: Air Rifle'));
  assert.ok(waText.includes('UNIT WILDLIFE HAZARD'));
  assert.ok(waText.includes('POD: Andi Wijaya (NIP. 20250011)'));

  // Empty draft report must NOT inject hidden defaults in WhatsApp text
  const blankDraft: PatrolReport = {
    id: 'wor-blank',
    reportNumber: 'WHU/WOR/2026/12/0004',
    createdAt: '2026-12-03T09:00:00.000Z',
    isDraft: true,
    reportStatusCode: 'DRAFT',
    hariTanggal: '',
    pleton: '',
    dinas: '',
    pod: [],
    waktuPatroli: '',
    durasi: '',
    cuaca: '',
    suhu: '',
    situasiOperasional: '',
    rutePatroli: '',
    temuanSatwa: [],
    totalPopulasiTeramati: 0,
    kondisiVegetasi: '',
    kondisiDrainase: '',
    potensiAttractant: '',
    habitatManagement: '',
    areaPerhatian: '',
    nonLethal: { mobileDispersal: '', auditoryDeterrent: '', visualDeterrent: '', monitoringFlyway: '' },
    selectiveLethal: { items: [], totalLethal: 0 },
    kesimpulan: [],
    mitigasi: []
  };
  const blankWa = generateDetailedPatrolWhatsApp(blankDraft);
  assert.ok(blankWa.includes('Status Laporan: Draf'));
  assert.ok(!blankWa.includes('RACHMADITYA'));
  assert.ok(!blankWa.includes('RIO WIJAYANTO'));
  assert.ok(!blankWa.includes('Patroli mobile rutin'));

  console.log('ALL WOR report unit tests passed!');
}

runWorTests();
