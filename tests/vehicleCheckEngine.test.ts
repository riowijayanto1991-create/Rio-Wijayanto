import assert from 'node:assert/strict';
import {
  cloneDefaultDailyMasterConfig,
  createBlankDailyReport,
  DEFAULT_DAILY_VEHICLES
} from '../src/config/defaultDailyMasterConfig';
import {
  ALL_VEHICLE_CHECKLIST_ITEMS,
  VEHICLE_INVENTARIS_ITEMS,
  VEHICLE_KELAYAKAN_ITEMS,
  applyVehicleChecksToDailyReport,
  buildAutoVehicleNotes,
  buildVehicleRevisionEntry,
  computeVehicleWarnings,
  createBlankVehicleCheckReport,
  evaluateVehicleServiceability,
  findMatchingVehicleChecksForShift,
  formatVehicleCheckWhatsApp,
  getSupervisorLeadCandidates,
  syncVehicleReportDateFields,
  validateVehicleCheckReport
} from '../src/utils/vehicleCheckEngine';
import { generateSequentialReportNumber } from '../src/utils/reportNumberGenerator';
import { VehicleCheckReport } from '../src/types';

function makeValidCompleteReport(overrides: Partial<VehicleCheckReport> = {}): VehicleCheckReport {
  const base = createBlankVehicleCheckReport('WHU/VEH/2026/10/0001');
  const populated: VehicleCheckReport = {
    ...base,
    isDraft: false,
    isFinal: true,
    tanggal: '2026-10-15',
    hari: 'Kamis',
    hariTanggal: 'Kamis, 15 Oktober 2026',
    waktuPengecekan: '08:15',
    dinas: 'Pagi 08.00–20.00',
    pleton: 'Pleton Alpha',
    kendaraanId: 'bst-1',
    nomorLambung: 'BST 1',
    platNomor: 'B 9492 EBA',
    merkModel: '',
    odometerKM: 12450,
    bbmPersen: 80,
    levelBBM: '3/4',
    oliMesinCoolant: 'Baik',
    sistemRemTangan: 'Baik',
    kondisiBanTekanan: 'Baik',
    lampuUtamaJauhDekat: 'Baik',
    lampuRotaryStroboAirside: 'Baik',
    lampuSeinHazardRem: 'Baik',
    wiperAirPembersih: 'Baik',
    klaksonSirineAirside: 'Baik',
    acKabinKelistrikan: 'Baik',
    kebersihanKendaraan: 'Baik',
    radioAirsideHT: 'Baik',
    birdScarerSoundMegaphone: 'Baik',
    laserBirdDisperser: 'Baik',
    pyroFlareGun: 'Baik',
    amunisiFlareButir: 6,
    binokularTeropong: 'Baik',
    senterTaktisSearchlight: 'Baik',
    jaringNetGunHandling: 'Baik',
    aparKendaraan: 'Baik',
    kotakP3K: 'Baik',
    toolKitDongkrak: 'Baik',
    petugasMenyerahkan: 'Andi Pratama',
    petugasMenerima: 'Rio Wijayanto',
    supervisorLead: 'M. Danil',
    ...overrides
  };
  return populated;
}

console.log('\n======================================================');
console.log(' VEHICLE CHECK ENGINE & DAILY SYNC TESTS              ');
console.log('======================================================\n');

// 1. Unified Master Vehicle Data: BST 1 & BST 2 with empty merkTipe (never auto-filled)
assert.equal(DEFAULT_DAILY_VEHICLES.length, 2);
assert.equal(DEFAULT_DAILY_VEHICLES[0].kode, 'BST 1');
assert.equal(DEFAULT_DAILY_VEHICLES[0].platNomor, 'B 9492 EBA');
assert.equal(DEFAULT_DAILY_VEHICLES[0].merkTipe, '');
assert.equal(DEFAULT_DAILY_VEHICLES[1].kode, 'BST 2');
assert.equal(DEFAULT_DAILY_VEHICLES[1].platNomor, 'B 7234 CK');
assert.equal(DEFAULT_DAILY_VEHICLES[1].merkTipe, '');
console.log('  ✓ Unified Master Vehicle data matches BST 1 & BST 2 with admin-only empty merkTipe');

// 2. Sequential & unique No. Dokumen WHU/VEH/YYYY/MM/NNNN
const num1 = generateSequentialReportNumber('VEH', [], '2026-10-15T08:00:00.000Z');
const num2 = generateSequentialReportNumber(
  'VEH',
  [{ id: 'v1', reportNumber: num1, createdAt: '2026-10-15T08:00:00.000Z' }],
  '2026-10-15T20:00:00.000Z'
);
assert.equal(num1, 'WHU/VEH/2026/10/0001');
assert.equal(num2, 'WHU/VEH/2026/10/0002');
console.log('  ✓ Sequential WHU/VEH/YYYY/MM/NNNN generation is unique and monotonic');

