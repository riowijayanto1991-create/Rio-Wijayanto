import assert from 'node:assert/strict';
import {
  cloneDefaultDailyMasterConfig,
  createBlankDailyReport,
  createEmptyPatrolSession,
  normalizeDailyMasterConfig
} from '../src/config/defaultDailyMasterConfig';
import {
  calculatePeakCount,
  calculateSessionSummary,
  duplicateDailyReportWithoutObservations,
  findDuplicateDailyReport,
  formatDailyIndonesianDate,
  formatDailyReportWhatsApp,
  generateAutoSummaryAndFollowUp,
  getIndonesianDayName,
  isValidTimeHHMM,
  sortTimelineItems,
  validateDailyReport
} from '../src/utils/dailyReportCalculator';
import { DailyActivityReport, DailyPatrolSession } from '../src/types/dailyReport';

function buildFullSampleReport(): DailyActivityReport {
  const cfg = cloneDefaultDailyMasterConfig();
  const base = createBlankDailyReport(cfg);

  const session1: DailyPatrolSession = {
    ...createEmptyPatrolSession(1),
    jamMulai: '20:30',
    jamSelesai: '22:15',
    pengamatan: [
      { id: 'o1', jenisSatwa: 'Kuntul Kerbau', zona: 1, jumlah: 6 },
      { id: 'o2', jenisSatwa: 'Kuntul Kerbau', zona: 1, jumlah: 4 }, // intra-session same pair -> 10
      { id: 'o3', jenisSatwa: 'Elang Bondol', zona: 2, jumlah: 2 },
      { id: 'o4', jenisSatwa: 'Bondol Peking', zona: 3, jumlah: 15 }
    ],
    zonaTidakDiamati: [{ zona: 6, alasan: 'Akses perimeter banjir' }],
    lokasiPemotonganRumput: 'Infield Runway 07L/25R sektor tengah',
    selectiveLethalStatus: 'Nihil',
    selectiveLethalItems: [],
    temuanPenting: 'Genangan air di drainase Zona 3 pasca hujan',
    cuaca: {
      awan: 'SCT 2000 ft',
      fenomena: 'Cerah Berawan',
      suhuC: 29,
      arahAngin: 'VRB',
      kecepatanAnginKt: 6,
      visibilitasKm: 10
    }
  };

  const session2: DailyPatrolSession = {
    ...createEmptyPatrolSession(2),
    jamMulai: '04:30',
    jamSelesai: '06:00',
    pengamatan: [
      { id: 'o5', jenisSatwa: 'Kuntul Kerbau', zona: 1, jumlah: 7 }, // max(10, 7) = 10
      { id: 'o6', jenisSatwa: 'Kuntul Kerbau', zona: 4, jumlah: 8 }, // new zone pair -> 8
      { id: 'o7', jenisSatwa: 'Elang Bondol', zona: 2, jumlah: 3 }, // max(2, 3) = 3
      { id: 'o8', jenisSatwa: 'Bondol Peking', zona: 3, jumlah: 20 } // max(15, 20) = 20
    ],
    zonaTidakDiamati: [
      { zona: 5, alasan: 'Sedang perbaikan pagar perimeter' },
      { zona: 6, alasan: 'Masih tergenang air' }
    ],
    lokasiPemotonganRumput: '',
    selectiveLethalStatus: 'Ada',
    selectiveLethalItems: [{ id: 'sl1', jenisSatwa: 'Merpati', jumlah: 1 }],
    temuanPenting: '',
    cuaca: {
      awan: 'FEW 1800 ft',
      fenomena: 'Kabut tipis',
      suhuC: 25,
      arahAngin: '240',
      kecepatanAnginKt: 4,
      visibilitasKm: 7
    }
  };

  return {
    ...base,
    id: 'lkh-test-001',
    reportNumber: 'WHU/LKH/2026/10/0001',
    isDraft: false,
    tanggal: '2026-10-15',
    hari: getIndonesianDayName('2026-10-15'),
    peleton: 'Pleton Alpha',
    dinas: 'Malam 20.00–08.00',
    personel: ['Rio Wijayanto', 'Andi Pratama'],
    tidakHadir: [{ id: 'abs1', nama: 'Budi Santoso', alasan: 'Cuti tahunan' }],
    timeline: [
      { id: 't3', jamMulai: '04:30', jamSelesai: '06:00', namaKegiatan: 'Patroli Subuh', uraian: 'Sisir runway & taxiway' },
      { id: 't1', jamMulai: '20:00', jamSelesai: '20:30', namaKegiatan: 'Serah Terima Dinas', uraian: 'Cek radio & kendaraan' },
      { id: 't2', jamMulai: '00:15', jamSelesai: '01:00', namaKegiatan: 'Inspeksi Apron', uraian: 'Monitoring lampu runway' }
    ],
    patroli: [session1, session2],
    statusKendaraan: [
      { vehicleId: 'veh-bst1', kode: 'BST 1', platNomor: 'B 9492 EBA', pemakaian: 'Patroli WHU & Runway', kondisi: 'Serviceable', bbmPersen: 70 },
      { vehicleId: 'veh-bst2', kode: 'BST 2', platNomor: 'B 7234 CK', pemakaian: 'Standby Pos Utara', kondisi: 'Serviceable (Catatan)', bbmPersen: 20 }
    ],
    kejadianOccurrence: 'Ada',
    catatanOccurrence: 'Perlintasan kawanan kuntul di RWY 07L pukul 05:10 WIB'
  };
}