// 3. No auto-default "Baik" on blank form; final validation rejects unselected items
assert.equal(VEHICLE_KELAYAKAN_ITEMS.length, 10);
assert.equal(VEHICLE_INVENTARIS_ITEMS.length, 10); // + amunisiFlareButir numeric = 11 total inventaris items
const blank = createBlankVehicleCheckReport('WHU/VEH/2026/10/0001');
for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
  assert.equal(blank[def.key], '', `Blank item ${def.key} must start unselected`);
}
assert.equal(blank.odometerKM, null);
assert.equal(blank.bbmPersen, null);
assert.equal(blank.amunisiFlareButir, null);
assert.equal(blank.merkModel, '');
const blankEval = evaluateVehicleServiceability(blank);
assert.equal(blankEval.hasAllItemsSelected, false);
assert.equal(blankEval.unselectedCount, 20);
const blankFinalValidation = validateVehicleCheckReport(blank, 'final');
assert.equal(blankFinalValidation.isValid, false);
assert.ok(blankFinalValidation.errors.oliMesinCoolant);
assert.ok(blankFinalValidation.errors.aparKendaraan);
console.log('  ✓ Blank form starts completely unselected (zero auto-Baik) and rejects incomplete finalization');

// 4. Rusak / Tidak Ada requires non-empty keterangan
const missingNote = makeValidCompleteReport({
  wiperAirPembersih: 'Rusak',
  itemKeterangan: {}
});
const missingNoteValidation = validateVehicleCheckReport(missingNote, 'final');
assert.equal(missingNoteValidation.isValid, false);
assert.ok(missingNoteValidation.errors.ket_wiperAirPembersih);

const withNote = makeValidCompleteReport({
  wiperAirPembersih: 'Rusak',
  itemKeterangan: { wiperAirPembersih: 'Karet wiper kiri sobek' }
});
const withNoteValidation = validateVehicleCheckReport(withNote, 'final');
assert.equal(withNoteValidation.isValid, true);
console.log('  ✓ Any Rusak / Tidak Ada requires keterangan');

// 5. Critical vs Non-Critical Serviceability classification
const criticalFail = makeValidCompleteReport({
  lampuRotaryStroboAirside: 'Rusak',
  itemKeterangan: { lampuRotaryStroboAirside: 'Motor rotator macet' }
});
const evalCritical = evaluateVehicleServiceability(criticalFail);
assert.equal(evalCritical.status, 'TIDAK SIAP OPERASI (UNSERVICEABLE)');
assert.equal(evalCritical.criticalFindings.length, 1);

const criticalRadioFail = makeValidCompleteReport({
  radioAirsideHT: 'Tidak Ada',
  itemKeterangan: { radioAirsideHT: 'HT sedang kalibrasi di workshop' }
});
assert.equal(evaluateVehicleServiceability(criticalRadioFail).status, 'TIDAK SIAP OPERASI (UNSERVICEABLE)');

const nonCriticalIssue = makeValidCompleteReport({
  kebersihanKendaraan: 'Rusak',
  itemKeterangan: { kebersihanKendaraan: 'Interior kabin perlu cuci pasca hujan' }
});
const evalNonCritical = evaluateVehicleServiceability(nonCriticalIssue);
assert.equal(evalNonCritical.status, 'SIAP OPERASI (SERVICEABLE)');
assert.equal(evalNonCritical.nonCriticalFindings.length, 1);
console.log('  ✓ Critical defect triggers TIDAK SIAP OPERASI; non-critical remains SIAP OPERASI with findings');

// 6. Odometer drop & BBM < 25% warnings + strict "lengkap dan prima" phrase guard
const prevReport = makeValidCompleteReport({
  id: 'veh-prev',
  reportNumber: 'WHU/VEH/2026/10/0001',
  tanggal: '2026-10-14',
  waktuPengecekan: '20:15',
  odometerKM: 15000
});
const currLowOdoAndFuel = makeValidCompleteReport({
  id: 'veh-curr',
  reportNumber: 'WHU/VEH/2026/10/0002',
  tanggal: '2026-10-15',
  waktuPengecekan: '08:15',
  odometerKM: 14800,
  bbmPersen: 20,
  wiperAirPembersih: 'Rusak',
  itemKeterangan: { wiperAirPembersih: 'Karet aus' }
});
const warnRes = computeVehicleWarnings(currLowOdoAndFuel, [prevReport]);
assert.ok(warnRes.odometerDropWarning && warnRes.odometerDropWarning.includes('14.800'));
assert.ok(warnRes.lowFuelWarning && warnRes.lowFuelWarning.includes('20%'));

const notesWithIssue = buildAutoVehicleNotes(currLowOdoAndFuel, warnRes);
assert.equal(notesWithIssue.defaultHandoverNote.toLowerCase().includes('lengkap dan prima'), false);
assert.equal(notesWithIssue.defaultDamageNote.toLowerCase().includes('lengkap dan prima'), false);
const waWithIssue = formatVehicleCheckWhatsApp(currLowOdoAndFuel);
assert.equal(waWithIssue.toLowerCase().includes('lengkap dan prima'), false);
console.log('  ✓ Odometer drop & BBM < 25% warnings trigger, and "lengkap dan prima" is suppressed when findings exist');

// 7. WhatsApp Kop, Single WIB, and Conditional PDF Attachment Text
const waNoPdf = formatVehicleCheckWhatsApp(makeValidCompleteReport(), { withPdfAttachment: false });
assert.ok(waNoPdf.includes('PT ANGKASA PURA INDONESIA'));
assert.ok(waNoPdf.includes('ARFF DIVISION - WILDLIFE HAZARD MANAGEMENT UNIT'));
assert.ok(waNoPdf.includes('BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)'));
const wibMatches = waNoPdf.match(/\bWIB\b/g) || [];
assert.equal(wibMatches.length, 1, 'WhatsApp message must contain WIB strictly once');
assert.equal(waNoPdf.includes('BUKTI PDF RESMI'), false);

const waDoubleWibInput = makeValidCompleteReport({ waktuPengecekan: '08:15 WIB' });
const waDoubleWibCleaned = formatVehicleCheckWhatsApp(waDoubleWibInput);
assert.equal((waDoubleWibCleaned.match(/\bWIB\b/g) || []).length, 1);

const waWithPdf = formatVehicleCheckWhatsApp(makeValidCompleteReport(), { withPdfAttachment: true });
assert.ok(waWithPdf.includes('BUKTI PDF RESMI terlampir'));
console.log('  ✓ WhatsApp output keeps exact kop, single WIB, and conditional PDF attachment notice');

// 8. Date auto-day sync & Supervisor/Lead master data candidates
const syncedDate = syncVehicleReportDateFields('2026-10-15');
assert.equal(syncedDate.hari, 'Kamis');
assert.ok(syncedDate.hariTanggal.startsWith('Kamis, '));
const masterCfg = cloneDefaultDailyMasterConfig();
const supCandidates = getSupervisorLeadCandidates(masterCfg);
assert.ok(supCandidates.length > 0);
console.log('  ✓ Date auto-day sync and Master Supervisor/Lead selection verified');

// 9. Final Revision diff log
const beforeFinal = makeValidCompleteReport();
const afterFinal = makeValidCompleteReport({
  odometerKM: 12510,
  aparKendaraan: 'Rusak',
  itemKeterangan: { aparKendaraan: 'Segel pin terlepas' },
  statusKelayakan: 'TIDAK SIAP OPERASI (UNSERVICEABLE)'
});
const revEntry = buildVehicleRevisionEntry(
  beforeFinal,
  afterFinal,
  'Rio Wijayanto',
  'rio@example.com',
  'Koreksi hasil inspeksi APAR'
);
assert.equal(revEntry.revisionNumber, 1);
assert.equal(revEntry.reason, 'Koreksi hasil inspeksi APAR');
assert.ok(revEntry.changes.some((c) => c.field === 'odometerKM' && c.before === '12450' && c.after === '12510'));
assert.ok(revEntry.changes.some((c) => c.field === 'aparKendaraan' && c.before === 'Baik' && c.after === 'Rusak'));
console.log('  ✓ Final revision history captures exact field diffs and increments revisionNumber');

// 10. Auto-sync into DailyActivityReport (same date + shift)
const dailyBlank = createBlankDailyReport(masterCfg);
dailyBlank.tanggal = '2026-10-15';
dailyBlank.dinas = 'Pagi 08.00–20.00';

const bst1Check = makeValidCompleteReport({
  id: 'veh-bst1',
  nomorLambung: 'BST 1',
  bbmPersen: 65,
  odometerKM: 12500
});
const bst2Check = makeValidCompleteReport({
  id: 'veh-bst2',
  nomorLambung: 'BST 2',
  platNomor: 'B 7234 CK',
  bbmPersen: 20,
  sistemRemTangan: 'Rusak',
  itemKeterangan: { sistemRemTangan: 'Rem tangan kurang pakem' },
  statusKelayakan: 'TIDAK SIAP OPERASI (UNSERVICEABLE)'
});

const matchedShiftChecks = findMatchingVehicleChecksForShift('2026-10-15', 'Pagi 08.00–20.00', [
  bst1Check,
  bst2Check,
  makeValidCompleteReport({ id: 'veh-night', dinas: 'Malam 20.00–08.00' })
]);
assert.equal(matchedShiftChecks.length, 2);

const syncResult = applyVehicleChecksToDailyReport(dailyBlank, matchedShiftChecks, masterCfg);
assert.deepEqual(syncResult.syncedUnits.sort(), ['BST 1', 'BST 2']);
const syncedBst1 = syncResult.updated.statusKendaraan.find((u) => u.kode === 'BST 1');
const syncedBst2 = syncResult.updated.statusKendaraan.find((u) => u.kode === 'BST 2');
assert.equal(syncedBst1?.kondisi, 'Serviceable');
assert.equal(syncedBst1?.bbmPersen, 65);
assert.equal(syncedBst2?.kondisi, 'Unserviceable');
assert.equal(syncedBst2?.bbmPersen, 20);
assert.equal(syncResult.updated.pemeriksaanKendaraan.enabled, true);
console.log('  ✓ Auto-sync populates matching DailyActivityReport vehicle statuses and check items');

console.log('\nALL VEHICLE CHECK ENGINE TESTS PASSED!\n');