function runTests() {
  console.log('Running dailyActivityReport unit tests...');
  const cfg = cloneDefaultDailyMasterConfig();

  // 1. Default master config has BST 1, BST 2, 6 zones, 12 check items, predator-marked species
  assert.ok(cfg.kendaraan.some((v) => v.kode === 'BST 1' && v.platNomor === 'B 9492 EBA'));
  assert.ok(cfg.kendaraan.some((v) => v.kode === 'BST 2' && v.platNomor === 'B 7234 CK'));
  assert.equal(cfg.zona.length, 6);
  assert.equal(cfg.itemPemeriksaan.length, 12);
  assert.ok(cfg.jenisSatwa.some((s) => s.nama === 'Elang Bondol' && s.isPredator));
  assert.ok(cfg.jenisSatwa.some((s) => s.nama === 'Kuntul Kerbau' && !s.isPredator));

  // Normalization deduplicates species names case-insensitively
  const norm = normalizeDailyMasterConfig({
    jenisSatwa: [
      { id: 's1', nama: 'Elang Bondol', namaIlmiah: 'Haliastur indus', kelompok: 'Burung', isPredator: true, aktif: true },
      { id: 's2', nama: 'elang bondol', namaIlmiah: 'Haliastur indus', kelompok: 'Burung', isPredator: true, aktif: true }
    ]
  });
  assert.equal(norm.jenisSatwa.length, 1, 'Duplicate species names must be deduplicated');

  // 2. Indonesian day derivation & formatting
  assert.equal(getIndonesianDayName('2026-10-15'), 'Kamis');
  assert.equal(formatDailyIndonesianDate('2026-10-15'), 'Kamis, 15 Oktober 2026');
  assert.equal(getIndonesianDayName('invalid-date'), '');

  // 3. Blank report has NO silent prefill for occurrence or vehicle fuel/usage
  const blank = createBlankDailyReport(cfg);
  assert.equal(blank.kejadianOccurrence, '', 'Occurrence must NOT default to Ada or Nihil');
  assert.equal(blank.dinas, '', 'Dinas must start blank');
  assert.equal(blank.statusKendaraan[0].bbmPersen, null, 'Fuel % must start null (unfilled)');
  assert.equal(blank.statusKendaraan[0].kondisi, '', 'Vehicle condition must start blank');

  // 4. Midnight-crossing timeline sort (Malam 20.00–08.00)
  const report = buildFullSampleReport();
  const sorted = sortTimelineItems(report.timeline, report.dinas);
  assert.deepEqual(
    sorted.map((t) => t.jamMulai),
    ['20:00', '00:15', '04:30'],
    'Night shift timeline must sort 20:00 -> 00:15 -> 04:30 across midnight'
  );

  // Day shift sorting (no midnight crossing)
  const daySorted = sortTimelineItems(
    [
      { id: 'a', jamMulai: '13:00', jamSelesai: '14:00', namaKegiatan: 'Siang', uraian: '' },
      { id: 'b', jamMulai: '08:15', jamSelesai: '09:00', namaKegiatan: 'Pagi', uraian: '' }
    ],
    'Pagi 08.00–20.00'
  );
  assert.deepEqual(daySorted.map((t) => t.jamMulai), ['08:15', '13:00']);

  // 5. Per-session summary calculations
  const s1Summary = calculateSessionSummary(report.patroli[0], cfg);
  assert.equal(s1Summary.totalEkor, 27); // 6+4 + 2 + 15
  assert.equal(s1Summary.jumlahJenis, 3);
  const s1Zone6 = s1Summary.totalPerZona.find((z) => z.zona === 6);
  assert.equal(s1Zone6?.status, 'tidak_diamati');
  assert.equal(s1Zone6?.total, null, 'Unobserved zone in session must be null, NEVER 0');
  const s1Zone5 = s1Summary.totalPerZona.find((z) => z.zona === 5);
  assert.equal(s1Zone5?.status, 'diamati');
  assert.equal(s1Zone5?.total, 0, 'Observed zone with no findings is 0');

  // 6. Multi-session Peak Count calculation
  const peak = calculatePeakCount(report.patroli, cfg);
  // Pairs:
  // (Kuntul Kerbau, Z1): max(6+4=10, 7) = 10
  // (Kuntul Kerbau, Z4): max(0, 8) = 8
  // (Elang Bondol, Z2): max(2, 3) = 3
  // (Bondol Peking, Z3): max(15, 20) = 20
  // Grand total = 10 + 8 + 3 + 20 = 41
  assert.equal(peak.grandTotal, 41);
  assert.equal(peak.totalPerJenis.find((s) => s.jenisSatwa === 'Kuntul Kerbau')?.total, 18);
  assert.equal(peak.totalPerJenis.find((s) => s.jenisSatwa === 'Bondol Peking')?.total, 20);
  assert.equal(peak.totalPerJenis.find((s) => s.jenisSatwa === 'Elang Bondol')?.total, 3);
  // Zone 5 was observed in session 1 (though 0 findings), Zone 6 was NOT observed in ANY session
  assert.equal(peak.totalPerZona.find((z) => z.zona === 5)?.status, 'diamati');
  assert.equal(peak.totalPerZona.find((z) => z.zona === 5)?.total, 0);
  assert.equal(peak.totalPerZona.find((z) => z.zona === 6)?.status, 'tidak_diamati');
  assert.equal(peak.totalPerZona.find((z) => z.zona === 6)?.total, null);

  assert.equal(peak.dominantSpecies[0]?.jenisSatwa, 'Bondol Peking');
  assert.equal(peak.densestZones[0]?.zona, 3);
  assert.deepEqual(
    peak.predatorSpeciesObserved.map((p) => p.jenisSatwa),
    ['Elang Bondol']
  );

  // Zero sessions -> all zones marked tidak_diamati (NOT 0)
  const emptyPeak = calculatePeakCount([], cfg);
  assert.equal(emptyPeak.grandTotal, 0);
  assert.ok(emptyPeak.totalPerZona.every((z) => z.status === 'tidak_diamati' && z.total === null));

  // 7. Rule-based Ringkasan & Tindak Lanjut
  const auto = generateAutoSummaryAndFollowUp(report, cfg);
  assert.ok(auto.ringkasan.includes('Kejadian wildlife hazard occurrence: Ada'));
  assert.ok(auto.ringkasan.includes('Bondol Peking (20 ekor)'));
  assert.ok(auto.ringkasan.includes('Zona 3 (20 ekor)'));
  assert.ok(auto.ringkasan.includes('Elang Bondol (3 ekor)'));
  assert.ok(auto.ringkasan.includes('Zona 6'));
  assert.ok(auto.ringkasan.includes('BST 2') && auto.ringkasan.includes('20%'));
  assert.ok(auto.tindakLanjut.includes('pengisian BBM'));
  assert.ok(auto.tindakLanjut.includes('Elang Bondol'));
  assert.ok(auto.tindakLanjut.includes('Zona 6'));

  // 8. Validation rules (HH:MM, negative numbers, mandatory occurrence, duplicate warning)
  assert.equal(isValidTimeHHMM('08:00'), true);
  assert.equal(isValidTimeHHMM('23:59'), true);
  assert.equal(isValidTimeHHMM('24:00'), false);
  assert.equal(isValidTimeHHMM('8:00'), false);

  // Negative count & invalid HH:MM rejected even in draft mode
  const badDraft = createBlankDailyReport(cfg);
  badDraft.timeline = [{ id: 'x', jamMulai: '25:99', jamSelesai: '', namaKegiatan: 'X', uraian: '' }];
  badDraft.patroli = [
    {
      ...createEmptyPatrolSession(1),
      jamMulai: '09:00',
      pengamatan: [{ id: 'p1', jenisSatwa: 'Kuntul Kerbau', zona: 1, jumlah: -5 }],
      cuaca: { awan: '', fenomena: '', suhuC: 30, arahAngin: '', kecepatanAnginKt: -2, visibilitasKm: -1 }
    }
  ];
  badDraft.statusKendaraan[0].bbmPersen = 120;
  const badDraftCheck = validateDailyReport(badDraft, 'draft');
  assert.equal(badDraftCheck.isValid, false);
  assert.ok(badDraftCheck.errors['timeline.0.jamMulai']);
  assert.ok(badDraftCheck.errors['patroli.0.pengamatan.0.jumlah']);
  assert.ok(badDraftCheck.errors['patroli.0.cuaca.kecepatanAnginKt']);
  assert.ok(badDraftCheck.errors['patroli.0.cuaca.visibilitasKm']);
  assert.ok(badDraftCheck.errors['statusKendaraan.0.bbmPersen']);

  // Final validation fails when kejadianOccurrence is empty ('')
  const withSummary: DailyActivityReport = {
    ...report,
    ringkasan: auto.ringkasan,
    tindakLanjut: auto.tindakLanjut,
    kejadianOccurrence: ''
  };
  const missingOccCheck = validateDailyReport(withSummary, 'final');
  assert.equal(missingOccCheck.isValid, false);
  assert.ok(missingOccCheck.errors.kejadianOccurrence);

  // Duplicate tanggal + dinas detection
  const sameSlotReport = { ...withSummary, id: 'lkh-test-002', kejadianOccurrence: 'Nihil' as const };
  const dup = findDuplicateDailyReport(sameSlotReport, [report]);
  assert.ok(dup !== null);
  const finalCheckWithDup = validateDailyReport(sameSlotReport, 'final', [report]);
  assert.equal(finalCheckWithDup.isValid, true);
  assert.ok(finalCheckWithDup.duplicateWarning && finalCheckWithDup.duplicateWarning.includes(report.reportNumber));

  // 9. Duplicate WITHOUT observation data
  const duplicated = duplicateDailyReportWithoutObservations(report, cfg);
  assert.notEqual(duplicated.id, report.id);
  assert.equal(duplicated.peleton, report.peleton);
  assert.equal(duplicated.dinas, report.dinas);
  assert.deepEqual(duplicated.personel, report.personel);
  assert.equal(duplicated.tanggal, '');
  assert.equal(duplicated.patroli.length, 0, 'Duplicate must NOT copy patrol observations');
  assert.equal(duplicated.timeline.length, 0);
  assert.equal(duplicated.kejadianOccurrence, '');
  assert.equal(duplicated.ringkasan, '');

  // 10. WhatsApp Plain Text Format (structure, no tables, "tidak diamati", optional section omission)
  const finalReport: DailyActivityReport = {
    ...report,
    ringkasan: auto.ringkasan,
    tindakLanjut: auto.tindakLanjut
  };
  const waText = formatDailyReportWhatsApp(finalReport, cfg);
  assert.ok(waText.startsWith('PT ANGKASA PURA INDONESIA\nARFF DIVISION – WILDLIFE HAZARD UNIT\nBANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)'));
  assert.ok(waText.includes('📋 *LAPORAN KEGIATAN HARIAN UNIT WILDLIFE HAZARD*'));
  assert.ok(waText.includes('*DATA KEGIATAN*'));
  assert.ok(waText.includes('*TIMELINE KEGIATAN*'));
  assert.ok(waText.includes('*PEAK COUNT*'));
  assert.ok(waText.includes('*STATUS KENDARAAN*'));
  assert.ok(waText.includes('*RINGKASAN*'));
  assert.ok(waText.includes('*TINDAK LANJUT*'));
  assert.ok(waText.includes('*UNIT WILDLIFE HAZARD*'));
  assert.ok(waText.includes('- Zona 6: tidak diamati'), 'Unobserved zone must say "tidak diamati"');
  assert.ok(!waText.includes('| ---'), 'Must NOT contain Markdown tables');
  assert.ok(!waText.includes('*PEMERIKSAAN KENDARAAN*'), 'Disabled optional vehicle check must be omitted');

  // Empty optional sections omitted cleanly
  const minimalReport = createBlankDailyReport(cfg);
  minimalReport.tanggal = '2026-10-16';
  minimalReport.dinas = 'Pagi 08.00–20.00';
  minimalReport.peleton = 'Pleton Bravo';
  minimalReport.personel = ['Siti Aminah'];
  minimalReport.kejadianOccurrence = 'Nihil';
  minimalReport.statusKendaraan = [];
  minimalReport.ringkasan = 'Operasional kondusif.';
  minimalReport.tindakLanjut = 'Pertahankan pemantauan.';
  const minimalWa = formatDailyReportWhatsApp(minimalReport, cfg);
  assert.ok(!minimalWa.includes('*TIMELINE KEGIATAN*'), 'Empty timeline section must be omitted');
  assert.ok(!minimalWa.includes('*PEAK COUNT*'), 'Empty patrol section must be omitted');
  assert.ok(!minimalWa.includes('Tidak Hadir:'), 'Empty absent list must be omitted');
  assert.ok(!minimalWa.includes('*STATUS KENDARAAN*'), 'Empty vehicle list must be omitted');

  console.log('ALL dailyActivityReport unit tests passed!');
}

runTests();
